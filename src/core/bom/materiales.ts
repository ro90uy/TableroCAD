/**
 * Lista de materiales (Fase 7, docs/01 §5). Se deriva del modelo y cuenta
 * solo lo nuevo; con `cual: 'retirar'` arma la lista de desmontaje (lo que
 * está marcado "a retirar"). Lo existente que queda no figura en ninguna.
 *
 * - Gabinetes, aparatos (por tipo, polos, In y curva), borneras y peines, por tablero.
 * - Cableado del tablero: metros por sección y color, estimados por el
 *   recorrido ortogonal entre bornes (más 10 cm por cable).
 * - Cables de los circuitos: metros por aislación, sección y color. El largo
 *   es el total de sus trazados en la planta (con el margen de subidas y
 *   bajadas) o la longitud cargada a mano; la sección, la del cálculo.
 * - Terminales por tipo y sección.
 * - Bocas de la planta: puntos de luz, tomas, llaves y cajas de paso.
 *
 * A los cables se les suma el desperdicio del proyecto. Lo que no se puede
 * contar por falta de un dato queda en `faltan`, sin inventar nada.
 */
import type { ResultadoProyecto } from '../calc/tipos.ts';
import { CATALOGO, colorPuntera, itemGabinete, itemPeine } from '../catalogo/catalogo.ts';
import { colocacion, geometriaGabinete, puntoColocado } from '../catalogo/gabinete.ts';
import type { Catalogo } from '../catalogo/tipos.ts';
import { filtrarProyecto } from '../model/filtroVista.ts';
import type { Circuito, Conductor, Dispositivo, Estado, ExtremoConductor, Funcion, Id, Proyecto, Tablero, TipoConducto, TipoTerminal } from '../model/tipos.ts';
import { colorPorFuncion, type ContextoColor } from '../norma/consultas.ts';
import { fmt } from '../norma/dato.ts';
import type { NormaUte } from '../norma/tipos.ts';
import { medirCircuito } from '../planta/longitud.ts';
import { NOMBRE_SIMBOLO } from '../planta/simbolos.ts';
import { colorDeConductor, contextoDeTablero } from '../tablero/cableado.ts';
import { tableroDeDucto } from '../tablero/ductos.ts';

/** Tipo de conducto en la lista de materiales. */
const NOMBRE_CONDUCTO: Record<TipoConducto, string> = {
  aislante_liviano: 'aislante liviano (PVC)',
  aislante_mediano: 'aislante mediano (PVC)',
  aislante_pesado: 'aislante pesado (PVC)',
  metalico_liviano: 'metálico liviano',
  metalico_pesado: 'metálico pesado',
};

export type CategoriaMaterial = 'gabinetes' | 'aparatos' | 'borneras' | 'peines' | 'cableado_tablero' | 'cables_circuitos' | 'canalizaciones' | 'terminales' | 'bocas';

export const NOMBRE_CATEGORIA: Record<CategoriaMaterial, string> = {
  gabinetes: 'Gabinetes',
  aparatos: 'Aparatos',
  borneras: 'Borneras',
  peines: 'Peines',
  cableado_tablero: 'Cableado del tablero (estimado)',
  cables_circuitos: 'Cables de los circuitos',
  canalizaciones: 'Canalizaciones (ductos)',
  terminales: 'Terminales',
  bocas: 'Bocas de la instalación',
};
const ORDEN: readonly CategoriaMaterial[] = ['gabinetes', 'aparatos', 'borneras', 'peines', 'cableado_tablero', 'cables_circuitos', 'canalizaciones', 'terminales', 'bocas'];

export interface FilaMaterial {
  categoria: CategoriaMaterial;
  descripcion: string;
  unidad: 'u' | 'm';
  /** Cantidad por tablero (id). */
  porTablero: Record<Id, number>;
  total: number;
}

export interface ListaMateriales {
  cual: 'nuevo' | 'retirar';
  tableros: { id: Id; nombre: string }[];
  filas: FilaMaterial[];
  /** Lo que no se pudo contar o medir, y por qué. */
  faltan: string[];
  /** Desperdicio sumado a los cables (%). */
  desperdicioPct: number;
}

/** Holgura por cable del tablero (curvas y pelado), en mm. */
const HOLGURA_CABLE_MM = 100;

class Acumulador {
  private filas = new Map<string, FilaMaterial>();
  sumar(categoria: CategoriaMaterial, descripcion: string, unidad: 'u' | 'm', tableroId: Id, cantidad: number): void {
    const clave = `${categoria}|${descripcion}|${unidad}`;
    let f = this.filas.get(clave);
    if (!f) {
      f = { categoria, descripcion, unidad, porTablero: {}, total: 0 };
      this.filas.set(clave, f);
    }
    f.porTablero[tableroId] = (f.porTablero[tableroId] ?? 0) + cantidad;
    f.total += cantidad;
  }
  lista(): FilaMaterial[] {
    return [...this.filas.values()].sort(
      (a, b) => ORDEN.indexOf(a.categoria) - ORDEN.indexOf(b.categoria) || a.descripcion.localeCompare(b.descripcion, 'es', { numeric: true }),
    );
  }
}

