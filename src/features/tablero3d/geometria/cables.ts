/**
 * Ruteo ortogonal de cables (docs/02-ARQUITECTURA.md): el cable sale vertical
 * del borne hasta la zona libre encima o debajo de la fila, corre horizontal,
 * y si va a otra fila baja o sube por un canal lateral. Esquinas redondeadas
 * y tubo con diámetro según la sección. Coordenadas del gabinete, en mm.
 */
import * as THREE from 'three';
import { puntoColocado, type Colocacion, type GeometriaGabinete } from '../../../core/catalogo/gabinete.ts';
import type { Borne, ItemAparato } from '../../../core/catalogo/tipos.ts';

/** Alto máximo de los aparatos del catálogo: la zona de cables queda por encima o por debajo. */
const ALTO_APARATO = 90;
const SEPARACION_ZONA = 9;
const SEPARACION_CANAL = 13;
const PASO_CARRIL = 2.4;
const CARRILES = 6;

export interface ExtremoRuta {
  pos: THREE.Vector3;
  lado: 'superior' | 'inferior';
  /** null: bornera contra el fondo, fuera de las filas. */
  fila: number | null;
  /**
   * Si está, el cable sale primero hacia adelante hasta esta z antes de doblar
   * (barras escalonadas: así no atraviesa las barras de adelante).
   */
  zSalida?: number;
}

/** Punto donde el cable dobla al salir del borne. */
function salida(e: ExtremoRuta): THREE.Vector3 {
  return e.zSalida === undefined ? e.pos : new THREE.Vector3(e.pos.x, e.pos.y, e.zSalida);
}

export function posicionBorne(c: Colocacion, item: ItemAparato, b: Borne): THREE.Vector3 {
  return new THREE.Vector3(...puntoColocado(c, item, b.posMm));
}

/** Altura por la que corre el cable al salir del borne: la zona de cables de la fila, o el mismo borne si está en el fondo. */
function yZona(geo: GeometriaGabinete, e: ExtremoRuta, carril: number): number {
  if (e.fila === null) return e.pos.y;
  const yc = geo.yFilas[e.fila] ?? 0;
  const lado = e.lado;
  const desplazamiento = (carril % CARRILES) * PASO_CARRIL;
  return lado === 'superior'
    ? yc + ALTO_APARATO / 2 + SEPARACION_ZONA + desplazamiento
    : yc - ALTO_APARATO / 2 - SEPARACION_ZONA - desplazamiento;
}

function xCanal(geo: GeometriaGabinete, anchoModulos: number, derecha: boolean, carril: number): number {
  const d = SEPARACION_CANAL + (carril % CARRILES) * PASO_CARRIL;
  return derecha ? geo.xModulo0 + anchoModulos + d : geo.xModulo0 - d;
}

/** true si una vertical en x entre y0 e y1 atraviesa alguna fila de aparatos. */
function cruzaFilas(geo: GeometriaGabinete, anchoModulos: number, x: number, y0: number, y1: number): boolean {
  if (x < geo.xModulo0 - SEPARACION_CANAL || x > geo.xModulo0 + anchoModulos + SEPARACION_CANAL) return false;
  const [desde, hasta] = y0 < y1 ? [y0, y1] : [y1, y0];
  return geo.yFilas.some((yc) => desde < yc + ALTO_APARATO / 2 && yc - ALTO_APARATO / 2 < hasta);
}

/** Boca de un ducto en la pared del gabinete, por donde sale el cable (ver geometria/ductos.ts). */
export interface BocaRuta {
  lado: 'superior' | 'inferior' | 'izquierda' | 'derecha';
  pos: [number, number, number];
  radio: number;
}

/** Cuánto se mete el cable dentro del caño, pasada la pared. */
const DENTRO_DEL_CANO = 15;

/**
 * Tramo desde la zona de cables del borne (`a` a la altura `zA`) hasta la boca
 * del ducto: por el canal lateral (que no cruza filas) o derecho si no hay
 * filas en el medio, y al final, a la profundidad del caño y adentro de él.
 * Los cables de una misma boca se abren un poco según su carril.
 */
function hastaBoca(geo: GeometriaGabinete, anchoModulos: number, a: THREE.Vector3, zA: number, boca: BocaRuta, carril: number): THREE.Vector3[] {
  const abrir = ((carril % 5) - 2) * Math.min(2, boca.radio / 3);
  const [bx, by, bz] = boca.pos;
  const pts: THREE.Vector3[] = [];
  const desplazar = (carril % CARRILES) * PASO_CARRIL;
  if (boca.lado === 'superior' || boca.lado === 'inferior') {
    const arriba = boca.lado === 'superior';
    const x = bx + abrir;
    const yPared = arriba ? geo.alto : 0;
    const yFin = arriba ? geo.alto + DENTRO_DEL_CANO : -DENTRO_DEL_CANO;
    if (!cruzaFilas(geo, anchoModulos, x, zA, yPared)) {
      // Derecho: por la zona hasta la boca y de ahí a la pared.
      pts.push(new THREE.Vector3(x, zA, a.z));
    } else {
      // Por el canal del lado de la boca hasta el nivel libre junto a la pared, y por ahí hasta la boca.
      const derecha = x > geo.xModulo0 + anchoModulos / 2;
      const xc = xCanal(geo, anchoModulos, derecha, carril);
      const yNivel = arriba ? geo.alto - 8 - desplazar : 8 + desplazar;
      pts.push(new THREE.Vector3(xc, zA, a.z), new THREE.Vector3(xc, yNivel, a.z), new THREE.Vector3(x, yNivel, a.z));
    }
    const yAntes = arriba ? geo.alto - 4 : 4;
    pts.push(new THREE.Vector3(x, yAntes, a.z), new THREE.Vector3(x, yAntes, bz), new THREE.Vector3(x, yFin, bz));
  } else {
    const izquierda = boca.lado === 'izquierda';
    const y = by + abrir;
    const xc = xCanal(geo, anchoModulos, !izquierda, carril);
    const xAntes = izquierda ? 4 : geo.ancho - 4;
    const xFin = izquierda ? -DENTRO_DEL_CANO : geo.ancho + DENTRO_DEL_CANO;
    pts.push(new THREE.Vector3(xc, zA, a.z), new THREE.Vector3(xc, y, a.z), new THREE.Vector3(xAntes, y, a.z), new THREE.Vector3(xAntes, y, bz), new THREE.Vector3(xFin, y, bz));
  }
  return pts;
}

