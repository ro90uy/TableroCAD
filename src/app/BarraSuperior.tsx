import { deshacer, rehacer, usePuedeDeshacer, usePuedeRehacer, useProyectoStore } from '../store/proyecto.ts';
import { useUIStore, type ModoEdicion } from '../store/ui.ts';
import { abrirProyecto, guardarProyecto, guardarProyectoComo } from './archivo.ts';

interface Props {
  onNuevo: () => void;
}

const MODOS: { id: ModoEdicion; etiqueta: string; ayuda: string }[] = [
  { id: 'relevamiento', etiqueta: 'Relevamiento de existente', ayuda: 'Lo que agregues queda como existente' },
  { id: 'proyecto', etiqueta: 'Proyecto', ayuda: 'Lo que agregues queda como nuevo' },
];

export function BarraSuperior({ onNuevo }: Props) {
  const meta = useProyectoStore((s) => s.proyecto?.meta);
  const puedeDeshacer = usePuedeDeshacer();
  const puedeRehacer = usePuedeRehacer();
  const modo = useUIStore((s) => s.modo);
  const setUI = useUIStore((s) => s.set);

  return (
    <header className="barra-superior">
      <span className="marca">TableroCAD</span>

      <nav className="acciones-archivo" aria-label="Archivo">
        <button type="button" className="boton" onClick={onNuevo} title="Nuevo proyecto (Ctrl+N)">
          Nuevo
        </button>
        <button type="button" className="boton" onClick={() => void abrirProyecto()} title="Abrir proyecto (Ctrl+O)">
          Abrir…
        </button>
        <button type="button" className="boton" onClick={() => void guardarProyecto()} disabled={!meta} title="Guardar (Ctrl+S)">
          Guardar
        </button>
        <button
          type="button"
          className="boton"
          onClick={() => void guardarProyectoComo()}
          disabled={!meta}
          title="Guardar como (Ctrl+Shift+S)"
        >
          Guardar como…
        </button>
      </nav>

      {meta && (
        <nav className="acciones-archivo" aria-label="Historial">
          <button type="button" className="boton" onClick={deshacer} disabled={!puedeDeshacer} title="Deshacer (Ctrl+Z)">
            Deshacer
          </button>
          <button type="button" className="boton" onClick={rehacer} disabled={!puedeRehacer} title="Rehacer (Ctrl+Y)">
            Rehacer
          </button>
        </nav>
      )}

      {meta?.tipoProyecto === 'reforma' && (
        <div className="selector-modo" role="radiogroup" aria-label="Modo de edición">
          {MODOS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={modo === m.id}
              className={`modo modo-${m.id}`}
              title={m.ayuda}
              onClick={() => setUI({ modo: m.id })}
            >
              {m.etiqueta}
            </button>
          ))}
        </div>
      )}

      {meta && (
        <div className="proyecto-actual">
          <span className="nombre-proyecto">{meta.nombre}</span>
          <span className={`insignia insignia-${meta.tipoProyecto}`}>
            {meta.tipoProyecto === 'reforma' ? 'Reforma' : 'Obra nueva'}
          </span>
        </div>
      )}
    </header>
  );
}
