/**
 * Exportación de la planta (Fase 6): DXF con capas por circuito y estado, y
 * PDF a escala. Las dos se generan en core/planta desde el modelo.
 */
import type { ResultadoProyecto } from '../../core/calc/tipos.ts';
import type { Proyecto } from '../../core/model/tipos.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { codificarDxf, plantaADxf } from '../../core/planta/dxfSalida.ts';
import { referenciasCircuitos } from '../../core/planta/electrico.ts';
import { generarHojaPlanta } from '../../core/planta/hojaPlanta.ts';
import type { FormatoHoja } from '../../core/unifilar/hojas.ts';
import { exportarPdf, guardarArchivo, nombreBase } from '../unifilar/exportar.ts';

const NOTA_NORMA = NORMA_UTE.diagnostico.archivosPendientesVerificar.length > 0 ? 'tablas del RBT cargadas a verificar' : undefined;

export async function exportarDxfPlanta(p: Proyecto, res: ResultadoProyecto | null): Promise<boolean> {
  const bytes = codificarDxf(plantaADxf(p, referenciasCircuitos(p, res)));
  return guardarArchivo(bytes, nombreBase(p.meta.nombre, 'Planta'), 'dxf', 'Dibujo DXF', 'application/dxf', 'Exportar planta');
}

export async function exportarPdfPlanta(p: Proyecto, res: ResultadoProyecto | null, formato: FormatoHoja, escala: number): Promise<boolean> {
  const hoja = generarHojaPlanta(p, referenciasCircuitos(p, res), res, { formato, escala, ...(NOTA_NORMA ? { notaNorma: NOTA_NORMA } : {}) });
  return exportarPdf([hoja], formato, nombreBase(p.meta.nombre, 'Planta'), 'Exportar planta');
}
