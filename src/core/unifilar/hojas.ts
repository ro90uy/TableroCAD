/**
 * Hojas del unifilar en SVG (docs/01 §3): una por tablero y, si hay
 * seccionales, el esquema general de distribución. Cada hoja lleva el
 * diagrama (escalado para entrar), el cuadro de cargas, la leyenda de estados
 * y símbolos, y el rótulo. Medidas en mm sobre A3 o A4 apaisado.
 */
import { CATALOGO } from '../catalogo/catalogo.ts';
import type { Catalogo } from '../catalogo/tipos.ts';
import type { ResultadoCircuito, ResultadoProyecto } from '../calc/tipos.ts';
import { etiquetaEstado, letraEstado as letraDeEstado } from '../estilos/estado.ts';
import type { Destino, Estado, Fase, Id, Proyecto } from '../model/tipos.ts';
import { construirArbol } from '../topologia/distribucion.ts';
import {
  estructuraDistribucion,
  estructuraTablero,
  type AparatoUnifilar,
  type DpsUnifilar,
  type EstructuraDistribucion,
  type EstructuraTablero,
  type NodoDistribucion,
  type SalidaUnifilar,
} from './estructura.ts';
import {
  anchoTexto,
  fmtNum,
  fmtW,
  GRIS,
  grupo,
  letraEstado,
  linea,
  MEDIO_SIMBOLO as MED,
  polos,
  recortar,
  rect,
  simboloAparato,
  simboloDps,
  tachado,
  texto,
  tierra,
  TRAZO_ENVOLVENTE,
  TRAZO_FINO,
  TRAZO_GRILLA,
  trazoDe,
  type TipoSimbolo,
  type Trazo,
} from './svg.ts';

export type FormatoHoja = 'A3' | 'A4';
export const FORMATOS: Record<FormatoHoja, { ancho: number; alto: number; lateral: number }> = {
  A3: { ancho: 420, alto: 297, lateral: 118 },
  A4: { ancho: 297, alto: 210, lateral: 100 },
};

export interface OpcionesUnifilar {
  formato: FormatoHoja;
  /** Rotular cada elemento con E, N o R (impresión en blanco y negro). */
  letrasEstado: boolean;
  /** Nota en el rótulo (por ejemplo, que las tablas del RBT están a verificar). */
  notaNorma?: string;
}

export interface HojaUnifilar {
  id: string;
  titulo: string;
  svg: string;
  anchoMm: number;
  altoMm: number;
}

export interface Dibujo {
  svg: string;
  ancho: number;
  alto: number;
}

const NOMBRE_FASE: Record<Fase, string> = { L1: 'R', L2: 'S', L3: 'T' };
const DESTINO: Record<Destino, string> = { vivienda: 'Vivienda', comercio: 'Comercio u oficina', industria: 'Industria', otro: 'Otro' };

// ---- Textos de una salida ----

function textoAparato(a: AparatoUnifilar): string {
  const inA = a.inA === null ? '?' : fmtNum(a.inA);
  switch (a.tipo) {
    case 'termica':
      return `${a.curva ?? ''}${inA}`;
    case 'diferencial':
      return `${inA} A ${a.idnMa === null ? '? mA' : `${fmtNum(a.idnMa)} mA`}${a.claseDif ? ` ${a.claseDif}` : ''}`;
    case 'protector_tension':
      return `${inA} A U< U>`;
    default:
      return `${inA} A`;
  }
}

function textoFases(f: readonly Fase[]): string {
  if (f.length === 3) return 'RST';
  return f.map((x) => NOMBRE_FASE[x]).join('-') || '—';
}

/** "2×2,5+T2,5", "4×6+T6", "3×10+N6+T10": conductores activos y PE. */
export function textoConductor(fases: readonly Fase[], r: ResultadoCircuito | undefined): string {
  if (!r || r.seccion === null) return '—';
  const s = fmtNum(r.seccion);
  const nF = fases.length;
  let activos: string;
  if (r.seccionNeutro === null) activos = `${nF}×${s}`;
  else if (Math.abs(r.seccionNeutro - r.seccion) < 1e-9) activos = `${nF + 1}×${s}`;
  else activos = `${nF}×${s}+N${fmtNum(r.seccionNeutro)}`;
  return r.seccionPE === null ? activos : `${activos}+T${fmtNum(r.seccionPE)}`;
}

function textoCaida(r: ResultadoCircuito | undefined): string {
  if (!r) return '—';
  return r.duAcumuladaPct === null ? 's/d' : fmtNum(r.duAcumuladaPct, 2);
}

function potenciaDe(s: SalidaUnifilar): number | null {
  return s.tipo === 'alimentador' ? (s.resultado?.potenciaCalculoW ?? null) : s.potenciaW;
}

function tipoSimbolo(a: AparatoUnifilar): TipoSimbolo {
  if (a.tipo === 'protector_tension') return 'tension';
  return a.tipo === 'general' ? 'general' : a.tipo === 'diferencial' ? 'diferencial' : 'termica';
}

