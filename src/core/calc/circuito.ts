/**
 * Cálculo de un circuito según docs/03-CALCULO-UTE.md (pasos 1 a 11).
 *
 * Función pura: recibe la potencia de cálculo, la longitud, la protección
 * asignada y la caída aguas arriba ya resueltas (eso lo arma calc/proyecto.ts)
 * y la norma cargada. Cada dato normativo que falta se informa como "sin dato";
 * nunca se reemplaza por un valor por defecto.
 */
import type { Circuito, Estado, Suministro } from '../model/tipos.ts';
import {
  condicionSobrecarga,
  conductoParaConductores,
  corrientesNominales,
  diferencialRequerido,
  factorAgrupamiento,
  factorConductorMotor,
  factorTemperatura,
  izDeTabla,
  limiteCaidaTotal,
  limiteCaidaTramo,
  maximoBocas,
  potenciaMaxMotorMonofasicoHP,
  reactanciaOhmPorM,
  reglaNeutroTrifasico,
  reglaPE,
  seccionesDisponibles,
  seccionMinima,
  temperaturaServicio,
  type ContextoInstalacion,
} from '../norma/consultas.ts';
import { fmt, sinDato, valor, type Dato } from '../norma/dato.ts';
import type { NormaUte, ReglaSeccion } from '../norma/tipos.ts';
import { COBRE, W_POR_HP } from './constantes.ts';
import type { Aviso, CodigoAviso, EstadoCalculo, NivelAviso, PasoTraza, ResultadoCircuito } from './tipos.ts';

const METODO = 'docs/03-CALCULO-UTE.md';

export interface EntradaCircuito {
  circuito: Circuito;
  suministro: Suministro;
  /**
   * P de cálculo: potencia × factor de demanda, o la demanda del seccional si
   * es alimentador. null si falta algún dato (se dice cuál en `faltan`).
   */
  potencia: { w: number | null; regla: string; detalle: string; faltan?: string[] };
  /** Longitud en m, ya con el margen de subidas y bajadas si vino de la planta. */
  longitud: Dato<number>;
  /** Protección asignada (cableado o alimentación), si hay. */
  proteccion: { inA: number; descripcion: string } | null;
  /** Caída acumulada desde el origen de la instalación (salida del ICP) hasta el tablero del circuito, en %. */
  duAguasArriba: Dato<number>;
  /** Destino, potencia contratada y tensión: deciden si aplican algunas reglas (diferencial, PE). */
  instalacion: ContextoInstalacion;
  /** Símbolos de luz y de tomacorriente del circuito en la planta (vista del cálculo), si hay planta. */
  bocas?: { luz: number; toma: number };
}

interface ErrorCalculo {
  tipo: 'error';
  codigo: CodigoAviso;
  mensaje: string;
  /** true = no cumple la norma (en un existente se baja a advertencia); false = datos mal cargados. */
  conformidad: boolean;
}

type Paso<T> = Dato<T> | ErrorCalculo;
type NoValor = { tipo: 'sin_dato'; faltan: string[] } | ErrorCalculo;
type Valores<T extends readonly Paso<unknown>[]> = { -readonly [K in keyof T]: T[K] extends Paso<infer U> ? U : never };

/** Si todos los pasos tienen valor, los devuelve; si no, el primer error o la suma de lo que falta. */
function todos<T extends readonly Paso<unknown>[]>(...pasos: T): { ok: true; v: Valores<T> } | { ok: false; paso: NoValor } {
  const error = pasos.find((p): p is ErrorCalculo => p.tipo === 'error');
  if (error) return { ok: false, paso: error };
  const faltan = pasos.flatMap((p) => (p.tipo === 'sin_dato' ? p.faltan : []));
  if (faltan.length > 0) return { ok: false, paso: { tipo: 'sin_dato', faltan } };
  return { ok: true, v: pasos.map((p) => (p as { valor: unknown }).valor) as Valores<T> };
}

function noCumple(codigo: CodigoAviso, mensaje: string): ErrorCalculo {
  return { tipo: 'error', codigo, mensaje, conformidad: true };
}

/** Junta avisos, datos faltantes y traza del cálculo de un circuito. */
class Registro {
  readonly avisos: (Aviso & { conformidad?: boolean })[] = [];
  readonly faltan = new Set<string>();
  readonly traza: PasoTraza[] = [];