/**
 * Puntos de la ruta entre dos bornes, o de un borne a la salida del gabinete
 * (`hasta` null). Si el circuito va por un ducto con su entrada elegida, el
 * cable sale por la boca de ese ducto (`boca`); si no, por abajo si el borne
 * es inferior y por arriba si es superior. `carril` separa cables que
 * comparten zona.
 */
export function rutaCable(
  geo: GeometriaGabinete,
  anchoModulos: number,
  desde: ExtremoRuta,
  hasta: ExtremoRuta | null,
  carril: number,
  boca?: BocaRuta,
): THREE.Vector3[] {
  // Si un extremo está en el fondo, el ruteo arranca desde ese extremo.
  if (hasta && desde.fila !== null && hasta.fila === null) return rutaCable(geo, anchoModulos, hasta, desde, carril).reverse();
  const a = salida(desde);
  const zA = yZona(geo, desde, carril);
  const puntos = [desde.pos.clone(), a.clone(), new THREE.Vector3(a.x, zA, a.z)];

  if (!hasta && boca) {
    puntos.push(...hastaBoca(geo, anchoModulos, a, zA, boca, carril));
  } else if (!hasta) {
    const ySalida = desde.lado === 'superior' ? geo.alto - 4 : 4;
    if (desde.fila === null && !cruzaFilas(geo, anchoModulos, a.x, a.y, ySalida)) {
      // Bornera del fondo con camino libre: sale derecho.
      puntos.push(new THREE.Vector3(a.x, ySalida, a.z));
    } else {
      const derecha = a.x > geo.xModulo0 + anchoModulos / 2;
      const xc = xCanal(geo, anchoModulos, derecha, carril);
      puntos.push(new THREE.Vector3(xc, zA, a.z), new THREE.Vector3(xc, ySalida, a.z));
    }
  } else {
    const b = salida(hasta);
    const zB = yZona(geo, hasta, carril);
    if (desde.fila !== null && desde.fila === hasta.fila && desde.lado === hasta.lado) {
      puntos.push(new THREE.Vector3(b.x, zA, b.z));
    } else if (desde.fila === null && !cruzaFilas(geo, anchoModulos, a.x, a.y, zB)) {
      // Desde el fondo, derecho hasta la zona del otro extremo si no atraviesa una fila.
      puntos.push(new THREE.Vector3(a.x, zB, a.z), new THREE.Vector3(b.x, zB, b.z));
    } else {
      const derecha = (a.x + b.x) / 2 > geo.xModulo0 + anchoModulos / 2;
      const xc = xCanal(geo, anchoModulos, derecha, carril);
      const zMedio = (a.z + b.z) / 2;
      puntos.push(new THREE.Vector3(xc, zA, zMedio), new THREE.Vector3(xc, zB, zMedio), new THREE.Vector3(b.x, zB, b.z));
    }
    puntos.push(b.clone(), hasta.pos.clone());
  }
  return puntos.filter((p, i) => i === 0 || p.distanceTo(puntos[i - 1] as THREE.Vector3) > 0.01);
}

/** Radio visual del cable: cobre de la sección más ~0,8 mm de aislación. */
export function radioCable(seccionMm2: number): number {
  return Math.sqrt(seccionMm2 / Math.PI) + 0.8;
}

const tubos = new Map<string, THREE.TubeGeometry>();

/** Tubo por la ruta, con esquinas redondeadas. Cacheado por ruta y radio. */
export function tuboCable(puntos: readonly THREE.Vector3[], radio: number): THREE.TubeGeometry {
  const clave = `${radio.toFixed(2)}|${puntos.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`).join(';')}`;
  let g = tubos.get(clave);
  if (g) return g;

  const curva = new THREE.CurvePath<THREE.Vector3>();
  let actual = puntos[0]?.clone() ?? new THREE.Vector3();
  for (let i = 1; i < puntos.length - 1; i++) {
    const p = puntos[i] as THREE.Vector3;
    const antes = p.clone().sub(puntos[i - 1] as THREE.Vector3);
    const despues = (puntos[i + 1] as THREE.Vector3).clone().sub(p);
    const r = Math.min(radio * 4 + 3, antes.length() / 2, despues.length() / 2);
    const entrada = p.clone().sub(antes.normalize().multiplyScalar(r));
    const salida = p.clone().add(despues.normalize().multiplyScalar(r));
    if (actual.distanceTo(entrada) > 0.01) curva.add(new THREE.LineCurve3(actual, entrada));
    curva.add(new THREE.QuadraticBezierCurve3(entrada, p, salida));
    actual = salida;
  }
  const fin = puntos[puntos.length - 1];
  if (fin && actual.distanceTo(fin) > 0.01) curva.add(new THREE.LineCurve3(actual, fin.clone()));

  g = new THREE.TubeGeometry(curva, Math.max(24, puntos.length * 16), radio, 8, false);
  if (tubos.size > 2000) tubos.clear();
  tubos.set(clave, g);
  return g;
}
