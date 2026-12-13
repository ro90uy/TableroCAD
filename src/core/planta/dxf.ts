/**
 * Importación de DXF (docs/01 §4): LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE,
 * TEXT, MTEXT e INSERT (bloques, también anidados), más ELLIPSE y SPLINE
 * aproximadas con tramos, las cotas del DXF (que son bloques) y los
 * sombreados (HATCH: dxf-parser no los lee, así que se leen del texto). Respeta
 * las capas y sus colores. Lo demás (sólidos, 3D) se cuenta como omitido.
 *
 * Primero se convierte todo en las unidades del archivo; después la interfaz
 * elige la escala a metros (detectada de $INSUNITS o estimada por el tamaño)
 * y, si la planta está muy lejos del origen, la acerca.
 */
import DxfParser from 'dxf-parser';
import type { EntidadPlanta, OmitirEn, Punto2, UnidadDxf } from '../model/tipos.ts';
import { barrido, cajaDeTodas, escalarEntidad, puntosArco, trasladarEntidad, type Caja } from './geometria.ts';

export class ErrorDxf extends Error {}

/** Metros por unidad del DXF. */
export const FACTOR_UNIDAD: Record<UnidadDxf, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };

/** Códigos de $INSUNITS que la app reconoce. */
const INSUNITS: Partial<Record<number, UnidadDxf>> = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };

/**
 * Texto de un archivo DXF. Hasta AutoCAD 2004 ($ACADVER < AC1021) los DXF van
 * en la página de códigos de Windows (1252 en español); desde 2007, en UTF-8.
 */
export function decodificarDxf(bytes: Uint8Array): string {
  const inicio = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
  const m = /\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*AC(\d{4})/.exec(inicio);
  const version = m ? Number(m[1]) : 0;
  const utf8 = version >= 1021 || (version === 0 && !hayBytesInvalidosUtf8(bytes));
  return new TextDecoder(utf8 ? 'utf-8' : 'windows-1252').decode(bytes);
}

function hayBytesInvalidosUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return false;
  } catch {
    return true;
  }
}

// ---- Tipos mínimos del resultado de dxf-parser que usa la importación ----

interface P3 {
  x: number;
  y: number;
}
type EntidadDxf = Record<string, unknown> & { type: string; layer?: string; inPaperSpace?: boolean };
interface Dxf {
  header: Record<string, unknown>;
  entities: EntidadDxf[];
  blocks: Record<string, { entities?: EntidadDxf[]; position?: P3 }>;
  tables?: { layer?: { layers?: Record<string, { name: string; visible?: boolean; frozen?: boolean; color?: number; colorIndex?: number }> } };
  /** Entidades que dxf-parser saltea sin avisar (sombreados, directrices…), contadas en el texto. */
  noLeidas?: Record<string, number>;
}

/** Tipos que dxf-parser no lee: se cuentan en el texto para avisar que no se importan (los HATCH se leen aparte). */
const NO_LEIDAS = ['LEADER', 'MLEADER', 'MULTILEADER', 'IMAGE', 'WIPEOUT', 'REGION', '3DSOLID', 'ACAD_TABLE', 'OLE2FRAME', 'MLINE', 'TRACE', 'RAY', 'XLINE'];

function contarNoLeidas(texto: string): Record<string, number> {
  const out: Record<string, number> = {};
  const re = new RegExp(`^[ \\t]*0[ \\t]*\\r?\\n[ \\t]*(${NO_LEIDAS.join('|')})[ \\t]*\\r?$`, 'gm');
  for (const m of texto.matchAll(re)) {
    const t = m[1] as string;
    out[t] = (out[t] ?? 0) + 1;
  }
  return out;
}

