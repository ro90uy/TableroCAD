/**
 * Borneras montadas contra el fondo del gabinete, fuera del riel (por ejemplo,
 * abajo, debajo de la última fila, o verticales al costado). Tienen que quedar
 * dentro del fondo, sin tapar un riel, sin quedar detrás de un aparato del
 * riel y sin chocar entre sí.
 */
import { itemAparato, itemGabinete } from '../catalogo/catalogo.ts';
import { geometriaGabinete, huellaFondo, posicionAparato, type Rectangulo } from '../catalogo/gabinete.ts';
import type { Estado, Id, MontajeFondo, Tablero } from '../model/tipos.ts';
import { coexisten } from './riel.ts';

/** Chapa del costado y un poco de aire. */
const BORDE_MM = 4;
/** El riel sobresale 10 mm de cada lado de los módulos (ver Gabinete3D). */
const PUNTA_RIEL_MM = 10;
const SEPARACION_MM = 2;
/** Paso de búsqueda de un lugar libre. */
const PASO_MM = 5;

function solapan(a: Rectangulo, b: Rectangulo, separacion = 0): boolean {
  return a.x0 < b.x1 + separacion && b.x0 < a.x1 + separacion && a.y0 < b.y1 + separacion && b.y0 < a.y1 + separacion;
}

/** null si la bornera entra en esa posición del fondo; si no, el motivo. */
export function motivoNoEntraFondo(
  t: Tablero,
  catalogoId: string,
  fondo: MontajeFondo,
  estado: Estado,
  ignorar: ReadonlySet<Id> = new Set(),
): string | null {
  const item = itemAparato(catalogoId);
  if (!item) return 'Ese aparato no está en el catálogo.';
  if (!item.montajeFondo) return 'Este aparato va solo en el riel.';
  if (![fondo.xMm, fondo.yMm].every(Number.isFinite)) return 'La posición no es válida.';
  const geo = geometriaGabinete(t.gabinete, itemGabinete(t.gabinete.catalogoId));
  const h = huellaFondo(fondo, item);
  if (h.x0 < BORDE_MM || h.y0 < BORDE_MM || h.x1 > geo.ancho - BORDE_MM || h.y1 > geo.alto - BORDE_MM) {
    return 'No entra: queda fuera del fondo del gabinete.';
  }
  const filaDe = new Map<Id, number>();
  for (const r of t.rieles) {
    filaDe.set(r.id, r.fila);
    const y = geo.yFilas[r.fila];
    if (y === undefined) continue;
    const riel = {
      x0: geo.xModulo0 - PUNTA_RIEL_MM,
      x1: geo.xModulo0 + r.modulos * geo.pasoModulo + PUNTA_RIEL_MM,
      y0: y - geo.riel.alto / 2,
      y1: y + geo.riel.alto / 2,
    };
    if (solapan(h, riel, SEPARACION_MM)) return `No entra: tapa el riel de la fila ${r.fila + 1}. En el fondo va fuera de los rieles (por ejemplo, abajo).`;
  }
  for (const o of t.dispositivos) {
    if (ignorar.has(o.id) || !coexisten(o.estado, estado)) continue;
    const oi = itemAparato(o.catalogoId);
    if (!oi) continue;
    if (o.rielId === null) {
      if (o.fondo && solapan(h, huellaFondo(o.fondo, oi), SEPARACION_MM)) return 'No entra: choca con otra bornera del fondo.';
      continue;
    }
    const fila = filaDe.get(o.rielId);
    if (fila === undefined) continue;
    const [x, y] = posicionAparato(geo, fila, o.modulo, oi);
    if (solapan(h, { x0: x, y0: y, x1: x + oi.dimMm.ancho, y1: y + oi.dimMm.alto })) return 'No entra: queda detrás de un aparato del riel.';
  }
  return null;
}

/**
 * Corre la posición para que la bornera quede dentro del fondo (al arrastrar
 * cerca de un borde). No mira choques: eso lo dice motivoNoEntraFondo.
 */
export function ajustarAlFondo(t: Tablero, catalogoId: string, fondo: MontajeFondo): MontajeFondo {
  const item = itemAparato(catalogoId);
  if (!item) return fondo;
  const geo = geometriaGabinete(t.gabinete, itemGabinete(t.gabinete.catalogoId));
  const h = huellaFondo({ ...fondo, xMm: 0, yMm: 0 }, item);
  const limitar = (v: number, max: number) => Math.min(Math.max(v, BORDE_MM), Math.max(BORDE_MM, max));
  return { ...fondo, xMm: limitar(fondo.xMm, Math.floor(geo.ancho - BORDE_MM - h.x1)), yMm: limitar(fondo.yMm, Math.floor(geo.alto - BORDE_MM - h.y1)) };
}

/**
 * Primer lugar libre del fondo, de abajo hacia arriba y de izquierda a
 * derecha. Si se da `cerca`, prueba primero a la derecha de esa posición.
 */
export function primerLugarEnFondo(
  t: Tablero,
  catalogoId: string,
  estado: Estado,
  vertical = false,
  ignorar: ReadonlySet<Id> = new Set(),
  cerca?: MontajeFondo,
): MontajeFondo | null {
  const item = itemAparato(catalogoId);
  if (!item?.montajeFondo) return null;
  const geo = geometriaGabinete(t.gabinete, itemGabinete(t.gabinete.catalogoId));
  const prueba = (xMm: number, yMm: number) => {
    const f = { xMm, yMm, vertical };
    return motivoNoEntraFondo(t, catalogoId, f, estado, ignorar) === null ? f : null;
  };
  if (cerca) {
    const ancho = vertical ? item.dimMm.alto : item.dimMm.ancho;
    for (let x = cerca.xMm + ancho + SEPARACION_MM + 1; x < geo.ancho; x += PASO_MM) {
      const f = prueba(x, cerca.yMm);
      if (f) return f;
    }
  }
  for (let y = BORDE_MM; y < geo.alto; y += PASO_MM) {
    for (let x = BORDE_MM; x < geo.ancho; x += PASO_MM) {
      const f = prueba(x, y);
      if (f) return f;
    }
  }
  return null;
}
