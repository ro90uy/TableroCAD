/**
 * Acciones del editor de tableros: aplican las operaciones puras de
 * core/tablero sobre el store y avisan al usuario si algo no se puede.
 */
import { itemAparato } from '../../core/catalogo/catalogo.ts';
import type { Estado, Id, MontajeFondo, Proyecto, Tablero, TipoCircuito } from '../../core/model/tipos.ts';
import {
  agregarConductor,
  agregarEntrada,
  agregarPeine,
  agregarSalidaCircuito,
  borrarConductores,
  borrarPeines,
  funcionSugerida,
} from '../../core/tablero/cableado.ts';
import { primerLugarEnFondo } from '../../core/tablero/fondo.ts';
import {
  agregarDispositivo,
  agregarEnFondo,
  agregarSeccional,
  borrarDispositivos,
  borrarTablero,
  cambiarEstado,
  colocarEnFondo,
  duplicarDispositivos,
  girarEnFondo,
  moverDispositivo,
  type RefElemento,
  type ResultadoOperacion,
} from '../../core/tablero/operaciones.ts';
import { modulosDe, primerLugarLibre } from '../../core/tablero/riel.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { estadoParaAgregar, mostrarMensaje, useUIStore } from '../../store/ui.ts';

/** Aplica una operación; si falla, muestra el motivo. Devuelve los ids afectados o null. */
export function ejecutar(operacion: (p: Proyecto) => ResultadoOperacion): Id[] | null {
  const r = useProyectoStore.getState().aplicar(operacion);
  if (!r.ok) {
    mostrarMensaje(r.motivo, 'error');
    return null;
  }
  return r.ids;
}

export function tableroActivo(): Tablero | undefined {
  const p = useProyectoStore.getState().proyecto;
  const id = useUIStore.getState().tableroActivoId;
  return p?.tableros.find((t) => t.id === id) ?? p?.tableros.find((t) => t.tipo === 'general');
}

/** Estado de lo que se agrega ahora, según el tipo de proyecto y el modo. */
export function estadoNuevo(): Estado {
  const p = useProyectoStore.getState().proyecto;
  return p ? estadoParaAgregar(p.meta.tipoProyecto, useUIStore.getState().modo) : 'nuevo';
}

export function agregarAparato(catalogoId: string, rielId: Id, modulo: number): void {
  const t = tableroActivo();
  if (!t) return;
  const ids = ejecutar((p) => agregarDispositivo(p, { tableroId: t.id, catalogoId, rielId, modulo, estado: estadoNuevo() }));
  if (ids) useUIStore.getState().set({ seleccion: ids });
}

/** Primer lugar libre en los rieles, fila por fila. */
function primerLugarEnRiel(t: Tablero, catalogoId: string, estado: Estado, ignorar?: ReadonlySet<Id>): { rielId: Id; modulo: number } | null {
  const n = modulosDe(catalogoId);
  for (const r of [...t.rieles].sort((a, b) => a.fila - b.fila)) {
    const m = primerLugarLibre(t, r.id, n, estado, 0, ignorar);
    if (m !== null) return { rielId: r.id, modulo: m };
  }
  return null;
}

/**
 * Doble clic en el catálogo: agrega el aparato en el primer lugar libre, fila
 * por fila. Una bornera que no entra en ningún riel va al fondo.
 */
export function agregarEnPrimerLugar(catalogoId: string): void {
  const t = tableroActivo();
  if (!t) return;
  const estado = estadoNuevo();
  const lugar = primerLugarEnRiel(t, catalogoId, estado);
  if (lugar) return agregarAparato(catalogoId, lugar.rielId, lugar.modulo);
  const fondo = itemAparato(catalogoId)?.montajeFondo ? primerLugarEnFondo(t, catalogoId, estado) : null;
  if (fondo) return agregarBorneraEnFondo(catalogoId, fondo);
  mostrarMensaje('No hay lugar libre en el gabinete: agregá una fila o más módulos.', 'error');
}

export function moverAparato(id: Id, rielId: Id, modulo: number): void {
  const t = tableroActivo();
  if (t) ejecutar((p) => moverDispositivo(p, t.id, id, rielId, modulo));
}

