/**
 * Tipos del proyecto (.tablero), versión de esquema 10.
 *
 * Basado en el borrador de docs/02-ARQUITECTURA.md. Cualquier cambio de forma
 * lleva una migración en src/core/io/migraciones.ts.
 */

export type Id = string;
/** Fases R, S y T (en la interfaz se muestran así). */
export type Fase = 'L1' | 'L2' | 'L3';
/** PEN: neutro y protección combinados (TN-C y la parte TN-C de un TN-C-S). */
export type Funcion = Fase | 'N' | 'PE' | 'PEN';

/**
 * Esquema de conexión a tierra del suministro. En IT no hay neutro
 * distribuido: el monofásico va entre dos fases.
 */
export type EsquemaTierra = 'TT' | 'IT' | 'TN-S' | 'TN-C' | 'TN-C-S';

/** Ver docs/01-ESPECIFICACION.md, sección 0. */
export type Estado = 'existente' | 'nuevo' | 'retirar';

export type TipoProyecto = 'obra_nueva' | 'reforma';
/**
 * Destino de la instalación. Decide reglas que el RBT fija solo para algunos
 * destinos: el diferencial de 30 mA en instalaciones domiciliarias (cap. VIII
 * num. 5 a) y el PE de las instalaciones chicas (cap. XXIII num. 4).
 */
export type Destino = 'vivienda' | 'comercio' | 'industria' | 'otro';
export type Aislacion = 'PVC' | 'XLPE';
export type TipoTablero = 'general' | 'seccional';

export interface MetaProyecto {
  nombre: string;
  cliente?: string;
  direccion?: string;
  autor?: string;
  /** Fecha de creación, ISO 8601 (AAAA-MM-DD). */
  fecha: string;
  tipoProyecto: TipoProyecto;
  /** null = todavía no se eligió. */
  destino: Destino | null;
}

export interface Suministro {
  tipo: 'monofasico' | 'trifasico';
  /** null = todavía no se eligió. */
  esquemaTierra: EsquemaTierra | null;
  /** V. */
  tensionFN: number;
  /** V. */
  tensionFF: number;
  frecuencia: 50;
  potenciaContratadaKW?: number;
  /**
   * In del ICP (interruptor de control de potencia de UTE), que protege la
   * línea general hasta el tablero general. null = no cargada.
   */
  inIcpA: number | null;
  /**
   * Fases de la red de UTE que toma un suministro monofásico: una (fase-neutro)
   * o dos (IT, entre fases). La fase lleva el color de la fase que se toma
   * (Norma de Enlace 7.4.2 h). En trifásico no se usa.
   */
  fasesMonofasico: Fase[];
}

export interface ConfigProyecto {
  /** Adicional por subidas y bajadas, en %. */
  margenLongitudPct: number;
  desperdicioCablePct: number;
  esquemaColoresPunteras: 'DIN46228' | 'FR';
}

export interface Proyecto {
  /** Versión del esquema .tablero. */
  version: number;
  meta: MetaProyecto;
  suministro: Suministro;
  /** 1 general + 0..n seccionales. */
  tableros: Tablero[];
  circuitos: Circuito[];
  /** Ductos (caños) con los circuitos que pasan por cada uno. */
  ductos: Ducto[];
  planta: Planta;
  config: ConfigProyecto;
}

/** Por dónde entra un ducto al gabinete del tablero. */
export type EntradaDucto = 'superior' | 'inferior' | 'izquierda' | 'derecha';

/**
 * Punta de un ducto: el ICP (el medidor de UTE, donde arranca la línea
 * general), un tablero (y por dónde entra al gabinete) o la instalación (hacia
 * las bocas de los circuitos).
 */
export type ExtremoDucto = { tipo: 'icp' } | { tipo: 'tablero'; tableroId: Id; entrada: EntradaDucto | null } | { tipo: 'instalacion' };

