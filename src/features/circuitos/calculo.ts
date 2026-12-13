/**
 * Cálculo del proyecto para la interfaz: se deriva del store con selectores
 * memoizados (no se guarda). Siempre sobre el estado final (docs/01 §0).
 */
import { CATALOGO, CONSULTA_CATALOGO } from '../../core/catalogo/catalogo.ts';
import type { ResultadoProyecto } from '../../core/calc/tipos.ts';
import { memoizarUltimo } from '../../core/model/memo.ts';
import type { Id, Proyecto } from '../../core/model/tipos.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { crearSelectorCalculo } from '../../core/selectores.ts';
import { diferencialesDeCircuitos, proteccionesAsignadas, type ProteccionAsignada } from '../../core/topologia/protecciones.ts';
import { ordenCircuitos, referenciasAparatos } from '../../core/unifilar/estructura.ts';
import { useProyectoStore } from '../../store/proyecto.ts';

const selectorCalculo = crearSelectorCalculo();

export function calcular(p: Proyecto): ResultadoProyecto | null {
  const n = NORMA_UTE.norma;
  return n ? selectorCalculo(p, n, 'final', CONSULTA_CATALOGO) : null;
}

/** Resultado del cálculo del proyecto abierto, o null si no hay proyecto o la norma no carga. */
export function useCalculo(): ResultadoProyecto | null {
  const p = useProyectoStore((s) => s.proyecto);
  return p ? calcular(p) : null;
}

export interface Asociaciones {
  /** Circuito → aparato que lo protege. */
  proteccion: Map<Id, ProteccionAsignada>;
  /** Circuito → diferenciales que lo protegen. */
  diferenciales: Map<Id, Id[]>;
  /** Aparato → referencia en el unifilar (IG, ID1, Q1…), en todos los tableros. */
  refs: Map<Id, string>;
  /** Tablero → circuitos en el orden del unifilar. */
  orden: Map<Id, Id[]>;
}

const asociar = memoizarUltimo((p: Proyecto, res: ResultadoProyecto): Asociaciones => {
  const refs = new Map<Id, string>();
  for (const t of p.tableros) for (const [id, r] of referenciasAparatos(t, CATALOGO)) refs.set(id, r);
  return {
    proteccion: proteccionesAsignadas(p),
    diferenciales: diferencialesDeCircuitos(p, CATALOGO),
    refs,
    orden: new Map(p.tableros.map((t) => [t.id, ordenCircuitos(p, t.id, res, CATALOGO)])),
  };
});

/** Qué protege a cada circuito y en qué orden van, derivado del cableado. */
export function useAsociaciones(): Asociaciones | null {
  const p = useProyectoStore((s) => s.proyecto);
  const res = useCalculo();
  return p && res ? asociar(p, res) : null;
}
