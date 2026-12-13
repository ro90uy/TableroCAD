/**
 * Cables, salidas a circuito, peines y datos del suministro. Funciones puras,
 * igual que operaciones.ts. Las validaciones visuales (sección, función,
 * cortocircuito) no bloquean: se muestran en el panel de revisión.
 */
import { CATALOGO, itemAparato, itemPeine } from '../catalogo/catalogo.ts';
import { TIPOS_MANIOBRA, type Catalogo } from '../catalogo/tipos.ts';
import { circuitoVacio, conductoresCargadosDe, fasesDelSuministro, TENSIONES_UTE } from '../model/fabricas.ts';
import { nuevoId, type GeneradorId } from '../model/ids.ts';
import type {
  Conductor,
  Estado,
  ExtremoConductor,
  Fase,
  Funcion,
  Id,
  Peine,
  Proyecto,
  Suministro,
  Tablero,
  TipoCircuito,
  TipoTerminal,
} from '../model/tipos.ts';
import { colorPorFuncion, type ContextoColor } from '../norma/consultas.ts';
import type { NormaUte } from '../norma/tipos.ts';
import { construirGrafo, idBorne } from '../topologia/grafo.ts';
import type { ResultadoOperacion } from './operaciones.ts';
import { coexisten } from './riel.ts';

const ok = (proyecto: Proyecto, ids: Id[] = []): ResultadoOperacion => ({ ok: true, proyecto, ids });
const falla = (motivo: string): ResultadoOperacion => ({ ok: false, motivo });

function reemplazarTablero(p: Proyecto, t: Tablero): Proyecto {
  return { ...p, tableros: p.tableros.map((x) => (x.id === t.id ? t : x)) };
}

const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];
const esFase = (f: Funcion): f is Fase => (FASES as readonly Funcion[]).includes(f);

export interface DatosCable {
  funcion: Funcion;
  seccionMm2: number;
  terminalDesde: TipoTerminal;
  terminalHasta: TipoTerminal;
  estado: Estado;
}

function borneExiste(t: Tablero, e: ExtremoConductor, catalogo: Catalogo): boolean {
  if (e.tipo !== 'borne') return true;
  const d = t.dispositivos.find((x) => x.id === e.elementoId);
  return Boolean(d && catalogo.aparatos.get(d.catalogoId)?.bornes.some((b) => b.id === e.borneId));
}

function mismoExtremo(a: ExtremoConductor, b: ExtremoConductor): boolean {
  if (a.tipo === 'borne' && b.tipo === 'borne') return a.elementoId === b.elementoId && a.borneId === b.borneId;
  if (a.tipo === 'entrada' && b.tipo === 'entrada') return true;
  return a.tipo === 'salida' && b.tipo === 'salida' && a.circuitoId === b.circuitoId;
}

function validarDatos(d: DatosCable): string | null {
  return Number.isFinite(d.seccionMm2) && d.seccionMm2 > 0 ? null : 'Elegí la sección del cable.';
}

/** Cable de borne a borne. */
export function agregarConductor(
  p: Proyecto,
  tableroId: Id,
  desde: ExtremoConductor,
  hasta: ExtremoConductor,
  datos: DatosCable,
  generarId: GeneradorId = nuevoId,
  catalogo: Catalogo = CATALOGO,
): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const motivo = validarDatos(datos);
  if (motivo) return falla(motivo);
  if (!borneExiste(t, desde, catalogo) || !borneExiste(t, hasta, catalogo)) return falla('El borne no existe.');
  if (mismoExtremo(desde, hasta)) return falla('El cable tiene que ir a otro borne.');
  if (t.conductores.some((c) => (mismoExtremo(c.desde, desde) && mismoExtremo(c.hasta, hasta)) || (mismoExtremo(c.desde, hasta) && mismoExtremo(c.hasta, desde)))) {
    return falla('Ya hay un cable entre esos dos bornes.');
  }
  const c: Conductor = { id: generarId(), desde, hasta, ...datos, color: null };
  return ok(reemplazarTablero(p, { ...t, conductores: [...t.conductores, c] }), [c.id]);
}

/**
 * Cable de un borne a la salida de un circuito. Si no se indica un circuito
 * existente del tablero, se crea uno con el nombre y el tipo dados.
 */