export function agregarBorneraEnFondo(catalogoId: string, fondo: MontajeFondo): void {
  const t = tableroActivo();
  if (!t) return;
  const ids = ejecutar((p) => agregarEnFondo(p, { tableroId: t.id, catalogoId, fondo, estado: estadoNuevo() }));
  if (ids) useUIStore.getState().set({ seleccion: ids });
}

export function colocarBorneraEnFondo(id: Id, fondo: MontajeFondo): void {
  const t = tableroActivo();
  if (t) ejecutar((p) => colocarEnFondo(p, t.id, id, fondo));
}

/** Pasa una bornera del riel al primer lugar libre del fondo, o del fondo al primer lugar libre de un riel. */
export function cambiarMontaje(id: Id): void {
  const t = tableroActivo();
  const d = t?.dispositivos.find((x) => x.id === id);
  if (!t || !d) return;
  if (d.rielId === null) {
    const lugar = primerLugarEnRiel(t, d.catalogoId, d.estado, new Set([id]));
    if (!lugar) return mostrarMensaje('No hay lugar libre en los rieles.', 'error');
    moverAparato(id, lugar.rielId, lugar.modulo);
  } else {
    const fondo = primerLugarEnFondo(t, d.catalogoId, d.estado, false, new Set([id]));
    if (!fondo) return mostrarMensaje('No hay lugar libre en el fondo: agrandá el gabinete o dejá lugar fuera de las filas.', 'error');
    colocarBorneraEnFondo(id, fondo);
  }
}

export function girarBornera(id: Id): void {
  const t = tableroActivo();
  if (t) ejecutar((p) => girarEnFondo(p, t.id, id));
}

export function seleccionActual(): Id[] {
  const t = tableroActivo();
  const existentes = new Set(t?.dispositivos.map((d) => d.id));
  return useUIStore.getState().seleccion.filter((id) => existentes.has(id));
}

/** Qué es cada elemento seleccionado del tablero activo. */
export function tipoDeElemento(t: Tablero, id: Id): 'dispositivo' | 'conductor' | 'peine' | null {
  if (t.dispositivos.some((d) => d.id === id)) return 'dispositivo';
  if (t.conductores.some((c) => c.id === id)) return 'conductor';
  if (t.peines.some((pe) => pe.id === id)) return 'peine';
  return null;
}

/** Borra aparatos, cables y peines seleccionados en un solo paso de deshacer. */
export function borrarSeleccion(): void {
  const t = tableroActivo();
  const ids = useUIStore.getState().seleccion;
  if (!t || ids.length === 0) return;
  const de = (tipo: 'dispositivo' | 'conductor' | 'peine') => ids.filter((id) => tipoDeElemento(t, id) === tipo);
  const ok = ejecutar((p) => {
    const r1 = borrarDispositivos(p, t.id, de('dispositivo'));
    if (!r1.ok) return r1;
    const r2 = borrarConductores(r1.proyecto, t.id, de('conductor'));
    if (!r2.ok) return r2;
    return borrarPeines(r2.proyecto, t.id, de('peine'));
  });
  if (ok) useUIStore.getState().set({ seleccion: [] });
}

export function duplicarSeleccion(): void {
  const t = tableroActivo();
  const ids = seleccionActual();
  if (!t || ids.length === 0) return;
  const nuevos = ejecutar((p) => duplicarDispositivos(p, t.id, ids, estadoNuevo()));
  if (nuevos) useUIStore.getState().set({ seleccion: nuevos });
}

export function cambiarEstadoSeleccion(estado: Estado): void {
  const t = tableroActivo();
  if (!t) return;
  const refs: RefElemento[] = useUIStore
    .getState()
    .seleccion.map((id) => ({ id, tipo: tipoDeElemento(t, id) }))
    .filter((x): x is { id: Id; tipo: 'dispositivo' | 'conductor' | 'peine' } => x.tipo !== null)
    .map(({ id, tipo }) => ({ tipo, tableroId: t.id, id }));
  if (refs.length > 0) ejecutar((p) => cambiarEstado(p, refs, estado));
}

// ---- Cableado ----

