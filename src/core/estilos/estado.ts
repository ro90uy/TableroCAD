/**
 * Único lugar donde se resuelve cómo se ve cada estado (existente / nuevo /
 * a retirar) en el 3D, los planos (unifilar y planta), el DXF y el PDF.
 * Nadie más usa colores sueltos para el estado: todos consultan acá.
 */
import datosEstilos from '../../data/estilos-estado.json';
import type { Estado } from '../model/tipos.ts';

export interface EstiloPlano {
  /** null = color normal del elemento. */
  color: string | null;
  grosorMm: number;
  linea: 'continua' | 'discontinua';
  /** Trazo y hueco en mm; vacío si la línea es continua. */
  patronMm: number[];
  tachado: 'ninguno' | 'cruces';
}

export interface Estilo3D {
  modo: 'normal' | 'desaturado' | 'tinte';
  /** 0 = gris, 1 = color original. */
  saturacion: number;
  colorTinte: string | null;
  /** 0 a 1. */
  intensidadTinte: number;
  /** Opacidad cuando el usuario activa "existente semitransparente". */
  opacidadSemitransparente: number;
}

export interface EstiloEstado {
  etiqueta: string;
  /** Rótulo para impresiones en blanco y negro (E, N o R). */
  letra: string;
  plano: EstiloPlano;
  tresD: Estilo3D;
  dxf: { sufijoCapa: string };
}

export type EstilosEstado = Record<Estado, EstiloEstado>;

export const ESTADOS: readonly Estado[] = ['existente', 'nuevo', 'retirar'];

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);
const esColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const esFraccion = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

/** Valida el JSON de estilos. Lanza un Error con todos los problemas juntos. */
export function validarEstilosEstado(datos: unknown): EstilosEstado {
  const errores: string[] = [];
  const raiz = esObjeto(datos) && esObjeto(datos['estados']) ? datos['estados'] : null;
  if (!raiz) throw new Error('estilos-estado.json: falta "estados".');

  for (const estado of ESTADOS) {
    const e = raiz[estado];
    const r = `estados.${estado}`;
    if (!esObjeto(e)) {
      errores.push(`falta "${r}"`);
      continue;
    }
    if (typeof e['etiqueta'] !== 'string') errores.push(`"${r}.etiqueta" tiene que ser texto`);
    if (typeof e['letra'] !== 'string' || e['letra'].length !== 1) errores.push(`"${r}.letra" tiene que ser una letra`);

    const p = e['plano'];
    if (!esObjeto(p)) errores.push(`falta "${r}.plano"`);
    else {
      if (p['color'] !== null && !esColor(p['color'])) errores.push(`"${r}.plano.color" tiene que ser #rrggbb o null`);
      if (typeof p['grosorMm'] !== 'number' || p['grosorMm'] <= 0) errores.push(`"${r}.plano.grosorMm" tiene que ser > 0`);
      if (p['linea'] !== 'continua' && p['linea'] !== 'discontinua') errores.push(`"${r}.plano.linea" inválida`);
      if (!Array.isArray(p['patronMm']) || !p['patronMm'].every((n) => typeof n === 'number' && n > 0)) {
        errores.push(`"${r}.plano.patronMm" tiene que ser una lista de números > 0`);
      }
      if (p['tachado'] !== 'ninguno' && p['tachado'] !== 'cruces') errores.push(`"${r}.plano.tachado" inválido`);
    }

    const t = e['tresD'];
    if (!esObjeto(t)) errores.push(`falta "${r}.tresD"`);
    else {
      if (!['normal', 'desaturado', 'tinte'].includes(t['modo'] as string)) errores.push(`"${r}.tresD.modo" inválido`);
      if (!esFraccion(t['saturacion'])) errores.push(`"${r}.tresD.saturacion" tiene que estar entre 0 y 1`);
      if (t['colorTinte'] !== null && !esColor(t['colorTinte'])) errores.push(`"${r}.tresD.colorTinte" tiene que ser #rrggbb o null`);
      if (!esFraccion(t['intensidadTinte'])) errores.push(`"${r}.tresD.intensidadTinte" tiene que estar entre 0 y 1`);
      if (!esFraccion(t['opacidadSemitransparente'])) {
        errores.push(`"${r}.tresD.opacidadSemitransparente" tiene que estar entre 0 y 1`);
      }
    }

    const d = e['dxf'];
    if (!esObjeto(d) || typeof d['sufijoCapa'] !== 'string') errores.push(`falta "${r}.dxf.sufijoCapa"`);
  }

  if (errores.length > 0) throw new Error(`estilos-estado.json no es válido:\n- ${errores.join('\n- ')}`);
  return raiz as unknown as EstilosEstado;
}

/** Estilos que usa la app, leídos de src/data/estilos-estado.json. */
export const ESTILOS_ESTADO: EstilosEstado = validarEstilosEstado(datosEstilos);

export function estiloEstado(estado: Estado, estilos: EstilosEstado = ESTILOS_ESTADO): EstiloEstado {
  return estilos[estado];
}

export function estiloPlano(estado: Estado, estilos: EstilosEstado = ESTILOS_ESTADO): EstiloPlano {
  return estilos[estado].plano;
}

export function estilo3D(estado: Estado, estilos: EstilosEstado = ESTILOS_ESTADO): Estilo3D {
  return estilos[estado].tresD;
}

function hexARgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function rgbAHex(rgb: readonly number[]): string {
  return `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Color y opacidad finales de un material 3D según el estado: desatura
 * (existente) o tiñe (a retirar) el color base del elemento.
 * @param semitransparente Opción de la vista "existente semitransparente".
 */
export function aplicarEstilo3D(
  colorBase: string,
  estado: Estado,
  semitransparente = false,
  estilos: EstilosEstado = ESTILOS_ESTADO,
): { color: string; opacidad: number } {
  const e = estilos[estado].tresD;
  let rgb = hexARgb(colorBase);
  if (e.saturacion < 1) {
    const gris = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    rgb = rgb.map((c) => gris + (c - gris) * e.saturacion) as [number, number, number];
  }
  if (e.modo === 'tinte' && e.colorTinte !== null && e.intensidadTinte > 0) {
    const tinte = hexARgb(e.colorTinte);
    rgb = rgb.map((c, i) => c + ((tinte[i] ?? c) - c) * e.intensidadTinte) as [number, number, number];
  }
  return { color: rgbAHex(rgb), opacidad: semitransparente ? e.opacidadSemitransparente : 1 };
}

/** Nombre de capa DXF con el sufijo del estado: "C1-ILUM" → "C1-ILUM-NUEVO". */
export function capaDxf(base: string, estado: Estado, estilos: EstilosEstado = ESTILOS_ESTADO): string {
  return `${base}${estilos[estado].dxf.sufijoCapa}`;
}

export function letraEstado(estado: Estado, estilos: EstilosEstado = ESTILOS_ESTADO): string {
  return estilos[estado].letra;
}

export function etiquetaEstado(estado: Estado, estilos: EstilosEstado = ESTILOS_ESTADO): string {
  return estilos[estado].etiqueta;
}

/** Filas de la leyenda automática de los planos, en orden fijo. */
export function leyendaEstados(
  estilos: EstilosEstado = ESTILOS_ESTADO,
): { estado: Estado; etiqueta: string; letra: string; plano: EstiloPlano }[] {
  return ESTADOS.map((estado) => ({
    estado,
    etiqueta: estilos[estado].etiqueta,
    letra: estilos[estado].letra,
    plano: estilos[estado].plano,
  }));
}
