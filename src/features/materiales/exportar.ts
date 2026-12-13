/**
 * Exportaciones de la pestaña Materiales: la lista en CSV y la memoria de
 * cálculo en PDF (con las hojas del unifilar y, si hay, la de la planta).
 */
import type { ResultadoProyecto } from '../../core/calc/tipos.ts';
import { CATALOGO } from '../../core/catalogo/catalogo.ts';
import { materialesCsv, type ListaMateriales } from '../../core/bom/materiales.ts';
import { generarMemoria } from '../../core/memoria/memoria.ts';
import type { Proyecto } from '../../core/model/tipos.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { referenciasCircuitos } from '../../core/planta/electrico.ts';
import { escalaQueEntra, generarHojaPlanta } from '../../core/planta/hojaPlanta.ts';
import { generarUnifilar, type HojaUnifilar } from '../../core/unifilar/hojas.ts';
import { guardarArchivo, nombreBase } from '../unifilar/exportar.ts';
import { armarMemoriaPdf } from './memoriaPdf.ts';

const PENDIENTES = NORMA_UTE.diagnostico.archivosPendientesVerificar;
const NOTA_NORMA = PENDIENTES.length > 0 ? 'tablas del RBT cargadas a verificar' : undefined;

export async function exportarCsv(p: Proyecto, lista: ListaMateriales): Promise<boolean> {
  const titulo = `${lista.cual === 'nuevo' ? 'Lista de materiales' : 'Lista de desmontaje'} - ${p.meta.nombre}`;
  const bytes = new TextEncoder().encode(materialesCsv(lista, titulo));
  const sufijo = lista.cual === 'nuevo' ? 'Materiales' : 'Desmontaje';
  return guardarArchivo(bytes, nombreBase(p.meta.nombre, sufijo), 'csv', 'Planilla CSV', 'text/csv', 'Exportar lista');
}

/** Hojas que acompañan la memoria: el unifilar en A4 y la planta, si tiene instalación dibujada. */
export function hojasDeMemoria(p: Proyecto, res: ResultadoProyecto): HojaUnifilar[] {
  const hojas = generarUnifilar(p, res, { formato: 'A4', letrasEstado: false, ...(NOTA_NORMA ? { notaNorma: NOTA_NORMA } : {}) }, CATALOGO);
  if (p.planta.trazados.length > 0 || p.planta.simbolos.length > 0) {
    const a4 = escalaQueEntra(p, 'A4');
    const a3 = a4 === null ? escalaQueEntra(p, 'A3') : null;
    const escala = a4 ?? a3;
    if (escala !== null) {
      hojas.push(generarHojaPlanta(p, referenciasCircuitos(p, res), res, { formato: a4 !== null ? 'A4' : 'A3', escala, ...(NOTA_NORMA ? { notaNorma: NOTA_NORMA } : {}) }));
    }
  }
  return hojas;
}

export async function exportarMemoria(p: Proyecto, res: ResultadoProyecto): Promise<boolean> {
  const memoria = generarMemoria(p, res, NORMA_UTE.norma, { pendientesVerificar: PENDIENTES });
  const bytes = await armarMemoriaPdf(memoria, hojasDeMemoria(p, res));
  return guardarArchivo(bytes, nombreBase(p.meta.nombre, 'Memoria de cálculo'), 'pdf', 'Documento PDF', 'application/pdf', 'Exportar memoria de cálculo');
}
