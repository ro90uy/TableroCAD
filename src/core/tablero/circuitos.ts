/**
 * Circuitos (Fase 4): alta, cambios y baja desde la tabla; vínculo de un
 * seccional con la salida que lo alimenta (crea su alimentador); protección
 * asignada desde la tabla (cablea la salida); reparto de fases sugerido; datos
 * del proyecto. Funciones puras, igual que operaciones.ts.
 */
import { CATALOGO } from '../catalogo/catalogo.ts';
import { TIPOS_PROTECCION, type Catalogo } from '../catalogo/tipos.ts';
import { circuitoVacio, conductoresCargadosDe, fasesDelSuministro } from '../model/fabricas.ts';
import { nuevoId, type GeneradorId } from '../model/ids.ts';
import type {
  Circuito,
  Conductor,
  Estado,
  ExtremoConductor,
  Fase,
  Funcion,
  Id,
  MetaProyecto,
  Proyecto,
  Tablero,
  TipoCircuito,
} from '../model/tipos.ts';
import type { ResultadoOperacion } from './operaciones.ts';

const ok = (proyecto: Proyecto, ids: Id[] = []): ResultadoOperacion => ({ ok: true, proyecto, ids });
const falla = (motivo: string): ResultadoOperacion => ({ ok: false, motivo });

const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];
const esFase = (f: unknown): f is Fase => (FASES as readonly unknown[]).includes(f);

function reemplazarTablero(p: Proyecto, t: Tablero): Proyecto {
  return { ...p, tableros: p.tableros.map((x) => (x.id === t.id ? t : x)) };
}

const esSalidaDe = (e: ExtremoConductor, circuitoId: Id) => e.tipo === 'salida' && e.circuitoId === circuitoId;
const tocaCircuito = (c: Conductor, circuitoId: Id) => esSalidaDe(c.desde, circuitoId) || esSalidaDe(c.hasta, circuitoId);

/** Circuitos a los que sale un aparato (cables de sus bornes a una salida). */
function circuitosDeAparato(t: Tablero, dispositivoId: Id): Id[] {
  const ids = new Set<Id>();
  for (const c of t.conductores) {
    const borne = [c.desde, c.hasta].some((e) => e.tipo === 'borne' && e.elementoId === dispositivoId);
    if (!borne) continue;
    for (const e of [c.desde, c.hasta]) if (e.tipo === 'salida') ids.add(e.circuitoId);
  }
  return [...ids];
}

/**
 * Fases de un tablero: las del suministro en el general; las de su
 * alimentador en un seccional (si no está vinculado, las del suministro).
 */
export function fasesDeTablero(p: Proyecto, t: Tablero): Fase[] {
  if (t.tipo === 'seccional') {
    const a = p.circuitos.find((c) => c.id === t.alimentacion?.circuitoId);
    if (a && a.fases.length > 0) return [...a.fases];
  }
  return fasesDelSuministro(p.suministro);
}

/**
 * Fases para un circuito nuevo de un tablero. En un tablero trifásico, la fase
 * con menos circuitos monofásicos (en IT, que no tiene neutro, las dos con
 * menos): es solo un punto de partida, el balance de fases sugiere el reparto.
 * En uno monofásico, sus fases.
 */
export function fasesPorDefecto(p: Proyecto, t: Tablero): Fase[] {
  const del = fasesDeTablero(p, t);
  if (del.length < 3) return del;
  const cuenta = new Map<Fase, number>(FASES.map((f) => [f, 0]));
  for (const c of p.circuitos) {
    if (c.tableroId !== t.id || c.fases.length > 2) continue;
    for (const f of c.fases) cuenta.set(f, (cuenta.get(f) ?? 0) + 1);
  }
  // Orden estable: a igual cantidad, R, S, T.
  const ordenadas = [...FASES].sort((a, b) => (cuenta.get(a) ?? 0) - (cuenta.get(b) ?? 0));
  const n = p.suministro.esquemaTierra === 'IT' ? 2 : 1;
  return ordenadas.slice(0, n).sort();
}