function textoDps(d: DpsUnifilar): string {
  return `T${d.tipoDps ?? '?'}${d.imaxKa !== null ? ` ${fmtNum(d.imaxKa)} kA` : ''}`;
}

// ---- Hoja de un tablero ----

const COL = 20;
const NIVEL = 30;
const CAB = 52;
const IZQ = 30;
const FILAS: { titulo: string; alto: number }[] = [
  { titulo: 'Circuito', alto: 36 },
  { titulo: 'Potencia (W)', alto: 5 },
  { titulo: 'Fase', alto: 5 },
  { titulo: 'Protección', alto: 5 },
  { titulo: 'Conductor (mm²)', alto: 5 },
  { titulo: 'Caída total (%)', alto: 5 },
];

interface Columna {
  x: number;
  salida?: SalidaUnifilar;
  /** Protector de sobretensiones: columna con el descargador a tierra. */
  dps?: DpsUnifilar;
  aparato?: AparatoUnifilar;
  reserva?: boolean;
  suelta?: boolean;
}

function dibujarTablero(e: EstructuraTablero, hojaDe: ReadonlyMap<Id, number>, op: OpcionesUnifilar): Dibujo & { simbolos: Set<TipoSimbolo> } {
  const partes: string[] = [];
  const simbolos = new Set<TipoSimbolo>();
  const profundidad = (a: AparatoUnifilar): number => 1 + Math.max(0, ...a.hijos.map(profundidad));
  const prof = Math.max(1, ...e.raices.map(profundidad));
  const Y0 = CAB + 16;
  const ySal = Y0 + (prof - 1) * NIVEL + MED + 14;
  const columnas: Columna[] = [];
  const colX = (i: number) => IZQ + COL * i + COL / 2;
  const letra = (estado: Estado) => letraDeEstado(estado);

  const aparato = (a: AparatoUnifilar, nivel: number): number => {
    const yc = Y0 + nivel * NIVEL;
    const t = trazoDe(a.estado);
    const inicio = columnas.length;
    const destinos: { x: number; y: number; t: Trazo }[] = [];
    for (const h of a.hijos) destinos.push({ x: aparato(h, nivel + 1), y: Y0 + (nivel + 1) * NIVEL - MED, t: trazoDe(h.estado) });
    for (const s of a.salidas) {
      const x = colX(columnas.length);
      columnas.push({ x, salida: s, aparato: a });
      destinos.push({ x, y: ySal, t: trazoDe(s.estado) });
    }
    for (const dp of a.dps) {
      const x = colX(columnas.length);
      columnas.push({ x, dps: dp, aparato: a });
      destinos.push({ x, y: ySal, t: trazoDe(dp.estado) });
    }
    const reserva = columnas.length === inicio;
    if (reserva) columnas.push({ x: colX(inicio), aparato: a, reserva: true });
    const x = (colX(inicio) + colX(columnas.length - 1)) / 2;

    const tipo = tipoSimbolo(a);
    simbolos.add(tipo);
    partes.push(simboloAparato(tipo, x, yc, t));
    partes.push(texto(x + 3.4, yc - 2.4, a.ref, { tam: 2.4, negrita: true }));
    partes.push(texto(x + 3.4, yc + 0.6, textoAparato(a), { tam: 2 }));
    if (a.icnA !== null) partes.push(texto(x + 3.4, yc + 3.2, `${fmtNum(a.icnA / 1000)} kA`, { tam: 2 }));
    if (op.letrasEstado) partes.push(letraEstado(x - 5.6, yc - 4.5, letra(a.estado)));

    const ySalida = yc + MED;
    if (reserva) {
      partes.push(linea(x, ySalida, x, ySalida + 5, t), polos(x, ySalida + 2.4, a.polos, t));
    } else if (destinos.length === 1 && destinos[0] && Math.abs(destinos[0].x - x) < 0.01) {
      partes.push(linea(x, ySalida, x, ySalida + 4, t), linea(x, ySalida + 4, x, destinos[0].y, destinos[0].t), polos(x, ySalida + 2.4, a.polos, t));
    } else {
      const yBus = ySalida + 4.5;
      const xs = destinos.map((d) => d.x);
      partes.push(linea(x, ySalida, x, yBus, t), polos(x, ySalida + 2.4, a.polos, t));
      partes.push(linea(Math.min(...xs, x), yBus, Math.max(...xs, x), yBus, t));
      for (const d of destinos) partes.push(linea(d.x, yBus, d.x, d.y, d.t));
    }
    return x;
  };

  const raices = e.raices.map((a) => ({ x: aparato(a, 0), estado: a.estado }));
  if (e.sinProteccion.length > 0) {
    if (columnas.length > 0) columnas.push({ x: colX(columnas.length) }); // separación
    for (const s of e.sinProteccion) {
      const x = colX(columnas.length);
      columnas.push({ x, salida: s, suelta: true });
      partes.push(linea(x, Y0 - MED, x, ySal, { ...trazoDe(s.estado), color: GRIS, guiones: '1.2 1' }));
      partes.push(texto(x, Y0 - MED - 1.5, 'Sin protección', { tam: 1.8, ancla: 'middle', color: '#b3261e' }));
    }
  }
  for (const dp of e.dpsSueltos) {
    const x = colX(columnas.length);
    columnas.push({ x, dps: dp, suelta: true });
    partes.push(linea(x, Y0 - MED, x, ySal, { ...trazoDe(dp.estado), color: GRIS, guiones: '1.2 1' }));
    partes.push(texto(x, Y0 - MED - 1.5, 'Sin conectar', { tam: 1.8, ancla: 'middle', color: '#b3261e' }));
  }
  const nCols = Math.max(1, columnas.length);
  const derecha = IZQ + nCols * COL;

  // Entrada: barra si hay varios aparatos de cabecera.
  const tTablero = trazoDe(e.estado);
  let xEntrada = colX(0);
  if (raices.length === 1 && raices[0]) {
    xEntrada = raices[0].x;
    partes.push(linea(xEntrada, CAB, xEntrada, Y0 - MED, trazoDe(raices[0].estado)));
  } else if (raices.length > 1) {
    const primera = raices[0]?.x ?? colX(0);
    const ultima = raices.at(-1)?.x ?? primera;
    xEntrada = (primera + ultima) / 2;
    const yBus = CAB + 5;
    partes.push(linea(xEntrada, CAB, xEntrada, yBus, tTablero), linea(primera, yBus, ultima, yBus, { ...tTablero, ancho: tTablero.ancho * 1.6 }));
    for (const r of raices) partes.push(linea(r.x, yBus, r.x, Y0 - MED, trazoDe(r.estado)));
  } else {
    partes.push(texto(xEntrada, Y0, 'Sin aparatos de maniobra', { tam: 2.2, ancla: 'middle', color: GRIS }));
  }

  // Origen: ICP y línea general, o el alimentador que viene de otro tablero.
  const o = e.origen;
  let anchoOrigen: number;
  if (o.tipo === 'icp') {
    simbolos.add('icp');
    partes.push(texto(xEntrada, 3.5, 'Desde el medidor (UTE)', { tam: 2, ancla: 'middle' }));
    partes.push(linea(xEntrada, 5, xEntrada, 9, TRAZO_FINO));
    partes.push(rect(xEntrada - 11, 9, 22, 21, { ...TRAZO_FINO, color: GRIS, guiones: '1.5 1' }));
    partes.push(simboloAparato('icp', xEntrada, 19.5, TRAZO_FINO));
    partes.push(texto(xEntrada + 3.4, 17.3, 'ICP', { tam: 2.4, negrita: true }));
    partes.push(texto(xEntrada + 3.4, 20.2, o.inIcpA === null ? 'In sin cargar' : `${fmtNum(o.inIcpA)} A`, { tam: 2 }));
    partes.push(texto(xEntrada - 10.4, 29, 'Enlace (UTE)', { tam: 1.6, color: GRIS }));
    if (o.linea) {
      const l = o.linea;
      partes.push(linea(xEntrada, 30, xEntrada, CAB, trazoDe(l.estado)));
      const lineas = [
        'Línea general',
        `${textoConductor(l.fases, l.resultado)}${l.longitudM !== null ? ` · ${fmtNum(l.longitudM)} m` : ''}`,
        `caída ${l.resultado?.duTramoPct == null ? 's/d' : `${fmtNum(l.resultado.duTramoPct, 2)} %`}`,
      ];
      lineas.forEach((t, i) => partes.push(texto(xEntrada + 2, 35.5 + i * 3.2, t, { tam: 2.1, negrita: i === 0 })));
      if (op.letrasEstado) partes.push(letraEstado(xEntrada - 3.5, 40, letra(l.estado)));
      anchoOrigen = Math.max(...lineas.map((t) => anchoTexto(t, 2.1))) + 4;
    } else {
      partes.push(linea(xEntrada, 30, xEntrada, CAB, { ...TRAZO_FINO, color: '#b3261e', guiones: '1.2 1' }));
      partes.push(texto(xEntrada + 2, 40, 'Línea general sin modelar', { tam: 2.1, color: '#b3261e' }));
      anchoOrigen = 45;
    }
  } else if (o.tipo === 'alimentado') {
    const viene = `Viene de ${o.desdeNombre}${o.ref ? `, salida ${o.ref}` : ''}${hojaDe.get(o.desdeTableroId) ? ` (hoja ${hojaDe.get(o.desdeTableroId)})` : ''}`;
    partes.push(texto(xEntrada, 4, viene, { tam: 2.2, ancla: 'middle' }));
    const a = o.alimentador;
    partes.push(linea(xEntrada, 6, xEntrada, CAB, a ? trazoDe(a.estado) : TRAZO_FINO));
    const lineas = [
      'Alimentador',
      a ? `${textoConductor(a.fases, a.resultado)}${a.longitudM !== null ? ` · ${fmtNum(a.longitudM)} m` : ''}` : '—',
      `caída acumulada ${a?.resultado?.duAcumuladaPct == null ? 's/d' : `${fmtNum(a.resultado.duAcumuladaPct, 2)} %`}`,
    ];
    lineas.forEach((t, i) => partes.push(texto(xEntrada + 2, 22 + i * 3.2, t, { tam: 2.1, negrita: i === 0 })));
    anchoOrigen = Math.max(anchoTexto(viene, 2.2) / 2, ...lineas.map((t) => anchoTexto(t, 2.1))) + 4;
  } else {
    partes.push(texto(xEntrada, 20, 'Sin alimentación vinculada', { tam: 2.2, ancla: 'middle', color: '#b3261e' }));
    partes.push(linea(xEntrada, 24, xEntrada, CAB, { ...TRAZO_FINO, color: GRIS, guiones: '1.2 1' }));
    anchoOrigen = 30;
  }

  // Envolvente del tablero, título y borne de tierra.
  partes.push(rect(IZQ - 3, CAB, derecha - IZQ + 6, ySal - 5 - CAB, TRAZO_ENVOLVENTE));
  partes.push(texto(IZQ - 3, CAB - 1.6, `${e.nombre} · ${e.tipoTablero === 'general' ? 'Tablero general' : 'Tablero seccional'}`, { tam: 3, negrita: true }));
  if (e.estado !== 'nuevo' || op.letrasEstado) partes.push(texto(derecha + 3, CAB - 1.6, etiquetaEstado(e.estado), { tam: 2, ancla: 'end', color: GRIS }));
  let anchoPE = 0;
  if (e.tieneBorneTierra) {
    const xp = derecha + 10;
    partes.push(texto(xp, CAB + 6, 'PE', { tam: 2.2, ancla: 'middle', negrita: true }));
    partes.push(linea(xp - 3, CAB + 8, xp + 3, CAB + 8, { ...tTablero, ancho: Math.max(0.6, tTablero.ancho * 1.6), guiones: null }));
    partes.push(tierra(xp, CAB + 8, tTablero));
    if (e.tipoTablero === 'general') partes.push(texto(xp, CAB + 17, 'Puesta a tierra', { tam: 1.8, ancla: 'middle' }));
    anchoPE = 18;
  }

  // Tabla de salidas.
  const altoTabla = FILAS.reduce((s, f) => s + f.alto, 0);
  let y = ySal;
  for (const f of FILAS) {
    partes.push(linea(0, y, derecha, y, TRAZO_GRILLA));
    partes.push(texto(0.5, y + (f.alto === 5 ? 3.6 : f.alto / 2 + 1), f.titulo, { tam: 2, negrita: true }));
    y += f.alto;
  }
  partes.push(linea(0, y, derecha, y, TRAZO_GRILLA));
  for (let i = 0; i <= nCols; i++) partes.push(linea(IZQ + i * COL, ySal, IZQ + i * COL, ySal + altoTabla, TRAZO_GRILLA));
  for (const c of columnas) {
    if (c.dps) {
      // Descargador a tierra arriba de la celda; abajo, su referencia y sus datos.
      const dp = c.dps;
      const t = trazoDe(dp.estado);
      simbolos.add('dps');
      partes.push(simboloDps(c.x, ySal, t, 15));
      partes.push(texto(c.x + 0.8, ySal + FILAS[0]!.alto - 1.5, recortar(dp.ref, FILAS[0]!.alto - 18, 2.1), { tam: 2.1, rot: -90 }));
      if (op.letrasEstado) partes.push(letraEstado(c.x + 6, ySal + 2.5, letra(dp.estado)));
      let fy = ySal + FILAS[0]!.alto;
      const valores = ['—', dp.polos === 2 ? 'F+N' : `${dp.polos - 1}F+N`, textoDps(dp), '—', '—'];
      valores.forEach((v, i) => {
        partes.push(texto(c.x, fy + 3.6, recortar(v, COL - 1.5, 2), { tam: 2, ancla: 'middle' }));
        fy += FILAS[i + 1]!.alto;
      });
      continue;
    }
    if (!c.salida && !c.reserva) continue;
    const s = c.salida;
    let fy = ySal;
    const fila = (i: number) => {
      const f = FILAS[i] as { alto: number };
      const yy = fy;
      fy += f.alto;
      return yy;
    };
    const y0 = fila(0);
    if (c.reserva || !s) {
      partes.push(texto(c.x + 0.8, y0 + FILAS[0]!.alto - 1.5, 'Reserva', { tam: 2.1, rot: -90, color: GRIS }));
      continue;
    }
    const nombre = recortar(`C${s.numero} ${s.nombre}`, FILAS[0]!.alto - 3, 2.1);
    partes.push(texto(c.x + 0.8, y0 + FILAS[0]!.alto - 1.5, nombre, { tam: 2.1, rot: -90 }));
    if (s.alimenta) {
      // La salida que alimenta un seccional indica en qué hoja sigue.
      partes.push(texto(c.x + 3.8, y0 + FILAS[0]!.alto - 1.5, `sigue en hoja ${hojaDe.get(s.alimenta.tableroId) ?? '?'}`, { tam: 1.9, rot: -90, color: GRIS }));
    }
    if (op.letrasEstado) partes.push(letraEstado(c.x + 6, y0 + 2.5, letra(s.estado)));
    const pw = potenciaDe(s);
    const valores = [
      pw === null ? '—' : fmtW(pw),
      textoFases(s.fases),
      c.aparato ? textoAparato(c.aparato) : s.resultado?.in != null ? `${fmtNum(s.resultado.in)} A?` : '—',
      textoConductor(s.fases, s.resultado),
      textoCaida(s.resultado),
    ];
    valores.forEach((v, i) => {
      const yy = fila(i + 1);
      partes.push(texto(c.x, yy + 3.6, recortar(v, COL - 1.5, 2), { tam: 2, ancla: 'middle' }));
    });
  }

  const ancho = Math.max(derecha + 6 + anchoPE, xEntrada + anchoOrigen);
  return { svg: partes.join(''), ancho, alto: ySal + altoTabla + 2, simbolos };
}

