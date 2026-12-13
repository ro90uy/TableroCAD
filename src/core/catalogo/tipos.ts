/**
 * Catálogo de componentes (src/data/catalogo). Medidas típicas DIN 43880
 * según docs/04-COMPONENTES.md, editables. No son valores normativos.
 */

export type TipoAparato =
  | 'termica'
  | 'diferencial'
  | 'general'
  /** Protector de tensión (sobre y subtensión permanentes): en serie, corta él. */
  | 'protector_tension'
  /** Protector contra sobretensiones transitorias (DPS): en derivación, de fase y neutro a tierra. */
  | 'protector_transitorias'
  | 'bornera_distribucion'
  | 'bornera_n'
  | 'bornera_pe';

/** Aparatos que cortan: unen el borne de arriba con el de abajo de cada polo (la corriente pasa por ellos). */
export const TIPOS_MANIOBRA: readonly TipoAparato[] = ['termica', 'diferencial', 'general', 'protector_tension'];

/**
 * Aparatos que pueden ser la protección de un circuito o la salida de un
 * alimentador. El protector de tensión corta, pero no protege contra sobrecargas.
 */
export const TIPOS_PROTECCION: readonly TipoAparato[] = ['termica', 'diferencial', 'general'];

/** Borneras (no son aparatos modulares con frente). */
export const esBornera = (tipo: TipoAparato): boolean => tipo === 'bornera_distribucion' || tipo === 'bornera_n' || tipo === 'bornera_pe';

/**
 * Parámetro de un aparato:
 * - `enum`: lista fija del catálogo.
 * - `lista_norma`: la lista sale de protecciones-normalizadas.json; mientras
 *   esté en null, el valor se carga a mano.
 * - `numero` / `texto`: valor libre.
 * `defecto: null` = sin elegir.
 */
export type ParamCatalogo =
  | { tipo: 'enum'; etiqueta: string; unidad?: string; valores: (string | number)[]; defecto: string | number | null }
  | { tipo: 'lista_norma'; etiqueta: string; unidad?: string; lista: 'corrientesNominalesA' | 'curvas' }
  | { tipo: 'numero'; etiqueta: string; unidad?: string; defecto: number | null; minimo?: number }
  | { tipo: 'texto'; etiqueta: string; defecto: string };

/** "L" = fase sin asignar (aparatos); L1, L2, L3 = fase asignada (borneras de distribución). */
export type Polo = 'L' | 'L1' | 'L2' | 'L3' | 'N' | 'PE';

export interface Borne {
  /** Aparatos: "1", "2"… (impares arriba). Borneras: "1E", "1S1"… o "T1"… */
  id: string;
  polo: Polo;
  /** Por dónde entra el cable: desde arriba o desde abajo. */
  lado: 'superior' | 'inferior';
  /** [x desde el borde izquierdo, y desde la base, z desde el riel] en mm. */
  posMm: [number, number, number];
  seccionMaxMm2: number;
}

export interface DimAparato {
  ancho: number;
  alto: number;
  /** Profundidad hasta el frente que asoma por la tapa. */
  prof: number;
  /** Alto del frente que asoma por la tapa. */
  altoFrente: number;
  /** Profundidad hasta los hombros, donde están los bornes. */
  profHombro: number;
}

export interface ItemAparato {
  id: string;
  tipo: TipoAparato;
  nombre: string;
  /** Nombre corto para la lista del catálogo ("1P", "2P", ...). */
  variante: string;
  modulos: number;
  polos: Polo[];
  dimMm: DimAparato;
  params: Record<string, ParamCatalogo>;
  bornes: Borne[];
  /** Pares [borne superior, borne inferior] que el aparato une por polo (aparatos de maniobra). */
  pasos: [string, string][];
  /** Grupos de bornes unidos internamente (borneras). */
  puentes: string[][];
  aceptaPeine: boolean;
  /** true si puede ir contra el fondo del gabinete, fuera del riel (borneras). */
  montajeFondo: boolean;
  colorPalanca: string;
  /** Color del plástico si no es el blanco de siempre. */
  colorCuerpo?: string;
}

export interface ItemPeine {
  id: string;
  nombre: string;
  variante: string;
  /** Secuencia de polos que se repite módulo a módulo. */
  polos: Polo[];
  diente: 'pin' | 'horquilla';
}

export interface ItemGabinete {
  id: string;
  nombre: string;
  pasoModuloMm: number;
  alturaFilaMm: number;
  margenLateralMm: number;
  margenVerticalMm: number;
  profundidadMm: { embutir: number; exterior: number };
  riel: { altoMm: number; profMm: number };
  /** Distancia del fondo del gabinete a la base del riel. */
  separacionRielFondoMm: number;
}

export interface ColorPaleta {
  nombre: string;
  hex: string;
  /** Franja, por ejemplo en el verde-amarillo. */
  secundario?: string;
}

export interface Catalogo {
  aparatos: ReadonlyMap<string, ItemAparato>;
  gabinetes: ReadonlyMap<string, ItemGabinete>;
  peines: ReadonlyMap<string, ItemPeine>;
  paleta: { colores: ReadonlyMap<string, ColorPaleta>; sinDato: string };
  /** Color del collar por sección, por esquema ("DIN46228"). null = sin definir. */
  punteras: ReadonlyMap<string, ReadonlyMap<number, string | null>>;
  seccionesCableMm2: readonly number[];
}