/** Circuito nuevo en un tablero, sin datos eléctricos. */
export function agregarCircuito(
  p: Proyecto,
  tableroId: Id,
  estado: Estado,
  datos: { nombre?: string; tipo?: TipoCircuito; fases?: Fase[] } = {},
  generarId: GeneradorId = nuevoId,
): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const tipo = datos.tipo ?? 'iluminacion';
  if (tipo === 'alimentador' || tipo === 'linea_general') {
    return falla(tipo === 'alimentador' ? 'Un alimentador se crea al vincular el seccional con su salida.' : 'Ya hay una línea general.');
  }
  const usados = new Set(p.circuitos.filter((c) => c.tableroId === tableroId).map((c) => c.nombre));
  let nombre = datos.nombre?.trim() ?? '';
  if (nombre === '') {
    let n = p.circuitos.filter((c) => c.tableroId === tableroId && c.tipo !== 'alimentador' && c.tipo !== 'linea_general').length + 1;
    while (usados.has(`Circuito ${n}`)) n++;
    nombre = `Circuito ${n}`;
  }
  const c = circuitoVacio(generarId(), nombre, tipo, tableroId, estado, datos.fases ?? fasesPorDefecto(p, t));
  return ok({ ...p, circuitos: [...p.circuitos, c] }, [c.id]);
}

export type CambiosCircuito = Partial<
  Pick<
    Circuito,
    | 'nombre'
    | 'tipo'
    | 'fases'
    | 'potenciaW'
    | 'cosPhi'
    | 'factorDemanda'
    | 'metodoInstalacion'
    | 'aislacion'
    | 'conductoresCargados'
    | 'agrupamiento'
    | 'tempAmbienteC'
    | 'longitud'
    | 'receptores'
    | 'tipoReceptor'
    | 'comando'
    | 'elementoArranque'
    | 'conducto'
  >
> & {
  /** null saca la sección forzada. */
  seccionForzadaMm2?: number | null;
};

/** Motivo por el que un valor no se puede cargar, o null. Lo que falta (null) siempre se puede. */
function motivoValores(c: CambiosCircuito): string | null {
  const num = (v: number | null | undefined) => v === undefined || v === null || Number.isFinite(v);
  if (![c.potenciaW, c.cosPhi, c.factorDemanda, c.agrupamiento, c.tempAmbienteC, c.seccionForzadaMm2].every(num)) {
    return 'Ingresá un número.';
  }
  if (c.potenciaW != null && c.potenciaW < 0) return 'La potencia no puede ser negativa.';
  if (c.cosPhi != null && !(c.cosPhi > 0 && c.cosPhi <= 1)) return 'El cos φ tiene que estar entre 0 (excluido) y 1.';
  if (c.factorDemanda != null && c.factorDemanda < 0) return 'El factor de demanda no puede ser negativo.';
  if (c.agrupamiento != null && !(Number.isInteger(c.agrupamiento) && c.agrupamiento >= 1)) {
    return 'El agrupamiento es la cantidad de conductores cargados en el mismo conducto: un entero de 1 o más.';
  }
  if (c.seccionForzadaMm2 != null && !(c.seccionForzadaMm2 > 0)) return 'La sección forzada tiene que ser mayor que 0.';
  if (c.longitud?.modo === 'manual' && c.longitud.m !== null && !(Number.isFinite(c.longitud.m) && c.longitud.m >= 0)) {
    return 'La longitud no puede ser negativa.';
  }
  const d = c.conducto?.diametroMm;
  if (d !== undefined && d !== null && !(Number.isFinite(d) && d > 0)) return 'El diámetro del conducto tiene que ser mayor que 0.';
  if (c.fases !== undefined) {
    if (c.fases.length < 1 || c.fases.length > 3 || !c.fases.every(esFase) || new Set(c.fases).size !== c.fases.length) {
      return 'Elegí una fase (fase-neutro), dos (entre fases) o las tres.';
    }
  }
  return null;
}

/**
 * Cambia datos de un circuito. Si cambian sus fases (con la misma cantidad),
 * los cables de su salida pasan a las fases nuevas, en orden; los conductores
 * cargados siguen a las fases si no se indican.
 */