/**
 * Ducto (caño) por el que pasan uno o más circuitos. Con su tipo y su diámetro
 * se verifica la ocupación (RBT cap. IV) y sale el agrupamiento de los
 * circuitos que lleva. El que lleva la línea general va del ICP al tablero
 * general; el que lleva un alimentador, del tablero de origen al seccional.
 */
export interface Ducto {
  id: Id;
  /** "D1", "D2"… o lo que se escriba. */
  nombre: string;
  estado: Estado;
  desde: ExtremoDucto;
  hasta: ExtremoDucto;
  /** Tabla del cap. IV que le corresponde; null = sin elegir (no se verifica la ocupación). */
  tipo: TipoConducto | null;
  /** Diámetro nominal en mm (los metálicos, con la equivalencia del RBT: 3/4" = 20 mm). */
  diametroMm: number | null;
  /** Largo en m, para la lista de materiales; null = sin cargar. */
  largoM: number | null;
  /** Circuitos que pasan por el ducto. */
  circuitoIds: Id[];
}

export interface Tablero {
  id: Id;
  /** "TG", "TS1 Cocina", etc. */
  nombre: string;
  tipo: TipoTablero;
  estado: Estado;
  /** Lo carga el usuario; por defecto 1. */
  factorSimultaneidad: number;
  /** Solo en los seccionales. */
  alimentacion?: {
    desdeTableroId: Id;
    /** Salida (térmica o interruptor) en el tablero de origen. */
    dispositivoId: Id;
    /** Circuito de tipo 'alimentador'. */
    circuitoId: Id;
  };
  /**
   * Orden de los circuitos elegido a mano: ids de circuitos de este tablero.
   * Si no está, se numeran en el orden del unifilar (según dónde está su
   * protección en el riel). Los que no figuran van al final, en ese orden.
   */
  ordenManual?: Id[];
  gabinete: {
    catalogoId?: string;
    filas: number;
    modulosPorFila: number;
    montaje: 'embutir' | 'exterior';
    /** null mientras no se eligió un gabinete del catálogo ni se cargaron las medidas a mano. */
    dimMm: { ancho: number; alto: number; prof: number } | null;
  };
  rieles: { id: Id; fila: number; modulos: number }[];
  dispositivos: Dispositivo[];
  /** Peines de distribución sobre los bornes de los aparatos. */
  peines: Peine[];
  conductores: Conductor[];
}

/**
 * Bornera montada contra el fondo del gabinete, fuera del riel. Posición de
 * la esquina inferior izquierda de lo que ocupa, en mm desde la esquina
 * inferior izquierda del gabinete. Vertical: girada 90° (el largo va hacia arriba).
 */
export interface MontajeFondo {
  xMm: number;
  yMm: number;
  vertical: boolean;
}

export interface Dispositivo {
  id: Id;
  /** Referencia a src/data/catalogo. */
  catalogoId: string;
  /** null si va contra el fondo del gabinete (solo borneras); entonces lleva `fondo`. */
  rielId: Id | null;
  /** Índice del primer módulo que ocupa en el riel (0 si va en el fondo). */
  modulo: number;
  fondo?: MontajeFondo;
  etiqueta?: string;
  estado: Estado;
  /** In, curva, IΔn, etc. Se valida contra el esquema del catálogo. */
  params: Record<string, unknown>;
}

/**
 * Peine de distribución: une los bornes de un lado (normalmente el superior)
 * de los aparatos de los módulos que cubre. El polo de cada módulo rota según
 * los polos del peine (1P: todos iguales; 3P: L1, L2, L3, L1...).
 */
export interface Peine {
  id: Id;
  catalogoId: string;
  rielId: Id;
  /** Primer módulo que cubre. */
  modulo: number;
  largoModulos: number;
  lado: 'superior' | 'inferior';
  /** Sección equivalente del peine en mm², o null si no se cargó. */
  seccionEquivalenteMm2: number | null;
  estado: Estado;
}

