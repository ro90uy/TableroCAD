/**
 * Lo eléctrico de la planta (Fase 6): símbolos y trazados de circuitos.
 * Funciones puras, como las de core/tablero: devuelven el proyecto nuevo o
 * el motivo por el que no se puede.
 */
import type { ResultadoProyecto } from '../calc/tipos.ts';
import { CATALOGO } from '../catalogo/catalogo.ts';
import type { Catalogo } from '../catalogo/tipos.ts';
import { nuevoId, type GeneradorId } from '../model/ids.ts';
import type { Circuito, Estado, Id, Planta, Proyecto, Punto2, SimboloPlanta, TipoSimboloPlanta, TrazadoPlanta } from '../model/tipos.ts';
import type { ResultadoOperacion } from '../tablero/operaciones.ts';
import { ordenCircuitos } from '../unifilar/estructura.ts';
import { distancia } from './geometria.ts';
import { TOLERANCIA_UNION_M } from './longitud.ts';

const ok = (proyecto: Proyecto, ids: Id[] = []): ResultadoOperacion => ({ ok: true, proyecto, ids });
const falla = (motivo: string): ResultadoOperacion => ({ ok: false, motivo });
const conPlanta = (p: Proyecto, planta: Planta): Proyecto => ({ ...p, planta });
const puntoValido = (q: Punto2) => Number.isFinite(q[0]) && Number.isFinite(q[1]);

// ---- Colores y referencias de los circuitos ----

/**
 * Colores de los circuitos en la planta, con su color del DXF (índice ACI).
 * Convención de dibujo, no normativa: cada circuito toma el siguiente.
 */
export const COLORES_CIRCUITO: readonly { hex: string; aci: number }[] = [
  { hex: '#d62828', aci: 1 },
  { hex: '#1d4ed8', aci: 5 },
  { hex: '#15803d', aci: 3 },
  { hex: '#e07000', aci: 30 },
  { hex: '#7c3aed', aci: 190 },
  { hex: '#0e8fa8', aci: 4 },
  { hex: '#c026d3', aci: 6 },
  { hex: '#4d7c0f', aci: 70 },
];

/** Color de cada circuito: por su orden en el proyecto. */
export function coloresCircuitos(p: Proyecto): Map<Id, { hex: string; aci: number }> {
  return new Map(p.circuitos.map((c, i) => [c.id, COLORES_CIRCUITO[i % COLORES_CIRCUITO.length] as { hex: string; aci: number }]));
}

/**
 * Referencia de cada circuito en los planos, numerada como en el unifilar
 * (C1, C2… por tablero; LG la línea general). Con más de un tablero lleva el
 * nombre del tablero adelante: "TS1-C2".
 */
export function referenciasCircuitos(p: Proyecto, res: ResultadoProyecto | null, catalogo: Catalogo = CATALOGO): Map<Id, string> {
  const r = new Map<Id, string>();
  const varios = p.tableros.length > 1;
  for (const t of p.tableros) {
    const deEste = p.circuitos.filter((c) => c.tableroId === t.id && c.tipo !== 'linea_general');
    const orden = res ? ordenCircuitos(p, t.id, res, catalogo) : [];
    const ids = [...orden.filter((id) => deEste.some((c) => c.id === id)), ...deEste.map((c) => c.id).filter((id) => !orden.includes(id))];
    ids.forEach((id, i) => r.set(id, `${varios ? `${t.nombre}-` : ''}C${i + 1}`));
  }
  for (const c of p.circuitos) if (c.tipo === 'linea_general') r.set(c.id, 'LG');
  return r;
}

// ---- Símbolos ----

export interface DatosSimbolo {
  tipo: TipoSimboloPlanta;
  pos: Punto2;
  rot: number;
  estado: Estado;
  circuitoId?: Id | null;
  tableroId?: Id | null;
}

function revisarVinculos(p: Proyecto, tipo: TipoSimboloPlanta, circuitoId: Id | null | undefined, tableroId: Id | null | undefined, id?: Id): string | null {
  if (tipo === 'tablero') {
    if (!tableroId) return 'Elegí qué tablero del proyecto es.';
    const t = p.tableros.find((x) => x.id === tableroId);
    if (!t) return 'El tablero no existe.';
    if (p.planta.simbolos.some((s) => s.id !== id && s.tipo === 'tablero' && s.tableroId === tableroId)) return `"${t.nombre}" ya está en la planta.`;
    return null;
  }
  if (circuitoId && !p.circuitos.some((c) => c.id === circuitoId)) return 'El circuito no existe.';
  return null;
}

