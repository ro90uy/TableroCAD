/**
 * Ductos (RBT cap. IV). Con la norma FICTICIA de tests/fixtures/norma-prueba:
 * Tabla ficticia A (aislante liviano), diámetros de 16, 20 y 25 mm:
 * 1,5 mm² → 4, 7, 12; 2,5 → 3, 5, 9; 4 → 2, 4, 7. Tabla VI ficticia:
 * 20 mm, 2 circuitos; 25 mm, 3 (16 mm no figura: sin límite de circuitos).
 * Agrupamiento ficticio del método M1: hasta 1 → 1; 2 → 0,8; 3 → 0,7; 6 → 0,5.
 */
import { describe, expect, it } from 'vitest';
import { resultadoBase } from '../../src/core/calc/circuito.ts';
import { agrupamientoPorDuctos, calcularDuctos } from '../../src/core/calc/ductos.ts';
import { calcularProyecto } from '../../src/core/calc/proyecto.ts';
import type { ResultadoCircuito } from '../../src/core/calc/tipos.ts';
import type { Circuito, Ducto, Proyecto } from '../../src/core/model/tipos.ts';
import { NORMA_UTE } from '../../src/core/norma/ute.ts';
import { circuito, ducto, ID_LINEA_GENERAL, proyecto, seccional, SUMINISTRO_TRI, tablero } from '../helpers/constructores.ts';
import { normaPrueba } from '../helpers/normaPrueba.ts';

const norma = normaPrueba();

/** Resultados de circuito con solo las secciones (lo que usa el cálculo de ductos). */
function conSecciones(p: Proyecto, secciones: Record<string, number | null>, sinNeutro: string[] = []): Record<string, ResultadoCircuito> {
  const out: Record<string, ResultadoCircuito> = {};
  for (const c of p.circuitos) {
    const s = secciones[c.id] ?? null;
    out[c.id] = { ...resultadoBase(c), seccion: s, seccionNeutro: sinNeutro.includes(c.id) ? null : s, seccionPE: c.tipo === 'linea_general' ? null : s };
  }
  return out;
}

function armar(circuitos: Partial<Circuito>[], d: Partial<Ducto>): Proyecto {
  return proyecto({
    tableros: [tablero({ id: 'TG' })],
    circuitos: circuitos.map((c, i) => circuito({ id: `C${i + 1}`, tableroId: 'TG', ...c })),
    ductos: [ducto({ id: 'D1', nombre: 'D1', tipo: 'aislante_liviano', circuitoIds: circuitos.map((_, i) => `C${i + 1}`), ...d })],
  });
}

