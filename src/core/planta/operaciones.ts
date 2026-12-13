/**
 * Operaciones de la planta (Fase 5): entidades, capas, importación de DXF y
 * corrección de escala. Funciones puras, como las de core/tablero: devuelven
 * el proyecto nuevo o el motivo por el que no se puede.
 */
import { nuevoId, type GeneradorId } from '../model/ids.ts';
import type { CapaPlanta, EntidadPlanta, EntidadPlantaNueva, Id, Planta, Proyecto, Punto2, UnidadDxf } from '../model/tipos.ts';
import type { ResultadoOperacion } from '../tablero/operaciones.ts';
import type { CapaDxf, EntidadDxfConvertida } from './dxf.ts';
import { escalarEntidad } from './geometria.ts';

const ok = (proyecto: Proyecto, ids: Id[] = []): ResultadoOperacion => ({ ok: true, proyecto, ids });
const falla = (motivo: string): ResultadoOperacion => ({ ok: false, motivo });
const conPlanta = (p: Proyecto, planta: Planta): Proyecto => ({ ...p, planta });

/** Colores de las capas que crea la app (no vienen de un DXF). */
export const COLOR_CAPA_NUEVA = '#1f5fae';
export const NOMBRE_CAPA_DIBUJO = 'Dibujo';

function geometriaValida(e: EntidadPlantaNueva): boolean {
  const ok2 = (p: Punto2) => Number.isFinite(p[0]) && Number.isFinite(p[1]);
  switch (e.tipo) {
    case 'linea':
      return ok2(e.a) && ok2(e.b) && (e.a[0] !== e.b[0] || e.a[1] !== e.b[1]);
    case 'polilinea':
      return e.puntos.length >= 2 && e.puntos.every(ok2);
    case 'arco':
    case 'circulo':
      return ok2(e.centro) && e.radio > 0;
    case 'texto':
      return ok2(e.pos) && e.texto.trim() !== '' && e.altura > 0 && Number.isFinite(e.rotacion);
    case 'muro':
      return ok2(e.a) && ok2(e.b) && e.espesor > 0 && (e.a[0] !== e.b[0] || e.a[1] !== e.b[1]);
    case 'cota':
      return ok2(e.a) && ok2(e.b) && e.altura > 0 && Number.isFinite(e.desplazamiento) && (e.a[0] !== e.b[0] || e.a[1] !== e.b[1]);
    case 'sombreado':
      return e.contornos.length > 0 && e.contornos.every((c) => c.length >= 3 && c.every(ok2));
  }
}

/** Agrega entidades dibujadas. Las capas tienen que existir y no estar bloqueadas. */
export function agregarEntidades(p: Proyecto, nuevas: readonly EntidadPlantaNueva[], generarId: GeneradorId = nuevoId): ResultadoOperacion {
  const capas = new Map(p.planta.capas.map((c) => [c.id, c]));
  for (const e of nuevas) {
    const c = capas.get(e.capaId);
    if (!c) return falla('La capa no existe.');
    if (c.bloqueada) return falla(`La capa "${c.nombre}" está bloqueada.`);
    if (!geometriaValida(e)) return falla('La entidad no tiene una geometría válida.');
  }
  const conId = nuevas.map((e) => ({ ...e, id: generarId() }) as EntidadPlanta);
  return ok(conPlanta(p, { ...p.planta, entidades: [...p.planta.entidades, ...conId] }), conId.map((e) => e.id));
}

/** Borra entidades. Las de capas bloqueadas no se tocan. */
export function borrarEntidades(p: Proyecto, ids: readonly Id[]): ResultadoOperacion {
  const set = new Set(ids);
  const bloqueadas = new Set(p.planta.capas.filter((c) => c.bloqueada).map((c) => c.id));
  const entidades = p.planta.entidades.filter((e) => !set.has(e.id) || bloqueadas.has(e.capaId));
  if (entidades.length === p.planta.entidades.length) return ok(p, []);
  return ok(conPlanta(p, { ...p.planta, entidades }), []);
}

/** Pasa entidades a otra capa (no desde ni hacia una capa bloqueada). */
export function moverACapa(p: Proyecto, ids: readonly Id[], capaId: Id): ResultadoOperacion {
  const destino = p.planta.capas.find((c) => c.id === capaId);
  if (!destino) return falla('La capa no existe.');
  if (destino.bloqueada) return falla(`La capa "${destino.nombre}" está bloqueada.`);
  const set = new Set(ids);
  const bloqueadas = new Set(p.planta.capas.filter((c) => c.bloqueada).map((c) => c.id));
  const entidades = p.planta.entidades.map((e) => (set.has(e.id) && !bloqueadas.has(e.capaId) ? { ...e, capaId } : e));
  return ok(conPlanta(p, { ...p.planta, entidades }), [...ids]);
}

