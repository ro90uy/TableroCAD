/**
 * Autoguardado y proyectos recientes (Fase 7, docs/01 §6).
 *
 * - Autoguardado: cada 60 s, si hay cambios sin guardar, el proyecto se copia
 *   a `autoguardado.json` en la carpeta de datos de la app (AppData\Local).
 *   Se borra al guardar o al abrir o crear otro proyecto. Si la app se cierra
 *   sin guardar (o se cuelga), al volver a abrirla se ofrece recuperarlo.
 * - Recientes: las últimas rutas abiertas o guardadas, en el almacenamiento
 *   local de la ventana.
 *
 * En el navegador (desarrollo), el autoguardado va también al almacenamiento local.
 */
import { deserializarProyecto, serializarProyecto } from '../core/io/serializacion.ts';
import type { Proyecto } from '../core/model/tipos.ts';
import { useProyectoStore } from '../store/proyecto.ts';
import { hayCambiosSinGuardar, useSesionStore } from '../store/sesion.ts';

const enTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const ARCHIVO = 'autoguardado.json';
const CLAVE_LOCAL = 'tablerocad.autoguardado';
const CLAVE_RECIENTES = 'tablerocad.recientes';
export const INTERVALO_AUTOGUARDADO_MS = 60_000;
const MAX_RECIENTES = 8;

export interface Autoguardado {
  /** ISO 8601. */
  fecha: string;
  ruta: string | null;
  nombre: string;
  /** El proyecto serializado (.tablero). */
  proyecto: string;
}

/** Carpeta de datos de la app (AppData\Local\uy.tablerocad.desktop) y la ruta de la copia. */
async function rutaCopia(): Promise<{ carpeta: string; archivo: string }> {
  const { appLocalDataDir, join } = await import('@tauri-apps/api/path');
  const carpeta = await appLocalDataDir();
  return { carpeta, archivo: await join(carpeta, ARCHIVO) };
}

async function escribirCopia(texto: string): Promise<void> {
  if (!enTauri()) {
    localStorage.setItem(CLAVE_LOCAL, texto);
    return;
  }
  const { mkdir, writeTextFile } = await import('@tauri-apps/plugin-fs');
  const { carpeta, archivo } = await rutaCopia();
  await mkdir(carpeta, { recursive: true });
  await writeTextFile(archivo, texto);
}

/** Guarda una copia del proyecto abierto si tiene cambios sin guardar. */
export async function autoguardar(): Promise<boolean> {
  const p = useProyectoStore.getState().proyecto;
  if (!p || !hayCambiosSinGuardar()) return false;
  const copia: Autoguardado = { fecha: new Date().toISOString(), ruta: useSesionStore.getState().ruta, nombre: p.meta.nombre, proyecto: serializarProyecto(p) };
  await escribirCopia(JSON.stringify(copia));
  return true;
}

/** La copia autoguardada, si hay una válida. */
export async function leerAutoguardado(): Promise<Autoguardado | null> {
  try {
    let texto: string | null;
    if (!enTauri()) texto = localStorage.getItem(CLAVE_LOCAL);
    else {
      const { exists, readTextFile } = await import('@tauri-apps/plugin-fs');
      const { archivo } = await rutaCopia();
      texto = (await exists(archivo)) ? await readTextFile(archivo) : null;
    }
    if (!texto) return null;
    const a = JSON.parse(texto) as Partial<Autoguardado>;
    if (typeof a.fecha !== 'string' || typeof a.proyecto !== 'string' || typeof a.nombre !== 'string') return null;
    return { fecha: a.fecha, ruta: typeof a.ruta === 'string' ? a.ruta : null, nombre: a.nombre, proyecto: a.proyecto };
  } catch {
    return null;
  }
}

/** Borra la copia (al guardar, o al abrir o crear otro proyecto). */
export async function borrarAutoguardado(): Promise<void> {
  try {
    if (!enTauri()) {
      localStorage.removeItem(CLAVE_LOCAL);
      return;
    }
    const { exists, remove } = await import('@tauri-apps/plugin-fs');
    const { archivo } = await rutaCopia();
    if (await exists(archivo)) await remove(archivo);
  } catch {
    // Si no se puede borrar, al abrir la app se vuelve a ofrecer; no es un error para el usuario.
  }
}

/** Abre la copia autoguardada como proyecto con cambios sin guardar (en su ruta original, si tenía). */
export function proyectoDeAutoguardado(a: Autoguardado): Proyecto {
  return deserializarProyecto(a.proyecto);
}

/** Empieza el autoguardado periódico. Devuelve la función para pararlo. */
export function iniciarAutoguardado(alFallar: (error: unknown) => void = () => {}): () => void {
  const id = window.setInterval(() => {
    autoguardar().catch(alFallar);
  }, INTERVALO_AUTOGUARDADO_MS);
  return () => window.clearInterval(id);
}

// ---- Recientes ----

export interface Reciente {
  ruta: string;
  nombre: string;
  /** ISO 8601 de la última vez que se abrió o guardó. */
  fecha: string;
}

export function leerRecientes(): Reciente[] {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_RECIENTES) ?? '[]') as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is Reciente => typeof x === 'object' && x !== null && typeof x.ruta === 'string' && typeof x.nombre === 'string' && typeof x.fecha === 'string');
  } catch {
    return [];
  }
}

/** Pone la ruta primera en la lista (sin repetirla). */
export function anotarReciente(ruta: string, nombre: string): void {
  const lista = [{ ruta, nombre, fecha: new Date().toISOString() }, ...leerRecientes().filter((r) => r.ruta.toLowerCase() !== ruta.toLowerCase())].slice(0, MAX_RECIENTES);
  try {
    localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(lista));
  } catch {
    // Sin almacenamiento local no hay recientes; no es un error para el usuario.
  }
}

export function quitarReciente(ruta: string): void {
  try {
    localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(leerRecientes().filter((r) => r.ruta !== ruta)));
  } catch {
    // Igual que arriba.
  }
}
