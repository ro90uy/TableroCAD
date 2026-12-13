/**
 * Validaciones del cableado de un tablero (docs/01-ESPECIFICACION.md §1):
 * - Borne sin conectar (aparatos de maniobra).
 * - Sección del cable mayor que la que admite el borne.
 * - Cable de función incorrecta en un borne (por ejemplo, PE en un borne de fase).
 * - Funciones distintas unidas en una misma red (cortocircuito, N con PE).
 * - Circuito sin diferencial aguas arriba cuando su tipo lo requiere (según diferencial.json).
 * - Color elegido a mano que la norma no admite para esa función (RBT cap. II 3.2 i).
 * - Lo que tiene que tener cada tablero (RBT cap. V 1.4.1 b y c, cap. XXIII 9):
 *   interruptor general; en el general, además, diferencial y borne de tierra.
 */
import { CATALOGO } from '../catalogo/catalogo.ts';
import { esBornera as esTipoBornera, TIPOS_MANIOBRA, type Catalogo, type Polo } from '../catalogo/tipos.ts';
import type { EsquemaTierra, Funcion, Id, Proyecto, Tablero } from '../model/tipos.ts';
import { diferencialRequerido, motivoColorNoAdmitido } from '../norma/consultas.ts';
import { contextoDeConductor } from '../tablero/cableado.ts';
import type { NormaUte } from '../norma/tipos.ts';
import { aparatosAguasArriba, construirGrafo, idBorne, type GrafoTablero } from './grafo.ts';

export type CodigoProblemaTablero =
  | 'extremo_inexistente'
  | 'borne_sin_conectar'
  | 'seccion_mayor_que_borne'
  | 'funcion_incorrecta'
  | 'cortocircuito'
  | 'neutro_y_tierra_unidos'
  | 'sin_diferencial'
  | 'diferencial_sin_dato'
  | 'diferencial_poco_sensible'
  | 'color_no_admitido'
  | 'sin_interruptor_general'
  | 'tablero_general_sin_diferencial'
  | 'tablero_general_sin_borne_tierra';

export interface ProblemaTablero {
  nivel: 'error' | 'advertencia' | 'sin_dato';
  codigo: CodigoProblemaTablero;
  mensaje: string;
  tableroId: Id;
  elementoId?: Id;
  borneId?: string;
  conductorId?: Id;
  circuitoId?: Id;
}

const NOMBRE_FUNCION: Record<Funcion, string> = { L1: 'R', L2: 'S', L3: 'T', N: 'N', PE: 'PE', PEN: 'PEN' };
const FASES: readonly Funcion[] = ['L1', 'L2', 'L3'];

/**
 * ¿Puede entrar un cable de esta función en un borne de este polo?
 * - Polo L (fase de un aparato): fases y neutro (un 2P puede cortar fase y neutro); nunca PE ni PEN.
 * - Polo N: neutro o PEN; una fase solo en IT, donde el monofásico va entre fases.
 * - Polo L1/L2/L3 (bornera de distribución): solo esa fase.
 * - Polo PE: PE o PEN.
 */
export function funcionAdmitida(polo: Polo, funcion: Funcion, esquema: EsquemaTierra | null, esBornera: boolean): boolean {
  switch (polo) {
    case 'L':
      return funcion !== 'PE' && funcion !== 'PEN';
    case 'N':
      return funcion === 'N' || funcion === 'PEN' || (!esBornera && esquema === 'IT' && FASES.includes(funcion));
    case 'PE':
      return funcion === 'PE' || funcion === 'PEN';
    default:
      return funcion === polo;
  }
}

/** Problemas de la mezcla de funciones en una red, o null si es válida. */
function problemaDeRed(funciones: readonly Funcion[]): { codigo: CodigoProblemaTablero; mensaje: string } | null {
  const fases = funciones.filter((f) => FASES.includes(f));
  const otras = funciones.filter((f) => !FASES.includes(f));
  if (fases.length > 1 || (fases.length === 1 && otras.length > 0)) {
    return { codigo: 'cortocircuito', mensaje: `Cortocircuito: se unen ${funciones.map((f) => NOMBRE_FUNCION[f]).join(' y ')}.` };
  }
  // PEN con N o con PE es la separación de un TN-C-S; N y PE solos, no.
  if (otras.includes('N') && otras.includes('PE') && !otras.includes('PEN')) {
    return { codigo: 'neutro_y_tierra_unidos', mensaje: 'El neutro y el PE están unidos.' };
  }
  return null;
}

