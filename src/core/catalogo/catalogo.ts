/**
 * Catálogo que usa la app y consultas sobre él.
 */
import datosAparatos from '../../data/catalogo/aparatos.json';
import datosColores from '../../data/catalogo/colores.json';
import datosConductores from '../../data/catalogo/conductores.json';
import datosGabinetes from '../../data/catalogo/gabinetes.json';
import datosPeines from '../../data/catalogo/peines.json';
import datosPunteras from '../../data/catalogo/punteras.json';
import type { ConsultaCatalogo } from '../model/catalogo.ts';
import type { Dispositivo } from '../model/tipos.ts';
import type { NormaUte } from '../norma/tipos.ts';
import { cargarCatalogo } from './cargar.ts';
import type { Catalogo, ItemAparato, ItemGabinete, ItemPeine, ParamCatalogo, TipoAparato } from './tipos.ts';

export const CATALOGO: Catalogo = cargarCatalogo({
  aparatos: datosAparatos,
  gabinetes: datosGabinetes,
  peines: datosPeines,
  colores: datosColores,
  punteras: datosPunteras,
  conductores: datosConductores,
});
export const ID_GABINETE_GENERICO = 'gabinete-generico';

export const ETIQUETA_TIPO_APARATO: Record<TipoAparato, string> = {
  termica: 'Termomagnéticas',
  diferencial: 'Diferenciales',
  general: 'Generales y seccionadores',
  protector_tension: 'Protectores de tensión (sobre y subtensión)',
  protector_transitorias: 'Protectores contra sobretensiones transitorias',
  bornera_distribucion: 'Borneras de distribución',
  bornera_n: 'Borneras de neutro',
  bornera_pe: 'Borneras de tierra',
};

export function itemPeine(catalogoId: string, catalogo: Catalogo = CATALOGO): ItemPeine | undefined {
  return catalogo.peines.get(catalogoId);
}

/** Hex de pantalla de una clave de color; el color de "sin dato" si falta. */
export function hexDeColor(clave: string | null, catalogo: Catalogo = CATALOGO): { hex: string; secundario?: string } {
  const c = clave === null ? undefined : catalogo.paleta.colores.get(clave);
  return c ? { hex: c.hex, ...(c.secundario ? { secundario: c.secundario } : {}) } : { hex: catalogo.paleta.sinDato };
}

/** Clave de color del collar de la puntera para una sección, o null si no está definida. */
export function colorPuntera(seccionMm2: number, esquema = 'DIN46228', catalogo: Catalogo = CATALOGO): string | null {
  return catalogo.punteras.get(esquema)?.get(seccionMm2) ?? null;
}

/** Para el núcleo de cálculo: el tipo de cada ítem. */
export function consultaDe(catalogo: Catalogo): ConsultaCatalogo {
  return (id) => {
    const item = catalogo.aparatos.get(id);
    return item ? { tipo: item.tipo } : undefined;
  };
}

export const CONSULTA_CATALOGO: ConsultaCatalogo = consultaDe(CATALOGO);

export function itemAparato(catalogoId: string, catalogo: Catalogo = CATALOGO): ItemAparato | undefined {
  return catalogo.aparatos.get(catalogoId);
}

export function itemGabinete(catalogoId: string | undefined, catalogo: Catalogo = CATALOGO): ItemGabinete {
  const item = catalogo.gabinetes.get(catalogoId ?? ID_GABINETE_GENERICO) ?? catalogo.gabinetes.get(ID_GABINETE_GENERICO);
  if (!item) throw new Error('Falta el gabinete genérico en el catálogo');
  return item;
}

/** Valores iniciales de un aparato nuevo. Lo que viene de la norma arranca sin elegir (null). */
export function paramsPorDefecto(item: ItemAparato): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(item.params)) {
    params[k] = p.tipo === 'lista_norma' ? null : p.defecto;
  }
  return params;
}

/** Opciones para elegir, o null si el valor se carga a mano (lista de norma todavía en null). */
export function opcionesParam(p: ParamCatalogo, norma: NormaUte | null): readonly (string | number)[] | null {
  if (p.tipo === 'enum') return p.valores;
  if (p.tipo === 'lista_norma') return norma?.proteccionesNormalizadas[p.lista] ?? null;
  return null;
}

/** Cuando no hay lista para elegir: ¿el valor libre es texto (curva, texto) o número? */
export function esTextoLibre(p: ParamCatalogo): boolean {
  return p.tipo === 'texto' || (p.tipo === 'lista_norma' && p.lista === 'curvas');
}

/** Problemas de los parámetros de un aparato frente al esquema de su ítem. */
export function problemasParams(d: Dispositivo, item: ItemAparato, norma: NormaUte | null): string[] {
  const problemas: string[] = [];
  for (const k of Object.keys(d.params)) {
    if (!(k in item.params)) problemas.push(`"${k}" no es un parámetro de ${item.nombre}.`);
  }
  for (const [k, p] of Object.entries(item.params)) {
    const v = d.params[k];
    if (v === null || v === undefined) continue;
    const opciones = opcionesParam(p, norma);
    if (opciones) {
      if (!opciones.includes(v as string | number)) problemas.push(`${p.etiqueta}: ${String(v)} no está entre las opciones.`);
    } else if (esTextoLibre(p)) {
      if (typeof v !== 'string' || v.trim() === '') problemas.push(`${p.etiqueta} tiene que ser un texto.`);
    } else if (!(typeof v === 'number' && Number.isFinite(v) && v > 0)) {
      problemas.push(`${p.etiqueta} tiene que ser un número mayor que 0.`);
    }
  }
  return problemas;
}

/** Texto del frente: "C16", "30 mA", "40 A". Lo que falta se muestra con "?". */
export function rotuloFrente(d: Dispositivo, item: ItemAparato): string {
  const inA = typeof d.params['in'] === 'number' ? String(d.params['in']) : '?';
  if (item.tipo === 'termica') {
    const curva = typeof d.params['curva'] === 'string' ? d.params['curva'] : '?';
    return `${curva}${inA}`;
  }
  if (item.tipo === 'diferencial') {
    const idn = typeof d.params['idn'] === 'number' ? `${d.params['idn']} mA` : '? mA';
    return `${inA} A · ${idn}`;
  }
  if (item.tipo === 'protector_transitorias') {
    const tipo = typeof d.params['tipoDps'] === 'string' ? `T${d.params['tipoDps']}` : 'T?';
    return typeof d.params['imaxKa'] === 'number' ? `${tipo} ${d.params['imaxKa']} kA` : tipo;
  }
  if (item.tipo === 'protector_tension') return `${inA} A U<>`;
  if (item.tipo === 'bornera_n') return 'N';
  if (item.tipo === 'bornera_pe') return 'PE';
  if (item.tipo === 'bornera_distribucion') return typeof d.params['in'] === 'number' ? `${inA} A` : item.variante;
  return `${inA} A`;
}
