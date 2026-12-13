/**
 * Dónde está, en el gabinete, la boca de cada ducto que llega al tablero: los
 * de un mismo lado se reparten a lo largo de ese lado, a media profundidad.
 * Lo usan el caño (Ductos3D) y los cables que salen o entran por él.
 */
import type { GeometriaGabinete } from '../../../core/catalogo/gabinete.ts';
import type { Circuito, Ducto, EntradaDucto, Id, Tablero } from '../../../core/model/tipos.ts';

export interface BocaDucto {
  ducto: Ducto;
  lado: EntradaDucto;
  /** Centro de la boca, sobre la pared del gabinete (mm, coordenadas del gabinete). */
  pos: [number, number, number];
  /** Radio del caño (20 mm de diámetro si no está cargado). */
  radio: number;
}

/** Bocas de los ductos que tienen una punta en este tablero con la entrada elegida. */
export function bocasDeDuctos(ductos: readonly Ducto[], tableroId: Id, geo: GeometriaGabinete): BocaDucto[] {
  const porLado = new Map<EntradaDucto, Ducto[]>();
  for (const d of ductos) {
    for (const e of [d.desde, d.hasta]) {
      if (e.tipo === 'tablero' && e.tableroId === tableroId && e.entrada) porLado.set(e.entrada, [...(porLado.get(e.entrada) ?? []), d]);
    }
  }
  const { ancho, alto, prof } = geo;
  const out: BocaDucto[] = [];
  for (const [lado, lista] of porLado) {
    lista.forEach((ducto, k) => {
      const f = (k + 1) / (lista.length + 1);
      const pos: [number, number, number] =
        lado === 'superior' ? [ancho * f, alto, prof / 2] : lado === 'inferior' ? [ancho * f, 0, prof / 2] : lado === 'izquierda' ? [0, alto * f, prof / 2] : [ancho, alto * f, prof / 2];
      out.push({ ducto, lado, pos, radio: (ducto.diametroMm ?? 20) / 2 });
    });
  }
  return out;
}

/**
 * Boca por la que sale (o entra) cada circuito del tablero: la del primer
 * ducto que lo lleva. La entrada del tablero usa el circuito que lo alimenta:
 * la línea general en el general; el alimentador en un seccional.
 */
export function bocasPorCircuito(bocas: readonly BocaDucto[]): Map<Id, BocaDucto> {
  const out = new Map<Id, BocaDucto>();
  for (const b of bocas) for (const c of b.ducto.circuitoIds) if (!out.has(c)) out.set(c, b);
  return out;
}

/** Circuito que llega a la entrada del tablero: la línea general (general) o su alimentador (seccional). */
export function circuitoDeEntrada(tablero: Tablero, circuitos: readonly Circuito[]): Id | null {
  if (tablero.tipo === 'general') return circuitos.find((c) => c.tipo === 'linea_general' && c.tableroId === tablero.id)?.id ?? null;
  return tablero.alimentacion?.circuitoId ?? null;
}
