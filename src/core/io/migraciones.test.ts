import { describe, expect, it } from 'vitest';
import { ErrorArchivoProyecto } from './errores.ts';
import { migrar, migrarV4aV5, migrarV5aV6, migrarV6aV7, migrarV7aV8, MIGRACIONES, type Migracion } from './migraciones.ts';
import { VERSION_ESQUEMA } from '../model/version.ts';

describe('migrar', () => {
  it('hay una migración por cada versión anterior a la actual', () => {
    for (let v = 1; v < VERSION_ESQUEMA; v++) {
      expect(MIGRACIONES[v], `falta MIGRACIONES[${v}]`).toBeTypeOf('function');
    }
  });

  it('no toca un archivo que ya está en la versión destino', () => {
    const datos = { version: 1, x: 1 };
    expect(migrar(datos, 1, {})).toEqual({ version: 1, x: 1 });
  });

  it('encadena las migraciones en orden y actualiza la versión', () => {
    const migraciones: Record<number, Migracion> = {
      1: (d) => ({ ...d, pasos: ['1→2'] }),
      2: (d) => ({ ...d, pasos: [...((d['pasos'] as string[] | undefined) ?? []), '2→3'] }),
    };
    expect(migrar({ version: 1 }, 3, migraciones)).toEqual({ version: 3, pasos: ['1→2', '2→3'] });
    expect(migrar({ version: 2 }, 3, migraciones)).toEqual({ version: 3, pasos: ['2→3'] });
  });

  it('falla si falta un paso de migración', () => {
    expect(() => migrar({ version: 1 }, 3, { 1: (d) => d })).toThrow(/de la versión 2 a la 3/);
  });

  it('rechaza archivos de una versión más nueva que la app', () => {
    expect(() => migrar({ version: 2 }, 1, {})).toThrow(ErrorArchivoProyecto);
    expect(() => migrar({ version: 2 }, 1, {})).toThrow(/Actualizá la aplicación/);
  });

  it.each([[undefined], ['1'], [0], [1.5], [-1]])('rechaza la versión %s', (version) => {
    expect(() => migrar({ version }, 1, {})).toThrow(/versión válido/);
  });
});

describe('migrarV4aV5', () => {
  it('las barras pasan a ser aparatos: en su riel si tenían, si no contra el fondo', () => {
    const v4 = {
      version: 4,
      tableros: [
        {
          id: 'TG',
          dispositivos: [{ id: 'Q1', catalogoId: 'termica-1p', rielId: 'R1', modulo: 0, estado: 'nuevo', params: {} }],
          barras: [
            { id: 'B1', catalogoId: 'bornera-n-8', funcion: 'N', estado: 'existente', posMm: [20, 15, 0] },
            { id: 'B2', catalogoId: 'bornera-pe-8', funcion: 'PE', estado: 'nuevo', posMm: [0, 0, 0], rielId: 'R1', modulo: 4 },
          ],
        },
      ],
    };
    const v5 = migrarV4aV5(v4);
    const t = (v5['tableros'] as Record<string, unknown>[])[0] ?? {};
    expect('barras' in t).toBe(false);
    expect(t['dispositivos']).toEqual([
      { id: 'Q1', catalogoId: 'termica-1p', rielId: 'R1', modulo: 0, estado: 'nuevo', params: {} },
      { id: 'B1', catalogoId: 'bornera-n-8', rielId: null, modulo: 0, fondo: { xMm: 20, yMm: 15, vertical: false }, estado: 'existente', params: {} },
      { id: 'B2', catalogoId: 'bornera-pe-8', rielId: 'R1', modulo: 4, estado: 'nuevo', params: {} },
    ]);
  });

  it('un tablero sin barras solo pierde la lista vacía', () => {
    const v5 = migrarV4aV5({ tableros: [{ id: 'TG', dispositivos: [], barras: [] }] });
    expect(v5).toEqual({ tableros: [{ id: 'TG', dispositivos: [] }] });
  });
});

