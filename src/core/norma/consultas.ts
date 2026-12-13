/**
 * Consultas a la norma cargada. Cada una devuelve el valor con su fuente, o
 * "sin dato" con la lista de lo que falta. Reglas de búsqueda:
 * - Temperatura y agrupamiento que no están en la tabla: se usa la fila
 *   siguiente más alta (más conservadora) y se anota en la traza.
 * - Secciones: tienen que estar exactamente en la tabla.
 */
import type { Aislacion, Destino, Funcion, MetaProyecto, Suministro, TipoCircuito, TipoConducto } from '../model/tipos.ts';
import { fmt, sinDato, valor, type Dato } from './dato.ts';
import {
  ARCHIVOS_NORMA,
  type Cabecera,
  type FilaNumerica,
  type Limite,
  type NormaUte,
  type ReglaSeccion,
  type TramoRegla,
} from './tipos.ts';

const ETIQUETA_TIPO: Record<TipoCircuito, string> = {
  iluminacion: 'iluminación',
  tomacorrientes: 'tomacorrientes',
  uso_especifico: 'uso específico',
  motor: 'motor',
  alimentador: 'alimentador',
  otro: 'otro',
  linea_general: 'la línea general',
};

const ETIQUETA_DESTINO: Record<Destino, string> = {
  vivienda: 'vivienda',
  comercio: 'comercio u oficina',
  industria: 'industria',
  otro: 'otro destino',
};

/**
 * Datos de la instalación que deciden si una regla del RBT aplica: el destino,
 * la potencia contratada y la clase de tensión del suministro ("220" V o "380" V
 * en el RBT de 2001; hoy 230 V y 400 V).
 */
export interface ContextoInstalacion {
  destino: Destino | null;
  potenciaContratadaKW: number | null;
  claseTension: '220' | '380';
}

/** Trifásico de 400 V (TT): clase "380" del RBT. Monofásico o IT de 230 V: clase "220". */
export function contextoInstalacion(meta: Pick<MetaProyecto, 'destino'>, s: Suministro): ContextoInstalacion {
  return {
    destino: meta.destino,
    potenciaContratadaKW: s.potenciaContratadaKW ?? null,
    claseTension: s.tipo === 'trifasico' && s.tensionFF > 300 ? '380' : '220',
  };
}

function fuente(archivo: string, cab: Cabecera): string {
  return `${archivo} (${cab.fuente})`;
}

function seccionTxt(s: number): string {
  return `${fmt(s)} mm²`;
}

/** Fila exacta o la siguiente más alta. */
function filaIgualOMayor(filas: readonly FilaNumerica[], x: number): FilaNumerica | undefined {
  return filas.find((f) => f.clave >= x);
}

function tablaDe(n: NormaUte, metodo: string, aislacion: Aislacion, cargados: 2 | 3) {
  const archivo = ARCHIVOS_NORMA.corrientesAdmisibles;
  const m = n.corrientesAdmisibles.metodos.get(metodo);
  if (!m) return sinDato<FilaNumerica[]>(`${archivo}: el método de instalación "${metodo}" no está en la tabla`);
  const t = m.tablas.find((x) => x.aislacion === aislacion && x.conductoresCargados === cargados);
  if (!t) {
    return sinDato<FilaNumerica[]>(
      `${archivo}: método "${metodo}" sin tabla para ${aislacion} con ${cargados} conductores cargados`,
    );
  }
  return valor(t.valores, fuente(archivo, n.corrientesAdmisibles));
}

/** Secciones de la tabla de Iz que corresponde al circuito, de menor a mayor. */
export function seccionesDisponibles(n: NormaUte, metodo: string, aislacion: Aislacion, cargados: 2 | 3): Dato<number[]> {
  const t = tablaDe(n, metodo, aislacion, cargados);
  return t.tipo === 'valor' ? valor(t.valor.map((f) => f.clave), t.fuente) : t;
}

export function izDeTabla(n: NormaUte, metodo: string, aislacion: Aislacion, cargados: 2 | 3, s: number): Dato<number> {
  const t = tablaDe(n, metodo, aislacion, cargados);
  if (t.tipo === 'sin_dato') return t;
  const fila = t.valor.find((f) => f.clave === s);
  const desc = `Iz de ${seccionTxt(s)} (método "${metodo}", ${aislacion}, ${cargados} conductores cargados)`;
  if (!fila) return sinDato(`${ARCHIVOS_NORMA.corrientesAdmisibles}: no hay fila para ${desc}`);
  if (fila.valor === null) return sinDato(`${ARCHIVOS_NORMA.corrientesAdmisibles}: ${desc}`);
  return valor(fila.valor, t.fuente);
}

