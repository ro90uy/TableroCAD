/**
 * Conductos (RBT cap. IV, Tablas I a V), con la norma FICTICIA de
 * tests/fixtures/norma-prueba. Tabla ficticia A (aislante liviano), por
 * diámetro de 16, 20 y 25 mm: 1,5 mm² → 4, 7, 12; 2,5 → 3, 5, 9; 4 → 2, 4, 7.
 * Tabla ficticia B (metálico liviano), 1/2" (13 mm) y 3/4" (20 mm): 1,5 → 3, 6.
 */
import { describe, expect, it } from 'vitest';
import { calcularProyecto } from '../../src/core/calc/proyecto.ts';
import type { ResultadoCircuito } from '../../src/core/calc/tipos.ts';
import type { Circuito, Conducto } from '../../src/core/model/tipos.ts';
import { conductoParaConductores } from '../../src/core/norma/consultas.ts';
import { NORMA_UTE } from '../../src/core/norma/ute.ts';
import { circuito, proyecto, SUMINISTRO_TRI, tablero } from '../helpers/constructores.ts';
import { fuentesPrueba, normaDesde, normaPrueba } from '../helpers/normaPrueba.ts';

const norma = normaPrueba();
const conducto = (c: Partial<Conducto>): Conducto => ({ material: '', emplazamiento: '', diametroMm: null, tipo: null, ...c });

function calcularUno(c: Partial<Circuito>, tri = false, n = norma): ResultadoCircuito {
  const p = proyecto({
    tableros: [tablero({ id: 'TG' })],
    circuitos: [circuito({ id: 'C1', tableroId: 'TG', tipo: 'iluminacion', potenciaW: 600, ...c })],
    ...(tri ? { suministro: SUMINISTRO_TRI } : {}),
  });
  const r = calcularProyecto(p, n).circuitos['C1'];
  if (!r) throw new Error('sin resultado');
  return r;
}

describe('conducto del circuito', () => {
  it('sin tipo de conducto no se verifica nada', () => {
    const r = calcularUno({ conducto: conducto({ diametroMm: 5 }) });
    expect(r.conductoMinimo).toBeNull();
    expect(r.avisos.map((a) => a.codigo)).not.toContain('conducto_chico');
  });

  it('monofásico: fase, neutro y PE (3 de 1,5 mm²) entran en el de 16 mm', () => {
    const r = calcularUno({ conducto: conducto({ tipo: 'aislante_liviano', diametroMm: 16 }) });
    expect(r.seccion).toBe(1.5);
    expect(r.conductoMinimo).toEqual({ mm: 16, texto: '16 mm' });
    expect(r.estado).toBe('ok');
    expect(r.traza.find((t) => t.regla === 'Conducto mínimo')).toMatchObject({ valor: '16 mm', detalle: '3 conductores de 1,5 mm² (Tabla ficticia A)' });
  });

  it('trifásico: 5 conductores no entran en 16 mm; pide 20 mm', () => {
    const datos: Partial<Circuito> = { fases: ['L1', 'L2', 'L3'], conductoresCargados: 3, conducto: conducto({ tipo: 'aislante_liviano', diametroMm: 16 }) };
    const r = calcularUno(datos, true);
    expect(r.conductoMinimo?.mm).toBe(20);
    expect(r.estado).toBe('error');
    expect(r.avisos.find((a) => a.codigo === 'conducto_chico')?.mensaje).toBe(
      'En un conducto de 16 mm entran 4 conductores de 1,5 mm² y el circuito lleva 5: hace falta uno de 20 mm como mínimo (RBT cap. IV).',
    );
    // En un existente es "existente no conforme".
    const e = calcularUno({ ...datos, estado: 'existente' }, true);
    expect(e.estado).toBe('advertencia');
    expect(e.avisos.map((a) => a.codigo)).toEqual(expect.arrayContaining(['conducto_chico', 'existente_no_conforme']));
  });

  it('sección que no está en la tabla: la fila siguiente; diámetro que no está: el inmediato inferior', () => {
    const r = conductoParaConductores(norma, 'aislante_liviano', 3, 3, 22);
    expect(r).toMatchObject({ tipo: 'valor', valor: { minimo: { mm: 20 }, elegido: { mm: 20, caben: 4 } } });
    expect(r.tipo === 'valor' && r.nota).toMatch(/fila de 4 mm²/);
    // Metálico: 16 mm no está en la tabla (1/2" = 13 y 3/4" = 20): se toma 1/2".
    expect(conductoParaConductores(norma, 'metalico_liviano', 1.5, 3, 16)).toMatchObject({ tipo: 'valor', valor: { elegido: { texto: '1/2"', caben: 3 } } });
    // Más chico que el menor de la tabla: no entra ninguno.
    expect(conductoParaConductores(norma, 'aislante_liviano', 1.5, 2, 10)).toMatchObject({ tipo: 'valor', valor: { elegido: { caben: 0 } } });
    // Más grueso que la última fila: sin dato.
    expect(conductoParaConductores(norma, 'aislante_liviano', 25, 3, null).tipo).toBe('sin_dato');
  });

  it('sin la tabla cargada, el circuito con ese tipo de conducto da "sin dato"', () => {
    const f = fuentesPrueba();
    f.conductos = { ...f.conductos, porTipo: { ...(f.conductos['porTipo'] as Record<string, unknown>), aislante_pesado: null } };
    const r = calcularUno({ conducto: conducto({ tipo: 'aislante_pesado' }) }, false, normaDesde(f));
    expect(r.estado).toBe('sin_dato');
  });
});

describe('tablas reales del cap. IV', () => {
  const n = NORMA_UTE.norma;
  if (!n) throw new Error('la norma real no carga');

  it('cargadas las cinco, con su fuente y a verificar', () => {
    expect(n.conductos.pendienteVerificar).toBe(true);
    expect(n.conductos.fuente).toMatch(/Cap\. IV num\. 1\.1, Tablas I a V/);
    expect(Object.values(n.conductos.porTipo).every((t) => t !== null && t.conductores.length === 19)).toBe(true);
  });

  it('Tabla I: en un aislante liviano de 20 mm entran 10 de 1,5, 6 de 2,5 y 5 de 4 mm²', () => {
    const cuantos = (s: number) => (conductoParaConductores(n, 'aislante_liviano', s, 1, 20) as { valor: { elegido: { caben: number } } }).valor.elegido.caben;
    expect([1.5, 2.5, 4].map(cuantos)).toEqual([10, 6, 5]);
  });

  it('Tabla IV: en un metálico liviano de 3/4" entran 6 de 2,5 mm²; para 7 hace falta 1"', () => {
    expect(conductoParaConductores(n, 'metalico_liviano', 2.5, 7, 20)).toMatchObject({
      tipo: 'valor',
      valor: { elegido: { texto: '3/4"', caben: 6 }, minimo: { texto: '1"', mm: 25 } },
    });
  });
});
