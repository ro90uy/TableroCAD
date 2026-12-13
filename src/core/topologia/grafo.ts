/**
 * Grafo eléctrico de un tablero, armado a partir de lo que está cableado
 * (docs/02-ARQUITECTURA.md: el unifilar siempre coincide con el cableado).
 *
 * Nodos: bornes de aparatos y borneras, polos de peines, salidas a circuito
 * (una por circuito y función: la fase y el neutro de un circuito son
 * conductores distintos) y la entrada del tablero (una por función).
 *
 * Aristas:
 * - cable: un conductor.
 * - peine: el polo de un peine con el borne de cada módulo que cubre.
 * - puente: bornes unidos dentro de una bornera.
 * - paso: el borne de arriba y el de abajo de un polo de un aparato de
 *   maniobra (térmica, diferencial, general). No une redes: es el aparato.
 *
 * Redes: conjuntos de nodos al mismo potencial (cables, peines y puentes, sin
 * atravesar aparatos).
 */
import { CATALOGO } from '../catalogo/catalogo.ts';
import { TIPOS_MANIOBRA, type Catalogo, type ItemAparato, type Polo } from '../catalogo/tipos.ts';
import type { ExtremoConductor, Funcion, Id, Tablero } from '../model/tipos.ts';

export type TipoNodo = 'borne' | 'salida' | 'peine' | 'entrada';
export type TipoArista = 'cable' | 'peine' | 'puente' | 'paso';

export interface Nodo {
  id: string;
  tipo: TipoNodo;
  /** Aparato o peine. */
  elementoId?: Id;
  borneId?: string;
  circuitoId?: Id;
  /** Polo del borne o del peine (salidas: no tienen). */
  polo?: Polo;
  /**
   * Función que el polo impone a la red: solo en borneras y peines con polo
   * asignado. El polo N de un aparato de maniobra no la impone (en IT lleva una fase).
   */
  funcionFija?: Funcion;
}

export interface Arista {
  a: string;
  b: string;
  tipo: TipoArista;
  conductorId?: Id;
  funcion?: Funcion;
  elementoId?: Id;
}

export interface Red {
  indice: number;
  nodos: string[];
  conductores: Id[];
  /** Funciones presentes: de los cables y de los polos con fase asignada (L1, L2, L3, N, PE). */
  funciones: Funcion[];
}

export interface GrafoTablero {
  tableroId: Id;
  nodos: ReadonlyMap<string, Nodo>;
  aristas: readonly Arista[];
  redes: readonly Red[];
  redDe: ReadonlyMap<string, number>;
  /** Extremos de cables que apuntan a algo que no existe. */
  extremosInvalidos: { conductorId: Id; extremo: 'desde' | 'hasta' }[];
}

export const idBorne = (elementoId: Id, borneId: string) => `b:${elementoId}:${borneId}`;
export const idSalida = (circuitoId: Id, funcion: Funcion) => `s:${circuitoId}:${funcion}`;
export const idPolosPeine = (peineId: Id, k: number) => `p:${peineId}:${k}`;
export const idEntrada = (funcion: Funcion) => `e:${funcion}`;

/** Módulo del riel donde está un borne de un aparato. */
export function moduloDeBorne(modulo: number, item: ItemAparato, xMm: number): number {
  return modulo + Math.min(item.modulos - 1, Math.floor(xMm / (item.dimMm.ancho / item.modulos)));
}

const FUNCION_DE_POLO: Partial<Record<Polo, Funcion>> = { L1: 'L1', L2: 'L2', L3: 'L3', N: 'N', PE: 'PE' };

