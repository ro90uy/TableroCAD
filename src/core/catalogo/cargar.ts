/**
 * Validación y normalización del catálogo (src/data/catalogo). Los bornes se
 * generan según el tipo de aparato:
 * - Maniobra (térmica, diferencial, general): uno arriba y uno abajo por polo,
 *   sobre el hombro; el aparato une el de arriba con el de abajo (`pasos`).
 * - Bornera de distribución: una barra por polo, escalonadas (cada polo más
 *   arriba y más atrás), con una entrada y N salidas, todos unidos (`puentes`).
 *   Las barras de la mitad de abajo se cablean por abajo y las de arriba por arriba.
 * - Bornera de neutro o tierra: una fila de tornillos, todos unidos.
 * - Protector contra sobretensiones transitorias: uno arriba por polo (fase
 *   y neutro) y uno abajo para la tierra; no une nada (está en derivación).
 */
import {
  TIPOS_MANIOBRA,
  type Borne,
  type Catalogo,
  type ColorPaleta,
  type ItemAparato,
  type ItemGabinete,
  type ItemPeine,
  type ParamCatalogo,
  type Polo,
  type TipoAparato,
} from './tipos.ts';

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);
const esPositivo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const esColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const esEnteroPositivo = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;

const TIPOS: readonly TipoAparato[] = ['termica', 'diferencial', 'general', 'protector_tension', 'protector_transitorias', 'bornera_distribucion', 'bornera_n', 'bornera_pe'];
const POLOS: readonly Polo[] = ['L', 'L1', 'L2', 'L3', 'N', 'PE'];
/** Distancia de los bornes de un aparato de maniobra al borde superior o inferior. */
const BORNE_DESDE_BORDE_MM = 7;

type Base = Pick<ItemAparato, 'tipo' | 'polos' | 'dimMm'>;
interface ConfigBornera {
  salidasPorPolo?: number;
  tornillos?: number;
  seccionMaxEntradaMm2?: number;
}

/** Aparatos de maniobra: uno arriba y uno abajo por polo, sobre el hombro. */
export function generarBornes(item: Pick<ItemAparato, 'polos' | 'dimMm'>, seccionMaxMm2: number): Borne[] {
  const anchoPolo = item.dimMm.ancho / item.polos.length;
  return item.polos.flatMap((polo, i): Borne[] => {
    const x = anchoPolo * (i + 0.5);
    const z = item.dimMm.profHombro;
    return [
      { id: String(2 * i + 1), polo, lado: 'superior', posMm: [x, item.dimMm.alto - BORNE_DESDE_BORDE_MM, z], seccionMaxMm2 },
      { id: String(2 * i + 2), polo, lado: 'inferior', posMm: [x, BORNE_DESDE_BORDE_MM, z], seccionMaxMm2 },
    ];
  });
}

/** Protector contra sobretensiones transitorias: fase y neutro arriba, la tierra abajo, en el medio. */
export function bornesTransitorias(item: Pick<ItemAparato, 'polos' | 'dimMm'>, seccionMaxMm2: number): Borne[] {
  const anchoPolo = item.dimMm.ancho / item.polos.length;
  const z = item.dimMm.profHombro;
  return [
    ...item.polos.map((polo, i): Borne => ({ id: String(2 * i + 1), polo, lado: 'superior', posMm: [anchoPolo * (i + 0.5), item.dimMm.alto - BORNE_DESDE_BORDE_MM, z], seccionMaxMm2 })),
    { id: 'PE', polo: 'PE', lado: 'inferior', posMm: [item.dimMm.ancho / 2, BORNE_DESDE_BORDE_MM, z], seccionMaxMm2 },
  ];
}

/** Escalones de las barras de una bornera de distribución: altura y retroceso por polo, en mm. */
export const ESCALON_BARRA = { y0: 12, pasoY: 12, pasoZ: 6 } as const;