  aviso(nivel: NivelAviso, codigo: CodigoAviso, mensaje: string, conformidad = false): void {
    if (!this.avisos.some((a) => a.codigo === codigo && a.mensaje === mensaje)) {
      this.avisos.push({ nivel, codigo, mensaje, conformidad });
    }
  }

  /** Anota lo que falta o el error de un paso; no hace nada si tiene valor. */
  registrar(p: Paso<unknown>): void {
    if (p.tipo === 'sin_dato') p.faltan.forEach((f) => this.faltan.add(f));
    else if (p.tipo === 'error') this.aviso('error', p.codigo, p.mensaje, p.conformidad);
  }

  paso(t: PasoTraza): void {
    this.traza.push(t);
  }
}

export function resultadoBase(c: Circuito): ResultadoCircuito {
  return {
    circuitoId: c.id,
    tableroId: c.tableroId,
    estadoElemento: c.estado,
    sistema: null,
    potenciaCalculoW: null,
    ib: null,
    in: null,
    inOrigen: null,
    iz: null,
    seccionPorCorriente: null,
    seccionPorCaida: null,
    seccionMinima: null,
    seccion: null,
    seccionForzada: false,
    duTramoPct: null,
    longitudM: null,
    duAcumuladaPct: null,
    seccionPE: null,
    seccionNeutro: null,
    conductoMinimo: null,
    diferencial: null,
    estado: 'ok',
    avisos: [],
    traza: [],
  };
}

/** Estado del resultado: error > sin dato > advertencia > ok. */
export function estadoSegunAvisos(avisos: readonly Aviso[]): EstadoCalculo {
  if (avisos.some((a) => a.nivel === 'error')) return 'error';
  if (avisos.some((a) => a.nivel === 'sin_dato')) return 'sin_dato';
  if (avisos.some((a) => a.nivel === 'advertencia')) return 'advertencia';
  return 'ok';
}

/** Agrega un aviso a un resultado ya cerrado y recalcula su estado. */
export function agregarAviso(r: ResultadoCircuito, aviso: Aviso): void {
  r.avisos.push(aviso);
  r.estado = estadoSegunAvisos(r.avisos);
}

function cerrar(r: ResultadoCircuito, reg: Registro, estadoElemento: Estado): ResultadoCircuito {
  // Un circuito existente que no cumple no bloquea el trabajo: "existente no conforme".
  if (estadoElemento === 'existente') {
    const noConformes = reg.avisos.filter((a) => a.nivel === 'error' && a.conformidad);
    noConformes.forEach((a) => (a.nivel = 'advertencia'));
    if (noConformes.length > 0) {
      reg.aviso('advertencia', 'existente_no_conforme', 'Circuito existente no conforme: no cumple con la norma (ver avisos).');
    }
  }
  for (const f of reg.faltan) reg.aviso('sin_dato', 'sin_dato', `Falta: ${f}`);
  r.avisos = reg.avisos.map(({ nivel, codigo, mensaje }) => ({ nivel, codigo, mensaje }));
  r.traza = reg.traza;
  r.estado = estadoSegunAvisos(r.avisos);
  return r;
}

/** Sistema del circuito según sus fases: 1 = F-N, 2 = entre fases, 3 = trifásico. */
export function sistemaDeFases(cantidad: number): ResultadoCircuito['sistema'] {
  return cantidad === 1 ? 'monofasico' : cantidad === 2 ? 'monofasico_entre_fases' : cantidad === 3 ? 'trifasico' : null;
}