/** Lee el texto de un DXF. Lanza ErrorDxf si no se puede leer. */
export function leerDxf(texto: string): Dxf {
  let dxf: unknown;
  try {
    dxf = new DxfParser().parseSync(texto);
  } catch (e) {
    throw new ErrorDxf(`El archivo no es un DXF válido (${e instanceof Error ? e.message : String(e)}).`);
  }
  if (!dxf || typeof dxf !== 'object') throw new ErrorDxf('El archivo no es un DXF válido.');
  const d = dxf as Partial<Dxf>;
  // Los sombreados, leídos del texto, se suman a las entidades y a los bloques.
  const sombreados = leerSombreados(texto);
  const blocks = { ...(d.blocks ?? {}) };
  for (const [nombre, lista] of sombreados.porBloque) {
    const b = blocks[nombre];
    if (b) blocks[nombre] = { ...b, entities: [...(b.entities ?? []), ...lista] };
  }
  return {
    header: d.header ?? {},
    entities: [...(d.entities ?? []), ...sombreados.sueltos],
    blocks,
    ...(d.tables ? { tables: d.tables } : {}),
    noLeidas: contarNoLeidas(texto),
  };
}

// ---- Sombreados (HATCH) ----

type Par = [number, string];

/**
 * Contornos de un HATCH, en sus coordenadas. Cada camino del borde es una
 * polilínea (con bulge) o una lista de aristas: líneas, arcos, arcos de
 * elipse y splines (aproximadas por sus puntos de control). Se busca cada
 * código esperado hacia adelante, así un dato inesperado no desordena el resto.
 */
function parsearHatch(ps: readonly Par[]): EntidadDxf {
  let i = 0;
  let capa = '0';
  let papel = false;
  let solido = false;
  let espejo = false;
  let caminos = 0;
  for (; i < ps.length; i++) {
    const [c, v] = ps[i] as Par;
    if (c === 8) capa = v.trim();
    else if (c === 67) papel = v.trim() === '1';
    else if (c === 70) solido = v.trim() === '1';
    else if (c === 230) espejo = Number(v) < 0;
    else if (c === 91) {
      caminos = Number(v);
      i++;
      break;
    }
  }
  /** Avanza hasta el código pedido y devuelve su valor (NaN si no está). */
  const sig = (codigo: number): number => {
    for (; i < ps.length; i++) {
      const [c, v] = ps[i] as Par;
      if (c === codigo) {
        i++;
        return Number(v);
      }
    }
    return NaN;
  };
  const contornos: Punto2[][] = [];
  for (let k = 0; k < caminos && i < ps.length; k++) {
    const flags = sig(92);
    const pts: Punto2[] = [];
    const agregar = (lista: Punto2[]) => {
      for (const q of lista) {
        const ult = pts[pts.length - 1];
        if (!ult || Math.hypot(q[0] - ult[0], q[1] - ult[1]) > 1e-9) pts.push(q);
      }
    };
    if (flags & 2) {
      const conBulge = sig(72) === 1;
      sig(73);
      const n = sig(93);
      const vs: { x: number; y: number; bulge?: number }[] = [];
      for (let j = 0; j < n; j++) {
        const x = sig(10);
        const y = sig(20);
        const bulge = conBulge ? sig(42) : 0;
        vs.push({ x, y, bulge });
      }
      agregar(puntosConBulge(vs, true));
    } else {
      const aristas = sig(93);
      for (let j = 0; j < aristas; j++) {
        const tipo = sig(72);
        if (tipo === 1) {
          agregar([
            [sig(10), sig(20)],
            [sig(11), sig(21)],
          ]);
        } else if (tipo === 2 || tipo === 3) {
          const cx = sig(10);
          const cy = sig(20);
          let ex = 1;
          let ey = 0;
          let ratio = 1;
          let r = 1;
          if (tipo === 2) r = sig(40);
          else {
            ex = sig(11);
            ey = sig(21);
            ratio = sig(40);
          }
          const a0 = (sig(50) * Math.PI) / 180;
          const a1 = (sig(51) * Math.PI) / 180;
          const antihorario = sig(73) !== 0;
          // Punto del arco (de circunferencia o de elipse) en el parámetro t.
          const en = (t: number): Punto2 =>
            tipo === 2
              ? [cx + r * Math.cos(t), cy + r * Math.sin(t)]
              : [cx + ex * Math.cos(t) - ey * ratio * Math.sin(t), cy + ey * Math.cos(t) + ex * ratio * Math.sin(t)];
          const tramo = (desde: number, barridoConSigno: number): Punto2[] => {
            const n = Math.max(2, Math.ceil(Math.abs(barridoConSigno) / (Math.PI / 36)));
            return Array.from({ length: n + 1 }, (_, q) => en(desde + (barridoConSigno * q) / n));
          };
          const antih = tramo(a0, barrido(a0, a1));
          // Horario: AutoCAD guarda los ángulos reflejados (−ángulo) y recorre en sentido horario.
          const hor = tramo(-a0, -barrido(-a1, -a0));
          const ult = pts[pts.length - 1];
          const lejos = (l: Punto2[]) => (ult ? Math.hypot((l[0] as Punto2)[0] - ult[0], (l[0] as Punto2)[1] - ult[1]) : 0);
          const dA = lejos(antih);
          const dH = lejos(hor);
          // Manda el sentido declarado, salvo que la continuidad con la arista anterior diga claramente lo contrario.
          const iguales = Math.abs(dA - dH) <= 1e-6 * (1 + Math.abs(r) + Math.hypot(ex, ey));
          agregar(iguales ? (antihorario ? antih : hor) : dA < dH ? antih : hor);
        } else if (tipo === 4) {
          sig(94);
          const racional = sig(73) === 1;
          sig(74);
          const nudos = sig(95);
          const control = sig(96);
          for (let q = 0; q < nudos; q++) sig(40);
          const ctl: Punto2[] = [];
          for (let q = 0; q < control; q++) {
            ctl.push([sig(10), sig(20)]);
            if (racional) sig(42);
          }
          agregar(ctl);
        }
      }
    }
    const validos = pts.filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
    if (validos.length >= 3) contornos.push(espejo ? validos.map(([x, y]) => [-x, y] as Punto2) : validos);
  }
  return { type: 'HATCH', layer: capa, inPaperSpace: papel, contornos, solido };
}