// ---- Cuadro de cargas ----

function cuadroCargas(e: EstructuraTablero, ancho: number): Dibujo {
  const partes: string[] = [];
  const cols = [
    { t: 'N°', w: 7 },
    { t: 'Circuito', w: 36 },
    { t: 'Fase', w: 9 },
    { t: 'P inst. (W)', w: 15 },
    { t: 'Fd', w: 8 },
    { t: 'P cálc. (W)', w: 15 },
    { t: 'Ib (A)', w: 11 },
    { t: 'S (mm²)', w: 12 },
  ];
  const total = cols.reduce((s, c) => s + c.w, 0);
  const k = ancho / total;
  partes.push(texto(0, 3.5, `Cuadro de cargas · ${e.nombre}`, { tam: 3, negrita: true }));
  let y = 6;
  const fila = (valores: string[], negrita = false) => {
    let x = 0;
    valores.forEach((v, i) => {
      const w = (cols[i]?.w ?? 10) * k;
      partes.push(texto(i === 1 ? x + 0.6 : x + w - 0.6, y + 3, recortar(v, w - 1, 2), { tam: 2, ancla: i === 1 ? 'start' : 'end', negrita }));
      x += w;
    });
    partes.push(linea(0, y + 4.2, ancho, y + 4.2, TRAZO_GRILLA));
    y += 4.2;
  };
  fila(cols.map((c) => c.t), true);
  for (const s of e.salidas) {
    const r = s.resultado;
    fila([
      `C${s.numero}`,
      s.nombre,
      textoFases(s.fases),
      s.tipo === 'alimentador' ? fmtW(r?.potenciaCalculoW ?? 0) : s.potenciaW === null ? '—' : fmtW(s.potenciaW),
      s.tipo === 'alimentador' ? '—' : s.factorDemanda === null ? '—' : fmtNum(s.factorDemanda),
      r?.potenciaCalculoW == null ? '—' : fmtW(r.potenciaCalculoW),
      r?.ib == null ? '—' : fmtNum(r.ib, 1),
      r?.seccion == null ? '—' : fmtNum(r.seccion),
    ]);
  }
  if (e.salidas.length === 0) {
    partes.push(texto(0.6, y + 3, 'Sin circuitos.', { tam: 2, color: GRIS }));
    y += 4.2;
  }
  const r = e.resumen;
  const totales: [string, string][] = [
    ['Potencia instalada', r ? `${fmtW(r.potenciaInstaladaW)} W` : '—'],
    ['Factor de simultaneidad', fmtNum(e.factorSimultaneidad)],
    ['Demanda', r ? `${fmtW(r.demandaW)} W${r.demandaIncompleta ? ' (incompleta)' : ''}` : '—'],
    ['Caída en barras', r?.duAcumuladaPct == null ? 's/d' : `${fmtNum(r.duAcumuladaPct, 2)} %`],
  ];
  if (r?.balance) {
    const c = r.balance.actual.cargasW;
    totales.push(['Carga por fase (W)', `R ${fmtW(c.L1)} · S ${fmtW(c.L2)} · T ${fmtW(c.L3)}`]);
    const d = r.balance.actual.desbalancePct;
    totales.push(['Desequilibrio', `${d === null ? '—' : `${fmtNum(d, 1)} %`} (admitido ${r.balance.admitidoPct === null ? 's/d' : `${fmtNum(r.balance.admitidoPct)} %`})`]);
  }
  y += 2;
  for (const [a, b] of totales) {
    partes.push(texto(0.6, y + 3, a, { tam: 2.1, negrita: true }), texto(ancho - 0.6, y + 3, b, { tam: 2.1, ancla: 'end' }));
    y += 4;
  }
  return { svg: partes.join(''), ancho, alto: y + 1 };
}

