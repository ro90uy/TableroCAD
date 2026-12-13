/**
 * Estructura del unifilar (docs/01 §3), derivada del modelo: nunca se dibuja a
 * mano. Por tablero: origen (ICP y línea general, o el alimentador que viene
 * de otro tablero) → aparatos en árbol según el cableado (general →
 * diferenciales → térmicas) → salidas a circuitos. Aparte, el esquema general
 * de distribución (el árbol de tableros con sus alimentadores).
 *
 * El árbol de aparatos sale del grafo eléctrico: el padre de un aparato es el
 * primero aguas arriba de sus bornes de entrada. Los circuitos cuelgan de su
 * protección (la del cableado o la de la alimentación del seccional).
 */
import { CATALOGO } from '../catalogo/catalogo.ts';
import { TIPOS_MANIOBRA, type Catalogo, type TipoAparato } from '../catalogo/tipos.ts';
import type { ResultadoCircuito, ResultadoProyecto, ResultadoTablero } from '../calc/tipos.ts';
import type { Circuito, Dispositivo, Estado, Fase, Id, Proyecto, Tablero, TipoCircuito } from '../model/tipos.ts';
import { construirArbol } from '../topologia/distribucion.ts';
import { aparatosAguasArriba, construirGrafo, idBorne } from '../topologia/grafo.ts';
import { proteccionesAsignadas } from '../topologia/protecciones.ts';

export interface SalidaUnifilar {
  circuitoId: Id;
  /** Número del circuito en su tablero (C1, C2…), en el orden del unifilar. */
  numero: number;
  nombre: string;
  tipo: TipoCircuito;
  estado: Estado;
  fases: Fase[];
  potenciaW: number | null;
  factorDemanda: number | null;
  /** Longitud cargada a mano, en m (null si falta o sale de la planta). */
  longitudM: number | null;
  /** Resultado del cálculo (estado final); no hay si el circuito se retira. */
  resultado: ResultadoCircuito | undefined;
  /** Si es un alimentador: el seccional que alimenta. */
  alimenta?: { tableroId: Id; nombre: string };
}

/** Protector contra sobretensiones transitorias: cuelga del aparato que lo alimenta, a tierra. */
export interface DpsUnifilar {
  dispositivoId: Id;
  ref: string;
  estado: Estado;
  /** Polos activos (fases y neutro). */
  polos: number;
  tipoDps: string | null;
  imaxKa: number | null;
}

export interface AparatoUnifilar {
  dispositivoId: Id;
  /** Referencia en el plano: IG, ID1, Q1… */
  ref: string;
  tipo: TipoAparato;
  estado: Estado;
  /** Polos que corta (incluido el neutro). */
  polos: number;
  inA: number | null;
  curva: string | null;
  /** Poder de corte en A. */
  icnA: number | null;
  idnMa: number | null;
  claseDif: string | null;
  hijos: AparatoUnifilar[];
  salidas: SalidaUnifilar[];
  /** Protectores de sobretensiones que se alimentan desde la salida de este aparato. */
  dps: DpsUnifilar[];
}

export type OrigenTablero =
  | { tipo: 'icp'; inIcpA: number | null; linea: SalidaUnifilar | null }
  | { tipo: 'alimentado'; desdeTableroId: Id; desdeNombre: string; ref: string | null; alimentador: SalidaUnifilar | null }
  | { tipo: 'sin_alimentacion' };

export interface EstructuraTablero {
  tableroId: Id;
  nombre: string;
  tipoTablero: Tablero['tipo'];
  estado: Estado;
  factorSimultaneidad: number;
  origen: OrigenTablero;
  /** Aparatos sin otro aparato aguas arriba (normalmente, el interruptor general). */
  raices: AparatoUnifilar[];
  /** Circuitos del tablero que no tienen protección asignada. */
  sinProteccion: SalidaUnifilar[];
  /** Protectores de sobretensiones sin conectar a ningún aparato. */
  dpsSueltos: DpsUnifilar[];
  /** Todas las salidas, en el orden del unifilar (las del cuadro de cargas). */
  salidas: SalidaUnifilar[];
  tieneBorneTierra: boolean;
  resumen: ResultadoTablero | undefined;
  /** Estados presentes, para la leyenda. */
  estados: Estado[];
}

