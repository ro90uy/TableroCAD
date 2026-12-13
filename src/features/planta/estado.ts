/**
 * Datos del cursor de la planta para la barra de estado. Van en un store
 * aparte para que moverse por el dibujo solo re-renderice esa barra.
 */
import { create } from 'zustand';
import type { Punto2 } from '../../core/model/tipos.ts';
import type { TipoSnap } from '../../core/planta/snaps.ts';

export interface EstadoCursor {
  x: number;
  y: number;
  snap: TipoSnap | null;
  /** Qué espera la herramienta ("Clic en el primer punto…"). */
  ayuda: string;
  /** Largo que se está tipeando, en m. */
  largo: string;
  /** Última medición: los dos puntos. */
  medida: { a: Punto2; b: Punto2 } | null;
}

export const useCursorPlanta = create<EstadoCursor>()(() => ({ x: 0, y: 0, snap: null, ayuda: '', largo: '', medida: null }));