export interface OpcionesValidacion {
  catalogo?: Catalogo;
  /** Grafo ya armado del tablero, para no rehacerlo. */
  grafo?: GrafoTablero;
}

export function validarTablero(
  p: Proyecto,
  t: Tablero,
  norma: NormaUte | null,
  opciones: OpcionesValidacion = {},
): ProblemaTablero[] {
  const catalogo = opciones.catalogo ?? CATALOGO;
  const g = opciones.grafo ?? construirGrafo(t, catalogo);
  const esquema = p.suministro.esquemaTierra;
  const problemas: ProblemaTablero[] = [];
  const base = { tableroId: t.id };

  for (const e of g.extremosInvalidos) {
    problemas.push({ ...base, nivel: 'error', codigo: 'extremo_inexistente', conductorId: e.conductorId, mensaje: 'Un cable llega a un borne que no existe.' });
  }

  // Bornes conectados: los que tienen un cable o un peine.
  const conectados = new Set<string>();
  for (const a of g.aristas) {
    if (a.tipo !== 'cable' && a.tipo !== 'peine') continue;
    conectados.add(a.a);
    conectados.add(a.b);
  }

  const dispositivos = new Map(t.dispositivos.map((d) => [d.id, d]));
  for (const d of t.dispositivos) {
    const item = catalogo.aparatos.get(d.catalogoId);
    if (!item || !(TIPOS_MANIOBRA.includes(item.tipo) || item.tipo === 'protector_transitorias')) continue;
    for (const b of item.bornes) {
      if (conectados.has(idBorne(d.id, b.id))) continue;
      problemas.push({
        ...base,
        nivel: 'advertencia',
        codigo: 'borne_sin_conectar',
        elementoId: d.id,
        borneId: b.id,
        mensaje: `${item.nombre}${d.etiqueta ? ` "${d.etiqueta}"` : ''}: borne ${b.id} (${b.lado}) sin conectar.`,
      });
    }
  }

  // Colores elegidos a mano (los automáticos salen de la norma).
  if (norma) {
    for (const c of t.conductores) {
      if (c.color === null) continue;
      const r = motivoColorNoAdmitido(norma, c.funcion, c.color, contextoDeConductor(p, t, c));
      if (r.tipo !== 'valor' || r.valor === null) continue;
      const nombre = catalogo.paleta.colores.get(c.color)?.nombre ?? c.color;
      problemas.push({
        ...base,
        nivel: 'error',
        codigo: 'color_no_admitido',
        conductorId: c.id,
        mensaje: `Cable ${NOMBRE_FUNCION[c.funcion]} de color ${nombre.toLowerCase()}: ${r.valor} (RBT cap. II 3.2 i).`,
      });
    }
  }

  // Cada extremo de cada cable: sección y función.
  for (const c of t.conductores) {
    for (const e of [c.desde, c.hasta]) {
      if (e.tipo !== 'borne') continue;
      const d = dispositivos.get(e.elementoId);
      const item = d ? catalogo.aparatos.get(d.catalogoId) : undefined;
      const b = item?.bornes.find((x) => x.id === e.borneId);
      if (!d || !item || !b) continue;
      const donde = `${item.nombre}${d.etiqueta ? ` "${d.etiqueta}"` : ''}, borne ${b.id}`;
      if (c.seccionMm2 > b.seccionMaxMm2) {
        problemas.push({
          ...base,
          nivel: 'error',
          codigo: 'seccion_mayor_que_borne',
          conductorId: c.id,
          elementoId: d.id,
          borneId: b.id,
          mensaje: `${donde}: el cable de ${c.seccionMm2} mm² supera lo que admite el borne (${b.seccionMaxMm2} mm²).`,
        });
      }
      const esBornera = esTipoBornera(item.tipo);
      if (!funcionAdmitida(b.polo, c.funcion, esquema, esBornera)) {
        problemas.push({
          ...base,
          nivel: 'error',
          codigo: 'funcion_incorrecta',
          conductorId: c.id,
          elementoId: d.id,
          borneId: b.id,
          mensaje: `${donde}: un cable ${NOMBRE_FUNCION[c.funcion]} no va en un borne ${b.polo === 'L' ? 'de fase' : b.polo}.`,
        });
      }
    }
  }

  // Redes con funciones incompatibles.
  for (const red of g.redes) {
    const problema = problemaDeRed(red.funciones);
    if (!problema) continue;
    problemas.push({ ...base, nivel: 'error', ...problema, ...(red.conductores[0] ? { conductorId: red.conductores[0] } : {}) });
  }

  // Diferencial aguas arriba de cada circuito que sale de este tablero.
  const circuitos = new Map(p.circuitos.map((c) => [c.id, c]));
  const salidas = new Map<Id, string[]>();
  for (const n of g.nodos.values()) {
    if (n.tipo === 'salida' && n.circuitoId) salidas.set(n.circuitoId, [...(salidas.get(n.circuitoId) ?? []), n.id]);
  }
  for (const [circuitoId, nodosSalida] of salidas) {
    const circuito = circuitos.get(circuitoId);
    if (!circuito) continue;
    const arriba = new Set(nodosSalida.flatMap((n) => aparatosAguasArriba(g, n)));
    const diferenciales = [...arriba]
      .map((id) => dispositivos.get(id))
      .filter((d): d is NonNullable<typeof d> => d !== undefined && catalogo.aparatos.get(d.catalogoId)?.tipo === 'diferencial');
    const requerido = norma ? diferencialRequerido(norma, circuito.tipo, p.meta.destino) : null;
    if (diferenciales.length > 0) {
      // Con IΔn requerido: alguno de los diferenciales de arriba tiene que tenerla (o menos). Los que no tienen IΔn cargada no se juzgan.
      const pedida = requerido?.tipo === 'valor' && requerido.valor.requiere ? requerido.valor.idnMa : null;
      const idns = diferenciales.map((d) => d.params['idn']).filter((v): v is number => typeof v === 'number');
      if (pedida !== null && idns.length === diferenciales.length && idns.every((v) => v > pedida)) {
        problemas.push({
          ...base,
          nivel: 'advertencia',
          codigo: 'diferencial_poco_sensible',
          circuitoId,
          mensaje: `"${circuito.nombre}": el diferencial de arriba es de ${Math.min(...idns)} mA; en viviendas el RBT pide ${pedida} mA (cap. VIII num. 5 a).`,
        });
      }
      continue;
    }
    if (!requerido || requerido.tipo === 'sin_dato') {
      problemas.push({
        ...base,
        nivel: 'sin_dato',
        codigo: 'diferencial_sin_dato',
        circuitoId,
        mensaje: `"${circuito.nombre}" no tiene diferencial aguas arriba; falta el dato de diferencial.json para saber si lo requiere.`,
      });
    } else if (requerido.valor.requiere) {
      problemas.push({
        ...base,
        nivel: 'error',
        codigo: 'sin_diferencial',
        circuitoId,
        mensaje: `"${circuito.nombre}" requiere protección diferencial${requerido.valor.idnMa ? ` de ${requerido.valor.idnMa} mA` : ''} y no tiene ninguna aguas arriba.`,
      });
    }
  }

  // Lo que tiene que tener el tablero (con lo que está instalado en la vista que se revisa).
  const tipos = new Set(t.dispositivos.map((d) => catalogo.aparatos.get(d.catalogoId)?.tipo));
  const aviso = (codigo: CodigoProblemaTablero, mensaje: string) => problemas.push({ ...base, nivel: 'advertencia', codigo, mensaje });
  if (!tipos.has('general')) {
    aviso(
      'sin_interruptor_general',
      t.tipo === 'general'
        ? 'Falta el interruptor general: el RBT pide uno automático, de corte omnipolar, con protección contra sobrecargas y cortocircuitos (cap. V 1.4.1 b).'
        : 'Falta el interruptor general del tablero: todo tablero, general o derivado, lleva comando y protección para toda su carga (RBT cap. V 1.4.1 c).',
    );
  }
  if (t.tipo === 'general') {
    if (!tipos.has('diferencial')) {
      aviso('tablero_general_sin_diferencial', 'El tablero general tiene que tener un interruptor diferencial, después del ICP (RBT cap. V 1.4.1 b y cap. XXIII 9).');
    }
    if (!tipos.has('bornera_pe')) {
      aviso('tablero_general_sin_borne_tierra', 'El tablero general tiene que tener un borne o bornera para los conductores de protección (RBT cap. V 1.4.1 b y 1.4.5).');
    }
  }

  return problemas;
}
