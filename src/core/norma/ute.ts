/**
 * Norma que usa la app: los JSON de src/data/norma-ute, cargados y validados.
 * Mientras tengan valores en null, el cálculo devuelve "sin dato".
 */
import bocasPorCircuito from '../../data/norma-ute/bocas-por-circuito.json';
import caidaTension from '../../data/norma-ute/caida-tension.json';
import coloresConductores from '../../data/norma-ute/colores-conductores.json';
import conductorNeutro from '../../data/norma-ute/conductor-neutro.json';
import conductorProteccion from '../../data/norma-ute/conductor-proteccion.json';
import conductos from '../../data/norma-ute/conductos.json';
import corrientesAdmisibles from '../../data/norma-ute/corrientes-admisibles.json';
import desequilibrio from '../../data/norma-ute/desequilibrio.json';
import diferencial from '../../data/norma-ute/diferencial.json';
import factoresAgrupamiento from '../../data/norma-ute/factores-agrupamiento.json';
import factoresTemperatura from '../../data/norma-ute/factores-temperatura.json';
import motores from '../../data/norma-ute/motores.json';
import proteccionesNormalizadas from '../../data/norma-ute/protecciones-normalizadas.json';
import seccionesMinimas from '../../data/norma-ute/secciones-minimas.json';
import { cargarNorma } from './cargar.ts';
import type { FuentesNorma, ResultadoCargaNorma } from './tipos.ts';

export const FUENTES_NORMA_UTE: FuentesNorma = {
  corrientesAdmisibles,
  factoresTemperatura,
  factoresAgrupamiento,
  caidaTension,
  seccionesMinimas,
  conductorProteccion,
  conductorNeutro,
  diferencial,
  coloresConductores,
  proteccionesNormalizadas,
  desequilibrio,
  motores,
  bocasPorCircuito,
  conductos,
};

export const NORMA_UTE: ResultadoCargaNorma = cargarNorma(FUENTES_NORMA_UTE);
