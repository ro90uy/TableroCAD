/**
 * Ductos (caños) con los circuitos que pasan por ellos. Funciones puras,
 * igual que operaciones.ts.
 *
 * Extremos: el ICP (donde arranca la línea general), un tablero (con el lado
 * del gabinete por donde entra) o la instalación (hacia las bocas). El ducto
 * del ICP va al tablero general y lleva la línea general; el que une dos
 * tableros lleva el alimentador del seccional: al elegir esos extremos se
 * agrega solo.
 */
import { nuevoId, type GeneradorId } from '../model/ids.ts';
import type { Ducto, Estado, ExtremoDucto, Id, Proyecto, TipoConducto } from '../model/tipos.ts';
import type { ResultadoOperacion } from './operaciones.ts';

const ok = (proyecto: Proyecto, ids: Id[] = []): ResultadoOperacion => ({ ok: true, proyecto, ids });
const falla = (motivo: string): ResultadoOperacion => ({ ok: false, motivo });

/** Tableros que toca un ducto. */
export function tablerosDeDucto(d: Pick<Ducto, 'desde' | 'hasta'>): Id[] {
  return [d.desde, d.hasta].flatMap((e) => (e.tipo === 'tablero' ? [e.tableroId] : []));
}

/** Tablero donde se muestra el ducto: el de su origen o, si arranca en el ICP o en la instalación, el de su destino. */
export function tableroDeDucto(d: Pick<Ducto, 'desde' | 'hasta'>): Id | null {
  return tablerosDeDucto(d)[0] ?? null;
}

const mismoExtremo = (a: ExtremoDucto, b: ExtremoDucto) => a.tipo === b.tipo && (a.tipo !== 'tablero' || (b.tipo === 'tablero' && a.tableroId === b.tableroId));

/** Por qué los extremos no sirven, o null. */
function motivoExtremos(p: Proyecto, desde: ExtremoDucto, hasta: ExtremoDucto): string | null {
  for (const e of [desde, hasta]) {
    if (e.tipo === 'tablero' && !p.tableros.some((t) => t.id === e.tableroId)) return 'El tablero del ducto no existe.';
  }
  if (mismoExtremo(desde, hasta)) return 'El ducto tiene que ir de un lugar a otro distinto.';
  if (desde.tipo !== 'tablero' && hasta.tipo !== 'tablero') return 'Una de las puntas del ducto tiene que ser un tablero.';
  const icp = desde.tipo === 'icp' ? hasta : hasta.tipo === 'icp' ? desde : null;
  if (icp && !(icp.tipo === 'tablero' && p.tableros.find((t) => t.id === icp.tableroId)?.tipo === 'general')) {
    return 'El ducto del ICP va al tablero general (lleva la línea general).';
  }
  return null;
}

/** Circuitos que el ducto lleva por sus extremos: la línea general (ICP ↔ general) o el alimentador (tablero ↔ seccional). */
function circuitosPorExtremos(p: Proyecto, desde: ExtremoDucto, hasta: ExtremoDucto): Id[] {
  const tableros = [desde, hasta].flatMap((e) => (e.tipo === 'tablero' ? [e.tableroId] : []));
  if (desde.tipo === 'icp' || hasta.tipo === 'icp') {
    return p.circuitos.filter((c) => c.tipo === 'linea_general' && tableros.includes(c.tableroId)).map((c) => c.id);
  }
  if (tableros.length === 2) {
    return p.circuitos
      .filter((c) => c.tipo === 'alimentador' && tableros.includes(c.tableroId) && c.alimentaTableroId !== undefined && tableros.includes(c.alimentaTableroId))
      .map((c) => c.id);
  }
  return [];
}

/** Siguiente nombre libre: D1, D2… */
function nombreLibre(p: Proyecto): string {
  const usados = new Set(p.ductos.map((d) => d.nombre));
  for (let i = 1; ; i++) if (!usados.has(`D${i}`)) return `D${i}`;
}

