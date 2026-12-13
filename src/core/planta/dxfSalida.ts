/**
 * Exportación de la planta a DXF (Fase 6). Generador propio y mínimo, sin
 * dependencias: DXF R12 (AC1009), el formato que abren AutoCAD, BricsCAD,
 * LibreCAD, QCAD y casi cualquier programa. En metros ($INSUNITS = 6).
 *
 * Capas:
 * - las del dibujo, con su nombre y un color ACI parecido (las apagadas van apagadas);
 * - una por circuito y estado ("TG-C2-NUEVO"), con el color del circuito; lo
 *   existente en gris y discontinuo, lo que se retira en rojo y con cruces
 *   (core/estilos/estado.ts);
 * - los tableros en "TABLEROS-<estado>", y los símbolos sin circuito en "SIN-CIRCUITO-<estado>".
 *
 * Los símbolos van como bloques (TC_LUZ, TC_TOMA…) dibujados en la capa 0:
 * toman el color de la capa donde se insertan.
 */
import { capaDxf, estiloPlano } from '../estilos/estado.ts';
import type { Estado, EntidadPlanta, Id, Proyecto, Punto2, TipoSimboloPlanta } from '../model/tipos.ts';
import { coloresCircuitos } from './electrico.ts';
import { cajaDeTodas, esquinasMuro, geometriaCota, type Caja } from './geometria.ts';
import { posRotulo, primitivasLocales, TIPOS_SIMBOLO, type Primitiva } from './simbolos.ts';

// ---- Colores ACI ----

/** Colores ACI con su RGB aproximado: los básicos y algunos tonos plenos (sin los muy parecidos al rojo, para que el rojo quede rojo). */
const ACI: readonly [number, number, number, number][] = [
  [1, 255, 0, 0],
  [2, 255, 255, 0],
  [3, 0, 255, 0],
  [4, 0, 255, 255],
  [5, 0, 0, 255],
  [6, 255, 0, 255],
  [7, 0, 0, 0],
  [8, 128, 128, 128],
  [9, 192, 192, 192],
  [30, 255, 127, 0],
  [40, 255, 191, 0],
  [60, 191, 255, 0],
  [70, 127, 255, 0],
  [110, 0, 255, 127],
  [140, 0, 191, 255],
  [150, 0, 127, 255],
  [170, 0, 63, 255],
  [190, 127, 0, 255],
  [200, 191, 0, 255],
  [230, 255, 0, 127],
  [250, 51, 51, 51],
];

/** Color ACI más parecido a un #rrggbb (el negro y los grises muy oscuros van al 7: negro o blanco según el fondo). */
export function aciDe(hex: string): number {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  if (!Number.isFinite(n)) return 7;
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  if (Math.max(r, g, b) < 70) return 7;
  let mejor = 7;
  let d = Infinity;
  for (const [aci, R, G, B] of ACI) {
    const dd = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2;
    if (dd < d) {
      d = dd;
      mejor = aci;
    }
  }
  return mejor;
}

// ---- Escritura ----

const num = (x: number): string => {
  const r = Math.round(x * 1e6) / 1e6;
  return Object.is(r, -0) ? '0' : String(r);
};
const grados = (rad: number): number => {
  const g = (rad * 180) / Math.PI;
  return ((g % 360) + 360) % 360;
};

/** Nombre de capa válido en R12: mayúsculas, dígitos, $, - y _, hasta 31 caracteres. */
export function nombreCapaDxf(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9$_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (limpio || 'CAPA').slice(0, 31);
}

/** Arma el texto de un DXF de a pares código / valor (también lo usa el unifilar). */
export class Escritor {
  private lineas: string[] = [];
  par(codigo: number, valor: string | number): void {
    this.lineas.push(String(codigo), typeof valor === 'number' ? num(valor) : valor);
  }
  punto(base: number, p: Punto2): void {
    this.par(base, p[0]);
    this.par(base + 10, p[1]);
    this.par(base + 20, 0);
  }
  texto(): string {
    return this.lineas.length === 0 ? '' : `${this.lineas.join('\r\n')}\r\n`;
  }
}