export function factorTemperatura(n: NormaUte, aislacion: Aislacion, tempC: number): Dato<number> {
  const archivo = ARCHIVOS_NORMA.factoresTemperatura;
  const fila = filaIgualOMayor(n.factoresTemperatura.porAislacion[aislacion], tempC);
  if (!fila) return sinDato(`${archivo}: ${aislacion} no llega a ${fmt(tempC)} °C`);
  if (fila.valor === null) return sinDato(`${archivo}: factor para ${aislacion} a ${fmt(fila.clave)} °C`);
  const nota = fila.clave === tempC ? undefined : `${fmt(tempC)} °C no está en la tabla: se usó ${fmt(fila.clave)} °C`;
  return valor(fila.valor, fuente(archivo, n.factoresTemperatura), nota);
}

export function factorAgrupamiento(n: NormaUte, metodo: string, cantidad: number): Dato<number> {
  const archivo = ARCHIVOS_NORMA.factoresAgrupamiento;
  const filas = n.factoresAgrupamiento.porMetodo.get(metodo);
  if (!filas) return sinDato(`${archivo}: el método "${metodo}" no está en la tabla`);
  const fila = filaIgualOMayor(filas, cantidad);
  if (!fila) return sinDato(`${archivo}: método "${metodo}" no llega a ${cantidad} conductores cargados agrupados`);
  const anterior = filas[filas.indexOf(fila) - 1]?.clave;
  const fila_ = fila.clave === Infinity ? `más de ${anterior ?? 0}` : `hasta ${fila.clave}`;
  if (fila.valor === null) return sinDato(`${archivo}: factor para método "${metodo}" con ${fila_} conductores cargados`);
  const nota = fila.clave === cantidad ? undefined : `${cantidad} conductores cargados: fila "${fila_}"`;
  return valor(fila.valor, fuente(archivo, n.factoresAgrupamiento), nota);
}

function limite(l: Limite, archivo: string, cab: Cabecera, desc: string): Dato<number | 'no_aplica'> {
  return l === null ? sinDato(`${archivo}: ${desc}`) : valor(l, fuente(archivo, cab));
}

export function limiteCaidaTramo(n: NormaUte, tipo: TipoCircuito): Dato<number | 'no_aplica'> {
  return limite(
    n.caidaTension.limitesPct.porTipo[tipo],
    ARCHIVOS_NORMA.caidaTension,
    n.caidaTension,
    `límite de caída para circuitos de ${ETIQUETA_TIPO[tipo]}`,
  );
}

export function limiteCaidaTotal(n: NormaUte, tipo: TipoCircuito): Dato<number | 'no_aplica'> {
  return limite(
    n.caidaTension.limitesPct.totalPorTipo[tipo],
    ARCHIVOS_NORMA.caidaTension,
    n.caidaTension,
    `límite de caída total para circuitos de ${ETIQUETA_TIPO[tipo]}`,
  );
}

export function temperaturaServicio(n: NormaUte, aislacion: Aislacion): Dato<number> {
  const v = n.caidaTension.temperaturaServicioC[aislacion];
  const archivo = ARCHIVOS_NORMA.caidaTension;
  return v === null ? sinDato(`${archivo}: temperatura de servicio de ${aislacion}`) : valor(v, fuente(archivo, n.caidaTension));
}

/** Reactancia en Ω/m (el JSON la guarda en mΩ/m). */
export function reactanciaOhmPorM(n: NormaUte, s: number): Dato<number> {
  const archivo = ARCHIVOS_NORMA.caidaTension;
  const fila = n.caidaTension.reactanciaMOhmPorM.find((f) => f.clave === s);
  if (!fila) return sinDato(`${archivo}: no hay reactancia para ${seccionTxt(s)}`);
  if (fila.valor === null) return sinDato(`${archivo}: reactancia de ${seccionTxt(s)}`);
  return valor(fila.valor / 1000, fuente(archivo, n.caidaTension));
}

/** Sección mínima del tipo de circuito, o "no_aplica" si el RBT no fija una (sale de la corriente y la caída). */
export function seccionMinima(n: NormaUte, tipo: TipoCircuito): Dato<number | 'no_aplica'> {
  const v = n.seccionesMinimas.porTipo[tipo];
  const archivo = ARCHIVOS_NORMA.seccionesMinimas;
  return v === null
    ? sinDato(`${archivo}: sección mínima para ${ETIQUETA_TIPO[tipo]}`)
    : valor(v, fuente(archivo, n.seccionesMinimas));
}

