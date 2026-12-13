/**
 * Exportación del unifilar a DXF R12 (AC1009), en mm ($INSUNITS = 4).
 *
 * No se dibuja dos veces: se traducen las mismas hojas SVG que se ven en
 * pantalla y salen en el PDF (core/unifilar/hojas.ts). Ese SVG lo genera la
 * app con pocas piezas (svg.ts): líneas, rectángulos, círculos, elipses,
 * textos y grupos desplazados o escalados. Por eso alcanza un lector chico
 * de ese vocabulario, sin DOM.
 *
 * - Cada hoja va a escala 1:1, con su marco y su rótulo; si hay varias, una al
 *   lado de la otra (20 mm entre hojas).
 * - Capas por trazo: "UNIF-LINEAS" (negro), "UNIF-EXISTENTE", "UNIF-RETIRAR",
 *   "UNIF-ENVOLVENTE", "UNIF-GRILLA" y, para los textos, "UNIF-TEXTOS". Un
 *   color o un guionado que no sea de esos va en "UNIF-<color>".
 * - Los guiones del SVG pasan a tipos de línea propios (TC_GUION1, …).
 * - Las elipses van como polilíneas (R12 no tiene ELLIPSE). Los rellenos
 *   blancos (fondo de la hoja) no se dibujan.
 * - Textos con el estilo de Arial (negrita con Arial Bold), alineados y
 *   girados como en el SVG. Su altura es la de las mayúsculas: 0,7 del
 *   tamaño de la letra.
 */
import type { Punto2 } from '../model/tipos.ts';
import { aciDe, Escritor, linea, polilinea } from '../planta/dxfSalida.ts';
import type { HojaUnifilar } from './hojas.ts';
import { NEGRO, TRAZO_ENVOLVENTE, TRAZO_GRILLA, trazoDe } from './svg.ts';

/** Separación entre hojas, en mm. */
export const SEPARACION_HOJAS_MM = 20;
/** Altura de las mayúsculas respecto del tamaño de la letra (Arial / Helvetica). */
const ALTURA_MAYUSCULAS = 0.7;
const CAPA_TEXTOS = 'UNIF-TEXTOS';

/** Transformación afín de SVG: x' = a·x + c·y + e; y' = b·x + d·y + f. */
type Matriz = [number, number, number, number, number, number];
const IDENTIDAD: Matriz = [1, 0, 0, 1, 0, 0];

function componer(m: Matriz, n: Matriz): Matriz {
  const [a, b, c, d, e, f] = m;
  const [a2, b2, c2, d2, e2, f2] = n;
  return [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f];
}

