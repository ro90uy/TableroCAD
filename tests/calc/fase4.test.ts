/**
 * Fase 4: línea general (ICP → TG), cargas por fase de los seccionales en el
 * balance, desequilibrio admitido y cables de salida más finos que el cálculo.
 * Norma FICTICIA (tests/fixtures/norma-prueba): desequilibrio admitido 30 %
 * hasta 10 kW y 10 % arriba; sección mínima de la línea general 6 mm².
 */
import { describe, expect, it } from 'vitest';
import { calcularProyecto } from '../../src/core/calc/proyecto.ts';
import { COBRE } from '../../src/core/calc/constantes.ts';
import {
  catalogoPrueba,
  circuito,
  dispositivo,
  ID_LINEA_GENERAL,
  proyecto,
  salida,
  seccional,
  SUMINISTRO_MONO,
  SUMINISTRO_TRI,
  tablero,
} from '../helpers/constructores.ts';
import { normaPrueba } from '../helpers/normaPrueba.ts';

const norma = normaPrueba();
const RHO_70 = COBRE.rho20 * (1 + COBRE.alfa * 50);
/** ΔU % monofásico con cos φ = 1. */
const duMono = (l: number, ib: number, s: number, u = 220) => ((2 * l * ib * RHO_70) / s / u) * 100;

describe('línea general (ICP → tablero general)', () => {
  const base = (extra: Parameters<typeof proyecto>[0] extends infer T ? Partial<T> : never = {}) =>
    proyecto({
      suministro: SUMINISTRO_MONO,
      tableros: [tablero({ id: 'TG', dispositivos: [dispositivo('IG', 'general-2p', { in: 32 })] })],
      circuitos: [circuito({ id: 'C1', tableroId: 'TG', tipo: 'otro', potenciaW: 2000, longitud: { modo: 'manual', m: 10 } })],
      lineaGeneral: { longitud: { modo: 'manual', m: 5 } },
      ...extra,
    });

  it('su carga es la demanda del general y su caída se suma a todos los circuitos', () => {
    const res = calcularProyecto(base(), norma);
    const lg = res.circuitos[ID_LINEA_GENERAL];
    expect(res.lineaGeneralId).toBe(ID_LINEA_GENERAL);
    expect(lg?.potenciaCalculoW).toBe(2000);
    expect(lg?.seccion).toBe(6); // la mínima de la línea general en la norma ficticia
    expect(lg?.duTramoPct).toBeCloseTo(duMono(5, 2000 / 220, 6), 6);
    expect(res.tableros['TG']?.duAcumuladaPct).toBeCloseTo(duMono(5, 2000 / 220, 6), 6);
    const c1 = res.circuitos['C1'];
    expect(c1?.duAcumuladaPct).toBeCloseTo(duMono(5, 2000 / 220, 6) + duMono(10, 2000 / 220, 1.5), 6);
  });

  it('no lleva PE: sale del tablero general hacia adentro (cap. XXVI num. 2)', () => {
    const lg = calcularProyecto(base(), norma).circuitos[ID_LINEA_GENERAL];
    expect(lg?.seccionPE).toBeNull();
    expect(lg?.traza.find((t) => t.regla === 'PE')).toMatchObject({ valor: 'no lleva' });
    expect(lg?.estado).toBe('ok');
  });

  it('la protege el ICP si se cargó su In; avisa el escalonamiento con el general', () => {
    const p = base({ suministro: { ...SUMINISTRO_MONO, inIcpA: 25 } });
    const lg = calcularProyecto(p, norma, { catalogo: catalogoPrueba }).circuitos[ID_LINEA_GENERAL];
    expect([lg?.in, lg?.inOrigen]).toEqual([25, 'asignada']);
    expect(lg?.avisos.find((a) => a.codigo === 'escalonamiento')?.mensaje).toMatch(/del ICP \(In = 25 A\).*In = 32 A/);
  });

  it('sin línea general, la caída de los circuitos queda sin dato', () => {
    const c1 = calcularProyecto(base({ lineaGeneral: false }), norma).circuitos['C1'];
    expect(c1?.duAcumuladaPct).toBeNull();
    expect(c1?.estado).toBe('sin_dato');
    expect(c1?.avisos.map((a) => a.mensaje)).toContain('Falta: línea general (ICP → tablero general): no está en el proyecto');
  });

  it('una segunda línea general es un error', () => {
    const p = base();
    p.circuitos.push(circuito({ id: 'LG2', tableroId: 'TG', tipo: 'linea_general' }));
    expect(calcularProyecto(p, norma).circuitos['LG2']?.avisos[0]?.codigo).toBe('linea_general_inconsistente');
  });
});

