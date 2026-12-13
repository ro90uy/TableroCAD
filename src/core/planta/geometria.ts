/**
 * Geometría de las entidades de la planta (en metros): tramos para dibujar e
 * indexar, cajas, puntos notables para los snaps, cotas y transformaciones.
 */
import type { EntidadPlanta, Punto2 } from '../model/tipos.ts';
import { fmt } from '../norma/dato.ts';

export interface Caja {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const CAJA_VACIA: Caja = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

export function ampliarCaja(c: Caja, x: number, y: number): Caja {
  return { minX: Math.min(c.minX, x), minY: Math.min(c.minY, y), maxX: Math.max(c.maxX, x), maxY: Math.max(c.maxY, y) };
}

export function cajaVacia(c: Caja): boolean {
  return !(c.minX <= c.maxX && c.minY <= c.maxY);
}

export function unirCajas(a: Caja, b: Caja): Caja {
  return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) };
}

export const distancia = (a: Punto2, b: Punto2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Paso angular máximo al pasar arcos a tramos (5°). */
const PASO_ARCO = Math.PI / 36;

/** Barrido de un arco antihorario de `inicio` a `fin`, en (0, 2π]. */
export function barrido(inicio: number, fin: number): number {
  let b = (fin - inicio) % (2 * Math.PI);
  if (b <= 1e-12) b += 2 * Math.PI;
  return b;
}

/** Puntos de un arco antihorario, del inicio al fin. */
export function puntosArco(c: Punto2, r: number, inicio: number, fin: number, paso = PASO_ARCO): Punto2[] {
  const b = barrido(inicio, fin);
  const n = Math.max(2, Math.ceil(b / paso));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = inicio + (b * i) / n;
    return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)] as Punto2;
  });
}

/**
 * Arco que pasa por tres puntos: empieza en `a`, pasa por `m` y termina en
 * `b` (como la herramienta de arco de los programas de CAD). Se guarda
 * antihorario: si los puntos van en sentido horario, inicio y fin se
 * intercambian. null si los puntos están alineados o repetidos.
 */
export function arcoPorTresPuntos(a: Punto2, m: Punto2, b: Punto2): { centro: Punto2; radio: number; inicio: number; fin: number } | null {
  const [ax, ay] = a;
  const [mx, my] = m;
  const [bx, by] = b;
  const d = 2 * (ax * (my - by) + mx * (by - ay) + bx * (ay - my));
  const escala = Math.max(distancia(a, m), distancia(m, b), distancia(a, b));
  if (!(escala > 1e-9) || Math.abs(d) <= 1e-9 * escala * escala) return null;
  const a2 = ax * ax + ay * ay;
  const m2 = mx * mx + my * my;
  const b2 = bx * bx + by * by;
  const centro: Punto2 = [(a2 * (my - by) + m2 * (by - ay) + b2 * (ay - my)) / d, (a2 * (bx - mx) + m2 * (ax - bx) + b2 * (mx - ax)) / d];
  const radio = distancia(centro, a);
  const ang = (q: Punto2) => Math.atan2(q[1] - centro[1], q[0] - centro[0]);
  // d > 0: a → m → b va antihorario.
  return d > 0 ? { centro, radio, inicio: ang(a), fin: ang(b) } : { centro, radio, inicio: ang(b), fin: ang(a) };
}

/** Si un punto está dentro de un polígono (regla par-impar). */
export function dentroDePoligono(p: Punto2, poligono: readonly Punto2[]): boolean {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i] as Punto2;
    const [xj, yj] = poligono[j] as Punto2;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/**
 * Rellenos de un sombreado con la regla par-impar: cada contorno que está
 * dentro de una cantidad par de otros (0, 2…) es un exterior, y sus huecos son
 * los de la profundidad siguiente que quedan dentro de él.
 */
