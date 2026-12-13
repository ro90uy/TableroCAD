import { create } from 'zustand';
import type { Proyecto } from '../core/model/tipos.ts';
import { useProyectoStore } from './proyecto.ts';

/** Estado de la sesión de trabajo (no se guarda en el .tablero). */
interface EstadoSesion {
  /** Ruta del archivo en disco, o null si todavía no se guardó. */
  ruta: string | null;
  /** El proyecto tal como quedó al último guardado o apertura. */
  proyectoGuardado: Proyecto | null;
  marcarGuardado: (proyecto: Proyecto, ruta: string | null) => void;
}

export const useSesionStore = create<EstadoSesion>()((set) => ({
  ruta: null,
  proyectoGuardado: null,
  marcarGuardado: (proyecto, ruta) => set({ proyectoGuardado: proyecto, ruta }),
}));

/**
 * El store es inmutable: cualquier edición crea un objeto Proyecto nuevo, así
 * que alcanza con comparar referencias.
 */
export function hayCambiosSinGuardar(): boolean {
  const { proyecto } = useProyectoStore.getState();
  return proyecto !== null && proyecto !== useSesionStore.getState().proyectoGuardado;
}

export function useHayCambiosSinGuardar(): boolean {
  const proyecto = useProyectoStore((s) => s.proyecto);
  const guardado = useSesionStore((s) => s.proyectoGuardado);
  return proyecto !== null && proyecto !== guardado;
}
