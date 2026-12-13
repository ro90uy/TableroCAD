import { useEffect } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useProyectoStore } from '../store/proyecto.ts';
import { useHayCambiosSinGuardar } from '../store/sesion.ts';

/** "● Casa Pérez — TableroCAD" (el punto indica cambios sin guardar). */
export function useTituloVentana(): void {
  const nombre = useProyectoStore((s) => s.proyecto?.meta.nombre);
  const sinGuardar = useHayCambiosSinGuardar();

  useEffect(() => {
    const titulo = nombre ? `${sinGuardar ? '● ' : ''}${nombre} — TableroCAD` : 'TableroCAD';
    document.title = titulo;
    if (isTauri()) {
      getCurrentWindow()
        .setTitle(titulo)
        .catch(() => {
          // El título es cosmético: si falla, no interrumpir el trabajo.
        });
    }
  }, [nombre, sinGuardar]);
}
