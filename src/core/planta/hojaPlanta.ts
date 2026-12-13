/**
 * Hoja de la planta a escala (Fase 6), como SVG en milímetros de papel, para
 * exportar a PDF. A4 o A3 apaisado, con la planta a 1:N, una barra de escala,
 * las referencias (estados, símbolos usados y circuitos con su color, lo que
 * miden y su caída) y el rótulo del unifilar.
 *
 * El dibujo de base va en gris fino; lo eléctrico, con el color del circuito
 * y el estilo de su estado (core/estilos/estado.ts).
 */
import type { ResultadoProyecto } from '../calc/tipos.ts';
import { estiloPlano, leyendaEstados } from '../estilos/estado.ts';
import { filtrarProyecto } from '../model/filtroVista.ts';
import type { Estado, EntidadPlanta, Id, Proyecto, Punto2, TipoSimboloPlanta } from '../model/tipos.ts';
import { FORMATOS, rotulo, type FormatoHoja, type HojaUnifilar } from '../unifilar/hojas.ts';
import { circulo, escapar, FUENTE, GRIS, grupo, linea, NEGRO, recortar, rect, texto, TRAZO_FINO, type Trazo } from '../unifilar/svg.ts';
import { coloresCircuitos } from './electrico.ts';
import { cajaDeTodas, esquinasMuro, segmentosDe, textoDe, type Caja } from './geometria.ts';
import { medirPlanta } from './longitud.ts';
import { NOMBRE_SIMBOLO, posRotulo, primitivasDe, primitivasLocales, type Primitiva } from './simbolos.ts';

/** Escalas que se ofrecen (1:N). */
export const ESCALAS_PLANTA: readonly number[] = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500];

const M = 10;
const SEPARACION = 6;

/** Lugar para el dibujo en la hoja (mm). */
function areaDibujo(formato: FormatoHoja): { x: number; y: number; ancho: number; alto: number } {
  const { ancho: W, alto: H, lateral } = FORMATOS[formato];
  return { x: M + SEPARACION, y: M + SEPARACION, ancho: W - 2 * M - lateral - 2 * SEPARACION, alto: H - 2 * M - 2 * SEPARACION - 10 };
}

/** Caja de todo lo que se dibuja (planta de base y lo eléctrico). */
export function cajaPlanta(p: Proyecto): Caja | null {
  const pl = p.planta;
  const tam = pl.tamanoSimbolosM;
  const capasVisibles = new Set(pl.capas.filter((c) => c.visible).map((c) => c.id));
  const pseudo: EntidadPlanta[] = [
    ...pl.entidades.filter((e) => capasVisibles.has(e.capaId)),
    ...pl.trazados.map((t): EntidadPlanta => ({ id: t.id, capaId: '', tipo: 'polilinea', puntos: t.puntos, cerrada: false })),
    ...pl.simbolos.map((s): EntidadPlanta => ({ id: s.id, capaId: '', tipo: 'circulo', centro: s.pos, radio: tam })),
  ];
  if (pseudo.length === 0) return null;
  return cajaDeTodas(pseudo);
}

