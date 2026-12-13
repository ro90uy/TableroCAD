/**
 * Cálculo de todo el proyecto:
 * 1. Se toma la vista pedida (por defecto el estado final: existente + nuevo).
 * 2. Se arma el árbol de tableros.
 * 3. Demandas de abajo hacia arriba: la carga de cada alimentador es la
 *    demanda del seccional que alimenta (Σ P × factor de simultaneidad).
 * 4. La línea general (ICP → tablero general) con la demanda del general: la
 *    caída se cuenta desde el origen de la instalación (RBT Anexo II num. 8).
 * 5. Circuitos de arriba hacia abajo, acumulando la caída de la línea general
 *    y de los alimentadores.
 * 6. Balance de fases y desequilibrio admitido, de abajo hacia arriba: un
 *    alimentador trifásico lleva a su tablero las cargas por fase del seccional.
 */
import type { ConsultaCatalogo } from '../model/catalogo.ts';
import { filtrarProyecto, type FiltroVista } from '../model/filtroVista.ts';
import type { Circuito, Conductor, ConfigProyecto, Fase, Id, Proyecto, Tablero } from '../model/tipos.ts';
import { contextoInstalacion, desequilibrioAdmitido } from '../norma/consultas.ts';
import { fmt, sinDato, valor, type Dato } from '../norma/dato.ts';
import type { NormaUte } from '../norma/tipos.ts';
import { medirPlanta, type MedidaTrazado } from '../planta/longitud.ts';
import { construirArbol, type ArbolDistribucion } from '../topologia/distribucion.ts';
import { inDeDispositivo, interruptorGeneral, proteccionesAsignadas, type ProteccionAsignada } from '../topologia/protecciones.ts';
import { balancearFases, FASES, type CargaMonofasica } from './balance.ts';
import { agrupamientoPorDuctos, calcularDuctos } from './ductos.ts';
import {
  agregarAviso,
  calcularCircuito,
  estadoSegunAvisos,
  resultadoBase,
  sistemaDeFases,
  type EntradaCircuito,
} from './circuito.ts';
import type { Aviso, ResultadoCircuito, ResultadoProyecto, ResultadoTablero } from './tipos.ts';

export interface OpcionesCalculo {
  /** Por defecto 'final' (docs/01 §0: el cálculo se hace sobre el estado final). */
  filtro?: FiltroVista;
  /** Para reconocer el interruptor general de cada tablero (escalonamiento). */
  catalogo?: ConsultaCatalogo;
  /**
   * Longitud medida en la planta, sin margen. Por defecto se mide en los
   * trazados de la vista que se calcula (core/planta/longitud.ts).
   */
  longitudPlantaM?: (circuitoId: Id) => number | MedidaTrazado | undefined;
}

interface Demanda {
  instaladaW: number;
  demandaW: number;
  incompleta: boolean;
}

const esNumeroValido = (x: number): boolean => Number.isFinite(x) && x >= 0;
const FUNCIONES_ACTIVAS = new Set(['L1', 'L2', 'L3', 'N', 'PEN']);

/** El seccional que alimenta este circuito, si el vínculo es coherente en el árbol. */
function seccionalAlimentado(c: Circuito, arbol: ArbolDistribucion, tableros: ReadonlyMap<Id, Tablero>): Tablero | undefined {
  if (c.tipo !== 'alimentador' || c.alimentaTableroId === undefined) return undefined;
  const hijo = tableros.get(c.alimentaTableroId);
  if (!hijo || arbol.padre.get(hijo.id) !== c.tableroId || hijo.alimentacion?.circuitoId !== c.id) return undefined;
  return hijo;
}

function longitudDe(c: Circuito, config: ConfigProyecto, planta: (circuitoId: Id) => number | MedidaTrazado | undefined): Dato<number> {
  if (c.longitud.modo === 'manual') {
    return c.longitud.m === null
      ? sinDato(`dato del circuito "${c.nombre}": longitud`)
      : valor(c.longitud.m, 'longitud cargada a mano');
  }
  const medida = planta(c.id);
  if (medida === undefined) return sinDato(`longitud de "${c.nombre}" medida en la planta (no tiene trazado)`);
  const m = typeof medida === 'number' ? medida : medida.m;
  const como = typeof medida === 'number' ? `${fmt(m, 2)} m` : medida.detalle;
  const conMargen = m * (1 + config.margenLongitudPct / 100);
  return valor(conMargen, 'longitud medida en la planta', `${como}; + ${fmt(config.margenLongitudPct)} % por subidas y bajadas`);
}