export function anidarContornos(contornos: readonly Punto2[][]): { exterior: Punto2[]; huecos: Punto2[][] }[] {
  const dentro = (a: readonly Punto2[], b: readonly Punto2[]) => a[0] !== undefined && dentroDePoligono(a[0], b);
  const prof = contornos.map((c, i) => contornos.filter((o, j) => j !== i && dentro(c, o)).length);
  const out: { exterior: Punto2[]; huecos: Punto2[][] }[] = [];
  contornos.forEach((c, i) => {
    const d = prof[i] as number;
    if (d % 2 !== 0) return;
    out.push({ exterior: c, huecos: contornos.filter((h, j) => prof[j] === d + 1 && dentro(h, c)) });
  });
  return out;
}

/** Esquinas del muro: a izquierda, b izquierda, b derecha, a derecha. */
export function esquinasMuro(a: Punto2, b: Punto2, espesor: number): [Punto2, Punto2, Punto2, Punto2] {
  const l = distancia(a, b) || 1;
  const nx = (-(b[1] - a[1]) / l) * (espesor / 2);
  const ny = ((b[0] - a[0]) / l) * (espesor / 2);
  return [
    [a[0] + nx, a[1] + ny],
    [b[0] + nx, b[1] + ny],
    [b[0] - nx, b[1] - ny],
    [a[0] - nx, a[1] - ny],
  ];
}

export interface TextoUbicado {
  pos: Punto2;
  texto: string;
  altura: number;
  rotacion: number;
  /** Alineación horizontal respecto de `pos` (los textos del DXF arrancan en `pos`; las cotas se centran). */
  centrado: boolean;
}

/** Longitud de la cota formateada en metros (coma decimal). */
export function textoCota(a: Punto2, b: Punto2): string {
  return fmt(distancia(a, b), 2);
}

/** Tramos y texto de una cota alineada. */
export function geometriaCota(e: Extract<EntidadPlanta, { tipo: 'cota' }>): { segmentos: number[]; texto: TextoUbicado } {
  const { a, b, desplazamiento: d, altura: h } = e;
  const l = distancia(a, b) || 1;
  const ux = (b[0] - a[0]) / l;
  const uy = (b[1] - a[1]) / l;
  const nx = -uy;
  const ny = ux;
  const s = d >= 0 ? 1 : -1;
  const pA: Punto2 = [a[0] + nx * d, a[1] + ny * d];
  const pB: Punto2 = [b[0] + nx * d, b[1] + ny * d];
  const hueco = Math.min(Math.abs(d), h * 0.3);
  const sobra = h * 0.5;
  const t = h * 0.5;
  // Trazo oblicuo a 45° en cada extremo.
  const ox = ((ux + nx) / Math.SQRT2) * t;
  const oy = ((uy + ny) / Math.SQRT2) * t;
  const segmentos = [
    a[0] + nx * s * hueco, a[1] + ny * s * hueco, pA[0] + nx * s * sobra, pA[1] + ny * s * sobra,
    b[0] + nx * s * hueco, b[1] + ny * s * hueco, pB[0] + nx * s * sobra, pB[1] + ny * s * sobra,
    pA[0] - ux * sobra, pA[1] - uy * sobra, pB[0] + ux * sobra, pB[1] + uy * sobra,
    pA[0] - ox, pA[1] - oy, pA[0] + ox, pA[1] + oy,
    pB[0] - ox, pB[1] - oy, pB[0] + ox, pB[1] + oy,
  ];
  // El texto se lee siempre de izquierda a derecha o de abajo hacia arriba.
  let rot = Math.atan2(uy, ux);
  if (rot > Math.PI / 2 + 1e-9) rot -= Math.PI;
  else if (rot <= -Math.PI / 2 + 1e-9) rot += Math.PI;
  const upX = -Math.sin(rot);
  const upY = Math.cos(rot);
  const mx = (pA[0] + pB[0]) / 2 + upX * h * 0.35;
  const my = (pA[1] + pB[1]) / 2 + upY * h * 0.35;
  return { segmentos, texto: { pos: [mx, my], texto: textoCota(a, b), altura: h, rotacion: rot, centrado: true } };
}