/** Bornera de distribución: barras escalonadas, entrada a la izquierda y salidas a la derecha. */
function bornesDistribucion(item: Base, cfg: ConfigBornera, seccionMax: number): { bornes: Borne[]; puentes: string[][] } {
  const { ancho, prof } = item.dimMm;
  const salidas = cfg.salidasPorPolo ?? 1;
  const bornes: Borne[] = [];
  const puentes: string[][] = [];
  item.polos.forEach((polo, p) => {
    const y = ESCALON_BARRA.y0 + ESCALON_BARRA.pasoY * p;
    const z = prof - 2 - ESCALON_BARRA.pasoZ * p;
    const lado = p < item.polos.length / 2 ? 'inferior' : 'superior';
    const grupo = [`${p + 1}E`];
    bornes.push({ id: `${p + 1}E`, polo, lado, posMm: [7, y, z], seccionMaxMm2: cfg.seccionMaxEntradaMm2 ?? seccionMax });
    for (let k = 0; k < salidas; k++) {
      const x = 15 + ((ancho - 21) * k) / Math.max(1, salidas - 1);
      const id = `${p + 1}S${k + 1}`;
      grupo.push(id);
      bornes.push({ id, polo, lado, posMm: [x, y, z], seccionMaxMm2: seccionMax });
    }
    puentes.push(grupo);
  });
  return { bornes, puentes };
}

/** Bornera de neutro o tierra: una fila de tornillos, alternando entrada de cable arriba y abajo. */
function bornesBarra(item: Base, cfg: ConfigBornera, seccionMax: number): { bornes: Borne[]; puentes: string[][] } {
  const { ancho, alto, prof } = item.dimMm;
  const n = cfg.tornillos ?? 1;
  const polo = item.polos[0] ?? 'N';
  const bornes = Array.from({ length: n }, (_, k): Borne => ({
    id: `T${k + 1}`,
    polo,
    lado: k % 2 === 0 ? 'superior' : 'inferior',
    // Tornillos arriba de la barra; los agujeros miran hacia arriba y hacia abajo.
    posMm: [(ancho * (k + 0.5)) / n, alto / 2, prof - 4],
    seccionMaxMm2: seccionMax,
  }));
  return { bornes, puentes: [bornes.map((b) => b.id)] };
}

function leerParam(v: unknown, ruta: string, errores: string[]): ParamCatalogo | null {
  if (!esObjeto(v) || typeof v['etiqueta'] !== 'string') {
    errores.push(`${ruta}: tiene que ser un objeto con "etiqueta"`);
    return null;
  }
  const unidad = typeof v['unidad'] === 'string' ? { unidad: v['unidad'] } : {};
  const etiqueta = v['etiqueta'];
  switch (v['tipo']) {
    case 'enum': {
      const valores = v['valores'];
      const defecto = v['defecto'];
      if (!Array.isArray(valores) || valores.length === 0 || !valores.every((x) => typeof x === 'string' || typeof x === 'number')) {
        errores.push(`${ruta}.valores: tiene que ser una lista no vacía`);
        return null;
      }
      if (defecto !== null && !valores.includes(defecto as string | number)) {
        errores.push(`${ruta}.defecto: tiene que ser uno de los valores, o null`);
      }
      return { tipo: 'enum', etiqueta, ...unidad, valores, defecto: defecto as string | number | null };
    }
    case 'lista_norma': {
      const lista = v['lista'];
      if (lista !== 'corrientesNominalesA' && lista !== 'curvas') {
        errores.push(`${ruta}.lista: tiene que ser "corrientesNominalesA" o "curvas"`);
        return null;
      }
      return { tipo: 'lista_norma', etiqueta, ...unidad, lista };
    }
    case 'numero': {
      const defecto = v['defecto'];
      if (defecto !== null && typeof defecto !== 'number') errores.push(`${ruta}.defecto: tiene que ser número o null`);
      const minimo = typeof v['minimo'] === 'number' ? { minimo: v['minimo'] } : {};
      return { tipo: 'numero', etiqueta, ...unidad, ...minimo, defecto: defecto as number | null };
    }
    case 'texto':
      return { tipo: 'texto', etiqueta, defecto: typeof v['defecto'] === 'string' ? v['defecto'] : '' };
    default:
      errores.push(`${ruta}.tipo: tiene que ser "enum", "lista_norma", "numero" o "texto"`);
      return null;
  }
}

