/**
 * Operaciones de edición de tableros y aparatos. Funciones puras: devuelven
 * un proyecto nuevo (el original no se toca) o el motivo por el que no se
 * puede, para mostrárselo al usuario.
 */
import { itemAparato, paramsPorDefecto } from '../catalogo/catalogo.ts';
import { crearTablero } from '../model/fabricas.ts';
import { nuevoId, type GeneradorId } from '../model/ids.ts';
import type { Circuito, Dispositivo, Estado, Id, MontajeFondo, Proyecto, Tablero } from '../model/tipos.ts';
import { ductosSinCircuitos, tablerosDeDucto } from './ductos.ts';
import { motivoNoEntraFondo, primerLugarEnFondo } from './fondo.ts';
import { coexisten, modulosDe, motivoNoEntra, primerLugarLibre } from './riel.ts';

export type ResultadoOperacion = { ok: true; proyecto: Proyecto; ids: Id[] } | { ok: false; motivo: string };

/** Límites de la interfaz para no armar gabinetes absurdos; no son normativos. */
export const LIMITES_GABINETE = { filasMax: 12, modulosMax: 72 } as const;

const ok = (proyecto: Proyecto, ids: Id[] = []): ResultadoOperacion => ({ ok: true, proyecto, ids });
const falla = (motivo: string): ResultadoOperacion => ({ ok: false, motivo });

function reemplazarTablero(p: Proyecto, t: Tablero): Proyecto {
  return { ...p, tableros: p.tableros.map((x) => (x.id === t.id ? t : x)) };
}

// ---- Tableros ----

export function agregarSeccional(p: Proyecto, estado: Estado, generarId: GeneradorId = nuevoId): ResultadoOperacion {
  const usados = new Set(p.tableros.map((t) => t.nombre));
  let n = 1;
  while (usados.has(`TS${n}`)) n++;
  const t = crearTablero({ nombre: `TS${n}`, tipo: 'seccional', estado, generarId });
  return ok({ ...p, tableros: [...p.tableros, t] }, [t.id]);
}

export function renombrarTablero(p: Proyecto, id: Id, nombre: string): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === id);
  if (!t) return falla('El tablero no existe.');
  const limpio = nombre.trim();
  if (limpio === '') return falla('El nombre no puede quedar vacío.');
  if (p.tableros.some((x) => x.id !== id && x.nombre.toLowerCase() === limpio.toLowerCase())) {
    return falla(`Ya hay un tablero llamado "${limpio}".`);
  }
  return limpio === t.nombre ? ok(p, [id]) : ok(reemplazarTablero(p, { ...t, nombre: limpio }), [id]);
}

/**
 * Borra un seccional con sus circuitos. Lo que dependía de él queda suelto:
 * los seccionales que alimentaba pierden la alimentación y el alimentador que
 * lo alimentaba deja de apuntarle.
 */
export function borrarTablero(p: Proyecto, id: Id): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === id);
  if (!t) return falla('El tablero no existe.');
  if (t.tipo === 'general') return falla('El tablero general no se puede borrar.');

  const borrados = new Set(p.circuitos.filter((c) => c.tableroId === id).map((c) => c.id));
  const tocaBorrado = (e: Tablero['conductores'][number]['desde']) => e.tipo === 'salida' && borrados.has(e.circuitoId);

  const tableros = p.tableros
    .filter((x) => x.id !== id)
    .map((x) => {
      const y: Tablero = { ...x, conductores: x.conductores.filter((c) => !tocaBorrado(c.desde) && !tocaBorrado(c.hasta)) };
      if (y.alimentacion?.desdeTableroId === id) delete y.alimentacion;
      return y;
    });
  const circuitos = p.circuitos
    .filter((c) => !borrados.has(c.id))
    .map((c): Circuito => {
      if (c.alimentaTableroId !== id) return c;
      const copia = { ...c };
      delete copia.alimentaTableroId;
      return copia;
    });
  const planta = {
    ...p.planta,
    // El símbolo del tablero borrado se va con él.
    simbolos: p.planta.simbolos.filter((s) => s.tableroId !== id).map((s) => {
      if (s.circuitoId === undefined || !borrados.has(s.circuitoId)) return s;
      const copia = { ...s };
      delete copia.circuitoId;
      return copia;
    }),
    trazados: p.planta.trazados.filter((tr) => !borrados.has(tr.circuitoId)),
  };
  // Los ductos que llegaban al tablero se van con él; los demás, sin sus circuitos.
  const ductos = ductosSinCircuitos(
    p.ductos.filter((d) => !tablerosDeDucto(d).includes(id)),
    borrados,
  );
  return ok({ ...p, tableros, circuitos, ductos, planta }, [id]);
}

