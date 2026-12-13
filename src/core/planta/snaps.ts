/**
 * Snaps del dibujo (docs/01 §4): extremo, punto medio, centro, intersección,
 * cercano (el punto más próximo sobre un tramo) y grilla, más el modo ortogonal. El radio de búsqueda llega en metros (la
 * interfaz lo calcula a partir de unos píxeles y el zoom).
 */
import type { Punto2 } from '../model/tipos.ts';
import { interseccion } from './geometria.ts';
import { puntosCerca, tramosCerca, type IndicePlanta } from './indice.ts';

export type TipoSnap = 'extremo' | 'medio' | 'centro' | 'interseccion' | 'cercano' | 'grilla';

export interface OpcionesSnap {
  extremo: boolean;
  medio: boolean;
  centro: boolean;
  interseccion: boolean;
  /** Punto más próximo sobre un tramo: solo si no hay otro punto notable cerca. */
  cercano: boolean;
  grilla: boolean;
  /** Paso de la grilla, en metros. */
  pasoGrilla: number;
}

export const SNAPS_POR_DEFECTO: OpcionesSnap = { extremo: true, medio: true, centro: true, interseccion: true, cercano: false, grilla: false, pasoGrilla: 0.05 };

export interface Snap {
  punto: Punto2;
  tipo: TipoSnap;
}

/** Más tramos que esto cerca del cursor no se cruzan entre sí (sería lento y no ayuda). */
const MAX_TRAMOS_INTERSECCION = 80;

/**
 * El mejor punto de enganche cerca de `p`: el más cercano entre extremos,
 * centros, intersecciones y medios (los medios ceden un poco ante los otros).
 * Si no hay ninguno y la grilla está activa, el punto de la grilla.
 */
export function buscarSnap(indices: IndicePlanta | readonly IndicePlanta[] | null, p: Punto2, radio: number, op: OpcionesSnap): Snap | null {
  let mejor: (Snap & { d: number }) | null = null;
  const considerar = (punto: Punto2, tipo: TipoSnap, d: number) => {
    const peso = tipo === 'medio' ? d * 1.25 : d;
    if (!mejor || peso < mejor.d) mejor = { punto, tipo, d: peso };
  };
  const lista: readonly IndicePlanta[] = indices === null ? [] : Array.isArray(indices) ? indices : [indices as IndicePlanta];
  // Tramos cercanos de todos los índices (las intersecciones también valen entre capas).
  const tramos: number[] = [];
  for (const idx of lista) {
    for (const c of puntosCerca(idx, p[0], p[1], radio)) {
      if (!op[c.tipo]) continue;
      considerar([idx.pts[2 * c.k] as number, idx.pts[2 * c.k + 1] as number], c.tipo, c.d);
    }
    if ((op.interseccion || op.cercano) && tramos.length <= 4 * MAX_TRAMOS_INTERSECCION) {
      for (const k of tramosCerca(idx, p[0], p[1], radio)) {
        tramos.push(idx.segs[4 * k] as number, idx.segs[4 * k + 1] as number, idx.segs[4 * k + 2] as number, idx.segs[4 * k + 3] as number);
      }
    }
  }
  if (op.interseccion && tramos.length / 4 <= MAX_TRAMOS_INTERSECCION) {
    const s = tramos;
    for (let a = 0; a < s.length; a += 4) {
      for (let b = a + 4; b < s.length; b += 4) {
        const q = interseccion(
          s[a] as number, s[a + 1] as number, s[a + 2] as number, s[a + 3] as number,
          s[b] as number, s[b + 1] as number, s[b + 2] as number, s[b + 3] as number,
        );
        if (!q) continue;
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d <= radio) considerar(q, 'interseccion', d);
      }
    }
  }
  if (mejor) {
    const m: Snap & { d: number } = mejor;
    return { punto: m.punto, tipo: m.tipo };
  }
  // Cercano: el punto más próximo sobre los tramos cercanos, si no hubo otro.
  if (op.cercano) {
    let cerca: (Snap & { d: number }) | null = null;
    for (let a = 0; a < tramos.length; a += 4) {
      const q = proyectar(p, tramos[a] as number, tramos[a + 1] as number, tramos[a + 2] as number, tramos[a + 3] as number);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d <= radio && (!cerca || d < cerca.d)) cerca = { punto: q, tipo: 'cercano', d };
    }
    if (cerca) return { punto: cerca.punto, tipo: 'cercano' };
  }
  if (op.grilla && op.pasoGrilla > 0) return { punto: enGrilla(p, op.pasoGrilla), tipo: 'grilla' };
  return null;
}

/** Punto del tramo más cercano a `p`. */
function proyectar(p: Punto2, x1: number, y1: number, x2: number, y2: number): Punto2 {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 < 1e-24 ? 0 : Math.max(0, Math.min(1, ((p[0] - x1) * dx + (p[1] - y1) * dy) / l2));
  return [x1 + t * dx, y1 + t * dy];
}

export function enGrilla(p: Punto2, paso: number): Punto2 {
  return [Math.round(p[0] / paso) * paso, Math.round(p[1] / paso) * paso];
}

/** Modo ortogonal: el punto queda en la horizontal o la vertical de `desde`, la más cercana. */
export function orto(desde: Punto2, p: Punto2): Punto2 {
  return Math.abs(p[0] - desde[0]) >= Math.abs(p[1] - desde[1]) ? [p[0], desde[1]] : [desde[0], p[1]];
}

/** Punto a `d` metros de `desde`, en la dirección de `hacia` (largo tipeado). */
export function aDistancia(desde: Punto2, hacia: Punto2, d: number): Punto2 {
  const l = Math.hypot(hacia[0] - desde[0], hacia[1] - desde[1]);
  if (l < 1e-12) return [desde[0] + d, desde[1]];
  return [desde[0] + ((hacia[0] - desde[0]) / l) * d, desde[1] + ((hacia[1] - desde[1]) / l) * d];
}