/** Nombre de capa que no está usado: "Capa", "Capa 2"… */
export function nombreLibre(capas: readonly CapaPlanta[], base: string): string {
  const usados = new Set(capas.map((c) => c.nombre.toLowerCase()));
  if (!usados.has(base.toLowerCase())) return base;
  let n = 2;
  while (usados.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

export function agregarCapa(p: Proyecto, nombre: string, color = COLOR_CAPA_NUEVA, generarId: GeneradorId = nuevoId): ResultadoOperacion {
  const limpio = nombre.trim();
  if (limpio === '') return falla('El nombre de la capa no puede quedar vacío.');
  if (p.planta.capas.some((c) => c.nombre.toLowerCase() === limpio.toLowerCase())) return falla(`Ya hay una capa "${limpio}".`);
  const capa: CapaPlanta = { id: generarId(), nombre: limpio, visible: true, bloqueada: false, color };
  return ok(conPlanta(p, { ...p.planta, capas: [...p.planta.capas, capa] }), [capa.id]);
}

/** La capa para dibujar: la que se pide si existe; si no, "Dibujo" (se crea si hace falta). */
export function asegurarCapaDibujo(p: Proyecto, generarId: GeneradorId = nuevoId): ResultadoOperacion {
  const existente = p.planta.capas.find((c) => c.nombre === NOMBRE_CAPA_DIBUJO);
  return existente ? ok(p, [existente.id]) : agregarCapa(p, NOMBRE_CAPA_DIBUJO, COLOR_CAPA_NUEVA, generarId);
}

export function cambiarCapa(p: Proyecto, id: Id, cambios: Partial<Pick<CapaPlanta, 'nombre' | 'visible' | 'bloqueada' | 'color'>>): ResultadoOperacion {
  const c = p.planta.capas.find((x) => x.id === id);
  if (!c) return falla('La capa no existe.');
  if (cambios.nombre !== undefined) {
    const limpio = cambios.nombre.trim();
    if (limpio === '') return falla('El nombre de la capa no puede quedar vacío.');
    if (p.planta.capas.some((x) => x.id !== id && x.nombre.toLowerCase() === limpio.toLowerCase())) return falla(`Ya hay una capa "${limpio}".`);
    cambios = { ...cambios, nombre: limpio };
  }
  if (cambios.color !== undefined && !/^#[0-9a-f]{6}$/i.test(cambios.color)) return falla('El color tiene que ser #rrggbb.');
  return ok(conPlanta(p, { ...p.planta, capas: p.planta.capas.map((x) => (x.id === id ? { ...x, ...cambios } : x)) }), [id]);
}

/** Borra una capa con todo lo que tiene dibujado. */
export function borrarCapa(p: Proyecto, id: Id): ResultadoOperacion {
  if (!p.planta.capas.some((c) => c.id === id)) return falla('La capa no existe.');
  return ok(
    conPlanta(p, {
      ...p.planta,
      capas: p.planta.capas.filter((c) => c.id !== id),
      entidades: p.planta.entidades.filter((e) => e.capaId !== id),
    }),
    [],
  );
}

export interface ImportacionPlanta {
  capas: readonly CapaDxf[];
  /** Entidades ya en metros. */
  entidades: readonly EntidadDxfConvertida[];
  unidad: UnidadDxf;
  factor: number;
}

/**
 * Agrega a la planta lo importado de un DXF. Las capas se juntan por nombre
 * con las que ya hay (sin distinguir mayúsculas); las nuevas toman el color y
 * la visibilidad del archivo.
 */
export function importarPlanta(p: Proyecto, imp: ImportacionPlanta, generarId: GeneradorId = nuevoId): ResultadoOperacion {
  if (imp.entidades.length === 0) return falla('El DXF no tiene nada que se pueda importar en el espacio modelo.');
  if (!(imp.factor > 0)) return falla('La escala tiene que ser mayor que 0.');
  const capas = [...p.planta.capas];
  const idDeNombre = new Map(capas.map((c) => [c.nombre.toLowerCase(), c.id]));
  for (const c of imp.capas) {
    if (idDeNombre.has(c.nombre.toLowerCase())) continue;
    const nueva: CapaPlanta = { id: generarId(), nombre: c.nombre, visible: c.visible, bloqueada: false, color: c.color };
    capas.push(nueva);
    idDeNombre.set(c.nombre.toLowerCase(), nueva.id);
  }
  const nuevas: EntidadPlanta[] = imp.entidades.map((e) => {
    const { capaNombre, ...resto } = e;
    const capaId = idDeNombre.get(capaNombre.toLowerCase()) ?? '';
    return { ...resto, id: generarId(), capaId } as EntidadPlanta;
  });
  return ok(
    conPlanta(p, { ...p.planta, capas, entidades: [...p.planta.entidades, ...nuevas], unidadesDxf: imp.unidad, escalaAMetros: imp.factor }),
    nuevas.map((e) => e.id),
  );
}

/**
 * Corrige la escala de toda la planta respecto de `base`: el dibujo, los
 * símbolos y los trazados (por ejemplo, después de medir una distancia conocida).
 */
export function escalarPlanta(p: Proyecto, factor: number, base: Punto2 = [0, 0]): ResultadoOperacion {
  if (!(Number.isFinite(factor) && factor > 0)) return falla('La escala tiene que ser un número mayor que 0.');
  if (factor === 1) return ok(p, []);
  const pt = (q: Punto2): Punto2 => [base[0] + (q[0] - base[0]) * factor, base[1] + (q[1] - base[1]) * factor];
  const pl = p.planta;
  return ok(
    conPlanta(p, {
      ...pl,
      entidades: pl.entidades.map((e) => escalarEntidad(e, factor, base)),
      simbolos: pl.simbolos.map((s) => ({ ...s, pos: pt(s.pos) })),
      trazados: pl.trazados.map((t) => ({ ...t, puntos: t.puntos.map(pt) })),
      escalaAMetros: pl.escalaAMetros * factor,
    }),
    [],
  );
}
