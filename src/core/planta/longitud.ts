/**
 * Longitud de un circuito medida en la planta (Fase 6), para la caída de
 * tensión. Los trazados del circuito se unen en un grafo: los puntos a menos
 * de 2 cm son el mismo nodo, y un extremo que cae sobre un tramo de otro
 * trazado lo parte (derivación en T).
 *
 * La longitud es el recorrido más largo desde el tablero del circuito (su
 * símbolo en la planta) hasta el punto más lejano: toda la carga se supone
 * al final, que es lo conservador. Sin símbolo del tablero, el recorrido más
 * largo entre dos puntos del trazado. Si hay tramos sueltos (sin unir), se
 * suman todos y se avisa.
 */
import { fmt } from '../norma/dato.ts';
import type { Circuito, Id, Proyecto, Punto2, TrazadoPlanta } from '../model/tipos.ts';
import { distancia } from './geometria.ts';

/** Distancia para tomar dos puntos como el mismo nodo, en m. */
export const TOLERANCIA_UNION_M = 0.02;

export interface MedidaTrazado {
  /** Longitud para el cálculo, sin el margen de subidas y bajadas (m). */
  m: number;
  /** Suma de todos los tramos del circuito (m): lo que se tiende de canalización. */
  totalM: number;
  /** Cómo se midió, para la memoria de cálculo. */
  detalle: string;
}

interface Grafo {
  nodos: Punto2[];
  /** Vecinos de cada nodo con la distancia. */
  ady: { a: number; d: number }[][];
}

/** Arma el grafo de los trazados, con las uniones y las derivaciones en T. */
function armarGrafo(trazados: readonly TrazadoPlanta[], tol: number): Grafo {
  const nodos: Punto2[] = [];
  const nodoDe = (p: Punto2): number => {
    const i = nodos.findIndex((q) => distancia(p, q) <= tol);
    if (i >= 0) return i;
    nodos.push(p);
    return nodos.length - 1;
  };
  const tramos: [Punto2, Punto2][] = [];
  for (const t of trazados) for (let i = 1; i < t.puntos.length; i++) tramos.push([t.puntos[i - 1] as Punto2, t.puntos[i] as Punto2]);
  // Todos los vértices son nodos.
  for (const [a, b] of tramos) {
    nodoDe(a);
    nodoDe(b);
  }
  // Cada tramo se parte en los nodos que caen sobre él (derivaciones en T).
  const ady: { a: number; d: number }[][] = [];
  const unir = (i: number, j: number) => {
    if (i === j) return;
    const d = distancia(nodos[i] as Punto2, nodos[j] as Punto2);
    (ady[i] ??= []).push({ a: j, d });
    (ady[j] ??= []).push({ a: i, d });
  };
  const fijos = nodos.length;
  for (const [a, b] of tramos) {
    const l = distancia(a, b);
    if (l < 1e-12) continue;
    const ux = (b[0] - a[0]) / l;
    const uy = (b[1] - a[1]) / l;
    const sobre: { k: number; t: number }[] = [];
    for (let k = 0; k < fijos; k++) {
      const q = nodos[k] as Punto2;
      const t = (q[0] - a[0]) * ux + (q[1] - a[1]) * uy;
      if (t < -tol || t > l + tol) continue;
      const fuera = Math.abs((q[0] - a[0]) * -uy + (q[1] - a[1]) * ux);
      if (fuera <= tol) sobre.push({ k, t });
    }
    sobre.sort((x, y) => x.t - y.t);
    for (let i = 1; i < sobre.length; i++) unir((sobre[i - 1] as { k: number }).k, (sobre[i] as { k: number }).k);
  }
  for (let i = 0; i < nodos.length; i++) ady[i] ??= [];
  return { nodos, ady };
}

