import { useEffect, useEffectEvent } from 'react';

export interface AccionesAtajos {
  nuevo: () => unknown;
  abrir: () => unknown;
  guardar: () => unknown;
  guardarComo: () => unknown;
  deshacer: () => unknown;
  rehacer: () => unknown;
}

/** true si el foco está en un campo de texto: ahí Ctrl+Z y compañía son del campo. */
export function focoEnCampo(): boolean {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
}

/** Ctrl+N, Ctrl+O, Ctrl+S, Ctrl+Shift+S, Ctrl+Z, Ctrl+Y y Ctrl+Shift+Z. */
export function useAtajosDeTeclado(acciones: AccionesAtajos): void {
  const alPresionar = useEffectEvent((e: KeyboardEvent) => {
    if (!e.ctrlKey || e.altKey || e.metaKey) return;
    // Con un diálogo modal abierto, los atajos de archivo no aplican.
    if (document.querySelector('dialog[open]')) return;

    const tecla = e.key.toLowerCase();
    if (tecla === 'n' && !e.shiftKey) void acciones.nuevo();
    else if (tecla === 'o' && !e.shiftKey) void acciones.abrir();
    else if (tecla === 's' && e.shiftKey) void acciones.guardarComo();
    else if (tecla === 's') void acciones.guardar();
    else if (focoEnCampo()) return;
    else if ((tecla === 'z' && e.shiftKey) || tecla === 'y') void acciones.rehacer();
    else if (tecla === 'z') void acciones.deshacer();
    else return;
    e.preventDefault();
  });

  useEffect(() => {
    const manejador = (e: KeyboardEvent) => alPresionar(e);
    window.addEventListener('keydown', manejador);
    return () => window.removeEventListener('keydown', manejador);
  }, []);
}
