/**
 * Acciones de la planta: aplican las operaciones puras de core/planta sobre
 * el store y avisan si algo no se puede.
 */
import type { EntidadPlantaNueva, Estado, Id, OmitirEn, Punto2 } from '../../core/model/tipos.ts';
import {
  agregarSimbolo,
  agregarTrazado,
  borrarDePlanta,
  cambiarEstadoEnPlanta,
  cambiarSimbolo,
  cambiarTamanoSimbolos,
  cambiarTrazado,
  moverVertice,
  type CambiosSimbolo,
} from '../../core/planta/electrico.ts';
import {
  agregarCapa,
  asegurarCapaDibujo,
  borrarCapa,
  cambiarCapa,
  escalarPlanta,
  moverACapa,
  nombreLibre,
} from '../../core/planta/operaciones.ts';
import type { CapaPlanta } from '../../core/model/tipos.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { usePlantaUI } from '../../store/planta.ts';
import { mostrarMensaje } from '../../store/ui.ts';
import { ejecutar, estadoNuevo } from '../tablero3d/acciones.ts';
import { agregarEntidades } from '../../core/planta/operaciones.ts';

/** La capa donde se dibuja: la activa (si existe y no está bloqueada) o "Dibujo", que se crea si hace falta. */
export function capaParaDibujar(): Id | null {
  const p = useProyectoStore.getState().proyecto;
  if (!p) return null;
  const ui = usePlantaUI.getState();
  const activa = p.planta.capas.find((c) => c.id === ui.capaActivaId);
  if (activa) {
    if (activa.bloqueada) {
      mostrarMensaje(`La capa "${activa.nombre}" está bloqueada: elegí otra para dibujar.`, 'error');
      return null;
    }
    return activa.id;
  }
  const ids = ejecutar((pr) => asegurarCapaDibujo(pr));
  const id = ids?.[0] ?? null;
  if (id) ui.set({ capaActivaId: id });
  return id;
}

/** Agrega lo dibujado en la capa activa. */
export function dibujar(entidades: OmitirEn<EntidadPlantaNueva, 'capaId'>[]): Id[] | null {
  const capaId = capaParaDibujar();
  if (!capaId || entidades.length === 0) return null;
  return ejecutar((p) => agregarEntidades(p, entidades.map((e) => ({ ...e, capaId }) as EntidadPlantaNueva)));
}

export function borrarSeleccionPlanta(): void {
  const ui = usePlantaUI.getState();
  if (ui.seleccion.length === 0) return;
  if (ejecutar((p) => borrarDePlanta(p, ui.seleccion))) ui.set({ seleccion: [] });
}

// ---- Lo eléctrico ----

/** Pone el símbolo elegido en la barra: el de tablero con su tablero; los demás, en el circuito activo. */
export function ponerSimbolo(pos: Punto2): void {
  const ui = usePlantaUI.getState();
  const p = useProyectoStore.getState().proyecto;
  if (!p) return;
  const tablero = ui.tipoSimbolo === 'tablero';
  if (tablero && !ui.tableroSimboloId) {
    mostrarMensaje('Elegí qué tablero ponés, en el panel de la derecha.', 'error');
    return;
  }
  const ids = ejecutar((pr) =>
    agregarSimbolo(pr, {
      tipo: ui.tipoSimbolo,
      pos,
      rot: ui.rotSimbolo,
      estado: estadoNuevo(),
      ...(tablero ? { tableroId: ui.tableroSimboloId } : { circuitoId: ui.circuitoActivoId }),
    }),
  );
  if (ids && tablero) {
    // El próximo tablero que falta en la planta, si queda alguno.
    const q = useProyectoStore.getState().proyecto;
    const puestos = new Set(q?.planta.simbolos.map((s) => s.tableroId));
    const siguiente = q?.tableros.find((t) => !puestos.has(t.id))?.id ?? null;
    ui.set(siguiente ? { tableroSimboloId: siguiente } : { tableroSimboloId: null, herramienta: 'seleccionar', seleccion: ids });
  }
}

