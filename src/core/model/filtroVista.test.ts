import { describe, expect, it } from 'vitest';
import { circuito, dispositivo, proyecto, salida, seccional, tablero } from '../../../tests/helpers/constructores.ts';
import { estadoVisible, filtrarProyecto } from './filtroVista.ts';
import { memoizarUltimo } from './memo.ts';

describe('estadoVisible', () => {
  it.each([
    ['todo', 'existente', true],
    ['todo', 'nuevo', true],
    ['todo', 'retirar', true],
    ['existente', 'existente', true],
    ['existente', 'nuevo', false],
    ['existente', 'retirar', true],
    ['final', 'existente', true],
    ['final', 'nuevo', true],
    ['final', 'retirar', false],
  ] as const)('filtro %s, estado %s → %s', (filtro, estado, visible) => {
    expect(estadoVisible(estado, filtro)).toBe(visible);
  });
});

describe('filtrarProyecto', () => {
  const p = proyecto({
    tableros: [
      tablero({
        id: 'TG',
        estado: 'existente',
        dispositivos: [dispositivo('Q1', 'termica-1p', {}, 'existente'), dispositivo('Q2', 'termica-1p', {}, 'nuevo')],
        conductores: [salida('w1', 'Q1', 'C1', 'existente'), salida('w2', 'Q2', 'C2', 'nuevo')],
      }),
      seccional('TS1', { desde: 'TG', dispositivoId: 'Q2', circuitoId: 'F1' }, { estado: 'nuevo' }),
    ],
    circuitos: [
      circuito({ id: 'C1', tableroId: 'TG', estado: 'existente' }),
      circuito({ id: 'C2', tableroId: 'TG', estado: 'nuevo' }),
      circuito({ id: 'C3', tableroId: 'TG', estado: 'retirar' }),
      circuito({ id: 'C4', tableroId: 'TS1', estado: 'existente' }),
    ],
    lineaGeneral: false,
  });
  p.planta.simbolos.push({ id: 's1', tipo: 'toma', pos: [0, 0], rot: 0, circuitoId: 'C2', estado: 'existente' });
  p.planta.trazados.push({ id: 't1', circuitoId: 'C3', puntos: [], estado: 'retirar' });

  it('con "todo" devuelve el mismo objeto', () => {
    expect(filtrarProyecto(p, 'todo')).toBe(p);
  });

  it('el estado final saca lo que se retira', () => {
    const v = filtrarProyecto(p, 'final');
    expect(v.circuitos.map((c) => c.id)).toEqual(['C1', 'C2', 'C4']);
    expect(v.planta.trazados).toEqual([]);
  });

  it('la vista existente saca lo nuevo y, en cascada, lo que cuelga de algo nuevo', () => {
    const v = filtrarProyecto(p, 'existente');
    expect(v.tableros.map((t) => t.id)).toEqual(['TG']);
    // C4 es existente pero su tablero TS1 es nuevo.
    expect(v.circuitos.map((c) => c.id)).toEqual(['C1', 'C3']);
    expect(v.tableros[0]?.dispositivos.map((d) => d.id)).toEqual(['Q1']);
    expect(v.tableros[0]?.conductores.map((c) => c.id)).toEqual(['w1']);
    // El símbolo existente queda, sin el circuito nuevo.
    expect(v.planta.simbolos).toEqual([{ id: 's1', tipo: 'toma', pos: [0, 0], rot: 0, estado: 'existente' }]);
  });

  it('no modifica el proyecto original', () => {
    filtrarProyecto(p, 'existente');
    expect(p.circuitos).toHaveLength(4);
    expect(p.planta.simbolos[0]?.circuitoId).toBe('C2');
  });
});

describe('memoizarUltimo', () => {
  it('no recalcula con los mismos argumentos', () => {
    let llamadas = 0;
    const f = memoizarUltimo((a: object, b: string) => {
      llamadas++;
      return { a, b };
    });
    const obj = {};
    const r1 = f(obj, 'final');
    expect(f(obj, 'final')).toBe(r1);
    expect(llamadas).toBe(1);
    f({}, 'final');
    expect(llamadas).toBe(2);
  });
});