export function construirGrafo(t: Tablero, catalogo: Catalogo = CATALOGO): GrafoTablero {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const extremosInvalidos: GrafoTablero['extremosInvalidos'] = [];

  // Bornes, puentes internos y pasos de cada aparato.
  for (const d of t.dispositivos) {
    const item = catalogo.aparatos.get(d.catalogoId);
    if (!item) continue;
    const maniobra = TIPOS_MANIOBRA.includes(item.tipo);
    for (const b of item.bornes) {
      const id = idBorne(d.id, b.id);
      // En el protector de sobretensiones solo la tierra impone su función (en IT el polo N lleva una fase).
      const fija = maniobra || (item.tipo === 'protector_transitorias' && b.polo !== 'PE') ? undefined : FUNCION_DE_POLO[b.polo];
      nodos.set(id, { id, tipo: 'borne', elementoId: d.id, borneId: b.id, polo: b.polo, ...(fija ? { funcionFija: fija } : {}) });
    }
    for (const grupo of item.puentes) {
      for (let i = 1; i < grupo.length; i++) {
        aristas.push({ a: idBorne(d.id, grupo[i - 1] ?? ''), b: idBorne(d.id, grupo[i] ?? ''), tipo: 'puente', elementoId: d.id });
      }
    }
    for (const [sup, inf] of item.pasos) {
      aristas.push({ a: idBorne(d.id, sup), b: idBorne(d.id, inf), tipo: 'paso', elementoId: d.id });
    }
  }

  // Peines: cada polo del peine se une con el borne del módulo que le toca.
  for (const pe of t.peines) {
    const item = catalogo.peines.get(pe.catalogoId);
    if (!item) continue;
    item.polos.forEach((polo, k) => {
      const id = idPolosPeine(pe.id, k);
      const fija = FUNCION_DE_POLO[polo];
      nodos.set(id, { id, tipo: 'peine', elementoId: pe.id, polo, ...(fija ? { funcionFija: fija } : {}) });
    });
    for (const d of t.dispositivos) {
      if (d.rielId !== pe.rielId) continue;
      const ap = catalogo.aparatos.get(d.catalogoId);
      if (!ap?.aceptaPeine) continue;
      for (const b of ap.bornes) {
        if (b.lado !== pe.lado) continue;
        const m = moduloDeBorne(d.modulo, ap, b.posMm[0]);
        if (m < pe.modulo || m >= pe.modulo + pe.largoModulos) continue;
        const k = (m - pe.modulo) % item.polos.length;
        aristas.push({ a: idPolosPeine(pe.id, k), b: idBorne(d.id, b.id), tipo: 'peine', elementoId: pe.id });
      }
    }
  }

  // Cables.
  const nodoDeExtremo = (e: ExtremoConductor, funcion: Funcion): string | null => {
    if (e.tipo === 'entrada') {
      // Lo que llega al tablero: un nodo por función (la fase y el neutro que entran son conductores distintos).
      const id = idEntrada(funcion);
      if (!nodos.has(id)) nodos.set(id, { id, tipo: 'entrada' });
      return id;
    }
    if (e.tipo === 'salida') {
      const id = idSalida(e.circuitoId, funcion);
      if (!nodos.has(id)) nodos.set(id, { id, tipo: 'salida', circuitoId: e.circuitoId });
      return id;
    }
    const id = idBorne(e.elementoId, e.borneId);
    return nodos.has(id) ? id : null;
  };
  for (const c of t.conductores) {
    const a = nodoDeExtremo(c.desde, c.funcion);
    const b = nodoDeExtremo(c.hasta, c.funcion);
    if (!a) extremosInvalidos.push({ conductorId: c.id, extremo: 'desde' });
    if (!b) extremosInvalidos.push({ conductorId: c.id, extremo: 'hasta' });
    if (a && b) aristas.push({ a, b, tipo: 'cable', conductorId: c.id, funcion: c.funcion });
  }

  // Redes: unión de nodos por cables, peines y puentes.
  const padre = new Map<string, string>([...nodos.keys()].map((k) => [k, k]));
  const raiz = (x: string): string => {
    let r = x;
    while (padre.get(r) !== r) r = padre.get(r) ?? r;
    padre.set(x, r);
    return r;
  };
  for (const ar of aristas) {
    if (ar.tipo === 'paso') continue;
    padre.set(raiz(ar.a), raiz(ar.b));
  }
  const porRaiz = new Map<string, Red>();
  const redDe = new Map<string, number>();
  const redes: Red[] = [];
  for (const id of nodos.keys()) {
    const r = raiz(id);
    let red = porRaiz.get(r);
    if (!red) {
      red = { indice: redes.length, nodos: [], conductores: [], funciones: [] };
      porRaiz.set(r, red);
      redes.push(red);
    }
    red.nodos.push(id);
    redDe.set(id, red.indice);
    const f = nodos.get(id)?.funcionFija;
    if (f && !red.funciones.includes(f)) red.funciones.push(f);
  }
  for (const ar of aristas) {
    if (ar.tipo !== 'cable' || !ar.conductorId || !ar.funcion) continue;
    const red = redes[redDe.get(ar.a) ?? -1];
    if (!red) continue;
    red.conductores.push(ar.conductorId);
    if (!red.funciones.includes(ar.funcion)) red.funciones.push(ar.funcion);
  }

  return { tableroId: t.id, nodos, aristas, redes, redDe, extremosInvalidos };
}

/**
 * Aparatos aguas arriba de una red, de abajo hacia arriba: se entra a cada
 * aparato por un borne inferior (lado de la carga) y se sale por el superior
 * (lado de la alimentación). Supone aparatos alimentados desde arriba.
 */
export function aparatosAguasArriba(g: GrafoTablero, nodoInicial: string): Id[] {
  const visto = new Set<number>();
  const aparatos: Id[] = [];
  const cola: number[] = [];
  const inicio = g.redDe.get(nodoInicial);
  if (inicio === undefined) return [];
  cola.push(inicio);
  const pasos = g.aristas.filter((a) => a.tipo === 'paso');
  while (cola.length > 0) {
    const r = cola.shift() as number;
    if (visto.has(r)) continue;
    visto.add(r);
    for (const p of pasos) {
      // p.a = borne superior, p.b = borne inferior.
      if (g.redDe.get(p.b) !== r) continue;
      if (p.elementoId && !aparatos.includes(p.elementoId)) aparatos.push(p.elementoId);
      const arriba = g.redDe.get(p.a);
      if (arriba !== undefined && !visto.has(arriba)) cola.push(arriba);
    }
  }
  return aparatos;
}
