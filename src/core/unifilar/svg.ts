/**
 * Primitivas SVG del unifilar, en mm. Generan texto (sin DOM) para poder
 * probarse y exportarse igual en la app y en los tests.
 *
 * Los textos usan solo caracteres de la codificación WinAnsi (la de las
 * fuentes estándar de un PDF): nada de Δ, φ ni flechas, para que el PDF se
 * vea igual que la pantalla sin incrustar fuentes.
 */
import { estiloPlano } from '../estilos/estado.ts';
import type { Estado } from '../model/tipos.ts';
import { fmt } from '../norma/dato.ts';

export const FUENTE = 'Helvetica, Arial, sans-serif';
export const NEGRO = '#1a1a1a';
export const GRIS = '#8a8a8a';

export interface Trazo {
  color: string;
  ancho: number;
  /** Patrón de guiones en mm, o null si es continua. */
  guiones: string | null;
  tachar: boolean;
}

/** Trazo según el estado (estilos-estado.json); null en el color = negro. */
export function trazoDe(estado: Estado): Trazo {
  const e = estiloPlano(estado);
  return {
    color: e.color ?? NEGRO,
    ancho: e.grosorMm,
    guiones: e.linea === 'discontinua' && e.patronMm.length > 0 ? e.patronMm.join(' ') : null,
    tachar: e.tachado === 'cruces',
  };
}

export const TRAZO_FINO: Trazo = { color: NEGRO, ancho: 0.2, guiones: null, tachar: false };
export const TRAZO_GRILLA: Trazo = { color: '#b8b8b8', ancho: 0.15, guiones: null, tachar: false };
export const TRAZO_ENVOLVENTE: Trazo = { color: '#6b6b6b', ancho: 0.25, guiones: '6 1.5 1 1.5', tachar: false };

const n = (x: number) => (Math.round(x * 100) / 100).toString();

