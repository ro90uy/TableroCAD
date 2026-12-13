import { describe, expect, it } from 'vitest';
import { circuito, proyecto, tablero } from '../../../tests/helpers/constructores.ts';
import { normaPrueba } from '../../../tests/helpers/normaPrueba.ts';
import { calcularProyecto } from '../calc/proyecto.ts';
import type { Dispositivo, Estado, Proyecto } from '../model/tipos.ts';
import { listaMateriales, materialesCsv, textoCantidad } from './materiales.ts';

const ap = (id: string, catalogoId: string, modulo: number, params: Record<string, unknown> = {}, estado: Estado = 'nuevo'): Dispositivo => ({
  id,
  catalogoId,
  rielId: 'R1',
  modulo,
  estado,
  params,
});

/** Un TG nuevo con aparatos nuevos, uno existente y uno a retirar; un circuito con 10 m de trazado. */
function obra(): Proyecto {
  const p = proyecto({
    tableros: [
      tablero({
        id: 'TG',
        rieles: [{ id: 'R1', fila: 0, modulos: 12 }],
        dispositivos: [
          ap('IG', 'general-2p', 0, { in: 40 }),
          ap('ID', 'diferencial-2p', 2, { in: 40, idn: 30, claseDif: 'A' }),
          ap('Q1', 'termica-1pn', 4, { in: 16, curva: 'C' }),
          ap('Q2', 'termica-1pn', 6, { in: 16, curva: 'C' }, 'existente'),
          ap('Q3', 'termica-1pn', 8, { in: 10, curva: 'C' }, 'retirar'),
          ap('Q4', 'termica-1pn', 10, {}),
        ],
        peines: [{ id: 'PE1', catalogoId: 'peine-2p-horquilla', rielId: 'R1', modulo: 2, largoModulos: 6, lado: 'superior', seccionEquivalenteMm2: null, estado: 'nuevo' }],
        conductores: [
          {
            id: 'k1',
            desde: { tipo: 'borne', elementoId: 'IG', borneId: '2' },
            hasta: { tipo: 'borne', elementoId: 'ID', borneId: '1' },
            funcion: 'L1',
            seccionMm2: 6,
            terminalDesde: 'puntera',
            terminalHasta: 'puntera',
            estado: 'nuevo',
            color: null,
          },
        ],
      }),
    ],
    circuitos: [
      circuito({ id: 'C1', tableroId: 'TG', nombre: 'Tomas', tipo: 'tomacorrientes', potenciaW: 2000, longitud: { modo: 'planta' } }),
      circuito({ id: 'C9', tableroId: 'TG', nombre: 'Viejo', estado: 'retirar', longitud: { modo: 'manual', m: 7 }, seccionForzadaMm2: 1.5 }),
    ],
    lineaGeneral: false,
  });
  return {
    ...p,
    config: { ...p.config, margenLongitudPct: 10, desperdicioCablePct: 5 },
    planta: {
      ...p.planta,
      trazados: [{ id: 'T1', circuitoId: 'C1', puntos: [[0, 0], [6, 0], [6, 4]], estado: 'nuevo' }],
      simbolos: [
        { id: 'S1', tipo: 'toma', pos: [6, 4], rot: 0, estado: 'nuevo', circuitoId: 'C1' },
        { id: 'S2', tipo: 'toma', pos: [3, 0], rot: 0, estado: 'nuevo', circuitoId: 'C1' },
        { id: 'S3', tipo: 'tablero', pos: [0, 0], rot: 0, estado: 'nuevo', tableroId: 'TG' },
      ],
    },
  };
}

describe('lista de materiales', () => {
  const p = obra();
  const norma = normaPrueba();
  const res = calcularProyecto(p, norma);
  const lista = listaMateriales(p, res, norma, 'nuevo');
  const fila = (texto: string) => lista.filas.find((f) => f.descripcion.includes(texto));

  it('cuenta solo lo nuevo: gabinete, aparatos con sus datos, borneras y peines', () => {
    expect(fila('Gabinete de embutir, 1 fila de 12 módulos')?.total).toBe(1);
    expect(fila('Interruptor termomagnético 1P+N · 16 A · curva C')?.total).toBe(1); // Q2 es existente
    expect(fila('10 A')).toBeUndefined(); // Q3 se retira
    expect(fila('Interruptor diferencial 2P · 40 A · 30 mA · tipo A')?.total).toBe(1);
    expect(fila('In sin cargar')?.total).toBe(1);
    expect(lista.faltan.some((x) => x.includes('In sin cargar'))).toBe(true);
    expect(lista.filas.find((f) => f.categoria === 'peines')?.descripcion).toMatch(/6 módulos/);
  });

  it('cables del circuito: trazado total con el margen y el desperdicio, uno por conductor', () => {
    // 10 m × 1,10 × 1,05 = 11,55 m por conductor (fase, neutro y tierra).
    const cables = lista.filas.filter((f) => f.categoria === 'cables_circuitos');
    expect(cables.length).toBeGreaterThanOrEqual(2);
    expect(cables.reduce((s, f) => s + f.total, 0)).toBeCloseTo(11.55 * 3);
    expect(cables.every((f) => /aislación PVC/.test(f.descripcion))).toBe(true);
  });

  it('cableado del tablero estimado, terminales y bocas de la planta', () => {
    const cable = lista.filas.find((f) => f.categoria === 'cableado_tablero');
    expect(cable?.descripcion).toMatch(/^Cable unipolar 6 mm²/);
    expect(cable?.total).toBeGreaterThan(0.1);
    expect(cable?.total).toBeLessThan(0.5);
    expect(lista.filas.find((f) => f.categoria === 'terminales')).toMatchObject({ total: 2 });
    expect(fila('Toma')?.total).toBe(2); // el símbolo del tablero no es una boca
  });

  it('la lista de desmontaje tiene lo que se retira, con la sección cargada a mano', () => {
    const d = listaMateriales(p, res, norma, 'retirar');
    expect(d.filas.find((f) => f.descripcion.includes('10 A'))?.total).toBe(1);
    expect(d.filas.filter((f) => f.categoria === 'cables_circuitos').every((f) => f.descripcion.includes('1,5 mm²'))).toBe(true);
    // 7 m × 1,05 por conductor (fase, neutro y tierra).
    expect(d.filas.filter((f) => f.categoria === 'cables_circuitos').reduce((s, f) => s + f.total, 0)).toBeCloseTo(7 * 1.05 * 3);
    expect(d.filas.some((f) => f.categoria === 'gabinetes')).toBe(false);
  });

  it('CSV para Excel: BOM, punto y coma, coma decimal', () => {
    const csv = materialesCsv(lista, 'Materiales');
    expect(csv.startsWith('﻿Materiales\r\n\r\nCategoría;Descripción;Unidad;TG;Total\r\n')).toBe(true);
    expect(csv).toMatch(/Gabinetes;Gabinete de embutir[^;]*;u;1;1/);
    expect(csv).toMatch(/;m;\d+,\d;\d+,\d/);
    expect(textoCantidad(11.549, 'm')).toBe('11,5');
  });
});