export function agregarSalidaCircuito(
  p: Proyecto,
  tableroId: Id,
  borne: { elementoId: Id; borneId: string },
  datos: DatosCable & { circuitoId?: Id; nombre?: string; tipo?: TipoCircuito },
  generarId: GeneradorId = nuevoId,
  catalogo: Catalogo = CATALOGO,
): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const motivo = validarDatos(datos);
  if (motivo) return falla(motivo);
  const desde: ExtremoConductor = { tipo: 'borne', ...borne };
  if (!borneExiste(t, desde, catalogo)) return falla('El borne no existe.');

  let circuitos = p.circuitos;
  let circuitoId = datos.circuitoId;
  if (circuitoId) {
    const existente = p.circuitos.find((c) => c.id === circuitoId);
    if (!existente || existente.tableroId !== tableroId) return falla('El circuito no es de este tablero.');
    if (existente.tipo === 'linea_general') return falla('La línea general llega al tablero: cableala como entrada del tablero.');
    if (existente.tipo === 'alimentador') {
      // El alimentador sale solo del aparato con el que se vinculó el seccional.
      const s = p.tableros.find((x) => x.alimentacion?.circuitoId === existente.id);
      if (!s?.alimentacion) return falla('Este alimentador no está vinculado a ningún seccional.');
      if (s.alimentacion.dispositivoId !== borne.elementoId) {
        return falla(`El alimentador de "${s.nombre}" sale de otro aparato: cambiá la salida en el seccional ("Se alimenta desde").`);
      }
    }
    if (esFase(datos.funcion) && !existente.fases.includes(datos.funcion) && existente.fases.length < 3) {
      circuitos = circuitos.map((c) => {
        if (c.id !== circuitoId) return c;
        const fases = [...c.fases, datos.funcion as Fase].sort();
        return { ...c, fases, conductoresCargados: conductoresCargadosDe(fases) };
      });
    }
  } else {
    const nombre = datos.nombre?.trim() ?? '';
    if (nombre === '') return falla('Poné un nombre para el circuito.');
    circuitoId = generarId();
    circuitos = [...circuitos, circuitoVacio(circuitoId, nombre, datos.tipo ?? 'otro', tableroId, datos.estado, esFase(datos.funcion) ? [datos.funcion] : [])];
  }
  const hasta: ExtremoConductor = { tipo: 'salida', circuitoId };
  if (t.conductores.some((c) => mismoExtremo(c.desde, desde) && mismoExtremo(c.hasta, hasta) && c.funcion === datos.funcion)) {
    return falla('Ese borne ya tiene esa salida.');
  }
  const { funcion, seccionMm2, terminalDesde, terminalHasta, estado } = datos;
  const c: Conductor = { id: generarId(), desde, hasta, funcion, seccionMm2, terminalDesde, terminalHasta, estado, color: null };
  return ok({ ...reemplazarTablero(p, { ...t, conductores: [...t.conductores, c] }), circuitos }, [c.id, circuitoId]);
}

/**
 * Cable desde la entrada del tablero (lo que llega: la línea general en el
 * general, el alimentador en un seccional) hasta un borne. Así se cablea el
 * primer aparato del tablero (por ejemplo, el diferencial de un seccional).
 * Como en las salidas, `datos.terminalDesde` es el terminal del lado del
 * borne y `datos.terminalHasta` el del lado de afuera; el cable se guarda
 * desde la entrada hasta el borne.
 */
export function agregarEntrada(
  p: Proyecto,
  tableroId: Id,
  borne: { elementoId: Id; borneId: string },
  datos: DatosCable,
  generarId: GeneradorId = nuevoId,
  catalogo: Catalogo = CATALOGO,
): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const motivo = validarDatos(datos);
  if (motivo) return falla(motivo);
  const desde: ExtremoConductor = { tipo: 'entrada' };
  const hasta: ExtremoConductor = { tipo: 'borne', ...borne };
  if (!borneExiste(t, hasta, catalogo)) return falla('El borne no existe.');
  if (t.conductores.some((c) => (mismoExtremo(c.desde, desde) && mismoExtremo(c.hasta, hasta)) || (mismoExtremo(c.hasta, desde) && mismoExtremo(c.desde, hasta)))) {
    return falla('Ese borne ya tiene un cable de la entrada.');
  }
  const { funcion, seccionMm2, terminalDesde, terminalHasta, estado } = datos;
  const c: Conductor = { id: generarId(), desde, hasta, funcion, seccionMm2, terminalDesde: terminalHasta, terminalHasta: terminalDesde, estado, color: null };
  return ok(reemplazarTablero(p, { ...t, conductores: [...t.conductores, c] }), [c.id]);
}