/** Margen de subidas y bajadas sobre lo medido en la planta, y desperdicio de cable (%, de 0 a 100). */
export function cambiarConfig(p: Proyecto, cambios: Partial<Pick<Proyecto['config'], 'margenLongitudPct' | 'desperdicioCablePct'>>): ResultadoOperacion {
  for (const [k, v] of Object.entries(cambios)) {
    if (!(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100)) {
      return falla(`${k === 'margenLongitudPct' ? 'El margen de subidas y bajadas' : 'El desperdicio de cable'} tiene que estar entre 0 y 100 %.`);
    }
  }
  return ok({ ...p, config: { ...p.config, ...cambios } }, []);
}

export function cambiarFactorSimultaneidad(p: Proyecto, tableroId: Id, valor: number): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  if (!(Number.isFinite(valor) && valor > 0 && valor <= 1)) return falla('El factor de simultaneidad tiene que estar entre 0 (excluido) y 1.');
  return ok(reemplazarTablero(p, { ...t, factorSimultaneidad: valor }), [tableroId]);
}

/**
 * Cambia filas, módulos, montaje o medidas del gabinete y ajusta los rieles
 * (uno por fila, del largo de la fila). No deja sacar filas con aparatos ni
 * acortar los rieles si algún aparato queda afuera.
 */
export function cambiarGabinete(
  p: Proyecto,
  tableroId: Id,
  cambios: Partial<Pick<Tablero['gabinete'], 'filas' | 'modulosPorFila' | 'montaje' | 'dimMm'>>,
  generarId: GeneradorId = nuevoId,
): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const g = { ...t.gabinete, ...cambios };
  const { filasMax, modulosMax } = LIMITES_GABINETE;
  if (!Number.isInteger(g.filas) || g.filas < 1 || g.filas > filasMax) return falla(`Las filas tienen que ser un entero entre 1 y ${filasMax}.`);
  if (!Number.isInteger(g.modulosPorFila) || g.modulosPorFila < 1 || g.modulosPorFila > modulosMax) {
    return falla(`Los módulos por fila tienen que ser un entero entre 1 y ${modulosMax}.`);
  }
  if (g.dimMm && !Object.values(g.dimMm).every((v) => Number.isFinite(v) && v > 0)) {
    return falla('Las medidas del gabinete tienen que ser mayores que 0.');
  }

  const conAparatos = t.rieles.find((r) => r.fila >= g.filas && t.dispositivos.some((d) => d.rielId === r.id));
  if (conAparatos) return falla(`La fila ${conAparatos.fila + 1} tiene aparatos: movelos o borralos antes de sacar filas.`);
  const fuera = t.dispositivos.find((d) => d.rielId !== null && d.modulo + modulosDe(d.catalogoId) > g.modulosPorFila);
  if (fuera) return falla(`Hay aparatos que quedarían fuera del riel con ${g.modulosPorFila} módulos.`);

  const quedan = t.rieles.filter((r) => r.fila < g.filas).map((r) => ({ ...r, modulos: g.modulosPorFila }));
  const filasConRiel = new Set(quedan.map((r) => r.fila));
  const agregados = Array.from({ length: g.filas }, (_, f) => f)
    .filter((f) => !filasConRiel.has(f))
    .map((fila) => ({ id: generarId(), fila, modulos: g.modulosPorFila }));
  const rieles = [...quedan, ...agregados].sort((a, b) => a.fila - b.fila);
  const nuevo = { ...t, gabinete: g, rieles };
  // Las borneras del fondo tienen que seguir entrando con el gabinete nuevo.
  for (const d of t.dispositivos) {
    if (d.rielId !== null || !d.fondo) continue;
    if (motivoNoEntraFondo(nuevo, d.catalogoId, d.fondo, d.estado, new Set([d.id]))) {
      return falla('Hay borneras en el fondo que quedarían fuera del gabinete o tapadas por una fila: movelas antes.');
    }
  }
  return ok(reemplazarTablero(p, nuevo), [tableroId]);
}

// ---- Aparatos ----

function buscar(p: Proyecto, tableroId: Id): Tablero | undefined {
  return p.tableros.find((x) => x.id === tableroId);
}