/** Valores cargados pero inválidos. Lo que falta (null) no es un error: se informa como faltante. */
function problemasDeDatos(e: EntradaCircuito): string[] {
  const c = e.circuito;
  const s = e.suministro;
  const p: string[] = [];
  if (c.fases.length > 3) p.push('Tiene que tener 1 fase (fase-neutro), 2 (entre fases) o 3 (trifásico).');
  if (new Set(c.fases).size !== c.fases.length) p.push('Tiene fases repetidas.');
  if (c.fases.length === 3 && s.tipo === 'monofasico') p.push('Es trifásico pero el suministro es monofásico.');
  if (c.fases.length === 1 && s.esquemaTierra === 'IT') {
    p.push('En un sistema IT no hay neutro distribuido: el circuito monofásico tiene que ir entre dos fases.');
  }
  if (c.fases.length === 2 && s.tipo === 'monofasico' && s.esquemaTierra !== 'IT') {
    p.push('Un suministro monofásico fase-neutro no tiene dos fases para un circuito entre fases.');
  }
  if (c.cosPhi !== null && !(c.cosPhi > 0 && c.cosPhi <= 1)) p.push('El cos φ tiene que estar entre 0 (excluido) y 1.');
  if (e.potencia.w !== null && !(e.potencia.w >= 0)) p.push('La potencia de cálculo no puede ser negativa.');
  if (c.factorDemanda !== null && !(c.factorDemanda >= 0)) p.push('El factor de demanda no puede ser negativo.');
  if (c.agrupamiento !== null && (!Number.isInteger(c.agrupamiento) || c.agrupamiento < 1)) {
    p.push('El agrupamiento es la cantidad de conductores cargados en el mismo conducto o bandeja: un entero ≥ 1.');
  }
  if (c.longitud.modo === 'manual' && c.longitud.m !== null && !(c.longitud.m >= 0)) p.push('La longitud no puede ser negativa.');
  if (c.seccionForzadaMm2 !== undefined && !(c.seccionForzadaMm2 > 0)) p.push('La sección forzada tiene que ser mayor que 0.');
  const u = c.fases.length === 1 ? s.tensionFN : s.tensionFF;
  if (c.fases.length > 0 && !(u > 0)) p.push('La tensión del suministro tiene que ser mayor que 0.');
  return p;
}

function aplicarRegla(regla: ReglaSeccion, s: number, secciones: readonly number[] | null): number {
  switch (regla.tipo) {
    case 'igual_fase':
      return s;
    case 'fija':
      return regla.mm2;
    case 'fraccion_fase': {
      const v = s * regla.factor;
      // Se sube a la sección siguiente de la tabla.
      return secciones?.find((x) => x >= v - 1e-9) ?? v;
    }
  }
}

function describirRegla(regla: ReglaSeccion): string {
  switch (regla.tipo) {
    case 'igual_fase':
      return 'igual a la fase';
    case 'fija':
      return `${fmt(regla.mm2)} mm² fija`;
    case 'fraccion_fase':
      return `${fmt(regla.factor)} × fase, subida a la sección siguiente`;
  }
}

/** Puntos de luz y tomacorrientes en salto sobre la protección del circuito (RBT cap. IX 4), contados en la planta. */
function revisarBocas(e: EntradaCircuito, n: NormaUte, reg: Registro): void {
  if (!e.bocas) return;
  for (const tipo of ['luz', 'toma'] as const) {
    const cantidad = e.bocas[tipo];
    if (cantidad === 0) continue;
    const max = maximoBocas(n, tipo);
    reg.registrar(max);
    if (max.tipo === 'valor' && cantidad > max.valor) {
      const que = tipo === 'luz' ? 'puntos de luz' : 'tomacorrientes';
      reg.registrar(
        noCumple(
          'bocas_excedidas',
          `El circuito tiene ${cantidad} ${que} en la planta: con una sola protección se admiten hasta ${fmt(max.valor)} (RBT cap. IX 4).`,
        ),
      );
    }
  }
}

