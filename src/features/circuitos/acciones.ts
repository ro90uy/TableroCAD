/**
 * Acciones de la tabla de circuitos: aplican las operaciones puras de
 * core/tablero/circuitos.ts sobre el store y avisan si algo no se puede.
 */
import type { ExtremoDucto, Fase, Id } from '../../core/model/tipos.ts';
import {
  agregarCircuito,
  aplicarReparto,
  asignarProteccion,
  borrarCircuitos,
  cambiarCircuito,
  cambiarMeta,
  desvincularSeccional,
  moverEnOrden,
  restablecerOrden,
  vincularSeccional,
  type CambiosCircuito,
  type CambiosMeta,
} from '../../core/tablero/circuitos.ts';
import { agregarDucto, asignarCircuitoADucto, borrarDuctos, cambiarDucto, type CambiosDucto } from '../../core/tablero/ductos.ts';
import { cambiarEstado } from '../../core/tablero/operaciones.ts';
import type { Estado } from '../../core/model/tipos.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { ejecutar, estadoNuevo } from '../tablero3d/acciones.ts';
import { calcular } from './calculo.ts';

export function nuevoCircuito(tableroId: Id): Id | null {
  return ejecutar((p) => agregarCircuito(p, tableroId, estadoNuevo()))?.[0] ?? null;
}

export function editarCircuito(id: Id, cambios: CambiosCircuito): void {
  ejecutar((p) => cambiarCircuito(p, id, cambios));
}

export function estadoCircuito(id: Id, estado: Estado): void {
  ejecutar((p) => cambiarEstado(p, [{ tipo: 'circuito', id }], estado));
}

/** Sube (−1) o baja (+1) el circuito en la numeración de su tablero; `ordenActual` es el que se ve en la tabla. */
export function moverCircuito(id: Id, delta: -1 | 1, ordenActual: readonly Id[]): void {
  ejecutar((p) => moverEnOrden(p, id, delta, ordenActual));
}

/** Vuelve a numerar los circuitos del tablero según el riel. */
export function ordenDelRiel(tableroId: Id): void {
  ejecutar((p) => restablecerOrden(p, tableroId));
}

export function borrarCircuito(id: Id): boolean {
  return ejecutar((p) => borrarCircuitos(p, [id])) !== null;
}

/**
 * Elige la protección de un circuito: cablea la salida desde el aparato, con
 * el estado del circuito. La sección del cable es la forzada o, si no, la que
 * da el cálculo ya con esa protección (su In cambia la sección). Si el cálculo
 * todavía no llega a la sección final (por ejemplo, falta la línea general),
 * toma la mayor entre la de corriente y la mínima; si después la final da más,
 * el cálculo avisa que el cable de salida es más fino.
 */
export function elegirProteccion(circuitoId: Id, dispositivoId: Id | null): void {
  ejecutar((p) => {
    const c = p.circuitos.find((x) => x.id === circuitoId);
    const estado = c?.estado ?? estadoNuevo();
    if (dispositivoId === null || c?.seccionForzadaMm2 !== undefined) {
      return asignarProteccion(p, circuitoId, dispositivoId, c?.seccionForzadaMm2 ?? null, estado);
    }
    // Prueba con una sección cualquiera (el cálculo no depende del cable de salida) para saber la final.
    const prueba = asignarProteccion(p, circuitoId, dispositivoId, 1, estado);
    if (!prueba.ok) return prueba;
    const r = calcular(prueba.proyecto)?.circuitos[circuitoId];
    const parcial = [r?.seccionPorCorriente, r?.seccionMinima].filter((x): x is number => typeof x === 'number');
    const seccion = r?.seccion ?? (parcial.length > 0 ? Math.max(...parcial) : null);
    return asignarProteccion(p, circuitoId, dispositivoId, seccion, estado);
  });
}

export function vincular(seccionalId: Id, desdeTableroId: Id, dispositivoId: Id): void {
  const t = useProyectoStore.getState().proyecto?.tableros.find((x) => x.id === seccionalId);
  ejecutar((p) => vincularSeccional(p, seccionalId, desdeTableroId, dispositivoId, t?.estado ?? estadoNuevo()));
}

export function desvincular(seccionalId: Id): void {
  ejecutar((p) => desvincularSeccional(p, seccionalId));
}

export function repartir(tableroId: Id, asignacion: Record<Id, Fase>): void {
  ejecutar((p) => aplicarReparto(p, tableroId, asignacion));
}

export function editarMeta(cambios: CambiosMeta): void {
  ejecutar((p) => cambiarMeta(p, cambios));
}

// ---- Ductos ----

export function nuevoDucto(desde: ExtremoDucto, hasta: ExtremoDucto): Id | null {
  return ejecutar((p) => agregarDucto(p, { desde, hasta, estado: estadoNuevo() }))?.[0] ?? null;
}

export function editarDucto(id: Id, cambios: CambiosDucto): void {
  ejecutar((p) => cambiarDucto(p, id, cambios));
}

export function ductoLleva(ductoId: Id, circuitoId: Id, pasa: boolean): void {
  ejecutar((p) => asignarCircuitoADucto(p, ductoId, circuitoId, pasa));
}

export function borrarDucto(id: Id): void {
  ejecutar((p) => borrarDuctos(p, [id]));
}
