/**
 * Ocupación de los rieles: qué módulos usa cada aparato y si uno nuevo entra.
 *
 * Regla de reforma: dos aparatos chocan si alguna vez están instalados a la
 * vez. Lo existente está en ambas vistas; lo que se retira solo antes de la
 * obra; lo nuevo solo después. Por eso "a retirar" y "nuevo" pueden ocupar
 * los mismos módulos (lo nuevo va en el lugar de lo que sale).
 */
import { itemAparato } from '../catalogo/catalogo.ts';
import type { Estado, Id, Tablero } from '../model/tipos.ts';

export interface Ocupacion {
  dispositivoId: Id;
  /** Primer módulo ocupado. */
  desde: number;
  /** Primer módulo libre después del aparato. */
  hasta: number;
  estado: Estado;
}

/** Módulos que ocupa un ítem del catálogo (1 si el ítem no existe). */
export function modulosDe(catalogoId: string): number {
  return itemAparato(catalogoId)?.modulos ?? 1;
}

export function coexisten(a: Estado, b: Estado): boolean {
  return !((a === 'retirar' && b === 'nuevo') || (a === 'nuevo' && b === 'retirar'));
}

export function ocupacionRiel(t: Tablero, rielId: Id): Ocupacion[] {
  return t.dispositivos
    .filter((d) => d.rielId === rielId)
    .map((d) => ({ dispositivoId: d.id, desde: d.modulo, hasta: d.modulo + modulosDe(d.catalogoId), estado: d.estado }))
    .sort((a, b) => a.desde - b.desde);
}

/** null si entra; si no, el motivo para mostrarle al usuario. */
export function motivoNoEntra(
  t: Tablero,
  rielId: Id,
  modulo: number,
  modulos: number,
  estado: Estado,
  ignorar: ReadonlySet<Id> = new Set(),
): string | null {
  const riel = t.rieles.find((r) => r.id === rielId);
  if (!riel) return 'El riel no existe.';
  if (!Number.isInteger(modulo) || modulo < 0 || modulo + modulos > riel.modulos) {
    return `No entra en el riel: ocupa ${modulos} módulo(s) y el riel tiene ${riel.modulos}.`;
  }
  const choque = ocupacionRiel(t, rielId).find(
    (o) => !ignorar.has(o.dispositivoId) && coexisten(o.estado, estado) && o.desde < modulo + modulos && modulo < o.hasta,
  );
  return choque ? 'No entra: esos módulos ya están ocupados.' : null;
}

/** Primer módulo desde `desde` donde entra un aparato, o null si no hay lugar en ese riel. */
export function primerLugarLibre(
  t: Tablero,
  rielId: Id,
  modulos: number,
  estado: Estado,
  desde = 0,
  ignorar: ReadonlySet<Id> = new Set(),
): number | null {
  const riel = t.rieles.find((r) => r.id === rielId);
  if (!riel) return null;
  for (let m = Math.max(0, desde); m + modulos <= riel.modulos; m++) {
    if (motivoNoEntra(t, rielId, m, modulos, estado, ignorar) === null) return m;
  }
  return null;
}

/** Módulos libres en el estado final (existente + nuevo), en todo el gabinete. */
export function modulosLibresFinal(t: Tablero): number {
  return t.rieles.reduce((libres, riel) => {
    const ocupados = new Set<number>();
    for (const o of ocupacionRiel(t, riel.id)) {
      if (o.estado === 'retirar') continue;
      for (let m = o.desde; m < o.hasta; m++) ocupados.add(m);
    }
    return libres + riel.modulos - [...ocupados].filter((m) => m < riel.modulos).length;
  }, 0);
}

export interface ResumenModulos {
  total: number;
  /** Módulos que ocupan los aparatos existentes que quedan. */
  existentes: number;
  /** Módulos que ocupan los aparatos nuevos. */
  nuevos: number;
  /** Libres en el gabinete existente para la parte nueva (lo que se retira deja lugar). */
  libresParaNuevo: number;
  /** Libres en el estado final (existente + nuevo). */
  libresFinal: number;
}

/** Capacidad del gabinete (docs/01 §0): cuántos módulos quedan libres para la parte nueva y al final. */
export function resumenModulos(t: Tablero): ResumenModulos {
  const total = t.rieles.reduce((s, r) => s + r.modulos, 0);
  const contar = (estado: Estado) =>
    t.rieles.reduce((s, riel) => {
      const ocupados = new Set<number>();
      for (const o of ocupacionRiel(t, riel.id)) {
        if (o.estado !== estado) continue;
        for (let m = o.desde; m < o.hasta && m < riel.modulos; m++) ocupados.add(m);
      }
      return s + ocupados.size;
    }, 0);
  const existentes = contar('existente');
  return { total, existentes, nuevos: contar('nuevo'), libresParaNuevo: total - existentes, libresFinal: modulosLibresFinal(t) };
}