function reglaPorTramo(tramos: readonly TramoRegla[], s: number, archivo: string, cab: Cabecera, ruta: string): Dato<ReglaSeccion> {
  for (const [i, t] of tramos.entries()) {
    if (t.hastaMm2 === null) return sinDato(`${archivo}: límite del tramo ${i + 1} (${ruta})`);
    if (t.hastaMm2 === 'sin_tope' || s <= t.hastaMm2) {
      if (t.regla === null) return sinDato(`${archivo}: regla del tramo ${i + 1} (${ruta})`);
      return valor(t.regla, fuente(archivo, cab), `tramo ${i + 1}`);
    }
  }
  return sinDato(`${archivo}: ningún tramo cubre ${seccionTxt(s)} (${ruta})`);
}

/**
 * Regla del PE para una sección de fase. Si el JSON trae `alcance`, primero
 * se verifica que la instalación esté dentro (destino y potencia contratada):
 * si no se sabe, o queda afuera, es "sin dato" (el RBT leído no da la regla).
 */
export function reglaPE(n: NormaUte, s: number, ctx: ContextoInstalacion): Dato<ReglaSeccion> {
  const archivo = ARCHIVOS_NORMA.conductorProteccion;
  const a = n.conductorProteccion.alcance;
  if (a) {
    const faltan: string[] = [];
    if (a.destinos === null) faltan.push(`${archivo}: destinos donde vale la regla del PE`);
    else if (ctx.destino === null) faltan.push('destino de la instalación (la regla del PE depende del destino)');
    else if (!a.destinos.includes(ctx.destino)) {
      faltan.push(`${archivo}: regla del PE para ${ETIQUETA_DESTINO[ctx.destino]} (la cargada vale para ${a.destinos.map((d) => ETIQUETA_DESTINO[d]).join(', ')})`);
    }
    const max = a.potenciaMaxKW[ctx.claseTension];
    if (max === null) faltan.push(`${archivo}: potencia máxima en ${ctx.claseTension} V para la regla del PE`);
    else if (ctx.potenciaContratadaKW === null) faltan.push(`potencia contratada (la regla del PE vale hasta ${fmt(max)} kW en ${ctx.claseTension} V)`);
    else if (ctx.potenciaContratadaKW > max) {
      faltan.push(`${archivo}: regla del PE para más de ${fmt(max)} kW en ${ctx.claseTension} V (el RBT leído no la da)`);
    }
    if (faltan.length > 0) return sinDato(...faltan);
  }
  return reglaPorTramo(n.conductorProteccion.tramos, s, archivo, n.conductorProteccion, 'PE');
}

/** Desequilibrio admitido entre fases según la potencia contratada (RBT cap. II, Tabla I). */
export function desequilibrioAdmitido(n: NormaUte, potenciaContratadaKW: number | null): Dato<number> {
  const archivo = ARCHIVOS_NORMA.desequilibrio;
  if (potenciaContratadaKW === null) return sinDato('potencia contratada (para el desequilibrio admitido entre fases)');
  const fila = filaIgualOMayor(n.desequilibrio.admitidoPctPorPotenciaKW, potenciaContratadaKW);
  if (!fila) return sinDato(`${archivo}: desequilibrio admitido para ${fmt(potenciaContratadaKW)} kW`);
  if (fila.valor === null) return sinDato(`${archivo}: desequilibrio admitido hasta ${Number.isFinite(fila.clave) ? `${fmt(fila.clave)} kW` : 'el final de la tabla'}`);
  return valor(fila.valor, fuente(archivo, n.desequilibrio), Number.isFinite(fila.clave) ? `hasta ${fmt(fila.clave)} kW contratados` : 'potencia mayor que la última fila');
}

export function reglaNeutroTrifasico(n: NormaUte, s: number): Dato<ReglaSeccion> {
  return reglaPorTramo(
    n.conductorNeutro.trifasico.tramos,
    s,
    ARCHIVOS_NORMA.conductorNeutro,
    n.conductorNeutro,
    'neutro trifásico',
  );
}

export function corrientesNominales(n: NormaUte): Dato<number[]> {
  const v = n.proteccionesNormalizadas.corrientesNominalesA;
  const archivo = ARCHIVOS_NORMA.proteccionesNormalizadas;
  return v === null ? sinDato(`${archivo}: corrientes nominales normalizadas`) : valor(v, fuente(archivo, n.proteccionesNormalizadas));
}

/** Iz mínima de los conductores de un motor solo, como múltiplo de la corriente a plena carga (RBT cap. XIX 1.1.1). */
export function factorConductorMotor(n: NormaUte): Dato<number> {
  const v = n.motores.factorConductorMotorSolo;
  const archivo = ARCHIVOS_NORMA.motores;
  return v === null ? sinDato(`${archivo}: factor de los conductores de un motor solo`) : valor(v, fuente(archivo, n.motores));
}