export function agregarDispositivo(
  p: Proyecto,
  datos: { tableroId: Id; catalogoId: string; rielId: Id; modulo: number; estado: Estado },
  generarId: GeneradorId = nuevoId,
): ResultadoOperacion {
  const item = itemAparato(datos.catalogoId);
  if (!item) return falla('Ese aparato no está en el catálogo.');
  const t = buscar(p, datos.tableroId);
  if (!t) return falla('El tablero no existe.');
  const motivo = motivoNoEntra(t, datos.rielId, datos.modulo, item.modulos, datos.estado);
  if (motivo) return falla(motivo);
  const d: Dispositivo = {
    id: generarId(),
    catalogoId: datos.catalogoId,
    rielId: datos.rielId,
    modulo: datos.modulo,
    estado: datos.estado,
    params: paramsPorDefecto(item),
  };
  return ok(reemplazarTablero(p, { ...t, dispositivos: [...t.dispositivos, d] }), [d.id]);
}

/** Agrega una bornera contra el fondo del gabinete, fuera del riel. */
export function agregarEnFondo(
  p: Proyecto,
  datos: { tableroId: Id; catalogoId: string; fondo: MontajeFondo; estado: Estado },
  generarId: GeneradorId = nuevoId,
): ResultadoOperacion {
  const item = itemAparato(datos.catalogoId);
  if (!item) return falla('Ese aparato no está en el catálogo.');
  const t = buscar(p, datos.tableroId);
  if (!t) return falla('El tablero no existe.');
  const motivo = motivoNoEntraFondo(t, datos.catalogoId, datos.fondo, datos.estado);
  if (motivo) return falla(motivo);
  const d: Dispositivo = {
    id: generarId(),
    catalogoId: datos.catalogoId,
    rielId: null,
    modulo: 0,
    fondo: { ...datos.fondo },
    estado: datos.estado,
    params: paramsPorDefecto(item),
  };
  return ok(reemplazarTablero(p, { ...t, dispositivos: [...t.dispositivos, d] }), [d.id]);
}

/** Lleva un aparato a un lugar del riel (desde otro lugar del riel o desde el fondo). */
export function moverDispositivo(p: Proyecto, tableroId: Id, id: Id, rielId: Id, modulo: number): ResultadoOperacion {
  const t = buscar(p, tableroId);
  const d = t?.dispositivos.find((x) => x.id === id);
  if (!t || !d) return falla('El aparato no existe.');
  if (d.rielId === rielId && d.modulo === modulo) return ok(p, [id]);
  const motivo = motivoNoEntra(t, rielId, modulo, modulosDe(d.catalogoId), d.estado, new Set([id]));
  if (motivo) return falla(motivo);
  const dispositivos = t.dispositivos.map((x) => {
    if (x.id !== id) return x;
    const movido: Dispositivo = { ...x, rielId, modulo };
    delete movido.fondo;
    return movido;
  });
  return ok(reemplazarTablero(p, { ...t, dispositivos }), [id]);
}

/** Lleva una bornera al fondo del gabinete, o la mueve o gira ahí. */
export function colocarEnFondo(p: Proyecto, tableroId: Id, id: Id, fondo: MontajeFondo): ResultadoOperacion {
  const t = buscar(p, tableroId);
  const d = t?.dispositivos.find((x) => x.id === id);
  if (!t || !d) return falla('El aparato no existe.');
  if (d.rielId === null && d.fondo && d.fondo.xMm === fondo.xMm && d.fondo.yMm === fondo.yMm && d.fondo.vertical === fondo.vertical) {
    return ok(p, [id]);
  }
  const motivo = motivoNoEntraFondo(t, d.catalogoId, fondo, d.estado, new Set([id]));
  if (motivo) return falla(motivo);
  const dispositivos = t.dispositivos.map((x) => (x.id === id ? { ...x, rielId: null, modulo: 0, fondo: { ...fondo } } : x));
  return ok(reemplazarTablero(p, { ...t, dispositivos }), [id]);
}

/**
 * Gira 90° una bornera del fondo. Gira alrededor de su esquina inferior
 * izquierda; si así no entra, busca el lugar libre más cercano.
 */
