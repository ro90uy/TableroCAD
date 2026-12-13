import { describe, expect, it } from 'vitest';
import { migrarV1aV2 } from '../../src/core/io/migraciones.ts';
import { deserializarProyecto } from '../../src/core/io/serializacion.ts';
import { VERSION_ESQUEMA } from '../../src/core/model/version.ts';
import tgSinRielesV2 from '../fixtures/proyectos/tg-sin-rieles-v2.tablero?raw';
import vacioV1 from '../fixtures/proyectos/vacio-v1.tablero?raw';

/**
 * Archivos guardados con versiones anteriores del formato. Se conservan para
 * siempre: cada versión nueva de la app tiene que seguir abriéndolos.
 */
describe('archivos .tablero de versiones anteriores', () => {
  it('abre un proyecto vacío de la versión 1 y le agrega el tablero general', () => {
    const p = deserializarProyecto(vacioV1);
    expect(p.version).toBe(VERSION_ESQUEMA);
    expect(p.meta.nombre).toBe('Proyecto de prueba v1');
    expect(p.meta.tipoProyecto).toBe('reforma');
    expect(p.tableros).toHaveLength(1);
    // La fixture es una reforma: lo primero que se carga es lo existente.
    expect(p.tableros[0]).toMatchObject({ nombre: 'TG', tipo: 'general', estado: 'existente' });
  });
});

describe('versión 2', () => {
  it('agrega un riel por fila, del largo de la fila', () => {
    const p = deserializarProyecto(tgSinRielesV2);
    expect(p.version).toBe(VERSION_ESQUEMA);
    expect(p.tableros[0]?.rieles.map((r) => [r.fila, r.modulos])).toEqual([
      [0, 18],
      [1, 18],
    ]);
    expect(new Set(p.tableros[0]?.rieles.map((r) => r.id)).size).toBe(2);
  });

  it('el v1 vacío también termina con su riel', () => {
    expect(deserializarProyecto(vacioV1).tableros[0]?.rieles).toHaveLength(1);
  });
});

describe('migrarV1aV2', () => {
  it('en una obra nueva el tablero general agregado es nuevo', () => {
    const r = migrarV1aV2({ version: 1, meta: { tipoProyecto: 'obra_nueva' }, tableros: [] });
    expect(r['tableros']).toEqual([expect.objectContaining({ tipo: 'general', estado: 'nuevo' })]);
  });

  it('no agrega otro general si ya hay uno', () => {
    const datos = { version: 1, meta: {}, tableros: [{ tipo: 'general', id: 'x' }] };
    expect(migrarV1aV2(datos)).toBe(datos);
  });
});

describe('versión 10', () => {
  it('abre igual: sin orden manual, los circuitos se numeran según el riel', async () => {
    const { proyecto, tablero, circuito } = await import('../helpers/constructores.ts');
    const p = proyecto({ tableros: [tablero({ id: 'TG' })], circuitos: [circuito({ id: 'C1', tableroId: 'TG' })] });
    const v10 = deserializarProyecto(JSON.stringify({ ...p, version: 10 }));
    expect(v10.version).toBe(VERSION_ESQUEMA);
    expect(v10.tableros[0]).not.toHaveProperty('ordenManual');
    expect(v10.circuitos.map((c) => c.id)).toEqual(p.circuitos.map((c) => c.id));
  });

  it('el orden manual se guarda y se abre; mal formado, el archivo no se abre', async () => {
    const { proyecto, tablero } = await import('../helpers/constructores.ts');
    const { serializarProyecto } = await import('../../src/core/io/serializacion.ts');
    const p = proyecto({ tableros: [tablero({ id: 'TG', ordenManual: ['C2', 'C1'] })] });
    expect(deserializarProyecto(serializarProyecto(p)).tableros[0]?.ordenManual).toEqual(['C2', 'C1']);
    const mal = { ...p, tableros: [{ ...p.tableros[0], ordenManual: 'C1' }] };
    expect(() => deserializarProyecto(JSON.stringify(mal))).toThrow(/ordenManual/);
  });
});