export type ExtremoConductor =
  | { tipo: 'borne'; elementoId: Id; borneId: string }
  | { tipo: 'salida'; circuitoId: Id }
  /**
   * Entrada del tablero: lo que llega de afuera (la línea general desde el
   * ICP en el general, o el alimentador en un seccional). Cada tablero se
   * cablea por separado; la unión entre tableros es el alimentador.
   */
  | { tipo: 'entrada' };

export type TipoTerminal = 'puntera' | 'ojal' | 'horquilla' | 'pin' | 'ninguno';

export interface Conductor {
  id: Id;
  desde: ExtremoConductor;
  hasta: ExtremoConductor;
  funcion: Funcion;
  estado: Estado;
  seccionMm2: number;
  /**
   * Clave de la paleta de colores (src/data/catalogo/colores.json). null =
   * automático: sale de la función y de colores-conductores.json.
   */
  color: string | null;
  terminalDesde: TipoTerminal;
  terminalHasta: TipoTerminal;
  puntosControlMm?: [number, number, number][];
}

export type TipoCircuito =
  | 'iluminacion'
  | 'tomacorrientes'
  | 'uso_especifico'
  | 'motor'
  | 'alimentador'
  | 'otro'
  /**
   * Línea general: del ICP al tablero general. Es parte de la instalación
   * interior y la caída de tensión se cuenta desde su origen (RBT Anexo II
   * num. 8; Norma de Enlace 3.1). Hay una sola, en el tablero general.
   */
  | 'linea_general';

/** Tipo de receptor (RBT cap. XXIV 8.4 a). */
export type TipoReceptor = 'resistivo' | 'inductivo' | 'capacitivo';

/** Tipo de conducto de las Tablas I a V del RBT, cap. IV (cuántos conductores entran según el diámetro). */
export type TipoConducto = 'aislante_liviano' | 'aislante_mediano' | 'aislante_pesado' | 'metalico_liviano' | 'metalico_pesado';

/**
 * Conducto del circuito para la planilla (RBT cap. XXIV 8.4 a): material y
 * emplazamiento. El tipo y el diámetro están en los ductos por donde pasa el
 * circuito (Proyecto.ductos). Texto vacío = sin cargar.
 */
export interface Conducto {
  material: string;
  emplazamiento: string;
}

export interface Circuito {
  id: Id;
  nombre: string;
  estado: Estado;
  /** Tablero donde nace el circuito. */
  tableroId: Id;
  tipo: TipoCircuito;
  /** Solo si tipo === 'alimentador'. */
  alimentaTableroId?: Id;
  /**
   * 1 fase: monofásico fase-neutro. 2 fases: monofásico entre fases (como en
   * IT). 3 fases: trifásico.
   */
  fases: Fase[];
  /*
   * Datos eléctricos: null = todavía no cargado (por ejemplo, un circuito
   * creado desde una salida en el 3D). El cálculo lo informa como faltante.
   */
  potenciaW: number | null;
  cosPhi: number | null;
  factorDemanda: number | null;
  /** Clave de corrientes-admisibles.json. */
  metodoInstalacion: string | null;
  aislacion: Aislacion | null;
  conductoresCargados: 2 | 3 | null;
  /**
   * Cantidad de conductores cargados agrupados en el mismo conducto o bandeja,
   * contando los de este circuito y sin el neutro de un trifásico ni el PE
   * (RBT, Anexo II num. 5.1).
   */
  agrupamiento: number | null;
  tempAmbienteC: number | null;
  longitud: { modo: 'manual'; m: number | null } | { modo: 'planta' };
  seccionForzadaMm2?: number;
  /*
   * Datos de la planilla del tablero (RBT cap. XXIV 8.4 a). No entran en el
   * cálculo: van en la tabla de circuitos, el unifilar y la memoria.
   */
  /** Qué alimenta: "8 puntos de luz", "horno", etc. */
  receptores: string;
  tipoReceptor: TipoReceptor | null;
  comando: 'manual' | 'automatico' | null;
  /** Elemento de arranque (motores), si corresponde. */
  elementoArranque: string;
  conducto: Conducto;
}