function leerAparato(v: unknown, ruta: string, errores: string[]): ItemAparato | null {
  if (!esObjeto(v)) {
    errores.push(`${ruta}: tiene que ser un objeto`);
    return null;
  }
  const antes = errores.length;
  const { id, tipo, nombre, variante, modulos, polos, dimMm, params, colorPalanca, colorCuerpo, bornera } = v;
  if (typeof id !== 'string' || id === '') errores.push(`${ruta}.id: falta`);
  if (!TIPOS.includes(tipo as TipoAparato)) errores.push(`${ruta}.tipo: tiene que ser ${TIPOS.join(', ')}`);
  if (typeof nombre !== 'string') errores.push(`${ruta}.nombre: falta`);
  if (typeof variante !== 'string') errores.push(`${ruta}.variante: falta`);
  if (!esEnteroPositivo(modulos)) errores.push(`${ruta}.modulos: tiene que ser un entero ≥ 1`);
  if (!Array.isArray(polos) || polos.length === 0 || !polos.every((p) => POLOS.includes(p as Polo))) {
    errores.push(`${ruta}.polos: lista de ${POLOS.join(', ')}`);
  }
  if (!esColor(colorPalanca)) errores.push(`${ruta}.colorPalanca: #rrggbb`);
  if (colorCuerpo !== undefined && !esColor(colorCuerpo)) errores.push(`${ruta}.colorCuerpo: #rrggbb`);
  const dim = esObjeto(dimMm) ? dimMm : {};
  for (const k of ['ancho', 'alto', 'prof', 'altoFrente', 'profHombro']) {
    if (!esPositivo(dim[k])) errores.push(`${ruta}.dimMm.${k}: número > 0`);
  }
  if (esPositivo(dim['prof']) && esPositivo(dim['profHombro']) && dim['profHombro'] >= dim['prof']) {
    errores.push(`${ruta}.dimMm: el hombro tiene que estar detrás del frente`);
  }
  const seccionMax = v['seccionMaxBorneMm2'];
  if (!esPositivo(seccionMax)) errores.push(`${ruta}.seccionMaxBorneMm2: número > 0`);
  const cfg: ConfigBornera = esObjeto(bornera) ? (bornera as ConfigBornera) : {};
  if (tipo === 'bornera_distribucion' && !esEnteroPositivo(cfg.salidasPorPolo)) errores.push(`${ruta}.bornera.salidasPorPolo: entero ≥ 1`);
  if ((tipo === 'bornera_n' || tipo === 'bornera_pe') && !esEnteroPositivo(cfg.tornillos)) errores.push(`${ruta}.bornera.tornillos: entero ≥ 1`);
  if (tipo === 'bornera_n' && Array.isArray(polos) && polos.some((p) => p !== 'N')) errores.push(`${ruta}.polos: una bornera de neutro es ["N"]`);
  if (tipo === 'bornera_pe' && Array.isArray(polos) && polos.some((p) => p !== 'PE')) errores.push(`${ruta}.polos: una bornera de tierra es ["PE"]`);
  const leidos: Record<string, ParamCatalogo> = {};
  if (!esObjeto(params)) errores.push(`${ruta}.params: tiene que ser un objeto`);
  else {
    for (const [k, p] of Object.entries(params)) {
      const param = leerParam(p, `${ruta}.params.${k}`, errores);
      if (param) leidos[k] = param;
    }
  }
  if (errores.length > antes) return null;

  const base: Base = { tipo: tipo as TipoAparato, polos: polos as Polo[], dimMm: dim as unknown as ItemAparato['dimMm'] };
  let bornes: Borne[];
  let puentes: string[][] = [];
  let pasos: [string, string][] = [];
  if (TIPOS_MANIOBRA.includes(base.tipo)) {
    bornes = generarBornes(base, seccionMax as number);
    pasos = base.polos.map((_, i) => [String(2 * i + 1), String(2 * i + 2)]);
  } else if (base.tipo === 'protector_transitorias') {
    bornes = bornesTransitorias(base, seccionMax as number);
  } else if (base.tipo === 'bornera_distribucion') {
    ({ bornes, puentes } = bornesDistribucion(base, cfg, seccionMax as number));
  } else {
    ({ bornes, puentes } = bornesBarra(base, cfg, seccionMax as number));
  }

  return {
    id: id as string,
    tipo: base.tipo,
    nombre: nombre as string,
    variante: variante as string,
    modulos: modulos as number,
    polos: base.polos,
    dimMm: base.dimMm,
    params: leidos,
    bornes,
    pasos,
    puentes,
    aceptaPeine: v['aceptaPeine'] === true,
    montajeFondo: v['montajeFondo'] === true,
    colorPalanca: colorPalanca as string,
    ...(colorCuerpo ? { colorCuerpo: colorCuerpo as string } : {}),
  };
}