/** Potencia máxima de un motor monofásico, en HP (RBT cap. XIX 1). */
export function potenciaMaxMotorMonofasicoHP(n: NormaUte): Dato<number> {
  const v = n.motores.potenciaMaxMonofasicoHP;
  const archivo = ARCHIVOS_NORMA.motores;
  return v === null ? sinDato(`${archivo}: potencia máxima de un motor monofásico`) : valor(v, fuente(archivo, n.motores));
}

/** Cantidad máxima de puntos de luz o de tomacorrientes en salto sobre una sola protección (RBT cap. IX 4). */
export function maximoBocas(n: NormaUte, tipo: 'luz' | 'toma'): Dato<number> {
  const v = n.bocasPorCircuito.maximoPorProteccion[tipo];
  const archivo = ARCHIVOS_NORMA.bocasPorCircuito;
  const que = tipo === 'luz' ? 'puntos de luz' : 'tomacorrientes';
  return v === null ? sinDato(`${archivo}: máximo de ${que} por protección`) : valor(v, fuente(archivo, n.bocasPorCircuito));
}

export interface ConductoParaConductores {
  /** Nombre de la tabla del cap. IV. */
  tabla: string;
  /** Menor diámetro de la tabla donde entran; null si no entran en ninguno. */
  minimo: { mm: number; texto: string } | null;
  /** El diámetro de la tabla que se toma para el elegido (el inmediato inferior si no está) y cuántos entran; null sin diámetro elegido. */
  elegido: { mm: number; texto: string; caben: number } | null;
}

/**
 * Conducto para los conductores de un circuito (RBT cap. IV, Tablas I a V).
 * Si la sección no está en la tabla, se usa la fila siguiente (más gruesa); si
 * el diámetro elegido no está, el inmediato inferior de la tabla.
 */
export function conductoParaConductores(
  n: NormaUte,
  tipo: TipoConducto,
  seccion: number,
  cantidad: number,
  diametroMm: number | null,
): Dato<ConductoParaConductores> {
  const archivo = ARCHIVOS_NORMA.conductos;
  const t = n.conductos.porTipo[tipo];
  if (!t) return sinDato(`${archivo}: tabla del conducto ${tipo.replace('_', ' ')}`);
  const fila = t.conductores.find((f) => f.seccion >= seccion - 1e-9);
  if (!fila) return sinDato(`${archivo}: conductores de ${seccionTxt(seccion)} en la ${t.tabla}`);
  if (fila.valores.some((v) => v === null)) return sinDato(`${archivo}: fila de ${seccionTxt(fila.seccion)} de la ${t.tabla}`);
  const valores = fila.valores as number[];
  const iMin = valores.findIndex((v) => v >= cantidad);
  const minimo = iMin >= 0 ? (t.diametros[iMin] ?? null) : null;
  let elegido: ConductoParaConductores['elegido'] = null;
  if (diametroMm !== null) {
    let i = -1;
    t.diametros.forEach((d, k) => {
      if (d.mm <= diametroMm + 1e-9) i = k;
    });
    const d = t.diametros[i];
    elegido = d ? { ...d, caben: valores[i] ?? 0 } : { mm: diametroMm, texto: `${fmt(diametroMm)} mm`, caben: 0 };
  }
  const nota = fila.seccion !== seccion ? `fila de ${seccionTxt(fila.seccion)} (la siguiente de la tabla)` : undefined;
  return valor({ tabla: t.tabla, minimo, elegido }, fuente(archivo, n.conductos), nota);
}

export function condicionSobrecarga(n: NormaUte): Dato<{ k2: number; factorIz: number }> {
  const { k2, factorIz } = n.proteccionesNormalizadas.sobrecarga;
  const archivo = ARCHIVOS_NORMA.proteccionesNormalizadas;
  const faltan = [
    ...(k2 === null ? [`${archivo}: k2 (I2 = k2 × In)`] : []),
    ...(factorIz === null ? [`${archivo}: factor de Iz para la condición I2 ≤ factor × Iz`] : []),
  ];
  if (k2 === null || factorIz === null) return sinDato(...faltan);
  return valor({ k2, factorIz }, fuente(archivo, n.proteccionesNormalizadas));
}

/**
 * Si un tipo de circuito requiere diferencial y con qué IΔn. El IΔn de la
 * tabla vale solo en los destinos de `aplicaIdnEnDestinos`; en los demás es
 * null (el RBT no lo fija). Sin destino elegido, el IΔn es "sin dato".
 */