export function escapar(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function atributos(t: Trazo): string {
  return `stroke="${t.color}" stroke-width="${n(t.ancho)}" fill="none" stroke-linecap="round"${t.guiones ? ` stroke-dasharray="${t.guiones}"` : ''}`;
}

export function linea(x1: number, y1: number, x2: number, y2: number, t: Trazo): string {
  return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" ${atributos(t)}/>`;
}

export function rect(x: number, y: number, w: number, h: number, t: Trazo, relleno = 'none'): string {
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${atributos(t).replace('fill="none"', `fill="${relleno}"`)}/>`;
}

export function circulo(cx: number, cy: number, r: number, t: Trazo, relleno = 'none'): string {
  return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" ${atributos(t).replace('fill="none"', `fill="${relleno}"`)}/>`;
}

export function elipse(cx: number, cy: number, rx: number, ry: number, t: Trazo): string {
  return `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" ${atributos(t)}/>`;
}

export interface OpcionesTexto {
  tam?: number;
  ancla?: 'start' | 'middle' | 'end';
  negrita?: boolean;
  color?: string;
  /** Rotación en grados alrededor del punto. */
  rot?: number;
}

/** Ancho aproximado de un texto (sin medir: el núcleo no tiene DOM). */
export function anchoTexto(t: string, tam: number): number {
  return t.length * tam * 0.52;
}

/** Recorta un texto para que entre en un ancho, con "…" al final. */
export function recortar(t: string, ancho: number, tam: number): string {
  if (anchoTexto(t, tam) <= ancho) return t;
  const max = Math.max(1, Math.floor(ancho / (tam * 0.52)) - 1);
  return `${t.slice(0, max)}…`;
}

export function texto(x: number, y: number, t: string, o: OpcionesTexto = {}): string {
  const tam = o.tam ?? 2.5;
  const rot = o.rot ? ` transform="rotate(${o.rot} ${n(x)} ${n(y)})"` : '';
  return (
    `<text x="${n(x)}" y="${n(y)}" font-family="${FUENTE}" font-size="${n(tam)}"` +
    `${o.ancla && o.ancla !== 'start' ? ` text-anchor="${o.ancla}"` : ''}${o.negrita ? ' font-weight="bold"' : ''}` +
    ` fill="${o.color ?? NEGRO}"${rot}>${escapar(t)}</text>`
  );
}

export function grupo(contenido: string, x = 0, y = 0, escala = 1): string {
  const e = Math.round(escala * 10000) / 10000;
  const tr = x === 0 && y === 0 && e === 1 ? '' : ` transform="translate(${n(x)} ${n(y)})${e !== 1 ? ` scale(${e})` : ''}"`;
  return `<g${tr}>${contenido}</g>`;
}

// ---- Formato de números (coma decimal, espacio de miles) ----

export function fmtW(w: number): string {
  return Math.round(w)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function fmtNum(x: number | null | undefined, decimales?: number): string {
  if (x === null || x === undefined) return '—';
  if (decimales === undefined) return fmt(Math.round(x * 100) / 100);
  return fmt(x, decimales);
}

// ---- Símbolos IEC 60617 (verticales: entra por arriba, sale por abajo) ----

/** Media altura de un símbolo de aparato. */
export const MEDIO_SIMBOLO = 7;

export type TipoSimbolo = 'termica' | 'diferencial' | 'general' | 'icp' | 'tension' | 'dps';

/**
 * Aparato de maniobra centrado en (x, yc):
 * - Interruptor automático (térmica, ICP): contacto con cruz (IEC 60617 07-13-05).
 * - Interruptor seccionador (general): contacto con barra y círculo (07-13-08).
 * - Interruptor diferencial: interruptor con detección de corriente
 *   diferencial: toroide en la salida unido al mecanismo (07-20).
 * - Protector de tensión: interruptor accionado por un relé de tensión
 *   (recuadro con U, unido a la cuchilla).
 * - Protector contra sobretensiones transitorias: descargador (varistor,
 *   rectángulo cruzado) a tierra.
 */
export function simboloAparato(tipo: TipoSimbolo, x: number, yc: number, t: Trazo): string {
  if (tipo === 'dps') return simboloDps(x, yc - MEDIO_SIMBOLO, t, MEDIO_SIMBOLO * 2);
  const arriba = yc - MEDIO_SIMBOLO;
  const abajo = yc + MEDIO_SIMBOLO;
  const fijo = yc - 3;
  const pivote = yc + 2.6;
  const partes = [
    linea(x, arriba, x, fijo, t),
    linea(x, pivote, x, abajo, t),
    // Cuchilla abierta, inclinada hacia la izquierda.
    linea(x, pivote, x - 3.4, fijo - 0.4, t),
  ];
  if (tipo === 'termica' || tipo === 'icp') {
    partes.push(linea(x - 1.1, fijo - 1.1, x + 1.1, fijo + 1.1, t), linea(x - 1.1, fijo + 1.1, x + 1.1, fijo - 1.1, t));
  } else if (tipo === 'general') {
    partes.push(linea(x - 1.4, fijo, x + 1.4, fijo, t), circulo(x, fijo + 0.9, 0.75, t));
  } else if (tipo === 'tension') {
    const tt = { ...t, guiones: null };
    partes.push(linea(x - 1.4, fijo, x + 1.4, fijo, t));
    partes.push(rect(x - 8.6, yc - 1.6, 3.6, 3.6, tt), texto(x - 6.8, yc + 1, 'U', { tam: 2.2, ancla: 'middle' }));
    partes.push(linea(x - 5, yc, x - 2, yc - 0.5, { ...t, ancho: Math.max(0.15, t.ancho * 0.6), guiones: '0.8 0.6' }));
  } else {
    // Diferencial: círculo de interruptor, toroide en la salida y unión mecánica.
    partes.push(circulo(x, fijo + 0.9, 0.75, t));
    partes.push(elipse(x, yc + 5, 2.4, 0.9, t));
    partes.push(linea(x - 2.4, yc + 5, x - 2.4, yc + 0.8, { ...t, ancho: Math.max(0.15, t.ancho * 0.6), guiones: '0.8 0.6' }));
    partes.push(linea(x - 2.4, yc + 0.8, x - 1.7, yc + 0.8, { ...t, ancho: Math.max(0.15, t.ancho * 0.6), guiones: null }));
  }
  if (t.tachar) partes.push(tachado(x, yc, 4.2, 6.2, t));
  return partes.join('');
}

/**
 * Descargador de sobretensiones (varistor) colgando de (x, y): bajada,
 * rectángulo con la diagonal y la puesta a tierra. `alto`: lo que ocupa.
 */
export function simboloDps(x: number, y: number, t: Trazo, alto = 15): string {
  const tt = { ...t, guiones: null };
  const k = alto / 15;
  const y1 = y + 2.5 * k;
  const y2 = y1 + 6 * k;
  const partes = [
    linea(x, y, x, y1, tt),
    rect(x - 1.6, y1, 3.2, y2 - y1, tt),
    linea(x - 2.4, y2 + 0.6 * k, x + 2.4, y1 - 0.6 * k, tt),
    linea(x, y2, x, y2 + 1.5 * k, tt),
    tierra(x, y2 + 1.5 * k, tt),
  ];
  if (t.tachar) partes.push(tachado(x, (y1 + y2) / 2, 3, 4, t));
  return partes.join('');
}

/** Cruces de "a retirar" sobre un elemento. */
export function tachado(x: number, yc: number, mx: number, my: number, t: Trazo): string {
  const tt = { ...t, guiones: null, ancho: Math.max(0.25, t.ancho) };
  return linea(x - mx, yc - my, x + mx, yc + my, tt) + linea(x - mx, yc + my, x + mx, yc - my, tt);
}

/** Trazos oblicuos sobre una línea vertical: uno por conductor (IEC 60617 03-01-02). */
export function polos(x: number, y: number, cantidad: number, t: Trazo): string {
  const k = Math.max(1, Math.min(cantidad, 5));
  let s = '';
  for (let i = 0; i < k; i++) {
    const yy = y + (i - (k - 1) / 2) * 1.1;
    s += linea(x - 1, yy + 0.7, x + 1, yy - 0.7, { ...t, guiones: null });
  }
  return s;
}

/** Puesta a tierra (IEC 60617 02-15-01), colgando de (x, y). */
export function tierra(x: number, y: number, t: Trazo): string {
  const tt = { ...t, guiones: null };
  return linea(x, y, x, y + 3, tt) + linea(x - 2, y + 3, x + 2, y + 3, tt) + linea(x - 1.3, y + 3.9, x + 1.3, y + 3.9, tt) + linea(x - 0.6, y + 4.8, x + 0.6, y + 4.8, tt);
}

/** Letra de estado (E, N o R) en un círculo, para impresiones en blanco y negro. */
export function letraEstado(x: number, y: number, letra: string): string {
  return circulo(x, y, 1.5, TRAZO_FINO, '#ffffff') + texto(x, y + 0.75, letra, { tam: 2, ancla: 'middle', negrita: true });
}
