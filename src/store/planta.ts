import { create } from 'zustand';
import type { Id, TipoSimboloPlanta } from '../core/model/tipos.ts';
import { SNAPS_POR_DEFECTO, type OpcionesSnap } from '../core/planta/snaps.ts';

/**
 * Estado de la interfaz de la planta: no se guarda en el .tablero ni entra en
 * el historial. Los valores de dibujo (espesor de muro, altura de texto) son
 * solo puntos de partida que el usuario cambia; no son normativos.
 */
export type HerramientaPlanta = 'seleccionar' | 'linea' | 'polilinea' | 'rectangulo' | 'arco' | 'muro' | 'texto' | 'cota' | 'medir' | 'simbolo' | 'trazado';

interface EstadoPlantaUI {
  herramienta: HerramientaPlanta;
  snaps: OpcionesSnap;
  /** Snaps activos en general (F3). */
  conSnaps: boolean;
  /** Modo ortogonal (F8). */
  orto: boolean;
  capaActivaId: Id | null;
  seleccion: Id[];
  /** m */
  espesorMuro: number;
  /** m */
  alturaTexto: number;
  /** Toda la planta en gris, para que resalte lo eléctrico. */
  plantaGris: boolean;
  /** Pedido de encuadrar todo; `n` cambia en cada pedido. */
  encuadre: number;
  /** Símbolo que se pone con la herramienta Símbolo. */
  tipoSimbolo: TipoSimboloPlanta;
  /** Giro del símbolo que se va a poner (radianes). */
  rotSimbolo: number;
  /** Tablero que representa el próximo símbolo de tablero. */
  tableroSimboloId: Id | null;
  /** Circuito de los símbolos y trazados que se dibujan. */
  circuitoActivoId: Id | null;
  set: (cambios: Partial<Omit<EstadoPlantaUI, 'set'>>) => void;
}

export const usePlantaUI = create<EstadoPlantaUI>()((set) => ({
  herramienta: 'seleccionar',
  snaps: SNAPS_POR_DEFECTO,
  conSnaps: true,
  orto: false,
  capaActivaId: null,
  seleccion: [],
  espesorMuro: 0.15,
  alturaTexto: 0.2,
  plantaGris: false,
  encuadre: 0,
  tipoSimbolo: 'luz',
  rotSimbolo: 0,
  tableroSimboloId: null,
  circuitoActivoId: null,
  set: (cambios) => set(cambios),
}));
