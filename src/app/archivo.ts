/**
 * Nuevo / Abrir / Guardar proyectos .tablero.
 *
 * Es la única parte que toca el disco: usa los diálogos nativos
 * (@tauri-apps/plugin-dialog) y el sistema de archivos (@tauri-apps/plugin-fs).
 * Las rutas que el usuario elige en un diálogo quedan habilitadas para leer o
 * escribir; no se da acceso general al disco.
 */
import { ask, message, open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { ErrorArchivoProyecto } from '../core/io/errores.ts';
import {
  conExtensionProyecto,
  deserializarProyecto,
  EXTENSION_PROYECTO,
  nombreArchivoSugerido,
  serializarProyecto,
} from '../core/io/serializacion.ts';
import { crearProyectoVacio, type OpcionesProyectoNuevo } from '../core/model/fabricas.ts';
import type { Proyecto } from '../core/model/tipos.ts';
import { cargarEnEditor, useProyectoStore } from '../store/proyecto.ts';
import { hayCambiosSinGuardar, useSesionStore } from '../store/sesion.ts';
import { reiniciarUI } from '../store/ui.ts';
import { anotarReciente, borrarAutoguardado, proyectoDeAutoguardado, quitarReciente, type Autoguardado } from './autoguardado.ts';

const FILTROS = [{ name: 'Proyecto de TableroCAD', extensions: [EXTENSION_PROYECTO] }];

/** Muestra un error en un diálogo nativo (o en un alert si no corre dentro de Tauri). */
export async function mostrarError(contexto: string, error: unknown): Promise<void> {
  const detalle = error instanceof Error ? error.message : String(error);
  const texto = error instanceof ErrorArchivoProyecto ? detalle : `${contexto}.\n\n${detalle}`;
  try {
    await message(texto, { title: 'TableroCAD', kind: 'error' });
  } catch {
    window.alert(texto);
  }
}

/** true si se puede seguir (no había cambios o el usuario aceptó descartarlos). */
export async function confirmarDescartarCambios(): Promise<boolean> {
  if (!hayCambiosSinGuardar()) return true;
  return ask('El proyecto actual tiene cambios sin guardar. ¿Querés descartarlos?', {
    title: 'TableroCAD',
    kind: 'warning',
    okLabel: 'Descartar cambios',
    cancelLabel: 'Cancelar',
  });
}

/** Pregunta Sí/No con un diálogo nativo (o confirm() si no corre dentro de Tauri). */
export async function confirmar(texto: string, okLabel: string): Promise<boolean> {
  try {
    return await ask(texto, { title: 'TableroCAD', kind: 'warning', okLabel, cancelLabel: 'Cancelar' });
  } catch {
    return window.confirm(texto);
  }
}

function ponerEnEditor(proyecto: Proyecto, ruta: string | null): void {
  cargarEnEditor(proyecto);
  reiniciarUI(proyecto);
  useSesionStore.getState().marcarGuardado(proyecto, ruta);
  if (ruta) anotarReciente(ruta, proyecto.meta.nombre);
  // La copia autoguardada era del proyecto anterior: ya no hace falta.
  void borrarAutoguardado();
}

/** Abre un proyecto reciente. Si el archivo está fuera de las carpetas habilitadas, lo pide con el diálogo. */
export async function abrirReciente(ruta: string): Promise<void> {
  try {
    if (!(await confirmarDescartarCambios())) return;
    let texto: string;
    try {
      texto = await readTextFile(ruta);
    } catch (error) {
      const detalle = String(error instanceof Error ? error.message : error).toLowerCase();
      if (/(not allowed|forbidden|denied|scope)/.test(detalle)) {
        // Fuera de la carpeta del usuario: el diálogo (ya parado en el archivo) habilita leerlo.
        const elegida = await open({ title: 'Abrir proyecto', filters: FILTROS, multiple: false, directory: false, defaultPath: ruta });
        if (elegida === null) return;
        ponerEnEditor(deserializarProyecto(await readTextFile(elegida)), elegida);
        return;
      }
      quitarReciente(ruta);
      throw new Error(`No se encontró el archivo ${ruta}. Se sacó de la lista de recientes.`, { cause: error });
    }
    ponerEnEditor(deserializarProyecto(texto), ruta);
  } catch (error) {
    await mostrarError('No se pudo abrir el proyecto', error);
  }
}

/** Recupera la copia autoguardada: queda abierta con cambios sin guardar (en su archivo, si tenía). */
export function recuperarAutoguardado(a: Autoguardado): void {
  const proyecto = proyectoDeAutoguardado(a);
  cargarEnEditor(proyecto);
  reiniciarUI(proyecto);
  useSesionStore.setState({ ruta: a.ruta, proyectoGuardado: null });
}

/** Crea un proyecto vacío. La confirmación de cambios se pide antes de abrir el diálogo. */
export function crearProyectoNuevo(opciones: OpcionesProyectoNuevo): void {
  ponerEnEditor(crearProyectoVacio(opciones), null);
}

export async function abrirProyecto(): Promise<void> {
  try {
    if (!(await confirmarDescartarCambios())) return;
    const ruta = await open({
      title: 'Abrir proyecto',
      filters: FILTROS,
      multiple: false,
      directory: false,
    });
    if (ruta === null) return;
    const proyecto = deserializarProyecto(await readTextFile(ruta));
    ponerEnEditor(proyecto, ruta);
  } catch (error) {
    await mostrarError('No se pudo abrir el proyecto', error);
  }
}

async function escribir(proyecto: Proyecto, ruta: string): Promise<void> {
  await writeTextFile(ruta, serializarProyecto(proyecto));
  useSesionStore.getState().marcarGuardado(proyecto, ruta);
  anotarReciente(ruta, proyecto.meta.nombre);
  void borrarAutoguardado();
}

/** Guarda en la ruta actual, o pregunta dónde si el proyecto es nuevo. true si se guardó. */
export async function guardarProyecto(): Promise<boolean> {
  const { ruta } = useSesionStore.getState();
  if (ruta === null) return guardarProyectoComo();
  const { proyecto } = useProyectoStore.getState();
  if (proyecto === null) return false;
  try {
    await escribir(proyecto, ruta);
    return true;
  } catch (error) {
    await mostrarError('No se pudo guardar el proyecto', error);
    return false;
  }
}

export async function guardarProyectoComo(): Promise<boolean> {
  const { proyecto } = useProyectoStore.getState();
  if (proyecto === null) return false;
  try {
    const elegida = await save({
      title: 'Guardar proyecto',
      filters: FILTROS,
      defaultPath: nombreArchivoSugerido(proyecto.meta.nombre),
    });
    if (elegida === null) return false;
    await escribir(proyecto, conExtensionProyecto(elegida));
    return true;
  } catch (error) {
    await mostrarError('No se pudo guardar el proyecto', error);
    return false;
  }
}
