/**
 * Pestaña "Planta": importar un DXF y dibujar encima (línea, polilínea,
 * rectángulo, muro, texto y cota) con snaps (Fase 5); símbolos eléctricos,
 * recorridos de los circuitos y exportación a DXF y PDF (Fase 6).
 */
import { useState } from 'react';
import { mostrarError } from '../../app/archivo.ts';
import { fmt } from '../../core/norma/dato.ts';
import type { ConversionDxf } from '../../core/planta/dxf.ts';
import { ESCALAS_PLANTA, escalaQueEntra } from '../../core/planta/hojaPlanta.ts';
import type { FormatoHoja } from '../../core/unifilar/hojas.ts';
import type { Proyecto } from '../../core/model/tipos.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { mostrarMensaje } from '../../store/ui.ts';
import { useCalculo } from '../circuitos/calculo.ts';
import { exportarDxfPlanta, exportarPdfPlanta } from './exportar.ts';
import { Mensaje } from '../../ui/Mensaje.tsx';
import { BarraEstadoPlanta } from './BarraEstadoPlanta.tsx';
import { BarraPlanta } from './BarraPlanta.tsx';
import { DialogoImportarDxf } from './DialogoImportarDxf.tsx';
import { elegirDxf } from './importar.ts';
import { PanelCapas } from './PanelCapas.tsx';
import { PanelInstalacion } from './PanelInstalacion.tsx';
import { VisorPlanta } from './VisorPlanta.tsx';

const NOMBRE_UNIDAD = { mm: 'milímetros', cm: 'centímetros', m: 'metros', in: 'pulgadas', ft: 'pies' } as const;

/** Exportar la planta: DXF (todo, por capas) y PDF a escala. */
function PanelExportar({ p }: { p: Proyecto }) {
  const res = useCalculo();
  const [formato, setFormato] = useState<FormatoHoja>('A3');
  const [escala, setEscala] = useState<number | null>(null);
  const [exportando, setExportando] = useState(false);
  const entra = escalaQueEntra(p, formato);
  // Por defecto, la escala más grande en la que entra la planta.
  const elegida = escala ?? entra ?? ESCALAS_PLANTA.at(-1) ?? 100;
  const noEntra = entra === null || elegida < entra;

  const exportar = async (que: 'dxf' | 'pdf') => {
    setExportando(true);
    try {
      const listo = que === 'dxf' ? await exportarDxfPlanta(p, res) : await exportarPdfPlanta(p, res, formato, elegida);
      if (listo) mostrarMensaje(que === 'dxf' ? 'Planta exportada en DXF.' : `Planta exportada en PDF a escala 1:${elegida}.`);
    } catch (error) {
      await mostrarError('No se pudo exportar la planta', error);
    } finally {
      setExportando(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="titulo-exportar-planta">
      <h3 id="titulo-exportar-planta">Exportar</h3>
      <div className="panel-botones">
        <button type="button" className="boton" disabled={exportando} title="Todo el dibujo, con una capa por circuito y por estado" onClick={() => void exportar('dxf')}>
          DXF…
        </button>
      </div>
      <div className="fila-exportar-pdf">
        <label className="campo-fila">
          <span>Hoja</span>
          <select value={formato} onChange={(e) => setFormato(e.currentTarget.value as FormatoHoja)}>
            <option value="A3">A3 apaisada</option>
            <option value="A4">A4 apaisada</option>
          </select>
        </label>
        <label className="campo-fila">
          <span>Escala</span>
          <select value={elegida} onChange={(e) => setEscala(Number(e.currentTarget.value))}>
            {ESCALAS_PLANTA.map((n) => (
              <option key={n} value={n}>
                1:{n}
                {entra === null || n < entra ? ' (no entra)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {noEntra && <p className="aviso">A 1:{elegida} la planta no entra en la hoja{entra ? `: usá 1:${entra} o más chica` : ''}.</p>}
      <div className="panel-botones">
        <button type="button" className="boton" disabled={exportando || noEntra} onClick={() => void exportar('pdf')}>
          PDF a escala…
        </button>
      </div>
    </section>
  );
}

export function PestanaPlanta() {
  const p = useProyectoStore((s) => s.proyecto);
  const [leyendo, setLeyendo] = useState(false);
  const [importacion, setImportacion] = useState<{ nombre: string; conversion: ConversionDxf } | null>(null);
  if (!p) return null;
  const hayDibujo = p.planta.entidades.length > 0;

  const importar = async () => {
    try {
      const r = await elegirDxf(() => setLeyendo(true));
      if (r) setImportacion(r);
    } catch (error) {
      await mostrarError('No se pudo leer el DXF', error);
    } finally {
      setLeyendo(false);
    }
  };

  return (
    <div className="editor-planta">
      <aside className="columna-izquierda">
        <section className="panel" aria-labelledby="titulo-planta">
          <h3 id="titulo-planta">Planta</h3>
          <div className="panel-botones">
            <button type="button" className="boton primario" disabled={leyendo} onClick={() => void importar()}>
              {leyendo ? 'Leyendo el DXF…' : 'Importar DXF…'}
            </button>
          </div>
          {hayDibujo && p.planta.escalaAMetros !== 1 && (
            <p className="panel-ayuda">
              Último DXF en {NOMBRE_UNIDAD[p.planta.unidadesDxf]} (× {fmt(p.planta.escalaAMetros, 4)} a metros).
            </p>
          )}
          <p className="panel-ayuda">Si la escala no quedó bien, medí una distancia conocida con Medir y corregila desde la barra de abajo.</p>
        </section>
        <PanelCapas p={p} />
        <PanelExportar p={p} />
      </aside>
      <div className="columna-central">
        <BarraPlanta />
        <VisorPlanta />
        <BarraEstadoPlanta />
        <Mensaje />
      </div>
      <aside className="columna-derecha" aria-label="Instalación">
        <PanelInstalacion p={p} />
      </aside>
      {importacion && <DialogoImportarDxf nombre={importacion.nombre} conversion={importacion.conversion} onCerrar={() => setImportacion(null)} />}
    </div>
  );
}

export default PestanaPlanta;