/** Arma el símbolo con sus vínculos según el tipo: el de tablero lleva tablero; los demás, circuito. */
function armarSimbolo(id: Id, d: DatosSimbolo): SimboloPlanta {
  const s: SimboloPlanta = { id, tipo: d.tipo, pos: d.pos, rot: d.rot, estado: d.estado };
  if (d.tipo === 'tablero') {
    if (d.tableroId) s.tableroId = d.tableroId;
  } else if (d.circuitoId) s.circuitoId = d.circuitoId;
  return s;
}

export function agregarSimbolo(p: Proyecto, d: DatosSimbolo, generarId: GeneradorId = nuevoId): ResultadoOperacion {
  if (!puntoValido(d.pos) || !Number.isFinite(d.rot)) return falla('El símbolo no tiene una posición válida.');
  const motivo = revisarVinculos(p, d.tipo, d.circuitoId, d.tableroId);
  if (motivo) return falla(motivo);
  const s = armarSimbolo(generarId(), d);
  return ok(conPlanta(p, { ...p.planta, simbolos: [...p.planta.simbolos, s] }), [s.id]);
}

export type CambiosSimbolo = Partial<Omit<DatosSimbolo, 'tipo'>> & { tipo?: TipoSimboloPlanta };

export function cambiarSimbolo(p: Proyecto, id: Id, cambios: CambiosSimbolo): ResultadoOperacion {
  const s = p.planta.simbolos.find((x) => x.id === id);
  if (!s) return falla('El símbolo no existe.');
  const d: DatosSimbolo = {
    tipo: cambios.tipo ?? s.tipo,
    pos: cambios.pos ?? s.pos,
    rot: cambios.rot ?? s.rot,
    estado: cambios.estado ?? s.estado,
    circuitoId: cambios.circuitoId !== undefined ? cambios.circuitoId : (s.circuitoId ?? null),
    tableroId: cambios.tableroId !== undefined ? cambios.tableroId : (s.tableroId ?? null),
  };
  if (!puntoValido(d.pos) || !Number.isFinite(d.rot)) return falla('El símbolo no tiene una posición válida.');
  if ((d.tipo === 'tablero') !== (s.tipo === 'tablero')) return falla('Un tablero no se puede cambiar por otro símbolo (ni al revés): borralo y poné el que corresponde.');
  const motivo = revisarVinculos(p, d.tipo, d.circuitoId, d.tableroId, id);
  if (motivo) return falla(motivo);
  const nuevo = armarSimbolo(id, d);
  const simbolos = p.planta.simbolos.map((x) => (x.id === id ? nuevo : x));
  const trazados = distancia(s.pos, d.pos) > 1e-12 ? arrastrarTrazados(p.planta.trazados, s.pos, d.pos) : p.planta.trazados;
  return ok(conPlanta(p, { ...p.planta, simbolos, trazados }), [id]);
}

/**
 * Los trazados siguen al símbolo que se mueve: cada vértice que estaba en el
 * punto del símbolo (a menos de la tolerancia con que se unen los trazados)
 * pasa al punto nuevo. Sirve para cualquier circuito: del símbolo del tablero
 * salen todos. Un trazado que queda sin largo (todos sus puntos en el mismo
 * lugar) se borra.
 */
function arrastrarTrazados(trazados: readonly TrazadoPlanta[], desde: Punto2, hasta: Punto2): TrazadoPlanta[] {
  const r: TrazadoPlanta[] = [];
  for (const t of trazados) {
    if (!t.puntos.some((q) => distancia(q, desde) <= TOLERANCIA_UNION_M)) {
      r.push(t);
      continue;
    }
    const puntos = limpiar(t.puntos.map((q) => (distancia(q, desde) <= TOLERANCIA_UNION_M ? hasta : q)));
    if (puntos.length >= 2) r.push({ ...t, puntos });
  }
  return r;
}

// ---- Trazados ----

/** Saca los puntos repetidos seguidos. */
function limpiar(puntos: readonly Punto2[]): Punto2[] {
  return puntos.filter((q, i) => i === 0 || distancia(q, puntos[i - 1] as Punto2) > 1e-9);
}

/**
 * Si el circuito no tiene longitud cargada, pasa a tomarla de la planta: es
 * lo que espera quien dibuja su recorrido. Una longitud cargada a mano se respeta.
 */
function usarPlantaSiFalta(circuitos: readonly Circuito[], circuitoId: Id): Circuito[] {
  return circuitos.map((c) => (c.id === circuitoId && c.longitud.modo === 'manual' && c.longitud.m === null ? { ...c, longitud: { modo: 'planta' } } : c));
}

