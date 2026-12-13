/**
 * Geometría del gabinete en mm, a partir de filas, módulos y el ítem de
 * catálogo. Origen: esquina inferior izquierda del fondo; x a la derecha,
 * y hacia arriba, z hacia el frente. La fila 0 es la de arriba.
 */
import type { Dispositivo, Id, MontajeFondo, Tablero } from '../model/tipos.ts';
import type { ItemAparato, ItemGabinete } from './tipos.ts';

export interface GeometriaGabinete {
  ancho: number;
  alto: number;
  prof: number;
  /** true si las medidas salen del catálogo (dimMm en null). */
  automatico: boolean;
  /** Medidas mínimas para que entren filas y módulos. */
  minimo: { ancho: number; alto: number };
  pasoModulo: number;
  /** x del borde izquierdo del módulo 0. */
  xModulo0: number;
  /** y del centro de cada riel. */
  yFilas: number[];
  riel: { alto: number; prof: number; zBase: number };
  /** z donde apoya el fondo de los aparatos (frente del riel). */
  zAparatos: number;
}

export function geometriaGabinete(g: Tablero['gabinete'], item: ItemGabinete): GeometriaGabinete {
  const anchoModulos = g.modulosPorFila * item.pasoModuloMm;
  const minimo = {
    ancho: anchoModulos + 2 * item.margenLateralMm,
    alto: g.filas * item.alturaFilaMm + 2 * item.margenVerticalMm,
  };
  const automatico = g.dimMm === null;
  const ancho = g.dimMm?.ancho ?? minimo.ancho;
  const alto = g.dimMm?.alto ?? minimo.alto;
  const prof = g.dimMm?.prof ?? item.profundidadMm[g.montaje];
  // Filas centradas en el alto disponible.
  const yArriba = alto / 2 + (g.filas * item.alturaFilaMm) / 2;
  const yFilas = Array.from({ length: g.filas }, (_, f) => yArriba - (f + 0.5) * item.alturaFilaMm);
  const zBase = item.separacionRielFondoMm;
  return {
    ancho,
    alto,
    prof,
    automatico,
    minimo,
    pasoModulo: item.pasoModuloMm,
    xModulo0: (ancho - anchoModulos) / 2,
    yFilas,
    riel: { alto: item.riel.altoMm, prof: item.riel.profMm, zBase },
    zAparatos: zBase + item.riel.profMm,
  };
}

/** Posición (esquina inferior izquierda trasera) de un aparato en el gabinete. */
export function posicionAparato(
  geo: GeometriaGabinete,
  fila: number,
  modulo: number,
  aparato: ItemAparato,
): [number, number, number] {
  const anchoOcupado = aparato.modulos * geo.pasoModulo;
  const x = geo.xModulo0 + modulo * geo.pasoModulo + (anchoOcupado - aparato.dimMm.ancho) / 2;
  const y = (geo.yFilas[fila] ?? 0) - aparato.dimMm.alto / 2;
  return [x, y, geo.zAparatos];
}

/** Espesor de la chapa del fondo: las borneras montadas en el fondo apoyan ahí. */
export const Z_FONDO_MM = 1.5;

/** Dónde y cómo queda un aparato: en un riel (horizontal) o contra el fondo (horizontal o vertical). */
export interface Colocacion {
  /** Esquina inferior izquierda trasera de lo que ocupa. */
  origen: [number, number, number];
  /** Girado 90°: el largo del aparato va hacia arriba. */
  vertical: boolean;
}

export function colocacion(
  geo: GeometriaGabinete,
  d: Dispositivo,
  item: ItemAparato,
  filaDe: ReadonlyMap<Id, number>,
): Colocacion | null {
  if (d.rielId !== null) {
    const fila = filaDe.get(d.rielId);
    return fila === undefined ? null : { origen: posicionAparato(geo, fila, d.modulo, item), vertical: false };
  }
  return d.fondo ? { origen: [d.fondo.xMm, d.fondo.yMm, Z_FONDO_MM], vertical: d.fondo.vertical } : null;
}

/** Punto del aparato (coordenadas propias, en mm) en coordenadas del gabinete. */
export function puntoColocado(c: Colocacion, item: ItemAparato, local: readonly [number, number, number]): [number, number, number] {
  const [x, y, z] = local;
  const [ox, oy, oz] = c.origen;
  // Vertical: giro de 90° antihorario; el borde inferior del aparato queda a la derecha.
  return c.vertical ? [ox + item.dimMm.alto - y, oy + x, oz + z] : [ox + x, oy + y, oz + z];
}

export interface Rectangulo {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Lo que ocupa en el fondo una bornera montada ahí. */
export function huellaFondo(f: MontajeFondo, item: ItemAparato): Rectangulo {
  const ancho = f.vertical ? item.dimMm.alto : item.dimMm.ancho;
  const alto = f.vertical ? item.dimMm.ancho : item.dimMm.alto;
  return { x0: f.xMm, y0: f.yMm, x1: f.xMm + ancho, y1: f.yMm + alto };
}