const mm2 = (s: number) => `${fmt(s)} mm²`;

/** Descripción de un aparato con sus datos: "Interruptor termomagnético 1P+N · 16 A · curva C". */
function descripcionAparato(d: Dispositivo, nombre: string, faltan: string[], donde: string): string {
  const partes = [nombre];
  const pr = d.params;
  const num = (k: string) => (typeof pr[k] === 'number' && Number.isFinite(pr[k]) ? (pr[k] as number) : null);
  const txt = (k: string) => (typeof pr[k] === 'string' && pr[k] !== '' ? (pr[k] as string) : null);
  if ('in' in pr || nombre.startsWith('Interruptor') || nombre.startsWith('Protector de tensión')) {
    const inA = num('in');
    if (inA === null) faltan.push(`${donde}: In sin cargar en "${nombre}${d.etiqueta ? ` ${d.etiqueta}` : ''}"`);
    partes.push(inA === null ? 'In sin cargar' : `${fmt(inA)} A`);
  }
  if (txt('curva')) partes.push(`curva ${txt('curva')}`);
  if (num('idn') !== null) partes.push(`${fmt(num('idn') as number)} mA`);
  if (txt('claseDif')) partes.push(`tipo ${txt('claseDif')}`);
  if (num('icn') !== null) partes.push(`${fmt(num('icn') as number)} A de poder de corte`);
  // Protector de tensión y de sobretensiones transitorias.
  if (num('uminV') !== null || num('umaxV') !== null) partes.push(`corta fuera de ${num('uminV') === null ? '?' : fmt(num('uminV') as number)}–${num('umaxV') === null ? '?' : fmt(num('umaxV') as number)} V`);
  if (txt('tipoDps')) partes.push(`tipo ${txt('tipoDps')}`);
  if (num('inKa') !== null) partes.push(`In ${fmt(num('inKa') as number)} kA`);
  if (num('imaxKa') !== null) partes.push(`Imax ${fmt(num('imaxKa') as number)} kA`);
  if (num('upKv') !== null) partes.push(`Up ${fmt(num('upKv') as number)} kV`);
  if (num('ucV') !== null) partes.push(`Uc ${fmt(num('ucV') as number)} V`);
  return partes.join(' · ');
}

/** Largo estimado de un cable del tablero (m). */
function largoCableTablero(t: Tablero, c: Conductor, catalogo: Catalogo): number {
  const geo = geometriaGabinete(t.gabinete, itemGabinete(t.gabinete.catalogoId, catalogo));
  const filaDe = new Map(t.rieles.map((r) => [r.id, r.fila]));
  const pos = (e: ExtremoConductor): { p: [number, number, number]; superior: boolean } | null => {
    if (e.tipo !== 'borne') return null;
    const d = t.dispositivos.find((x) => x.id === e.elementoId);
    const item = d ? catalogo.aparatos.get(d.catalogoId) : undefined;
    const b = item?.bornes.find((x) => x.id === e.borneId);
    const col = d && item ? colocacion(geo, d, item, filaDe) : null;
    if (!item || !b || !col) return null;
    return { p: puntoColocado(col, item, b.posMm), superior: b.lado === 'superior' };
  };
  const a = pos(c.desde);
  const b = pos(c.hasta);
  let mm: number;
  if (a && b) mm = Math.abs(a.p[0] - b.p[0]) + Math.abs(a.p[1] - b.p[1]) + Math.abs(a.p[2] - b.p[2]);
  else {
    // Salida a circuito o entrada: del borne al borde del gabinete (arriba o abajo).
    const x = a ?? b;
    if (!x) return 0;
    mm = x.superior ? geo.alto - x.p[1] : x.p[1];
  }
  return (mm + HOLGURA_CABLE_MM) / 1000;
}

const NOMBRE_TERMINAL: Record<Exclude<TipoTerminal, 'ninguno'>, string> = {
  puntera: 'Puntera preaislada',
  ojal: 'Terminal de ojal',
  horquilla: 'Terminal de horquilla',
  pin: 'Terminal de pin',
};

function contextoDeCircuito(p: Proyecto, c: Circuito): ContextoColor {
  if (c.fases.length === 1) return { sistema: 'monofasico', fases: c.fases };
  if (c.fases.length === 2) return { sistema: 'monofasico_entre_fases', fases: c.fases };
  if (c.fases.length === 3) return { sistema: 'trifasico', fases: c.fases };
  const t = p.tableros.find((x) => x.id === c.tableroId);
  return t ? contextoDeTablero(p, t) : { sistema: 'monofasico' };
}

