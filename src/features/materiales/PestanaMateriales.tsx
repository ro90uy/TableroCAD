/**
 * Pestaña "Materiales" (Fase 7): lista de materiales de lo nuevo y lista de
 * desmontaje de lo que se retira, por tablero y en total (core/bom), con
 * exportación a CSV; y la memoria de cálculo en PDF.
 */
import { useState } from 'react';
import { mostrarError } from '../../app/archivo.ts';
import { listaMateriales, NOMBRE_CATEGORIA, textoCantidad, type FilaMaterial, type ListaMateriales } from '../../core/bom/materiales.ts';
import type { ResultadoProyecto } from '../../core/calc/tipos.ts';
import { memoizarUltimo } from '../../core/model/memo.ts';
import type { Proyecto } from '../../core/model/tipos.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { cambiarConfig } from '../../core/tablero/operaciones.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { mostrarMensaje } from '../../store/ui.ts';
import { CampoNumero } from '../../ui/Campos.tsx';
import { Mensaje } from '../../ui/Mensaje.tsx';
import { useCalculo } from '../circuitos/calculo.ts';
import { ejecutar } from '../tablero3d/acciones.ts';
import { exportarCsv, exportarMemoria } from './exportar.ts';

const lista = memoizarUltimo((p: Proyecto, res: ResultadoProyecto | null, cual: 'nuevo' | 'retirar') => listaMateriales(p, res, NORMA_UTE.norma, cual));

function TablaMateriales({ l }: { l: ListaMateriales }) {
  if (l.filas.length === 0) {
    return <p className="panel-ayuda">{l.cual === 'nuevo' ? 'Todavía no hay nada nuevo para comprar.' : 'No hay nada marcado "a retirar".'}</p>;
  }
  const grupos = new Map<FilaMaterial['categoria'], FilaMaterial[]>();
  for (const f of l.filas) grupos.set(f.categoria, [...(grupos.get(f.categoria) ?? []), f]);
  const varios = l.tableros.length > 1;
  return (
    <table className="tabla-materiales">
      <thead>
        <tr>
          <th scope="col">Descripción</th>
          <th scope="col">Unidad</th>
          {varios && l.tableros.map((t) => <th key={t.id} scope="col" className="numero">{t.nombre}</th>)}
          <th scope="col" className="numero">
            Total
          </th>
        </tr>
      </thead>
      {[...grupos].map(([categoria, filas]) => (
        <tbody key={categoria}>
          <tr className="fila-categoria">
            <th scope="rowgroup" colSpan={3 + (varios ? l.tableros.length : 0)}>
              {NOMBRE_CATEGORIA[categoria]}
            </th>
          </tr>
          {filas.map((f) => (
            <tr key={f.descripcion}>
              <td>{f.descripcion}</td>
              <td>{f.unidad}</td>
              {varios &&
                l.tableros.map((t) => (
                  <td key={t.id} className="numero">
                    {f.porTablero[t.id] ? textoCantidad(f.porTablero[t.id] as number, f.unidad) : ''}
                  </td>
                ))}
              <td className="numero total">{textoCantidad(f.total, f.unidad)}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

export function PestanaMateriales() {
  const p = useProyectoStore((s) => s.proyecto);
  const res = useCalculo();
  const [cual, setCual] = useState<'nuevo' | 'retirar'>('nuevo');
  const [exportando, setExportando] = useState<'csv' | 'pdf' | null>(null);
  if (!p) return null;
  const l = lista(p, res, cual);
  const hayRetiro = lista(p, res, 'retirar').filas.length > 0;

  const exportar = async (que: 'csv' | 'pdf') => {
    if (que === 'pdf' && !res) {
      mostrarMensaje('La norma no cargó: no hay cálculo para la memoria.', 'error');
      return;
    }
    setExportando(que);
    try {
      const listo = que === 'csv' ? await exportarCsv(p, l) : await exportarMemoria(p, res as ResultadoProyecto);
      if (listo) mostrarMensaje(que === 'csv' ? 'Lista exportada en CSV.' : 'Memoria de cálculo exportada en PDF.');
    } catch (error) {
      await mostrarError(que === 'csv' ? 'No se pudo exportar la lista' : 'No se pudo exportar la memoria de cálculo', error);
    } finally {
      setExportando(null);
    }
  };

  return (
    <div className="materiales">
      <aside className="columna-izquierda materiales-lateral">
        <section className="panel" aria-labelledby="titulo-lista">
          <h3 id="titulo-lista">Lista</h3>
          <div className="selector-modo" role="radiogroup" aria-label="Qué lista">
            <button type="button" role="radio" aria-checked={cual === 'nuevo'} className="modo" onClick={() => setCual('nuevo')}>
              Materiales
            </button>
            <button type="button" role="radio" aria-checked={cual === 'retirar'} className="modo" onClick={() => setCual('retirar')}>
              Desmontaje{hayRetiro ? '' : ' (vacía)'}
            </button>
          </div>
          <p className="panel-ayuda">
            {cual === 'nuevo' ? 'Solo lo nuevo: lo existente que queda no se compra.' : 'Lo marcado "a retirar", para sacar de la obra.'}
          </p>
          <div className="panel-botones">
            <button type="button" className="boton" disabled={exportando !== null} onClick={() => void exportar('csv')}>
              {exportando === 'csv' ? 'Exportando…' : 'Exportar CSV…'}
            </button>
          </div>
        </section>
        <section className="panel" aria-labelledby="titulo-cables">
          <h3 id="titulo-cables">Cables</h3>
          <CampoNumero
            etiqueta="Desperdicio de cable"
            unidad="%"
            paso={1}
            valor={p.config.desperdicioCablePct}
            onConfirmar={(v) => v !== null && ejecutar((pr) => cambiarConfig(pr, { desperdicioCablePct: v }))}
          />
          <CampoNumero
            etiqueta="Subidas y bajadas"
            unidad="%"
            paso={1}
            valor={p.config.margenLongitudPct}
            onConfirmar={(v) => v !== null && ejecutar((pr) => cambiarConfig(pr, { margenLongitudPct: v }))}
          />
          <p className="panel-ayuda">Subidas y bajadas: lo que se suma a lo medido en la planta (también cuenta para la caída de tensión).</p>
        </section>
        <section className="panel" aria-labelledby="titulo-memoria">
          <h3 id="titulo-memoria">Memoria de cálculo</h3>
          <p className="panel-ayuda">Datos, criterios, circuitos con sus resultados, el detalle de cada cálculo, advertencias, el unifilar y la planta.</p>
          <div className="panel-botones">
            <button type="button" className="boton primario" disabled={exportando !== null} onClick={() => void exportar('pdf')}>
              {exportando === 'pdf' ? 'Armando el PDF…' : 'Exportar PDF…'}
            </button>
          </div>
        </section>
      </aside>
      <div className="materiales-contenido">
        <h2>{cual === 'nuevo' ? 'Lista de materiales' : 'Lista de desmontaje'}</h2>
        <TablaMateriales l={l} />
        {l.desperdicioPct > 0 && l.filas.some((f) => f.unidad === 'm') && (
          <p className="panel-ayuda">Los metros de cable incluyen un {String(l.desperdicioPct).replace('.', ',')} % de desperdicio.</p>
        )}
        {l.faltan.length > 0 && (
          <div className="aviso faltan-materiales" role="note">
            <strong>Falta para completar la lista:</strong>
            <ul>
              {l.faltan.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        )}
        <Mensaje />
      </div>
    </div>
  );
}
