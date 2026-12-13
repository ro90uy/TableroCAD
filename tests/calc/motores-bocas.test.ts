/**
 * Reglas de los capítulos IX y XIX del RBT, con la norma FICTICIA de
 * tests/fixtures/norma-prueba: factor de los conductores de un motor solo
 * 1,5 (el real es 1,25), motor monofásico hasta 2 HP (el real, 5 HP) y hasta
 * 3 luces y 4 tomacorrientes por protección (los reales, 5 y 5).
 * Iz PVC/2 del método M1: 1,5 = 15 A; 2,5 = 21 A; 4 = 28 A; 6 = 36 A.
 */
import { describe, expect, it } from 'vitest';
import { calcularProyecto } from '../../src/core/calc/proyecto.ts';
import type { ResultadoCircuito } from '../../src/core/calc/tipos.ts';
import type { Circuito, Estado, SimboloPlanta, TipoSimboloPlanta } from '../../src/core/model/tipos.ts';
import { NORMA_UTE } from '../../src/core/norma/ute.ts';
import { circuito, proyecto, SUMINISTRO_TRI, tablero } from '../helpers/constructores.ts';
import { fuentesPrueba, normaDesde, normaPrueba } from '../helpers/normaPrueba.ts';

const norma = normaPrueba();

function calcularUno(c: Partial<Circuito>, opciones: { simbolos?: SimboloPlanta[]; n?: typeof norma; tri?: boolean } = {}): ResultadoCircuito {
  const p = proyecto({
    tableros: [tablero({ id: 'TG' })],
    circuitos: [circuito({ id: 'C1', tableroId: 'TG', ...c })],
    ...(opciones.tri ? { suministro: SUMINISTRO_TRI } : {}),
  });
  p.planta.simbolos = opciones.simbolos ?? [];
  const r = calcularProyecto(p, opciones.n ?? norma).circuitos['C1'];
  if (!r) throw new Error('sin resultado');
  return r;
}

function simbolos(tipo: TipoSimboloPlanta, cantidad: number, estado: Estado = 'nuevo', circuitoId = 'C1'): SimboloPlanta[] {
  return Array.from({ length: cantidad }, (_, i) => ({ id: `${tipo}-${estado}-${i}`, tipo, pos: [i, 0], rot: 0, circuitoId, estado }));
}

describe('motor solo (RBT cap. XIX 1.1.1)', () => {
  // Monofásico 220 V, cos φ 1: Ib = 4180 / 220 = 19 A → In = 20 A.
  const datos: Partial<Circuito> = { potenciaW: 4180, cosPhi: 1 };

  it('pide Iz ≥ factor × Ib: la sección por corriente sube', () => {
    const otro = calcularUno({ ...datos, tipo: 'otro' });
    const motor = calcularUno({ ...datos, tipo: 'motor' });
    // Sin la regla alcanza 2,5 mm² (21 A ≥ 20 A).
    expect(otro.seccionPorCorriente).toBe(2.5);
    // Con la regla: Iz ≥ 1,5 × 19 = 28,5 A → 4 mm² (28 A) no llega, 6 mm² (36 A) sí.
    expect(motor.in).toBe(20);
    expect(motor.seccionPorCorriente).toBe(6);
    const paso = motor.traza.find((t) => t.regla === 'Iz mínima (motor)');
    expect(paso?.valor).toBeCloseTo(28.5, 6);
    expect(paso?.fuente).toBe('motores.json (FICTICIO (tests))');
  });

  it('avisa si un motor monofásico supera la potencia autorizada', () => {
    const motor = calcularUno({ ...datos, tipo: 'motor' });
    // 4180 W > 2 HP × 745,7 W.
    expect(motor.avisos.map((a) => a.codigo)).toContain('motor_monofasico_potencia');
    expect(motor.estado).toBe('advertencia');
    const chico = calcularUno({ tipo: 'motor', potenciaW: 1400, cosPhi: 1 });
    expect(chico.avisos.map((a) => a.codigo)).not.toContain('motor_monofasico_potencia');
  });

  it('en trifásico no hay límite de potencia', () => {
    const motor = calcularUno({ tipo: 'motor', fases: ['L1', 'L2', 'L3'], conductoresCargados: 3, potenciaW: 15000, cosPhi: 0.8 }, { tri: true });
    expect(motor.avisos.map((a) => a.codigo)).not.toContain('motor_monofasico_potencia');
  });

  it('una sección forzada que no llega a la Iz mínima del motor no cumple', () => {
    const motor = calcularUno({ ...datos, tipo: 'motor', seccionForzadaMm2: 4 });
    const aviso = motor.avisos.find((a) => a.codigo === 'forzada_no_cumple');
    expect(aviso?.mensaje).toMatch(/Iz mínima del motor = 28,5 A/);
    expect(motor.estado).toBe('error');
  });

  it('sin el factor cargado, el motor da "sin dato"', () => {
    const f = fuentesPrueba();
    f.motores['factorConductorMotorSolo'] = null;
    const motor = calcularUno({ ...datos, tipo: 'motor' }, { n: normaDesde(f) });
    expect(motor.estado).toBe('sin_dato');
    expect(motor.avisos.some((a) => a.mensaje.includes('motores.json: factor de los conductores de un motor solo'))).toBe(true);
  });
});

