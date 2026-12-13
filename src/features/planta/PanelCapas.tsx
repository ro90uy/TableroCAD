/** Capas de la planta: activa, color, nombre, visible, bloqueada y borrar. Y lo elegido. */
import { confirmar } from '../../app/archivo.ts';
import type { CapaPlanta, Proyecto } from '../../core/model/tipos.ts';
import { usePlantaUI } from '../../store/planta.ts';
import { borrarSeleccionPlanta, editarCapa, eliminarCapa, nuevaCapa, pasarSeleccionACapa } from './acciones.ts';

function FilaCapa({ c, activa, cantidad }: { c: CapaPlanta; activa: boolean; cantidad: number }) {
  return (
    <li className={`capa-fila${activa ? ' activa' : ''}`}>
      <input
        type="radio"
        name="capa-activa"
        aria-label={`Dibujar en ${c.nombre}`}
        title="Dibujar en esta capa"
        checked={activa}
        onChange={() => usePlantaUI.getState().set({ capaActivaId: c.id })}
      />
      <input type="color" className="capa-color" aria-label={`Color de ${c.nombre}`} value={c.color} onChange={(e) => editarCapa(c.id, { color: e.currentTarget.value })} />
      <input
        type="text"
        className="celda capa-nombre"
        aria-label="Nombre de la capa"
        key={c.nombre}
        defaultValue={c.nombre}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => e.currentTarget.value !== c.nombre && editarCapa(c.id, { nombre: e.currentTarget.value })}
      />
      <span className="capa-datos">
        <label className="capa-casilla" title="Visible">
          <input type="checkbox" checked={c.visible} onChange={(e) => editarCapa(c.id, { visible: e.currentTarget.checked })} />
          Visible
        </label>
        <label className="capa-casilla" title="Bloqueada: no se puede elegir, borrar ni dibujar en ella">
          <input type="checkbox" checked={c.bloqueada} onChange={(e) => editarCapa(c.id, { bloqueada: e.currentTarget.checked })} />
          Bloqueada
        </label>
        <span className="capa-cantidad" title="Entidades">
          {cantidad} ent.
        </span>
      </span>
      <button
        type="button"
        className="boton chico capa-borrar"
        title="Borrar la capa con lo que tiene"
        aria-label={`Borrar la capa ${c.nombre}`}
        onClick={async () => {
          if (cantidad === 0 || (await confirmar(`¿Borrar la capa "${c.nombre}" y sus ${cantidad} entidades?`, 'Borrar'))) eliminarCapa(c.id);
        }}
      >
        ×
      </button>
    </li>
  );
}

export function PanelCapas({ p }: { p: Proyecto }) {
  const activa = usePlantaUI((s) => s.capaActivaId);
  const elegidos = usePlantaUI((s) => s.seleccion);
  // Solo las entidades del dibujo: los símbolos y trazados se manejan en el panel de la instalación.
  const idsEntidades = new Set(p.planta.entidades.map((e) => e.id));
  const seleccion = elegidos.filter((id) => idsEntidades.has(id));
  const cantidad = new Map<string, number>();
  for (const e of p.planta.entidades) cantidad.set(e.capaId, (cantidad.get(e.capaId) ?? 0) + 1);
  const capas = p.planta.capas;

  return (
    <>
      <section className="panel" aria-labelledby="titulo-capas">
        <h3 id="titulo-capas">Capas</h3>
        {capas.length === 0 ? (
          <p className="panel-ayuda">Todavía no hay capas: se crean al importar un DXF o al dibujar.</p>
        ) : (
          <ul className="lista-capas" role="list">
            {capas.map((c) => (
              <FilaCapa key={c.id} c={c} activa={activa === c.id} cantidad={cantidad.get(c.id) ?? 0} />
            ))}
          </ul>
        )}
        <div className="panel-botones">
          <button type="button" className="boton chico" onClick={nuevaCapa}>
            + Capa
          </button>
        </div>
      </section>
      {seleccion.length > 0 && (
        <section className="panel" aria-labelledby="titulo-eleccion">
          <h3 id="titulo-eleccion">Elegido del dibujo</h3>
          <p className="panel-dato">{seleccion.length === 1 ? '1 entidad' : `${seleccion.length} entidades`}</p>
          <label className="campo-fila">
            <span>Pasar a la capa</span>
            <select value="" onChange={(e) => e.currentTarget.value && pasarSeleccionACapa(e.currentTarget.value)}>
              <option value="">Elegí una capa…</option>
              {capas
                .filter((c) => !c.bloqueada)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
            </select>
          </label>
          <div className="panel-botones">
            <button type="button" className="boton chico" onClick={borrarSeleccionPlanta}>
              Borrar (Supr)
            </button>
          </div>
        </section>
      )}
    </>
  );
}
