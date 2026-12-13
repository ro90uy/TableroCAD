import { create, useStore } from 'zustand';
import { temporal } from 'zundo';
import type { Proyecto } from '../core/model/tipos.ts';
import type { ResultadoOperacion } from '../core/tablero/operaciones.ts';

/**
 * Única fuente de verdad: el proyecto abierto. Todo lo demás (cálculo,
 * unifilar, BOM) se deriva de acá y no se guarda en el store.
 */
export interface EstadoProyecto {
  /** null mientras no se creó ni abrió ningún proyecto. */
  proyecto: Proyecto | null;
  reemplazarProyecto: (proyecto: Proyecto) => void;
  /**
   * Aplica una operación de core/tablero. Si sale bien y cambia el proyecto,
   * queda un paso en el historial de deshacer.
   */
  aplicar: (operacion: (p: Proyecto) => ResultadoOperacion) => ResultadoOperacion;
}

export const useProyectoStore = create<EstadoProyecto>()(
  temporal(
    (set, get) => ({
      proyecto: null,
      reemplazarProyecto: (proyecto) => set({ proyecto }),
      aplicar: (operacion) => {
        const actual = get().proyecto;
        if (!actual) return { ok: false, motivo: 'No hay ningún proyecto abierto.' };
        const r = operacion(actual);
        if (r.ok && r.proyecto !== actual) set({ proyecto: r.proyecto });
        return r;
      },
    }),
    {
      // Solo el proyecto entra en el historial de deshacer/rehacer.
      partialize: (estado) => ({ proyecto: estado.proyecto }),
      equality: (a, b) => a.proyecto === b.proyecto,
      limit: 200,
    },
  ),
);

/** Pone un proyecto en el editor (nuevo o abierto) y empieza un historial limpio. */
export function cargarEnEditor(proyecto: Proyecto): void {
  useProyectoStore.getState().reemplazarProyecto(proyecto);
  useProyectoStore.temporal.getState().clear();
}

export function deshacer(): void {
  useProyectoStore.temporal.getState().undo();
}

export function rehacer(): void {
  useProyectoStore.temporal.getState().redo();
}

export function usePuedeDeshacer(): boolean {
  return useStore(useProyectoStore.temporal, (s) => s.pastStates.length > 0);
}

export function usePuedeRehacer(): boolean {
  return useStore(useProyectoStore.temporal, (s) => s.futureStates.length > 0);
}