/** Prefijo de la referencia de un aparato en el plano. */
const PREFIJO: Partial<Record<TipoAparato, string>> = { general: 'IG', diferencial: 'ID', termica: 'Q', protector_tension: 'PT', protector_transitorias: 'DPS' };

function numero(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Orden físico: fila del riel y módulo. */
function ordenFisico(t: Tablero): (a: Dispositivo, b: Dispositivo) => number {
  const fila = new Map(t.rieles.map((r) => [r.id, r.fila]));
  return (a, b) => (fila.get(a.rielId ?? '') ?? 99) - (fila.get(b.rielId ?? '') ?? 99) || a.modulo - b.modulo;
}

/** Aparatos de maniobra del tablero en orden físico, con su referencia (IG, ID1, Q1…). */
export function referenciasAparatos(t: Tablero, catalogo: Catalogo = CATALOGO): Map<Id, string> {
  const refs = new Map<Id, string>();
  const cuenta = new Map<string, number>();
  // Aparatos de maniobra y protectores de sobretensiones (estos no cortan, pero llevan referencia en el plano).
  const maniobra = t.dispositivos.filter((d) => {
    const tipo = catalogo.aparatos.get(d.catalogoId)?.tipo;
    return tipo !== undefined && (TIPOS_MANIOBRA.includes(tipo) || tipo === 'protector_transitorias');
  });
  const total = new Map<string, number>();
  for (const d of maniobra) {
    const p = PREFIJO[catalogo.aparatos.get(d.catalogoId)?.tipo as TipoAparato] ?? 'Q';
    total.set(p, (total.get(p) ?? 0) + 1);
  }
  for (const d of [...maniobra].sort(ordenFisico(t))) {
    const p = PREFIJO[catalogo.aparatos.get(d.catalogoId)?.tipo as TipoAparato] ?? 'Q';
    const n = (cuenta.get(p) ?? 0) + 1;
    cuenta.set(p, n);
    // Un único general se llama IG a secas.
    refs.set(d.id, p === 'IG' && (total.get(p) ?? 0) === 1 ? 'IG' : `${p}${n}`);
  }
  return refs;
}

function salidaDe(c: Circuito, n: number, res: ResultadoProyecto, tableros: ReadonlyMap<Id, Tablero>): SalidaUnifilar {
  const destino = c.tipo === 'alimentador' && c.alimentaTableroId ? tableros.get(c.alimentaTableroId) : undefined;
  return {
    circuitoId: c.id,
    numero: n,
    nombre: c.nombre,
    tipo: c.tipo,
    estado: c.estado,
    fases: c.fases,
    potenciaW: c.potenciaW,
    factorDemanda: c.factorDemanda,
    longitudM: c.longitud.modo === 'manual' ? c.longitud.m : null,
    resultado: res.circuitos[c.id],
    ...(destino ? { alimenta: { tableroId: destino.id, nombre: destino.nombre } } : {}),
  };
}

/**
 * Estructura del unifilar de un tablero. `p` es la vista que se dibuja (con el
 * filtro de la pestaña); `res`, el cálculo (sobre el estado final).
 */
export function estructuraTablero(p: Proyecto, tableroId: Id, res: ResultadoProyecto, catalogo: Catalogo = CATALOGO): EstructuraTablero | null {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return null;
  const tableros = new Map(p.tableros.map((x) => [x.id, x]));
  const g = construirGrafo(t, catalogo);
  const tipoDe = (d: Dispositivo) => catalogo.aparatos.get(d.catalogoId)?.tipo;
  const maniobra = t.dispositivos.filter((d) => TIPOS_MANIOBRA.includes(tipoDe(d) as TipoAparato)).sort(ordenFisico(t));
  const esManiobra = new Set(maniobra.map((d) => d.id));
  const refs = referenciasAparatos(t, catalogo);

  // Protectores de sobretensiones: cuelgan del primer aparato aguas arriba de sus bornes (null si no están conectados).
  const dpsDe = new Map<Id | null, DpsUnifilar[]>();
  for (const d of t.dispositivos.filter((x) => tipoDe(x) === 'protector_transitorias').sort(ordenFisico(t))) {
    const item = catalogo.aparatos.get(d.catalogoId);
    const arriba =
      (item?.bornes ?? [])
        .filter((b) => b.lado === 'superior')
        .flatMap((b) => aparatosAguasArriba(g, idBorne(d.id, b.id)))
        .find((x) => esManiobra.has(x)) ?? null;
    const x: DpsUnifilar = {
      dispositivoId: d.id,
      ref: refs.get(d.id) ?? 'DPS',
      estado: d.estado,
      polos: item?.polos.length ?? 2,
      tipoDps: typeof d.params['tipoDps'] === 'string' ? d.params['tipoDps'] : null,
      imaxKa: numero(d.params['imaxKa']),
    };
    dpsDe.set(arriba, [...(dpsDe.get(arriba) ?? []), x]);
  }

  // Padre de cada aparato: el primero aguas arriba de sus bornes de entrada (primero los de fase).
  const padre = new Map<Id, Id | null>();
  for (const d of maniobra) {
    const item = catalogo.aparatos.get(d.catalogoId);
    const entradas = (item?.bornes ?? []).filter((b) => b.lado === 'superior').sort((a, b) => Number(a.polo === 'N') - Number(b.polo === 'N'));
    let arriba: Id | null = null;
    for (const b of entradas) {
      const lista = aparatosAguasArriba(g, idBorne(d.id, b.id)).filter((x) => x !== d.id && esManiobra.has(x));
      if (lista[0]) {
        arriba = lista[0];
        break;
      }
    }
    padre.set(d.id, arriba);
  }
  // Un cableado raro podría dejar un ciclo: se corta donde se detecta.
  for (const d of maniobra) {
    const vistos = new Set<Id>([d.id]);
    let x = padre.get(d.id) ?? null;
    while (x !== null) {
      if (vistos.has(x)) {
        padre.set(d.id, null);
        break;
      }
      vistos.add(x);
      x = padre.get(x) ?? null;
    }
  }

  // Circuitos del tablero (sin la línea general) colgados de su protección.
  const prot = proteccionesAsignadas(p);
  const circuitos = p.circuitos.filter((c) => c.tableroId === t.id && c.tipo !== 'linea_general');
  const deAparato = new Map<Id, Circuito[]>();
  const sueltos: Circuito[] = [];
  for (const c of circuitos) {
    const a = prot.get(c.id);
    if (a && a.tableroId === t.id && esManiobra.has(a.dispositivoId)) deAparato.set(a.dispositivoId, [...(deAparato.get(a.dispositivoId) ?? []), c]);
    else sueltos.push(c);
  }

  // Orden físico de los circuitos, como se recorre el dibujo: primero lo que
  // cuelga de los aparatos de abajo, después las salidas del propio aparato.
  const hijosDe = (id: Id | null) => maniobra.filter((x) => (padre.get(x.id) ?? null) === id);
  const fisico: Id[] = [];
  const recorrer = (d: Dispositivo) => {
    hijosDe(d.id).forEach(recorrer);
    for (const c of deAparato.get(d.id) ?? []) fisico.push(c.id);
  };
  hijosDe(null).forEach(recorrer);
  for (const c of sueltos) fisico.push(c.id);

  // Orden elegido a mano (Tablero.ordenManual): manda en la numeración. En el
  // dibujo, las salidas de cada aparato y los aparatos hermanos van según su
  // primer circuito; los que no figuran en la lista, al final, en orden físico.
  const enTablero = new Set(fisico);
  const manual = (t.ordenManual ?? []).filter((id, i, a) => enTablero.has(id) && a.indexOf(id) === i);
  const rango = manual.length > 0 ? new Map([...manual, ...fisico.filter((id) => !manual.includes(id))].map((id, i) => [id, i])) : null;
  const comparar = (x: number, y: number) => (x === y ? 0 : x < y ? -1 : 1);
  const minimo = new Map<Id, number>();
  const minimoDe = (d: Dispositivo): number => {
    const guardado = minimo.get(d.id);
    if (guardado !== undefined) return guardado;
    const propios = (deAparato.get(d.id) ?? []).map((c) => rango?.get(c.id) ?? Infinity);
    const m = Math.min(...propios, ...hijosDe(d.id).map(minimoDe));
    minimo.set(d.id, m);
    return m;
  };
  const hermanos = (id: Id | null) => (rango ? [...hijosDe(id)].sort((a, b) => comparar(minimoDe(a), minimoDe(b))) : hijosDe(id));
  if (rango) {
    const porRango = (a: Circuito, b: Circuito) => comparar(rango.get(a.id) ?? Infinity, rango.get(b.id) ?? Infinity);
    for (const lista of deAparato.values()) lista.sort(porRango);
    sueltos.sort(porRango);
  }

  const salidas: SalidaUnifilar[] = [];
  const nueva = (c: Circuito) => {
    const s = salidaDe(c, rango ? (rango.get(c.id) ?? salidas.length) + 1 : salidas.length + 1, res, tableros);
    salidas.push(s);
    return s;
  };
  const armar = (d: Dispositivo): AparatoUnifilar => {
    const item = catalogo.aparatos.get(d.catalogoId);
    const hijos = hermanos(d.id).map(armar);
    return {
      dispositivoId: d.id,
      ref: refs.get(d.id) ?? '?',
      tipo: item?.tipo ?? 'termica',
      estado: d.estado,
      polos: item?.polos.length ?? 1,
      inA: numero(d.params['in']),
      curva: typeof d.params['curva'] === 'string' ? d.params['curva'] : null,
      icnA: numero(d.params['icn']),
      idnMa: numero(d.params['idn']),
      claseDif: typeof d.params['claseDif'] === 'string' ? d.params['claseDif'] : null,
      hijos,
      salidas: (deAparato.get(d.id) ?? []).map(nueva),
      dps: dpsDe.get(d.id) ?? [],
    };
  };
  const raices = hermanos(null).map(armar);
  const sinProteccion = sueltos.map(nueva);
  // Con orden manual, el cuadro de cargas y la numeración van en ese orden.
  if (rango) salidas.sort((a, b) => a.numero - b.numero);

  let origen: OrigenTablero;
  if (t.tipo === 'general') {
    const linea = p.circuitos.find((c) => c.id === res.lineaGeneralId && c.tableroId === t.id) ?? p.circuitos.find((c) => c.tipo === 'linea_general' && c.tableroId === t.id);
    origen = { tipo: 'icp', inIcpA: p.suministro.inIcpA, linea: linea ? salidaDe(linea, 0, res, tableros) : null };
  } else if (t.alimentacion) {
    const desde = tableros.get(t.alimentacion.desdeTableroId);
    const alim = p.circuitos.find((c) => c.id === t.alimentacion?.circuitoId);
    origen = {
      tipo: 'alimentado',
      desdeTableroId: t.alimentacion.desdeTableroId,
      desdeNombre: desde?.nombre ?? '?',
      ref: desde ? (referenciasAparatos(desde, catalogo).get(t.alimentacion.dispositivoId) ?? null) : null,
      alimentador: alim ? salidaDe(alim, 0, res, tableros) : null,
    };
  } else {
    origen = { tipo: 'sin_alimentacion' };
  }

  const estados = new Set<Estado>([t.estado, ...maniobra.map((d) => d.estado), ...circuitos.map((c) => c.estado)]);
  if (origen.tipo === 'icp' && origen.linea) estados.add(origen.linea.estado);
  return {
    tableroId: t.id,
    nombre: t.nombre,
    tipoTablero: t.tipo,
    estado: t.estado,
    factorSimultaneidad: t.factorSimultaneidad,
    origen,
    raices,
    sinProteccion,
    dpsSueltos: dpsDe.get(null) ?? [],
    salidas,
    tieneBorneTierra: t.dispositivos.some((d) => tipoDe(d) === 'bornera_pe'),
    resumen: res.tableros[t.id],
    estados: (['existente', 'nuevo', 'retirar'] as const).filter((e) => estados.has(e)),
  };
}

/**
 * Orden de los circuitos de un tablero como en el unifilar (de izquierda a
 * derecha, o el orden manual del tablero si lo tiene), para numerarlos igual
 * en la tabla y en el plano.
 */
export function ordenCircuitos(p: Proyecto, tableroId: Id, res: ResultadoProyecto, catalogo: Catalogo = CATALOGO): Id[] {
  return estructuraTablero(p, tableroId, res, catalogo)?.salidas.map((s) => s.circuitoId) ?? [];
}

export interface NodoDistribucion {
  tableroId: Id;
  nombre: string;
  tipo: Tablero['tipo'];
  estado: Estado;
  resumen: ResultadoTablero | undefined;
  /** El alimentador que llega a este tablero (null en el general). */
  alimentador: SalidaUnifilar | null;
  /** Referencia de la salida en el tablero de origen. */
  refSalida: string | null;
  hijos: NodoDistribucion[];
}

export interface EstructuraDistribucion {
  linea: SalidaUnifilar | null;
  inIcpA: number | null;
  raiz: NodoDistribucion | null;
  /** Tableros que no cuelgan del general. */
  sueltos: { tableroId: Id; nombre: string; estado: Estado }[];
  estados: Estado[];
}

/** Esquema general de distribución: el árbol de tableros con sus alimentadores. */
export function estructuraDistribucion(p: Proyecto, res: ResultadoProyecto, catalogo: Catalogo = CATALOGO): EstructuraDistribucion {
  const { arbol } = construirArbol(p);
  const tableros = new Map(p.tableros.map((t) => [t.id, t]));
  const estados = new Set<Estado>();
  const nodo = (id: Id): NodoDistribucion | null => {
    const t = tableros.get(id);
    if (!t) return null;
    estados.add(t.estado);
    const alim = t.alimentacion ? p.circuitos.find((c) => c.id === t.alimentacion?.circuitoId) : undefined;
    if (alim) estados.add(alim.estado);
    const desde = t.alimentacion ? tableros.get(t.alimentacion.desdeTableroId) : undefined;
    return {
      tableroId: t.id,
      nombre: t.nombre,
      tipo: t.tipo,
      estado: t.estado,
      resumen: res.tableros[t.id],
      alimentador: alim ? salidaDe(alim, 0, res, tableros) : null,
      refSalida: desde && t.alimentacion ? (referenciasAparatos(desde, catalogo).get(t.alimentacion.dispositivoId) ?? null) : null,
      hijos: (arbol.hijos.get(id) ?? []).map(nodo).filter((x): x is NodoDistribucion => x !== null),
    };
  };
  const linea = p.circuitos.find((c) => c.id === res.lineaGeneralId) ?? null;
  if (linea) estados.add(linea.estado);
  return {
    linea: linea ? salidaDe(linea, 0, res, tableros) : null,
    inIcpA: p.suministro.inIcpA,
    raiz: arbol.generalId !== null ? nodo(arbol.generalId) : null,
    sueltos: arbol.noConectados.map((id) => tableros.get(id)).filter((t): t is Tablero => t !== undefined).map((t) => ({ tableroId: t.id, nombre: t.nombre, estado: t.estado })),
    estados: (['existente', 'nuevo', 'retirar'] as const).filter((e) => estados.has(e)),
  };
}