function datosCableNuevo(origen: { elementoId: Id; borneId: string }, hastaSalida: boolean) {
  const p = useProyectoStore.getState().proyecto;
  const t = tableroActivo();
  const { ajustesCable } = useUIStore.getState();
  if (!p || !t || ajustesCable.seccionMm2 === null) return null;
  return {
    funcion: ajustesCable.funcion === 'auto' ? funcionSugerida(p, t, origen.elementoId, origen.borneId) : ajustesCable.funcion,
    seccionMm2: ajustesCable.seccionMm2,
    terminalDesde: ajustesCable.terminal,
    terminalHasta: hastaSalida ? ('ninguno' as const) : ajustesCable.terminal,
    estado: estadoNuevo(),
  };
}

/** Con la herramienta Cablear: el primer borne es el origen, el segundo crea el cable. */
export function elegirBorneParaCable(elementoId: Id, borneId: string): void {
  const ui = useUIStore.getState();
  const t = tableroActivo();
  if (!t) return;
  if (ui.ajustesCable.seccionMm2 === null) {
    mostrarMensaje('Elegí la sección del cable en el panel de la derecha.', 'error');
    return;
  }
  const origen = ui.origenCable;
  if (!origen || (origen.elementoId === elementoId && origen.borneId === borneId)) {
    ui.set({ origenCable: origen ? null : { elementoId, borneId } });
    return;
  }
  const datos = datosCableNuevo(origen, false);
  if (!datos) return;
  const ids = ejecutar((p) =>
    agregarConductor(p, t.id, { tipo: 'borne', ...origen }, { tipo: 'borne', elementoId, borneId }, datos),
  );
  if (ids) ui.set({ origenCable: null, seleccion: ids });
}

/** Cable desde el borne de origen hasta la salida de un circuito (nuevo o existente). */
export function crearSalida(destino: { circuitoId: Id } | { nombre: string; tipo: TipoCircuito }): void {
  const ui = useUIStore.getState();
  const t = tableroActivo();
  const origen = ui.origenCable;
  if (!t || !origen) return;
  if (ui.ajustesCable.seccionMm2 === null) {
    mostrarMensaje('Elegí la sección del cable en el panel de la derecha.', 'error');
    return;
  }
  const datos = datosCableNuevo(origen, true);
  if (!datos) return;
  const ids = ejecutar((p) => agregarSalidaCircuito(p, t.id, origen, { ...datos, ...destino }));
  if (ids?.[0]) ui.set({ origenCable: null, seleccion: [ids[0]] });
}

/** Cable desde la entrada del tablero (lo que llega de afuera) hasta el borne de origen. */
export function crearEntrada(): void {
  const ui = useUIStore.getState();
  const t = tableroActivo();
  const origen = ui.origenCable;
  if (!t || !origen) return;
  if (ui.ajustesCable.seccionMm2 === null) {
    mostrarMensaje('Elegí la sección del cable en el panel de la derecha.', 'error');
    return;
  }
  const datos = datosCableNuevo(origen, true);
  if (!datos) return;
  const ids = ejecutar((p) => agregarEntrada(p, t.id, origen, datos));
  if (ids?.[0]) ui.set({ origenCable: null, seleccion: [ids[0]] });
}

export function ponerPeine(catalogoId: string, rielId: Id, modulo: number, largoModulos: number): void {
  const t = tableroActivo();
  if (!t) return;
  const ids = ejecutar((p) =>
    agregarPeine(p, t.id, { catalogoId, rielId, modulo, largoModulos, lado: 'superior', seccionEquivalenteMm2: null, estado: estadoNuevo() }),
  );
  if (ids) useUIStore.getState().set({ seleccion: ids });
}

export function cambiarEstadoTablero(tableroId: Id, estado: Estado): void {
  ejecutar((p) => cambiarEstado(p, [{ tipo: 'tablero', id: tableroId }], estado));
}

export function nuevoSeccional(): void {
  const ids = ejecutar((p) => agregarSeccional(p, estadoNuevo()));
  if (ids?.[0]) useUIStore.getState().set({ tableroActivoId: ids[0], seleccion: [] });
}

export function eliminarTablero(id: Id): void {
  if (ejecutar((p) => borrarTablero(p, id))) {
    const general = useProyectoStore.getState().proyecto?.tableros.find((t) => t.tipo === 'general');
    useUIStore.getState().set({ tableroActivoId: general?.id ?? null, seleccion: [] });
  }
}