// ---- Leyenda de estados y de símbolos ----

const NOMBRE_SIMBOLO: Record<TipoSimbolo, string> = {
  termica: 'Interruptor automático',
  diferencial: 'Interruptor diferencial',
  general: 'Interruptor seccionador',
  icp: 'ICP (UTE)',
  tension: 'Protector de tensión',
  dps: 'Protector de sobretensiones',
};

function leyenda(estados: readonly Estado[], simbolos: ReadonlySet<TipoSimbolo>, ancho: number, letras: boolean): Dibujo {
  const partes: string[] = [texto(0, 3, 'Referencias', { tam: 2.6, negrita: true })];
  let y = 6;
  for (const e of estados) {
    const t = trazoDe(e);
    partes.push(linea(1, y + 1.5, 13, y + 1.5, { ...t, tachar: false }));
    if (t.tachar) partes.push(tachado(7, y + 1.5, 1.6, 1.6, t));
    partes.push(texto(16, y + 2.4, `${etiquetaEstado(e)}${letras ? ` (${letraDeEstado(e)})` : ''}`, { tam: 2.2 }));
    y += 4.5;
  }
  const lista = (['icp', 'general', 'tension', 'diferencial', 'termica', 'dps'] as const).filter((s) => simbolos.has(s));
  if (lista.length > 0) {
    y += 1;
    const w = ancho / lista.length;
    lista.forEach((s, i) => {
      const x = w * i + w / 2;
      partes.push(grupo(simboloAparato(s, 0, 0, TRAZO_FINO), x, y + 5, 0.7));
      partes.push(texto(x, y + 13, NOMBRE_SIMBOLO[s], { tam: 1.8, ancla: 'middle' }));
    });
    y += 15;
  }
  return { svg: partes.join(''), ancho, alto: y };
}

