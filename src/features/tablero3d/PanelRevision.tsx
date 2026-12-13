import { useUIStore } from '../../store/ui.ts';
import { useRevision } from './revision.ts';

const ORDEN = { error: 0, sin_dato: 1, advertencia: 2 } as const;
const TEXTO_NIVEL = { error: 'Error', sin_dato: 'Sin dato', advertencia: 'Aviso' } as const;

/** Lo que encuentran las validaciones del tablero. Un clic selecciona el elemento. */
export function PanelRevision() {
  const problemas = useRevision();
  const filtro = useUIStore((s) => s.filtro);
  const ordenados = [...problemas].sort((a, b) => ORDEN[a.nivel] - ORDEN[b.nivel]);
  const errores = problemas.filter((p) => p.nivel === 'error').length;

  return (
    <section className="panel panel-revision" aria-labelledby="titulo-revision">
      <h3 id="titulo-revision">
        Revisión {problemas.length > 0 && <span className={`contador${errores > 0 ? ' con-errores' : ''}`}>{problemas.length}</span>}
      </h3>
      <p className="panel-ayuda">{filtro === 'existente' ? 'Revisa la instalación existente.' : 'Revisa el estado final (existente + nuevo).'}</p>
      {problemas.length === 0 ? (
        <p className="panel-dato">Sin observaciones.</p>
      ) : (
        <ul className="revision-lista" role="list">
          {ordenados.map((p, i) => {
            const id = p.conductorId ?? p.elementoId;
            return (
              <li key={i}>
                <button
                  type="button"
                  className={`revision-item nivel-${p.nivel}`}
                  disabled={!id}
                  onClick={() => id && useUIStore.getState().set({ seleccion: [id] })}
                >
                  <span className="revision-nivel">{TEXTO_NIVEL[p.nivel]}</span>
                  {p.mensaje}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
