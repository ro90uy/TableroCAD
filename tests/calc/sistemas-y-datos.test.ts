/**
 * Esquemas de tierra (IT sin neutro: monofásico entre fases) y circuitos con
 * datos todavía no cargados. Norma FICTICIA de tests/fixtures/norma-prueba.
 */
import { describe, expect, it } from 'vitest';
import { calcularProyecto } from '../../src/core/calc/proyecto.ts';
import { migrarV3aV4 } from '../../src/core/io/migraciones.ts';
import { deserializarProyecto, serializarProyecto } from '../../src/core/io/serializacion.ts';
import { crearProyectoVacio } from '../../src/core/model/fabricas.ts';
import type { Circuito, Suministro } from '../../src/core/model/tipos.ts';
import { circuito, proyecto, SUMINISTRO_IT, SUMINISTRO_TRI, tablero } from '../helpers/constructores.ts';
import { normaPrueba } from '../helpers/normaPrueba.ts';

const norma = normaPrueba();

function calcular(c: Partial<Circuito>, suministro: Suministro) {
  const p = proyecto({ suministro, tableros: [tablero({ id: 'TG' })], circuitos: [circuito({ id: 'C1', tableroId: 'TG', ...c })] });
  return calcularProyecto(p, norma);
}

describe('IT: monofásico entre fases', () => {
  it('usa la tensión entre fases y no tiene neutro', () => {
    const r = calcular(
      { tipo: 'iluminacion', fases: ['L1', 'L2'], potenciaW: 2000, longitud: { modo: 'manual', m: 10 } },
      SUMINISTRO_IT,
    ).circuitos['C1'];
    expect(r?.sistema).toBe('monofasico_entre_fases');
    // Ib = 2000 / 220 (U_FF de la red IT de prueba).
    expect(r?.ib).toBeCloseTo(9.0909, 3);
    expect(r?.traza.find((t) => t.regla === 'Ib')?.detalle).toMatch(/U_FF.*entre fases/);
    expect(r?.duTramoPct).toBeCloseTo(1.13658, 4);
    expect(r?.seccionNeutro).toBeNull();
    expect(r?.seccionPE).toBe(1.5);
    expect(r?.estado).toBe('ok');
  });

  it('rechaza un circuito fase-neutro en IT', () => {
    const r = calcular({ fases: ['L1'] }, SUMINISTRO_IT).circuitos['C1'];
    expect(r?.estado).toBe('error');
    expect(r?.avisos[0]?.mensaje).toMatch(/IT no hay neutro distribuido/);
  });

  it('el balance cuenta media potencia de un circuito entre fases en cada una de sus fases', () => {
    const p = proyecto({
      suministro: SUMINISTRO_IT,
      tableros: [tablero({ id: 'TG' })],
      circuitos: [
        circuito({ id: 'C1', tableroId: 'TG', fases: ['L1', 'L2'], potenciaW: 2000 }),
        circuito({ id: 'C2', tableroId: 'TG', fases: ['L1', 'L2', 'L3'], conductoresCargados: 3, potenciaW: 3000 }),
      ],
    });
    expect(calcularProyecto(p, norma).tableros['TG']?.balance?.actual.cargasW).toEqual({ L1: 2000, L2: 2000, L3: 1000 });
  });

  it('en TT un circuito entre fases sigue siendo válido si hay tres fases', () => {
    expect(calcular({ fases: ['L1', 'L3'], potenciaW: 1000 }, SUMINISTRO_TRI).circuitos['C1']?.sistema).toBe(
      'monofasico_entre_fases',
    );
  });
});

describe('circuitos con datos todavía no cargados', () => {
  it('informa cada dato faltante y no inventa nada', () => {
    const r = calcular(
      { nombre: 'Cocina', potenciaW: null, cosPhi: null, metodoInstalacion: null, longitud: { modo: 'manual', m: null } },
      SUMINISTRO_TRI,
    ).circuitos['C1'];
    expect(r?.estado).toBe('sin_dato');
    expect(r?.ib).toBeNull();
    const mensajes = r?.avisos.map((a) => a.mensaje) ?? [];
    expect(mensajes).toContain('Falta: dato del circuito "Cocina": potencia');
    expect(mensajes).toContain('Falta: dato del circuito "Cocina": cos φ');
  });

  it('con potencia y cos φ calcula Ib aunque falten el método y la longitud', () => {
    const r = calcular({ nombre: 'Taller', potenciaW: 2200, metodoInstalacion: null, longitud: { modo: 'manual', m: null } }, SUMINISTRO_TRI)
      .circuitos['C1'];
    expect(r?.ib).toBeCloseTo(10, 6);
    expect(r?.in).toBe(10);
    expect(r?.seccion).toBeNull();
    expect(r?.avisos.map((a) => a.mensaje)).toEqual(
      expect.arrayContaining([
        'Falta: dato del circuito "Taller": método de instalación',
        'Falta: dato del circuito "Taller": longitud',
      ]),
    );
  });

  it('la demanda del tablero queda incompleta', () => {
    const p = proyecto({ tableros: [tablero({ id: 'TG' })], circuitos: [circuito({ id: 'C1', tableroId: 'TG', potenciaW: null })] });
    expect(calcularProyecto(p, norma).tableros['TG']?.demandaIncompleta).toBe(true);
  });
});

describe('formato v4', () => {
  it('migra un v3: esquema de tierra sin elegir y peines vacíos', () => {
    const v3 = { version: 3, suministro: { tipo: 'monofasico', tensionFN: 220 }, tableros: [{ id: 'TG', rieles: [] }] };
    expect(migrarV3aV4(v3)).toEqual({
      version: 3,
      suministro: { esquemaTierra: null, tipo: 'monofasico', tensionFN: 220 },
      tableros: [{ id: 'TG', rieles: [], peines: [] }],
    });
  });

  it('un proyecto con circuito sin datos se guarda y se reabre igual', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'obra_nueva', esquemaTierra: 'IT', suministro: 'trifasico' });
    const tg = p.tableros[0]?.id ?? '';
    p.circuitos.push(
      circuito({
        id: 'C1',
        tableroId: tg,
        fases: [],
        potenciaW: null,
        cosPhi: null,
        factorDemanda: null,
        metodoInstalacion: null,
        aislacion: null,
        conductoresCargados: null,
        agrupamiento: null,
        tempAmbienteC: null,
        longitud: { modo: 'manual', m: null },
      }),
    );
    expect(deserializarProyecto(serializarProyecto(p))).toEqual(p);
  });
});
