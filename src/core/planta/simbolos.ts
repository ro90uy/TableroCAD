/**
 * Símbolos eléctricos de la planta (Fase 6), dibujados según IEC 60617
 * (parte 11, planos de instalación). Cada símbolo es una lista de primitivas
 * en coordenadas propias: el origen es el punto de conexión (donde engancha
 * el trazado) y la unidad es el tamaño del símbolo (`planta.tamanoSimbolosM`).
 * La misma geometría la usan la pantalla, el PDF y los bloques del DXF.
 */
import type { Punto2, SimboloPlanta, TipoSimboloPlanta } from '../model/tipos.ts';
import { puntosArco } from './geometria.ts';

export type Primitiva =
  | { tipo: 'linea'; a: Punto2; b: Punto2 }
  | { tipo: 'circulo'; c: Punto2; r: number }
  /** Antihorario, en radianes. */
  | { tipo: 'arco'; c: Punto2; r: number; inicio: number; fin: number }
  /** Polígono cerrado; `relleno` lo pinta lleno. */
  | { tipo: 'poligono'; puntos: Punto2[]; relleno: boolean };

export const TIPOS_SIMBOLO: readonly TipoSimboloPlanta[] = ['tablero', 'luz', 'toma', 'llave_1', 'llave_2', 'llave_combinada', 'caja_paso'];

export const NOMBRE_SIMBOLO: Record<TipoSimboloPlanta, string> = {
  tablero: 'Tablero',
  luz: 'Punto de luz',
  toma: 'Toma',
  llave_1: 'Llave de 1 punto',
  llave_2: 'Llave de 2 puntos',
  llave_combinada: 'Llave combinada',
  caja_paso: 'Caja de paso',
};

const D = Math.SQRT1_2;

/** Brazo de llave: del borde del círculo hacia afuera en el ángulo `t`, con una marca perpendicular al final. */
function brazo(t: number, r0: number, largo: number, marca: number): Primitiva[] {
  const ux = Math.cos(t);
  const uy = Math.sin(t);
  const a: Punto2 = [ux * r0, uy * r0];
  const b: Punto2 = [ux * (r0 + largo), uy * (r0 + largo)];
  // La marca sale del extremo, perpendicular al brazo (girada a la izquierda).
  const m: Punto2 = [b[0] - uy * marca, b[1] + ux * marca];
  return [
    { tipo: 'linea', a, b },
    { tipo: 'linea', a: b, b: m },
  ];
}

const R_LLAVE = 0.17;

const GEOMETRIA: Record<TipoSimboloPlanta, Primitiva[]> = {
  // Lámpara / punto de luz (IEC 60617 08-10-01): círculo con una cruz.
  luz: [
    { tipo: 'circulo', c: [0, 0], r: 0.5 },
    { tipo: 'linea', a: [-0.5 * D, -0.5 * D], b: [0.5 * D, 0.5 * D] },
    { tipo: 'linea', a: [-0.5 * D, 0.5 * D], b: [0.5 * D, -0.5 * D] },
  ],
  // Toma de corriente (IEC 60617 11-13-01): semicírculo sobre su diámetro, con la bajada al centro.
  toma: [
    { tipo: 'arco', c: [0, 0], r: 0.45, inicio: 0, fin: Math.PI },
    { tipo: 'linea', a: [-0.45, 0], b: [0.45, 0] },
    { tipo: 'linea', a: [0, 0], b: [0, -0.35] },
  ],
  // Llave de un punto (IEC 60617 11-14-01): círculo chico y un brazo con una marca.
  llave_1: [{ tipo: 'circulo', c: [0, 0], r: R_LLAVE }, ...brazo(Math.PI / 4, R_LLAVE, 0.45, 0.16)],
  // Llave de dos puntos (dos efectos, IEC 60617 11-14-05): dos brazos.
  llave_2: [{ tipo: 'circulo', c: [0, 0], r: R_LLAVE }, ...brazo(Math.PI / 3, R_LLAVE, 0.45, 0.16), ...brazo(Math.PI / 6, R_LLAVE, 0.45, 0.16)],
  // Llave combinada (de combinación, IEC 60617 11-14-06): un brazo a cada lado, con las marcas opuestas.
  llave_combinada: [{ tipo: 'circulo', c: [0, 0], r: R_LLAVE }, ...brazo(Math.PI / 4, R_LLAVE, 0.4, 0.16), ...brazo((5 * Math.PI) / 4, R_LLAVE, 0.4, 0.16)],
  // Caja de paso: un cuadrado.
  caja_paso: [
    {
      tipo: 'poligono',
      puntos: [
        [-0.25, -0.25],
        [0.25, -0.25],
        [0.25, 0.25],
        [-0.25, 0.25],
      ],
      relleno: false,
    },
  ],
  // Tablero: rectángulo con la mitad pintada.
  tablero: [
    {
      tipo: 'poligono',
      puntos: [
        [-0.6, -0.25],
        [0.6, -0.25],
        [0.6, 0.25],
        [-0.6, 0.25],
      ],
      relleno: false,
    },
    {
      tipo: 'poligono',
      puntos: [
        [-0.6, -0.25],
        [0.6, -0.25],
        [0.6, 0.25],
      ],
      relleno: true,
    },
  ],
};