export function cambiarCircuito(p: Proyecto, id: Id, cambios: CambiosCircuito): ResultadoOperacion {
  const c = p.circuitos.find((x) => x.id === id);
  if (!c) return falla('El circuito no existe.');
  const motivo = motivoValores(cambios);
  if (motivo) return falla(motivo);
  if (cambios.nombre !== undefined && cambios.nombre.trim() === '') return falla('El nombre no puede quedar vacío.');
  if (cambios.tipo !== undefined && cambios.tipo !== c.tipo) {
    const especial = (x: TipoCircuito) => x === 'alimentador' || x === 'linea_general';
    if (especial(c.tipo) || especial(cambios.tipo)) {
      return falla(c.tipo === 'linea_general' || cambios.tipo === 'linea_general' ? 'La línea general es única: no cambia de tipo.' : 'El alimentador sale del vínculo con el seccional: no cambia de tipo.');
    }
  }
  if (cambios.fases !== undefined && c.tipo === 'linea_general') return falla('La línea general toma las fases del suministro.');

  const { seccionForzadaMm2, ...resto } = cambios;
  const nuevo: Circuito = { ...c, ...resto };
  if (cambios.nombre !== undefined) nuevo.nombre = cambios.nombre.trim();
  if (seccionForzadaMm2 === null) delete nuevo.seccionForzadaMm2;
  else if (seccionForzadaMm2 !== undefined) nuevo.seccionForzadaMm2 = seccionForzadaMm2;

  let tableros = p.tableros;
  if (cambios.fases !== undefined) {
    if (cambios.conductoresCargados === undefined) nuevo.conductoresCargados = conductoresCargadosDe(cambios.fases);
    const mapa = new Map<Funcion, Fase>();
    if (cambios.fases.length === c.fases.length) c.fases.forEach((f, i) => cambios.fases?.[i] && cambios.fases[i] !== f && mapa.set(f, cambios.fases[i]));
    if (mapa.size > 0) tableros = remapearSalidas(p.tableros, c.id, mapa);
  }
  return ok({ ...p, tableros, circuitos: p.circuitos.map((x) => (x.id === id ? nuevo : x)) }, [id]);
}

function remapearSalidas(tableros: readonly Tablero[], circuitoId: Id, mapa: ReadonlyMap<Funcion, Fase>): Tablero[] {
  return tableros.map((t) => {
    if (!t.conductores.some((x) => tocaCircuito(x, circuitoId) && mapa.has(x.funcion))) return t;
    return {
      ...t,
      conductores: t.conductores.map((x) => {
        const f = tocaCircuito(x, circuitoId) ? mapa.get(x.funcion) : undefined;
        return f ? { ...x, funcion: f } : x;
      }),
    };
  });
}

/** Saca circuitos y todo lo que cuelga de ellos (cables de salida, planta). Sin validar. */
function quitarCircuitos(p: Proyecto, borrados: ReadonlySet<Id>): Proyecto {
  const toca = (c: Conductor) => [...borrados].some((id) => tocaCircuito(c, id));
  return {
    ...p,
    tableros: p.tableros.map((t) => {
      let y = t;
      if (t.conductores.some(toca)) y = { ...y, conductores: t.conductores.filter((c) => !toca(c)) };
      if (t.alimentacion && borrados.has(t.alimentacion.circuitoId)) {
        y = { ...y };
        delete y.alimentacion;
      }
      return y;
    }),
    circuitos: p.circuitos.filter((c) => !borrados.has(c.id)),
    planta: {
      ...p.planta,
      simbolos: p.planta.simbolos.map((s) => {
        if (s.circuitoId === undefined || !borrados.has(s.circuitoId)) return s;
        const copia = { ...s };
        delete copia.circuitoId;
        return copia;
      }),
      trazados: p.planta.trazados.filter((tr) => !borrados.has(tr.circuitoId)),
    },
  };
}

/**
 * Borra circuitos con sus cables de salida y sus trazados. Si es un
 * alimentador, el seccional queda sin alimentación. La línea general no se borra.
 */
export function borrarCircuitos(p: Proyecto, ids: readonly Id[]): ResultadoOperacion {
  const set = new Set(ids);
  const lista = p.circuitos.filter((c) => set.has(c.id));
  if (lista.length === 0) return falla('El circuito no existe.');
  if (lista.some((c) => c.tipo === 'linea_general')) return falla('La línea general no se borra: es el tramo del ICP al tablero general.');
  return ok(quitarCircuitos(p, set), []);
}

/** true si `posibleDescendiente` cuelga (directa o indirectamente) de `tableroId`. */
function cuelgaDe(p: Proyecto, posibleDescendiente: Id, tableroId: Id): boolean {
  const porId = new Map(p.tableros.map((t) => [t.id, t]));
  const vistos = new Set<Id>();
  let actual: Id | undefined = posibleDescendiente;
  while (actual !== undefined && !vistos.has(actual)) {
    if (actual === tableroId) return true;
    vistos.add(actual);
    actual = porId.get(actual)?.alimentacion?.desdeTableroId;
  }
  return false;
}

