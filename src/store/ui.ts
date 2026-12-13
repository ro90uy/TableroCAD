import { create } from 'zustand';
import type { FiltroVista } from '../core/model/filtroVista.ts';
import type { Estado, Funcion, Id, Proyecto, TipoProyecto, TipoTerminal } from '../core/model/tipos.ts';

/**
 * Estado de la interfaz: no se guarda en el .tablero ni entra en el historial
 * de deshacer.
 */
export type ModoEdicion = 'relevamiento' | 'proyecto';
export type VistaCamara = 'frontal' | 'isometrica' | 'lateral';

export type Arrastre =
  | { tipo: 'nuevo'; catalogoId: string }
  | { tipo: 'mover'; dispositivoId: Id }
  | { tipo: 'peine'; catalogoId: string };

export type Herramienta = 'seleccionar' | 'cablear';

/** Datos con los que nacen los cables nuevos. */
export interface AjustesCable {
  /** null = todavía no se eligió: hay que elegirla antes de cablear. */
  seccionMm2: number | null;
  /** 'auto' = la sugerida según el borne de origen. */
  funcion: Funcion | 'auto';
  terminal: TipoTerminal;
}

export interface Mensaje {
  texto: string;
  nivel: 'info' | 'error';
  /** Para que el mismo texto repetido vuelva a mostrarse. */
  id: number;
}

interface EstadoUI {
  tableroActivoId: Id | null;
  /** Elementos seleccionados del tablero activo: aparatos, cables o peines. */
  seleccion: Id[];
  herramienta: Herramienta;
  /** Borne de origen del cable que se está tirando. */
  origenCable: { elementoId: Id; borneId: string } | null;
  ajustesCable: AjustesCable;
  modo: ModoEdicion;
  filtro: FiltroVista;
  existenteSemitransparente: boolean;
  mostrarTapa: boolean;
  mostrarPuerta: boolean;
  arrastre: Arrastre | null;
  mensaje: Mensaje | null;
  /** Pedido de vista rápida; `n` cambia en cada pedido para repetir la misma vista. */
  vista: { tipo: VistaCamara; n: number };

  set: (cambios: Partial<Omit<EstadoUI, 'set'>>) => void;
}

export const useUIStore = create<EstadoUI>()((set) => ({
  tableroActivoId: null,
  seleccion: [],
  herramienta: 'seleccionar',
  origenCable: null,
  ajustesCable: { seccionMm2: null, funcion: 'auto', terminal: 'puntera' },
  modo: 'proyecto',
  filtro: 'todo',
  existenteSemitransparente: false,
  mostrarTapa: false,
  mostrarPuerta: false,
  arrastre: null,
  mensaje: null,
  vista: { tipo: 'isometrica', n: 0 },
  set: (cambios) => set(cambios),
}));

/**
 * Estado con el que nace lo que se agrega: en una obra nueva todo es nuevo; en
 * una reforma depende del modo (relevamiento → existente, proyecto → nuevo).
 */
export function estadoParaAgregar(tipoProyecto: TipoProyecto, modo: ModoEdicion): Estado {
  if (tipoProyecto === 'obra_nueva') return 'nuevo';
  return modo === 'relevamiento' ? 'existente' : 'nuevo';
}

/** Al abrir o crear un proyecto: tablero general activo y modo según el tipo. */
export function reiniciarUI(p: Proyecto): void {
  useUIStore.getState().set({
    tableroActivoId: p.tableros.find((t) => t.tipo === 'general')?.id ?? p.tableros[0]?.id ?? null,
    seleccion: [],
    herramienta: 'seleccionar',
    origenCable: null,
    modo: p.meta.tipoProyecto === 'reforma' ? 'relevamiento' : 'proyecto',
    filtro: 'todo',
    arrastre: null,
    mensaje: null,
    vista: { tipo: 'isometrica', n: useUIStore.getState().vista.n + 1 },
  });
}

let contadorMensajes = 0;

export function mostrarMensaje(texto: string, nivel: Mensaje['nivel'] = 'info'): void {
  useUIStore.getState().set({ mensaje: { texto, nivel, id: ++contadorMensajes } });
}