const aplicar = (m: Matriz, x: number, y: number): Punto2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Lee transform="translate(x y) scale(k) rotate(a cx cy)". */
function leerTransformacion(t: string | undefined): Matriz {
  let m = IDENTIDAD;
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/(translate|scale|rotate)\(([^)]*)\)/g)) {
    const v = (args ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
    if (fn === 'translate') m = componer(m, [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]);
    else if (fn === 'scale') m = componer(m, [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]);
    else {
      const ang = ((v[0] ?? 0) * Math.PI) / 180;
      const cx = v[1] ?? 0;
      const cy = v[2] ?? 0;
      const cos = Math.cos(ang);
      const sen = Math.sin(ang);
      m = componer(m, [1, 0, 0, 1, cx, cy]);
      m = componer(m, [cos, sen, -sen, cos, 0, 0]);
      m = componer(m, [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

function desescapar(t: string): string {
  return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

const numero = (v: string | undefined, porDefecto = 0): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : porDefecto;
};

interface Capa {
  nombre: string;
  aci: number;
  tipoLinea: string;
}

/** Junta capas y tipos de línea a medida que aparecen. */
class Tablas {
  readonly capas = new Map<string, Capa>([[CAPA_TEXTOS, { nombre: CAPA_TEXTOS, aci: 7, tipoLinea: 'CONTINUOUS' }]]);
  /** Patrón de guiones (texto del SVG) → nombre del tipo de línea. */
  readonly tiposLinea = new Map<string, string>();
  /** Color y guiones conocidos → nombre de capa. */
  private readonly conocidas = new Map<string, string>();
  /** Color y guiones → capa ya asignada. */
  private readonly asignadas = new Map<string, string>();

  constructor() {
    this.conocidas.set(Tablas.clave(NEGRO, null), 'UNIF-LINEAS');
    for (const e of ['existente', 'retirar'] as const) {
      const t = trazoDe(e);
      const nombre = `UNIF-${e.toUpperCase()}`;
      if (!this.conocidas.has(Tablas.clave(t.color, t.guiones))) this.conocidas.set(Tablas.clave(t.color, t.guiones), nombre);
    }
    this.conocidas.set(Tablas.clave(TRAZO_ENVOLVENTE.color, TRAZO_ENVOLVENTE.guiones), 'UNIF-ENVOLVENTE');
    this.conocidas.set(Tablas.clave(TRAZO_GRILLA.color, null), 'UNIF-GRILLA');
  }

  private static clave(color: string, guiones: string | null): string {
    return `${color.toLowerCase()}|${guiones ?? ''}`;
  }

  capa(color: string, guionesSvg: string | null): string {
    const g = guionesSvg && guionesSvg.trim() !== '' && guionesSvg !== 'none' ? guionesSvg.trim() : null;
    const clave = Tablas.clave(color, g);
    const ya = this.asignadas.get(clave);
    if (ya) return ya;
    const tipoLinea = g ? this.tipoLinea(g) : 'CONTINUOUS';
    const base = this.conocidas.get(clave) ?? `UNIF-${color.replace('#', '').toUpperCase()}${g ? `-${tipoLinea.replace('TC_', '')}` : ''}`;
    let nombre = base;
    for (let i = 2; this.capas.has(nombre); i++) nombre = `${base}-${i}`;
    this.capas.set(nombre, { nombre, aci: aciDe(color), tipoLinea });
    this.asignadas.set(clave, nombre);
    return nombre;
  }

  tipoLinea(guiones: string): string {
    let nombre = this.tiposLinea.get(guiones);
    if (!nombre) {
      nombre = `TC_GUION${this.tiposLinea.size + 1}`;
      this.tiposLinea.set(guiones, nombre);
    }
    return nombre;
  }
}

/** Texto DXF con justificación (0 izquierda, 1 centro, 2 derecha) y estilo. */
function textoDxf(w: Escritor, pos: Punto2, contenido: string, altura: number, rotGrados: number, just: 0 | 1 | 2, estilo: string, aci: number | null): void {
  w.par(0, 'TEXT');
  w.par(8, CAPA_TEXTOS);
  if (aci !== null) w.par(62, aci);
  w.punto(10, pos);
  w.par(40, altura);
  w.par(1, contenido.replace(/[\r\n]+/g, ' '));
  const rot = ((rotGrados % 360) + 360) % 360;
  if (Math.abs(rot) > 1e-9) w.par(50, rot);
  w.par(7, estilo);
  if (just !== 0) {
    w.par(72, just);
    w.punto(11, pos);
  }
}

/**
 * Traduce una hoja SVG a entidades DXF. `dx`: corrimiento en X de la hoja;
 * `alto`: alto de la hoja (el SVG tiene la Y hacia abajo y el DXF hacia arriba).
 */
function hojaAEntidades(svg: string, dx: number, alto: number, w: Escritor, tablas: Tablas): void {
  const pila: Matriz[] = [IDENTIDAD];
  const actual = () => pila[pila.length - 1] as Matriz;
  const aDxf = (m: Matriz, x: number, y: number): Punto2 => {
    const [px, py] = aplicar(m, x, y);
    return [px + dx, alto - py];
  };
  const escala = (m: Matriz) => Math.hypot(m[0], m[1]);
  let textoAbierto: { atr: Record<string, string>; contenido: string } | null = null;

  for (const [todo, cierre, etiqueta, atributos, autocierre, contenido] of svg.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
    if (contenido !== undefined) {
      if (textoAbierto) textoAbierto.contenido += contenido;
      continue;
    }
    if (!etiqueta || !todo) continue;
    if (cierre) {
      if (etiqueta === 'g') pila.pop();
      else if (etiqueta === 'text' && textoAbierto) {
        const { atr, contenido: t } = textoAbierto;
        textoAbierto = null;
        const m = componer(actual(), leerTransformacion(atr['transform']));
        const x = numero(atr['x']);
        const y = numero(atr['y']);
        const tam = numero(atr['font-size'], 2.5) * escala(m) * ALTURA_MAYUSCULAS;
        const ancla = atr['text-anchor'];
        // Ángulo en la Y del SVG (hacia abajo): en el DXF, el giro va al revés.
        const ang = (-Math.atan2(m[1], m[0]) * 180) / Math.PI;
        const color = atr['fill'];
        const texto = desescapar(t).trim();
        if (texto !== '') {
          textoDxf(
            w,
            aDxf(m, x, y),
            texto,
            tam,
            ang,
            ancla === 'middle' ? 1 : ancla === 'end' ? 2 : 0,
            atr['font-weight'] === 'bold' ? 'TC_NEGRITA' : 'STANDARD',
            color && color.toLowerCase() !== NEGRO ? aciDe(color) : null,
          );
        }
      }
      continue;
    }
    const atr: Record<string, string> = {};
    for (const [, k, v] of (atributos ?? '').matchAll(/([\w:-]+)="([^"]*)"/g)) if (k) atr[k] = v ?? '';

    if (etiqueta === 'g') {
      if (!autocierre) pila.push(componer(actual(), leerTransformacion(atr['transform'])));
      continue;
    }
    if (etiqueta === 'text') {
      if (!autocierre) textoAbierto = { atr, contenido: '' };
      continue;
    }
    // Figuras: sin trazo (rellenos de fondo) no se dibujan.
    const trazo = atr['stroke'];
    if (!trazo || trazo === 'none') continue;
    const m = componer(actual(), leerTransformacion(atr['transform']));
    const capa = tablas.capa(trazo, atr['stroke-dasharray'] ?? null);
    if (etiqueta === 'line') {
      linea(w, aDxf(m, numero(atr['x1']), numero(atr['y1'])), aDxf(m, numero(atr['x2']), numero(atr['y2'])), capa);
    } else if (etiqueta === 'rect') {
      const x = numero(atr['x']);
      const y = numero(atr['y']);
      const an = numero(atr['width']);
      const al = numero(atr['height']);
      polilinea(w, [aDxf(m, x, y), aDxf(m, x + an, y), aDxf(m, x + an, y + al), aDxf(m, x, y + al)], true, capa);
    } else if (etiqueta === 'circle') {
      w.par(0, 'CIRCLE');
      w.par(8, capa);
      w.punto(10, aDxf(m, numero(atr['cx']), numero(atr['cy'])));
      w.par(40, numero(atr['r']) * escala(m));
    } else if (etiqueta === 'ellipse') {
      const cx = numero(atr['cx']);
      const cy = numero(atr['cy']);
      const rx = numero(atr['rx']);
      const ry = numero(atr['ry']);
      const n = 32;
      const puntos = Array.from({ length: n }, (_, i): Punto2 => {
        const t = (2 * Math.PI * i) / n;
        return aDxf(m, cx + rx * Math.cos(t), cy + ry * Math.sin(t));
      });
      polilinea(w, puntos, true, capa);
    }
  }
}

/** DXF con todas las hojas del unifilar, una al lado de la otra. */
export function unifilarADxf(hojas: readonly HojaUnifilar[]): string {
  const tablas = new Tablas();
  const ent = new Escritor();
  let dx = 0;
  let altoMax = 0;
  for (const h of hojas) {
    hojaAEntidades(h.svg, dx, h.altoMm, ent, tablas);
    dx += h.anchoMm + SEPARACION_HOJAS_MM;
    altoMax = Math.max(altoMax, h.altoMm);
  }
  const anchoTotal = Math.max(0, dx - SEPARACION_HOJAS_MM);

  const w = new Escritor();
  w.par(0, 'SECTION');
  w.par(2, 'HEADER');
  w.par(9, '$ACADVER');
  w.par(1, 'AC1009');
  w.par(9, '$DWGCODEPAGE');
  w.par(3, 'ANSI_1252');
  w.par(9, '$INSUNITS');
  w.par(70, 4);
  w.par(9, '$EXTMIN');
  w.punto(10, [0, 0]);
  w.par(9, '$EXTMAX');
  w.punto(10, [anchoTotal, altoMax]);
  w.par(9, '$LTSCALE');
  w.par(40, 1);
  w.par(0, 'ENDSEC');

  w.par(0, 'SECTION');
  w.par(2, 'TABLES');
  // Tipos de línea: continua y uno por patrón de guiones del SVG (en mm).
  w.par(0, 'TABLE');
  w.par(2, 'LTYPE');
  w.par(70, 1 + tablas.tiposLinea.size);
  w.par(0, 'LTYPE');
  w.par(2, 'CONTINUOUS');
  w.par(70, 0);
  w.par(3, 'Continua');
  w.par(72, 65);
  w.par(73, 0);
  w.par(40, 0);
  for (const [guiones, nombre] of tablas.tiposLinea) {
    const patron = guiones.split(/[\s,]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);
    const valido = patron.length >= 2 ? (patron.length % 2 === 0 ? patron : [...patron, ...patron]) : [1, 1];
    w.par(0, 'LTYPE');
    w.par(2, nombre);
    w.par(70, 0);
    w.par(3, `Guiones ${guiones}`);
    w.par(72, 65);
    w.par(73, valido.length);
    w.par(40, valido.reduce((s, x) => s + x, 0));
    valido.forEach((x, i) => w.par(49, i % 2 === 0 ? x : -x));
  }
  w.par(0, 'ENDTAB');

  const capas = [{ nombre: '0', aci: 7, tipoLinea: 'CONTINUOUS' }, ...tablas.capas.values()];
  w.par(0, 'TABLE');
  w.par(2, 'LAYER');
  w.par(70, capas.length);
  for (const c of capas) {
    w.par(0, 'LAYER');
    w.par(2, c.nombre);
    w.par(70, 0);
    w.par(62, c.aci);
    w.par(6, c.tipoLinea);
  }
  w.par(0, 'ENDTAB');

  w.par(0, 'TABLE');
  w.par(2, 'STYLE');
  w.par(70, 2);
  for (const [nombre, fuente] of [
    ['STANDARD', 'arial.ttf'],
    ['TC_NEGRITA', 'arialbd.ttf'],
  ] as const) {
    w.par(0, 'STYLE');
    w.par(2, nombre);
    w.par(70, 0);
    w.par(40, 0);
    w.par(41, 1);
    w.par(50, 0);
    w.par(71, 0);
    w.par(42, 2.5);
    w.par(3, fuente);
    w.par(4, '');
  }
  w.par(0, 'ENDTAB');
  w.par(0, 'ENDSEC');

  w.par(0, 'SECTION');
  w.par(2, 'BLOCKS');
  w.par(0, 'ENDSEC');

  w.par(0, 'SECTION');
  w.par(2, 'ENTITIES');
  const fin = new Escritor();
  fin.par(0, 'ENDSEC');
  fin.par(0, 'EOF');
  return w.texto() + ent.texto() + fin.texto();
}
