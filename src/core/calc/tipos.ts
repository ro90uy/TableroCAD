import type { Estado, Fase, Id } from '../model/tipos.ts';
import type { ProblemaModelo } from '../topologia/distribucion.ts';
import type { FiltroVista } from '../model/filtroVista.ts';

/** "sin_dato" = falta un dato normativo (o una longitud) para poder verificar. */
export type EstadoCalculo = 'ok' | 'advertencia' | 'error' | 'sin_dato';

export type NivelAviso = 'error' | 'advertencia' | 'sin_dato' | 'info';

export type CodigoAviso =
  | 'datos_invalidos'
  | 'conductores_cargados'
  | 'in_asignada_menor_ib'
  | 'ib_supera_in_maxima'
  | 'sin_seccion_corriente'
  | 'sin_seccion_caida'
  | 'caida_aguas_arriba'
  | 'forzada_no_cumple'
  | 'seccion_calculada'
  | 'existente_no_conforme'
  | 'escalonamiento'
  | 'demanda_incompleta'
  | 'tablero_no_conectado'
  | 'alimentador_inconsistente'
  | 'linea_general_inconsistente'
  | 'cable_salida_menor'
  | 'cable_entrada_menor'
  | 'desequilibrio_excedido'
  | 'bocas_excedidas'
  | 'motor_monofasico_potencia'
  | 'conducto_chico'
  | 'sin_dato';

export interface Aviso {
  nivel: NivelAviso;
  codigo: CodigoAviso;
  mensaje: string;
}

/** Un paso de la traza: qué regla se aplicó, con qué valor y de dónde salió. */
export interface PasoTraza {
  regla: string;
  valor?: number | string;
  unidad?: string;
  fuente: string;
  detalle?: string;
}

export interface ResultadoCircuito {
  circuitoId: Id;
  tableroId: Id;
  /** Existente, nuevo o a retirar (del circuito, no del cálculo). */
  estadoElemento: Estado;
  /** monofásico = fase-neutro; monofásico entre fases = dos fases (como en IT). */
  sistema: 'monofasico' | 'monofasico_entre_fases' | 'trifasico' | null;
  potenciaCalculoW: number | null;
  ib: number | null;
  in: number | null;
  /** "asignada": la del aparato que lo protege; "calculada": la menor normalizada ≥ Ib. */
  inOrigen: 'asignada' | 'calculada' | null;
  /** Iz corregida de la sección final. */
  iz: number | null;
  seccionPorCorriente: number | null;
  /** null también cuando no hay límite de caída aplicable. */
  seccionPorCaida: number | null;
  seccionMinima: number | null;
  seccion: number | null;
  seccionForzada: boolean;
  duTramoPct: number | null;
  /** Longitud usada para la caída (m), con el margen si sale de la planta. */
  longitudM: number | null;
  /** Desde el origen de la instalación (salida del ICP): línea general, alimentadores y el propio tramo. */
  duAcumuladaPct: number | null;
  seccionPE: number | null;
  seccionNeutro: number | null;
  /** Diámetro mínimo del conducto elegido (RBT cap. IV), si el circuito tiene tipo de conducto. */
  conductoMinimo: { mm: number; texto: string } | null;
  diferencial: { requiere: boolean; idnMa: number | null } | null;
  estado: EstadoCalculo;
  avisos: Aviso[];
  traza: PasoTraza[];
}

export interface RepartoFases {
  cargasW: Record<Fase, number>;
  /** (máx − mín) / promedio × 100; null si no hay carga. */
  desbalancePct: number | null;
}

export interface ResultadoBalance {
  actual: RepartoFases;
  /** Sugerencia: el usuario la acepta o la ignora. */
  sugerido: RepartoFases & { asignacion: Record<Id, Fase> };
  /** Desequilibrio admitido (RBT cap. II, Tabla I), o null si falta el dato. */
  admitidoPct: number | null;
  /** De dónde salió el admitido. */
  fuenteAdmitido: string | null;
}

export interface ResultadoTablero {
  tableroId: Id;
  sistema: 'monofasico' | 'monofasico_entre_fases' | 'trifasico' | null;
  /** Σ potencia instalada, incluidos los seccionales que alimenta. */
  potenciaInstaladaW: number;
  /** Σ P × factor de simultaneidad del tablero. */
  demandaW: number;
  /** true si algún circuito no pudo sumarse (datos inválidos o seccional desconectado). */
  demandaIncompleta: boolean;
  /** Caída acumulada en las barras del tablero, desde el origen de la instalación (salida del ICP). */
  duAcumuladaPct: number | null;
  /** Solo en tableros trifásicos. */
  balance: ResultadoBalance | null;
  /** Avisos del tablero (desequilibrio, datos que faltan para verificarlo). */
  avisos: Aviso[];
  estado: EstadoCalculo;
}

export interface ResultadoProyecto {
  filtro: FiltroVista;
  /** Circuito de la línea general (ICP → tablero general) de esta vista, si está. */
  lineaGeneralId: Id | null;
  circuitos: Record<Id, ResultadoCircuito>;
  tableros: Record<Id, ResultadoTablero>;
  problemas: ProblemaModelo[];
}