describe('ocupación de un ducto', () => {
  it('un circuito monofásico (fase, neutro y PE de 1,5 mm²) en 16 mm ocupa 3/4', () => {
    const p = armar([{}], { diametroMm: 16 });
    const r = calcularDuctos(p, conSecciones(p, { C1: 1.5 }), norma)['D1'];
    expect(r?.conductores).toEqual([{ seccion: 1.5, cantidad: 3 }]);
    expect(r?.ocupacion).toBeCloseTo(0.75, 12);
    expect(r?.maxCircuitos).toBeNull();
    expect(r?.minimo).toEqual({ mm: 16, texto: '16 mm' });
    expect(r?.estado).toBe('ok');
  });

  it('dos circuitos no entran en 16 mm: pide 20 mm', () => {
    const p = armar([{}, {}], { diametroMm: 16 });
    const r = calcularDuctos(p, conSecciones(p, { C1: 1.5, C2: 1.5 }), norma)['D1'];
    expect(r?.ocupacion).toBeCloseTo(1.5, 12);
    expect(r?.estado).toBe('error');
    expect(r?.avisos.find((a) => a.codigo === 'ducto_lleno')?.mensaje).toBe(
      'El ducto D1 (16 mm) está lleno: sus conductores ocupan el 150 % de lo que admite la Tabla ficticia A; hace falta uno de 20 mm como mínimo.',
    );
  });

  it('secciones distintas: cada conductor ocupa la parte que le da la tabla', () => {
    // 3 de 1,5 y 3 de 4 mm²: en 20 mm, 3/7 + 3/4 > 1; en 25 mm, 3/12 + 3/7 < 1.
    const p = armar([{}, {}], { diametroMm: 25 });
    const r = calcularDuctos(p, conSecciones(p, { C1: 1.5, C2: 4 }), norma)['D1'];
    expect(r?.conductores).toEqual([
      { seccion: 1.5, cantidad: 3 },
      { seccion: 4, cantidad: 3 },
    ]);
    expect(r?.ocupacion).toBeCloseTo(3 / 12 + 3 / 7, 12);
    expect(r?.minimo?.mm).toBe(25);
    expect(r?.estado).toBe('ok');
  });

  it('Tabla VI: en 25 mm van hasta 3 circuitos aunque entren los conductores', () => {
    const p = armar([{}, {}, {}, {}], { diametroMm: 25 });
    const r = calcularDuctos(p, conSecciones(p, { C1: 1.5, C2: 1.5, C3: 1.5, C4: 1.5 }), norma)['D1'];
    // 12 de 1,5 en 25 mm: ocupación justa (12/12), pero 4 circuitos.
    expect(r?.ocupacion).toBeCloseTo(1, 12);
    expect(r?.maxCircuitos).toBe(3);
    expect(r?.avisos.map((a) => a.codigo)).toEqual(['ducto_circuitos']);
    expect(r?.minimo).toBeNull();
  });

  it('un ducto existente que no cumple es "existente no conforme"', () => {
    const p = armar([{}, {}], { diametroMm: 16, estado: 'existente' });
    const r = calcularDuctos(p, conSecciones(p, { C1: 1.5, C2: 1.5 }), norma)['D1'];
    expect(r?.estado).toBe('advertencia');
    expect(r?.avisos.map((a) => a.codigo)).toEqual(['ducto_lleno', 'existente_no_conforme']);
  });

  it('sin tipo, sin circuitos o sin la sección de un circuito', () => {
    const sinTipo = armar([{}], { tipo: null });
    expect(calcularDuctos(sinTipo, conSecciones(sinTipo, { C1: 1.5 }), norma)['D1']).toMatchObject({ estado: 'ok', avisos: [{ nivel: 'info', codigo: 'ducto_sin_tipo' }] });
    const vacio = armar([], {});
    expect(calcularDuctos(vacio, {}, norma)['D1']).toMatchObject({ estado: 'ok', avisos: [{ codigo: 'ducto_vacio' }] });
    const sinSeccion = armar([{ nombre: 'Patio' }], { diametroMm: 20 });
    const r = calcularDuctos(sinSeccion, conSecciones(sinSeccion, { C1: null }), norma)['D1'];
    expect(r?.estado).toBe('sin_dato');
    expect(r?.avisos[0]?.mensaje).toMatch(/sección del circuito "Patio"/);
  });
});