function polosDe(catalogo: Catalogo, catalogoId: string) {
  return catalogo.aparatos.get(catalogoId);
}

/**
 * Vincula un seccional con la salida (térmica, diferencial o general) del
 * tablero que lo alimenta. Crea su alimentador, o lo actualiza si ya tenía uno
 * (conserva sus datos). Fases del alimentador: trifásico si el aparato corta
 * tres fases; si no, las del tablero de origen.
 */
export function vincularSeccional(
  p: Proyecto,
  seccionalId: Id,
  desdeTableroId: Id,
  dispositivoId: Id,
  estado: Estado,
  generarId: GeneradorId = nuevoId,
  catalogo: Catalogo = CATALOGO,
): ResultadoOperacion {
  const s = p.tableros.find((t) => t.id === seccionalId);
  if (!s) return falla('El tablero no existe.');
  if (s.tipo !== 'seccional') return falla('El tablero general no se alimenta de otro tablero.');
  const origen = p.tableros.find((t) => t.id === desdeTableroId);
  if (!origen) return falla('El tablero de origen no existe.');
  if (origen.id === s.id) return falla('Un tablero no se puede alimentar a sí mismo.');
  if (cuelgaDe(p, origen.id, s.id)) return falla(`Así quedaría un ciclo: "${origen.nombre}" ya se alimenta desde "${s.nombre}".`);
  const d = origen.dispositivos.find((x) => x.id === dispositivoId);
  const item = d ? polosDe(catalogo, d.catalogoId) : undefined;
  if (!d || !item) return falla('La salida no está en ese tablero.');
  if (!TIPOS_PROTECCION.includes(item.tipo)) return falla('La salida tiene que ser una térmica, un diferencial o un interruptor general.');
  const otro = p.tableros.find((t) => t.id !== s.id && t.alimentacion?.desdeTableroId === origen.id && t.alimentacion.dispositivoId === d.id);
  if (otro) return falla(`Esa salida ya alimenta a "${otro.nombre}".`);
  const actual = p.circuitos.find((c) => c.id === s.alimentacion?.circuitoId && c.tipo === 'alimentador');
  const ocupada = circuitosDeAparato(origen, d.id).filter((id) => id !== actual?.id);
  if (ocupada.length > 0) {
    const nombre = p.circuitos.find((c) => c.id === ocupada[0])?.nombre ?? ocupada[0];
    return falla(`Esa salida ya protege el circuito "${nombre}".`);
  }

  const polosL = item.polos.filter((x) => x !== 'N' && x !== 'PE').length;
  const fases: Fase[] = polosL >= 3 ? ['L1', 'L2', 'L3'] : fasesDeTablero(p, origen).length === 3 ? fasesPorDefecto(p, origen) : fasesDeTablero(p, origen);
  let circuitos: Circuito[];
  let circuitoId: Id;
  // Cables de salida del alimentador que siguen valiendo: los del mismo aparato, si no cambian las fases.
  let quedaCable: (t: Tablero, c: Conductor) => boolean = () => false;
  if (actual) {
    circuitoId = actual.id;
    const mismasFases = actual.tableroId === origen.id && actual.fases.length === fases.length;
    quedaCable = (t, c) => mismasFases && t.id === origen.id && [c.desde, c.hasta].some((e) => e.tipo === 'borne' && e.elementoId === d.id);
    circuitos = p.circuitos.map((c) =>
      c.id === actual.id
        ? { ...c, tableroId: origen.id, alimentaTableroId: s.id, ...(mismasFases ? {} : { fases, conductoresCargados: conductoresCargadosDe(fases) }) }
        : c,
    );
  } else {
    circuitoId = generarId();
    circuitos = [...p.circuitos, { ...circuitoVacio(circuitoId, `Alimentador ${s.nombre}`, 'alimentador', origen.id, estado, fases), alimentaTableroId: s.id }];
  }
  const tableros = p.tableros.map((t) => {
    let y = t.id === s.id ? { ...t, alimentacion: { desdeTableroId: origen.id, dispositivoId: d.id, circuitoId } } : t;
    const sobra = (c: Conductor) => tocaCircuito(c, circuitoId) && !quedaCable(t, c);
    if (y.conductores.some(sobra)) y = { ...y, conductores: y.conductores.filter((c) => !sobra(c)) };
    return y;
  });
  return ok({ ...p, tableros, circuitos }, [circuitoId]);
}

