/**
 * Índice espacial de la planta (docs/02: grilla hash): tramos y puntos
 * notables por celda, para buscar snaps y elegir entidades sin recorrer todo
 * el dibujo en cada movimiento del mouse.
 */
import type { EntidadPlanta, Id } from '../model/tipos.ts';
import { cajaDe, distanciaASegmento, esquinasTexto, puntosNotables, segmentosDe, textoDe, type Caja } from './geometria.ts';

export type TipoPunto = 'extremo' | 'medio' | 'centro';
const TIPOS_PUNTO: readonly TipoPunto[] = ['extremo', 'medio', 'centro'];

export interface IndicePlanta {
  celda: number;
  entidades: readonly EntidadPlanta[];
  cajas: readonly Caja[];
  /** Tramos [x1, y1, x2, y2] seguidos. */
  segs: Float64Array;
  /** Índice (en `entidades`) de la entidad de cada tramo. */
  segEntidad: Int32Array;
  celdasSeg: Map<number, number[]>;
  /** Tramos que ocupan demasiadas celdas: se revisan siempre. */
  segsGrandes: number[];
  /** Puntos notables [x, y] seguidos, con su tipo y su entidad. */
  pts: Float64Array;
  ptTipo: Uint8Array;
  ptEntidad: Int32Array;
  celdasPt: Map<number, number[]>;
}

const clave = (ix: number, iy: number) => (ix + 1_000_000) * 2_000_003 + (iy + 1_000_000);
const MAX_CELDAS_TRAMO = 256;

/** Indexa las entidades dadas (normalmente, las de capas visibles). */
export function crearIndice(entidades: readonly EntidadPlanta[]): IndicePlanta {
  const listaSegs: number[] = [];
  const segEnt: number[] = [];
  const listaPts: number[] = [];
  const ptTipo: number[] = [];
  const ptEnt: number[] = [];
  const cajas: Caja[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  entidades.forEach((e, i) => {
    const c = cajaDe(e);
    cajas.push(c);
    if (c.minX <= c.maxX) {
      minX = Math.min(minX, c.minX);
      minY = Math.min(minY, c.minY);
      maxX = Math.max(maxX, c.maxX);
      maxY = Math.max(maxY, c.maxY);
    }
    const s = segmentosDe(e);
    for (let k = 0; k < s.length; k += 4) {
      listaSegs.push(s[k] as number, s[k + 1] as number, s[k + 2] as number, s[k + 3] as number);
      segEnt.push(i);
    }
    const pn = puntosNotables(e);
    TIPOS_PUNTO.forEach((tipo, t) => {
      const lista = tipo === 'extremo' ? pn.extremos : tipo === 'medio' ? pn.medios : pn.centros;
      for (const p of lista) {
        listaPts.push(p[0], p[1]);
        ptTipo.push(t);
        ptEnt.push(i);
      }
    });
  });

  const nSegs = segEnt.length;
  const area = Number.isFinite(minX) ? Math.max(1e-6, (maxX - minX) * (maxY - minY)) : 1;
  const celda = Math.min(50, Math.max(0.05, Math.sqrt(area / Math.max(1, nSegs)) * 2));
  const celdasSeg = new Map<number, number[]>();
  const segsGrandes: number[] = [];
  for (let k = 0; k < nSegs; k++) {
    const x1 = listaSegs[4 * k] as number;
    const y1 = listaSegs[4 * k + 1] as number;
    const x2 = listaSegs[4 * k + 2] as number;
    const y2 = listaSegs[4 * k + 3] as number;
    const ix0 = Math.floor(Math.min(x1, x2) / celda);
    const ix1 = Math.floor(Math.max(x1, x2) / celda);
    const iy0 = Math.floor(Math.min(y1, y2) / celda);
    const iy1 = Math.floor(Math.max(y1, y2) / celda);
    if ((ix1 - ix0 + 1) * (iy1 - iy0 + 1) > MAX_CELDAS_TRAMO) {
      segsGrandes.push(k);
      continue;
    }
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iy = iy0; iy <= iy1; iy++) {
        const kc = clave(ix, iy);
        const l = celdasSeg.get(kc);
        if (l) l.push(k);
        else celdasSeg.set(kc, [k]);
      }
    }
  }
  const celdasPt = new Map<number, number[]>();
  for (let k = 0; k < ptTipo.length; k++) {
    const kc = clave(Math.floor((listaPts[2 * k] as number) / celda), Math.floor((listaPts[2 * k + 1] as number) / celda));
    const l = celdasPt.get(kc);
    if (l) l.push(k);
    else celdasPt.set(kc, [k]);
  }
  return {
    celda,
    entidades,
    cajas,
    segs: Float64Array.from(listaSegs),
    segEntidad: Int32Array.from(segEnt),
    celdasSeg,
    segsGrandes,
    pts: Float64Array.from(listaPts),
    ptTipo: Uint8Array.from(ptTipo),
    ptEntidad: Int32Array.from(ptEnt),
    celdasPt,
  };
}

function enCeldas(idx: IndicePlanta, mapa: Map<number, number[]>, x: number, y: number, r: number): Set<number> {
  const out = new Set<number>();
  const ix0 = Math.floor((x - r) / idx.celda);
  const ix1 = Math.floor((x + r) / idx.celda);
  const iy0 = Math.floor((y - r) / idx.celda);
  const iy1 = Math.floor((y + r) / idx.celda);
  // Con un radio enorme frente a la celda no conviene recorrer celdas: se recorre todo.
  if ((ix1 - ix0 + 1) * (iy1 - iy0 + 1) > 4096) {
    const total = mapa === idx.celdasSeg ? idx.segEntidad.length : idx.ptTipo.length;
    for (let k = 0; k < total; k++) out.add(k);
    return out;
  }
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iy = iy0; iy <= iy1; iy++) for (const k of mapa.get(clave(ix, iy)) ?? []) out.add(k);
  }
  return out;
}