describe('puntos en salto por protección (RBT cap. IX 4)', () => {
  it('cuenta las luces de la planta y avisa si pasan el máximo', () => {
    expect(calcularUno({ tipo: 'iluminacion' }, { simbolos: simbolos('luz', 3) }).estado).toBe('ok');
    const r = calcularUno({ tipo: 'iluminacion' }, { simbolos: simbolos('luz', 4) });
    expect(r.estado).toBe('error');
    expect(r.avisos.find((a) => a.codigo === 'bocas_excedidas')?.mensaje).toBe(
      'El circuito tiene 4 puntos de luz en la planta: con una sola protección se admiten hasta 3 (RBT cap. IX 4).',
    );
  });

  it('cuenta los tomacorrientes aparte de las luces', () => {
    const r = calcularUno({ tipo: 'tomacorrientes' }, { simbolos: [...simbolos('toma', 4), ...simbolos('luz', 3)] });
    expect(r.avisos.map((a) => a.codigo)).not.toContain('bocas_excedidas');
    const mas = calcularUno({ tipo: 'tomacorrientes' }, { simbolos: simbolos('toma', 5) });
    expect(mas.avisos.find((a) => a.codigo === 'bocas_excedidas')?.mensaje).toMatch(/5 tomacorrientes/);
  });

  it('no cuenta lo que se retira, ni los símbolos de otros circuitos o de llaves', () => {
    const r = calcularUno(
      { tipo: 'iluminacion' },
      { simbolos: [...simbolos('luz', 3), ...simbolos('luz', 2, 'retirar'), ...simbolos('luz', 2, 'nuevo', 'C9'), ...simbolos('llave_1', 4)] },
    );
    expect(r.avisos.map((a) => a.codigo)).not.toContain('bocas_excedidas');
  });

  it('en un circuito existente es "existente no conforme"', () => {
    const r = calcularUno({ tipo: 'iluminacion', estado: 'existente' }, { simbolos: simbolos('luz', 4, 'existente') });
    expect(r.estado).toBe('advertencia');
    expect(r.avisos.map((a) => a.codigo)).toEqual(expect.arrayContaining(['bocas_excedidas', 'existente_no_conforme']));
  });
});

describe('norma real', () => {
  it('motores (cap. XIX) y puntos por protección (cap. IX) cargados, con su fuente y a verificar', () => {
    const n = NORMA_UTE.norma;
    expect(n?.motores).toMatchObject({ factorConductorMotorSolo: 1.25, potenciaMaxMonofasicoHP: 5, pendienteVerificar: true });
    expect(n?.motores.fuente).toMatch(/Cap\. XIX num\. 1/);
    expect(n?.bocasPorCircuito).toMatchObject({ maximoPorProteccion: { luz: 5, toma: 5 }, pendienteVerificar: true });
    expect(n?.bocasPorCircuito.fuente).toMatch(/Cap\. IX num\. 4/);
  });
});