/** HATCH del texto del DXF: los del dibujo y los de cada bloque. */
function leerSombreados(texto: string): { sueltos: EntidadDxf[]; porBloque: Map<string, EntidadDxf[]> } {
  const sueltos: EntidadDxf[] = [];
  const porBloque = new Map<string, EntidadDxf[]>();
  if (!/^[ \t]*HATCH[ \t]*\r?$/m.test(texto)) return { sueltos, porBloque };
  const lineas = texto.split(/\r?\n/);
  let seccion = '';
  let bloque: string | null = null;
  let esperandoNombreBloque = false;
  let hatch: Par[] | null = null;
  const cerrarHatch = () => {
    if (!hatch) return;
    const e = parsearHatch(hatch);
    if (seccion === 'ENTITIES') sueltos.push(e);
    else if (bloque !== null) porBloque.set(bloque, [...(porBloque.get(bloque) ?? []), e]);
    hatch = null;
  };
  for (let i = 0; i + 1 < lineas.length; i += 2) {
    const codigo = Number((lineas[i] as string).trim());
    const valor = lineas[i + 1] as string;
    if (codigo === 0) {
      cerrarHatch();
      const v = valor.trim();
      if (v === 'HATCH' && (seccion === 'ENTITIES' || (seccion === 'BLOCKS' && bloque !== null))) hatch = [];
      else if (v === 'BLOCK') {
        bloque = null;
        esperandoNombreBloque = true;
      } else if (v === 'ENDBLK') bloque = null;
      else if (v === 'ENDSEC') seccion = '';
      continue;
    }
    if (hatch) {
      hatch.push([codigo, valor]);
      continue;
    }
    if (codigo === 2 && seccion === '') seccion = valor.trim();
    else if (codigo === 2 && esperandoNombreBloque) {
      bloque = valor.trim();
      esperandoNombreBloque = false;
    }
  }
  cerrarHatch();
  return { sueltos, porBloque };
}

// ---- Transformaciones 2D: x' = a x + c y + e; y' = b x + d y + f ----

type Matriz = [number, number, number, number, number, number];
const IDENTIDAD: Matriz = [1, 0, 0, 1, 0, 0];