function resultadoConError(
  c: Circuito,
  codigo: 'tablero_no_conectado' | 'alimentador_inconsistente' | 'linea_general_inconsistente',
  mensaje: string,
): ResultadoCircuito {
  const r = resultadoBase(c);
  r.avisos = [{ nivel: 'error', codigo, mensaje }];
  r.estado = estadoSegunAvisos(r.avisos);
  return r;
}

/** Potencia de cálculo de un circuito común: P × factor de demanda, o lo que falta. */
function potenciaDeCircuito(c: Circuito): EntradaCircuito['potencia'] {
  if (c.potenciaW !== null && c.factorDemanda !== null) {
    return { w: c.potenciaW * c.factorDemanda, regla: 'P', detalle: `${fmt(c.potenciaW)} W × factor de demanda ${fmt(c.factorDemanda)}` };
  }
  return {
    w: null,
    regla: 'P',
    detalle: 'faltan datos del circuito',
    faltan: [
      ...(c.potenciaW === null ? [`dato del circuito "${c.nombre}": potencia`] : []),
      ...(c.factorDemanda === null ? [`dato del circuito "${c.nombre}": factor de demanda`] : []),
    ],
  };
}

/**
 * Avisa si los cables de salida del circuito en el tablero son más finos que
 * lo que pide el cálculo. Si el circuito alimenta otro tablero (alimentador o
 * línea general), revisa también los cables de entrada de ese tablero.
 */
function revisarCablesDeSalida(r: ResultadoCircuito, c: Circuito, t: Tablero | undefined, alimentado?: Tablero): void {
  if (r.seccion === null) return;
  const pedidaPara = (cond: Conductor) => (cond.funcion === 'PE' ? r.seccionPE : FUNCIONES_ACTIVAS.has(cond.funcion) ? r.seccion : null);
  for (const cond of t?.conductores ?? []) {
    const esSalida = (cond.desde.tipo === 'salida' && cond.desde.circuitoId === c.id) || (cond.hasta.tipo === 'salida' && cond.hasta.circuitoId === c.id);
    if (!esSalida) continue;
    const pedida = pedidaPara(cond);
    if (pedida !== null && cond.seccionMm2 < pedida - 1e-9) {
      agregarAviso(r, {
        nivel: 'advertencia',
        codigo: 'cable_salida_menor',
        mensaje: `El cable de salida ${cond.funcion === 'PE' ? 'de tierra ' : ''}en el tablero es de ${fmt(cond.seccionMm2)} mm² y el circuito pide ${fmt(pedida)} mm².`,
      });
      break;
    }
  }
  for (const cond of alimentado?.conductores ?? []) {
    if (cond.desde.tipo !== 'entrada' && cond.hasta.tipo !== 'entrada') continue;
    const pedida = pedidaPara(cond);
    if (pedida !== null && cond.seccionMm2 < pedida - 1e-9) {
      agregarAviso(r, {
        nivel: 'advertencia',
        codigo: 'cable_entrada_menor',
        mensaje: `El cable de entrada ${cond.funcion === 'PE' ? 'de tierra ' : ''}en "${alimentado?.nombre}" es de ${fmt(cond.seccionMm2)} mm² y el circuito pide ${fmt(pedida)} mm².`,
      });
      return;
    }
  }
}

function describirProteccion(prot: ProteccionAsignada, tableros: ReadonlyMap<Id, Tablero>): string {
  const t = tableros.get(prot.tableroId);
  const d = t?.dispositivos.find((x) => x.id === prot.dispositivoId);
  const nombre = d?.etiqueta?.trim() ? `"${d.etiqueta.trim()}"` : 'aparato';
  return `${nombre} del tablero "${t?.nombre ?? prot.tableroId}" (${prot.origen === 'alimentacion' ? 'salida del alimentador' : 'cableado'})`;
}