/** Trazado del circuito activo con los puntos marcados. */
export function trazar(puntos: Punto2[]): boolean {
  const ui = usePlantaUI.getState();
  if (!ui.circuitoActivoId) {
    mostrarMensaje('Elegí el circuito del trazado en el panel de la derecha.', 'error');
    return false;
  }
  const id = ui.circuitoActivoId;
  return ejecutar((p) => agregarTrazado(p, { circuitoId: id, puntos, estado: estadoNuevo() })) !== null;
}

export function estirarTrazado(id: Id, indice: number, punto: Punto2): void {
  ejecutar((p) => moverVertice(p, id, indice, punto));
}

export function editarSimbolo(id: Id, cambios: CambiosSimbolo): void {
  ejecutar((p) => cambiarSimbolo(p, id, cambios));
}

export function editarTrazado(id: Id, cambios: Parameters<typeof cambiarTrazado>[2]): void {
  ejecutar((p) => cambiarTrazado(p, id, cambios));
}

/** Gira 90° los símbolos elegidos. */
export function girarSimbolosElegidos(): void {
  const ui = usePlantaUI.getState();
  const p = useProyectoStore.getState().proyecto;
  const elegidos = p?.planta.simbolos.filter((s) => ui.seleccion.includes(s.id)) ?? [];
  if (elegidos.length === 0) return;
  // Todos en un solo paso de deshacer.
  ejecutar((pr) => {
    let q = pr;
    for (const s of elegidos) {
      const r = cambiarSimbolo(q, s.id, { rot: (s.rot + Math.PI / 2) % (2 * Math.PI) });
      if (!r.ok) return r;
      q = r.proyecto;
    }
    return { ok: true, proyecto: q, ids: elegidos.map((s) => s.id) };
  });
}

export function estadoEnPlanta(ids: readonly Id[], estado: Estado): void {
  ejecutar((p) => cambiarEstadoEnPlanta(p, ids, estado));
}

export function tamanoSimbolos(m: number): void {
  ejecutar((p) => cambiarTamanoSimbolos(p, m));
}

export function pasarSeleccionACapa(capaId: Id): void {
  const ui = usePlantaUI.getState();
  ejecutar((p) => moverACapa(p, ui.seleccion, capaId));
}

export function nuevaCapa(): void {
  const p = useProyectoStore.getState().proyecto;
  if (!p) return;
  const ids = ejecutar((pr) => agregarCapa(pr, nombreLibre(pr.planta.capas, 'Capa')));
  if (ids?.[0]) usePlantaUI.getState().set({ capaActivaId: ids[0] });
}

export function editarCapa(id: Id, cambios: Partial<Pick<CapaPlanta, 'nombre' | 'visible' | 'bloqueada' | 'color'>>): void {
  ejecutar((p) => cambiarCapa(p, id, cambios));
  if (cambios.visible === false || cambios.bloqueada === true) {
    // Lo elegido de una capa que se apaga o se bloquea deja de estar elegido.
    const p = useProyectoStore.getState().proyecto;
    const ui = usePlantaUI.getState();
    const enCapa = new Set(p?.planta.entidades.filter((e) => e.capaId === id).map((e) => e.id));
    if (ui.seleccion.some((x) => enCapa.has(x))) ui.set({ seleccion: ui.seleccion.filter((x) => !enCapa.has(x)) });
  }
}

export function eliminarCapa(id: Id): void {
  if (ejecutar((p) => borrarCapa(p, id))) {
    const ui = usePlantaUI.getState();
    if (ui.capaActivaId === id) ui.set({ capaActivaId: null });
    const p = useProyectoStore.getState().proyecto;
    const quedan = new Set(p?.planta.entidades.map((e) => e.id));
    ui.set({ seleccion: ui.seleccion.filter((x) => quedan.has(x)) });
  }
}

export function corregirEscala(factor: number, base: Punto2): boolean {
  return ejecutar((p) => escalarPlanta(p, factor, base)) !== null;
}
