/**
 * Carga y validación de los JSON de norma (src/data/norma-ute). No inventa ni
 * completa nada: valida la forma, normaliza las tablas y lista cada dato en
 * null y cada archivo con "pendiente_verificar": true.
 *
 * Las claves que empiezan con "_" son comentarios y se ignoran.
 */
import type { Aislacion, Destino, TipoCircuito } from '../model/tipos.ts';
import {
  ARCHIVOS_NORMA,
  type Cabecera,
  type ClaveNorma,
  type DiagnosticoNorma,
  type FilaNumerica,
  type AlcanceRegla,
  type FuentesNorma,
  type Limite,
  type NormaUte,
  type ReglaSeccion,
  type ResultadoCargaNorma,
  type TablaConducto,
  type TablaIz,
  type TramoRegla,
} from './tipos.ts';

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);

export const TIPOS_CIRCUITO: readonly TipoCircuito[] = [
  'iluminacion',
  'tomacorrientes',
  'uso_especifico',
  'motor',
  'alimentador',
  'otro',
  'linea_general',
];
export const DESTINOS: readonly Destino[] = ['vivienda', 'comercio', 'industria', 'otro'];
export const AISLACIONES: readonly Aislacion[] = ['PVC', 'XLPE'];

class Lector {
  cargados = 0;
  readonly archivo: string;
  private readonly diag: DiagnosticoNorma;

  constructor(archivo: string, diag: DiagnosticoNorma) {
    this.archivo = archivo;
    this.diag = diag;
  }

  error(ruta: string, mensaje: string): void {
    this.diag.errores.push(`${this.archivo} › ${ruta}: ${mensaje}`);
  }

  pendiente(ruta: string): void {
    this.diag.pendientes.push({ archivo: this.archivo, ruta });
  }

  objeto(v: unknown, ruta: string): Objeto | null {
    if (esObjeto(v)) return v;
    this.error(ruta, 'tiene que ser un objeto');
    return null;
  }

  claves(o: Objeto): string[] {
    return Object.keys(o).filter((k) => !k.startsWith('_'));
  }

  /** Número > mínimo (o ≥ si `inclusivo`), o null = pendiente. */
  numero(v: unknown, ruta: string, minimo = 0, inclusivo = false): number | null {
    if (v === null) {
      this.pendiente(ruta);
      return null;
    }
    const ok = typeof v === 'number' && Number.isFinite(v) && (inclusivo ? v >= minimo : v > minimo);
    if (!ok) {
      this.error(ruta, `tiene que ser un número ${inclusivo ? '≥' : '>'} ${minimo}, o null si falta`);
      return null;
    }
    this.cargados++;
    return v as number;
  }

  limite(v: unknown, ruta: string): Limite {
    if (v === 'no_aplica') {
      this.cargados++;
      return 'no_aplica';
    }
    return this.numero(v, ruta);
  }

  texto(v: unknown, ruta: string): string | null {
    if (v === null) {
      this.pendiente(ruta);
      return null;
    }
    if (typeof v !== 'string' || v.trim() === '') {
      this.error(ruta, 'tiene que ser texto, o null si falta');
      return null;
    }
    this.cargados++;
    return v;
  }

  booleano(v: unknown, ruta: string): boolean | null {
    if (v === null) {
      this.pendiente(ruta);
      return null;
    }
    if (typeof v !== 'boolean') {
      this.error(ruta, 'tiene que ser true o false, o null si falta');
      return null;
    }
    this.cargados++;
    return v;
  }

  /** Objeto con claves numéricas ({"1.5": 15, ...}) → filas ordenadas por clave. */
  /** Filas con clave numérica. Con `admiteSinTope`, la clave "sin_tope" es la última fila, abierta (Infinity). */
  filas(v: unknown, ruta: string, minimo = 0, inclusivo = false, admiteSinTope = false): FilaNumerica[] {
    const o = this.objeto(v, ruta);
    if (!o) return [];
    const filas: FilaNumerica[] = [];
    for (const k of this.claves(o)) {
      const clave = admiteSinTope && k === 'sin_tope' ? Infinity : Number(k);
      if (k.trim() === '' || !(Number.isFinite(clave) || clave === Infinity)) {
        this.error(`${ruta}["${k}"]`, 'la clave tiene que ser un número');
        continue;
      }
      filas.push({ clave, valor: this.numero(o[k], `${ruta}["${k}"]`, minimo, inclusivo) });
    }
    if (filas.length === 0) this.error(ruta, 'no tiene filas');
    return filas.sort((a, b) => a.clave - b.clave);
  }