// ---- Rótulo ----

function textoSuministro(p: Proyecto): string {
  const s = p.suministro;
  const it = s.esquemaTierra === 'IT';
  const tension = s.tipo === 'monofasico' ? `${fmtNum(it ? s.tensionFF : s.tensionFN)} V` : it ? `${fmtNum(s.tensionFF)} V` : `${fmtNum(s.tensionFF)}/${fmtNum(s.tensionFN)} V`;
  const pc = s.potenciaContratadaKW !== undefined ? ` · ${fmtNum(s.potenciaContratadaKW)} kW` : '';
  return `${s.tipo === 'trifasico' ? 'Trifásico' : 'Monofásico'} ${tension}${s.esquemaTierra ? ` ${s.esquemaTierra}` : ''}${pc}`;
}

/** Rótulo de las hojas (también lo usa la planta). */
export function rotulo(p: Proyecto, contenido: string, hoja: number, total: number, ancho: number, nota: string | undefined): Dibujo {
  const partes: string[] = [];
  const m = p.meta;
  const celda = (x: number, y: number, w: number, h: number, titulo: string, valor: string, tam = 2.4, negrita = false) => {
    partes.push(rect(x, y, w, h, TRAZO_FINO));
    partes.push(texto(x + 1, y + 2.2, titulo, { tam: 1.6, color: GRIS }));
    partes.push(texto(x + 1, y + h - 1.4, recortar(valor, w - 2, tam), { tam, negrita }));
  };
  const mitad = ancho / 2;
  let y = 0;
  celda(0, y, ancho, 8.5, 'Proyecto', m.nombre, 3.2, true);
  y += 8.5;
  celda(0, y, mitad, 7, 'Cliente', m.cliente ?? '');
  celda(mitad, y, mitad, 7, 'Dirección', m.direccion ?? '');
  y += 7;
  celda(0, y, mitad, 7, 'Autor', m.autor ?? '');
  celda(mitad, y, mitad, 7, 'Fecha', m.fecha);
  y += 7;
  celda(0, y, mitad, 7, 'Destino', m.destino ? DESTINO[m.destino] : 'Sin elegir');
  celda(mitad, y, mitad, 7, 'Suministro', textoSuministro(p), 2.1);
  y += 7;
  celda(0, y, ancho * 0.72, 8, 'Contenido', contenido, 2.6, true);
  celda(ancho * 0.72, y, ancho * 0.28, 8, 'Hoja', `${hoja} de ${total}`, 2.6, true);
  y += 8;
  partes.push(texto(0.5, y + 3, recortar(`TableroCAD · cálculo según el RBT de UTE${nota ? ` · ${nota}` : ''}`, ancho - 1, 1.7), { tam: 1.7, color: GRIS }));
  return { svg: partes.join(''), ancho, alto: y + 4 };
}

