/**
 * Forma de los datos normativos ya cargados y validados (src/data/norma-ute).
 * En todos lados, `null` significa "dato todavía no cargado": el cálculo
 * devuelve "sin dato" en vez de usar un valor por defecto.
 */
import type { Aislacion, Destino, TipoCircuito, TipoConducto } from '../model/tipos.ts';

export type ValorNorma = number | null;
/** Un límite que el RBT no fija se carga como "no_aplica". */
export type Limite = number | 'no_aplica' | null;

export interface Cabecera {
  fuente: string;
  edicion: string;
  pendienteVerificar: boolean;
}

/** Fila de una tabla con clave numérica (sección, temperatura, cantidad). Ordenadas de menor a mayor. */
export interface FilaNumerica {
  clave: number;
  valor: ValorNorma;
}

export interface TablaIz {
  aislacion: Aislacion;
  conductoresCargados: 2 | 3;
  /** Clave: sección en mm²; valor: Iz en A. */
  valores: FilaNumerica[];
}

export interface CorrientesAdmisibles extends Cabecera {
  metodos: ReadonlyMap<string, { descripcion: string | null; tablas: TablaIz[] }>;
}

export interface FactoresTemperatura extends Cabecera {
  /** Clave: temperatura ambiente en °C. */
  porAislacion: Record<Aislacion, FilaNumerica[]>;
}

export interface FactoresAgrupamiento extends Cabecera {
  /**
   * Clave: cantidad de conductores cargados agrupados en el mismo conducto o
   * bandeja (sin el neutro de un trifásico ni el PE). La última fila puede ser
   * abierta ("sin_tope" en el JSON, Infinity acá): "más de N".
   */
  porMetodo: ReadonlyMap<string, FilaNumerica[]>;
}

export interface CaidaTension extends Cabecera {
  /** porTipo: límite del tramo del circuito; totalPorTipo: acumulado desde el origen de la instalación hasta el punto de utilización. */
  limitesPct: { porTipo: Record<TipoCircuito, Limite>; totalPorTipo: Record<TipoCircuito, Limite> };
  temperaturaServicioC: Record<Aislacion, ValorNorma>;
  /** Clave: sección en mm²; valor: X en mΩ/m (0 donde se desprecia). */
  reactanciaMOhmPorM: FilaNumerica[];
}

export interface SeccionesMinimas extends Cabecera {
  /** "no_aplica": el RBT no fija un mínimo y la sección sale solo de la corriente y la caída (por ejemplo, el alimentador). */
  porTipo: Record<TipoCircuito, Limite>;
}

export type ReglaSeccion =
  | { tipo: 'igual_fase' }
  | { tipo: 'fija'; mm2: number }
  | { tipo: 'fraccion_fase'; factor: number };

export interface TramoRegla {
  /** Sección de fase hasta la que aplica (inclusive); "sin_tope" en el último tramo. */
  hastaMm2: number | 'sin_tope' | null;
  regla: ReglaSeccion | null;
}

/**
 * Hasta dónde vale la regla del PE (RBT cap. XXIII num. 4): para qué destinos
 * y hasta qué potencia contratada, según la tensión del suministro (clase
 * "220" V o "380" V del RBT; hoy 230 y 400 V). null en el JSON = vale siempre.
 */
export interface AlcanceRegla {
  destinos: Destino[] | null;
  potenciaMaxKW: { '220': ValorNorma; '380': ValorNorma };
}

export interface ConductorProteccion extends Cabecera {
  tramos: TramoRegla[];
  alcance: AlcanceRegla | null;
}

export interface ConductorNeutro extends Cabecera {
  /** En monofásico el neutro es igual a la fase (docs/03 §10). */
  trifasico: { tramos: TramoRegla[] };
}

export interface Diferencial extends Cabecera {
  porTipo: Record<TipoCircuito, { requiere: boolean | null; idnMa: number | 'no_aplica' | null }>;
  /**
   * Destinos donde vale el IΔn de `porTipo` (el RBT fija 30 mA solo en
   * instalaciones domiciliarias, cap. VIII num. 5 a). En los demás destinos el
   * IΔn no está fijado ("no aplica": sale de la resistencia de tierra).
   */
  aplicaIdnEnDestinos: Destino[] | null;
}

/** Desequilibrio admitido entre fases (RBT cap. II num. 9 a, Tabla I). */
export interface Desequilibrio extends Cabecera {
  /** Clave: potencia contratada en kW hasta la que vale (la última, abierta); valor: % admitido. */
  admitidoPctPorPotenciaKW: FilaNumerica[];
}