function componer(m: Matriz, n: Matriz): Matriz {
  // m · n (primero n, después m)
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

const aplicar = (m: Matriz, x: number, y: number): Punto2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Escala uniforme y sin espejo: los arcos siguen siendo arcos. */
function semejanza(m: Matriz): { escala: number; rotacion: number } | null {
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  const det = m[0] * m[3] - m[1] * m[2];
  if (det <= 0 || Math.abs(sx - sy) > 1e-9 * Math.max(sx, sy)) return null;
  return { escala: sx, rotacion: Math.atan2(m[1], m[0]) };
}

const num = (v: unknown, def = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : def);
const punto = (v: unknown): P3 | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return typeof o['x'] === 'number' && typeof o['y'] === 'number' ? { x: o['x'], y: o['y'] } : null;
};

// ---- Textos ----

/** Decodifica \U+XXXX y los códigos %%c, %%d, %%p de los textos del DXF. */
export function textoDxf(t: string): string {
  return t
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .replace(/%%%/g, '%')
    .replace(/%%[uUoO]/g, '');
}

/** Saca el formato de un MTEXT y devuelve sus renglones. */
export function renglonesMtext(t: string): string[] {
  const limpio = textoDxf(t)
    .replace(/\\[Pp]/g, '\n')
    .replace(/\\[ACcFfHhQqTtWw][^;\\{}]*;/g, '')
    .replace(/\\S([^;]*);/g, (_, s: string) => s.replace(/[#^/]/g, '/'))
    .replace(/\\[LlOoKkNn]/g, '')
    .replace(/\\~/g, ' ')
    .replace(/\\\\/g, '\\')
    .replace(/\\([{}])/g, '$1')
    .replace(/[{}]/g, '');
  return limpio.split('\n').map((x) => x.trimEnd()).filter((x, i, a) => x !== '' || (i > 0 && i < a.length - 1));
}

// ---- Conversión ----

export interface CapaDxf {
  nombre: string;
  color: string;
  visible: boolean;
}

/** Entidad convertida, con el nombre de su capa (la capa del proyecto se asigna al importar). */
export type EntidadDxfConvertida = EntidadPlanta & { capaNombre: string };

export interface ConversionDxf {
  capas: CapaDxf[];
  /** Entidades en las unidades del archivo, con id provisorio. */
  entidades: EntidadDxfConvertida[];
  /** Cantidad por tipo de lo que no se importó. */
  omitidas: Record<string, number>;
  /** Unidad de $INSUNITS, si el archivo la trae y la app la conoce. */
  unidadDeclarada: UnidadDxf | null;
  /**
   * Caja del dibujo en las unidades del archivo, sin los textos (su ancho es
   * estimado y una nota larga agranda la caja); si solo hay textos, con ellos.
   */
  caja: Caja;
}

const ACI_BASICOS: Record<number, string> = { 1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#000000' };

/** Color de capa para fondo blanco: el blanco pasa a negro y los colores muy claros se oscurecen. */
export function colorDeCapa(rgb: number | undefined, aci: number | undefined): string {
  let hex = typeof rgb === 'number' && Number.isFinite(rgb) ? `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}` : (ACI_BASICOS[Math.abs(aci ?? 7)] ?? '#000000');
  if (Math.abs(aci ?? 0) === 7 || hex.toLowerCase() === '#ffffff') hex = '#000000';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luz = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (luz > 0.7) {
    const k = 0.7 / luz;
    const c = (x: number) => Math.round(x * k).toString(16).padStart(2, '0');
    hex = `#${c(r)}${c(g)}${c(b)}`;
  }
  return hex;
}

/** Puntos de una polilínea con los arcos (bulge) pasados a tramos. */
function puntosConBulge(vs: { x: number; y: number; bulge?: number }[], cerrada: boolean): Punto2[] {
  const out: Punto2[] = [];
  const n = vs.length;
  for (let i = 0; i < n; i++) {
    const v = vs[i] as { x: number; y: number; bulge?: number };
    out.push([v.x, v.y]);
    const b = num(v.bulge);
    const sig = i + 1 < n ? vs[i + 1] : cerrada ? vs[0] : undefined;
    if (!sig || Math.abs(b) < 1e-9) continue;
    // Arco de v a sig con ángulo 4·atan(bulge) (positivo = antihorario).
    const ang = 4 * Math.atan(b);
    const dx = sig.x - v.x;
    const dy = sig.y - v.y;
    const cuerda = Math.hypot(dx, dy);
    if (cuerda < 1e-12) continue;
    const r = cuerda / (2 * Math.sin(Math.abs(ang) / 2));
    const h = r * Math.cos(Math.abs(ang) / 2) * Math.sign(b);
    const cx = v.x + dx / 2 - (dy / cuerda) * h;
    const cy = v.y + dy / 2 + (dx / cuerda) * h;
    const a0 = Math.atan2(v.y - cy, v.x - cx);
    const pasos = Math.max(2, Math.ceil(Math.abs(ang) / (Math.PI / 36)));
    for (let k = 1; k < pasos; k++) {
      const t = a0 + (ang * k) / pasos;
      out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  }
  return out;
}

/** Convierte el DXF (espacio modelo) a entidades de la planta, en las unidades del archivo. */
export function convertirDxf(dxf: Dxf): ConversionDxf {
  const entidades: EntidadDxfConvertida[] = [];
  const omitidas: Record<string, number> = { ...(dxf.noLeidas ?? {}) };
  const capasUsadas = new Set<string>();
  let n = 0;
  const agregar = (capa: string, e: OmitirEn<EntidadPlanta, 'id' | 'capaId'>) => {
    capasUsadas.add(capa);
    entidades.push({ ...(e as EntidadPlanta), id: `dxf${n++}`, capaId: '', capaNombre: capa });
  };
  const polilinea = (capa: string, pts: Punto2[], cerrada: boolean, m: Matriz) => {
    if (pts.length < 2) return;
    agregar(capa, { tipo: 'polilinea', puntos: pts.map(([x, y]) => aplicar(m, x, y)), cerrada });
  };

  /** `enCota`: dentro del bloque de una cota, lo que no se importa (sus puntos de definición) no se informa. */
  const recorrer = (lista: readonly EntidadDxf[], m: Matriz, capaPadre: string | null, profundidad: number, enCota = false) => {
    const omitir = (tipo: string) => {
      if (!enCota) omitidas[tipo] = (omitidas[tipo] ?? 0) + 1;
    };
    for (const e of lista) {
      if (e.inPaperSpace) continue;
      const capaPropia = typeof e.layer === 'string' && e.layer !== '' ? e.layer : '0';
      // Lo que está en la capa 0 dentro de un bloque toma la capa del bloque insertado.
      const capa = capaPadre !== null && capaPropia === '0' ? capaPadre : capaPropia;
      switch (e.type) {
        case 'LINE': {
          const vs = (e['vertices'] as P3[] | undefined) ?? [];
          const a = vs[0];
          const b = vs[1];
          if (a && b) agregar(capa, { tipo: 'linea', a: aplicar(m, a.x, a.y), b: aplicar(m, b.x, b.y) });
          break;
        }
        case 'LWPOLYLINE':
        case 'POLYLINE': {
          if (e['is3dPolygonMesh'] || e['isPolyfaceMesh']) {
            omitir(e.type);
            break;
          }
          const vs = ((e['vertices'] as { x: number; y: number; bulge?: number }[] | undefined) ?? []).filter((v) => typeof v.x === 'number' && typeof v.y === 'number');
          const cerrada = Boolean(e['shape']);
          polilinea(capa, puntosConBulge(vs, cerrada), cerrada, m);
          break;
        }
        case 'ARC':
        case 'CIRCLE': {
          const c = punto(e['center']);
          const r = num(e['radius']);
          if (!c || !(r > 0)) break;
          const circulo = e.type === 'CIRCLE';
          const ini = circulo ? 0 : num(e['startAngle']);
          const fin = circulo ? 2 * Math.PI : num(e['endAngle']);
          const s = semejanza(m);
          if (s) {
            const centro = aplicar(m, c.x, c.y);
            if (circulo) agregar(capa, { tipo: 'circulo', centro, radio: r * s.escala });
            else agregar(capa, { tipo: 'arco', centro, radio: r * s.escala, inicio: ini + s.rotacion, fin: fin + s.rotacion });
          } else {
            // Bloque espejado o con escala distinta en x e y: queda como tramos.
            polilinea(capa, puntosArco([c.x, c.y], r, ini, fin), circulo, m);
          }
          break;
        }
        case 'ELLIPSE': {
          const c = punto(e['center']);
          const ma = punto(e['majorAxisEndPoint']);
          const ratio = num(e['axisRatio'], 1);
          if (!c || !ma) break;
          const ini = num(e['startAngle'], 0);
          let fin = num(e['endAngle'], 2 * Math.PI);
          if (fin <= ini) fin += 2 * Math.PI;
          const pasos = Math.max(8, Math.ceil((fin - ini) / (Math.PI / 36)));
          const pts: Punto2[] = [];
          for (let k = 0; k <= pasos; k++) {
            const t = ini + ((fin - ini) * k) / pasos;
            const u = Math.cos(t);
            const w = Math.sin(t) * ratio;
            pts.push([c.x + ma.x * u - ma.y * w, c.y + ma.y * u + ma.x * w]);
          }
          polilinea(capa, pts, false, m);
          break;
        }
        case 'SPLINE': {
          // Aproximación: los puntos de ajuste o, si no hay, los de control.
          const fit = (e['fitPoints'] as P3[] | undefined) ?? [];
          const ctl = (e['controlPoints'] as P3[] | undefined) ?? [];
          const pts = (fit.length >= 2 ? fit : ctl).map((p) => [p.x, p.y] as Punto2);
          polilinea(capa, pts, Boolean(e['closed']), m);
          break;
        }
        case 'TEXT':
        case 'MTEXT': {
          const mtext = e.type === 'MTEXT';
          const pos = punto(mtext ? e['position'] : e['startPoint']);
          const h = num(mtext ? e['height'] : e['textHeight'], 0);
          const crudo = typeof e['text'] === 'string' ? e['text'] : '';
          if (!pos || !(h > 0) || crudo.trim() === '') break;
          let rotLocal = (num(e['rotation']) * Math.PI) / 180;
          const dir = mtext ? punto(e['directionVector']) : null;
          if (dir && (dir.x !== 0 || dir.y !== 0)) rotLocal = Math.atan2(dir.y, dir.x);
          const renglones = mtext ? renglonesMtext(crudo) : [textoDxf(crudo)];
          // MTEXT: el punto es la esquina de enganche (1 = arriba a la izquierda).
          const enganche = mtext ? num(e['attachmentPoint'], 1) : 7;
          const fila = Math.floor((enganche - 1) / 3);
          const col = (enganche - 1) % 3;
          const interlinea = h * 1.6;
          const altoTotal = h + (renglones.length - 1) * interlinea;
          const yPrimera = fila === 0 ? -h : fila === 1 ? -h + altoTotal / 2 - h / 2 : altoTotal - h;
          const cos = Math.cos(rotLocal);
          const sin = Math.sin(rotLocal);
          renglones.forEach((t, i) => {
            if (t.trim() === '') return;
            const ancho = t.length * h * 0.6;
            const lx = col === 0 ? 0 : col === 1 ? -ancho / 2 : -ancho;
            const ly = yPrimera - i * interlinea;
            const x = pos.x + lx * cos - ly * sin;
            const y = pos.y + lx * sin + ly * cos;
            const [px, py] = aplicar(m, x, y);
            // Rotación y altura con la transformación del bloque.
            const [ex, ey] = aplicar(m, x + cos, y + sin);
            const [ux, uy] = aplicar(m, x - sin, y + cos);
            const escalaH = Math.hypot(ux - px, uy - py);
            agregar(capa, { tipo: 'texto', pos: [px, py], texto: t, altura: h * escalaH, rotacion: Math.atan2(ey - py, ex - px) });
          });
          break;
        }
        case 'INSERT':
        case 'DIMENSION': {
          const nombre = e.type === 'INSERT' ? e['name'] : e['block'];
          const bloque = typeof nombre === 'string' ? dxf.blocks[nombre] : undefined;
          if (!bloque?.entities || profundidad > 16) {
            if (!bloque) omitir(e.type);
            break;
          }
          const base = bloque.position ?? { x: 0, y: 0 };
          if (e.type === 'DIMENSION') {
            // Los bloques de las cotas ya están en las coordenadas del dibujo.
            recorrer(bloque.entities, m, capa, profundidad + 1, true);
            break;
          }
          const pos = punto(e['position']) ?? { x: 0, y: 0 };
          const sx = num(e['xScale'], 1) || 1;
          const sy = num(e['yScale'], 1) || 1;
          const rot = (num(e['rotation']) * Math.PI) / 180;
          const cols = Math.max(1, num(e['columnCount'], 1));
          const filas = Math.max(1, num(e['rowCount'], 1));
          for (let i = 0; i < cols; i++) {
            for (let j = 0; j < filas; j++) {
              const ox = i * num(e['columnSpacing']);
              const oy = j * num(e['rowSpacing']);
              const c = Math.cos(rot);
              const s = Math.sin(rot);
              // T(pos) · R(rot) · T(desplazamiento de la grilla) · S(sx, sy) · T(-base)
              const local: Matriz = componer(
                [c, s, -s, c, pos.x, pos.y],
                componer([1, 0, 0, 1, ox, oy], componer([sx, 0, 0, sy, 0, 0], [1, 0, 0, 1, -base.x, -base.y])),
              );
              recorrer(bloque.entities, componer(m, local), capa, profundidad + 1, enCota);
            }
          }
          break;
        }
        case 'HATCH': {
          const contornos = ((e['contornos'] as Punto2[][] | undefined) ?? []).map((c) => c.map(([x, y]) => aplicar(m, x, y)));
          if (contornos.length === 0) omitir('HATCH');
          else agregar(capa, { tipo: 'sombreado', contornos, solido: Boolean(e['solido']) });
          break;
        }
        case 'ATTDEF':
        case 'VERTEX':
        case 'SEQEND':
          break;
        default:
          omitir(e.type);
      }
    }
  };
  recorrer(dxf.entities, IDENTIDAD, null, 0);

  const tablas = dxf.tables?.layer?.layers ?? {};
  const capas: CapaDxf[] = [...capasUsadas].map((nombre) => {
    const t = tablas[nombre];
    return { nombre, color: colorDeCapa(t?.color, t?.colorIndex), visible: t ? t.visible !== false && !t.frozen : true };
  });
  const codigo = num(dxf.header['$INSUNITS'], 0);
  const sinTextos = entidades.filter((e) => e.tipo !== 'texto');
  return { capas, entidades, omitidas, unidadDeclarada: INSUNITS[codigo] ?? null, caja: cajaDeTodas(sinTextos.length > 0 ? sinTextos : entidades) };
}

/**
 * Unidad sugerida: la declarada en $INSUNITS o, si no hay, la que deja el
 * dibujo de un tamaño razonable para una obra (entre 3 y 300 m).
 */
export function unidadSugerida(c: ConversionDxf): UnidadDxf {
  if (c.unidadDeclarada) return c.unidadDeclarada;
  const lado = Math.max(c.caja.maxX - c.caja.minX, c.caja.maxY - c.caja.minY);
  if (!Number.isFinite(lado) || lado <= 0) return 'm';
  if (lado > 3000) return 'mm';
  if (lado > 300) return 'cm';
  return 'm';
}

/**
 * Pasa las entidades a metros con el factor elegido y, si `alOrigen`, las
 * corre para que la esquina inferior izquierda del dibujo quede en (0, 0)
 * (los DXF georreferenciados tienen coordenadas enormes).
 */
export function aMetros(c: ConversionDxf, factor: number, alOrigen: boolean): EntidadDxfConvertida[] {
  const dx = alOrigen && Number.isFinite(c.caja.minX) ? -c.caja.minX * factor : 0;
  const dy = alOrigen && Number.isFinite(c.caja.minY) ? -c.caja.minY * factor : 0;
  return c.entidades.map((e) => {
    const escalada = factor === 1 ? e : escalarEntidad(e, factor);
    return dx === 0 && dy === 0 ? escalada : trasladarEntidad(escalada, dx, dy);
  });
}

/** Si el dibujo está lejos del origen conviene acercarlo (precisión de la vista). */
export function lejosDelOrigen(c: ConversionDxf, factor: number): boolean {
  const m = Math.max(Math.abs(c.caja.minX), Math.abs(c.caja.minY), Math.abs(c.caja.maxX), Math.abs(c.caja.maxY)) * factor;
  return Number.isFinite(m) && m > 1000;
}