export function agregarTrazado(
  p: Proyecto,
  d: { circuitoId: Id; puntos: readonly Punto2[]; estado: Estado },
  generarId: GeneradorId = nuevoId,
): ResultadoOperacion {
  if (!p.circuitos.some((c) => c.id === d.circuitoId)) return falla('Elegí el circuito del trazado.');
  const puntos = limpiar(d.puntos);
  if (!puntos.every(puntoValido)) return falla('El trazado no tiene puntos válidos.');
  if (puntos.length < 2) return falla('El trazado necesita al menos dos puntos distintos.');
  const t: TrazadoPlanta = { id: generarId(), circuitoId: d.circuitoId, puntos, estado: d.estado };
  return ok({ ...conPlanta(p, { ...p.planta, trazados: [...p.planta.trazados, t] }), circuitos: usarPlantaSiFalta(p.circuitos, d.circuitoId) }, [t.id]);
}

export function cambiarTrazado(p: Proyecto, id: Id, cambios: Partial<Pick<TrazadoPlanta, 'circuitoId' | 'puntos' | 'estado'>>): ResultadoOperacion {
  const t = p.planta.trazados.find((x) => x.id === id);
  if (!t) return falla('El trazado no existe.');
  if (cambios.circuitoId !== undefined && !p.circuitos.some((c) => c.id === cambios.circuitoId)) return falla('El circuito no existe.');
  const puntos = cambios.puntos ? limpiar(cambios.puntos) : t.puntos;
  if (!puntos.every(puntoValido)) return falla('El trazado no tiene puntos válidos.');
  if (puntos.length < 2) return falla('El trazado necesita al menos dos puntos distintos.');
  const nuevo: TrazadoPlanta = { ...t, ...cambios, puntos };
  const circuitos = cambios.circuitoId ? usarPlantaSiFalta(p.circuitos, cambios.circuitoId) : p.circuitos;
  return ok({ ...conPlanta(p, { ...p.planta, trazados: p.planta.trazados.map((x) => (x.id === id ? nuevo : x)) }), circuitos }, [id]);
}

/** Mueve un vértice de un trazado (estirarlo). */
export function moverVertice(p: Proyecto, id: Id, indice: number, punto: Punto2): ResultadoOperacion {
  const t = p.planta.trazados.find((x) => x.id === id);
  if (!t) return falla('El trazado no existe.');
  if (!Number.isInteger(indice) || indice < 0 || indice >= t.puntos.length) return falla('Ese punto no es del trazado.');
  return cambiarTrazado(p, id, { puntos: t.puntos.map((q, i) => (i === indice ? punto : q)) });
}

// ---- Varios ----

/** Borra de la planta lo que esté en `ids`: entidades (salvo las de capas bloqueadas), símbolos y trazados. */
export function borrarDePlanta(p: Proyecto, ids: readonly Id[]): ResultadoOperacion {
  const set = new Set(ids);
  const bloqueadas = new Set(p.planta.capas.filter((c) => c.bloqueada).map((c) => c.id));
  const pl = p.planta;
  const entidades = pl.entidades.filter((e) => !set.has(e.id) || bloqueadas.has(e.capaId));
  const simbolos = pl.simbolos.filter((s) => !set.has(s.id));
  const trazados = pl.trazados.filter((t) => !set.has(t.id));
  if (entidades.length === pl.entidades.length && simbolos.length === pl.simbolos.length && trazados.length === pl.trazados.length) return ok(p, []);
  return ok(conPlanta(p, { ...pl, entidades, simbolos, trazados }), []);
}

export function cambiarTamanoSimbolos(p: Proyecto, m: number): ResultadoOperacion {
  if (!(Number.isFinite(m) && m > 0)) return falla('El tamaño de los símbolos tiene que ser mayor que 0.');
  return ok(conPlanta(p, { ...p.planta, tamanoSimbolosM: m }), []);
}

/** Cambia el estado de símbolos y trazados. */
export function cambiarEstadoEnPlanta(p: Proyecto, ids: readonly Id[], estado: Estado): ResultadoOperacion {
  const set = new Set(ids);
  const pl = p.planta;
  return ok(
    conPlanta(p, {
      ...pl,
      simbolos: pl.simbolos.map((s) => (set.has(s.id) ? { ...s, estado } : s)),
      trazados: pl.trazados.map((t) => (set.has(t.id) ? { ...t, estado } : t)),
    }),
    [...ids],
  );
}