/** Primitivas en coordenadas del bloque (o ya ubicadas) como entidades DXF. */
function escribirPrimitivas(w: Escritor, prims: readonly Primitiva[], capa: string): void {
  for (const q of prims) {
    if (q.tipo === 'linea') {
      w.par(0, 'LINE');
      w.par(8, capa);
      w.punto(10, q.a);
      w.punto(11, q.b);
    } else if (q.tipo === 'circulo') {
      w.par(0, 'CIRCLE');
      w.par(8, capa);
      w.punto(10, q.c);
      w.par(40, q.r);
    } else if (q.tipo === 'arco') {
      w.par(0, 'ARC');
      w.par(8, capa);
      w.punto(10, q.c);
      w.par(40, q.r);
      w.par(50, grados(q.inicio));
      w.par(51, grados(q.fin));
    } else if (q.relleno && q.puntos.length >= 3) {
      // Relleno: SOLID de 3 o 4 vértices (en R12 el orden es 1, 2, 4, 3).
      const [a, b, c, d] = q.puntos as Punto2[];
      w.par(0, 'SOLID');
      w.par(8, capa);
      w.punto(10, a as Punto2);
      w.punto(11, b as Punto2);
      w.punto(12, (d ?? c) as Punto2);
      w.punto(13, c as Punto2);
    } else {
      polilinea(w, q.puntos, true, capa);
    }
  }
}

export function polilinea(w: Escritor, puntos: readonly Punto2[], cerrada: boolean, capa: string): void {
  w.par(0, 'POLYLINE');
  w.par(8, capa);
  w.par(66, 1);
  w.par(70, cerrada ? 1 : 0);
  w.punto(10, [0, 0]);
  for (const p of puntos) {
    w.par(0, 'VERTEX');
    w.par(8, capa);
    w.punto(10, p);
  }
  w.par(0, 'SEQEND');
  w.par(8, capa);
}

export function linea(w: Escritor, a: Punto2, b: Punto2, capa: string): void {
  w.par(0, 'LINE');
  w.par(8, capa);
  w.punto(10, a);
  w.punto(11, b);
}

function texto(w: Escritor, pos: Punto2, contenido: string, altura: number, rot: number, centrado: boolean, capa: string): void {
  w.par(0, 'TEXT');
  w.par(8, capa);
  w.punto(10, pos);
  w.par(40, altura);
  w.par(1, contenido.replace(/[\r\n]+/g, ' '));
  if (rot !== 0) w.par(50, grados(rot));
  if (centrado) {
    w.par(72, 1);
    w.punto(11, pos);
  }
}

function entidadDibujo(w: Escritor, e: EntidadPlanta, capa: string): void {
  switch (e.tipo) {
    case 'linea':
      linea(w, e.a, e.b, capa);
      break;
    case 'polilinea':
      polilinea(w, e.puntos, e.cerrada, capa);
      break;
    case 'arco':
      escribirPrimitivas(w, [{ tipo: 'arco', c: e.centro, r: e.radio, inicio: e.inicio, fin: e.fin }], capa);
      break;
    case 'circulo':
      escribirPrimitivas(w, [{ tipo: 'circulo', c: e.centro, r: e.radio }], capa);
      break;
    case 'texto':
      texto(w, e.pos, e.texto, e.altura, e.rotacion, false, capa);
      break;
    case 'muro':
      polilinea(w, esquinasMuro(e.a, e.b, e.espesor), true, capa);
      break;
    case 'cota': {
      const g = geometriaCota(e);
      for (let i = 0; i < g.segmentos.length; i += 4) {
        linea(w, [g.segmentos[i] as number, g.segmentos[i + 1] as number], [g.segmentos[i + 2] as number, g.segmentos[i + 3] as number], capa);
      }
      texto(w, g.texto.pos, g.texto.texto, g.texto.altura, g.texto.rotacion, true, capa);
      break;
    }
    case 'sombreado':
      // R12 no tiene HATCH: van sus contornos, en la misma capa.
      for (const c of e.contornos) polilinea(w, c, true, capa);
      break;
  }
}

export const NOMBRE_BLOQUE: Record<TipoSimboloPlanta, string> = {
  tablero: 'TC_TABLERO',
  luz: 'TC_LUZ',
  toma: 'TC_TOMA',
  llave_1: 'TC_LLAVE_1',
  llave_2: 'TC_LLAVE_2',
  llave_combinada: 'TC_LLAVE_COMB',
  caja_paso: 'TC_CAJA_PASO',
};

/** Patrón del discontinuo en metros: el del estado (en mm de papel) a escala 1:50. */
const PATRON_ESCALA = 50 / 1000;

interface CapaElectrica {
  nombre: string;
  aci: number;
  discontinua: boolean;
}

/**
 * DXF de la planta completa: el dibujo, los símbolos y los trazados de todos
 * los estados (cada estado en su capa). `refs`: referencia de cada circuito
 * (C1, TS1-C2…), la misma que en el unifilar.
 */