/** La escala más grande (1:N con N más chico) en la que entra la planta, o null si no entra en ninguna. */
export function escalaQueEntra(p: Proyecto, formato: FormatoHoja): number | null {
  const c = cajaPlanta(p);
  if (!c) return ESCALAS_PLANTA[2] ?? 50;
  const a = areaDibujo(formato);
  for (const n of ESCALAS_PLANTA) {
    const k = 1000 / n;
    if ((c.maxX - c.minX) * k <= a.ancho && (c.maxY - c.minY) * k <= a.alto) return n;
  }
  return null;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

function trazoEstado(estado: Estado, colorCircuito: string): Trazo {
  const e = estiloPlano(estado);
  return { color: e.color ?? colorCircuito, ancho: e.grosorMm, guiones: e.linea === 'discontinua' && e.patronMm.length > 0 ? e.patronMm.join(' ') : null, tachar: e.tachado === 'cruces' };
}

function atributos(t: Trazo): string {
  return `stroke="${t.color}" stroke-width="${r2(t.ancho)}" fill="none" stroke-linecap="round" stroke-linejoin="round"${t.guiones ? ` stroke-dasharray="${t.guiones}"` : ''}`;
}

/** Primitivas (ya en coordenadas de la hoja) como SVG. */
function svgPrimitivas(prims: readonly Primitiva[], t: Trazo, aHoja: (q: Punto2) => Punto2, k: number): string {
  const tt = { ...t, guiones: null };
  let s = '';
  for (const q of prims) {
    if (q.tipo === 'linea') {
      const a = aHoja(q.a);
      const b = aHoja(q.b);
      s += linea(a[0], a[1], b[0], b[1], tt);
    } else if (q.tipo === 'circulo') {
      const c = aHoja(q.c);
      s += circulo(c[0], c[1], q.r * k, tt);
    } else if (q.tipo === 'arco') {
      // En la hoja la y va hacia abajo: el arco antihorario queda horario (sweep 0).
      const a = aHoja([q.c[0] + q.r * Math.cos(q.inicio), q.c[1] + q.r * Math.sin(q.inicio)]);
      const b = aHoja([q.c[0] + q.r * Math.cos(q.fin), q.c[1] + q.r * Math.sin(q.fin)]);
      let barrido = (q.fin - q.inicio) % (2 * Math.PI);
      if (barrido <= 0) barrido += 2 * Math.PI;
      const grande = barrido > Math.PI ? 1 : 0;
      s += `<path d="M ${r2(a[0])} ${r2(a[1])} A ${r2(q.r * k)} ${r2(q.r * k)} 0 ${grande} 0 ${r2(b[0])} ${r2(b[1])}" ${atributos(tt)}/>`;
    } else {
      const pts = q.puntos.map((x) => aHoja(x).map(r2).join(',')).join(' ');
      s += `<polygon points="${pts}" ${atributos(tt).replace('fill="none"', `fill="${q.relleno ? tt.color : 'none'}"`)}/>`;
    }
  }
  return s;
}

function cruces(c: Punto2, m: number, t: Trazo): string {
  const tt = { ...t, guiones: null, ancho: Math.max(0.25, t.ancho) };
  return linea(c[0] - m, c[1] - m, c[0] + m, c[1] + m, tt) + linea(c[0] - m, c[1] + m, c[0] + m, c[1] - m, tt);
}

export interface OpcionesHojaPlanta {
  formato: FormatoHoja;
  /** N de la escala 1:N. */
  escala: number;
  notaNorma?: string;
}

/**
 * Hoja de la planta. `refs`: referencia de cada circuito como en el unifilar;
 * `res`: el cálculo (para la caída de cada circuito en las referencias).
 */
export function generarHojaPlanta(p: Proyecto, refs: ReadonlyMap<Id, string>, res: ResultadoProyecto | null, op: OpcionesHojaPlanta): HojaUnifilar {
  const { ancho: W, alto: H, lateral: LAT } = FORMATOS[op.formato];
  const a = areaDibujo(op.formato);
  const k = 1000 / op.escala;
  const pl = p.planta;
  const tam = pl.tamanoSimbolosM;
  const caja = cajaPlanta(p) ?? { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  // Centrado en el área.
  const x0 = a.x + (a.ancho - (caja.maxX - caja.minX) * k) / 2;
  const y0 = a.y + (a.alto - (caja.maxY - caja.minY) * k) / 2;
  const aHoja = (q: Punto2): Punto2 => [x0 + (q[0] - caja.minX) * k, y0 + (caja.maxY - q[1]) * k];

  const partes: string[] = [`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`, rect(M, M, W - 2 * M, H - 2 * M, { ...TRAZO_FINO, ancho: 0.5 })];
  const xLat = W - M - LAT;
  partes.push(linea(xLat, M, xLat, H - M, { ...TRAZO_FINO, ancho: 0.35 }));

  // Dibujo de base: gris fino; los muros con un relleno suave.
  const base: Trazo = { color: '#9a9a9a', ancho: 0.18, guiones: null, tachar: false };
  const visibles = new Set(pl.capas.filter((c) => c.visible).map((c) => c.id));
  const dibujo: string[] = [];
  // Los sombreados van debajo de todo: un relleno gris (más suave si era una trama).
  const rellenos: string[] = [];
  for (const e of pl.entidades) {
    if (!visibles.has(e.capaId)) continue;
    if (e.tipo === 'sombreado') {
      const d = e.contornos.map((c) => `M${c.map((q) => aHoja(q).map(r2).join(' ')).join('L')}Z`).join('');
      rellenos.push(`<path d="${d}" fill="${e.solido ? '#d9d9d9' : '#ededed'}" fill-rule="evenodd" stroke="none"/>`);
      continue;
    }
    if (e.tipo === 'muro') {
      const pts = esquinasMuro(e.a, e.b, e.espesor).map((q) => aHoja(q).map(r2).join(',')).join(' ');
      dibujo.push(`<polygon points="${pts}" fill="#e4e4e4" stroke="#9a9a9a" stroke-width="0.18"/>`);
      continue;
    }
    const s = segmentosDe(e);
    if (s.length > 0) {
      let d = '';
      for (let i = 0; i < s.length; i += 4) {
        const p1 = aHoja([s[i] as number, s[i + 1] as number]);
        const p2 = aHoja([s[i + 2] as number, s[i + 3] as number]);
        d += `M${r2(p1[0])} ${r2(p1[1])}L${r2(p2[0])} ${r2(p2[1])}`;
      }
      dibujo.push(`<path d="${d}" ${atributos(base)}/>`);
    }
    const t = textoDe(e);
    if (t && t.altura * k >= 0.8) {
      const q = aHoja(t.pos);
      const rot = (-t.rotacion * 180) / Math.PI;
      dibujo.push(
        `<text x="${r2(q[0])}" y="${r2(q[1])}" font-family="${FUENTE}" font-size="${r2(t.altura * k)}"${t.centrado ? ' text-anchor="middle"' : ''} fill="#8a8a8a"${rot ? ` transform="rotate(${r2(rot)} ${r2(q[0])} ${r2(q[1])})"` : ''}>${escapar(t.texto)}</text>`,
      );
    }
  }

  // Lo eléctrico: trazados, símbolos y rótulos.
  const colores = coloresCircuitos(p);
  const colorDe = (id: Id | undefined) => (id ? colores.get(id)?.hex : undefined) ?? NEGRO;
  for (const t of pl.trazados) {
    const tr = trazoEstado(t.estado, colorDe(t.circuitoId));
    const pts = t.puntos.map((q) => aHoja(q).map(r2).join(',')).join(' ');
    dibujo.push(`<polyline points="${pts}" ${atributos(tr)}/>`);
    if (tr.tachar) {
      for (let i = 1; i < t.puntos.length; i++) {
        const m = aHoja([((t.puntos[i - 1] as Punto2)[0] + (t.puntos[i] as Punto2)[0]) / 2, ((t.puntos[i - 1] as Punto2)[1] + (t.puntos[i] as Punto2)[1]) / 2]);
        dibujo.push(cruces(m, 1.2, tr));
      }
    }
  }
  const nombreTablero = new Map(p.tableros.map((t) => [t.id, t.nombre]));
  const usados = new Set<TipoSimboloPlanta>();
  const altoRotulo = Math.max(1.6, Math.min(3, tam * k * 0.45));
  for (const s of pl.simbolos) {
    usados.add(s.tipo);
    const color = s.tipo === 'tablero' ? NEGRO : colorDe(s.circuitoId);
    const tr = trazoEstado(s.estado, color);
    dibujo.push(svgPrimitivas(primitivasDe(s, tam), { ...tr, ancho: Math.max(0.2, tr.ancho * 0.7) }, aHoja, k));
    if (tr.tachar) dibujo.push(cruces(aHoja(s.pos), Math.max(1.2, tam * k * 0.6), tr));
    const rot = s.tipo === 'tablero' ? (s.tableroId ? nombreTablero.get(s.tableroId) : undefined) : s.circuitoId ? refs.get(s.circuitoId) : undefined;
    if (rot) {
      const q = aHoja(posRotulo(s, tam));
      dibujo.push(texto(q[0], q[1], rot, { tam: altoRotulo, color: tr.color }));
    }
  }
  partes.push(`<g>${rellenos.join('')}${dibujo.join('')}</g>`);

  // Barra de escala: 1, 2 o 5 m (la que mida entre 20 y 60 mm).
  const metros = [1, 2, 5, 10, 20, 50].find((x) => x * k >= 20) ?? 1;
  const xb = a.x;
  const yb = H - M - 7;
  const largo = metros * k;
  partes.push(rect(xb, yb - 1.2, largo / 2, 1.2, TRAZO_FINO, NEGRO) + rect(xb + largo / 2, yb - 1.2, largo / 2, 1.2, TRAZO_FINO));
  partes.push(texto(xb, yb + 3, '0', { tam: 2 }) + texto(xb + largo, yb + 3, `${metros} m`, { tam: 2, ancla: 'middle' }));
  partes.push(texto(xb + largo + 8, yb, `Escala 1:${op.escala}`, { tam: 2.6, negrita: true }));

  // Columna derecha: referencias y rótulo.
  const anchoLat = LAT - 6;
  const lateral: string[] = [];
  let y = 0;
  lateral.push(texto(0, y + 3, 'Referencias', { tam: 2.6, negrita: true }));
  y += 6;
  for (const e of leyendaEstados()) {
    const t = trazoEstado(e.estado, NEGRO);
    lateral.push(linea(1, y + 1.5, 13, y + 1.5, { ...t, tachar: false }));
    if (t.tachar) lateral.push(cruces([7, y + 1.5], 1.4, t));
    lateral.push(texto(16, y + 2.4, e.etiqueta, { tam: 2.2 }));
    y += 4.5;
  }
  if (usados.size > 0) {
    y += 1;
    const lista = [...usados];
    const col = anchoLat / 2;
    lista.forEach((tipo, i) => {
      const cx = (i % 2) * col;
      const cy = y + Math.floor(i / 2) * 7;
      const icono = svgPrimitivas(primitivasLocales(tipo), { ...TRAZO_FINO, ancho: 0.25 }, (q) => [cx + 4 + q[0] * 5, cy + 3 - q[1] * 5], 5);
      lateral.push(icono + texto(cx + 10, cy + 4, NOMBRE_SIMBOLO[tipo], { tam: 2 }));
    });
    y += Math.ceil(lista.length / 2) * 7 + 1;
  }
  // Lo que mide cada circuito en el estado final: lo mismo que usa el cálculo.
  const medidas = medirPlanta(filtrarProyecto(p, 'final'));
  const conTrazo = p.circuitos.filter((c) => p.planta.trazados.some((t) => t.circuitoId === c.id) || p.planta.simbolos.some((s) => s.circuitoId === c.id));
  if (conTrazo.length > 0) {
    y += 1;
    lateral.push(texto(0, y + 3, 'Circuitos', { tam: 2.4, negrita: true }));
    y += 5.5;
    for (const c of conTrazo) {
      const m = medidas.get(c.id);
      const du = res?.circuitos[c.id]?.duAcumuladaPct;
      const dato = `${m ? `${String(Math.round(m.m * 10) / 10).replace('.', ',')} m` : ''}${du !== null && du !== undefined ? ` · caída ${String(Math.round(du * 100) / 100).replace('.', ',')} %` : ''}`;
      lateral.push(rect(0.5, y, 3, 2.6, { ...TRAZO_FINO, color: colorDe(c.id) }, colorDe(c.id)));
      lateral.push(texto(5, y + 2.2, recortar(`${refs.get(c.id) ?? ''} ${c.nombre}`, anchoLat * 0.6, 2), { tam: 2 }));
      if (dato) lateral.push(texto(anchoLat, y + 2.2, dato, { tam: 1.8, ancla: 'end', color: GRIS }));
      y += 3.8;
    }
  }
  const rot = rotulo(p, `Planta: instalación eléctrica · escala 1:${op.escala}`, 1, 1, anchoLat, op.notaNorma);
  const yRot = H - M - 3 - rot.alto;
  const disponible = yRot - 4 - (M + 3);
  const kLat = Math.min(1, disponible / Math.max(1, y));
  partes.push(grupo(lateral.join(''), xLat + 3, M + 3, kLat));
  partes.push(grupo(rot.svg, xLat + 3, yRot));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">${partes.join('')}</svg>`;
  return { id: 'planta', titulo: `${p.meta.nombre} - Planta`, svg, anchoMm: W, altoMm: H };
}
