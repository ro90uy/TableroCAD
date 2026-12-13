import { nuevoId } from '../model/ids.ts';
import { VERSION_ESQUEMA } from '../model/version.ts';
import { ErrorArchivoProyecto } from './errores.ts';
import { esObjeto } from './validacion.ts';

/**
 * Convierte los datos de un archivo de la versión n a la versión n + 1.
 * No hace falta que actualice `version`: de eso se encarga `migrar`.
 */
export type Migracion = (datos: Record<string, unknown>) => Record<string, unknown>;

/**
 * v1 → v2: todo proyecto tiene un tablero general.
 *
 * Los archivos v1 (Fase 0) no tenían tableros: se agrega un "TG" vacío, como
 * existente en una reforma y como nuevo en una obra nueva. Esta función queda
 * congelada: no usa las fábricas actuales para que su resultado no cambie si
 * las fábricas evolucionan.
 */
export function migrarV1aV2(datos: Record<string, unknown>): Record<string, unknown> {
  const tableros = Array.isArray(datos['tableros']) ? datos['tableros'] : [];
  if (tableros.some((t) => esObjeto(t) && t['tipo'] === 'general')) return datos;
  const meta = esObjeto(datos['meta']) ? datos['meta'] : {};
  const general = {
    id: nuevoId(),
    nombre: 'TG',
    tipo: 'general',
    estado: meta['tipoProyecto'] === 'reforma' ? 'existente' : 'nuevo',
    factorSimultaneidad: 1,
    gabinete: { filas: 1, modulosPorFila: 12, montaje: 'embutir', dimMm: null },
    rieles: [],
    dispositivos: [],
    barras: [],
    conductores: [],
  };
  return { ...datos, tableros: [general, ...tableros] };
}

/**
 * v2 → v3: un riel por fila en cada tablero.
 *
 * En v2 los tableros podían no tener rieles. Se crea uno por fila, del largo
 * de la fila. Congelada, igual que la anterior.
 */
export function migrarV2aV3(datos: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(datos['tableros'])) return datos;
  const tableros = datos['tableros'].map((t: unknown) => {
    if (!esObjeto(t) || (Array.isArray(t['rieles']) && t['rieles'].length > 0)) return t;
    const g = esObjeto(t['gabinete']) ? t['gabinete'] : {};
    const filas = typeof g['filas'] === 'number' && g['filas'] >= 1 ? Math.floor(g['filas']) : 1;
    const modulos = typeof g['modulosPorFila'] === 'number' && g['modulosPorFila'] >= 1 ? Math.floor(g['modulosPorFila']) : 1;
    return { ...t, rieles: Array.from({ length: filas }, (_, fila) => ({ id: nuevoId(), fila, modulos })) };
  });
  return { ...datos, tableros };
}

/**
 * v3 → v4: el suministro tiene esquema de tierra (sin elegir en archivos
 * anteriores) y cada tablero tiene su lista de peines (vacía). El resto de
 * los cambios de v4 solo amplían lo que se acepta. Congelada.
 */
export function migrarV3aV4(datos: Record<string, unknown>): Record<string, unknown> {
  const suministro = esObjeto(datos['suministro']) ? datos['suministro'] : null;
  const tableros = Array.isArray(datos['tableros'])
    ? datos['tableros'].map((t: unknown) => (esObjeto(t) && !Array.isArray(t['peines']) ? { ...t, peines: [] } : t))
    : datos['tableros'];
  return {
    ...datos,
    ...(suministro ? { suministro: { esquemaTierra: null, ...suministro } } : {}),
    tableros,
  };
}

/**
 * v4 → v5: las barras (borneras fuera del riel) pasan a ser aparatos con
 * `rielId: null` y `fondo`; si tenían riel, quedan en ese riel. Desaparece la
 * lista `barras`. Congelada.
 */
export function migrarV4aV5(datos: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(datos['tableros'])) return datos;
  const tableros = datos['tableros'].map((t: unknown) => {
    if (!esObjeto(t)) return t;
    const { barras, ...resto } = t;
    const dispositivos = Array.isArray(resto['dispositivos']) ? resto['dispositivos'] : [];
    const convertidas = (Array.isArray(barras) ? barras : []).filter(esObjeto).map((b) => {
      const pos = Array.isArray(b['posMm']) ? b['posMm'] : [0, 0];
      const enRiel = typeof b['rielId'] === 'string';
      return {
        id: b['id'],
        catalogoId: b['catalogoId'],
        rielId: enRiel ? b['rielId'] : null,
        modulo: typeof b['modulo'] === 'number' ? b['modulo'] : 0,
        ...(enRiel ? {} : { fondo: { xMm: Number(pos[0]) || 0, yMm: Number(pos[1]) || 0, vertical: false } }),
        estado: b['estado'],
        params: {},
      };
    });
    return { ...resto, dispositivos: [...dispositivos, ...convertidas] };
  });
  return { ...datos, tableros };
}