export function diferencialRequerido(
  n: NormaUte,
  tipo: TipoCircuito,
  destino: Destino | null,
): Dato<{ requiere: boolean; idnMa: number | null }> {
  const d = n.diferencial.porTipo[tipo];
  const archivo = ARCHIVOS_NORMA.diferencial;
  const f = fuente(archivo, n.diferencial);
  if (d.requiere === null) return sinDato(`${archivo}: si ${ETIQUETA_TIPO[tipo]} requiere diferencial`);
  if (!d.requiere) return valor({ requiere: false, idnMa: null }, f);
  const destinos = n.diferencial.aplicaIdnEnDestinos;
  if (destinos === null) return sinDato(`${archivo}: destinos donde vale el IΔn`);
  if (destino === null) return sinDato('destino de la instalación (el IΔn depende del destino)');
  if (!destinos.includes(destino)) {
    return valor({ requiere: true, idnMa: null }, f, `IΔn no fijado para ${ETIQUETA_DESTINO[destino]}: sale de la resistencia de tierra`);
  }
  if (d.idnMa === null) return sinDato(`${archivo}: IΔn para ${ETIQUETA_TIPO[tipo]}`);
  return valor({ requiere: true, idnMa: d.idnMa === 'no_aplica' ? null : d.idnMa }, f);
}

/** Sistema del tramo donde está el cable: si hay neutro y qué fases de la red toma. */
export interface ContextoColor {
  sistema: 'monofasico' | 'monofasico_entre_fases' | 'trifasico';
  /** Fases de la red que toma el tramo (para sugerir la función de cada cable). */
  fases?: readonly Funcion[];
}

const ETIQUETA_FUNCION: Record<Funcion, string> = { L1: 'R', L2: 'S', L3: 'T', N: 'N', PE: 'PE', PEN: 'PEN' };

/**
 * Color (clave de la paleta) de un cable según su función. Cada fase lleva el
 * color de la fase de la red que es (R, S o T), también en monofásico (RBT
 * cap. II 3.2 i; Norma de Enlace 7.4.2 h).
 */
export function colorPorFuncion(n: NormaUte, funcion: Funcion, contexto: ContextoColor): Dato<string> {
  const c = n.coloresConductores;
  const archivo = ARCHIVOS_NORMA.coloresConductores;
  let clave: string | null;
  let desc: string;
  if (funcion === 'PE' || funcion === 'PEN') {
    clave = c.proteccion[funcion];
    desc = `color de ${funcion}`;
  } else if (funcion === 'N') {
    if (contexto.sistema === 'monofasico_entre_fases') return sinDato(`${archivo}: un monofásico entre fases no tiene neutro`);
    clave = c.neutro;
    desc = 'color del neutro';
  } else {
    clave = c.fases[funcion];
    desc = `color de la fase ${ETIQUETA_FUNCION[funcion]}`;
  }
  return clave === null ? sinDato(`${archivo}: ${desc}`) : valor(clave, fuente(archivo, c));
}

/**
 * ¿Admite la norma este color (elegido a mano) para un cable de esta función?
 * Neutro: solo el del neutro. PE: los de 'admitidosEnPE'. Fase: cualquiera
 * salvo los prohibidos (los de 'conNeutro' solo si el tramo tiene neutro).
 * Devuelve el motivo si no lo admite, o null si lo admite.
 */
export function motivoColorNoAdmitido(n: NormaUte, funcion: Funcion, clave: string, contexto: ContextoColor): Dato<string | null> {
  const c = n.coloresConductores;
  const archivo = ARCHIVOS_NORMA.coloresConductores;
  const f = fuente(archivo, c);
  if (funcion === 'PEN') return valor(null, f);
  if (funcion === 'N') {
    if (c.neutro === null) return sinDato(`${archivo}: color del neutro`);
    return valor(clave === c.neutro ? null : 'el neutro tiene que ser azul claro', f);
  }
  if (funcion === 'PE') {
    if (c.admitidosEnPE === null) return sinDato(`${archivo}: admitidosEnPE`);
    return valor(c.admitidosEnPE.includes(clave) ? null : 'el conductor de protección tiene que ser verde/amarillo', f);
  }
  const { siempre, conNeutro } = c.prohibidosEnFase;
  if (siempre === null || conNeutro === null) return sinDato(`${archivo}: prohibidosEnFase`);
  if (siempre.includes(clave)) return valor('una fase no puede llevar el color de protección, verde ni amarillo', f);
  if (contexto.sistema !== 'monofasico_entre_fases' && conNeutro.includes(clave)) return valor('con neutro, una fase no puede ser azul', f);
  return valor(null, f);
}
