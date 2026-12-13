/**
 * Qué aparato protege a cada circuito, derivado del modelo (no se carga aparte):
 * - Alimentadores: la salida indicada en `alimentacion.dispositivoId` del seccional.
 * - Resto: el primer aparato de protección aguas arriba de las salidas del
 *   circuito, recorriendo el grafo eléctrico (pasa por borneras y peines). Un
 *   protector de tensión corta pero no protege contra sobrecargas: se saltea.
 */
import { TIPO_INTERRUPTOR_GENERAL, type ConsultaCatalogo } from '../model/catalogo.ts';
import { TIPOS_PROTECCION } from '../catalogo/tipos.ts';
import type { Dispositivo, Id, Proyecto, Tablero } from '../model/tipos.ts';
import { CATALOGO } from '../catalogo/catalogo.ts';
import type { Catalogo } from '../catalogo/tipos.ts';
import { aparatosAguasArriba, construirGrafo, idBorne } from './grafo.ts';

export interface ProteccionAsignada {
  tableroId: Id;
  dispositivoId: Id;
  /** In del aparato (params.in), o null si no está cargada. */
  inA: number | null;
  origen: 'alimentacion' | 'cableado';
}

/** In del aparato según sus parámetros de catálogo, si es un número válido. */
export function inDeDispositivo(d: Dispositivo): number | null {
  const v = d.params['in'];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

export function proteccionesAsignadas(p: Proyecto): Map<Id, ProteccionAsignada> {
  const resultado = new Map<Id, ProteccionAsignada>();
  const porId = new Map<Id, Tablero>(p.tableros.map((t) => [t.id, t]));

  // 1. Alimentadores: el vínculo explícito del seccional manda.
  for (const t of p.tableros) {
    const a = t.alimentacion;
    if (!a) continue;
    const d = porId.get(a.desdeTableroId)?.dispositivos.find((x) => x.id === a.dispositivoId);
    if (d) {
      resultado.set(a.circuitoId, { tableroId: a.desdeTableroId, dispositivoId: d.id, inA: inDeDispositivo(d), origen: 'alimentacion' });
    }
  }

  // 2. Salidas a circuito: el primer aparato aguas arriba en el grafo.
  for (const t of p.tableros) {
    if (!t.conductores.some((c) => c.desde.tipo === 'salida' || c.hasta.tipo === 'salida')) continue;
    const g = construirGrafo(t);
    const dispositivos = new Map(t.dispositivos.map((d) => [d.id, d]));
    for (const nodo of g.nodos.values()) {
      if (nodo.tipo !== 'salida' || !nodo.circuitoId || resultado.has(nodo.circuitoId)) continue;
      const primero = aparatosAguasArriba(g, nodo.id).find((id) => {
        const x = dispositivos.get(id);
        const tipo = x ? CATALOGO.aparatos.get(x.catalogoId)?.tipo : undefined;
        return tipo !== undefined && TIPOS_PROTECCION.includes(tipo);
      });
      const d = primero ? dispositivos.get(primero) : undefined;
      if (d) resultado.set(nodo.circuitoId, { tableroId: t.id, dispositivoId: d.id, inA: inDeDispositivo(d), origen: 'cableado' });
    }
  }
  return resultado;
}

/** Interruptor general (o seccionador) de un tablero, según el tipo del catálogo. */
export function interruptorGeneral(t: Tablero, catalogo: ConsultaCatalogo | undefined): Dispositivo | undefined {
  if (!catalogo) return undefined;
  return t.dispositivos.find((d) => catalogo(d.catalogoId)?.tipo === TIPO_INTERRUPTOR_GENERAL);
}

/**
 * Diferenciales que protegen a cada circuito: el aparato que lo protege, si
 * es diferencial, y los diferenciales aguas arriba de él en su tablero.
 */
export function diferencialesDeCircuitos(p: Proyecto, catalogo: Catalogo = CATALOGO): Map<Id, Id[]> {
  const resultado = new Map<Id, Id[]>();
  const prot = proteccionesAsignadas(p);
  for (const t of p.tableros) {
    const deEste = [...prot].filter(([, a]) => a.tableroId === t.id);
    if (deEste.length === 0) continue;
    const g = construirGrafo(t, catalogo);
    const tipo = new Map(t.dispositivos.map((d) => [d.id, catalogo.aparatos.get(d.catalogoId)]));
    for (const [circuitoId, a] of deEste) {
      const item = tipo.get(a.dispositivoId);
      const arriba = new Set<Id>([a.dispositivoId]);
      for (const b of item?.bornes ?? []) {
        if (b.lado !== 'superior') continue;
        for (const x of aparatosAguasArriba(g, idBorne(a.dispositivoId, b.id))) arriba.add(x);
      }
      resultado.set(circuitoId, [...arriba].filter((id) => tipo.get(id)?.tipo === 'diferencial'));
    }
  }
  return resultado;
}
