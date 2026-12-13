/**
 * Lo eléctrico en el visor de la planta (Fase 6): símbolos y trazados se
 * dibujan en el lienzo 2D de encima, con el color de su circuito y el estilo
 * de su estado (core/estilos/estado.ts). También se eligen y se enganchan
 * desde acá (índice propio, aparte de las capas del dibujo).
 */
import type { ResultadoProyecto } from '../../core/calc/tipos.ts';
import { estiloPlano } from '../../core/estilos/estado.ts';
import { filtrarProyecto, type FiltroVista } from '../../core/model/filtroVista.ts';
import { memoizarUltimo } from '../../core/model/memo.ts';
import type { EntidadPlanta, Estado, Id, Proyecto, Punto2, SimboloPlanta, TrazadoPlanta } from '../../core/model/tipos.ts';
import { coloresCircuitos, referenciasCircuitos } from '../../core/planta/electrico.ts';
import { distancia, distanciaASegmento } from '../../core/planta/geometria.ts';
import { crearIndice, entidadEn, type IndicePlanta } from '../../core/planta/indice.ts';
import { posRotulo, primitivasDe, radioSimbolo, tramosDePrimitivas, type Primitiva } from '../../core/planta/simbolos.ts';
import { COLOR_ELEGIDO } from './vista.ts';

/** Color de lo que no tiene circuito (y de los tableros). */
export const COLOR_SIN_CIRCUITO = '#2b2f36';
const CAPA_ELECTRICA = '·eléctrico';

export interface ElectricoVista {
  simbolos: SimboloPlanta[];
  trazados: TrazadoPlanta[];
  tamano: number;
  /** Circuito → color en la planta. */
  colores: Map<Id, string>;
  /** Circuito → referencia (C1, TS1-C2…). */
  refs: Map<Id, string>;
  nombresTablero: Map<Id, string>;
  /** Trazados como polilíneas y símbolos como puntos, para snaps y selección por ventana. */
  indice: IndicePlanta;
  porId: Map<Id, { tipo: 'simbolo'; s: SimboloPlanta } | { tipo: 'trazado'; t: TrazadoPlanta }>;
}

/** Lo eléctrico que se ve con el filtro de estados, con sus colores y referencias. */
export const datosElectricos = memoizarUltimo((p: Proyecto, filtro: FiltroVista, res: ResultadoProyecto | null): ElectricoVista => {
  const v = filtrarProyecto(p, filtro);
  const colores = new Map([...coloresCircuitos(p)].map(([id, c]) => [id, c.hex]));
  const pseudo: EntidadPlanta[] = [
    ...v.planta.trazados.map((t): EntidadPlanta => ({ id: t.id, capaId: CAPA_ELECTRICA, tipo: 'polilinea', puntos: t.puntos, cerrada: false })),
    ...v.planta.simbolos.map((s): EntidadPlanta => ({ id: s.id, capaId: CAPA_ELECTRICA, tipo: 'linea', a: s.pos, b: s.pos })),
  ];
  const porId: ElectricoVista['porId'] = new Map();
  for (const s of v.planta.simbolos) porId.set(s.id, { tipo: 'simbolo', s });
  for (const t of v.planta.trazados) porId.set(t.id, { tipo: 'trazado', t });
  return {
    simbolos: v.planta.simbolos,
    trazados: v.planta.trazados,
    tamano: p.planta.tamanoSimbolosM,
    colores,
    refs: referenciasCircuitos(p, res),
    nombresTablero: new Map(p.tableros.map((t) => [t.id, t.nombre])),
    indice: crearIndice(pseudo),
    porId,
  };
});

// ---- Estilo ----

export interface EstiloTrazo {
  color: string;
  anchoPx: number;
  guionesPx: number[];
  cruces: boolean;
}

/** Estilo en pantalla: el del estado, con el color del circuito si el estado no fija uno. */
export function estiloEnPantalla(estado: Estado, colorCircuito: string): EstiloTrazo {
  const e = estiloPlano(estado);
  return {
    color: e.color ?? colorCircuito,
    anchoPx: Math.max(1.2, e.grosorMm * 4.5),
    guionesPx: e.linea === 'discontinua' ? e.patronMm.map((x) => x * 4) : [],
    cruces: e.tachado === 'cruces',
  };
}

export const colorDeCircuito = (el: ElectricoVista, circuitoId: Id | undefined): string =>
  (circuitoId ? el.colores.get(circuitoId) : undefined) ?? COLOR_SIN_CIRCUITO;

// ---- Dibujo ----

export interface Transformacion {
  sx: (x: number) => number;
  sy: (y: number) => number;
  /** Píxeles por metro. */
  z: number;
}