export function calcularCircuito(e: EntradaCircuito, n: NormaUte): ResultadoCircuito {
  const c = e.circuito;
  const r = resultadoBase(c);
  const reg = new Registro();

  const datos = problemasDeDatos(e);
  if (datos.length > 0) {
    datos.forEach((m) => reg.aviso('error', 'datos_invalidos', m));
    return cerrar(r, reg, c.estado);
  }

  revisarBocas(e, n, reg);

  // Datos del circuito todavía no cargados: se informan como faltantes.
  const falta = (campo: string) => `dato del circuito "${c.nombre}": ${campo}`;
  const esenciales = [
    ...(c.fases.length === 0 ? [falta('fases')] : []),
    ...(e.potencia.w === null ? (e.potencia.faltan ?? [falta('potencia')]) : []),
    ...(c.cosPhi === null ? [falta('cos φ')] : []),
  ];
  if (esenciales.length > 0 || e.potencia.w === null || c.cosPhi === null) {
    esenciales.forEach((f) => reg.faltan.add(f));
    r.sistema = sistemaDeFases(c.fases.length);
    return cerrar(r, reg, c.estado);
  }

  const sistema = sistemaDeFases(c.fases.length);
  r.sistema = sistema;
  const tri = sistema === 'trifasico';
  const entreFases = sistema === 'monofasico_entre_fases';
  if (c.conductoresCargados !== null && c.conductoresCargados !== (tri ? 3 : 2)) {
    reg.aviso(
      'advertencia',
      'conductores_cargados',
      tri
        ? 'Un circuito trifásico tiene 3 conductores cargados, pero está cargado con 2.'
        : 'Un circuito monofásico tiene 2 conductores cargados, pero está cargado con 3.',
    );
  }
  // F-N usa la tensión fase-neutro; entre fases y trifásico, la tensión entre fases.
  const u = sistema === 'monofasico' ? e.suministro.tensionFN : e.suministro.tensionFF;
  const cos = c.cosPhi;
  const sen = Math.sqrt(Math.max(0, 1 - cos * cos));

  // 1. Potencia de cálculo
  const p = e.potencia.w;
  r.potenciaCalculoW = p;
  reg.paso({ regla: e.potencia.regla, valor: p, unidad: 'W', fuente: `${METODO} §1`, detalle: e.potencia.detalle });

  // 2. Corriente de proyecto
  const ib = tri ? p / (Math.sqrt(3) * u * cos) : p / (u * cos);
  r.ib = ib;
  reg.paso({
    regla: 'Ib',
    valor: ib,
    unidad: 'A',
    fuente: `${METODO} §2`,
    detalle: tri
      ? `P / (√3 × U_FF × cos φ) = ${fmt(p)} / (√3 × ${fmt(u)} × ${fmt(cos)})`
      : `P / (${entreFases ? 'U_FF' : 'U_FN'} × cos φ) = ${fmt(p)} / (${fmt(u)} × ${fmt(cos)})${entreFases ? ' (monofásico entre fases)' : ''}`,
  });

  // 2 b. Motor solo: los conductores tienen que admitir el 125 % de la corriente a plena carga (RBT cap. XIX 1.1.1).
  let izMinMotor: number | null = null;
  if (c.tipo === 'motor') {
    const f = factorConductorMotor(n);
    reg.registrar(f);
    if (f.tipo === 'valor') {
      izMinMotor = f.valor * ib;
      reg.paso({
        regla: 'Iz mínima (motor)',
        valor: izMinMotor,
        unidad: 'A',
        fuente: f.fuente,
        detalle: `${fmt(f.valor)} × Ib = ${fmt(f.valor)} × ${fmt(ib, 1)} A`,
      });
    }
    if (!tri && c.potenciaW !== null) {
      const hp = potenciaMaxMotorMonofasicoHP(n);
      reg.registrar(hp);
      if (hp.tipo === 'valor' && c.potenciaW > hp.valor * W_POR_HP) {
        reg.aviso(
          'advertencia',
          'motor_monofasico_potencia',
          `Motor monofásico de ${fmt(c.potenciaW)} W: el RBT autoriza motores monofásicos hasta ${fmt(hp.valor)} HP (${fmt((hp.valor * W_POR_HP) / 1000, 2)} kW). Verificá la potencia de la placa.`,
        );
      }
    }
  }

  // 3. Corriente nominal de la protección
  let pasoIn: Paso<number>;
  if (e.proteccion) {
    pasoIn = valor(e.proteccion.inA, e.proteccion.descripcion);
    r.inOrigen = 'asignada';
    if (e.proteccion.inA < ib) {
      reg.registrar(
        noCumple('in_asignada_menor_ib', `La protección asignada (In = ${fmt(e.proteccion.inA)} A) es menor que Ib = ${fmt(ib, 1)} A.`),
      );
    }
    reg.paso({ regla: 'In', valor: e.proteccion.inA, unidad: 'A', fuente: e.proteccion.descripcion, detalle: 'protección asignada' });
  } else {
    const lista = corrientesNominales(n);
    if (lista.tipo === 'valor') {
      const elegida = lista.valor.find((x) => x >= ib);
      if (elegida === undefined) {
        pasoIn = noCumple('ib_supera_in_maxima', `Ib = ${fmt(ib, 1)} A supera la mayor In normalizada (${fmt(lista.valor.at(-1) ?? 0)} A).`);
      } else {
        pasoIn = valor(elegida, lista.fuente);
        r.inOrigen = 'calculada';
        reg.paso({ regla: 'In', valor: elegida, unidad: 'A', fuente: lista.fuente, detalle: 'menor In normalizada ≥ Ib' });
      }
    } else {
      pasoIn = lista;
    }
  }
  reg.registrar(pasoIn);
  if (pasoIn.tipo === 'valor') r.in = pasoIn.valor;

  // 4. Iz corregida
  const metodo = c.metodoInstalacion;
  const aislacion = c.aislacion;
  const cargados = c.conductoresCargados;
  const faltanTabla = [
    ...(metodo === null ? [falta('método de instalación')] : []),
    ...(aislacion === null ? [falta('aislación')] : []),
    ...(cargados === null ? [falta('conductores cargados')] : []),
  ];
  const secciones: Dato<number[]> =
    metodo !== null && aislacion !== null && cargados !== null
      ? seccionesDisponibles(n, metodo, aislacion, cargados)
      : sinDato(...faltanTabla);
  const ft: Dato<number> =
    aislacion !== null && c.tempAmbienteC !== null
      ? factorTemperatura(n, aislacion, c.tempAmbienteC)
      : sinDato(...(aislacion === null ? [falta('aislación')] : []), ...(c.tempAmbienteC === null ? [falta('temperatura ambiente')] : []));
  const fa: Dato<number> =
    metodo !== null && c.agrupamiento !== null
      ? factorAgrupamiento(n, metodo, c.agrupamiento)
      : sinDato(...(metodo === null ? [falta('método de instalación')] : []), ...(c.agrupamiento === null ? [falta('agrupamiento')] : []));
  const sobrecarga = condicionSobrecarga(n);
  [secciones, ft, fa, sobrecarga].forEach((x) => reg.registrar(x));

  const izTablaDe = (s: number): Dato<number> =>
    metodo !== null && aislacion !== null && cargados !== null ? izDeTabla(n, metodo, aislacion, cargados, s) : sinDato(...faltanTabla);
  const izCorregida = (s: number): Paso<number> => {
    const t = todos(izTablaDe(s), ft, fa);
    if (!t.ok) return t.paso;
    const [izTabla, ftv, fav] = t.v;
    return valor(izTabla * ftv * fav, `${METODO} §4`);
  };
  const cumpleCorriente = (inA: number, iz: number): boolean =>
    inA <= iz &&
    (sobrecarga.tipo !== 'valor' || sobrecarga.valor.k2 * inA <= sobrecarga.valor.factorIz * iz) &&
    (izMinMotor === null || iz >= izMinMotor);
  const textoMotor = izMinMotor === null ? '' : ` ni a la Iz mínima del motor (${fmt(izMinMotor, 1)} A)`;

  // 5. Sección por corriente
  const sCorriente: Paso<number> = (() => {
    const t = todos(pasoIn, secciones);
    if (!t.ok) return t.paso;
    const [inA, secs] = t.v;
    for (const s of secs) {
      const iz = izCorregida(s);
      if (iz.tipo !== 'valor') return iz;
      if (cumpleCorriente(inA, iz.valor)) return valor(s, `${METODO} §5`);
    }
    return noCumple('sin_seccion_corriente', `Ninguna sección de la tabla llega a In = ${fmt(inA)} A${textoMotor} con los factores de corrección.`);
  })();
  reg.registrar(sCorriente);
  if (sCorriente.tipo === 'valor') {
    r.seccionPorCorriente = sCorriente.valor;
    reg.paso({
      regla: 'S por corriente',
      valor: sCorriente.valor,
      unidad: 'mm²',
      fuente: `${METODO} §5`,
      detalle:
        (sobrecarga.tipo === 'valor' ? 'menor S con In ≤ Iz y k2 × In ≤ factor × Iz' : 'menor S con In ≤ Iz') +
        (izMinMotor === null ? '' : ' e Iz ≥ Iz mínima del motor'),
    });
  }

  // 6. Caída de tensión
  const theta: Dato<number> = aislacion !== null ? temperaturaServicio(n, aislacion) : sinDato(falta('aislación'));
  reg.registrar(theta);
  reg.registrar(e.longitud);
  if (e.longitud.tipo === 'valor') r.longitudM = e.longitud.valor;
  const k = tri ? Math.sqrt(3) : 2;
  const duPct = (s: number): Paso<number> => {
    const t = todos(theta, reactanciaOhmPorM(n, s), e.longitud);
    if (!t.ok) return t.paso;
    const [th, x, l] = t.v;
    const rho = COBRE.rho20 * (1 + COBRE.alfa * (th - 20));
    const du = k * l * ib * ((rho / s) * cos + x * sen);
    return valor((du / u) * 100, `${METODO} §6`);
  };
  const limTramo = limiteCaidaTramo(n, c.tipo);
  const limTotal = limiteCaidaTotal(n, c.tipo);
  reg.registrar(limTramo);
  reg.registrar(limTotal);
  if (limTotal.tipo === 'valor' && limTotal.valor !== 'no_aplica') reg.registrar(e.duAguasArriba);

  const sCaida: Paso<number | 'no_aplica'> = (() => {
    const t = todos(secciones, limTramo, limTotal);
    if (!t.ok) return t.paso;
    const [secs, lt, ltot] = t.v;
    if (lt === 'no_aplica' && ltot === 'no_aplica') return valor('no_aplica' as const, limTramo.tipo === 'valor' ? limTramo.fuente : '');
    let arriba = 0;
    if (ltot !== 'no_aplica') {
      if (e.duAguasArriba.tipo !== 'valor') return e.duAguasArriba;
      arriba = e.duAguasArriba.valor;
      if (arriba >= ltot) {
        return noCumple(
          'caida_aguas_arriba',
          `La caída acumulada hasta este tablero (${fmt(arriba, 2)} %) ya alcanza el límite total de ${fmt(ltot)} %: hay que agrandar los alimentadores.`,
        );
      }
    }
    for (const s of secs) {
      const d = duPct(s);
      if (d.tipo !== 'valor') return d;
      if ((lt === 'no_aplica' || d.valor <= lt) && (ltot === 'no_aplica' || arriba + d.valor <= ltot)) {
        return valor(s, `${METODO} §6`);
      }
    }
    return noCumple('sin_seccion_caida', 'Ninguna sección de la tabla cumple el límite de caída de tensión.');
  })();
  reg.registrar(sCaida);
  if (sCaida.tipo === 'valor') {
    if (sCaida.valor !== 'no_aplica') r.seccionPorCaida = sCaida.valor;
    const lt = limTramo.tipo === 'valor' ? limTramo.valor : null;
    const ltot = limTotal.tipo === 'valor' ? limTotal.valor : null;
    reg.paso({
      regla: 'S por caída',
      valor: sCaida.valor === 'no_aplica' ? 'no aplica' : sCaida.valor,
      unidad: sCaida.valor === 'no_aplica' ? undefined : 'mm²',
      fuente: limTramo.tipo === 'valor' ? limTramo.fuente : `${METODO} §6`,
      detalle: `límite del tramo: ${lt === 'no_aplica' ? 'no aplica' : `${fmt(lt ?? 0)} %`}; límite total desde el general: ${ltot === 'no_aplica' ? 'no aplica' : `${fmt(ltot ?? 0)} %`}`,
    });
  }

  // 7. Sección mínima
  const sMin = seccionMinima(n, c.tipo);
  reg.registrar(sMin);
  if (sMin.tipo === 'valor') {
    const sinMinimo = sMin.valor === 'no_aplica';
    if (sMin.valor !== 'no_aplica') r.seccionMinima = sMin.valor;
    reg.paso({
      regla: 'S mínima',
      valor: sinMinimo ? 'no aplica' : sMin.valor,
      ...(sinMinimo ? { detalle: 'sin mínimo fijo: la sección sale de la carga (corriente y caída)' } : { unidad: 'mm²' }),
      fuente: sMin.fuente,
    });
  }

  // 8. Sección final
  const calculada: Paso<number> = (() => {
    const t = todos(sCorriente, sCaida, sMin);
    if (!t.ok) return t.paso;
    const [a, b, m] = t.v;
    return valor(Math.max(a, b === 'no_aplica' ? 0 : b, m === 'no_aplica' ? 0 : m), `${METODO} §8`);
  })();

  let sFinal: Paso<number> = calculada;
  if (c.seccionForzadaMm2 !== undefined) {
    const sf = c.seccionForzadaMm2;
    r.seccionForzada = true;
    sFinal = valor(sf, 'sección forzada a mano');
    // Se verifica igual y se informa lo que no cumple.
    if (pasoIn.tipo === 'valor') {
      const iz = izCorregida(sf);
      reg.registrar(iz);
      if (iz.tipo === 'valor' && !cumpleCorriente(pasoIn.valor, iz.valor)) {
        reg.registrar(
          noCumple(
            'forzada_no_cumple',
            `La sección forzada de ${fmt(sf)} mm² no alcanza por corriente: In = ${fmt(pasoIn.valor)} A${izMinMotor === null ? '' : `, Iz mínima del motor = ${fmt(izMinMotor, 1)} A`} y Iz corregida = ${fmt(iz.valor, 1)} A.`,
          ),
        );
      }
    }
    const d = duPct(sf);
    reg.registrar(d);
    if (d.tipo === 'valor') {
      if (limTramo.tipo === 'valor' && limTramo.valor !== 'no_aplica' && d.valor > limTramo.valor) {
        reg.registrar(
          noCumple('forzada_no_cumple', `Con la sección forzada la caída del tramo es ${fmt(d.valor, 2)} %, mayor que el límite de ${fmt(limTramo.valor)} %.`),
        );
      }
      if (limTotal.tipo === 'valor' && limTotal.valor !== 'no_aplica' && e.duAguasArriba.tipo === 'valor') {
        const total = e.duAguasArriba.valor + d.valor;
        if (total > limTotal.valor) {
          reg.registrar(
            noCumple('forzada_no_cumple', `Con la sección forzada la caída acumulada es ${fmt(total, 2)} %, mayor que el límite total de ${fmt(limTotal.valor)} %.`),
          );
        }
      }
    }
    if (sMin.tipo === 'valor' && sMin.valor !== 'no_aplica' && sf < sMin.valor) {
      reg.registrar(noCumple('forzada_no_cumple', `La sección forzada de ${fmt(sf)} mm² es menor que la mínima de ${fmt(sMin.valor)} mm².`));
    }
    if (calculada.tipo === 'valor' && calculada.valor !== sf) {
      reg.aviso('info', 'seccion_calculada', `Sin forzar, el cálculo da ${fmt(calculada.valor)} mm².`);
    }
  }

  if (sFinal.tipo === 'valor') {
    const s = sFinal.valor;
    r.seccion = s;
    reg.paso({
      regla: 'S',
      valor: s,
      unidad: 'mm²',
      fuente: r.seccionForzada ? 'sección forzada a mano' : `${METODO} §8`,
      detalle: r.seccionForzada ? 'forzada; se verifica contra corriente, caída y mínima' : 'máx(S por corriente, S por caída, S mínima)',
    });

    const izTabla = izTablaDe(s);
    const iz = izCorregida(s);
    if (iz.tipo === 'valor' && izTabla.tipo === 'valor' && ft.tipo === 'valor' && fa.tipo === 'valor') {
      r.iz = iz.valor;
      reg.paso({ regla: 'Iz tabla', valor: izTabla.valor, unidad: 'A', fuente: izTabla.fuente, detalle: `método "${metodo}", ${aislacion}, ${cargados} conductores cargados, ${fmt(s)} mm²` });
      reg.paso({ regla: 'Ft', valor: ft.valor, fuente: ft.fuente, detalle: ft.nota ?? `${fmt(c.tempAmbienteC ?? 0)} °C` });
      reg.paso({ regla: 'Fa', valor: fa.valor, fuente: fa.fuente, detalle: fa.nota ?? `${c.agrupamiento ?? '?'} conductor(es) cargado(s) agrupado(s)` });
      reg.paso({ regla: 'Iz corregida', valor: iz.valor, unidad: 'A', fuente: `${METODO} §4`, detalle: 'Iz tabla × Ft × Fa' });
    } else {
      reg.registrar(iz);
    }

    const du = duPct(s);
    if (du.tipo === 'valor' && theta.tipo === 'valor') {
      r.duTramoPct = du.valor;
      const rho = COBRE.rho20 * (1 + COBRE.alfa * (theta.valor - 20));
      reg.paso({ regla: 'ρθ', valor: rho, unidad: 'Ω·mm²/m', fuente: COBRE.fuente, detalle: `θ = ${fmt(theta.valor)} °C (${theta.fuente})` });
      reg.paso({
        regla: 'ΔU tramo',
        valor: du.valor,
        unidad: '%',
        fuente: `${METODO} §6`,
        detalle: `${tri ? '√3' : '2'} × L × Ib × (R cos φ + X sen φ) / U × 100, con L = ${fmt(e.longitud.tipo === 'valor' ? e.longitud.valor : 0, 2)} m`,
      });
      if (e.duAguasArriba.tipo === 'valor') {
        r.duAcumuladaPct = e.duAguasArriba.valor + du.valor;
        reg.paso({
          regla: 'ΔU acumulada',
          valor: r.duAcumuladaPct,
          unidad: '%',
          fuente: `${METODO} §6`,
          detalle: `${fmt(e.duAguasArriba.valor, 2)} % aguas arriba + ${fmt(du.valor, 2)} % del tramo`,
        });
      }
    } else {
      reg.registrar(du);
    }

    // 9. Conductor de protección. La línea general no lleva: el PE sale del tablero general hacia adentro.
    const pe = c.tipo === 'linea_general' ? null : reglaPE(n, s, e.instalacion);
    if (pe === null) {
      reg.paso({ regla: 'PE', valor: 'no lleva', fuente: 'RBT UTE, Cap. XXVI num. 2 y Cap. VI num. 4', detalle: 'el conductor de protección sale del tablero general hacia adentro' });
    } else {
      reg.registrar(pe);
    }
    if (pe !== null && pe.tipo === 'valor') {
      r.seccionPE = aplicarRegla(pe.valor, s, secciones.tipo === 'valor' ? secciones.valor : null);
      reg.paso({ regla: 'PE', valor: r.seccionPE, unidad: 'mm²', fuente: pe.fuente, detalle: `${pe.nota ?? ''}: ${describirRegla(pe.valor)}` });
    }

    // 10. Neutro
    if (sistema === 'monofasico') {
      r.seccionNeutro = s;
      reg.paso({ regla: 'N', valor: s, unidad: 'mm²', fuente: `${METODO} §10`, detalle: 'monofásico: igual a la fase' });
    } else if (entreFases || e.suministro.esquemaTierra === 'IT') {
      reg.paso({
        regla: 'N',
        valor: 'sin neutro',
        fuente: `${METODO} §10`,
        detalle: entreFases ? 'monofásico entre fases' : 'IT sin neutro distribuido',
      });
    } else {
      const ne = reglaNeutroTrifasico(n, s);
      reg.registrar(ne);
      if (ne.tipo === 'valor') {
        r.seccionNeutro = aplicarRegla(ne.valor, s, secciones.tipo === 'valor' ? secciones.valor : null);
        reg.paso({ regla: 'N', valor: r.seccionNeutro, unidad: 'mm²', fuente: ne.fuente, detalle: `${ne.nota ?? ''}: ${describirRegla(ne.valor)}` });
      }
    }

    // 10 b. Conducto (RBT cap. IV, Tablas I a V): tienen que entrar las fases,
    // el neutro si lleva y el de protección (toda canalización lo lleva, cap. IX 2 d).
    if (c.conducto.tipo !== null) {
      const cantidad = c.fases.length + (r.seccionNeutro !== null ? 1 : 0) + (c.tipo === 'linea_general' ? 0 : 1);
      const sMax = Math.max(s, r.seccionNeutro ?? 0, r.seccionPE ?? 0);
      const co = conductoParaConductores(n, c.conducto.tipo, sMax, cantidad, c.conducto.diametroMm);
      reg.registrar(co);
      if (co.tipo === 'valor') {
        const { tabla, minimo, elegido } = co.valor;
        r.conductoMinimo = minimo;
        reg.paso({
          regla: 'Conducto mínimo',
          valor: minimo ? minimo.texto : 'ninguno de la tabla',
          fuente: co.fuente,
          detalle: `${cantidad} conductores de ${fmt(sMax)} mm² (${tabla})${co.nota ? `; ${co.nota}` : ''}`,
        });
        if (!minimo) {
          reg.registrar(noCumple('conducto_chico', `Ningún conducto de la ${tabla} alcanza para ${cantidad} conductores de ${fmt(sMax)} mm².`));
        } else if (elegido && elegido.caben < cantidad) {
          reg.registrar(
            noCumple(
              'conducto_chico',
              `En un conducto de ${elegido.texto} entran ${elegido.caben} conductores de ${fmt(sMax)} mm² y el circuito lleva ${cantidad}: hace falta uno de ${minimo.texto} como mínimo (RBT cap. IV).`,
            ),
          );
        }
      }
    }
  }

  // 11. Protección diferencial
  const dif = diferencialRequerido(n, c.tipo, e.instalacion.destino);
  reg.registrar(dif);
  if (dif.tipo === 'valor') {
    r.diferencial = dif.valor;
    reg.paso({
      regla: 'Diferencial',
      valor: dif.valor.requiere ? (dif.valor.idnMa === null ? 'requiere' : `${fmt(dif.valor.idnMa)} mA`) : 'no requiere',
      fuente: dif.fuente,
      ...(dif.nota ? { detalle: dif.nota } : {}),
    });
  }

  return cerrar(r, reg, c.estado);
}