describe('extremos', () => {
  it('la línea general va del ICP al tablero general; un alimentador, al seccional', () => {
    const p = proyecto({
      tableros: [tablero({ id: 'TG' }), seccional('TS1', { desde: 'TG', dispositivoId: 'Q1', circuitoId: 'F1' })],
      circuitos: [circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1', nombre: 'Alim TS1' })],
      ductos: [
        ducto({ id: 'A', nombre: 'DA', desde: { tipo: 'icp' }, hasta: { tipo: 'tablero', tableroId: 'TG', entrada: 'inferior' }, circuitoIds: [ID_LINEA_GENERAL] }),
        ducto({ id: 'B', nombre: 'DB', circuitoIds: [ID_LINEA_GENERAL] }),
        ducto({ id: 'C', nombre: 'DC', hasta: { tipo: 'tablero', tableroId: 'TS1', entrada: 'superior' }, circuitoIds: ['F1'] }),
        ducto({ id: 'E', nombre: 'DE', circuitoIds: ['F1'] }),
      ],
    });
    const r = calcularDuctos(p, conSecciones(p, { [ID_LINEA_GENERAL]: 10, F1: 4 }), norma);
    const extremos = (id: string) => r[id]?.avisos.filter((a) => a.codigo === 'ducto_extremos').map((a) => a.mensaje);
    expect(extremos('A')).toEqual([]);
    expect(extremos('B')).toEqual(['El ducto DB lleva la línea general: tiene que ir del ICP a TG (hoy va de TG a la instalación).']);
    expect(extremos('C')).toEqual([]);
    expect(extremos('E')).toEqual(['El ducto DE lleva el alimentador "Alim TS1": tiene que ir de TG a TS1 (hoy va de TG a la instalación).']);
    // La línea general no lleva PE: fase y neutro.
    expect(r['A']?.conductores).toEqual([{ seccion: 10, cantidad: 2 }]);
  });
});

describe('agrupamiento automático', () => {
  it('sale del ducto más lleno por donde pasa el circuito, y no del cargado a mano', () => {
    const p = proyecto({
      suministro: SUMINISTRO_TRI,
      tableros: [tablero({ id: 'TG' })],
      circuitos: [
        circuito({ id: 'C1', tableroId: 'TG', agrupamiento: 1 }),
        circuito({ id: 'C2', tableroId: 'TG', fases: ['L1', 'L2', 'L3'], conductoresCargados: 3 }),
        circuito({ id: 'C3', tableroId: 'TG' }),
      ],
      ductos: [ducto({ id: 'D1', nombre: 'D1', circuitoIds: ['C1', 'C2'] }), ducto({ id: 'D2', nombre: 'D2', circuitoIds: ['C1'] })],
    });
    const ag = agrupamientoPorDuctos(p);
    expect(ag.get('C1')).toEqual({ valor: 5, detalle: 'del ducto D1 (2 circuitos)' });
    expect(ag.get('C3')).toBeUndefined();
    const r = calcularProyecto(p, norma).circuitos['C1'];
    // 5 conductores cargados → fila "6" de la tabla ficticia: 0,5.
    expect(r?.traza.find((t) => t.regla === 'Fa')).toMatchObject({ valor: 0.5 });
    expect(r?.traza.find((t) => t.regla === 'Fa')?.detalle).toMatch(/del ducto D1/);
    // Los circuitos de prueba usan el método ficticio M1, no "conducto": se avisa.
    expect(r?.avisos.map((a) => a.codigo)).toContain('metodo_ducto');
    // El resultado del proyecto trae los ductos.
    expect(Object.keys(calcularProyecto(p, norma).ductos)).toEqual(['D1', 'D2']);
  });
});

describe('con las tablas reales del cap. IV', () => {
  const n = NORMA_UTE.norma;
  if (!n) throw new Error('la norma real no carga');

  it('tres circuitos de 1,5 mm² (9 conductores): entran en un aislante liviano de 20 mm, que no tiene límite de circuitos', () => {
    const p = armar([{}, {}, {}], { diametroMm: 20 });
    const r = calcularDuctos(p, conSecciones(p, { C1: 1.5, C2: 1.5, C3: 1.5 }), n)['D1'];
    // Tabla I: en 20 mm entran 10 de 1,5 mm².
    expect(r?.ocupacion).toBeCloseTo(0.9, 12);
    expect(r?.maxCircuitos).toBeNull();
    expect(r?.estado).toBe('ok');
    // En 25 mm entran (21), pero la Tabla VI admite 2 circuitos.
    const en25 = calcularDuctos({ ...p, ductos: [{ ...(p.ductos[0] as Ducto), diametroMm: 25 }] }, conSecciones(p, { C1: 1.5, C2: 1.5, C3: 1.5 }), n)['D1'];
    expect(en25?.maxCircuitos).toBe(2);
    expect(en25?.avisos.map((a) => a.codigo)).toEqual(['ducto_circuitos']);
  });
});