function leerGabinete(v: unknown, ruta: string, errores: string[]): ItemGabinete | null {
  if (!esObjeto(v) || typeof v['id'] !== 'string' || typeof v['nombre'] !== 'string') {
    errores.push(`${ruta}: falta id o nombre`);
    return null;
  }
  const antes = errores.length;
  for (const k of ['pasoModuloMm', 'alturaFilaMm', 'margenLateralMm', 'margenVerticalMm', 'separacionRielFondoMm']) {
    if (!esPositivo(v[k])) errores.push(`${ruta}.${k}: número > 0`);
  }
  const prof = esObjeto(v['profundidadMm']) ? v['profundidadMm'] : {};
  if (!esPositivo(prof['embutir']) || !esPositivo(prof['exterior'])) errores.push(`${ruta}.profundidadMm: embutir y exterior > 0`);
  const riel = esObjeto(v['riel']) ? v['riel'] : {};
  if (!esPositivo(riel['altoMm']) || !esPositivo(riel['profMm'])) errores.push(`${ruta}.riel: altoMm y profMm > 0`);
  return errores.length > antes ? null : (v as unknown as ItemGabinete);
}

function leerPeine(v: unknown, ruta: string, errores: string[]): ItemPeine | null {
  if (!esObjeto(v) || typeof v['id'] !== 'string' || typeof v['nombre'] !== 'string' || typeof v['variante'] !== 'string') {
    errores.push(`${ruta}: falta id, nombre o variante`);
    return null;
  }
  const polos = v['polos'];
  if (!Array.isArray(polos) || polos.length === 0 || !polos.every((p) => POLOS.includes(p as Polo))) {
    errores.push(`${ruta}.polos: lista de ${POLOS.join(', ')}`);
    return null;
  }
  if (v['diente'] !== 'pin' && v['diente'] !== 'horquilla') {
    errores.push(`${ruta}.diente: "pin" o "horquilla"`);
    return null;
  }
  return { id: v['id'], nombre: v['nombre'], variante: v['variante'], polos: polos as Polo[], diente: v['diente'] };
}

function lista(v: unknown): unknown[] | null {
  return esObjeto(v) && Array.isArray(v['items']) ? v['items'] : null;
}

export interface DatosCatalogo {
  aparatos: unknown;
  gabinetes: unknown;
  peines: unknown;
  colores: unknown;
  punteras: unknown;
  conductores: unknown;
}