function trazarPrimitivas(ctx: CanvasRenderingContext2D, prims: readonly Primitiva[], tr: Transformacion, estilo: EstiloTrazo): void {
  const { sx, sy, z } = tr;
  for (const q of prims) {
    ctx.beginPath();
    if (q.tipo === 'linea') {
      ctx.moveTo(sx(q.a[0]), sy(q.a[1]));
      ctx.lineTo(sx(q.b[0]), sy(q.b[1]));
    } else if (q.tipo === 'circulo') {
      ctx.arc(sx(q.c[0]), sy(q.c[1]), q.r * z, 0, 2 * Math.PI);
    } else if (q.tipo === 'arco') {
      // En pantalla la y va hacia abajo: el arco antihorario se dibuja con ángulos negados.
      ctx.arc(sx(q.c[0]), sy(q.c[1]), q.r * z, -q.inicio, -q.fin, true);
    } else {
      q.puntos.forEach((p, i) => (i === 0 ? ctx.moveTo(sx(p[0]), sy(p[1])) : ctx.lineTo(sx(p[0]), sy(p[1]))));
      ctx.closePath();
      if (q.relleno) {
        ctx.fillStyle = estilo.color;
        ctx.fill();
      }
    }
    ctx.stroke();
  }
}

function cruz(ctx: CanvasRenderingContext2D, x: number, y: number, m: number): void {
  ctx.moveTo(x - m, y - m);
  ctx.lineTo(x + m, y + m);
  ctx.moveTo(x - m, y + m);
  ctx.lineTo(x + m, y - m);
}

