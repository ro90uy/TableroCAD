/**
 * Revisión del tablero activo: las validaciones de core/topologia, memoizadas.
 * Se revisa el estado final, salvo con el filtro "Solo existente", que revisa
 * la instalación como está hoy.
 */
import { filtrarProyecto, type FiltroVista } from '../../core/model/filtroVista.ts';
import { memoizarUltimo } from '../../core/model/memo.ts';
import type { Id, Proyecto } from '../../core/model/tipos.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { validarTablero, type ProblemaTablero } from '../../core/topologia/validaciones.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { useUIStore } from '../../store/ui.ts';

const calcular = memoizarUltimo((p: Proyecto, tableroId: Id, filtro: FiltroVista): ProblemaTablero[] => {
  const vista = filtrarProyecto(p, filtro === 'existente' ? 'existente' : 'final');
  const t = vista.tableros.find((x) => x.id === tableroId);
  return t ? validarTablero(vista, t, NORMA_UTE.norma) : [];
});

export function useRevision(): ProblemaTablero[] {
  const p = useProyectoStore((s) => s.proyecto);
  const tableroId = useUIStore((s) => s.tableroActivoId);
  const filtro = useUIStore((s) => s.filtro);
  return p && tableroId ? calcular(p, tableroId, filtro) : [];
}

/** "idAparato:idBorne" → el problema más grave de ese borne. */
export function problemasPorBorne(problemas: readonly ProblemaTablero[]): Map<string, 'error' | 'advertencia'> {
  const m = new Map<string, 'error' | 'advertencia'>();
  for (const x of problemas) {
    if (!x.elementoId || !x.borneId || x.nivel === 'sin_dato') continue;
    const clave = `${x.elementoId}:${x.borneId}`;
    if (m.get(clave) !== 'error') m.set(clave, x.nivel);
  }
  return m;
}