/** Saca el vínculo del seccional y borra su alimentador. */
export function desvincularSeccional(p: Proyecto, seccionalId: Id): ResultadoOperacion {
  const s = p.tableros.find((t) => t.id === seccionalId);
  if (!s) return falla('El tablero no existe.');
  if (!s.alimentacion) return ok(p, []);
  const sinVinculo = p.tableros.map((t) => {
    if (t.id !== s.id) return t;
    const y = { ...t };
    delete y.alimentacion;
    return y;
  });
  const alimentador = p.circuitos.find((c) => c.id === s.alimentacion?.circuitoId);
  const base = { ...p, tableros: sinVinculo };
  return ok(alimentador ? quitarCircuitos(base, new Set([alimentador.id])) : base, [s.id]);
}

/**
 * Protección de un circuito elegida desde la tabla: cablea la salida desde los
 * bornes de abajo del aparato (uno por polo) hasta el circuito. Saca antes los
 * cables de salida que tuviera. Con `dispositivoId` null solo los saca.
 */
export function asignarProteccion(
  p: Proyecto,
  circuitoId: Id,
  dispositivoId: Id | null,
  seccionMm2: number | null,
  estado: Estado,
  generarId: GeneradorId = nuevoId,
  catalogo: Catalogo = CATALOGO,
): ResultadoOperacion {
  const c = p.circuitos.find((x) => x.id === circuitoId);
  if (!c) return falla('El circuito no existe.');
  if (c.tipo === 'linea_general') return falla('A la línea general la protege el ICP: cargá su In en los datos del suministro.');
  if (c.tipo === 'alimentador') return falla('La salida de un alimentador se elige en el vínculo del seccional.');
  const t = p.tableros.find((x) => x.id === c.tableroId);
  if (!t) return falla('El tablero del circuito no existe.');
  const sinSalidas: Tablero = { ...t, conductores: t.conductores.filter((x) => !tocaCircuito(x, c.id)) };
  if (dispositivoId === null) return ok(reemplazarTablero(p, sinSalidas), [c.id]);

  const d = t.dispositivos.find((x) => x.id === dispositivoId);
  const item = d ? catalogo.aparatos.get(d.catalogoId) : undefined;
  if (!d || !item) return falla('El aparato no está en el tablero del circuito.');
  if (!TIPOS_PROTECCION.includes(item.tipo)) return falla('La protección tiene que ser una térmica, un diferencial o un interruptor general.');
  const alimentado = p.tableros.find((x) => x.alimentacion?.desdeTableroId === t.id && x.alimentacion.dispositivoId === d.id);
  if (alimentado) return falla(`Esa salida alimenta a "${alimentado.nombre}".`);
  const otros = circuitosDeAparato(sinSalidas, d.id);
  if (otros.length > 0) {
    const nombre = p.circuitos.find((x) => x.id === otros[0])?.nombre ?? otros[0];
    return falla(`Ese aparato ya protege el circuito "${nombre}".`);
  }
  if (seccionMm2 === null || !(seccionMm2 > 0)) {
    return falla('Falta la sección del cable de salida: completá los datos del circuito o forzá la sección.');
  }
  if (c.fases.length === 0) return falla('Elegí las fases del circuito.');

  // Un cable por polo: las fases del circuito en orden; el polo N lleva el neutro
  // (o, en IT, la segunda fase del monofásico entre fases).
  const it = p.suministro.esquemaTierra === 'IT';
  const conNeutro = !it && c.fases.length !== 2;
  const pendientes = [...c.fases];
  const abajo = item.bornes.filter((b) => b.lado === 'inferior').sort((a, b) => a.posMm[0] - b.posMm[0]);
  const nuevos: Conductor[] = [];
  let neutroPuesto = false;
  for (const b of abajo) {
    let funcion: Funcion | undefined;
    if (b.polo === 'N') {
      if (it && pendientes.length > 0) funcion = pendientes.shift();
      else if (conNeutro && !neutroPuesto) {
        funcion = 'N';
        neutroPuesto = true;
      }
    } else if (b.polo !== 'PE') {
      funcion = pendientes.shift();
    }
    if (!funcion) continue;
    nuevos.push({
      id: generarId(),
      desde: { tipo: 'borne', elementoId: d.id, borneId: b.id },
      hasta: { tipo: 'salida', circuitoId: c.id },
      funcion,
      estado,
      seccionMm2,
      color: null,
      terminalDesde: 'puntera',
      terminalHasta: 'ninguno',
    });
  }
  if (pendientes.length > 0) return falla(`El aparato no tiene polos para las ${c.fases.length} fases del circuito.`);
  return ok(reemplazarTablero(p, { ...sinSalidas, conductores: [...sinSalidas.conductores, ...nuevos] }), [c.id]);
}

