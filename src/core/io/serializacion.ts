import type { Proyecto } from '../model/tipos.ts';
import { ErrorArchivoProyecto } from './errores.ts';
import { migrar } from './migraciones.ts';
import { esObjeto, validarProyecto } from './validacion.ts';

/** Extensión de los archivos de proyecto, sin el punto. */
export const EXTENSION_PROYECTO = 'tablero';

/** JSON indentado: el archivo se puede leer y comparar a mano. */
export function serializarProyecto(proyecto: Proyecto): string {
  return `${JSON.stringify(proyecto, null, 2)}\n`;
}

/** Lee el texto de un .tablero, lo migra a la versión actual y lo valida. */
export function deserializarProyecto(texto: string): Proyecto {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new ErrorArchivoProyecto('El archivo está dañado o no es un proyecto de TableroCAD (no es JSON válido).');
  }
  if (!esObjeto(datos)) {
    throw new ErrorArchivoProyecto('El archivo no contiene un proyecto de TableroCAD.');
  }
  return validarProyecto(migrar(datos));
}

/**
 * Nombre de archivo sugerido a partir del nombre del proyecto: reemplaza los
 * caracteres que Windows no admite en un nombre de archivo.
 */
export function nombreArchivoSugerido(nombreProyecto: string): string {
  const limpio = nombreProyecto
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/[. ]+$/, '')
    .trim();
  return `${limpio || 'proyecto'}.${EXTENSION_PROYECTO}`;
}

/** Agrega la extensión .tablero si el nombre elegido no la tiene. */
export function conExtensionProyecto(ruta: string): string {
  return ruta.toLowerCase().endsWith(`.${EXTENSION_PROYECTO}`) ? ruta : `${ruta}.${EXTENSION_PROYECTO}`;
}