/** Punto de la planta: [x, y] en metros. */
export type Punto2 = [number, number];

interface BaseEntidad {
  id: Id;
  capaId: Id;
}

/**
 * Entidad de dibujo de la planta (importada de un DXF o dibujada en la app),
 * en metros. No lleva estado: la planta base de arquitectura no es eléctrica
 * (docs/01 §0). Los ángulos van en radianes, en sentido antihorario.
 */
export type EntidadPlanta =
  | (BaseEntidad & { tipo: 'linea'; a: Punto2; b: Punto2 })
  /** Los arcos de las polilíneas del DXF (bulge) llegan ya convertidos en tramos. */
  | (BaseEntidad & { tipo: 'polilinea'; puntos: Punto2[]; cerrada: boolean })
  | (BaseEntidad & { tipo: 'arco'; centro: Punto2; radio: number; inicio: number; fin: number })
  | (BaseEntidad & { tipo: 'circulo'; centro: Punto2; radio: number })
  /** `pos`: inicio de la línea de base. */
  | (BaseEntidad & { tipo: 'texto'; pos: Punto2; texto: string; altura: number; rotacion: number })
  /** Muro: línea de eje con espesor. */
  | (BaseEntidad & { tipo: 'muro'; a: Punto2; b: Punto2; espesor: number })
  /** Cota alineada entre a y b, corrida `desplazamiento` m hacia la izquierda de a→b. */
  | (BaseEntidad & { tipo: 'cota'; a: Punto2; b: Punto2; desplazamiento: number; altura: number })
  /**
   * Sombreado (HATCH del DXF): contornos cerrados que se rellenan con la regla
   * par-impar (un contorno dentro de otro es un hueco). `solido`: relleno
   * pleno; si no, era una trama (rayado), que se muestra como un relleno más suave.
   */
  | (BaseEntidad & { tipo: 'sombreado'; contornos: Punto2[][]; solido: boolean });

export type TipoEntidadPlanta = EntidadPlanta['tipo'];

/** Omit que se reparte en cada tipo de una unión. */
export type OmitirEn<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Entidad que todavía no tiene id (la que se agrega al dibujar o importar). */
export type EntidadPlantaNueva = OmitirEn<EntidadPlanta, 'id'>;

export interface CapaPlanta {
  id: Id;
  nombre: string;
  visible: boolean;
  bloqueada: boolean;
  color: string;
}

/** Símbolos eléctricos de la planta (docs/01 §4), dibujados según IEC 60617. */
export type TipoSimboloPlanta = 'tablero' | 'toma' | 'luz' | 'llave_1' | 'llave_2' | 'llave_combinada' | 'caja_paso';

export interface SimboloPlanta {
  id: Id;
  tipo: TipoSimboloPlanta;
  /** m */
  pos: Punto2;
  /** Radianes, antihorario. */
  rot: number;
  /** Circuito del símbolo (no en el de tablero). */
  circuitoId?: Id;
  /** Solo en el símbolo de tablero: el tablero del proyecto que representa. */
  tableroId?: Id;
  estado: Estado;
}

/** Recorrido de la canalización de un circuito: una polilínea abierta, en m. */
export interface TrazadoPlanta {
  id: Id;
  circuitoId: Id;
  puntos: Punto2[];
  estado: Estado;
}

export type UnidadDxf = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export interface Planta {
  /** Unidades del último DXF importado (informativo: las entidades ya están en metros). */
  unidadesDxf: UnidadDxf;
  /** Factor que se aplicó al último DXF importado para pasarlo a metros. */
  escalaAMetros: number;
  capas: CapaPlanta[];
  /** Importadas o dibujadas. */
  entidades: EntidadPlanta[];
  simbolos: SimboloPlanta[];
  trazados: TrazadoPlanta[];
  /** Tamaño de los símbolos eléctricos en la planta, en m (convención de dibujo, no normativa). */
  tamanoSimbolosM: number;
}