// ---- Composición de la hoja ----

function componerHoja(
  op: OpcionesUnifilar,
  p: Proyecto,
  dibujo: Dibujo,
  lateral: Dibujo[],
  contenido: string,
  hoja: number,
  total: number,
): string {
  const { ancho: W, alto: H, lateral: LAT } = FORMATOS[op.formato];
  const M = 10;
  const xLat = W - M - LAT;
  const partes: string[] = [`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`, rect(M, M, W - 2 * M, H - 2 * M, { ...TRAZO_FINO, ancho: 0.5 })];
  partes.push(linea(xLat, M, xLat, H - M, { ...TRAZO_FINO, ancho: 0.35 }));

  // Diagrama, escalado para entrar (se agranda hasta 1,4 si sobra lugar, para que se lea mejor).
  const areaW = xLat - M - 8;
  const areaH = H - 2 * M - 8;
  const escala = Math.min(1.4, areaW / dibujo.ancho, areaH / dibujo.alto);
  partes.push(grupo(dibujo.svg, M + 4, M + 4, escala));

  // Columna derecha: rótulo abajo; arriba el resto, escalado si no entra.
  const anchoLat = LAT - 6;
  const rot = rotulo(p, contenido, hoja, total, anchoLat, op.notaNorma);
  const yRot = H - M - 3 - rot.alto;
  partes.push(grupo(rot.svg, xLat + 3, yRot));
  let y = M + 3;
  const disponible = yRot - 4 - y;
  const altoTotal = lateral.reduce((s, d) => s + d.alto + 4, 0);
  const k = Math.min(1, disponible / Math.max(1, altoTotal));
  for (const d of lateral) {
    partes.push(grupo(d.svg, xLat + 3, y, k));
    y += (d.alto + 4) * k;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">${partes.join('')}</svg>`;
}

// ---- Esquema general de distribución ----

const COLD = 76;
const NIVD = 60;
const CAJA_W = 60;
const CAJA_H = 24;
const CABD = 50;

function dibujarDistribucion(d: EstructuraDistribucion, hojaDe: ReadonlyMap<Id, number>, op: OpcionesUnifilar): Dibujo {
  const partes: string[] = [];
  let cols = 0;
  const colX = (i: number) => COLD * i + COLD / 2;
  const caja = (n: NodoDistribucion, x: number, y: number) => {
    const t = trazoDe(n.estado);
    partes.push(rect(x - CAJA_W / 2, y, CAJA_W, CAJA_H, { ...t, ancho: Math.max(0.35, t.ancho) }));
    if (t.tachar) partes.push(tachado(x, y + CAJA_H / 2, CAJA_W / 2, CAJA_H / 2, t));
    const r = n.resumen;
    const x0 = x - CAJA_W / 2 + 2;
    partes.push(texto(x0, y + 5, recortar(n.nombre, CAJA_W - 22, 3), { tam: 3, negrita: true }));
    const hoja = hojaDe.get(n.tableroId);
    if (hoja) partes.push(texto(x + CAJA_W / 2 - 2, y + 5, `hoja ${hoja}`, { tam: 2, ancla: 'end', color: GRIS }));
    partes.push(texto(x0, y + 10.5, `P instalada ${r ? fmtW(r.potenciaInstaladaW) : '—'} W`, { tam: 2.1 }));
    partes.push(texto(x0, y + 14.5, `Demanda ${r ? fmtW(r.demandaW) : '—'} W`, { tam: 2.1 }));
    partes.push(texto(x0, y + 18.5, `Caída en barras ${r?.duAcumuladaPct == null ? 's/d' : `${fmtNum(r.duAcumuladaPct, 2)} %`}`, { tam: 2.1 }));
    if (op.letrasEstado) partes.push(letraEstado(x + CAJA_W / 2 - 3, y + CAJA_H - 3, letraDeEstado(n.estado)));
  };
  const nodo = (n: NodoDistribucion, nivel: number): number => {
    const inicio = cols;
    const xs = n.hijos.map((h) => ({ h, x: nodo(h, nivel + 1) }));
    if (cols === inicio) cols++;
    const x = (colX(inicio) + colX(cols - 1)) / 2;
    const y = CABD + nivel * NIVD;
    caja(n, x, y);
    if (xs.length > 0) {
      const yBus = y + CAJA_H + 8;
      const t = trazoDe(n.estado);
      partes.push(linea(x, y + CAJA_H, x, yBus, t), linea(Math.min(x, ...xs.map((c) => c.x)), yBus, Math.max(x, ...xs.map((c) => c.x)), yBus, t));
      for (const { h, x: xh } of xs) {
        const a = h.alimentador;
        const ta = a ? trazoDe(a.estado) : TRAZO_FINO;
        const yHijo = CABD + (nivel + 1) * NIVD;
        partes.push(linea(xh, yBus, xh, yHijo, ta));
        if (a) partes.push(polos(xh, yBus + 4, a.fases.length + (a.resultado?.seccionNeutro != null ? 1 : 0), ta));
        const lineas = [
          `${h.refSalida ?? 'salida ?'}${a?.resultado?.in != null ? ` · ${fmtNum(a.resultado.in)} A` : ''}`,
          a ? textoConductor(a.fases, a.resultado) : 'sin alimentador',
          `${a?.longitudM != null ? `${fmtNum(a.longitudM)} m · ` : ''}caída ${a?.resultado?.duAcumuladaPct == null ? 's/d' : `${fmtNum(a.resultado.duAcumuladaPct, 2)} %`}`,
        ];
        lineas.forEach((l, i) => partes.push(texto(xh + 2.5, yBus + 9 + i * 3.4, l, { tam: 2.1, negrita: i === 0 })));
      }
    }
    return x;
  };

  let ancho = COLD;
  let alto = CABD + CAJA_H + 10;
  if (d.raiz) {
    const profundidad = (n: NodoDistribucion): number => 1 + Math.max(0, ...n.hijos.map(profundidad));
    const x = nodo(d.raiz, 0);
    ancho = cols * COLD;
    alto = CABD + (profundidad(d.raiz) - 1) * NIVD + CAJA_H + 6;
    // ICP y línea general.
    partes.push(texto(x, 3.5, 'Desde el medidor (UTE)', { tam: 2, ancla: 'middle' }));
    partes.push(linea(x, 5, x, 9, TRAZO_FINO), rect(x - 11, 9, 22, 21, { ...TRAZO_FINO, color: GRIS, guiones: '1.5 1' }));
    partes.push(simboloAparato('icp', x, 19.5, TRAZO_FINO));
    partes.push(texto(x + 3.4, 17.3, 'ICP', { tam: 2.4, negrita: true }), texto(x + 3.4, 20.2, d.inIcpA === null ? 'In sin cargar' : `${fmtNum(d.inIcpA)} A`, { tam: 2 }));
    const l = d.linea;
    partes.push(linea(x, 30, x, CABD, l ? trazoDe(l.estado) : { ...TRAZO_FINO, color: '#b3261e', guiones: '1.2 1' }));
    const lineas = l
      ? ['Línea general', `${textoConductor(l.fases, l.resultado)}${l.longitudM !== null ? ` · ${fmtNum(l.longitudM)} m` : ''}`, `caída ${l.resultado?.duTramoPct == null ? 's/d' : `${fmtNum(l.resultado.duTramoPct, 2)} %`}`]
      : ['Línea general sin modelar'];
    lineas.forEach((t, i) => partes.push(texto(x + 2, 35.5 + i * 3.2, t, { tam: 2.1, negrita: i === 0 })));
    ancho = Math.max(ancho, x + 50);
  } else {
    partes.push(texto(0, CABD, 'El proyecto no tiene tablero general.', { tam: 2.6, color: '#b3261e' }));
  }
  if (d.sueltos.length > 0) {
    const t = `Sin alimentación vinculada: ${d.sueltos.map((s) => s.nombre).join(', ')}`;
    partes.push(texto(0, alto + 6, t, { tam: 2.4, color: '#b3261e' }));
    alto += 9;
    ancho = Math.max(ancho, anchoTexto(t, 2.4));
  }
  return { svg: partes.join(''), ancho, alto };
}

// ---- Todas las hojas ----

/**
 * Genera las hojas del unifilar. `p` es la vista que se dibuja (Todo, Solo
 * existente o Estado final); `res`, el cálculo del proyecto (estado final).
 */
export function generarUnifilar(p: Proyecto, res: ResultadoProyecto, op: OpcionesUnifilar, catalogo: Catalogo = CATALOGO): HojaUnifilar[] {
  const { arbol } = construirArbol(p);
  const orden = [...arbol.descendente, ...arbol.noConectados];
  const conDistribucion = p.tableros.length > 1;
  const total = orden.length + (conDistribucion ? 1 : 0);
  const hojaDe = new Map<Id, number>(orden.map((id, i) => [id, i + 1 + (conDistribucion ? 1 : 0)]));
  const { ancho, alto } = FORMATOS[op.formato];
  const hojas: HojaUnifilar[] = [];

  if (conDistribucion) {
    const d = estructuraDistribucion(p, res, catalogo);
    const dibujo = dibujarDistribucion(d, hojaDe, op);
    const titulo = 'Esquema general de distribución';
    const ley = leyenda(d.estados, new Set(['icp']), FORMATOS[op.formato].lateral - 6, op.letrasEstado);
    hojas.push({ id: 'distribucion', titulo, svg: componerHoja(op, p, dibujo, [ley], titulo, 1, total), anchoMm: ancho, altoMm: alto });
  }
  for (const id of orden) {
    const e = estructuraTablero(p, id, res, catalogo);
    if (!e) continue;
    const dibujo = dibujarTablero(e, hojaDe, op);
    const lat = FORMATOS[op.formato].lateral - 6;
    const titulo = `Unifilar ${e.nombre}`;
    const svg = componerHoja(op, p, dibujo, [cuadroCargas(e, lat), leyenda(e.estados, dibujo.simbolos, lat, op.letrasEstado)], titulo, hojaDe.get(id) ?? 0, total);
    hojas.push({ id: `tablero:${id}`, titulo, svg, anchoMm: ancho, altoMm: alto });
  }
  return hojas;
}