  /** Objeto que tiene que traer exactamente estas claves. */
  porClaves<K extends string, T>(
    v: unknown,
    ruta: string,
    claves: readonly K[],
    leer: (valor: unknown, ruta: string) => T,
  ): Record<K, T> {
    const resultado = {} as Record<K, T>;
    const o = this.objeto(v, ruta);
    if (!o) return resultado;
    for (const k of this.claves(o)) {
      if (!(claves as readonly string[]).includes(k)) {
        this.error(`${ruta}.${k}`, `clave desconocida (se esperan: ${claves.join(', ')})`);
      }
    }
    for (const k of claves) {
      if (!(k in o)) this.error(`${ruta}.${k}`, 'falta');
      else resultado[k] = leer(o[k], `${ruta}.${k}`);
    }
    return resultado;
  }

  lista(v: unknown, ruta: string): unknown[] {
    if (Array.isArray(v)) return v;
    this.error(ruta, 'tiene que ser una lista');
    return [];
  }

  cabecera(o: Objeto): Cabecera {
    const { fuente, edicion } = o;
    const pendienteVerificar = o['pendiente_verificar'];
    if (typeof fuente !== 'string') this.error('fuente', 'tiene que ser texto');
    if (typeof edicion !== 'string') this.error('edicion', 'tiene que ser texto');
    if (typeof pendienteVerificar !== 'boolean') this.error('pendiente_verificar', 'tiene que ser true o false');
    if (pendienteVerificar !== false) this.diag.archivosPendientesVerificar.push(this.archivo);
    return {
      fuente: typeof fuente === 'string' ? fuente : '',
      edicion: typeof edicion === 'string' ? edicion : '',
      pendienteVerificar: pendienteVerificar !== false,
    };
  }
}

function leerRegla(l: Lector, v: unknown, ruta: string): ReglaSeccion | null {
  if (v === null) {
    l.pendiente(ruta);
    return null;
  }
  const o = l.objeto(v, ruta);
  if (!o) return null;
  switch (o['tipo']) {
    case 'igual_fase':
      l.cargados++;
      return { tipo: 'igual_fase' };
    case 'fija': {
      const mm2 = l.numero(o['mm2'], `${ruta}.mm2`);
      return mm2 === null ? null : { tipo: 'fija', mm2 };
    }
    case 'fraccion_fase': {
      const factor = l.numero(o['factor'], `${ruta}.factor`);
      return factor === null ? null : { tipo: 'fraccion_fase', factor };
    }
    default:
      l.error(`${ruta}.tipo`, 'tiene que ser "igual_fase", "fija" o "fraccion_fase"');
      return null;
  }
}

function leerTramos(l: Lector, v: unknown, ruta: string): TramoRegla[] {
  const tramos = l.lista(v, ruta).map((t, i): TramoRegla => {
    const rt = `${ruta}[${i}]`;
    const o = l.objeto(t, rt);
    if (!o) return { hastaMm2: null, regla: null };
    const hasta = o['hastaMm2'];
    let hastaMm2: TramoRegla['hastaMm2'];
    if (hasta === 'sin_tope') {
      l.cargados++;
      hastaMm2 = 'sin_tope';
    } else {
      hastaMm2 = l.numero(hasta, `${rt}.hastaMm2`);
    }
    return { hastaMm2, regla: leerRegla(l, o['regla'], `${rt}.regla`) };
  });
  if (tramos.length === 0) l.error(ruta, 'tiene que tener al menos un tramo');
  return tramos;
}

/** Lista de destinos, o null si falta. */
function leerDestinos(l: Lector, v: unknown, ruta: string): Destino[] | null {
  if (v === null) {
    l.pendiente(ruta);
    return null;
  }
  if (!Array.isArray(v) || !v.every((x) => (DESTINOS as readonly unknown[]).includes(x))) {
    l.error(ruta, `tiene que ser una lista de destinos (${DESTINOS.join(', ')}), o null si falta`);
    return null;
  }
  l.cargados += v.length;
  return v as Destino[];
}