/** Distancias más cortas desde `origen` por el grafo (Dijkstra; los grafos son chicos). */
function distanciasDesde(g: Grafo, origen: number): number[] {
  const dist = g.nodos.map(() => Infinity);
  const hecho = g.nodos.map(() => false);
  dist[origen] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < dist.length; i++) if (!hecho[i] && dist[i] !== Infinity && (u < 0 || (dist[i] as number) < (dist[u] as number))) u = i;
    if (u < 0) break;
    hecho[u] = true;
    for (const { a, d } of g.ady[u] ?? []) {
      const nd = (dist[u] as number) + d;
      if (nd < (dist[a] as number)) dist[a] = nd;
    }
  }
  return dist;
}

const masLejano = (dist: readonly number[]): { i: number; d: number } =>
  dist.reduce((m, d, i) => (d !== Infinity && d > m.d ? { i, d } : m), { i: 0, d: 0 });

const largo = (t: TrazadoPlanta): number => t.puntos.reduce((s, p, i) => (i === 0 ? 0 : s + distancia(t.puntos[i - 1] as Punto2, p)), 0);

/**
 * Mide un circuito en la planta del proyecto (o de la vista que se le pase).
 * undefined si no tiene trazados.
 */
export function medirCircuito(p: Proyecto, c: Pick<Circuito, 'id' | 'tableroId'>, tol = TOLERANCIA_UNION_M): MedidaTrazado | undefined {
  const trazados = p.planta.trazados.filter((t) => t.circuitoId === c.id && t.puntos.length >= 2);
  if (trazados.length === 0) return undefined;
  const totalM = trazados.reduce((s, t) => s + largo(t), 0);
  const g = armarGrafo(trazados, tol);
  if (g.nodos.length === 0) return undefined;

  // Componentes: si quedan tramos sueltos, se suma todo.
  const todos = distanciasDesde(g, 0);
  if (todos.some((d) => d === Infinity)) {
    return { m: totalM, totalM, detalle: `${fmt(totalM, 2)} m: suma de todos los tramos, porque hay tramos del trazado que no se unen` };
  }

  const simbolo = p.planta.simbolos.find((s) => s.tipo === 'tablero' && s.tableroId === c.tableroId);
  const tablero = p.tableros.find((t) => t.id === c.tableroId);
  if (simbolo) {
    let origen = 0;
    let dOrigen = Infinity;
    g.nodos.forEach((q, i) => {
      const d = distancia(q, simbolo.pos);
      if (d < dOrigen) {
        dOrigen = d;
        origen = i;
      }
    });
    const lejos = masLejano(distanciasDesde(g, origen));
    const extra = dOrigen > 0.5 ? `; el trazado arranca a ${fmt(dOrigen, 2)} m del símbolo del tablero` : '';
    const resto = Math.abs(totalM - lejos.d) > 1e-6 ? ` (trazado total ${fmt(totalM, 2)} m)` : '';
    return { m: lejos.d, totalM, detalle: `${fmt(lejos.d, 2)} m: recorrido más largo desde "${tablero?.nombre ?? 'el tablero'}"${resto}${extra}` };
  }
  // Sin el tablero en la planta: el recorrido más largo del trazado (dos pasadas, exacto en un árbol).
  const a = masLejano(distanciasDesde(g, 0)).i;
  const b = masLejano(distanciasDesde(g, a));
  const resto = Math.abs(totalM - b.d) > 1e-6 ? ` (trazado total ${fmt(totalM, 2)} m)` : '';
  return { m: b.d, totalM, detalle: `${fmt(b.d, 2)} m: recorrido más largo del trazado, sin el tablero en la planta${resto}` };
}

/** Medidas de todos los circuitos con trazado. */
export function medirPlanta(p: Proyecto): Map<Id, MedidaTrazado> {
  const r = new Map<Id, MedidaTrazado>();
  for (const c of p.circuitos) {
    const m = medirCircuito(p, c);
    if (m) r.set(c.id, m);
  }
  return r;
}