export function cambiarConductor(
  p: Proyecto,
  tableroId: Id,
  id: Id,
  cambios: Partial<Pick<Conductor, 'funcion' | 'seccionMm2' | 'color' | 'terminalDesde' | 'terminalHasta'>>,
): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  const c = t?.conductores.find((x) => x.id === id);
  if (!t || !c) return falla('El cable no existe.');
  if (cambios.seccionMm2 !== undefined && !(Number.isFinite(cambios.seccionMm2) && cambios.seccionMm2 > 0)) {
    return falla('La sección tiene que ser mayor que 0.');
  }
  const nuevo = { ...c, ...cambios };
  if (Object.entries(cambios).every(([k, v]) => Object.is(c[k as keyof Conductor], v))) return ok(p, [id]);
  return ok(reemplazarTablero(p, { ...t, conductores: t.conductores.map((x) => (x.id === id ? nuevo : x)) }), [id]);
}

export function borrarConductores(p: Proyecto, tableroId: Id, ids: readonly Id[]): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const set = new Set(ids);
  return ok(reemplazarTablero(p, { ...t, conductores: t.conductores.filter((c) => !set.has(c.id)) }));
}

// ---- Peines ----

/** null si el peine entra; si no, el motivo. */
export function motivoPeine(t: Tablero, pe: Omit<Peine, 'id'>, ignorar?: Id): string | null {
  const riel = t.rieles.find((r) => r.id === pe.rielId);
  if (!riel) return 'El riel no existe.';
  if (!itemPeine(pe.catalogoId)) return 'Ese peine no está en el catálogo.';
  if (!Number.isInteger(pe.largoModulos) || pe.largoModulos < 1) return 'El largo del peine tiene que ser un entero de al menos 1 módulo.';
  if (!Number.isInteger(pe.modulo) || pe.modulo < 0 || pe.modulo + pe.largoModulos > riel.modulos) {
    return `El peine no entra en el riel: ocupa ${pe.largoModulos} módulo(s) y el riel tiene ${riel.modulos}.`;
  }
  if (pe.seccionEquivalenteMm2 !== null && !(pe.seccionEquivalenteMm2 > 0)) return 'La sección equivalente tiene que ser mayor que 0.';
  const choque = t.peines.find(
    (o) =>
      o.id !== ignorar &&
      o.rielId === pe.rielId &&
      o.lado === pe.lado &&
      coexisten(o.estado, pe.estado) &&
      o.modulo < pe.modulo + pe.largoModulos &&
      pe.modulo < o.modulo + o.largoModulos,
  );
  return choque ? 'Ya hay un peine en esos módulos.' : null;
}

/**
 * Largo sugerido para un peine que arranca en `modulo`: hasta el último
 * aparato que acepta peine de la tira continua que empieza ahí.
 */
export function largoPeineSugerido(t: Tablero, rielId: Id, modulo: number): number {
  const riel = t.rieles.find((r) => r.id === rielId);
  if (!riel) return 1;
  let fin = modulo;
  for (let m = modulo; m < riel.modulos; m++) {
    const d = t.dispositivos.find((x) => x.rielId === rielId && x.estado !== 'retirar' && x.modulo <= m && m < x.modulo + (itemAparato(x.catalogoId)?.modulos ?? 1));
    if (!d || !itemAparato(d.catalogoId)?.aceptaPeine) break;
    fin = m + 1;
  }
  return Math.max(1, fin - modulo);
}

export function agregarPeine(p: Proyecto, tableroId: Id, datos: Omit<Peine, 'id'>, generarId: GeneradorId = nuevoId): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const motivo = motivoPeine(t, datos);
  if (motivo) return falla(motivo);
  const pe: Peine = { id: generarId(), ...datos };
  return ok(reemplazarTablero(p, { ...t, peines: [...t.peines, pe] }), [pe.id]);
}

export function cambiarPeine(
  p: Proyecto,
  tableroId: Id,
  id: Id,
  cambios: Partial<Pick<Peine, 'rielId' | 'modulo' | 'largoModulos' | 'lado' | 'seccionEquivalenteMm2'>>,
): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  const pe = t?.peines.find((x) => x.id === id);
  if (!t || !pe) return falla('El peine no existe.');
  const nuevo = { ...pe, ...cambios };
  const motivo = motivoPeine(t, nuevo, id);
  if (motivo) return falla(motivo);
  return ok(reemplazarTablero(p, { ...t, peines: t.peines.map((x) => (x.id === id ? nuevo : x)) }), [id]);
}

export function borrarPeines(p: Proyecto, tableroId: Id, ids: readonly Id[]): ResultadoOperacion {
  const t = p.tableros.find((x) => x.id === tableroId);
  if (!t) return falla('El tablero no existe.');
  const set = new Set(ids);
  return ok(reemplazarTablero(p, { ...t, peines: t.peines.filter((x) => !set.has(x.id)) }));
}