describe('migrarV5aV6', () => {
  it('completa las fases del monofásico como se comportaba la app: R, o R y S en IT', () => {
    const tt = migrarV5aV6({ suministro: { tipo: 'monofasico', esquemaTierra: 'TT' } });
    const it = migrarV5aV6({ suministro: { tipo: 'monofasico', esquemaTierra: 'IT' } });
    const sinElegir = migrarV5aV6({ suministro: { tipo: 'trifasico', esquemaTierra: null } });
    expect((tt['suministro'] as Record<string, unknown>)['fasesMonofasico']).toEqual(['L1']);
    expect((it['suministro'] as Record<string, unknown>)['fasesMonofasico']).toEqual(['L1', 'L2']);
    expect((sinElegir['suministro'] as Record<string, unknown>)['fasesMonofasico']).toEqual(['L1']);
  });

  it('no pisa un valor que ya está', () => {
    const datos = { suministro: { tipo: 'monofasico', esquemaTierra: 'TT', fasesMonofasico: ['L3'] } };
    expect(migrarV5aV6(datos)).toBe(datos);
  });
});

describe('migrarV6aV7', () => {
  const v6 = {
    meta: { nombre: 'Casa', fecha: '2026-12-01', tipoProyecto: 'reforma' },
    suministro: { tipo: 'monofasico', esquemaTierra: 'TT', fasesMonofasico: ['L2'] },
    tableros: [{ id: 'TG', tipo: 'general', estado: 'existente' }],
    circuitos: [{ id: 'C1', nombre: 'Luces', tableroId: 'TG', tipo: 'iluminacion' }],
  };

  it('agrega destino e In del ICP sin elegir, la planilla vacía y la línea general del TG', () => {
    const v7 = migrarV6aV7(structuredClone(v6));
    expect(v7['meta']).toMatchObject({ destino: null });
    expect(v7['suministro']).toMatchObject({ inIcpA: null });
    const circuitos = v7['circuitos'] as Record<string, unknown>[];
    expect(circuitos).toHaveLength(2);
    expect(circuitos[0]).toMatchObject({
      nombre: 'Línea general',
      tipo: 'linea_general',
      tableroId: 'TG',
      estado: 'existente',
      fases: ['L2'],
      conductoresCargados: 2,
      longitud: { modo: 'manual', m: null },
    });
    expect(circuitos[1]).toMatchObject({
      id: 'C1',
      receptores: '',
      tipoReceptor: null,
      comando: null,
      elementoArranque: '',
      conducto: { material: '', emplazamiento: '', diametroMm: null },
    });
  });

  it('en trifásico la línea general toma las tres fases; no duplica una que ya está', () => {
    const tri = migrarV6aV7({ ...structuredClone(v6), suministro: { tipo: 'trifasico', esquemaTierra: 'TT', fasesMonofasico: ['L1'] } });
    expect((tri['circuitos'] as Record<string, unknown>[])[0]).toMatchObject({ fases: ['L1', 'L2', 'L3'], conductoresCargados: 3 });
    const otra = migrarV6aV7(tri);
    expect((otra['circuitos'] as unknown[]).length).toBe(2);
  });
});

describe('migrarV7aV8', () => {
  it('descarta las entidades provisorias sin geometría y deja las que la tienen', () => {
    const v7 = {
      planta: {
        unidadesDxf: 'm',
        escalaAMetros: 1,
        capas: [],
        entidades: [{ id: 'x', tipo: 'line', capaId: 'c' }, { id: 'y', tipo: 'linea', capaId: 'c', a: [0, 0], b: [1, 0] }],
        simbolos: [],
        trazados: [],
      },
    };
    const v8 = migrarV7aV8(v7);
    expect((v8['planta'] as { entidades: { id: string }[] }).entidades.map((e) => e.id)).toEqual(['y']);
    expect(migrarV7aV8({ otra: 1 })).toEqual({ otra: 1 });
  });
});