export function girarEnFondo(p: Proyecto, tableroId: Id, id: Id): ResultadoOperacion {
  const t = buscar(p, tableroId);
  const d = t?.dispositivos.find((x) => x.id === id);
  if (!t || !d) return falla('El aparato no existe.');
  if (d.rielId !== null || !d.fondo) return falla('Solo se giran las borneras que van en el fondo.');
  const girada = { ...d.fondo, vertical: !d.fondo.vertical };
  if (!motivoNoEntraFondo(t, d.catalogoId, girada, d.estado, new Set([id]))) return colocarEnFondo(p, tableroId, id, girada);
  const lugar = primerLugarEnFondo(t, d.catalogoId, d.estado, girada.vertical, new Set([id]));
  if (!lugar) return falla('No hay lugar en el fondo para girarla.');
  return colocarEnFondo(p, tableroId, id, lugar);
}

/** Borra aparatos y los cables conectados a ellos. */
export function borrarDispositivos(p: Proyecto, tableroId: Id, ids: readonly Id[]): ResultadoOperacion {
  const t = buscar(p, tableroId);
  if (!t) return falla('El tablero no existe.');
  const set = new Set(ids);
  const alimentado = p.tableros.find(
    (x) => x.alimentacion?.desdeTableroId === tableroId && set.has(x.alimentacion.dispositivoId),
  );
  if (alimentado) return falla(`No se puede borrar: es la salida que alimenta a "${alimentado.nombre}".`);
  const conectado = (e: Tablero['conductores'][number]['desde']) => e.tipo === 'borne' && set.has(e.elementoId);
  return ok(
    reemplazarTablero(p, {
      ...t,
      dispositivos: t.dispositivos.filter((d) => !set.has(d.id)),
      conductores: t.conductores.filter((c) => !conectado(c.desde) && !conectado(c.hasta)),
    }),
    [],
  );
}

/**
 * Duplica aparatos: cada copia va al primer lugar libre a la derecha del
 * original en el mismo riel, o si no hay, en cualquier otro riel. La copia
 * toma el estado del modo de edición (es algo que se agrega).
 */
export function duplicarDispositivos(
  p: Proyecto,
  tableroId: Id,
  ids: readonly Id[],
  estado: Estado,
  generarId: GeneradorId = nuevoId,
): ResultadoOperacion {
  let t = buscar(p, tableroId);
  if (!t) return falla('El tablero no existe.');
  const filaDe = new Map(t.rieles.map((r) => [r.id, r.fila]));
  const orden = (d: Dispositivo) => (d.rielId === null ? Infinity : (filaDe.get(d.rielId) ?? 0));
  const originales = t.dispositivos
    .filter((d) => ids.includes(d.id))
    .sort((a, b) => orden(a) - orden(b) || a.modulo - b.modulo);
  const creados: Id[] = [];
  for (const d of originales) {
    if (d.rielId === null) {
      // Bornera del fondo: la copia va al lado, en el fondo.
      const vertical = d.fondo?.vertical ?? false;
      const lugar = primerLugarEnFondo(t, d.catalogoId, estado, vertical, new Set(), d.fondo);
      if (!lugar) return falla('No hay lugar libre en el fondo para duplicar.');
      const copia: Dispositivo = { ...d, fondo: lugar, id: generarId(), estado, params: { ...d.params } };
      t = { ...t, dispositivos: [...t.dispositivos, copia] };
      creados.push(copia.id);
      continue;
    }
    const n = modulosDe(d.catalogoId);
    let destino: { rielId: Id; modulo: number } | null = null;
    const mismoRiel = primerLugarLibre(t, d.rielId, n, estado, d.modulo + n);
    if (mismoRiel !== null) destino = { rielId: d.rielId, modulo: mismoRiel };
    else {
      for (const r of [...t.rieles].sort((a, b) => a.fila - b.fila)) {
        const m = primerLugarLibre(t, r.id, n, estado);
        if (m !== null) {
          destino = { rielId: r.id, modulo: m };
          break;
        }
      }
    }
    if (!destino) return falla('No hay lugar libre en el gabinete para duplicar.');
    const copia: Dispositivo = { ...d, ...destino, id: generarId(), estado, params: { ...d.params } };
    t = { ...t, dispositivos: [...t.dispositivos, copia] };
    creados.push(copia.id);
  }
  return ok(reemplazarTablero(p, t), creados);
}

export function cambiarParam(p: Proyecto, tableroId: Id, id: Id, clave: string, valor: unknown): ResultadoOperacion {
  const t = buscar(p, tableroId);
  const d = t?.dispositivos.find((x) => x.id === id);
  if (!t || !d) return falla('El aparato no existe.');
  const item = itemAparato(d.catalogoId);
  if (item && !(clave in item.params)) return falla(`"${clave}" no es un parámetro de ${item.nombre}.`);
  if (Object.is(d.params[clave], valor)) return ok(p, [id]);
  const dispositivos = t.dispositivos.map((x) => (x.id === id ? { ...x, params: { ...x.params, [clave]: valor } } : x));
  return ok(reemplazarTablero(p, { ...t, dispositivos }), [id]);
}