function aplicar(ctx: CanvasRenderingContext2D, e: EstiloTrazo, ancho = e.anchoPx): void {
  ctx.strokeStyle = e.color;
  ctx.lineWidth = ancho;
  ctx.setLineDash(e.guionesPx);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

/** Polilínea en pantalla. */
export function trazarPolilinea(ctx: CanvasRenderingContext2D, puntos: readonly Punto2[], tr: Transformacion): void {
  ctx.beginPath();
  puntos.forEach((p, i) => (i === 0 ? ctx.moveTo(tr.sx(p[0]), tr.sy(p[1])) : ctx.lineTo(tr.sx(p[0]), tr.sy(p[1]))));
  ctx.stroke();
}

/** Símbolo en pantalla (también para la vista previa de la herramienta). */
export function dibujarSimbolo(ctx: CanvasRenderingContext2D, s: Pick<SimboloPlanta, 'tipo' | 'pos' | 'rot'>, tamano: number, tr: Transformacion, estilo: EstiloTrazo): void {
  aplicar(ctx, { ...estilo, guionesPx: [] }, Math.max(1.2, estilo.anchoPx * 0.75));
  trazarPrimitivas(ctx, primitivasDe(s, tamano), tr, estilo);
}

export interface OpcionesDibujo {
  elegidos: ReadonlySet<Id>;
  hover: Id | null;
}

/** Dibuja trazados, símbolos y rótulos. Lo elegido va resaltado y con sus agarres. */
export function dibujarElectrico(ctx: CanvasRenderingContext2D, el: ElectricoVista, tr: Transformacion, op: OpcionesDibujo): void {
  const { sx, sy, z } = tr;
  ctx.save();
  // Halo de lo elegido y de lo que está bajo el mouse, debajo de todo.
  const halo = (id: Id, color: string, ancho: number) => {
    const x = el.porId.get(id);
    if (!x) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = ancho;
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (x.tipo === 'trazado') trazarPolilinea(ctx, x.t.puntos, tr);
    else {
      const r = radioSimbolo(x.s.tipo) * el.tamano * z;
      ctx.beginPath();
      ctx.arc(sx(x.s.pos[0]), sy(x.s.pos[1]), Math.max(6, r + 3), 0, 2 * Math.PI);
      ctx.stroke();
    }
  };
  for (const id of op.elegidos) halo(id, 'rgba(31, 95, 174, 0.30)', 9);
  if (op.hover && !op.elegidos.has(op.hover)) halo(op.hover, 'rgba(31, 95, 174, 0.18)', 8);

  for (const t of el.trazados) {
    const e = estiloEnPantalla(t.estado, colorDeCircuito(el, t.circuitoId));
    aplicar(ctx, e);
    trazarPolilinea(ctx, t.puntos, tr);
    if (e.cruces) {
      // Cruces de "a retirar" cada ~60 px a lo largo del trazado.
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let i = 1; i < t.puntos.length; i++) {
        const a = t.puntos[i - 1] as Punto2;
        const b = t.puntos[i] as Punto2;
        const n = Math.max(1, Math.floor((distancia(a, b) * z) / 60));
        for (let k = 0; k < n; k++) {
          const f = (k + 0.5) / n;
          cruz(ctx, sx(a[0] + (b[0] - a[0]) * f), sy(a[1] + (b[1] - a[1]) * f), 4);
        }
      }
      ctx.stroke();
    }
  }

  const altoRotulo = Math.max(9, Math.min(15, el.tamano * z * 0.42));
  ctx.font = `${altoRotulo}px "Segoe UI", Arial, sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (const s of el.simbolos) {
    const color = s.tipo === 'tablero' ? COLOR_SIN_CIRCUITO : colorDeCircuito(el, s.circuitoId);
    const e = estiloEnPantalla(s.estado, color);
    dibujarSimbolo(ctx, s, el.tamano, tr, e);
    if (e.cruces) {
      ctx.setLineDash([]);
      ctx.beginPath();
      cruz(ctx, sx(s.pos[0]), sy(s.pos[1]), Math.max(5, radioSimbolo(s.tipo) * el.tamano * z));
      ctx.stroke();
    }
    // Rótulo: el tablero, o la referencia del circuito.
    const texto = s.tipo === 'tablero' ? (s.tableroId ? el.nombresTablero.get(s.tableroId) : undefined) : s.circuitoId ? el.refs.get(s.circuitoId) : undefined;
    if (texto && el.tamano * z >= 8) {
      const q = posRotulo(s, el.tamano);
      ctx.fillStyle = e.color;
      ctx.fillText(texto, sx(q[0]), sy(q[1]));
    }
  }

  // Agarres de lo elegido: los vértices de los trazados y el punto de los símbolos.
  ctx.setLineDash([]);
  ctx.lineWidth = 1.2;
  for (const g of agarres(el, op.elegidos)) {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = COLOR_ELEGIDO;
    ctx.fillRect(sx(g.punto[0]) - 4, sy(g.punto[1]) - 4, 8, 8);
    ctx.strokeRect(sx(g.punto[0]) - 4, sy(g.punto[1]) - 4, 8, 8);
  }
  ctx.restore();
}

// ---- Elegir y agarrar ----

export type Agarre = { tipo: 'vertice'; id: Id; i: number; punto: Punto2 } | { tipo: 'simbolo'; id: Id; punto: Punto2 };

/** Agarres de lo elegido (hasta 40 elementos, para no llenar la pantalla). */
export function agarres(el: ElectricoVista, elegidos: ReadonlySet<Id>): Agarre[] {
  const r: Agarre[] = [];
  let n = 0;
  for (const id of elegidos) {
    const x = el.porId.get(id);
    if (!x || ++n > 40) continue;
    if (x.tipo === 'trazado') x.t.puntos.forEach((punto, i) => r.push({ tipo: 'vertice', id, i, punto }));
    else r.push({ tipo: 'simbolo', id, punto: x.s.pos });
  }
  return r;
}

/** El agarre más cercano a `p`, a menos de `tol` m. */
export function agarreEn(el: ElectricoVista, elegidos: ReadonlySet<Id>, p: Punto2, tol: number): Agarre | null {
  let mejor: Agarre | null = null;
  let dMejor = tol;
  for (const g of agarres(el, elegidos)) {
    const d = distancia(g.punto, p);
    if (d <= dMejor) {
      dMejor = d;
      mejor = g;
    }
  }
  return mejor;
}

/** Símbolo o trazado bajo el punto: primero los símbolos (son chicos), después los trazados. */
export function electricoEn(el: ElectricoVista, p: Punto2, tol: number): Id | null {
  let mejor: Id | null = null;
  let dMejor = Infinity;
  for (const s of el.simbolos) {
    const d = distancia(s.pos, p);
    if (d <= radioSimbolo(s.tipo) * el.tamano + tol && d < dMejor) {
      dMejor = d;
      mejor = s.id;
    }
  }
  if (mejor) return mejor;
  return entidadEn(el.indice, p[0], p[1], tol);
}

/** Tramos de un símbolo o trazado (para resaltar lo que está bajo el mouse en el dibujo). */
export function tramosElectrico(el: ElectricoVista, id: Id): number[] {
  const x = el.porId.get(id);
  if (!x) return [];
  if (x.tipo === 'simbolo') return tramosDePrimitivas(primitivasDe(x.s, el.tamano));
  const t: number[] = [];
  for (let i = 1; i < x.t.puntos.length; i++) t.push(...(x.t.puntos[i - 1] as Punto2), ...(x.t.puntos[i] as Punto2));
  return t;
}

/** Largo de una polilínea, en m. */
export const largoPolilinea = (puntos: readonly Punto2[]): number =>
  puntos.reduce((s, q, i) => (i === 0 ? 0 : s + distancia(puntos[i - 1] as Punto2, q)), 0);

/** Distancia de un punto a una polilínea (para pruebas de selección). */
export function distanciaAPolilinea(p: Punto2, puntos: readonly Punto2[]): number {
  let d = Infinity;
  for (let i = 1; i < puntos.length; i++) {
    const a = puntos[i - 1] as Punto2;
    const b = puntos[i] as Punto2;
    d = Math.min(d, distanciaASegmento(p[0], p[1], a[0], a[1], b[0], b[1]));
  }
  return d;
}
