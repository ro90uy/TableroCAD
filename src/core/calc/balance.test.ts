import { describe, expect, it } from 'vitest';
import { balancearFases } from './balance.ts';

describe('balancearFases', () => {
  it('reparte la carga trifásica por igual y ubica los monofásicos', () => {
    const b = balancearFases(
      [
        { circuitoId: 'a', potenciaW: 1000, faseActual: 'L1' },
        { circuitoId: 'b', potenciaW: 1000, faseActual: 'L1' },
      ],
      3000,
    );
    expect(b.actual.cargasW).toEqual({ L1: 3000, L2: 1000, L3: 1000 });
    // promedio 1666,67 → (3000 − 1000) / 1666,67 × 100 = 120 %
    expect(b.actual.desbalancePct).toBeCloseTo(120, 6);
    expect(b.sugerido.asignacion).toEqual({ a: 'L1', b: 'L2' });
    expect(b.sugerido.cargasW).toEqual({ L1: 2000, L2: 2000, L3: 1000 });
  });

  it('sin carga el desbalance no está definido', () => {
    expect(balancearFases([]).actual.desbalancePct).toBeNull();
  });
});