/** Ancho aproximado de un texto (sin medir: el núcleo no tiene DOM). */
export const anchoTexto = (t: string, altura: number): number => t.length * altura * 0.6;

/** Tramos de una entidad como [x1, y1, x2, y2, …] (los textos no tienen). */
export function segmentosDe(e: EntidadPlanta): number[] {
  const desdePuntos = (pts: readonly Punto2[], cerrada: boolean) => {
    const out: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1] as Punto2;
      const q = pts[i] as Punto2;
      out.push(p[0], p[1], q[0], q[1]);
    }
    if (cerrada && pts.length > 2) {
      const p = pts[pts.length - 1] as Punto2;
      const q = pts[0] as Punto2;
      out.push(p[0], p[1], q[0], q[1]);
    }
    return out;
  };
  switch (e.tipo) {
    case 'linea':
      return [e.a[0], e.a[1], e.b[0], e.b[1]];
    case 'polilinea':
      return desdePuntos(e.puntos, e.cerrada);
    case 'arco':
      return desdePuntos(puntosArco(e.centro, e.radio, e.inicio, e.fin), false);
    case 'circulo':
      return desdePuntos(puntosArco(e.centro, e.radio, 0, 2 * Math.PI, Math.PI / 36), false);
    case 'muro':
      return desdePuntos(esquinasMuro(e.a, e.b, e.espesor), true);
    case 'cota':
      return geometriaCota(e).segmentos;
    case 'texto':
      return [];
    case 'sombreado':
      // Su contorno: para elegirlo y resaltarlo (en la vista normal se dibuja el relleno).
      return e.contornos.flatMap((c) => desdePuntos(c, true));
  }
}

/** Texto que dibuja una entidad (los textos y el número de las cotas). */
export function textoDe(e: EntidadPlanta): TextoUbicado | null {
  if (e.tipo === 'texto') return { pos: e.pos, texto: e.texto, altura: e.altura, rotacion: e.rotacion, centrado: false };
  if (e.tipo === 'cota') return geometriaCota(e).texto;
  return null;
}

/** Esquinas del rectángulo que ocupa un texto. */
export function esquinasTexto(t: TextoUbicado): Punto2[] {
  const w = anchoTexto(t.texto, t.altura);
  const x0 = t.centrado ? -w / 2 : 0;
  const c = Math.cos(t.rotacion);
  const s = Math.sin(t.rotacion);
  return [
    [x0, -t.altura * 0.2],
    [x0 + w, -t.altura * 0.2],
    [x0 + w, t.altura],
    [x0, t.altura],
  ].map(([x, y]) => [t.pos[0] + (x as number) * c - (y as number) * s, t.pos[1] + (x as number) * s + (y as number) * c] as Punto2);
}

export function cajaDe(e: EntidadPlanta): Caja {
  let c = CAJA_VACIA;
  const segs = segmentosDe(e);
  for (let i = 0; i < segs.length; i += 2) c = ampliarCaja(c, segs[i] as number, segs[i + 1] as number);
  // El círculo, con su radio exacto (los tramos quedan apenas adentro).
  if (e.tipo === 'circulo') c = { minX: e.centro[0] - e.radio, minY: e.centro[1] - e.radio, maxX: e.centro[0] + e.radio, maxY: e.centro[1] + e.radio };
  const t = textoDe(e);
  if (t) for (const p of esquinasTexto(t)) c = ampliarCaja(c, p[0], p[1]);
  return c;
}

export function cajaDeTodas(entidades: readonly EntidadPlanta[]): Caja {
  return entidades.reduce((c, e) => unirCajas(c, cajaDe(e)), CAJA_VACIA);
}

export interface PuntosNotables {
  extremos: Punto2[];
  medios: Punto2[];
  centros: Punto2[];
}

