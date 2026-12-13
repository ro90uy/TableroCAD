/**
 * PDF de la memoria de cálculo: los bloques de core/memoria en A4 vertical
 * (títulos, párrafos, datos, tablas que siguen en la página siguiente con su
 * encabezado, listas), y después las hojas del unifilar y de la planta.
 * jsPDF y svg2pdf.js se cargan recién al exportar.
 */
import type { jsPDF as JsPdf } from 'jspdf';
import { aWinAnsi, type BloqueMemoria, type MemoriaCalculo } from '../../core/memoria/memoria.ts';
import type { HojaUnifilar } from '../../core/unifilar/hojas.ts';

const X0 = 18;
const ANCHO = 210 - 2 * X0;
const ARRIBA = 18;
const ABAJO = 297 - 16;
const NEGRO: [number, number, number] = [26, 26, 26];
const GRIS: [number, number, number] = [110, 110, 110];
const MM_POR_PT = 0.3528;
const alto = (pt: number) => pt * MM_POR_PT * 1.3;

class Pagina {
  y = ARRIBA;
  readonly pdf: JsPdf;
  constructor(pdf: JsPdf) {
    this.pdf = pdf;
  }

  nueva(): void {
    this.pdf.addPage('a4', 'portrait');
    this.y = ARRIBA;
  }

  /** Pasa de página si no entra `h` mm. true si pasó. */
  asegurar(h: number): boolean {
    if (this.y + h <= ABAJO) return false;
    this.nueva();
    return true;
  }

  fuente(pt: number, estilo: 'normal' | 'bold' = 'normal', color = NEGRO): void {
    this.pdf.setFont('helvetica', estilo);
    this.pdf.setFontSize(pt);
    this.pdf.setTextColor(...color);
  }

  lineas(texto: string, ancho: number): string[] {
    return this.pdf.splitTextToSize(aWinAnsi(texto), ancho) as string[];
  }

  parrafo(texto: string, pt: number, estilo: 'normal' | 'bold' = 'normal', color = NEGRO, sangria = 0): void {
    this.fuente(pt, estilo, color);
    for (const l of this.lineas(texto, ANCHO - sangria)) {
      this.asegurar(alto(pt));
      this.pdf.text(l, X0 + sangria, this.y + pt * MM_POR_PT);
      this.y += alto(pt);
    }
  }
}

function tabla(pg: Pagina, b: Extract<BloqueMemoria, { tipo: 'tabla' }>): void {
  const pdf = pg.pdf;
  const pt = 7;
  const total = b.columnas.reduce((s, c) => s + c.peso, 0);
  const anchos = b.columnas.map((c) => (c.peso / total) * ANCHO);
  const celda = (textos: string[], negrita: boolean, fondo: boolean) => {
    pg.fuente(pt, negrita ? 'bold' : 'normal');
    const partes = textos.map((t, i) => pg.lineas(t, (anchos[i] as number) - 2));
    const h = Math.max(...partes.map((x) => x.length)) * alto(pt) + 1.6;
    return { partes, h, fondo };
  };
  const dibujar = (c: ReturnType<typeof celda>) => {
    if (c.fondo) {
      pdf.setFillColor(233, 236, 239);
      pdf.rect(X0, pg.y, ANCHO, c.h, 'F');
    }
    pg.fuente(pt, c.fondo ? 'bold' : 'normal');
    let x = X0;
    c.partes.forEach((lineas, i) => {
      const w = anchos[i] as number;
      const al = b.columnas[i]?.alinear ?? 'izquierda';
      lineas.forEach((l, k) => {
        const ty = pg.y + 0.8 + k * alto(pt) + pt * MM_POR_PT;
        if (al === 'derecha') pdf.text(l, x + w - 1, ty, { align: 'right' });
        else if (al === 'centro') pdf.text(l, x + w / 2, ty, { align: 'center' });
        else pdf.text(l, x + 1, ty);
      });
      x += w;
    });
    pdf.setDrawColor(200, 200, 200);
    pdf.setLineWidth(0.15);
    pdf.line(X0, pg.y + c.h, X0 + ANCHO, pg.y + c.h);
    pg.y += c.h;
  };
  const encabezado = celda(
    b.columnas.map((c) => c.titulo),
    true,
    true,
  );
  pg.asegurar(encabezado.h + alto(pt) * 2);
  dibujar(encabezado);
  for (const f of b.filas) {
    const c = celda(f, false, false);
    // La tabla sigue en la página siguiente con su encabezado.
    if (pg.asegurar(c.h)) dibujar(encabezado);
    dibujar(c);
  }
  pg.y += 2;
}

