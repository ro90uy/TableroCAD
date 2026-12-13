/**
 * Norma FICTICIA para tests (tests/fixtures/norma-prueba). Nunca se usa en la app.
 */
import { cargarNorma } from '../../src/core/norma/cargar.ts';
import type { ClaveNorma, FuentesNorma, NormaUte } from '../../src/core/norma/tipos.ts';
import ficticia from '../fixtures/norma-prueba/norma-ficticia.json';

/** JSON crudos editables, para armar casos con datos faltantes o mal formados. */
export type FuentesEditables = Record<ClaveNorma, Record<string, unknown>>;

export function fuentesPrueba(): FuentesEditables {
  return structuredClone(ficticia) as unknown as FuentesEditables;
}

export function normaDesde(fuentes: FuentesNorma): NormaUte {
  const { norma, diagnostico } = cargarNorma(fuentes);
  if (!norma) throw new Error(`La norma de prueba no es válida:\n${diagnostico.errores.join('\n')}`);
  return norma;
}

export const normaPrueba = (): NormaUte => normaDesde(fuentesPrueba());

/** Pone en null un valor de una tabla de Iz de la norma ficticia. */
export function sinIz(f: FuentesEditables, metodo: string, indiceTabla: number, seccion: string): void {
  const metodos = f.corrientesAdmisibles['metodos'] as Record<string, { tablas: { valores: Record<string, unknown> }[] }>;
  const tabla = metodos[metodo]?.tablas[indiceTabla];
  if (!tabla) throw new Error('tabla inexistente en la fixture');
  tabla.valores[seccion] = null;
}