export interface OpcionesMateriales {
  catalogo?: Catalogo;
}

/**
 * Lista de materiales (`'nuevo'`) o de desmontaje (`'retirar'`).
 * `res`: el cálculo del estado final (de ahí salen las secciones de los circuitos nuevos).
 */
export function listaMateriales(p: Proyecto, res: ResultadoProyecto | null, norma: NormaUte | null, cual: 'nuevo' | 'retirar', op: OpcionesMateriales = {}): ListaMateriales {
  const catalogo = op.catalogo ?? CATALOGO;
  const estado: Estado = cual;
  const es = (x: { estado: Estado }) => x.estado === estado;
  const acc = new Acumulador();
  const faltan: string[] = [];
  const desperdicio = 1 + p.config.desperdicioCablePct / 100;
  const nombreColor = (clave: string | null) => (clave ? (catalogo.paleta.colores.get(clave)?.nombre ?? clave).toLowerCase() : 'color sin dato');

  for (const t of p.tableros) {
    const donde = `Tablero "${t.nombre}"`;
    // Gabinete: el de un tablero nuevo (o el de uno que se retira).
    if (es(t)) {
      const geo = geometriaGabinete(t.gabinete, itemGabinete(t.gabinete.catalogoId, catalogo));
      const g = t.gabinete;
      acc.sumar(
        'gabinetes',
        `Gabinete ${g.montaje === 'embutir' ? 'de embutir' : 'exterior'}, ${g.filas} fila${g.filas === 1 ? '' : 's'} de ${g.modulosPorFila} módulos (${fmt(Math.round(geo.ancho))} × ${fmt(Math.round(geo.alto))} × ${fmt(Math.round(geo.prof))} mm)`,
        'u',
        t.id,
        1,
      );
    }
    for (const d of t.dispositivos) {
      if (!es(d)) continue;
      const item = catalogo.aparatos.get(d.catalogoId);
      if (!item) {
        faltan.push(`${donde}: aparato "${d.catalogoId}" que no está en el catálogo`);
        continue;
      }
      const bornera = item.tipo.startsWith('bornera');
      acc.sumar(bornera ? 'borneras' : 'aparatos', bornera ? item.nombre : descripcionAparato(d, item.nombre, faltan, donde), 'u', t.id, 1);
    }
    for (const pe of t.peines) {
      if (!es(pe)) continue;
      const item = itemPeine(pe.catalogoId, catalogo);
      acc.sumar('peines', `${item?.nombre ?? pe.catalogoId}, ${pe.largoModulos} módulos`, 'u', t.id, 1);
    }
    for (const c of t.conductores) {
      if (!es(c)) continue;
      const color = norma ? colorDeConductor(p, t, c, norma).clave : c.color;
      const largo = largoCableTablero(t, c, catalogo) * desperdicio;
      acc.sumar('cableado_tablero', `Cable unipolar ${mm2(c.seccionMm2)}, ${nombreColor(color)}`, 'm', t.id, largo);
      for (const term of [c.terminalDesde, c.terminalHasta]) {
        if (term === 'ninguno') continue;
        const collar = term === 'puntera' ? colorPuntera(c.seccionMm2, p.config.esquemaColoresPunteras, catalogo) : null;
        acc.sumar('terminales', `${NOMBRE_TERMINAL[term]} ${mm2(c.seccionMm2)}${collar ? ` (${nombreColor(collar)})` : ''}`, 'u', t.id, 1);
      }
    }
  }

  // Cables de los circuitos: los trazados que quedan (nuevo) o todos (retirar).
  const vista = cual === 'nuevo' ? filtrarProyecto(p, 'final') : p;
  const it = p.suministro.esquemaTierra === 'IT';
  for (const c of p.circuitos) {
    if (!es(c)) continue;
    const nombre = `circuito "${c.nombre}"`;
    let largo: number | null;
    if (c.longitud.modo === 'manual') largo = c.longitud.m;
    else {
      const m = medirCircuito(vista, c);
      largo = m ? m.totalM * (1 + p.config.margenLongitudPct / 100) : null;
    }
    if (largo === null) {
      faltan.push(`Largo del ${nombre}: sin trazado en la planta ni longitud cargada`);
      continue;
    }
    const r = res?.circuitos[c.id];
    // Sección: la del cálculo; en lo que se retira, la que se cargó a mano (si se cargó).
    const s = cual === 'nuevo' ? (r?.seccion ?? null) : (c.seccionForzadaMm2 ?? null);
    const conductores: { funcion: Funcion; seccion: number | null }[] = c.fases.map((f) => ({ funcion: f, seccion: s }));
    const conNeutro = !it && c.fases.length !== 2;
    if (conNeutro) conductores.push({ funcion: 'N', seccion: cual === 'nuevo' ? (r?.seccionNeutro ?? null) : s });
    if (c.tipo !== 'linea_general') conductores.push({ funcion: 'PE', seccion: cual === 'nuevo' ? (r?.seccionPE ?? null) : s });
    const aislacion = c.aislacion ? `aislación ${c.aislacion}` : 'aislación sin elegir';
    for (const x of conductores) {
      const color = norma ? colorPorFuncion(norma, x.funcion, contextoDeCircuito(p, c)) : null;
      const clave = color?.tipo === 'valor' ? color.valor : null;
      if (x.seccion === null) faltan.push(`Sección del cable ${x.funcion} del ${nombre}: ${cual === 'nuevo' ? 'el cálculo no la tiene' : 'no se cargó la sección existente'}`);
      const seccion = x.seccion === null ? 'sección sin dato' : mm2(x.seccion);
      acc.sumar('cables_circuitos', `Conductor unipolar de cobre, ${aislacion}, ${seccion}, ${nombreColor(clave)}`, 'm', c.tableroId, largo * desperdicio);
    }
  }

  // Ductos: por tipo y diámetro, con su largo (y el desperdicio, como los cables).
  for (const d of p.ductos) {
    if (!es(d)) continue;
    if (d.largoM === null) {
      faltan.push(`Largo del ducto ${d.nombre}: no está cargado`);
      continue;
    }
    const tabla = d.tipo && norma ? norma.conductos.porTipo[d.tipo] : null;
    const dm = tabla?.diametros.find((x) => x.mm === d.diametroMm);
    const diametro = dm ? (dm.texto.endsWith('mm') ? `Ø ${dm.texto}` : dm.texto) : d.diametroMm !== null ? `Ø ${fmt(d.diametroMm)} mm` : 'diámetro sin elegir';
    acc.sumar('canalizaciones', `Caño ${d.tipo ? NOMBRE_CONDUCTO[d.tipo] : '(tipo sin elegir)'}, ${diametro}`, 'm', tableroDeDucto(d) ?? '', d.largoM * desperdicio);
  }

  // Bocas de la planta (los símbolos de tablero no: el gabinete ya está contado).
  const tableroDeCircuito = new Map(p.circuitos.map((c) => [c.id, c.tableroId]));
  const SIN_TABLERO = '';
  for (const s of p.planta.simbolos) {
    if (!es(s) || s.tipo === 'tablero') continue;
    acc.sumar('bocas', NOMBRE_SIMBOLO[s.tipo], 'u', (s.circuitoId ? tableroDeCircuito.get(s.circuitoId) : undefined) ?? SIN_TABLERO, 1);
  }

  const filas = acc.lista();
  const tableros = p.tableros.map((t) => ({ id: t.id, nombre: t.nombre }));
  if (filas.some((f) => (f.porTablero[SIN_TABLERO] ?? 0) > 0)) tableros.push({ id: SIN_TABLERO, nombre: 'Sin circuito' });
  return { cual, tableros, filas, faltan: [...new Set(faltan)], desperdicioPct: p.config.desperdicioCablePct };
}

