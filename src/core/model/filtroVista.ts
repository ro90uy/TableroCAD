import type { Circuito, Conductor, ExtremoConductor, Estado, Id, Proyecto, Tablero } from './tipos.ts';

/**
 * Filtro de vista (docs/01-ESPECIFICACION.md §0):
 * - `todo`: todo el modelo.
 * - `existente`: la instalación como está hoy. Incluye lo marcado "a retirar",
 *   porque todavía está instalado.
 * - `final`: cómo queda la obra: existente + nuevo, sin lo que se retira.
 *
 * El cálculo usa `final` por defecto.
 */
export type FiltroVista = 'todo' | 'existente' | 'final';

export const FILTROS_VISTA: readonly { id: FiltroVista; etiqueta: string }[] = [
  { id: 'todo', etiqueta: 'Todo' },
  { id: 'existente', etiqueta: 'Solo existente' },
  { id: 'final', etiqueta: 'Estado final' },
];

export function estadoVisible(estado: Estado, filtro: FiltroVista): boolean {
  switch (filtro) {
    case 'todo':
      return true;
    case 'existente':
      return estado !== 'nuevo';
    case 'final':
      return estado !== 'retirar';
  }
}

function extremoVisible(e: ExtremoConductor, elementos: ReadonlySet<Id>, circuitos: ReadonlySet<Id>): boolean {
  if (e.tipo === 'entrada') return true;
  return e.tipo === 'borne' ? elementos.has(e.elementoId) : circuitos.has(e.circuitoId);
}

function filtrarTablero(t: Tablero, filtro: FiltroVista, circuitosVisibles: ReadonlySet<Id>): Tablero {
  const dispositivos = t.dispositivos.filter((d) => estadoVisible(d.estado, filtro));
  const elementos = new Set<Id>(dispositivos.map((d) => d.id));
  const conductores = t.conductores.filter(
    (c: Conductor) =>
      estadoVisible(c.estado, filtro) &&
      extremoVisible(c.desde, elementos, circuitosVisibles) &&
      extremoVisible(c.hasta, elementos, circuitosVisibles),
  );
  const peines = t.peines.filter((pe) => estadoVisible(pe.estado, filtro));
  return { ...t, dispositivos, peines, conductores };
}

/**
 * Vista del proyecto con solo lo que muestra el filtro. Lo que cuelga de algo
 * oculto también se oculta: los aparatos y circuitos de un tablero oculto, los
 * cables que llegan a un aparato oculto, los trazados de un circuito oculto.
 * Con `todo` devuelve el mismo objeto.
 */
export function filtrarProyecto(p: Proyecto, filtro: FiltroVista): Proyecto {
  if (filtro === 'todo') return p;

  const tablerosVisibles = p.tableros.filter((t) => estadoVisible(t.estado, filtro));
  const idsTableros = new Set(tablerosVisibles.map((t) => t.id));
  const circuitos = p.circuitos.filter(
    (c: Circuito) => estadoVisible(c.estado, filtro) && idsTableros.has(c.tableroId),
  );
  const idsCircuitos = new Set(circuitos.map((c) => c.id));

  return {
    ...p,
    tableros: tablerosVisibles.map((t) => filtrarTablero(t, filtro, idsCircuitos)),
    circuitos,
    // Los ductos de la vista llevan solo los circuitos de la vista.
    ductos: p.ductos
      .filter((d) => estadoVisible(d.estado, filtro))
      .map((d) => (d.circuitoIds.every((id) => idsCircuitos.has(id)) ? d : { ...d, circuitoIds: d.circuitoIds.filter((id) => idsCircuitos.has(id)) })),
    planta: {
      ...p.planta,
      simbolos: p.planta.simbolos
        .filter((s) => estadoVisible(s.estado, filtro))
        .map((s) => {
          if (s.circuitoId === undefined || idsCircuitos.has(s.circuitoId)) return s;
          // El símbolo queda, pero su circuito no está en esta vista.
          const sinCircuito = { ...s };
          delete sinCircuito.circuitoId;
          return sinCircuito;
        }),
      trazados: p.planta.trazados.filter((t) => estadoVisible(t.estado, filtro) && idsCircuitos.has(t.circuitoId)),
    },
  };
}
