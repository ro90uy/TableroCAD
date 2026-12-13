/**
 * Balance de fases de un tablero trifásico (docs/03-CALCULO-UTE.md):
 * se ordenan los circuitos monofásicos de mayor a menor potencia y cada uno
 * va a la fase con menos carga acumulada. Es una sugerencia.
 */
import type { Fase, Id } from '../model/tipos.ts';
import type { RepartoFases, ResultadoBalance } from './tipos.ts';

/** Balance sin el desequilibrio admitido (eso lo agrega calc/proyecto.ts con la norma). */
export type BalanceCalculado = Omit<ResultadoBalance, 'admitidoPct' | 'fuenteAdmitido'>;

export const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];

export interface CargaMonofasica {
  circuitoId: Id;
  potenciaW: number;
  faseActual: Fase;
}

function reparto(cargasW: Record<Fase, number>): RepartoFases {
  const valores = FASES.map((f) => cargasW[f]);
  const promedio = valores.reduce((a, b) => a + b, 0) / 3;
  const desbalancePct = promedio > 0 ? ((Math.max(...valores) - Math.min(...valores)) / promedio) * 100 : null;
  return { cargasW, desbalancePct };
}

/**
 * @param trifasicaW Potencia de los circuitos trifásicos del tablero: se reparte
 *   por igual en las tres fases.
 * @param fijasW Cargas que la sugerencia no mueve, por fase (por ejemplo, la
 *   mitad de cada circuito entre fases en cada una de sus dos fases).
 */
export function balancearFases(
  cargas: readonly CargaMonofasica[],
  trifasicaW = 0,
  fijasW: Partial<Record<Fase, number>> = {},
): BalanceCalculado {
  const base = trifasicaW / 3;
  const inicial = (): Record<Fase, number> => ({
    L1: base + (fijasW.L1 ?? 0),
    L2: base + (fijasW.L2 ?? 0),
    L3: base + (fijasW.L3 ?? 0),
  });

  const actual = inicial();
  for (const c of cargas) actual[c.faseActual] += c.potenciaW;

  const sugerido = inicial();
  const asignacion: Record<Id, Fase> = {};
  // sort es estable: a igual potencia se respeta el orden de la lista.
  const ordenadas = [...cargas].sort((a, b) => b.potenciaW - a.potenciaW);
  for (const c of ordenadas) {
    // A igual carga gana L1, luego L2, luego L3.
    const fase = FASES.reduce((menor, f) => (sugerido[f] < sugerido[menor] ? f : menor), 'L1' as Fase);
    sugerido[fase] += c.potenciaW;
    asignacion[c.circuitoId] = fase;
  }

  return { actual: reparto(actual), sugerido: { ...reparto(sugerido), asignacion } };
}