/**
 * v5 → v6: `suministro.fasesMonofasico`. Se completa como se comportaba la
 * app hasta la v5: R (L1) en fase-neutro, R y S en IT. Congelada.
 */
export function migrarV5aV6(datos: Record<string, unknown>): Record<string, unknown> {
  const s = datos['suministro'];
  if (!esObjeto(s) || 'fasesMonofasico' in s) return datos;
  return { ...datos, suministro: { ...s, fasesMonofasico: s['esquemaTierra'] === 'IT' ? ['L1', 'L2'] : ['L1'] } };
}

/**
 * v6 → v7 (Fase 4):
 * - `meta.destino` en null (se elige después).
 * - `suministro.inIcpA` en null.
 * - Cada circuito suma los datos de la planilla del cap. XXIV, vacíos.
 * - El tablero general recibe su línea general (ICP → TG), sin datos, con las
 *   fases del suministro y el estado del tablero.
 * Congelada.
 */
export function migrarV6aV7(datos: Record<string, unknown>): Record<string, unknown> {
  const meta = esObjeto(datos['meta']) ? datos['meta'] : {};
  const s = esObjeto(datos['suministro']) ? datos['suministro'] : {};
  const vacios = { receptores: '', tipoReceptor: null, comando: null, elementoArranque: '', conducto: { material: '', emplazamiento: '', diametroMm: null } };
  const circuitos = (Array.isArray(datos['circuitos']) ? datos['circuitos'] : []).map((c) => (esObjeto(c) ? { ...vacios, ...c } : c));
  const tableros = Array.isArray(datos['tableros']) ? datos['tableros'] : [];
  const general = tableros.find((t) => esObjeto(t) && t['tipo'] === 'general');
  const yaTiene = circuitos.some((c) => esObjeto(c) && c['tipo'] === 'linea_general');
  if (esObjeto(general) && !yaTiene) {
    const tri = s['tipo'] === 'trifasico';
    const fases = tri ? ['L1', 'L2', 'L3'] : Array.isArray(s['fasesMonofasico']) ? s['fasesMonofasico'] : ['L1'];
    circuitos.unshift({
      id: nuevoId(),
      nombre: 'Línea general',
      estado: general['estado'],
      tableroId: general['id'],
      tipo: 'linea_general',
      fases,
      potenciaW: null,
      cosPhi: null,
      factorDemanda: null,
      metodoInstalacion: null,
      aislacion: null,
      conductoresCargados: tri ? 3 : 2,
      agrupamiento: null,
      tempAmbienteC: null,
      longitud: { modo: 'manual', m: null },
      ...vacios,
    });
  }
  return {
    ...datos,
    meta: { ...meta, destino: 'destino' in meta ? meta['destino'] : null },
    suministro: { ...s, inIcpA: 'inIcpA' in s ? s['inIcpA'] : null },
    circuitos,
  };
}

/**
 * v7 → v8 (Fase 5): las entidades de la planta pasan a tener geometría. Hasta
 * la v7 la app no las creaba (eran provisorias): las que haya sin geometría se
 * descartan. Congelada.
 */
export function migrarV7aV8(datos: Record<string, unknown>): Record<string, unknown> {
  const planta = datos['planta'];
  if (!esObjeto(planta) || !Array.isArray(planta['entidades'])) return datos;
  const conGeometria = planta['entidades'].filter(
    (e) => esObjeto(e) && ['linea', 'polilinea', 'arco', 'circulo', 'texto', 'muro', 'cota'].includes(e['tipo'] as string),
  );
  return { ...datos, planta: { ...planta, entidades: conGeometria } };
}

/**
 * v8 → v9: aparece el extremo de cable `entrada`. Los archivos v8 no lo usan,
 * así que no cambia nada. Congelada.
 */
export function migrarV8aV9(datos: Record<string, unknown>): Record<string, unknown> {
  return datos;
}

const TIPOS_SIMBOLO_V10 = ['tablero', 'toma', 'luz', 'llave_1', 'llave_2', 'llave_combinada', 'caja_paso'];

/**
 * v9 → v10: los símbolos de la planta pasan a tener un tipo fijo (la app no
 * los creaba antes, así que se descartan los que no tengan uno conocido) y
 * aparece `planta.tamanoSimbolosM` (0,25 m). Congelada.
 */
export function migrarV9aV10(datos: Record<string, unknown>): Record<string, unknown> {
  const planta = datos['planta'];
  if (typeof planta !== 'object' || planta === null) return datos;
  const pl = planta as Record<string, unknown>;
  const simbolos = Array.isArray(pl['simbolos'])
    ? pl['simbolos'].filter((s) => typeof s === 'object' && s !== null && TIPOS_SIMBOLO_V10.includes((s as Record<string, unknown>)['tipo'] as string))
    : pl['simbolos'];
  return { ...datos, planta: { ...pl, simbolos, tamanoSimbolosM: 0.25 } };
}

