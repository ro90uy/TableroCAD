/**
 * Selectores derivados del proyecto, memoizados por referencia. El store es
 * inmutable: mientras el proyecto (y el resto de los argumentos) sea el mismo
 * objeto, no se recalcula nada.
 *
 * Cada componente que necesite su propia caché crea su selector con estas
 * fábricas (una caché de un solo elemento por selector).
 */
import { calcularProyecto } from './calc/proyecto.ts';
import type { ConsultaCatalogo } from './model/catalogo.ts';
import { filtrarProyecto, type FiltroVista } from './model/filtroVista.ts';
import { memoizarUltimo } from './model/memo.ts';
import type { Id, Proyecto } from './model/tipos.ts';
import type { NormaUte } from './norma/tipos.ts';
import { construirArbol } from './topologia/distribucion.ts';

export function crearSelectorVista() {
  return memoizarUltimo((p: Proyecto, filtro: FiltroVista) => filtrarProyecto(p, filtro));
}

export function crearSelectorArbol() {
  return memoizarUltimo((p: Proyecto, filtro: FiltroVista) => construirArbol(filtrarProyecto(p, filtro)));
}

export function crearSelectorCalculo() {
  return memoizarUltimo(
    (
      p: Proyecto,
      norma: NormaUte,
      filtro: FiltroVista = 'final',
      catalogo?: ConsultaCatalogo,
      longitudPlantaM?: (circuitoId: Id) => number | undefined,
    ) => calcularProyecto(p, norma, { filtro, catalogo, longitudPlantaM }),
  );
}
