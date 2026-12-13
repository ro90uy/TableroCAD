/** Colores y cachés de la vista de la planta (compartidos por la escena WebGL y el lienzo 2D). */
import type * as THREE from 'three';
import type { EntidadPlanta } from '../../core/model/tipos.ts';
import { segmentosDe } from '../../core/planta/geometria.ts';

export const GRIS_PLANTA = '#8d939b';
export const COLOR_ELEGIDO = '#1f5fae';

/** Tramos de cada entidad, cacheados por objeto (el modelo es inmutable). */
const cacheTramos = new WeakMap<EntidadPlanta, number[]>();
export function tramosDe(e: EntidadPlanta): number[] {
  let t = cacheTramos.get(e);
  if (!t) {
    t = segmentosDe(e);
    cacheTramos.set(e, t);
  }
  return t;
}

/** Mueve y acerca la cámara ortográfica (fuera de los componentes: three.js se maneja mutando). */
export function ponerCamara(cam: THREE.OrthographicCamera, x: number, y: number, zoom: number = cam.zoom): void {
  cam.position.set(x, y, 100);
  cam.zoom = Math.min(20000, Math.max(0.05, zoom));
  cam.updateProjectionMatrix();
}