export function agregarDucto(p: Proyecto, datos: { desde: ExtremoDucto; hasta: ExtremoDucto; estado: Estado }, generarId: GeneradorId = nuevoId): ResultadoOperacion {
  const motivo = motivoExtremos(p, datos.desde, datos.hasta);
  if (motivo) return falla(motivo);
  const d: Ducto = {
    id: generarId(),
    nombre: nombreLibre(p),
    estado: datos.estado,
    desde: datos.desde,
    hasta: datos.hasta,
    tipo: null,
    diametroMm: null,
    largoM: null,
    circuitoIds: circuitosPorExtremos(p, datos.desde, datos.hasta),
  };
  return ok({ ...p, ductos: [...p.ductos, d] }, [d.id]);
}

export type CambiosDucto = Partial<{
  nombre: string;
  estado: Estado;
  desde: ExtremoDucto;
  hasta: ExtremoDucto;
  tipo: TipoConducto | null;
  diametroMm: number | null;
  largoM: number | null;
}>;

export function cambiarDucto(p: Proyecto, id: Id, cambios: CambiosDucto): ResultadoOperacion {
  const d = p.ductos.find((x) => x.id === id);
  if (!d) return falla('El ducto no existe.');
  if (cambios.nombre !== undefined && cambios.nombre.trim() === '') return falla('El ducto necesita un nombre.');
  for (const [k, v] of [
    ['diámetro', cambios.diametroMm],
    ['largo', cambios.largoM],
  ] as const) {
    if (v !== undefined && v !== null && !(Number.isFinite(v) && v > 0)) return falla(`El ${k} del ducto tiene que ser mayor que 0.`);
  }
  const nuevo: Ducto = { ...d, ...cambios, ...(cambios.nombre !== undefined ? { nombre: cambios.nombre.trim() } : {}) };
  if (cambios.desde || cambios.hasta) {
    const motivo = motivoExtremos(p, nuevo.desde, nuevo.hasta);
    if (motivo) return falla(motivo);
    // Si los extremos nuevos piden la línea general o un alimentador, se agrega.
    const faltan = circuitosPorExtremos(p, nuevo.desde, nuevo.hasta).filter((c) => !nuevo.circuitoIds.includes(c));
    nuevo.circuitoIds = [...nuevo.circuitoIds, ...faltan];
  }
  return ok({ ...p, ductos: p.ductos.map((x) => (x.id === id ? nuevo : x)) }, [id]);
}

/** Pone o saca un circuito del ducto. El circuito tiene que ser de uno de los tableros del ducto. */
export function asignarCircuitoADucto(p: Proyecto, ductoId: Id, circuitoId: Id, pasa: boolean): ResultadoOperacion {
  const d = p.ductos.find((x) => x.id === ductoId);
  if (!d) return falla('El ducto no existe.');
  const c = p.circuitos.find((x) => x.id === circuitoId);
  if (!c) return falla('El circuito no existe.');
  if (pasa && !tablerosDeDucto(d).includes(c.tableroId)) return falla(`El circuito "${c.nombre}" no sale de los tableros que toca el ducto.`);
  const ya = d.circuitoIds.includes(circuitoId);
  if (ya === pasa) return ok(p);
  const circuitoIds = pasa ? [...d.circuitoIds, circuitoId] : d.circuitoIds.filter((x) => x !== circuitoId);
  return ok({ ...p, ductos: p.ductos.map((x) => (x.id === ductoId ? { ...x, circuitoIds } : x)) }, [ductoId]);
}

export function borrarDuctos(p: Proyecto, ids: readonly Id[]): ResultadoOperacion {
  const set = new Set(ids);
  if (!p.ductos.some((d) => set.has(d.id))) return ok(p);
  return ok({ ...p, ductos: p.ductos.filter((d) => !set.has(d.id)) });
}

/** Ductos sin los circuitos borrados (lo usan las bajas de circuitos y de tableros). */
export function ductosSinCircuitos(ductos: readonly Ducto[], borrados: ReadonlySet<Id>): Ducto[] {
  return ductos.map((d) => (d.circuitoIds.some((c) => borrados.has(c)) ? { ...d, circuitoIds: d.circuitoIds.filter((c) => !borrados.has(c)) } : d));
}