export function plantaADxf(p: Proyecto, refs: ReadonlyMap<Id, string>): string {
  const pl = p.planta;
  const tam = pl.tamanoSimbolosM;
  const colores = coloresCircuitos(p);
  const nombreTablero = new Map(p.tableros.map((t) => [t.id, t.nombre]));

  // Capas del dibujo.
  const capasDibujo = new Map<Id, { nombre: string; aci: number; visible: boolean }>();
  const usados = new Set<string>(['0']);
  const libre = (base: string) => {
    let n = nombreCapaDxf(base);
    for (let i = 2; usados.has(n); i++) n = `${nombreCapaDxf(base).slice(0, 27)}_${i}`;
    usados.add(n);
    return n;
  };
  for (const c of pl.capas) capasDibujo.set(c.id, { nombre: libre(c.nombre), aci: aciDe(c.color), visible: c.visible });

  // Capas eléctricas: una por (circuito o grupo) y estado.
  const capasElec = new Map<string, CapaElectrica>();
  const capaElectrica = (base: string, estado: Estado, aciCircuito: number): string => {
    const nombre = nombreCapaDxf(capaDxf(base, estado));
    if (!capasElec.has(nombre)) {
      const e = estiloPlano(estado);
      usados.add(nombre);
      capasElec.set(nombre, { nombre, aci: e.color ? aciDe(e.color) : aciCircuito, discontinua: e.linea === 'discontinua' });
    }
    return nombre;
  };
  const capaDeCircuito = (circuitoId: Id | undefined, estado: Estado): string => {
    const ref = circuitoId ? refs.get(circuitoId) : undefined;
    if (!circuitoId || !ref) return capaElectrica('SIN-CIRCUITO', estado, 7);
    return capaElectrica(ref, estado, colores.get(circuitoId)?.aci ?? 7);
  };

  // Primero se resuelven las capas (para la tabla), después se escriben las entidades.
  const ent = new Escritor();
  for (const e of pl.entidades) {
    const c = capasDibujo.get(e.capaId);
    entidadDibujo(ent, e, c?.nombre ?? '0');
  }
  for (const t of pl.trazados) {
    const capa = capaDeCircuito(t.circuitoId, t.estado);
    polilinea(ent, t.puntos, false, capa);
    if (estiloPlano(t.estado).tachado === 'cruces') {
      for (let i = 1; i < t.puntos.length; i++) {
        const a = t.puntos[i - 1] as Punto2;
        const b = t.puntos[i] as Punto2;
        const m: Punto2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const k = tam * 0.3;
        linea(ent, [m[0] - k, m[1] - k], [m[0] + k, m[1] + k], capa);
        linea(ent, [m[0] - k, m[1] + k], [m[0] + k, m[1] - k], capa);
      }
    }
  }
  const usadosBloques = new Set<TipoSimboloPlanta>();
  for (const s of pl.simbolos) {
    const capa = s.tipo === 'tablero' ? capaElectrica('TABLEROS', s.estado, 7) : capaDeCircuito(s.circuitoId, s.estado);
    usadosBloques.add(s.tipo);
    ent.par(0, 'INSERT');
    ent.par(8, capa);
    ent.par(2, NOMBRE_BLOQUE[s.tipo]);
    ent.punto(10, s.pos);
    ent.par(41, tam);
    ent.par(42, tam);
    ent.par(43, tam);
    if (s.rot !== 0) ent.par(50, grados(s.rot));
    const rotulo = s.tipo === 'tablero' ? (s.tableroId ? nombreTablero.get(s.tableroId) : undefined) : s.circuitoId ? refs.get(s.circuitoId) : undefined;
    if (rotulo) texto(ent, posRotulo(s, tam), rotulo, tam * 0.4, 0, false, capa);
    if (estiloPlano(s.estado).tachado === 'cruces') {
      const k = tam * 0.6;
      linea(ent, [s.pos[0] - k, s.pos[1] - k], [s.pos[0] + k, s.pos[1] + k], capa);
      linea(ent, [s.pos[0] - k, s.pos[1] + k], [s.pos[0] + k, s.pos[1] - k], capa);
    }
  }

  // Extensión del dibujo.
  const pseudo: EntidadPlanta[] = [
    ...pl.entidades,
    ...pl.trazados.map((t): EntidadPlanta => ({ id: t.id, capaId: '', tipo: 'polilinea', puntos: t.puntos, cerrada: false })),
    ...pl.simbolos.map((s): EntidadPlanta => ({ id: s.id, capaId: '', tipo: 'circulo', centro: s.pos, radio: tam })),
  ];
  const caja: Caja = pseudo.length > 0 ? cajaDeTodas(pseudo) : { minX: 0, minY: 0, maxX: 10, maxY: 10 };

  const w = new Escritor();
  // Encabezado.
  w.par(0, 'SECTION');
  w.par(2, 'HEADER');
  w.par(9, '$ACADVER');
  w.par(1, 'AC1009');
  w.par(9, '$DWGCODEPAGE');
  w.par(3, 'ANSI_1252');
  w.par(9, '$INSUNITS');
  w.par(70, 6);
  w.par(9, '$EXTMIN');
  w.punto(10, [caja.minX, caja.minY]);
  w.par(9, '$EXTMAX');
  w.punto(10, [caja.maxX, caja.maxY]);
  w.par(9, '$LTSCALE');
  w.par(40, 1);
  w.par(0, 'ENDSEC');

  // Tablas: tipos de línea, capas y estilo de texto.
  const patron = estiloPlano('existente').patronMm.map((x) => x * PATRON_ESCALA);
  const patronValido = patron.length >= 2 ? patron : [0.15, 0.075];
  w.par(0, 'SECTION');
  w.par(2, 'TABLES');
  w.par(0, 'TABLE');
  w.par(2, 'LTYPE');
  w.par(70, 2);
  w.par(0, 'LTYPE');
  w.par(2, 'CONTINUOUS');
  w.par(70, 0);
  w.par(3, 'Continua');
  w.par(72, 65);
  w.par(73, 0);
  w.par(40, 0);
  w.par(0, 'LTYPE');
  w.par(2, 'DASHED');
  w.par(70, 0);
  w.par(3, 'Discontinua');
  w.par(72, 65);
  w.par(73, patronValido.length);
  w.par(40, patronValido.reduce((s, x) => s + x, 0));
  patronValido.forEach((x, i) => w.par(49, i % 2 === 0 ? x : -x));
  w.par(0, 'ENDTAB');

  const todas = [
    { nombre: '0', aci: 7, visible: true, tipoLinea: 'CONTINUOUS' },
    ...[...capasDibujo.values()].map((c) => ({ nombre: c.nombre, aci: c.aci, visible: c.visible, tipoLinea: 'CONTINUOUS' })),
    ...[...capasElec.values()].map((c) => ({ nombre: c.nombre, aci: c.aci, visible: true, tipoLinea: c.discontinua ? 'DASHED' : 'CONTINUOUS' })),
  ];
  w.par(0, 'TABLE');
  w.par(2, 'LAYER');
  w.par(70, todas.length);
  for (const c of todas) {
    w.par(0, 'LAYER');
    w.par(2, c.nombre);
    w.par(70, 0);
    // Color negativo = capa apagada.
    w.par(62, c.visible ? c.aci : -c.aci);
    w.par(6, c.tipoLinea);
  }
  w.par(0, 'ENDTAB');

  w.par(0, 'TABLE');
  w.par(2, 'STYLE');
  w.par(70, 1);
  w.par(0, 'STYLE');
  w.par(2, 'STANDARD');
  w.par(70, 0);
  w.par(40, 0);
  w.par(41, 1);
  w.par(50, 0);
  w.par(71, 0);
  w.par(42, 0.2);
  w.par(3, 'txt');
  w.par(4, '');
  w.par(0, 'ENDTAB');
  w.par(0, 'ENDSEC');

  // Bloques de los símbolos (en la capa 0: toman el color de la capa del INSERT).
  w.par(0, 'SECTION');
  w.par(2, 'BLOCKS');
  for (const tipo of TIPOS_SIMBOLO) {
    if (!usadosBloques.has(tipo)) continue;
    w.par(0, 'BLOCK');
    w.par(8, '0');
    w.par(2, NOMBRE_BLOQUE[tipo]);
    w.par(70, 0);
    w.punto(10, [0, 0]);
    w.par(3, NOMBRE_BLOQUE[tipo]);
    escribirPrimitivas(w, primitivasLocales(tipo), '0');
    w.par(0, 'ENDBLK');
    w.par(8, '0');
  }
  w.par(0, 'ENDSEC');

  w.par(0, 'SECTION');
  w.par(2, 'ENTITIES');
  const fin = new Escritor();
  fin.par(0, 'ENDSEC');
  fin.par(0, 'EOF');
  return w.texto() + ent.texto() + fin.texto();
}

// ---- Codificación ----

/** Caracteres de Windows-1252 entre 0x80 y 0x9F (el resto de 0xA0–0xFF coincide con Latin-1). */
const CP1252_ALTOS: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/**
 * El DXF R12 va en Windows-1252 ($DWGCODEPAGE ANSI_1252). Lo que no entra en
 * esa página se escribe como \U+XXXX, que los programas CAD entienden.
 */
export function codificarDxf(texto: string): Uint8Array {
  const bytes: number[] = [];
  for (const ch of texto) {
    const c = ch.codePointAt(0) as number;
    if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) bytes.push(c);
    else if (CP1252_ALTOS[c] !== undefined) bytes.push(CP1252_ALTOS[c] as number);
    else for (const b of `\\U+${c.toString(16).toUpperCase().padStart(4, '0')}`) bytes.push(b.charCodeAt(0));
  }
  return new Uint8Array(bytes);
}