/** Texto en el frente del aparato (el nombre del circuito). Vacío = sin etiqueta. */
export function cambiarEtiqueta(p: Proyecto, tableroId: Id, id: Id, etiqueta: string): ResultadoOperacion {
  const t = buscar(p, tableroId);
  const d = t?.dispositivos.find((x) => x.id === id);
  if (!t || !d) return falla('El aparato no existe.');
  const limpia = etiqueta.trim();
  if ((d.etiqueta ?? '') === limpia) return ok(p, [id]);
  const nuevo: Dispositivo = { ...d, etiqueta: limpia };
  if (limpia === '') delete nuevo.etiqueta;
  return ok(reemplazarTablero(p, { ...t, dispositivos: t.dispositivos.map((x) => (x.id === id ? nuevo : x)) }), [id]);
}

// ---- Estado ----

export type RefElemento =
  | { tipo: 'tablero'; id: Id }
  | { tipo: 'circuito'; id: Id }
  | { tipo: 'dispositivo' | 'conductor' | 'peine'; tableroId: Id; id: Id };

/**
 * Cambia el estado (existente / nuevo / a retirar) de uno o varios elementos.
 * Marcar algo "a retirar" no lo borra. No deja que dos aparatos queden
 * superpuestos en una misma vista.
 */
export function cambiarEstado(p: Proyecto, refs: readonly RefElemento[], estado: Estado): ResultadoOperacion {
  const ids = (tipo: RefElemento['tipo']) => new Set(refs.filter((r) => r.tipo === tipo).map((r) => r.id));
  const tablerosRef = ids('tablero');
  const dispositivosRef = ids('dispositivo');
  const conductoresRef = ids('conductor');
  const peinesRef = ids('peine');
  const circuitosRef = ids('circuito');
  let cambiado = false;

  /** Cambia el estado de los elementos marcados de una lista; devuelve la misma lista si no cambió nada. */
  const aplicarA = <T extends { id: Id; estado: Estado }>(lista: T[], marcados: ReadonlySet<Id>): T[] => {
    if (!lista.some((x) => marcados.has(x.id) && x.estado !== estado)) return lista;
    cambiado = true;
    return lista.map((x) => (marcados.has(x.id) ? { ...x, estado } : x));
  };

  const tableros = p.tableros.map((t) => {
    let nuevo = t;
    if (tablerosRef.has(t.id) && t.estado !== estado) {
      nuevo = { ...nuevo, estado };
      cambiado = true;
    }
    const dispositivos = aplicarA(t.dispositivos, dispositivosRef);
    const conductores = aplicarA(t.conductores, conductoresRef);
    const peines = aplicarA(t.peines, peinesRef);
    if (dispositivos !== t.dispositivos || conductores !== t.conductores || peines !== t.peines) {
      nuevo = { ...nuevo, dispositivos, conductores, peines };
    }
    return nuevo;
  });

  for (const t of tableros) {
    for (const d of t.dispositivos) {
      if (!dispositivosRef.has(d.id)) continue;
      if (d.rielId === null) {
        if (d.fondo && motivoNoEntraFondo(t, d.catalogoId, d.fondo, d.estado, new Set([d.id]))) {
          return falla('No se puede: la bornera quedaría superpuesta con otra en el fondo.');
        }
      } else if (motivoNoEntra(t, d.rielId, d.modulo, modulosDe(d.catalogoId), d.estado, new Set([d.id]))) {
        return falla('No se puede: el aparato quedaría superpuesto con otro en el mismo lugar del riel.');
      }
    }
    for (const pe of t.peines) {
      if (!peinesRef.has(pe.id)) continue;
      const choca = t.peines.some(
        (o) =>
          o.id !== pe.id &&
          o.rielId === pe.rielId &&
          o.lado === pe.lado &&
          coexisten(o.estado, pe.estado) &&
          o.modulo < pe.modulo + pe.largoModulos &&
          pe.modulo < o.modulo + o.largoModulos,
      );
      if (choca) return falla('No se puede: el peine quedaría superpuesto con otro.');
    }
  }
  const circuitos = aplicarA(p.circuitos, circuitosRef);
  return cambiado ? ok({ ...p, tableros, circuitos }, refs.map((r) => r.id)) : ok(p, refs.map((r) => r.id));
}
