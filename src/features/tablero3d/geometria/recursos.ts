/**
 * Geometrías, materiales y texturas compartidos y cacheados. Todo en mm.
 * Convención: x a la derecha, y hacia arriba, z hacia el frente.
 */
import * as THREE from 'three';
import type { DimAparato } from '../../../core/catalogo/tipos.ts';

/** Extruye un perfil dibujado en el plano (z, y) a lo largo de x, de 0 a `largo`. */
function extruirEnX(perfil: THREE.Shape, largo: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(perfil, { depth: largo, bevelEnabled: false });
  // El perfil queda en (x=z, y=y) y la extrusión en z: se rota para que la extrusión vaya en x.
  g.rotateY(-Math.PI / 2);
  g.translate(largo, 0, 0);
  return g;
}

const cuerpos = new Map<string, THREE.BufferGeometry>();

/** Cuerpo de un aparato modular: perfil DIN con hombros, frente de 45 mm y chaflanes. */
export function geometriaCuerpo(dim: DimAparato): THREE.BufferGeometry {
  const clave = [dim.ancho, dim.alto, dim.prof, dim.altoFrente, dim.profHombro].join('|');
  let g = cuerpos.get(clave);
  if (!g) {
    const ch = 2;
    const yInf = (dim.alto - dim.altoFrente) / 2;
    const ySup = yInf + dim.altoFrente;
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(dim.profHombro - 1, 0);
    s.lineTo(dim.profHombro, 1);
    s.lineTo(dim.profHombro, yInf);
    s.lineTo(dim.prof - ch, yInf);
    s.lineTo(dim.prof, yInf + ch);
    s.lineTo(dim.prof, ySup - ch);
    s.lineTo(dim.prof - ch, ySup);
    s.lineTo(dim.profHombro, ySup);
    s.lineTo(dim.profHombro, dim.alto - 1);
    s.lineTo(dim.profHombro - 1, dim.alto);
    s.lineTo(0, dim.alto);
    s.closePath();
    g = extruirEnX(s, dim.ancho);
    cuerpos.set(clave, g);
  }
  return g;
}

const rieles = new Map<number, THREE.BufferGeometry>();

/** Riel TS35 × 7,5 (perfil sombrero de 1 mm), centrado en y = 0, apoyado en z = 0. */
export function geometriaRiel(largo: number): THREE.BufferGeometry {
  let g = rieles.get(largo);
  if (!g) {
    const s = new THREE.Shape();
    const puntos: [number, number][] = [
      [0, -13.5],
      [0, 13.5],
      [6.5, 13.5],
      [6.5, 17.5],
      [7.5, 17.5],
      [7.5, 12.5],
      [1, 12.5],
      [1, -12.5],
      [7.5, -12.5],
      [7.5, -17.5],
      [6.5, -17.5],
      [6.5, -13.5],
    ];
    puntos.forEach(([z, y], i) => (i === 0 ? s.moveTo(z, y) : s.lineTo(z, y)));
    s.closePath();
    g = extruirEnX(s, largo);
    rieles.set(largo, g);
  }
  return g;
}

/** Tapa con troquel: una placa con un hueco por fila para que asomen los frentes. */
export function geometriaTapa(
  ancho: number,
  alto: number,
  huecos: { x: number; y: number; ancho: number; alto: number }[],
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(ancho, 0);
  s.lineTo(ancho, alto);
  s.lineTo(0, alto);
  s.closePath();
  for (const h of huecos) {
    const hueco = new THREE.Path();
    hueco.moveTo(h.x, h.y);
    hueco.lineTo(h.x + h.ancho, h.y);
    hueco.lineTo(h.x + h.ancho, h.y + h.alto);
    hueco.lineTo(h.x, h.y + h.alto);
    hueco.closePath();
    s.holes.push(hueco);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 1.5, bevelEnabled: false });
}

const materiales = new Map<string, THREE.MeshStandardMaterial>();

export function material(color: string, opacidad = 1, rugosidad = 0.75, metal = 0): THREE.MeshStandardMaterial {
  const clave = `${color}|${opacidad}|${rugosidad}|${metal}`;
  let m = materiales.get(clave);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: rugosidad,
      metalness: metal,
      transparent: opacidad < 1,
      opacity: opacidad,
      depthWrite: opacidad >= 1,
    });
    materiales.set(clave, m);
  }
  return m;
}

interface Rotulo {
  material: THREE.MeshBasicMaterial;
  /** Ancho / alto de la textura. */
  aspecto: number;
}

const rotulos = new Map<string, Rotulo>();

/**
 * Texto como textura de canvas, con la fuente del sistema (sin descargar
 * tipografías: la app funciona offline).
 */
export function rotulo(texto: string, color = '#222222', fondo: string | null = null, negrita = true): Rotulo {
  const clave = `${texto}|${color}|${fondo}|${negrita}`;
  let r = rotulos.get(clave);
  if (!r) {
    const alto = 64;
    const fuente = `${negrita ? 600 : 400} 44px "Segoe UI", system-ui, sans-serif`;
    const medir = document.createElement('canvas').getContext('2d');
    if (!medir) throw new Error('Canvas 2D no disponible');
    medir.font = fuente;
    const ancho = Math.max(alto, Math.ceil(medir.measureText(texto).width) + 20);
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    if (fondo) {
      ctx.fillStyle = fondo;
      ctx.fillRect(0, 0, ancho, alto);
    }
    ctx.font = fuente;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, ancho / 2, alto / 2 + 2);
    const textura = new THREE.CanvasTexture(canvas);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.anisotropy = 4;
    r = { material: new THREE.MeshBasicMaterial({ map: textura, transparent: fondo === null }), aspecto: ancho / alto };
    rotulos.set(clave, r);
  }
  return r;
}

/** Cabeza de tornillo de borne, con el eje en z (mirando al frente). */
export const GEOMETRIA_TORNILLO = new THREE.CylinderGeometry(2.6, 2.6, 1, 16).rotateX(Math.PI / 2);

const contornos = new Map<string, THREE.EdgesGeometry>();

/** Contorno de selección: aristas de una caja un poco más grande que el elemento. */
export function contornoCaja(ancho: number, alto: number, prof: number): THREE.EdgesGeometry {
  const clave = `${ancho}|${alto}|${prof}`;
  let g = contornos.get(clave);
  if (!g) {
    g = new THREE.EdgesGeometry(new THREE.BoxGeometry(ancho + 3, alto + 3, prof + 3));
    contornos.set(clave, g);
  }
  return g;
}

export const COLOR_SELECCION = '#1f5fae';
export const MATERIAL_SELECCION = new THREE.LineBasicMaterial({ color: COLOR_SELECCION });