/** Cantidad para mostrar: unidades enteras; metros con un decimal. */
export function textoCantidad(x: number, unidad: 'u' | 'm'): string {
  return unidad === 'u' ? fmt(Math.round(x)) : fmt(Math.round(x * 10) / 10, 1);
}

/**
 * CSV para Excel en español: separador punto y coma, coma decimal y BOM de
 * UTF-8 (así Excel muestra bien las tildes).
 */
export function materialesCsv(lista: ListaMateriales, titulo: string): string {
  const celda = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const numero = (x: number, u: 'u' | 'm') => (u === 'u' ? String(Math.round(x)) : (Math.round(x * 10) / 10).toFixed(1).replace('.', ','));
  const filas: string[][] = [
    [titulo],
    [],
    ['Categoría', 'Descripción', 'Unidad', ...lista.tableros.map((t) => t.nombre), 'Total'],
    ...lista.filas.map((f) => [
      NOMBRE_CATEGORIA[f.categoria],
      f.descripcion,
      f.unidad,
      ...lista.tableros.map((t) => (f.porTablero[t.id] ? numero(f.porTablero[t.id] as number, f.unidad) : '')),
      numero(f.total, f.unidad),
    ]),
  ];
  if (lista.desperdicioPct > 0) filas.push([], [`Los cables incluyen un ${String(lista.desperdicioPct).replace('.', ',')} % de desperdicio.`]);
  if (lista.faltan.length > 0) filas.push([], ['Falta para completar la lista:'], ...lista.faltan.map((x) => ['', x]));
  return `\ufeff${filas.map((f) => f.map(celda).join(';')).join('\r\n')}\r\n`;
}

