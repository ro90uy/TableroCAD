/** Textos de la interfaz para valores del modelo. */
import type { Destino, EsquemaTierra, Estado, Fase, Funcion, Proyecto, Tablero, TipoCircuito, TipoConducto, TipoReceptor, TipoTerminal } from '../core/model/tipos.ts';

export const ETIQUETA_FUNCION: Record<Funcion, string> = {
  L1: 'R (L1)',
  L2: 'S (L2)',
  L3: 'T (L3)',
  N: 'Neutro',
  PE: 'PE (tierra)',
  PEN: 'PEN',
};

export const OPCIONES_FUNCION = (Object.keys(ETIQUETA_FUNCION) as Funcion[]).map((f) => ({ valor: f, texto: ETIQUETA_FUNCION[f] }));

export const ETIQUETA_TIPO_CIRCUITO: Record<TipoCircuito, string> = {
  iluminacion: 'Iluminación',
  tomacorrientes: 'Tomacorrientes',
  uso_especifico: 'Uso específico',
  motor: 'Motor',
  alimentador: 'Alimentador de seccional',
  otro: 'Otro',
  linea_general: 'Línea general (ICP → TG)',
};

/** Tipos que se eligen a mano: el alimentador sale del vínculo con un seccional y la línea general es única. */
export const OPCIONES_TIPO_CIRCUITO = (Object.keys(ETIQUETA_TIPO_CIRCUITO) as TipoCircuito[])
  .filter((t) => t !== 'alimentador' && t !== 'linea_general')
  .map((t) => ({ valor: t, texto: ETIQUETA_TIPO_CIRCUITO[t] }));

export const OPCIONES_TERMINAL: { valor: TipoTerminal; texto: string }[] = [
  { valor: 'puntera', texto: 'Puntera preaislada' },
  { valor: 'ojal', texto: 'Ojal' },
  { valor: 'horquilla', texto: 'Horquilla' },
  { valor: 'pin', texto: 'Pin' },
  { valor: 'ninguno', texto: 'Sin terminal' },
];

/** RBT cap. XXVI: UTE adopta TT; IT es la red trifásica de 230 V sin neutro; TN solo con transformador propio. */
export const OPCIONES_ESQUEMA: { valor: EsquemaTierra; texto: string }[] = [
  { valor: 'TT', texto: 'TT (red de UTE con neutro, 230/400 V)' },
  { valor: 'IT', texto: 'IT (red de UTE de 230 V, sin neutro)' },
  { valor: 'TN-S', texto: 'TN-S (solo con transformador propio)' },
  { valor: 'TN-C', texto: 'TN-C (solo con transformador propio)' },
  { valor: 'TN-C-S', texto: 'TN-C-S (solo con transformador propio)' },
];

/** Fases de la red que toma un suministro monofásico, con el color que llevan (RBT cap. II 3.2 i). */
export const OPCIONES_FASE_MONOFASICO: { valor: string; texto: string; fases: Fase[] }[] = [
  { valor: 'L1', texto: 'R (rojo)', fases: ['L1'] },
  { valor: 'L2', texto: 'S (blanco)', fases: ['L2'] },
  { valor: 'L3', texto: 'T (marrón)', fases: ['L3'] },
];
export const OPCIONES_FASES_IT: { valor: string; texto: string; fases: Fase[] }[] = [
  { valor: 'L1-L2', texto: 'R y S (rojo y blanco)', fases: ['L1', 'L2'] },
  { valor: 'L2-L3', texto: 'S y T (blanco y marrón)', fases: ['L2', 'L3'] },
  { valor: 'L1-L3', texto: 'R y T (rojo y marrón)', fases: ['L1', 'L3'] },
];

export const ETIQUETA_DESTINO: Record<Destino, string> = {
  vivienda: 'Vivienda',
  comercio: 'Comercio u oficina',
  industria: 'Industria',
  otro: 'Otro',
};
export const OPCIONES_DESTINO = (Object.keys(ETIQUETA_DESTINO) as Destino[]).map((d) => ({ valor: d, texto: ETIQUETA_DESTINO[d] }));

export const OPCIONES_RECEPTOR: { valor: TipoReceptor; texto: string }[] = [
  { valor: 'resistivo', texto: 'Resistivo' },
  { valor: 'inductivo', texto: 'Inductivo' },
  { valor: 'capacitivo', texto: 'Capacitivo' },
];

export const OPCIONES_COMANDO: { valor: 'manual' | 'automatico'; texto: string }[] = [
  { valor: 'manual', texto: 'Manual' },
  { valor: 'automatico', texto: 'Automático' },
];

/** Tipos de conducto de las Tablas I a V del RBT, cap. IV. */
export const OPCIONES_TIPO_CONDUCTO: { valor: TipoConducto; texto: string }[] = [
  { valor: 'aislante_liviano', texto: 'Aislante liviano (PVC, Tabla I)' },
  { valor: 'aislante_mediano', texto: 'Aislante mediano (PVC, Tabla II)' },
  { valor: 'aislante_pesado', texto: 'Aislante pesado (PVC, Tabla III)' },
  { valor: 'metalico_liviano', texto: 'Metálico liviano (Tabla IV)' },
  { valor: 'metalico_pesado', texto: 'Metálico pesado (Tabla V)' },
];

/** Texto corto del estado, para columnas angostas. */
export const ESTADO_CORTO: Record<Estado, string> = { existente: 'Existente', nuevo: 'Nuevo', retirar: 'A retirar' };

export const NOMBRE_FASE: Record<Fase, string> = { L1: 'R', L2: 'S', L3: 'T' };

/** "R", "R-S", "RST". */
/** Qué llega a la entrada de un tablero: la línea general en el general, el alimentador en un seccional. */
export function textoEntrada(p: Proyecto, t: Tablero): string {
  if (t.tipo === 'general') return 'la línea general, desde el ICP';
  const a = t.alimentacion;
  const origen = a ? p.tableros.find((x) => x.id === a.desdeTableroId) : undefined;
  if (!a || !origen) return 'el alimentador (todavía sin vincular: elegí "Se alimenta desde")';
  const d = origen.dispositivos.find((x) => x.id === a.dispositivoId);
  return `el alimentador desde "${origen.nombre}"${d?.etiqueta?.trim() ? `, salida "${d.etiqueta.trim()}"` : ''}`;
}

export function textoFases(f: readonly Fase[]): string {
  if (f.length === 3) return 'RST';
  return f.length === 0 ? '—' : f.map((x) => NOMBRE_FASE[x]).join('-');
}

/**
 * Fases que puede tomar un circuito de un tablero que tiene `disponibles`: en
 * uno trifásico, una fase (no en IT), dos o las tres; en uno monofásico, las suyas.
 */
export function opcionesFases(disponibles: readonly Fase[], it: boolean): { valor: string; texto: string; fases: Fase[] }[] {
  const op = (f: Fase[]) => ({ valor: f.join('-'), texto: textoFases(f), fases: f });
  if (disponibles.length < 3) return [op([...disponibles])];
  const pares: Fase[][] = [['L1', 'L2'], ['L2', 'L3'], ['L1', 'L3']];
  return [...(it ? [] : (['L1', 'L2', 'L3'] as Fase[]).map((f) => [f])), ...pares, ['L1', 'L2', 'L3'] as Fase[]].map(op);
}
