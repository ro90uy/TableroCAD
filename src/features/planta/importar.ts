/**
 * Elegir y leer un DXF: dentro de Tauri con el diálogo nativo (solo se lee el
 * archivo elegido); en el navegador (desarrollo), con un selector de archivo.
 */
import { convertirDxf, decodificarDxf, leerDxf, type ConversionDxf } from '../../core/planta/dxf.ts';

const enTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function elegirEnNavegador(): Promise<{ nombre: string; bytes: Uint8Array } | null> {
  return new Promise((resolver) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.dxf';
    input.onchange = async () => {
      const f = input.files?.[0];
      resolver(f ? { nombre: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
    };
    input.oncancel = () => resolver(null);
    input.click();
  });
}

async function elegirArchivo(): Promise<{ nombre: string; bytes: Uint8Array } | null> {
  if (!enTauri()) return elegirEnNavegador();
  const { open } = await import('@tauri-apps/plugin-dialog');
  const ruta = await open({ title: 'Importar planta DXF', filters: [{ name: 'Dibujo DXF', extensions: ['dxf', 'DXF'] }], multiple: false, directory: false });
  if (ruta === null) return null;
  const { readFile } = await import('@tauri-apps/plugin-fs');
  return { nombre: ruta.split(/[\\/]/).pop() ?? ruta, bytes: await readFile(ruta) };
}

/** Pide un DXF y lo convierte (en sus unidades). null si el usuario canceló. Lanza ErrorDxf si no se puede leer. */
export async function elegirDxf(alLeer: () => void): Promise<{ nombre: string; conversion: ConversionDxf } | null> {
  const archivo = await elegirArchivo();
  if (!archivo) return null;
  alLeer();
  // Deja que la interfaz muestre "Leyendo…" antes del trabajo pesado.
  await new Promise((r) => setTimeout(r, 30));
  const conversion = convertirDxf(leerDxf(decodificarDxf(archivo.bytes)));
  return { nombre: archivo.nombre, conversion };
}