/** Tramos a menos de `r` del punto. */
export function tramosCerca(idx: IndicePlanta, x: number, y: number, r: number): number[] {
  const cand = enCeldas(idx, idx.celdasSeg, x, y, r);
  for (const k of idx.segsGrandes) cand.add(k);
  const s = idx.segs;
  return [...cand].filter((k) => distanciaASegmento(x, y, s[4 * k] as number, s[4 * k + 1] as number, s[4 * k + 2] as number, s[4 * k + 3] as number) <= r);
}

/** Puntos notables a menos de `r`, del más cercano al más lejano. */
export function puntosCerca(idx: IndicePlanta, x: number, y: number, r: number): { k: number; tipo: TipoPunto; d: number }[] {
  const out: { k: number; tipo: TipoPunto; d: number }[] = [];
  for (const k of enCeldas(idx, idx.celdasPt, x, y, r)) {
    const d = Math.hypot((idx.pts[2 * k] as number) - x, (idx.pts[2 * k + 1] as number) - y);
    if (d <= r) out.push({ k, tipo: TIPOS_PUNTO[idx.ptTipo[k] as number] as TipoPunto, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/** La entidad bajo el cursor (tramo más cercano o texto que lo contiene), entre las que se pueden elegir. */
export function entidadEn(idx: IndicePlanta, x: number, y: number, tol: number, elegible: (e: EntidadPlanta) => boolean = () => true): Id | null {
  let mejor: { id: Id; d: number } | null = null;
  for (const k of tramosCerca(idx, x, y, tol)) {
    const e = idx.entidades[idx.segEntidad[k] as number];
    if (!e || !elegible(e)) continue;
    const s = idx.segs;
    const d = distanciaASegmento(x, y, s[4 * k] as number, s[4 * k + 1] as number, s[4 * k + 2] as number, s[4 * k + 3] as number);
    if (!mejor || d < mejor.d) mejor = { id: e.id, d };
  }
  if (mejor) return mejor.id;
  // Textos: si el cursor cae dentro de su rectángulo.
  for (const e of idx.entidades) {
    if (e.tipo !== 'texto' || !elegible(e)) continue;
    const t = textoDe(e);
    if (t && dentroDePoligono(x, y, esquinasTexto(t))) return e.id;
  }
  return null;
}

function dentroDePoligono(x: number, y: number, pts: readonly [number, number][]): boolean {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i] as [number, number];
    const [xj, yj] = pts[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function tramoTocaCaja(x1: number, y1: number, x2: number, y2: number, c: Caja): boolean {
  // Liang-Barsky: recorte del tramo contra la caja.
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const prueba = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return prueba(-dx, x1 - c.minX) && prueba(dx, c.maxX - x1) && prueba(-dy, y1 - c.minY) && prueba(dy, c.maxY - y1);
}

/**
 * Selección por ventana (como en CAD): `cruce` false = las entidades que
 * quedan enteras adentro; true = además las que la ventana toca.
 */
export function entidadesEnVentana(idx: IndicePlanta, v: Caja, cruce: boolean, elegible: (e: EntidadPlanta) => boolean = () => true): Id[] {
  const out: Id[] = [];
  idx.entidades.forEach((e, i) => {
    if (!elegible(e)) return;
    const c = idx.cajas[i] as Caja;
    if (!(c.minX <= c.maxX)) return;
    const adentro = c.minX >= v.minX && c.maxX <= v.maxX && c.minY >= v.minY && c.maxY <= v.maxY;
    if (adentro) {
      out.push(e.id);
      return;
    }
    if (!cruce || c.maxX < v.minX || c.minX > v.maxX || c.maxY < v.minY || c.minY > v.maxY) return;
    if (e.tipo === 'texto') {
      out.push(e.id);
      return;
    }
    const s = segmentosDe(e);
    for (let k = 0; k < s.length; k += 4) {
      if (tramoTocaCaja(s[k] as number, s[k + 1] as number, s[k + 2] as number, s[k + 3] as number, v)) {
        out.push(e.id);
        return;
      }
    }
  });
  return out;
}

/** `entidadEn` sobre varios índices (uno por capa): la más cercana. */
export function entidadEnVarios(indices: readonly IndicePlanta[], x: number, y: number, tol: number, elegible: (e: EntidadPlanta) => boolean = () => true): Id | null {
  let mejor: { id: Id; d: number } | null = null;
  for (const idx of indices) {
    for (const k of tramosCerca(idx, x, y, tol)) {
      const e = idx.entidades[idx.segEntidad[k] as number];
      if (!e || !elegible(e)) continue;
      const s = idx.segs;
      const d = distanciaASegmento(x, y, s[4 * k] as number, s[4 * k + 1] as number, s[4 * k + 2] as number, s[4 * k + 3] as number);
      if (!mejor || d < mejor.d) mejor = { id: e.id, d };
    }
  }
  if (mejor) return mejor.id;
  for (const idx of indices) {
    const id = entidadEn(idx, x, y, 0, (e) => e.tipo === 'texto' && elegible(e));
    if (id) return id;
  }
  return null;
}