/** Primitivas del símbolo en sus coordenadas propias (tamaño 1, sin girar). */
export function primitivasLocales(tipo: TipoSimboloPlanta): readonly Primitiva[] {
  return GEOMETRIA[tipo];
}

/** Radio que ocupa el símbolo, en unidades del símbolo (para elegirlo con el mouse). */
export function radioSimbolo(tipo: TipoSimboloPlanta): number {
  return tipo === 'tablero' ? 0.65 : 0.55;
}

/** Lleva un punto del símbolo a la planta (escala, giro y posición). */
export function aPlanta(q: Punto2, pos: Punto2, rot: number, escala: number): Punto2 {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [pos[0] + (q[0] * c - q[1] * s) * escala, pos[1] + (q[0] * s + q[1] * c) * escala];
}

/** Primitivas del símbolo ubicado en la planta, en m. */
export function primitivasDe(s: Pick<SimboloPlanta, 'tipo' | 'pos' | 'rot'>, tamano: number): Primitiva[] {
  return GEOMETRIA[s.tipo].map((p): Primitiva => {
    switch (p.tipo) {
      case 'linea':
        return { tipo: 'linea', a: aPlanta(p.a, s.pos, s.rot, tamano), b: aPlanta(p.b, s.pos, s.rot, tamano) };
      case 'circulo':
        return { tipo: 'circulo', c: aPlanta(p.c, s.pos, s.rot, tamano), r: p.r * tamano };
      case 'arco':
        return { tipo: 'arco', c: aPlanta(p.c, s.pos, s.rot, tamano), r: p.r * tamano, inicio: p.inicio + s.rot, fin: p.fin + s.rot };
      case 'poligono':
        return { tipo: 'poligono', puntos: p.puntos.map((q) => aPlanta(q, s.pos, s.rot, tamano)), relleno: p.relleno };
    }
  });
}

/** Tramos [x1, y1, x2, y2, …] de una lista de primitivas (los arcos y círculos, en tramos cortos). */
export function tramosDePrimitivas(prims: readonly Primitiva[]): number[] {
  const t: number[] = [];
  const cadena = (pts: readonly Punto2[], cerrar: boolean) => {
    for (let i = 1; i < pts.length; i++) t.push(...(pts[i - 1] as Punto2), ...(pts[i] as Punto2));
    if (cerrar && pts.length > 2) t.push(...(pts.at(-1) as Punto2), ...(pts[0] as Punto2));
  };
  for (const p of prims) {
    if (p.tipo === 'linea') t.push(p.a[0], p.a[1], p.b[0], p.b[1]);
    else if (p.tipo === 'circulo') cadena(puntosArco(p.c, p.r, 0, 2 * Math.PI), false);
    else if (p.tipo === 'arco') cadena(puntosArco(p.c, p.r, p.inicio, p.fin), false);
    else cadena(p.puntos, true);
  }
  return t;
}

/** Dónde va el rótulo del símbolo (referencia del circuito o nombre del tablero): arriba a la derecha. */
export function posRotulo(s: Pick<SimboloPlanta, 'tipo' | 'pos'>, tamano: number): Punto2 {
  const k = s.tipo === 'tablero' ? 0.75 : 0.6;
  return [s.pos[0] + k * tamano, s.pos[1] + k * tamano];
}