/**
 * v10 → v11: aparece `Tablero.ordenManual` (orden de los circuitos elegido a
 * mano), opcional. Los archivos v10 no lo tienen y siguen numerando en el
 * orden del unifilar, así que no cambia nada. Congelada.
 */
export function migrarV10aV11(datos: Record<string, unknown>): Record<string, unknown> {
  return datos;
}

/**
 * v11 → v12: aparece la entidad de la planta `sombreado` (los HATCH del DXF),
 * que los archivos v11 no tienen, y `conducto.tipo` en cada circuito: se
 * agrega en null (sin elegir), porque el material era texto libre. Congelada.
 */
export function migrarV11aV12(datos: Record<string, unknown>): Record<string, unknown> {
  const circuitos = datos['circuitos'];
  if (!Array.isArray(circuitos)) return datos;
  return {
    ...datos,
    circuitos: circuitos.map((c) => {
      if (typeof c !== 'object' || c === null) return c;
      const co = (c as Record<string, unknown>)['conducto'];
      if (typeof co !== 'object' || co === null) return c;
      return { ...c, conducto: { ...co, tipo: (co as Record<string, unknown>)['tipo'] ?? null } };
    }),
  };
}

/**
 * v12 → v13: aparecen los ductos (`Proyecto.ductos`). El tipo y el diámetro
 * del conducto de cada circuito pasan a un ducto propio (D1, D2… en el orden
 * de los circuitos), con su mismo estado: la línea general va del ICP a su
 * tablero; un alimentador, de su tablero al seccional; los demás, de su
 * tablero a la instalación. El conducto del circuito queda con material y
 * emplazamiento. Congelada.
 */
export function migrarV12aV13(datos: Record<string, unknown>): Record<string, unknown> {
  const circuitos = Array.isArray(datos['circuitos']) ? (datos['circuitos'] as unknown[]) : [];
  const ductos: Record<string, unknown>[] = [];
  const nuevos = circuitos.map((c) => {
    if (typeof c !== 'object' || c === null) return c;
    const circ = c as Record<string, unknown>;
    const co = circ['conducto'];
    if (typeof co !== 'object' || co === null) return c;
    const { tipo, diametroMm, ...resto } = co as Record<string, unknown>;
    if ((tipo !== null && tipo !== undefined) || (diametroMm !== null && diametroMm !== undefined)) {
      const tablero = { tipo: 'tablero', tableroId: circ['tableroId'], entrada: null };
      const desde = circ['tipo'] === 'linea_general' ? { tipo: 'icp' } : tablero;
      const hasta =
        circ['tipo'] === 'linea_general'
          ? tablero
          : circ['tipo'] === 'alimentador' && typeof circ['alimentaTableroId'] === 'string'
            ? { tipo: 'tablero', tableroId: circ['alimentaTableroId'], entrada: null }
            : { tipo: 'instalacion' };
      ductos.push({
        id: `ducto-${String(circ['id'])}`,
        nombre: `D${ductos.length + 1}`,
        estado: circ['estado'],
        desde,
        hasta,
        tipo: tipo ?? null,
        diametroMm: diametroMm ?? null,
        largoM: null,
        circuitoIds: [circ['id']],
      });
    }
    return { ...circ, conducto: resto };
  });
  return { ...datos, circuitos: nuevos, ductos };
}

/** MIGRACIONES[n] lleva un archivo de la versión n a la n + 1. */
export const MIGRACIONES: Readonly<Record<number, Migracion>> = {
  1: migrarV1aV2,
  2: migrarV2aV3,
  3: migrarV3aV4,
  4: migrarV4aV5,
  5: migrarV5aV6,
  6: migrarV6aV7,
  7: migrarV7aV8,
  8: migrarV8aV9,
  9: migrarV9aV10,
  10: migrarV10aV11,
  11: migrarV11aV12,
  12: migrarV12aV13,
};

/**
 * Lleva los datos crudos de un archivo hasta `versionDestino`, aplicando las
 * migraciones en orden. No valida la forma del proyecto: eso se hace después.
 */
export function migrar(
  datos: Record<string, unknown>,
  versionDestino: number = VERSION_ESQUEMA,
  migraciones: Readonly<Record<number, Migracion>> = MIGRACIONES,
): Record<string, unknown> {
  const version = datos['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ErrorArchivoProyecto('El archivo no tiene un número de versión válido.');
  }
  if (version > versionDestino) {
    throw new ErrorArchivoProyecto(
      `El archivo usa la versión ${version} del formato y esta versión de TableroCAD ` +
        `solo abre hasta la ${versionDestino}. Actualizá la aplicación para abrirlo.`,
    );
  }

  let actual = datos;
  for (let v = version; v < versionDestino; v++) {
    const migracion = migraciones[v];
    if (!migracion) {
      throw new ErrorArchivoProyecto(`Falta la migración de la versión ${v} a la ${v + 1}.`);
    }
    actual = { ...migracion(actual), version: v + 1 };
  }
  return actual;
}