export function calcularProyecto(p: Proyecto, n: NormaUte, opciones: OpcionesCalculo = {}): ResultadoProyecto {
  const filtro = opciones.filtro ?? 'final';
  const v = filtrarProyecto(p, filtro);
  // Longitudes de la planta: se miden en los trazados de esta vista, solo si algún circuito las usa.
  let medidas: Map<Id, MedidaTrazado> | null = null;
  const longitudPlanta =
    opciones.longitudPlantaM ??
    ((id: Id) => {
      medidas ??= medirPlanta(v);
      return medidas.get(id);
    });
  const { arbol, problemas } = construirArbol(v);
  const tableros = new Map<Id, Tablero>(v.tableros.map((t) => [t.id, t]));
  const instalacion = contextoInstalacion(v.meta, v.suministro);
  const lineas = v.circuitos.filter((c) => c.tipo === 'linea_general');
  const lineaGeneral = lineas.find((c) => c.tableroId === arbol.generalId) ?? null;
  const circuitosDe = new Map<Id, Circuito[]>();
  for (const c of v.circuitos) {
    if (c.tipo === 'linea_general') continue;
    circuitosDe.set(c.tableroId, [...(circuitosDe.get(c.tableroId) ?? []), c]);
  }
  const protecciones = proteccionesAsignadas(v);
  // Agrupamiento de los circuitos que pasan por ductos (el del ducto más lleno).
  const agrupamientos = agrupamientoPorDuctos(v);
  // Puntos de luz y tomacorrientes de cada circuito en la planta de esta vista (RBT cap. IX 4).
  const bocas = new Map<Id, { luz: number; toma: number }>();
  for (const sim of v.planta.simbolos) {
    if ((sim.tipo !== 'luz' && sim.tipo !== 'toma') || sim.circuitoId === undefined) continue;
    const b = bocas.get(sim.circuitoId) ?? { luz: 0, toma: 0 };
    b[sim.tipo]++;
    bocas.set(sim.circuitoId, b);
  }

  // 3. Demandas, de abajo hacia arriba.
  const demandas = new Map<Id, Demanda>();
  for (const id of [...arbol.descendente].reverse()) {
    const t = tableros.get(id);
    if (!t) continue;
    let instaladaW = 0;
    let suma = 0;
    let incompleta = false;
    for (const c of circuitosDe.get(id) ?? []) {
      if (c.tipo === 'alimentador') {
        const hijo = seccionalAlimentado(c, arbol, tableros);
        const d = hijo ? demandas.get(hijo.id) : undefined;
        if (d) {
          instaladaW += d.instaladaW;
          suma += d.demandaW;
          incompleta ||= d.incompleta;
        } else {
          incompleta = true;
        }
      } else if (c.potenciaW !== null && c.factorDemanda !== null && esNumeroValido(c.potenciaW) && esNumeroValido(c.factorDemanda)) {
        instaladaW += c.potenciaW;
        suma += c.potenciaW * c.factorDemanda;
      } else {
        incompleta = true;
      }
    }
    demandas.set(id, { instaladaW, demandaW: suma * t.factorSimultaneidad, incompleta });
  }

  // Sistema de cada tablero: el general según el suministro; un seccional según su alimentador.
  const sistemaDe = (t: Tablero): ResultadoTablero['sistema'] => {
    if (t.tipo === 'general') {
      if (v.suministro.tipo === 'trifasico') return 'trifasico';
      return v.suministro.esquemaTierra === 'IT' ? 'monofasico_entre_fases' : 'monofasico';
    }
    const f = v.circuitos.find((c) => c.id === t.alimentacion?.circuitoId)?.fases.length ?? 0;
    return sistemaDeFases(f);
  };

  const circuitos: Record<Id, ResultadoCircuito> = {};
  const caidaEnBarras = new Map<Id, Dato<number>>();

  /** Escalonamiento simple: la protección de arriba no puede ser menor que el general del tablero que alimenta. */
  const revisarEscalonamiento = (r: ResultadoCircuito, destino: Tablero, quien: string) => {
    const general = interruptorGeneral(destino, opciones.catalogo);
    const inGeneral = general ? inDeDispositivo(general) : null;
    if (r.in !== null && inGeneral !== null && r.in < inGeneral) {
      agregarAviso(r, {
        nivel: 'advertencia',
        codigo: 'escalonamiento',
        mensaje: `La protección ${quien} (In = ${fmt(r.in)} A) es menor que el interruptor general de "${destino.nombre}" (In = ${fmt(inGeneral)} A).`,
      });
    }
  };

  // 4. Línea general: del ICP al tablero general, con la demanda del general.
  const general = arbol.generalId !== null ? tableros.get(arbol.generalId) : undefined;
  if (general) {
    if (lineaGeneral) {
      const d = demandas.get(general.id) as Demanda;
      const icp = v.suministro.inIcpA;
      const r = calcularCircuito(
        {
          circuito: lineaGeneral,
          suministro: v.suministro,
          potencia: {
            w: d.demandaW,
            regla: 'P línea general',
            detalle: `demanda de "${general.nombre}": Σ P de sus circuitos × factor de simultaneidad ${fmt(general.factorSimultaneidad)}`,
          },
          longitud: longitudDe(lineaGeneral, v.config, longitudPlanta),
          proteccion: icp !== null ? { inA: icp, descripcion: 'ICP (In cargada en los datos del suministro)' } : null,
          duAguasArriba: valor(0, 'origen de la instalación (salida del ICP)'),
          instalacion,
          agrupamiento: agrupamientos.get(lineaGeneral.id),
        },
        n,
      );
      if (d.incompleta) {
        agregarAviso(r, {
          nivel: 'advertencia',
          codigo: 'demanda_incompleta',
          mensaje: `La demanda de "${general.nombre}" está incompleta: hay circuitos sin datos válidos o seccionales sin conectar.`,
        });
      }
      revisarEscalonamiento(r, general, 'del ICP');
      revisarCablesDeSalida(r, lineaGeneral, undefined, general);
      caidaEnBarras.set(
        general.id,
        r.duAcumuladaPct !== null ? valor(r.duAcumuladaPct, `caída de la línea general hasta "${general.nombre}"`) : sinDato('caída de la línea general (ICP → tablero general)'),
      );
      circuitos[lineaGeneral.id] = r;
    } else {
      caidaEnBarras.set(general.id, sinDato('línea general (ICP → tablero general): no está en el proyecto'));
    }
  }
  for (const c of lineas) {
    if (c === lineaGeneral) continue;
    circuitos[c.id] = resultadoConError(
      c,
      'linea_general_inconsistente',
      c.tableroId === arbol.generalId
        ? 'Hay más de una línea general en esta vista: tiene que haber una sola.'
        : 'La línea general tiene que ser del tablero general.',
    );
  }

  // 5. Circuitos, de arriba hacia abajo.
  for (const id of arbol.descendente) {
    const t = tableros.get(id);
    if (!t) continue;
    const arriba = caidaEnBarras.get(id) ?? sinDato<number>(`caída hasta el tablero "${t.nombre}"`);

    for (const c of circuitosDe.get(id) ?? []) {
      let potencia: EntradaCircuito['potencia'];
      const hijo = seccionalAlimentado(c, arbol, tableros);
      if (c.tipo === 'alimentador') {
        if (!hijo) {
          circuitos[c.id] = resultadoConError(
            c,
            'alimentador_inconsistente',
            'Este alimentador no está vinculado a la alimentación de ningún seccional de esta vista.',
          );
          continue;
        }
        const d = demandas.get(hijo.id) as Demanda;
        potencia = {
          w: d.demandaW,
          regla: 'P alimentador',
          detalle: `demanda de "${hijo.nombre}": Σ P de sus circuitos × factor de simultaneidad ${fmt(hijo.factorSimultaneidad)}`,
        };
      } else {
        potencia = potenciaDeCircuito(c);
      }

      const prot = protecciones.get(c.id);
      const r = calcularCircuito(
        {
          circuito: c,
          suministro: v.suministro,
          potencia,
          longitud: longitudDe(c, v.config, longitudPlanta),
          proteccion: prot && prot.inA !== null ? { inA: prot.inA, descripcion: describirProteccion(prot, tableros) } : null,
          duAguasArriba: arriba,
          instalacion,
          bocas: bocas.get(c.id),
          agrupamiento: agrupamientos.get(c.id),
        },
        n,
      );

      if (hijo) {
        const d = demandas.get(hijo.id) as Demanda;
        if (d.incompleta) {
          agregarAviso(r, {
            nivel: 'advertencia',
            codigo: 'demanda_incompleta',
            mensaje: `La demanda de "${hijo.nombre}" está incompleta: hay circuitos sin datos válidos o seccionales sin conectar.`,
          });
        }
        caidaEnBarras.set(
          hijo.id,
          r.duAcumuladaPct !== null
            ? valor(r.duAcumuladaPct, `caída acumulada hasta "${hijo.nombre}"`)
            : sinDato(`caída del alimentador "${c.nombre}"`),
        );
        revisarEscalonamiento(r, hijo, 'del alimentador');
      }
      revisarCablesDeSalida(r, c, t, hijo);
      circuitos[c.id] = r;
    }
  }

  // Circuitos de tableros que no cuelgan del general.
  for (const id of arbol.noConectados) {
    for (const c of circuitosDe.get(id) ?? []) {
      circuitos[c.id] = resultadoConError(
        c,
        'tablero_no_conectado',
        'El tablero de este circuito no está conectado al tablero general: revisá su alimentación.',
      );
    }
  }

  // 6. Resumen por tablero, de abajo hacia arriba (los seccionales primero).
  const admitido = desequilibrioAdmitido(n, instalacion.potenciaContratadaKW);
  const cargasPorFase = new Map<Id, Record<Fase, number>>();
  const resumen: Record<Id, ResultadoTablero> = {};
  const orden = [...[...arbol.descendente].reverse(), ...arbol.noConectados];
  for (const id of orden) {
    const t = tableros.get(id);
    if (!t) continue;
    const d = demandas.get(t.id);
    const sistema = sistemaDe(t);
    const barras = caidaEnBarras.get(t.id);
    const avisos: Aviso[] = [];
    let balance: ResultadoTablero['balance'] = null;
    if (sistema === 'trifasico') {
      const mono: CargaMonofasica[] = [];
      let trifasicaW = 0;
      const fijasW: Partial<Record<Fase, number>> = {};
      const sumarFija = (f: Fase, w: number) => (fijasW[f] = (fijasW[f] ?? 0) + w);
      for (const c of circuitosDe.get(t.id) ?? []) {
        const pw = circuitos[c.id]?.potenciaCalculoW;
        if (pw === null || pw === undefined) continue;
        if (c.fases.length === 1 && c.fases[0]) mono.push({ circuitoId: c.id, potenciaW: pw, faseActual: c.fases[0] });
        else if (c.fases.length === 3) {
          // Un alimentador trifásico lleva las cargas por fase de su seccional (× su factor de simultaneidad).
          const hijo = seccionalAlimentado(c, arbol, tableros);
          const delHijo = hijo ? cargasPorFase.get(hijo.id) : undefined;
          if (hijo && delHijo) FASES.forEach((f) => sumarFija(f, delHijo[f] * hijo.factorSimultaneidad));
          else trifasicaW += pw;
        } else if (c.fases.length === 2) {
          // Entre fases: la mitad de la potencia en cada una de sus dos fases; la sugerencia no la mueve.
          for (const f of c.fases) sumarFija(f, pw / 2);
        }
      }
      const b = balancearFases(mono, trifasicaW, fijasW);
      cargasPorFase.set(t.id, b.actual.cargasW);
      balance = {
        ...b,
        admitidoPct: admitido.tipo === 'valor' ? admitido.valor : null,
        fuenteAdmitido: admitido.tipo === 'valor' ? `${admitido.fuente}${admitido.nota ? `, ${admitido.nota}` : ''}` : null,
      };
      const actual = b.actual.desbalancePct;
      if (actual !== null) {
        if (admitido.tipo === 'sin_dato') {
          admitido.faltan.forEach((f) => avisos.push({ nivel: 'sin_dato', codigo: 'sin_dato', mensaje: `Falta: ${f}` }));
        } else if (actual > admitido.valor + 1e-9) {
          const sug = b.sugerido.desbalancePct;
          avisos.push({
            nivel: 'advertencia',
            codigo: 'desequilibrio_excedido',
            mensaje:
              `El desequilibrio entre fases es de ${fmt(actual, 1)} %; el RBT admite ${fmt(admitido.valor)} % (cap. II, Tabla I).` +
              (sug !== null && sug < actual ? ` Con el reparto sugerido queda en ${fmt(sug, 1)} %.` : ''),
          });
        }
      }
    }
    resumen[t.id] = {
      tableroId: t.id,
      sistema,
      potenciaInstaladaW: d?.instaladaW ?? 0,
      demandaW: d?.demandaW ?? 0,
      demandaIncompleta: d ? d.incompleta : true,
      duAcumuladaPct: barras?.tipo === 'valor' ? barras.valor : null,
      balance,
      avisos,
      estado: estadoSegunAvisos(avisos),
    };
  }

  return { filtro, lineaGeneralId: lineaGeneral?.id ?? null, circuitos, tableros: resumen, ductos: calcularDuctos(v, circuitos, n), problemas };
}