describe('balance de fases con seccionales trifásicos', () => {
  const p = (potenciaContratadaKW?: number) =>
    proyecto({
      suministro: SUMINISTRO_TRI,
      ...(potenciaContratadaKW !== undefined ? { potenciaContratadaKW } : {}),
      tableros: [
        tablero({ id: 'TG', dispositivos: [dispositivo('QF1', 'termica-4p', { in: 32 })] }),
        seccional('TS1', { desde: 'TG', dispositivoId: 'QF1', circuitoId: 'F1' }),
      ],
      circuitos: [
        circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1', fases: ['L1', 'L2', 'L3'], conductoresCargados: 3 }),
        circuito({ id: 'C0', tableroId: 'TG', fases: ['L2'], potenciaW: 1000 }),
        circuito({ id: 'C1', tableroId: 'TS1', fases: ['L1'], potenciaW: 3000 }),
        circuito({ id: 'C2', tableroId: 'TS1', fases: ['L1'], potenciaW: 1000 }),
      ],
    });

  it('el alimentador lleva al general las cargas por fase de su seccional', () => {
    const res = calcularProyecto(p(), norma);
    expect(res.tableros['TS1']?.balance?.actual.cargasW).toEqual({ L1: 4000, L2: 0, L3: 0 });
    // Antes de la Fase 4 el alimentador sumaba P/3 en cada fase.
    expect(res.tableros['TG']?.balance?.actual.cargasW).toEqual({ L1: 4000, L2: 1000, L3: 0 });
  });

  it('sin potencia contratada el desequilibrio admitido es "sin dato"', () => {
    const tg = calcularProyecto(p(), norma).tableros['TG'];
    expect(tg?.balance?.admitidoPct).toBeNull();
    expect(tg?.estado).toBe('sin_dato');
    expect(tg?.avisos[0]?.mensaje).toMatch(/potencia contratada/);
  });

  it('con la potencia contratada se compara con el admitido de la tabla', () => {
    const res = calcularProyecto(p(8), norma);
    const tg = res.tableros['TG'];
    expect(tg?.balance?.admitidoPct).toBe(30); // hasta 10 kW, en la norma ficticia
    expect(tg?.estado).toBe('advertencia');
    expect(tg?.avisos[0]).toMatchObject({ codigo: 'desequilibrio_excedido' });
    expect(tg?.avisos[0]?.mensaje).toMatch(/240,0 %.*admite 30 %/);
    expect(calcularProyecto(p(12), norma).tableros['TG']?.balance?.admitidoPct).toBe(10);
  });

  it('un tablero equilibrado no tiene avisos', () => {
    const q = p(8);
    q.circuitos = q.circuitos.map((c) =>
      c.id === 'C2' ? { ...c, fases: ['L2'] } : c.id === 'C1' ? { ...c, potenciaW: 1000 } : c,
    );
    q.circuitos.push(circuito({ id: 'C3', tableroId: 'TS1', fases: ['L3'], potenciaW: 1000 }));
    q.circuitos.push(circuito({ id: 'C4', tableroId: 'TG', fases: ['L1'], potenciaW: 1000 }));
    q.circuitos.push(circuito({ id: 'C5', tableroId: 'TG', fases: ['L3'], potenciaW: 1000 }));
    const res = calcularProyecto(q, norma);
    expect(res.tableros['TS1']?.avisos).toEqual([]);
    expect(res.tableros['TG']?.balance?.actual.desbalancePct).toBe(0);
    expect(res.tableros['TG']?.avisos).toEqual([]);
  });
});

describe('cables de salida', () => {
  it('avisa si el cable de salida del tablero es más fino que la sección del circuito', () => {
    const p = proyecto({
      tableros: [tablero({ id: 'TG', dispositivos: [dispositivo('T1', 'termica-1pn', { in: 20 })], conductores: [salida('s1', 'T1', 'C1')] })],
      circuitos: [circuito({ id: 'C1', tableroId: 'TG', tipo: 'uso_especifico', potenciaW: 3000 })],
    });
    const c1 = calcularProyecto(p, norma).circuitos['C1'];
    expect(c1?.seccion).toBe(4); // mínima de uso específico en la norma ficticia
    expect(c1?.avisos.find((a) => a.codigo === 'cable_salida_menor')?.mensaje).toMatch(/2,5 mm².*pide 4 mm²/);
    expect(c1?.estado).toBe('advertencia');
  });

  it('avisa si el cable de entrada de un tablero es más fino que lo que le llega', () => {
    const p = proyecto({
      suministro: SUMINISTRO_MONO,
      tableros: [
        tablero({
          id: 'TG',
          dispositivos: [dispositivo('IG', 'general-2p', { in: 32 })],
          conductores: [
            {
              id: 'e1',
              desde: { tipo: 'entrada' },
              hasta: { tipo: 'borne', elementoId: 'IG', borneId: '1' },
              funcion: 'L1',
              seccionMm2: 4,
              terminalDesde: 'ninguno',
              terminalHasta: 'puntera',
              estado: 'nuevo',
              color: null,
            },
          ],
        }),
      ],
      circuitos: [circuito({ id: 'C1', tableroId: 'TG', tipo: 'otro', potenciaW: 2000, longitud: { modo: 'manual', m: 10 } })],
      lineaGeneral: { longitud: { modo: 'manual', m: 5 } },
    });
    const lg = calcularProyecto(p, norma).circuitos[ID_LINEA_GENERAL];
    expect(lg?.seccion).toBe(6);
    expect(lg?.avisos.find((a) => a.codigo === 'cable_entrada_menor')?.mensaje).toMatch(/entrada en "TG" es de 4 mm².*pide 6 mm²/);
  });
});