// ---- Suministro ----

/**
 * Cambia datos del suministro. Al pasar a IT o salir de IT:
 * - las fases del monofásico pasan a ser dos (entre fases) o una;
 * - si las tensiones eran las de UTE para el esquema anterior, pasan a las del nuevo.
 * Si cambian las fases del monofásico, los cables y circuitos del proyecto
 * pasan a las fases nuevas (todas las fases salen del suministro).
 */
export function cambiarSuministro(
  p: Proyecto,
  cambios: Partial<Pick<Suministro, 'tipo' | 'esquemaTierra' | 'tensionFN' | 'tensionFF' | 'fasesMonofasico' | 'inIcpA'>> & {
    /** null la borra (sin cargar). */
    potenciaContratadaKW?: number | null;
  },
): ResultadoOperacion {
  const pc = cambios.potenciaContratadaKW;
  if (pc !== undefined && pc !== null && !(Number.isFinite(pc) && pc > 0)) {
    return falla('La potencia contratada tiene que ser mayor que 0.');
  }
  if (cambios.inIcpA !== undefined && cambios.inIcpA !== null && !(Number.isFinite(cambios.inIcpA) && cambios.inIcpA > 0)) {
    return falla('La In del ICP tiene que ser mayor que 0.');
  }
  const antes = p.suministro;
  const { potenciaContratadaKW, ...resto } = cambios;
  const s: Suministro = { ...antes, ...resto };
  if (potenciaContratadaKW === null) delete s.potenciaContratadaKW;
  else if (potenciaContratadaKW !== undefined) s.potenciaContratadaKW = potenciaContratadaKW;
  const eraIT = antes.esquemaTierra === 'IT';
  const esIT = s.esquemaTierra === 'IT';
  if (eraIT !== esIT) {
    const deAntes = eraIT ? TENSIONES_UTE.IT : TENSIONES_UTE.conNeutro;
    if (cambios.tensionFN === undefined && cambios.tensionFF === undefined && antes.tensionFN === deAntes.tensionFN && antes.tensionFF === deAntes.tensionFF) {
      Object.assign(s, esIT ? TENSIONES_UTE.IT : TENSIONES_UTE.conNeutro);
    }
    if (cambios.fasesMonofasico === undefined) {
      // La fase que ya tomaba se mantiene; en IT se suma la siguiente (R→S, S→T, T→R).
      const primera = s.fasesMonofasico[0] ?? 'L1';
      const siguiente = FASES[(FASES.indexOf(primera) + 1) % FASES.length] ?? 'L2';
      s.fasesMonofasico = esIT ? [primera, siguiente] : [primera];
    }
  }
  if (!(s.tensionFN > 0) || !(s.tensionFF > 0)) return falla('Las tensiones tienen que ser mayores que 0.');
  const fases = s.fasesMonofasico;
  if (fases.length !== (esIT ? 2 : 1) || new Set(fases).size !== fases.length || !fases.every(esFase)) {
    return falla(esIT ? 'En IT el monofásico va entre dos fases distintas.' : 'El monofásico toma una sola fase de la red.');
  }

  // Si cambian las fases del monofásico: las que siguen quedan igual y las que
  // se van pasan, en orden, a las que entran.
  const mapa = new Map<Funcion, Fase>();
  if (s.tipo === 'monofasico' && antes.tipo === 'monofasico') {
    const salen = antes.fasesMonofasico.filter((f) => !fases.includes(f));
    const entran = fases.filter((f) => !antes.fasesMonofasico.includes(f));
    salen.forEach((f, i) => {
      const nueva = entran[i];
      if (nueva) mapa.set(f, nueva);
    });
  }
  // La línea general toma todo el suministro: sigue sus fases.
  const conLinea = (circuitos: Proyecto['circuitos']): Proyecto['circuitos'] =>
    circuitos.map((c) => {
      if (c.tipo !== 'linea_general') return c;
      const fasesLinea = fasesDelSuministro(s);
      if (fasesLinea.length === c.fases.length && fasesLinea.every((f, i) => c.fases[i] === f)) return c;
      return { ...c, fases: fasesLinea, conductoresCargados: conductoresCargadosDe(fasesLinea) };
    });
  if (mapa.size === 0) {
    const circuitos = conLinea(p.circuitos);
    return ok({ ...p, suministro: s, ...(circuitos.some((c, i) => c !== p.circuitos[i]) ? { circuitos } : {}) });
  }
  const tableros = p.tableros.map((t) => ({
    ...t,
    conductores: t.conductores.map((c) => {
      const nueva = mapa.get(c.funcion);
      return nueva ? { ...c, funcion: nueva } : c;
    }),
  }));
  const circuitos = conLinea(p.circuitos.map((c) => ({ ...c, fases: c.fases.map((f) => mapa.get(f) ?? f) })));
  return ok({ ...p, suministro: s, tableros, circuitos });
}

