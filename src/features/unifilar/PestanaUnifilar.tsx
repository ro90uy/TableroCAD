/**
 * Pestaña "Unifilar" (Fase 4): las hojas se generan solas desde el modelo
 * (core/unifilar); acá se eligen la vista, el formato y el rótulo, y se exporta.
 */
import { useState } from 'react';
import { CATALOGO } from '../../core/catalogo/catalogo.ts';
import type { ResultadoProyecto } from '../../core/calc/tipos.ts';
import { filtrarProyecto, FILTROS_VISTA, type FiltroVista } from '../../core/model/filtroVista.ts';
import { memoizarUltimo } from '../../core/model/memo.ts';
import type { Proyecto } from '../../core/model/tipos.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { generarUnifilar, type FormatoHoja } from '../../core/unifilar/hojas.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { CampoCasilla, CampoOpciones, CampoTexto } from '../../ui/Campos.tsx';
import { mostrarError } from '../../app/archivo.ts';
import { mostrarMensaje } from '../../store/ui.ts';
import { editarMeta } from '../circuitos/acciones.ts';
import { useCalculo } from '../circuitos/calculo.ts';
import { CampoDestino } from '../circuitos/CamposInstalacion.tsx';
import { exportarDxf, exportarPdf, exportarSvg, nombreBase } from './exportar.ts';

const NOTA_NORMA =
  NORMA_UTE.diagnostico.archivosPendientesVerificar.length > 0 ? 'tablas del RBT cargadas a verificar' : undefined;

const generar = memoizarUltimo((p: Proyecto, res: ResultadoProyecto, filtro: FiltroVista, formato: FormatoHoja, letras: boolean) =>
  generarUnifilar(filtrarProyecto(p, filtro), res, { formato, letrasEstado: letras, ...(NOTA_NORMA ? { notaNorma: NOTA_NORMA } : {}) }, CATALOGO),
);

export function PestanaUnifilar() {
  const p = useProyectoStore((s) => s.proyecto);
  const res = useCalculo();
  const [filtro, setFiltro] = useState<FiltroVista>('todo');
  const [formato, setFormato] = useState<FormatoHoja>('A3');
  const [letras, setLetras] = useState(false);
  const [idHoja, setIdHoja] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);

  if (!p || !res) return null;
  const hojas = generar(p, res, filtro, formato, letras);
  const hoja = hojas.find((h) => h.id === idHoja) ?? hojas.find((h) => h.id.startsWith('tablero:')) ?? hojas[0];
  const m = p.meta;

  const exportar = async (que: 'svg' | 'pdf' | 'dxf') => {
    if (!hoja) return;
    setExportando(true);
    try {
      const todas = `${hojas.length} hoja${hojas.length === 1 ? '' : 's'}`;
      const listo =
        que === 'svg'
          ? await exportarSvg(hoja, nombreBase(m.nombre, hoja.titulo))
          : que === 'pdf'
            ? await exportarPdf(hojas, formato, nombreBase(m.nombre, 'Unifilar'))
            : await exportarDxf(hojas, nombreBase(m.nombre, 'Unifilar'));
      if (listo) mostrarMensaje(que === 'svg' ? 'Hoja exportada en SVG.' : que === 'pdf' ? `PDF exportado (${todas}).` : `DXF exportado (${hojas.length === 1 ? '1 hoja' : `${todas}, una al lado de la otra`}).`);
    } catch (error) {
      await mostrarError('No se pudo exportar el unifilar', error);
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="unifilar">
      <aside className="columna-izquierda unifilar-lateral">
        <section className="panel">
          <h3>Hojas</h3>
          <ul className="lista-hojas" role="list">
            {hojas.map((h, i) => (
              <li key={h.id}>
                <button type="button" className={`hoja-item${h.id === hoja?.id ? ' activo' : ''}`} aria-current={h.id === hoja?.id} onClick={() => setIdHoja(h.id)}>
                  <span className="hoja-numero">{i + 1}</span> {h.titulo}
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h3>Vista</h3>
          <CampoOpciones<FiltroVista>
            etiqueta="Mostrar"
            valor={filtro}
            opciones={FILTROS_VISTA.map((f) => ({ valor: f.id, texto: f.etiqueta }))}
            onCambiar={(v) => v && setFiltro(v)}
          />
          <CampoOpciones<FormatoHoja>
            etiqueta="Formato"
            valor={formato}
            opciones={[
              { valor: 'A3', texto: 'A3 apaisado' },
              { valor: 'A4', texto: 'A4 apaisado' },
            ]}
            onCambiar={(v) => v && setFormato(v)}
          />
          <CampoCasilla etiqueta="Rotular con letra (E, N, R) para imprimir en blanco y negro" valor={letras} onCambiar={setLetras} />
          <p className="panel-ayuda">Los valores del cálculo son siempre los del estado final (existente + nuevo).</p>
        </section>
        <section className="panel">
          <h3>Rótulo</h3>
          <CampoTexto etiqueta="Proyecto" valor={m.nombre} onConfirmar={(v) => editarMeta({ nombre: v })} />
          <CampoTexto etiqueta="Cliente" valor={m.cliente ?? ''} onConfirmar={(v) => editarMeta({ cliente: v })} />
          <CampoTexto etiqueta="Dirección" valor={m.direccion ?? ''} onConfirmar={(v) => editarMeta({ direccion: v })} />
          <CampoTexto etiqueta="Autor" valor={m.autor ?? ''} onConfirmar={(v) => editarMeta({ autor: v })} />
          <CampoTexto etiqueta="Fecha (AAAA-MM-DD)" valor={m.fecha} onConfirmar={(v) => editarMeta({ fecha: v })} />
          <CampoDestino p={p} />
        </section>
        <section className="panel">
          <h3>Exportar</h3>
          <div className="panel-botones">
            <button type="button" className="boton" disabled={exportando || !hoja} onClick={() => void exportar('svg')}>
              SVG de esta hoja
            </button>
            <button type="button" className="boton primario" disabled={exportando || hojas.length === 0} onClick={() => void exportar('pdf')}>
              PDF ({hojas.length} hoja{hojas.length === 1 ? '' : 's'})
            </button>
            <button
              type="button"
              className="boton"
              disabled={exportando || hojas.length === 0}
              title="Para AutoCAD y otros programas de CAD: todas las hojas en milímetros, a escala 1:1, una al lado de la otra"
              onClick={() => void exportar('dxf')}
            >
              DXF ({hojas.length} hoja{hojas.length === 1 ? '' : 's'})
            </button>
          </div>
          {exportando && <p className="panel-ayuda">Exportando…</p>}
        </section>
      </aside>
      <div className="unifilar-visor">
        {hoja ? (
          // El SVG lo genera core/unifilar con todos los textos escapados.
          <div className="hoja-svg" role="img" aria-label={hoja.titulo} dangerouslySetInnerHTML={{ __html: hoja.svg }} />
        ) : (
          <p className="panel-ayuda">No hay tableros en esta vista.</p>
        )}
      </div>
    </div>
  );
}