/** Alcance de una regla; si la clave no está, la regla vale siempre. */
function leerAlcance(l: Lector, o: Record<string, unknown>, ruta: string): AlcanceRegla | null {
  if (!('alcance' in o)) return null;
  const a = l.objeto(o['alcance'], ruta);
  if (!a) return null;
  const pot = l.objeto(a['potenciaMaxKW'], `${ruta}.potenciaMaxKW`);
  return {
    destinos: leerDestinos(l, a['destinos'], `${ruta}.destinos`),
    potenciaMaxKW: {
      '220': l.numero(pot?.['220'] ?? null, `${ruta}.potenciaMaxKW.220`),
      '380': l.numero(pot?.['380'] ?? null, `${ruta}.potenciaMaxKW.380`),
    },
  };
}

type Lectores = { [K in ClaveNorma]: (l: Lector, o: Objeto, cab: Cabecera) => NormaUte[K] };

const LECTORES: Lectores = {
  corrientesAdmisibles(l, o, cab) {
    const metodos = new Map<string, { descripcion: string | null; tablas: TablaIz[] }>();
    const om = l.objeto(o['metodos'], 'metodos');
    for (const clave of om ? l.claves(om) : []) {
      const r = `metodos.${clave}`;
      const m = l.objeto(om?.[clave], r);
      if (!m) continue;
      const tablas: TablaIz[] = [];
      l.lista(m['tablas'], `${r}.tablas`).forEach((t, i) => {
        const rt = `${r}.tablas[${i}]`;
        const ot = l.objeto(t, rt);
        if (!ot) return;
        const aislacion = ot['aislacion'];
        const cargados = ot['conductoresCargados'];
        if (!AISLACIONES.includes(aislacion as Aislacion)) l.error(`${rt}.aislacion`, 'tiene que ser "PVC" o "XLPE"');
        if (cargados !== 2 && cargados !== 3) l.error(`${rt}.conductoresCargados`, 'tiene que ser 2 o 3');
        if (tablas.some((x) => x.aislacion === aislacion && x.conductoresCargados === cargados)) {
          l.error(rt, 'repite aislación y conductores cargados de otra tabla del mismo método');
        }
        tablas.push({
          aislacion: aislacion as Aislacion,
          conductoresCargados: cargados as 2 | 3,
          valores: l.filas(ot['valores'], `${rt}.valores`),
        });
      });
      metodos.set(clave, { descripcion: l.texto(m['descripcion'], `${r}.descripcion`), tablas });
    }
    if (om && metodos.size === 0) l.error('metodos', 'no tiene ningún método');
    return { ...cab, metodos };
  },

  factoresTemperatura(l, o, cab) {
    return { ...cab, porAislacion: l.porClaves(o['porAislacion'], 'porAislacion', AISLACIONES, (v, r) => l.filas(v, r)) };
  },

  factoresAgrupamiento(l, o, cab) {
    const porMetodo = new Map<string, FilaNumerica[]>();
    const om = l.objeto(o['porMetodo'], 'porMetodo');
    for (const clave of om ? l.claves(om) : []) porMetodo.set(clave, l.filas(om?.[clave], `porMetodo.${clave}`, 0, false, true));
    if (om && porMetodo.size === 0) l.error('porMetodo', 'no tiene ningún método');
    return { ...cab, porMetodo };
  },

  caidaTension(l, o, cab) {
    const lim = l.objeto(o['limitesPct'], 'limitesPct');
    return {
      ...cab,
      limitesPct: {
        porTipo: l.porClaves(lim?.['porTipo'], 'limitesPct.porTipo', TIPOS_CIRCUITO, (v, r) => l.limite(v, r)),
        totalPorTipo: l.porClaves(lim?.['totalPorTipo'], 'limitesPct.totalPorTipo', TIPOS_CIRCUITO, (v, r) => l.limite(v, r)),
      },
      temperaturaServicioC: l.porClaves(o['temperaturaServicioC'], 'temperaturaServicioC', AISLACIONES, (v, r) =>
        l.numero(v, r),
      ),
      // X puede ser 0 (se desprecia).
      reactanciaMOhmPorM: l.filas(o['reactanciaMOhmPorM'], 'reactanciaMOhmPorM', 0, true),
    };
  },

  seccionesMinimas(l, o, cab) {
    return { ...cab, porTipo: l.porClaves(o['porTipo'], 'porTipo', TIPOS_CIRCUITO, (v, r) => l.limite(v, r)) };
  },

  conductorProteccion(l, o, cab) {
    return { ...cab, tramos: leerTramos(l, o['tramos'], 'tramos'), alcance: leerAlcance(l, o, 'alcance') };
  },

  conductorNeutro(l, o, cab) {
    const tri = l.objeto(o['trifasico'], 'trifasico');
    return { ...cab, trifasico: { tramos: leerTramos(l, tri?.['tramos'], 'trifasico.tramos') } };
  },

  diferencial(l, o, cab) {
    return {
      ...cab,
      porTipo: l.porClaves(o['porTipo'], 'porTipo', TIPOS_CIRCUITO, (v, r) => {
        const t = l.objeto(v, r);
        const idn = t?.['idnMa'];
        return {
          requiere: l.booleano(t?.['requiere'], `${r}.requiere`),
          idnMa: idn === 'no_aplica' ? (l.cargados++, 'no_aplica' as const) : l.numero(idn, `${r}.idnMa`),
        };
      }),
      aplicaIdnEnDestinos: leerDestinos(l, o['aplicaIdnEnDestinos'] ?? null, 'aplicaIdnEnDestinos'),
    };
  },

  desequilibrio(l, o, cab) {
    return { ...cab, admitidoPctPorPotenciaKW: l.filas(o['admitidoPctPorPotenciaKW'], 'admitidoPctPorPotenciaKW', 0, false, true) };
  },

  motores(l, o, cab) {
    return {
      ...cab,
      factorConductorMotorSolo: l.numero(o['factorConductorMotorSolo'], 'factorConductorMotorSolo', 1, true),
      potenciaMaxMonofasicoHP: l.numero(o['potenciaMaxMonofasicoHP'], 'potenciaMaxMonofasicoHP'),
    };
  },

  bocasPorCircuito(l, o, cab) {
    return {
      ...cab,
      maximoPorProteccion: l.porClaves(o['maximoPorProteccion'], 'maximoPorProteccion', ['luz', 'toma'], (v, r) => l.numero(v, r)),
    };
  },

  conductos(l, o, cab) {
    const tipos = ['aislante_liviano', 'aislante_mediano', 'aislante_pesado', 'metalico_liviano', 'metalico_pesado'] as const;
    return {
      ...cab,
      circuitosPorDiametroMm: l.filas(o['circuitosPorDiametroMm'], 'circuitosPorDiametroMm'),
      porTipo: l.porClaves(o['porTipo'], 'porTipo', tipos, (v, r) => {
        // Una tabla en null: todavía no cargada.
        if (v === null) {
          l.pendiente(r);
          return null;
        }
        const t = l.objeto(v, r);
        if (!t) return null;
        const diametros: { mm: number; texto: string }[] = [];
        l.lista(t['diametros'], `${r}.diametros`).forEach((d, i) => {
          const od = l.objeto(d, `${r}.diametros[${i}]`);
          const mm = od ? l.numero(od['mm'], `${r}.diametros[${i}].mm`) : null;
          const texto = od ? l.texto(od['texto'], `${r}.diametros[${i}].texto`) : null;
          if (mm !== null && texto !== null) diametros.push({ mm, texto });
        });
        if (diametros.some((d, i) => i > 0 && d.mm <= (diametros[i - 1] as { mm: number }).mm)) l.error(`${r}.diametros`, 'tienen que ir de menor a mayor');
        const conductores: TablaConducto['conductores'] = [];
        const filas = l.objeto(t['conductores'], `${r}.conductores`);
        for (const k of filas ? l.claves(filas) : []) {
          const seccion = Number(k);
          const rf = `${r}.conductores["${k}"]`;
          if (!(seccion > 0)) l.error(rf, 'la clave tiene que ser una sección en mm²');
          const valores = l.lista(filas?.[k], rf).map((x, i) => l.numero(x, `${rf}[${i}]`, 0, true));
          if (valores.length !== diametros.length) l.error(rf, `tiene que traer un valor por diámetro (${diametros.length})`);
          conductores.push({ seccion, valores });
        }
        conductores.sort((a, b) => a.seccion - b.seccion);
        return { tabla: l.texto(t['tabla'], `${r}.tabla`) ?? '', diametros, conductores };
      }),
    };
  },

  coloresConductores(l, o, cab) {
    const texto = (v: unknown, r: string) => l.texto(v, r);
    /** Lista de claves de color, o null si todavía no se cargó. */
    const claves = (v: unknown, ruta: string): string[] | null => {
      if (v === null) {
        l.pendiente(ruta);
        return null;
      }
      if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && x !== '')) {
        l.error(ruta, 'tiene que ser una lista de claves de color, o null si falta');
        return null;
      }
      l.cargados += v.length;
      return v as string[];
    };
    const prohibidos = l.objeto(o['prohibidosEnFase'], 'prohibidosEnFase');
    return {
      ...cab,
      fases: l.porClaves(o['fases'], 'fases', ['L1', 'L2', 'L3'], texto),
      neutro: texto(o['neutro'], 'neutro'),
      proteccion: l.porClaves(o['proteccion'], 'proteccion', ['PE', 'PEN'], texto),
      admitidosEnPE: claves(o['admitidosEnPE'], 'admitidosEnPE'),
      prohibidosEnFase: {
        siempre: claves(prohibidos?.['siempre'] ?? null, 'prohibidosEnFase.siempre'),
        conNeutro: claves(prohibidos?.['conNeutro'] ?? null, 'prohibidosEnFase.conNeutro'),
      },
    };
  },

  proteccionesNormalizadas(l, o, cab) {
    const lista = <T>(v: unknown, ruta: string, ok: (x: unknown) => x is T): T[] | null => {
      if (v === null) {
        l.pendiente(ruta);
        return null;
      }
      if (!Array.isArray(v) || v.length === 0 || !v.every(ok)) {
        l.error(ruta, 'tiene que ser una lista no vacía, o null si falta');
        return null;
      }
      l.cargados += v.length;
      return v;
    };
    const corrientes = lista(o['corrientesNominalesA'], 'corrientesNominalesA', (x): x is number => typeof x === 'number' && x > 0);
    if (corrientes && corrientes.some((x, i) => i > 0 && x <= (corrientes[i - 1] as number))) {
      l.error('corrientesNominalesA', 'tiene que ir de menor a mayor, sin repetir');
    }
    const sob = l.objeto(o['sobrecarga'], 'sobrecarga');
    return {
      ...cab,
      corrientesNominalesA: corrientes,
      curvas: lista(o['curvas'], 'curvas', (x): x is string => typeof x === 'string' && x !== ''),
      sobrecarga: { k2: l.numero(sob?.['k2'], 'sobrecarga.k2'), factorIz: l.numero(sob?.['factorIz'], 'sobrecarga.factorIz') },
    };
  },
};

/** Valida y normaliza los archivos de la norma. Si hay errores de forma, `norma` es null. */
export function cargarNorma(fuentes: FuentesNorma): ResultadoCargaNorma {
  const diagnostico: DiagnosticoNorma = {
    errores: [],
    pendientes: [],
    archivosPendientesVerificar: [],
    valoresCargados: {},
  };
  const norma: Partial<NormaUte> = {};

  for (const clave of Object.keys(ARCHIVOS_NORMA) as ClaveNorma[]) {
    const archivo = ARCHIVOS_NORMA[clave];
    const l = new Lector(archivo, diagnostico);
    const o = fuentes[clave];
    if (!esObjeto(o)) {
      l.error('(raíz)', 'el archivo falta o no es un objeto JSON');
      continue;
    }
    const cab = l.cabecera(o);
    (norma as Record<ClaveNorma, unknown>)[clave] = LECTORES[clave](l, o, cab);
    diagnostico.valoresCargados[archivo] = l.cargados;
  }

  return { norma: diagnostico.errores.length === 0 ? (norma as NormaUte) : null, diagnostico };
}