// ---- Función sugerida y color ----

/** Sistema de un tablero, para elegir colores y sugerir funciones. */
export function contextoDeTablero(p: Proyecto, t: Tablero): ContextoColor {
  if (t.tipo === 'seccional') {
    const fases = p.circuitos.find((c) => c.id === t.alimentacion?.circuitoId)?.fases ?? [];
    if (fases.length === 1) return { sistema: 'monofasico', fases };
    if (fases.length === 2) return { sistema: 'monofasico_entre_fases', fases };
    if (fases.length === 3) return { sistema: 'trifasico', fases };
  }
  if (p.suministro.tipo === 'trifasico') return { sistema: 'trifasico', fases: FASES };
  const fases = p.suministro.fasesMonofasico;
  return fases.length === 2 ? { sistema: 'monofasico_entre_fases', fases } : { sistema: 'monofasico', fases: fases.slice(0, 1) };
}

/** Contexto de un cable: el de su circuito si es una salida; si no, el del tablero. */
export function contextoDeConductor(p: Proyecto, t: Tablero, c: Conductor): ContextoColor {
  const salida = [c.desde, c.hasta].find((e) => e.tipo === 'salida');
  if (salida?.tipo === 'salida') {
    const fases = p.circuitos.find((x) => x.id === salida.circuitoId)?.fases ?? [];
    if (fases.length === 1) return { sistema: 'monofasico', fases };
    if (fases.length === 2) return { sistema: 'monofasico_entre_fases', fases };
    if (fases.length === 3) return { sistema: 'trifasico', fases };
  }
  return contextoDeTablero(p, t);
}

/** Clave de color de un cable: la elegida a mano, o la automática por función. null = sin dato. */
export function colorDeConductor(p: Proyecto, t: Tablero, c: Conductor, norma: NormaUte | null): { clave: string | null; automatico: boolean } {
  if (c.color !== null) return { clave: c.color, automatico: false };
  if (!norma) return { clave: null, automatico: true };
  const d = colorPorFuncion(norma, c.funcion, contextoDeConductor(p, t, c));
  return { clave: d.tipo === 'valor' ? d.valor : null, automatico: true };
}

/**
 * Función sugerida para un cable que sale de un borne:
 * 1. la de la red donde ya está el borne (si tiene cables o un polo con fase asignada);
 * 2. la del polo (bornera de distribución, neutro o tierra);
 * 3. en un aparato, por la posición del polo y el sistema del tablero.
 */
export function funcionSugerida(p: Proyecto, t: Tablero, elementoId: Id, borneId: string, catalogo: Catalogo = CATALOGO): Funcion {
  const g = construirGrafo(t, catalogo);
  const red = g.redes[g.redDe.get(idBorne(elementoId, borneId)) ?? -1];
  if (red && red.funciones.length === 1 && red.funciones[0]) return red.funciones[0];

  const d = t.dispositivos.find((x) => x.id === elementoId);
  const item = d ? catalogo.aparatos.get(d.catalogoId) : undefined;
  const borne = item?.bornes.find((b) => b.id === borneId);
  if (!item || !borne) return 'L1';
  if (borne.polo === 'PE') return 'PE';
  if (borne.polo === 'L1' || borne.polo === 'L2' || borne.polo === 'L3') return borne.polo;

  const ctx = contextoDeTablero(p, t);
  const fasesCtx = (ctx.fases ?? ['L1']).filter(esFase);
  const indice = item.bornes.filter((b) => b.lado === borne.lado).indexOf(borne);
  // En IT no hay neutro distribuido: el polo N de un aparato lleva una fase más.
  const nEsFase = TIPOS_MANIOBRA.includes(item.tipo) && (p.suministro.esquemaTierra === 'IT' || ctx.sistema === 'monofasico_entre_fases');
  if (borne.polo === 'N' && !nEsFase) return 'N';
  if (ctx.sistema === 'trifasico') return FASES[indice % 3] ?? 'L1';
  return fasesCtx[indice % Math.max(1, fasesCtx.length)] ?? 'L1';
}
