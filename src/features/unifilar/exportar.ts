/**
 * Exportación del unifilar a SVG (una hoja), a PDF (todas las hojas, una por
 * página) y a DXF (todas las hojas, una al lado de la otra). jsPDF y svg2pdf.js se cargan recién al exportar. Dentro de Tauri se
 * guarda con el diálogo nativo; en el navegador (desarrollo), se descarga.
 */
import type { FormatoHoja, HojaUnifilar } from '../../core/unifilar/hojas.ts';

const enTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Nombre base de archivo a partir del nombre del proyecto, sin caracteres que Windows no admite. */
export function nombreBase(nombreProyecto: string, sufijo: string): string {
  const limpio = `${nombreProyecto} - ${sufijo}`
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/[. ]+$/, '')
    .trim();
  return limpio || 'unifilar';
}

function descargar(datos: BlobPart, tipo: string, nombre: string): void {
  const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function elegirRuta(nombre: string, extension: string, descripcion: string, titulo = 'Exportar unifilar'): Promise<string | null> {
  const { save } = await import('@tauri-apps/plugin-dialog');
  const ruta = await save({ title: titulo, defaultPath: `${nombre}.${extension}`, filters: [{ name: descripcion, extensions: [extension] }] });
  if (ruta === null) return null;
  return ruta.toLowerCase().endsWith(`.${extension}`) ? ruta : `${ruta}.${extension}`;
}

/** true si se exportó (false si el usuario canceló). */
export async function exportarSvg(hoja: HojaUnifilar, nombre: string): Promise<boolean> {
  const texto = `<?xml version="1.0" encoding="UTF-8"?>\n${hoja.svg}\n`;
  if (!enTauri()) {
    descargar(texto, 'image/svg+xml', `${nombre}.svg`);
    return true;
  }
  const ruta = await elegirRuta(nombre, 'svg', 'Imagen SVG');
  if (ruta === null) return false;
  const { writeTextFile } = await import('@tauri-apps/plugin-fs');
  await writeTextFile(ruta, texto);
  return true;
}

/** Arma el PDF con todas las hojas, en el formato elegido y apaisado. */
export async function armarPdf(hojas: readonly HojaUnifilar[], formato: FormatoHoja): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf');
  await import('svg2pdf.js');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: formato.toLowerCase(), compress: true });
  // svg2pdf lee estilos calculados: el SVG tiene que estar en el documento mientras se convierte.
  const caja = document.createElement('div');
  caja.style.cssText = 'position:fixed;left:-10000px;top:0;width:10px;height:10px;overflow:hidden;';
  document.body.appendChild(caja);
  try {
    for (const [i, h] of hojas.entries()) {
      if (i > 0) pdf.addPage(formato.toLowerCase(), 'landscape');
      caja.innerHTML = h.svg;
      const svg = caja.querySelector('svg');
      if (svg) await pdf.svg(svg, { x: 0, y: 0, width: h.anchoMm, height: h.altoMm });
    }
  } finally {
    caja.remove();
  }
  pdf.setProperties({ title: hojas[0]?.titulo ?? 'Unifilar', creator: 'TableroCAD' });
  return new Uint8Array(pdf.output('arraybuffer'));
}

/** DXF con todas las hojas, una al lado de la otra (core/unifilar/dxf.ts). */
export async function exportarDxf(hojas: readonly HojaUnifilar[], nombre: string): Promise<boolean> {
  const { unifilarADxf } = await import('../../core/unifilar/dxf.ts');
  const { codificarDxf } = await import('../../core/planta/dxfSalida.ts');
  return guardarArchivo(codificarDxf(unifilarADxf(hojas)), nombre, 'dxf', 'Dibujo DXF', 'application/dxf', 'Exportar unifilar');
}

export async function exportarPdf(hojas: readonly HojaUnifilar[], formato: FormatoHoja, nombre: string, titulo?: string): Promise<boolean> {
  const bytes = await armarPdf(hojas, formato);
  return guardarArchivo(bytes, nombre, 'pdf', 'Documento PDF', 'application/pdf', titulo);
}

/** Guarda bytes con el diálogo de Guardar (o los descarga en el navegador). true si se guardó. */
export async function guardarArchivo(bytes: Uint8Array, nombre: string, extension: string, descripcion: string, tipoMime: string, titulo?: string): Promise<boolean> {
  if (!enTauri()) {
    descargar(bytes as BlobPart, tipoMime, `${nombre}.${extension}`);
    return true;
  }
  const ruta = await elegirRuta(nombre, extension, descripcion, titulo);
  if (ruta === null) return false;
  const { writeFile } = await import('@tauri-apps/plugin-fs');
  await writeFile(ruta, bytes);
  return true;
}