/** Puntos a los que se engancha el cursor (snaps). */
export function puntosNotables(e: EntidadPlanta): PuntosNotables {
  const medio = (p: Punto2, q: Punto2): Punto2 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  switch (e.tipo) {
    case 'linea':
      return { extremos: [e.a, e.b], medios: [medio(e.a, e.b)], centros: [] };
    case 'polilinea': {
      const medios: Punto2[] = [];
      for (let i = 1; i < e.puntos.length; i++) medios.push(medio(e.puntos[i - 1] as Punto2, e.puntos[i] as Punto2));
      if (e.cerrada && e.puntos.length > 2) medios.push(medio(e.puntos.at(-1) as Punto2, e.puntos[0] as Punto2));
      return { extremos: [...e.puntos], medios, centros: [] };
    }
    case 'arco': {
      const p = (t: number): Punto2 => [e.centro[0] + e.radio * Math.cos(t), e.centro[1] + e.radio * Math.sin(t)];
      return { extremos: [p(e.inicio), p(e.fin)], medios: [p(e.inicio + barrido(e.inicio, e.fin) / 2)], centros: [e.centro] };
    }
    case 'circulo': {
      const [x, y] = e.centro;
      const r = e.radio;
      return { extremos: [[x + r, y], [x, y + r], [x - r, y], [x, y - r]], medios: [], centros: [e.centro] };
    }
    case 'muro':
      return { extremos: [e.a, e.b, ...esquinasMuro(e.a, e.b, e.espesor)], medios: [medio(e.a, e.b)], centros: [] };
    case 'cota':
      return { extremos: [e.a, e.b], medios: [], centros: [] };
    case 'texto':
      return { extremos: [e.pos], medios: [], centros: [] };
    case 'sombreado':
      // Sin snaps propios: su contorno suele repetir las líneas del dibujo.
      return { extremos: [], medios: [], centros: [] };
  }
}

/** Escala una entidad respecto de `base` (corrección de escala). */
export function escalarEntidad<E extends EntidadPlanta>(e: E, f: number, base: Punto2 = [0, 0]): E {
  const p = (q: Punto2): Punto2 => [base[0] + (q[0] - base[0]) * f, base[1] + (q[1] - base[1]) * f];
  switch (e.tipo) {
    case 'linea':
      return { ...e, a: p(e.a), b: p(e.b) };
    case 'polilinea':
      return { ...e, puntos: e.puntos.map(p) };
    case 'arco':
    case 'circulo':
      return { ...e, centro: p(e.centro), radio: e.radio * f };
    case 'texto':
      return { ...e, pos: p(e.pos), altura: e.altura * f };
    case 'muro':
      return { ...e, a: p(e.a), b: p(e.b), espesor: e.espesor * f };
    case 'cota':
      return { ...e, a: p(e.a), b: p(e.b), desplazamiento: e.desplazamiento * f, altura: e.altura * f };
    case 'sombreado':
      return { ...e, contornos: e.contornos.map((c) => c.map(p)) };
  }
  return e;
}

export function trasladarEntidad<E extends EntidadPlanta>(e: E, dx: number, dy: number): E {
  const p = (q: Punto2): Punto2 => [q[0] + dx, q[1] + dy];
  switch (e.tipo) {
    case 'linea':
    case 'muro':
    case 'cota':
      return { ...e, a: p(e.a), b: p(e.b) };
    case 'polilinea':
      return { ...e, puntos: e.puntos.map(p) };
    case 'arco':
    case 'circulo':
      return { ...e, centro: p(e.centro) };
    case 'texto':
      return { ...e, pos: p(e.pos) };
    case 'sombreado':
      return { ...e, contornos: e.contornos.map((c) => c.map(p)) };
  }
  return e;
}

/** Distancia de un punto a un tramo. */
export function distanciaASegmento(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Intersección de dos tramos, o null si no se cortan (los paralelos no cuentan). */
export function interseccion(
  x1: number, y1: number, x2: number, y2: number,
  x3: number, y3: number, x4: number, y4: number,
): Punto2 | null {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-12) return null;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  const e = 1e-9;
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
}
