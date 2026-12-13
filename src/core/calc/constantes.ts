/**
 * Propiedades físicas del cobre, tal como las fija docs/03-CALCULO-UTE.md §6.
 * No son valores del RBT: lo normativo (límites, temperaturas de servicio,
 * reactancias) se lee de src/data/norma-ute.
 */
/** Caballo de fuerza (horsepower mecánico), en W. Conversión de unidades, no un valor del RBT. */
export const W_POR_HP = 745.7;

export const COBRE = {
  /** Resistividad a 20 °C, en Ω·mm²/m. */
  rho20: 0.017241,
  /** Coeficiente de temperatura, en 1/°C. */
  alfa: 0.00393,
  fuente: 'docs/03-CALCULO-UTE.md §6 (cobre: ρ20 = 0,017241 Ω·mm²/m; α = 0,00393 /°C)',
} as const;
