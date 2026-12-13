import { CATALOGO, ETIQUETA_TIPO_APARATO } from '../../core/catalogo/catalogo.ts';
import type { TipoAparato } from '../../core/catalogo/tipos.ts';
import { useUIStore, type Arrastre } from '../../store/ui.ts';
import { agregarEnPrimerLugar } from './acciones.ts';

const ORDEN: TipoAparato[] = ['general', 'diferencial', 'termica', 'protector_tension', 'protector_transitorias', 'bornera_distribucion', 'bornera_n', 'bornera_pe'];

function empezarArrastre(arrastre: Arrastre) {
  return (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    useUIStore.getState().set({ arrastre });
  };
}

/** Catálogo lateral: arrastrá al riel, o doble clic para poner un aparato en el primer lugar libre. */
export function CatalogoLateral() {
  const grupos = ORDEN.map((tipo) => ({
    tipo,
    items: [...CATALOGO.aparatos.values()].filter((i) => i.tipo === tipo),
  }));

  return (
    <section className="panel panel-catalogo" aria-labelledby="titulo-catalogo">
      <h3 id="titulo-catalogo">Catálogo</h3>
      <p className="panel-ayuda">
        Arrastrá al riel. Las borneras también van contra el fondo: soltalas fuera de la banda del riel. Con doble clic se agregan en el primer
        lugar libre.
      </p>
      {grupos.map((g) => (
        <div key={g.tipo} className="catalogo-grupo">
          <h4>{ETIQUETA_TIPO_APARATO[g.tipo]}</h4>
          <ul role="list">
            {g.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="catalogo-item"
                  title={item.nombre}
                  onPointerDown={empezarArrastre({ tipo: 'nuevo', catalogoId: item.id })}
                  onDoubleClick={() => agregarEnPrimerLugar(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') agregarEnPrimerLugar(item.id);
                  }}
                >
                  <span className="catalogo-muestra" style={{ background: item.colorPalanca, width: 6 + Math.min(item.modulos, 6) * 6 }} />
                  <span className="catalogo-variante">{item.variante}</span>
                  <span className="catalogo-modulos">{item.modulos} mód.</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="catalogo-grupo">
        <h4>Peines</h4>
        <ul role="list">
          {[...CATALOGO.peines.values()].map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="catalogo-item"
                title={`${item.nombre}: arrastralo sobre los aparatos; cubre la tira de aparatos seguidos`}
                onPointerDown={empezarArrastre({ tipo: 'peine', catalogoId: item.id })}
              >
                <span className="catalogo-muestra catalogo-peine" />
                <span className="catalogo-variante">{item.variante}</span>
                <span className="catalogo-modulos">{item.diente}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
