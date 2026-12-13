import { useEffect } from 'react';
import { useUIStore } from '../store/ui.ts';

/** Aviso flotante (por ejemplo "No entra en el riel"). Se va solo. */
export function Mensaje() {
  const mensaje = useUIStore((s) => s.mensaje);

  useEffect(() => {
    if (!mensaje) return;
    const t = window.setTimeout(() => {
      if (useUIStore.getState().mensaje?.id === mensaje.id) useUIStore.getState().set({ mensaje: null });
    }, 4500);
    return () => window.clearTimeout(t);
  }, [mensaje]);

  if (!mensaje) return null;
  return (
    <div className={`mensaje mensaje-${mensaje.nivel}`} role={mensaje.nivel === 'error' ? 'alert' : 'status'}>
      {mensaje.texto}
    </div>
  );
}