describe('versión 11', () => {
  it('abre igual: sin ductos, y el conducto de cada circuito con material y emplazamiento', async () => {
    const { proyecto, tablero, circuito } = await import('../helpers/constructores.ts');
    const p = proyecto({ tableros: [tablero({ id: 'TG' })], circuitos: [circuito({ id: 'C1', tableroId: 'TG' })] });
    // Un archivo v11: sin ductos, y el conducto del circuito con diámetro (sin tipo).
    const crudo = JSON.parse(JSON.stringify({ ...p, version: 11 })) as Record<string, unknown> & { circuitos: { conducto: Record<string, unknown> }[] };
    delete crudo['ductos'];
    for (const c of crudo.circuitos) c.conducto['diametroMm'] = null;
    const v11 = deserializarProyecto(JSON.stringify(crudo));
    expect(v11.version).toBe(VERSION_ESQUEMA);
    expect(v11.ductos).toEqual([]);
    expect(v11.circuitos.every((c) => Object.keys(c.conducto).sort().join() === 'emplazamiento,material')).toBe(true);
  });

  it('los sombreados de la planta se guardan y se abren; mal formados, el archivo no se abre', async () => {
    const { proyecto, tablero } = await import('../helpers/constructores.ts');
    const { serializarProyecto } = await import('../../src/core/io/serializacion.ts');
    const p = proyecto({ tableros: [tablero({ id: 'TG' })] });
    p.planta.capas = [{ id: 'K', nombre: 'PISOS', color: '#888888', visible: true, bloqueada: false }];
    p.planta.entidades = [
      { id: 'H', capaId: 'K', tipo: 'sombreado', solido: true, contornos: [[[0, 0], [2, 0], [2, 2]]] },
    ];
    expect(deserializarProyecto(serializarProyecto(p)).planta.entidades).toEqual(p.planta.entidades);
    const mal = { ...p, planta: { ...p.planta, entidades: [{ id: 'H', capaId: 'K', tipo: 'sombreado', contornos: [[[0, 0], [2, 0], [2, 2]]] }] } };
    expect(() => deserializarProyecto(JSON.stringify(mal))).toThrow(/solido/);
  });
});

describe('versión 12', () => {
  it('el tipo y el diámetro del conducto de cada circuito pasan a un ducto propio, con sus extremos', async () => {
    const { proyecto, tablero, circuito, seccional, ID_LINEA_GENERAL } = await import('../helpers/constructores.ts');
    const p = proyecto({
      tableros: [tablero({ id: 'TG' }), seccional('TS1', { desde: 'TG', dispositivoId: 'Q1', circuitoId: 'F1' })],
      circuitos: [
        circuito({ id: 'C1', tableroId: 'TG', estado: 'existente' }),
        circuito({ id: 'C2', tableroId: 'TG' }),
        circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1' }),
      ],
    });
    // Un archivo v12: sin ductos; tipo y diámetro en el conducto de cada circuito.
    const crudo = JSON.parse(JSON.stringify({ ...p, version: 12 })) as Record<string, unknown> & { circuitos: { id: string; conducto: Record<string, unknown> }[] };
    delete crudo['ductos'];
    for (const c of crudo.circuitos) {
      const con = c.id === 'C2' ? { tipo: null, diametroMm: null } : c.id === 'F1' ? { tipo: 'metalico_liviano', diametroMm: 25 } : { tipo: 'aislante_liviano', diametroMm: 20 };
      Object.assign(c.conducto, con);
    }
    const v12 = deserializarProyecto(JSON.stringify(crudo));
    expect(v12.ductos.map((d) => [d.nombre, d.estado, d.desde, d.hasta, d.tipo, d.diametroMm, d.circuitoIds])).toEqual([
      ['D1', 'nuevo', { tipo: 'icp' }, { tipo: 'tablero', tableroId: 'TG', entrada: null }, 'aislante_liviano', 20, [ID_LINEA_GENERAL]],
      ['D2', 'existente', { tipo: 'tablero', tableroId: 'TG', entrada: null }, { tipo: 'instalacion' }, 'aislante_liviano', 20, ['C1']],
      ['D3', 'nuevo', { tipo: 'tablero', tableroId: 'TG', entrada: null }, { tipo: 'tablero', tableroId: 'TS1', entrada: null }, 'metalico_liviano', 25, ['F1']],
    ]);
    expect(v12.circuitos.every((c) => !('tipo' in c.conducto) && !('diametroMm' in c.conducto))).toBe(true);
  });

  it('un ducto mal formado no se abre', async () => {
    const { proyecto, tablero, ducto } = await import('../helpers/constructores.ts');
    const { serializarProyecto } = await import('../../src/core/io/serializacion.ts');
    const p = proyecto({ tableros: [tablero({ id: 'TG' })], ductos: [ducto({ id: 'D', desde: { tipo: 'tablero', tableroId: 'TG', entrada: 'superior' } })] });
    expect(deserializarProyecto(serializarProyecto(p)).ductos).toEqual(p.ductos);
    const mal = { ...p, ductos: [{ ...p.ductos[0], desde: { tipo: 'tablero', tableroId: 'TG', entrada: 'adelante' } }] };
    expect(() => deserializarProyecto(JSON.stringify(mal))).toThrow(/entrada/);
  });
});