/**
 * Aplica el reparto de fases sugerido: cada circuito monofásico del tablero
 * pasa a su fase nueva, y los cables de su salida también.
 */
export function aplicarReparto(p: Proyecto, tableroId: Id, asignacion: Readonly<Record<Id, Fase>>): ResultadoOperacion {
  let tableros = p.tableros;
  const cambiados: Id[] = [];
  const circuitos = p.circuitos.map((c) => {
    const nueva = asignacion[c.id];
    const actual = c.fases[0];
    if (c.tableroId !== tableroId || !nueva || c.fases.length !== 1 || !actual || actual === nueva) return c;
    cambiados.push(c.id);
    tableros = remapearSalidas(tableros, c.id, new Map([[actual, nueva]]));
    return { ...c, fases: [nueva] };
  });
  return cambiados.length === 0 ? ok(p, []) : ok({ ...p, tableros, circuitos }, cambiados);
}

export type CambiosMeta = Partial<Pick<MetaProyecto, 'nombre' | 'cliente' | 'direccion' | 'autor' | 'fecha' | 'destino'>>;

/** Datos del proyecto (rótulo y destino). Texto vacío en cliente, dirección o autor = sin cargar. */
export function cambiarMeta(p: Proyecto, cambios: CambiosMeta): ResultadoOperacion {
  const meta: MetaProyecto = { ...p.meta };
  if (cambios.nombre !== undefined) {
    if (cambios.nombre.trim() === '') return falla('El nombre del proyecto no puede quedar vacío.');
    meta.nombre = cambios.nombre.trim();
  }
  if (cambios.fecha !== undefined) {
    const f = cambios.fecha.trim();
    const d = /^\d{4}-\d{2}-\d{2}$/.test(f) ? new Date(`${f}T00:00:00`) : null;
    if (!d || Number.isNaN(d.getTime())) return falla('La fecha tiene que ser AAAA-MM-DD.');
    meta.fecha = f;
  }
  for (const k of ['cliente', 'direccion', 'autor'] as const) {
    const v = cambios[k];
    if (v === undefined) continue;
    if (v.trim() === '') delete meta[k];
    else meta[k] = v.trim();
  }
  if (cambios.destino !== undefined) meta.destino = cambios.destino;
  return ok({ ...p, meta }, []);
}

// ---- Orden de los circuitos ----

/**
 * Sube (−1) o baja (+1) un circuito en la numeración de su tablero.
 * `ordenActual` es el orden que se ve (el de core/unifilar ordenCircuitos):
 * queda guardado, con el cambio, como orden manual del tablero.
 */
export function moverEnOrden(p: Proyecto, circuitoId: Id, delta: -1 | 1, ordenActual: readonly Id[]): ResultadoOperacion {
  const c = p.circuitos.find((x) => x.id === circuitoId);
  if (!c) return falla('El circuito no existe.');
  if (c.tipo === 'linea_general') return falla('La línea general no se numera con los circuitos.');
  const t = p.tableros.find((x) => x.id === c.tableroId);
  if (!t) return falla('El tablero del circuito no existe.');
  const propios = p.circuitos.filter((x) => x.tableroId === t.id && x.tipo !== 'linea_general').map((x) => x.id);
  const vistos = new Set<Id>();
  const orden = [...ordenActual, ...propios].filter((id) => propios.includes(id) && !vistos.has(id) && (vistos.add(id), true));
  const i = orden.indexOf(circuitoId);
  const j = i + delta;
  if (j < 0 || j >= orden.length) return ok(p);
  orden.splice(i, 1);
  orden.splice(j, 0, circuitoId);
  return ok(reemplazarTablero(p, { ...t, ordenManual: orden }), [circuitoId]);
}

/** Vuelve a numerar los circuitos del tablero en el orden del unifilar (según el riel). */
export function restablecerOrden(p: Proyecto, tableroId: Id): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  if (t.ordenManual === undefined) return ok(p);
  const sinOrden: Tablero = { ...t };
  delete sinOrden.ordenManual;
  return ok(reemplazarTablero(p, sinOrden));
}