function bloque(pg: Pagina, b: BloqueMemoria): void {
  switch (b.tipo) {
    case 'titulo':
      if (b.nivel === 1) {
        pg.parrafo(b.texto, 17, 'bold');
        pg.pdf.setDrawColor(31, 95, 174);
        pg.pdf.setLineWidth(0.6);
        pg.pdf.line(X0, pg.y + 1, X0 + ANCHO, pg.y + 1);
        pg.y += 5;
      } else if (b.nivel === 2) {
        // Que un título no quede solo al pie de la página.
        pg.asegurar(22);
        pg.y += 3;
        pg.parrafo(b.texto, 12.5, 'bold', [31, 95, 174]);
        pg.y += 1.5;
      } else {
        pg.asegurar(16);
        pg.y += 2;
        pg.parrafo(b.texto, 9.5, 'bold');
        pg.y += 0.8;
      }
      break;
    case 'parrafo':
      pg.parrafo(b.texto, b.suave ? 8 : 9, 'normal', b.suave ? GRIS : NEGRO);
      pg.y += 1.5;
      break;
    case 'lista':
      for (const item of b.items) {
        pg.fuente(9);
        pg.asegurar(alto(9));
        pg.pdf.text('•', X0 + 1, pg.y + 9 * MM_POR_PT);
        pg.parrafo(item, 9, 'normal', NEGRO, 5);
        pg.y += 0.6;
      }
      pg.y += 1;
      break;
    case 'datos':
      for (const [k, v] of b.filas) {
        pg.fuente(9, 'bold', GRIS);
        const ks = pg.lineas(k, 50);
        pg.fuente(9);
        const vs = pg.lineas(v, ANCHO - 54);
        const h = Math.max(ks.length, vs.length) * alto(9);
        pg.asegurar(h);
        pg.fuente(9, 'bold', GRIS);
        ks.forEach((l, i) => pg.pdf.text(l, X0, pg.y + i * alto(9) + 9 * MM_POR_PT));
        pg.fuente(9);
        vs.forEach((l, i) => pg.pdf.text(l, X0 + 54, pg.y + i * alto(9) + 9 * MM_POR_PT));
        pg.y += h + 0.6;
      }
      pg.y += 1.5;
      break;
    case 'tabla':
      tabla(pg, b);
      break;
    case 'salto':
      if (pg.y > ARRIBA + 1) pg.nueva();
      break;
  }
}

/** Arma el PDF: la memoria en A4 vertical y, al final, las hojas (unifilar y planta) en su tamaño. */
export async function armarMemoriaPdf(memoria: MemoriaCalculo, hojas: readonly HojaUnifilar[]): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf');
  await import('svg2pdf.js');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pg = new Pagina(pdf);
  for (const b of memoria.bloques) bloque(pg, b);
  const paginasTexto = pdf.getNumberOfPages();

  // Pie de las páginas de texto.
  for (let i = 1; i <= paginasTexto; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(...GRIS);
    pdf.text(aWinAnsi(memoria.titulo), X0, 297 - 9);
    pdf.text(`Página ${i} de ${paginasTexto}`, X0 + ANCHO, 297 - 9, { align: 'right' });
  }

  // Hojas del unifilar y de la planta (svg2pdf lee estilos: el SVG tiene que estar en el documento).
  const caja = document.createElement('div');
  caja.style.cssText = 'position:fixed;left:-10000px;top:0;width:10px;height:10px;overflow:hidden;';
  document.body.appendChild(caja);
  try {
    for (const h of hojas) {
      pdf.addPage([h.anchoMm, h.altoMm], h.anchoMm > h.altoMm ? 'landscape' : 'portrait');
      caja.innerHTML = h.svg;
      const svg = caja.querySelector('svg');
      if (svg) await pdf.svg(svg, { x: 0, y: 0, width: h.anchoMm, height: h.altoMm });
    }
  } finally {
    caja.remove();
  }
  pdf.setProperties({ title: aWinAnsi(memoria.titulo), creator: 'TableroCAD' });
  return new Uint8Array(pdf.output('arraybuffer'));
}
