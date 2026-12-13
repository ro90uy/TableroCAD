import { useEffect } from 'react';
import { focoEnCampo } from '../../app/atajos.ts';
import { useUIStore } from '../../store/ui.ts';
import { Mensaje } from '../../ui/Mensaje.tsx';
import { borrarSeleccion, duplicarSeleccion } from './acciones.ts';
import { ArbolTableros } from './ArbolTableros.tsx';
import { BarraHerramientas3D } from './BarraHerramientas3D.tsx';
import { CatalogoLateral } from './CatalogoLateral.tsx';
import { Escena } from './Escena.tsx';
import { PanelCableado } from './PanelCableado.tsx';
import { PanelRevision } from './PanelRevision.tsx';
import { Propiedades } from './Propiedades.tsx';

/** Supr borra, Ctrl+D duplica, Esc cancela el arrastre o limpia la selección. */
function useAtajos3D() {
  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (focoEnCampo() || document.querySelector('dialog[open]')) return;
      if (e.key === 'Delete') {
        borrarSeleccion();
        e.preventDefault();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'd') {
        duplicarSeleccion();
        e.preventDefault();
      } else if (e.key === 'Escape') {
        const ui = useUIStore.getState();
        // Primero se suelta el origen del cable; si no hay, se limpia la selección.
        if (ui.origenCable) ui.set({ origenCable: null });
        else ui.set({ arrastre: null, seleccion: [] });
      }
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, []);
}

export function PestanaTablero3D() {
  useAtajos3D();
  const cablear = useUIStore((s) => s.herramienta === 'cablear');
  return (
    <div className="editor-3d">
      <aside className="columna-izquierda">
        <ArbolTableros />
        <CatalogoLateral />
      </aside>
      <div className="columna-central">
        <BarraHerramientas3D />
        <Escena />
        <Mensaje />
      </div>
      <aside className="columna-derecha">
        {cablear && <PanelCableado />}
        <Propiedades />
        <PanelRevision />
      </aside>
    </div>
  );
}

export default PestanaTablero3D;
