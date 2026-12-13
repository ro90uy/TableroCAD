import { nuevoId, type GeneradorId } from './ids.ts';
import type { Circuito, Destino, EsquemaTierra, Estado, Fase, Id, Proyecto, Suministro, Tablero, TipoCircuito, TipoProyecto } from './tipos.ts';
import { VERSION_ESQUEMA } from './version.ts';

export const NOMBRE_PROYECTO_POR_DEFECTO = 'Proyecto sin nombre';
export const NOMBRE_TABLERO_GENERAL = 'TG';
/** Tamaño inicial de los símbolos de la planta, en m (convención de dibujo: ~5 mm a escala 1:50). */
export const TAMANO_SIMBOLOS_M = 0.25;

export interface OpcionesProyectoNuevo {
  tipoProyecto: TipoProyecto;
  nombre?: string;
  /** Inyectable para tests. Por defecto, la fecha de hoy. */
  fecha?: Date;
  generarId?: GeneradorId;
  suministro?: Suministro['tipo'];
  /** null o ausente = se elige después. */
  esquemaTierra?: EsquemaTierra | null;
  /** null o ausente = se elige después. */
  destino?: Destino | null;
}

/** Fecha local en formato AAAA-MM-DD. */
export function fechaIso(fecha: Date): string {
  const a = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${a}-${m}-${d}`;
}

/**
 * Estado con el que nace lo que se crea al armar el proyecto: en una reforma
 * lo primero que se carga es lo existente; en una obra nueva, todo es nuevo.
 */
export function estadoInicial(tipoProyecto: TipoProyecto): Estado {
  return tipoProyecto === 'reforma' ? 'existente' : 'nuevo';
}

/** Valores de arranque del gabinete; el usuario los cambia en el panel de propiedades. */
export const GABINETE_INICIAL = { filas: 1, modulosPorFila: 12 } as const;

/** Un riel TS35 por fila, del largo de la fila. */
export function crearRieles(filas: number, modulos: number, generarId: GeneradorId = nuevoId): Tablero['rieles'] {
  return Array.from({ length: filas }, (_, fila) => ({ id: generarId(), fila, modulos }));
}

/**
 * Tablero vacío con un riel por fila. Las medidas del gabinete quedan en null:
 * se calculan con el gabinete genérico del catálogo hasta que se carguen a mano.
 */
export function crearTablero(datos: {
  nombre: string;
  tipo: Tablero['tipo'];
  estado: Estado;
  generarId?: GeneradorId;
}): Tablero {
  const generarId = datos.generarId ?? nuevoId;
  return {
    id: generarId(),
    nombre: datos.nombre,
    tipo: datos.tipo,
    estado: datos.estado,
    factorSimultaneidad: 1,
    gabinete: { ...GABINETE_INICIAL, montaje: 'embutir', dimMm: null },
    rieles: crearRieles(GABINETE_INICIAL.filas, GABINETE_INICIAL.modulosPorFila, generarId),
    dispositivos: [],
    peines: [],
    conductores: [],
  };
}

export function crearTableroGeneral(estado: Estado, generarId: GeneradorId = nuevoId): Tablero {
  return crearTablero({ nombre: NOMBRE_TABLERO_GENERAL, tipo: 'general', estado, generarId });
}

/**
 * Proyecto vacío con su tablero general.
 *
 * Las tensiones 220/380 V a 50 Hz son las que fija docs/01-ESPECIFICACION.md §6
 * como valor por defecto (RBT); el usuario las puede cambiar.
 * Los porcentajes de configuración arrancan en 0: no se agrega nada que el
 * usuario no haya pedido.
 */
/**
 * Suministro de un proyecto nuevo. Tensiones de UTE (Norma de Instalaciones de
 * Enlace NO-DYC-RE-0001/03, num. 5.1): con neutro (TT) 230 V fase-neutro y
 * 400 V entre fases; IT, 230 V entre fases sin neutro distribuido (la tensión
 * fase-neutro, 230/√3, no se usa). Monofásico: fase S (blanco, el color que
 * eligió Rodrigo) o, en IT, R y S.
 */
export function suministroPorDefecto(tipo: Suministro['tipo'], esquemaTierra: Suministro['esquemaTierra']): Suministro {
  const it = esquemaTierra === 'IT';
  return {
    tipo,
    esquemaTierra,
    ...(it ? TENSIONES_UTE.IT : TENSIONES_UTE.conNeutro),
    frecuencia: 50,
    fasesMonofasico: it ? ['L1', 'L2'] : ['L2'],
    inIcpA: null,
  };
}

/** Fases de un circuito que toma todo el suministro (la línea general): las tres, o las del monofásico. */
export function fasesDelSuministro(s: Suministro): Fase[] {
  return s.tipo === 'trifasico' ? ['L1', 'L2', 'L3'] : [...s.fasesMonofasico];
}

/** Conductores cargados según las fases: 3 en trifásico, 2 en monofásico (F-N o entre fases). */
export function conductoresCargadosDe(fases: readonly Fase[]): 2 | 3 | null {
  return fases.length === 3 ? 3 : fases.length > 0 ? 2 : null;
}

/** Circuito sin datos eléctricos: se cargan en la tabla de circuitos. */
export function circuitoVacio(id: Id, nombre: string, tipo: TipoCircuito, tableroId: Id, estado: Estado, fases: Fase[]): Circuito {
  return {
    id,
    nombre,
    estado,
    tableroId,
    tipo,
    fases,
    potenciaW: null,
    cosPhi: null,
    factorDemanda: null,
    metodoInstalacion: null,
    aislacion: null,
    conductoresCargados: conductoresCargadosDe(fases),
    agrupamiento: null,
    tempAmbienteC: null,
    longitud: { modo: 'manual', m: null },
    receptores: '',
    tipoReceptor: null,
    comando: null,
    elementoArranque: '',
    conducto: { material: '', emplazamiento: '', diametroMm: null, tipo: null },
  };
}

export const NOMBRE_LINEA_GENERAL = 'Línea general';

/** Línea general del ICP al tablero general, con las fases del suministro. */
export function circuitoLineaGeneral(id: Id, general: Tablero, suministro: Suministro): Circuito {
  return circuitoVacio(id, NOMBRE_LINEA_GENERAL, 'linea_general', general.id, general.estado, fasesDelSuministro(suministro));
}

/** Tensiones de UTE por esquema (ver suministroPorDefecto). */
export const TENSIONES_UTE = {
  conNeutro: { tensionFN: 230, tensionFF: 400 },
  IT: { tensionFN: 133, tensionFF: 230 },
} as const;

export function crearProyectoVacio(opciones: OpcionesProyectoNuevo): Proyecto {
  const nombre = opciones.nombre?.trim() || NOMBRE_PROYECTO_POR_DEFECTO;
  const generarId = opciones.generarId ?? nuevoId;
  const suministro = suministroPorDefecto(opciones.suministro ?? 'monofasico', opciones.esquemaTierra ?? null);
  const general = crearTableroGeneral(estadoInicial(opciones.tipoProyecto), generarId);
  return {
    version: VERSION_ESQUEMA,
    meta: {
      nombre,
      fecha: fechaIso(opciones.fecha ?? new Date()),
      tipoProyecto: opciones.tipoProyecto,
      destino: opciones.destino ?? null,
    },
    suministro,
    tableros: [general],
    circuitos: [circuitoLineaGeneral(generarId(), general, suministro)],
    planta: {
      unidadesDxf: 'm',
      escalaAMetros: 1,
      capas: [],
      entidades: [],
      simbolos: [],
      trazados: [],
      tamanoSimbolosM: TAMANO_SIMBOLOS_M,
    },
    config: {
      margenLongitudPct: 0,
      desperdicioCablePct: 0,
      esquemaColoresPunteras: 'DIN46228',
    },
  };
}
