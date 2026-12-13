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