/** Valida los JSON del catálogo. Lanza un Error con todos los problemas juntos. */
export function cargarCatalogo(datos: DatosCatalogo): Catalogo {
  const errores: string[] = [];

  const aparatos = new Map<string, ItemAparato>();
  const listaA = lista(datos.aparatos);
  if (!listaA) errores.push('aparatos.json: falta "items"');
  listaA?.forEach((v, i) => {
    const item = leerAparato(v, `aparatos.json › items[${i}]`, errores);
    if (!item) return;
    if (aparatos.has(item.id)) errores.push(`aparatos.json › items[${i}].id: "${item.id}" repetido`);
    aparatos.set(item.id, item);
  });

  const gabinetes = new Map<string, ItemGabinete>();
  const listaG = lista(datos.gabinetes);
  if (!listaG || listaG.length === 0) errores.push('gabinetes.json: falta "items"');
  listaG?.forEach((v, i) => {
    const item = leerGabinete(v, `gabinetes.json › items[${i}]`, errores);
    if (item) gabinetes.set(item.id, item);
  });

  const peines = new Map<string, ItemPeine>();
  const listaP = lista(datos.peines);
  if (!listaP) errores.push('peines.json: falta "items"');
  listaP?.forEach((v, i) => {
    const item = leerPeine(v, `peines.json › items[${i}]`, errores);
    if (item) peines.set(item.id, item);
  });

  const colores = new Map<string, ColorPaleta>();
  const c = esObjeto(datos.colores) ? datos.colores : {};
  const coloresRaw = esObjeto(c['colores']) ? c['colores'] : null;
  if (!coloresRaw) errores.push('colores.json: falta "colores"');
  for (const [k, v] of Object.entries(coloresRaw ?? {})) {
    if (!esObjeto(v) || typeof v['nombre'] !== 'string' || !esColor(v['hex']) || (v['secundario'] !== undefined && !esColor(v['secundario']))) {
      errores.push(`colores.json › colores.${k}: necesita "nombre" y "hex" (#rrggbb)`);
      continue;
    }
    colores.set(k, { nombre: v['nombre'], hex: v['hex'], ...(v['secundario'] ? { secundario: v['secundario'] as string } : {}) });
  }
  if (!esColor(c['sinDato'])) errores.push('colores.json › sinDato: #rrggbb');

  const punteras = new Map<string, Map<number, string | null>>();
  const pu = esObjeto(datos.punteras) && esObjeto(datos.punteras['esquemas']) ? datos.punteras['esquemas'] : null;
  if (!pu) errores.push('punteras.json: falta "esquemas"');
  for (const [esquema, tabla] of Object.entries(pu ?? {})) {
    const filas = new Map<number, string | null>();
    for (const [s, color] of Object.entries(esObjeto(tabla) ? tabla : {})) {
      if (!Number.isFinite(Number(s))) errores.push(`punteras.json › ${esquema}["${s}"]: la clave tiene que ser una sección`);
      else if (color !== null && (typeof color !== 'string' || !colores.has(color))) {
        errores.push(`punteras.json › ${esquema}["${s}"]: "${String(color)}" no está en colores.json`);
      } else filas.set(Number(s), color as string | null);
    }
    punteras.set(esquema, filas);
  }

  const secciones = esObjeto(datos.conductores) ? datos.conductores['seccionesMm2'] : null;
  if (!Array.isArray(secciones) || secciones.length === 0 || !secciones.every(esPositivo)) {
    errores.push('conductores.json › seccionesMm2: lista de secciones > 0');
  }

  if (errores.length > 0) throw new Error(`El catálogo no es válido:\n- ${errores.join('\n- ')}`);
  return {
    aparatos,
    gabinetes,
    peines,
    paleta: { colores, sinDato: c['sinDato'] as string },
    punteras,
    seccionesCableMm2: [...(secciones as number[])].sort((a, b) => a - b),
  };
}
