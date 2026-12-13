/**
 * Constructores de proyectos para tests. Los valores por defecto son
 * FICTICIOS y solo sirven para armar casos de prueba.
 */
import type {
  Circuito,
  Conductor,
  Destino,
  Dispositivo,
  Ducto,
  Estado,
  Id,
  Proyecto,
  Suministro,
  Tablero,
} from '../../src/core/model/tipos.ts';
import { VERSION_ESQUEMA } from '../../src/core/model/version.ts';

export function tablero(parcial: Partial<Tablero> & { id: Id }): Tablero {
  return {
    nombre: parcial.id,
    tipo: 'general',
    estado: 'nuevo',
    factorSimultaneidad: 1,
    gabinete: { filas: 1, modulosPorFila: 12, montaje: 'embutir', dimMm: null },
    rieles: [],
    dispositivos: [],
    peines: [],
    conductores: [],
    ...parcial,
  };
}

/** Seccional alimentado desde `desde` por el circuito `circuitoId` y la salida `dispositivoId`. */
export function seccional(
  id: Id,
  alimentacion: { desde: Id; dispositivoId: Id; circuitoId: Id },
  parcial: Partial<Tablero> = {},
): Tablero {
  return tablero({
    id,
    tipo: 'seccional',
    alimentacion: {
      desdeTableroId: alimentacion.desde,
      dispositivoId: alimentacion.dispositivoId,
      circuitoId: alimentacion.circuitoId,
    },
    ...parcial,
  });
}

export function circuito(parcial: Partial<Circuito> & { id: Id; tableroId: Id }): Circuito {
  return {
    nombre: parcial.id,
    estado: 'nuevo',
    tipo: 'otro',
    fases: ['L1'],
    potenciaW: 1000,
    cosPhi: 1,
    factorDemanda: 1,
    metodoInstalacion: 'M1',
    aislacion: 'PVC',
    conductoresCargados: 2,
    agrupamiento: 1,
    tempAmbienteC: 30,
    longitud: { modo: 'manual', m: 10 },
    receptores: '',
    tipoReceptor: null,
    comando: null,
    elementoArranque: '',
    conducto: { material: '', emplazamiento: '' },
    ...parcial,
  };
}

export function dispositivo(
  id: Id,
  catalogoId: string,
  params: Record<string, unknown> = {},
  estado: Estado = 'nuevo',
): Dispositivo {
  return { id, catalogoId, rielId: 'riel-1', modulo: 0, estado, params };
}

/** Cable de una salida de térmica a un circuito. */
export function salida(id: Id, dispositivoId: Id, circuitoId: Id, estado: Estado = 'nuevo'): Conductor {
  return {
    id,
    desde: { tipo: 'borne', elementoId: dispositivoId, borneId: '2' },
    hasta: { tipo: 'salida', circuitoId },
    funcion: 'L1',
    estado,
    seccionMm2: 2.5,
    color: 'x',
    terminalDesde: 'puntera',
    terminalHasta: 'ninguno',
  };
}

export const SUMINISTRO_MONO: Suministro = { tipo: 'monofasico', esquemaTierra: 'TT', tensionFN: 220, tensionFF: 380, frecuencia: 50, fasesMonofasico: ['L1'], inIcpA: null };
export const SUMINISTRO_TRI: Suministro = { tipo: 'trifasico', esquemaTierra: 'TT', tensionFN: 220, tensionFF: 380, frecuencia: 50, fasesMonofasico: ['L1'], inIcpA: null };
/** Red IT de 3 × 220 V sin neutro (valores de prueba). */
export const SUMINISTRO_IT: Suministro = { tipo: 'trifasico', esquemaTierra: 'IT', tensionFN: 127, tensionFF: 220, frecuencia: 50, fasesMonofasico: ['L1', 'L2'], inIcpA: null };

/** Id de la línea general que agrega `proyecto()`. */
export const ID_LINEA_GENERAL = 'LG';

/**
 * Proyecto de prueba. Si hay tablero general, le agrega su línea general
 * (ICP → TG) de 0 m, para que la caída en las barras del general sea 0 como
 * antes de la Fase 4; `lineaGeneral: false` no la agrega y un objeto cambia sus datos.
 */
export function proyecto(datos: {
  tableros: Tablero[];
  circuitos?: Circuito[];
  suministro?: Suministro;
  margenLongitudPct?: number;
  destino?: Destino | null;
  lineaGeneral?: Partial<Circuito> | false;
  potenciaContratadaKW?: number;
  ductos?: Ducto[];
}): Proyecto {
  const suministro: Suministro = {
    ...(datos.suministro ?? SUMINISTRO_MONO),
    ...(datos.potenciaContratadaKW !== undefined ? { potenciaContratadaKW: datos.potenciaContratadaKW } : {}),
  };
  const general = datos.tableros.find((t) => t.tipo === 'general');
  const linea =
    general && datos.lineaGeneral !== false
      ? [
          circuito({
            id: ID_LINEA_GENERAL,
            nombre: 'Línea general',
            tableroId: general.id,
            estado: general.estado,
            tipo: 'linea_general',
            fases: suministro.tipo === 'trifasico' ? ['L1', 'L2', 'L3'] : [...suministro.fasesMonofasico],
            conductoresCargados: suministro.tipo === 'trifasico' ? 3 : 2,
            longitud: { modo: 'manual', m: 0 },
            ...(datos.lineaGeneral ?? {}),
          }),
        ]
      : [];
  return {
    version: VERSION_ESQUEMA,
    meta: { nombre: 'Prueba', fecha: '2026-12-11', tipoProyecto: 'reforma', destino: datos.destino === undefined ? 'vivienda' : datos.destino },
    suministro,
    tableros: datos.tableros,
    circuitos: [...linea, ...(datos.circuitos ?? [])],
    ductos: datos.ductos ?? [],
    planta: { unidadesDxf: 'm', escalaAMetros: 1, capas: [], entidades: [], simbolos: [], trazados: [], tamanoSimbolosM: 0.25 },
    config: { margenLongitudPct: datos.margenLongitudPct ?? 0, desperdicioCablePct: 0, esquemaColoresPunteras: 'DIN46228' },
  };
}

/** Catálogo mínimo de prueba: el tipo sale del prefijo del id ("general-2p" → "general"). */
export const catalogoPrueba = (catalogoId: string) => ({ tipo: catalogoId.split('-')[0] ?? catalogoId });

/** Ducto de prueba: de un tablero a la instalación, sin tipo ni diámetro, salvo lo que se indique. */
export function ducto(parcial: Partial<Ducto> & { id: Id }): Ducto {
  return {
    nombre: parcial.id,
    estado: 'nuevo',
    desde: { tipo: 'tablero', tableroId: 'TG', entrada: null },
    hasta: { tipo: 'instalacion' },
    tipo: null,
    diametroMm: null,
    largoM: null,
    circuitoIds: [],
    ...parcial,
  };
}