/** Claves de color de la paleta del catálogo, por función (RBT cap. II num. 3.2 i). */
export interface ColoresConductores extends Cabecera {
  /** Color de cada fase de la red: R = L1, S = L2, T = L3. En monofásico, el de la fase que se toma. */
  fases: { L1: string | null; L2: string | null; L3: string | null };
  neutro: string | null;
  proteccion: { PE: string | null; PEN: string | null };
  /** Colores admitidos en un conductor de protección (el de 'proteccion.PE' y, transitoriamente, otros). */
  admitidosEnPE: string[] | null;
  /** Colores que una fase no puede llevar, ni después del tablero general: siempre, y además cuando hay neutro. */
  prohibidosEnFase: { siempre: string[] | null; conNeutro: string[] | null };
}

export interface ProteccionesNormalizadas extends Cabecera {
  /** In disponibles en A, de menor a mayor. */
  corrientesNominalesA: number[] | null;
  curvas: string[] | null;
  /** Verificación I2 ≤ factorIz × Iz, con I2 = k2 × In (docs/03 §5). */
  sobrecarga: { k2: ValorNorma; factorIz: ValorNorma };
}

/** Motores (RBT cap. XIX). */
export interface Motores extends Cabecera {
  /** Iz del conductor de un motor solo ≥ factor × corriente a plena carga (num. 1.1.1). */
  factorConductorMotorSolo: ValorNorma;
  /** Potencia máxima de un motor monofásico, en HP (num. 1). */
  potenciaMaxMonofasicoHP: ValorNorma;
}

/** Puntos alimentados en salto desde una sola protección (RBT cap. IX num. 4). */
export interface BocasPorCircuito extends Cabecera {
  maximoPorProteccion: { luz: ValorNorma; toma: ValorNorma };
}

/** Una tabla del cap. IV: cuántos conductores entran según la sección y el diámetro. */
export interface TablaConducto {
  tabla: string;
  /** Diámetros nominales, de menor a mayor: en mm y como los nombra la tabla ("20 mm", "3/4\""). */
  diametros: { mm: number; texto: string }[];
  /** Por sección (mm², de menor a mayor): cantidad de conductores por diámetro, en el orden de `diametros`. */
  conductores: { seccion: number; valores: (number | null)[] }[];
}

/** Conductores por conducto (RBT cap. IV, Tablas I a V) y circuitos por conducto (Tabla VI). */
export interface Conductos extends Cabecera {
  /** Tabla VI. Clave: diámetro en mm; valor: cantidad máxima de circuitos. Los diámetros que no están no tienen límite. */
  circuitosPorDiametroMm: FilaNumerica[];
  porTipo: Record<TipoConducto, TablaConducto | null>;
}

export interface NormaUte {
  corrientesAdmisibles: CorrientesAdmisibles;
  factoresTemperatura: FactoresTemperatura;
  factoresAgrupamiento: FactoresAgrupamiento;
  caidaTension: CaidaTension;
  seccionesMinimas: SeccionesMinimas;
  conductorProteccion: ConductorProteccion;
  conductorNeutro: ConductorNeutro;
  diferencial: Diferencial;
  coloresConductores: ColoresConductores;
  proteccionesNormalizadas: ProteccionesNormalizadas;
  desequilibrio: Desequilibrio;
  motores: Motores;
  bocasPorCircuito: BocasPorCircuito;
  conductos: Conductos;
}

export const ARCHIVOS_NORMA = {
  corrientesAdmisibles: 'corrientes-admisibles.json',
  factoresTemperatura: 'factores-temperatura.json',
  factoresAgrupamiento: 'factores-agrupamiento.json',
  caidaTension: 'caida-tension.json',
  seccionesMinimas: 'secciones-minimas.json',
  conductorProteccion: 'conductor-proteccion.json',
  conductorNeutro: 'conductor-neutro.json',
  diferencial: 'diferencial.json',
  coloresConductores: 'colores-conductores.json',
  proteccionesNormalizadas: 'protecciones-normalizadas.json',
  desequilibrio: 'desequilibrio.json',
  motores: 'motores.json',
  bocasPorCircuito: 'bocas-por-circuito.json',
  conductos: 'conductos.json',
} as const satisfies Record<keyof NormaUte, string>;

export type ClaveNorma = keyof NormaUte;

/** Contenido crudo (JSON parseado) de cada archivo. */
export type FuentesNorma = Record<ClaveNorma, unknown>;

export interface DiagnosticoNorma {
  /** Problemas de forma: si hay alguno, la norma no se puede usar. */
  errores: string[];
  /** Datos en null, con su ubicación. */
  pendientes: { archivo: string; ruta: string }[];
  /** Archivos que todavía tienen "pendiente_verificar": true. */
  archivosPendientesVerificar: string[];
  /** Cantidad de valores cargados (no null) por archivo. */
  valoresCargados: Record<string, number>;
}

export interface ResultadoCargaNorma {
  norma: NormaUte | null;
  diagnostico: DiagnosticoNorma;
}
