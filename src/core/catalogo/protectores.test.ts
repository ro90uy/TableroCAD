import { describe, expect, it } from 'vitest';
import { normaPrueba } from '../../../tests/helpers/normaPrueba.ts';
import { circuito, proyecto, tablero } from '../../../tests/helpers/constructores.ts';
import { listaMateriales } from '../bom/materiales.ts';
import { calcularProyecto } from '../calc/proyecto.ts';
import type { Dispositivo, Proyecto } from '../model/tipos.ts';
import { NORMA_UTE } from '../norma/ute.ts';
import { asignarProteccion } from '../tablero/circuitos.ts';
import type { ResultadoOperacion } from '../tablero/operaciones.ts';
import { construirGrafo } from '../topologia/grafo.ts';
import { proteccionesAsignadas } from '../topologia/protecciones.ts';
import { validarTablero } from '../topologia/validaciones.ts';
import { estructuraTablero } from '../unifilar/estructura.ts';
import { generarUnifilar } from '../unifilar/hojas.ts';
import { CATALOGO, rotuloFrente } from './catalogo.ts';

const ap = (id: string, catalogoId: string, modulo: number, params: Record<string, unknown> = {}): Dispositivo => ({ id, catalogoId, rielId: 'R1', modulo, estado: 'nuevo', params });
const cable = (id: string, desde: [string, string], hasta: [string, string], funcion: 'L1' | 'N' | 'PE', seccionMm2 = 6) => ({
  id,
  desde: { tipo: 'borne' as const, elementoId: desde[0], borneId: desde[1] },
  hasta: { tipo: 'borne' as const, elementoId: hasta[0], borneId: hasta[1] },
  funcion,
  seccionMm2,
  terminalDesde: 'puntera' as const,
  terminalHasta: 'puntera' as const,
  estado: 'nuevo' as const,
  color: null,
});
function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
}

/** IG → protector de tensión → Q1 (circuito C1); el DPS sale de la general, con su tierra a la bornera. */
function tablero1(): Proyecto {
  return proyecto({
    tableros: [
      tablero({
        id: 'TG',
        rieles: [{ id: 'R1', fila: 0, modulos: 14 }],
        dispositivos: [
          ap('IG', 'general-2p', 0, { in: 40 }),
          ap('PT', 'protector-tension-1pn', 2, { in: 40, uminV: 180, umaxV: 260 }),
          ap('Q1', 'termica-1pn', 4, { in: 16, curva: 'C' }),
          ap('SPD', 'dps-1pn', 6, { tipoDps: '2', imaxKa: 40 }),
          ap('PB', 'bornera-pe-8', 10),
        ],
        conductores: [
          cable('a', ['IG', '2'], ['PT', '1'], 'L1'),
          cable('b', ['IG', '4'], ['PT', '3'], 'N'),
          cable('c', ['PT', '2'], ['Q1', '1'], 'L1'),
          cable('d', ['PT', '4'], ['Q1', '3'], 'N'),
          cable('e', ['IG', '2'], ['SPD', '1'], 'L1'),
          cable('f', ['IG', '4'], ['SPD', '3'], 'N'),
          cable('g', ['SPD', 'PE'], ['PB', 'T1'], 'PE'),
        ],
      }),
    ],
    lineaGeneral: false,
  });
}

describe('protectores de tensión y de sobretensiones', () => {
  it('el catálogo genera los bornes: el de tensión pasa la corriente; el DPS va de fase y neutro a tierra', () => {
    const pt = CATALOGO.aparatos.get('protector-tension-1pn');
    expect(pt?.pasos).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    const dps = CATALOGO.aparatos.get('dps-1pn');
    expect(dps?.bornes.map((b) => [b.id, b.polo, b.lado])).toEqual([
      ['1', 'L', 'superior'],
      ['3', 'N', 'superior'],
      ['PE', 'PE', 'inferior'],
    ]);
    expect(dps?.pasos).toEqual([]);
    expect(CATALOGO.aparatos.get('dps-4p')?.bornes).toHaveLength(5);
    expect(rotuloFrente({ id: 'x', catalogoId: 'dps-1pn', rielId: null, modulo: 0, estado: 'nuevo', params: { tipoDps: '2', imaxKa: 40 } }, dps!)).toBe('T2 40 kA');
  });

  it('el protector de tensión no es la protección del circuito: lo es la térmica de abajo', () => {
    const base = tablero1();
    let p: Proyecto = { ...base, circuitos: [circuito({ id: 'C1', tableroId: 'TG', nombre: 'Luces', tipo: 'iluminacion' })] };
    p = exito(asignarProteccion(p, 'C1', 'Q1', 2.5, 'nuevo'));
    expect(proteccionesAsignadas(p).get('C1')?.dispositivoId).toBe('Q1');
    expect(asignarProteccion(p, 'C1', 'PT', 2.5, 'nuevo')).toMatchObject({ ok: false });
    // Si la salida colgara directo del protector de tensión, la protección sería la general de arriba.
    const t = p.tableros[0]!;
    const directo = { ...p, tableros: [{ ...t, conductores: [...t.conductores.filter((c) => c.hasta.tipo !== 'salida'), { ...cable('s', ['PT', '2'], ['PT', '2'], 'L1'), hasta: { tipo: 'salida' as const, circuitoId: 'C1' } }] }] };
    expect(proteccionesAsignadas(directo).get('C1')?.dispositivoId).toBe('IG');
  });

  it('revisión: el DPS bien conectado no deja bornes sueltos y su tierra va a PE', () => {
    const p = tablero1();
    const t = p.tableros[0]!;
    const problemas = validarTablero(p, t, NORMA_UTE.norma);
    expect(problemas.filter((x) => x.elementoId === 'SPD')).toEqual([]);
    const sinTierra = { ...t, conductores: t.conductores.filter((c) => c.id !== 'g') };
    expect(validarTablero(p, sinTierra, NORMA_UTE.norma).some((x) => x.codigo === 'borne_sin_conectar' && x.elementoId === 'SPD' && x.borneId === 'PE')).toBe(true);
    // La tierra del DPS no admite una fase.
    const mal = { ...t, conductores: [...t.conductores.filter((c) => c.id !== 'g'), cable('g2', ['SPD', 'PE'], ['Q1', '2'], 'L1')] };
    expect(validarTablero(p, mal, NORMA_UTE.norma).some((x) => x.codigo === 'funcion_incorrecta' && x.elementoId === 'SPD')).toBe(true);
    const nodos = [...construirGrafo(t).nodos.values()].filter((n) => n.elementoId === 'SPD');
    expect(nodos.map((n) => [n.borneId, n.funcionFija])).toEqual([
      ['1', undefined],
      ['3', undefined],
      ['PE', 'PE'],
    ]);
  });

  it('unifilar: el protector de tensión es un aparato más (PT1) y el DPS cuelga de la general', () => {
    const p = tablero1();
    const res = calcularProyecto(p, normaPrueba());
    const e = estructuraTablero(p, 'TG', res);
    const ig = e?.raices[0];
    expect(ig?.ref).toBe('IG');
    expect(ig?.hijos.map((h) => h.ref)).toEqual(['PT1']);
    expect(ig?.dps.map((d) => [d.ref, d.tipoDps, d.imaxKa])).toEqual([['DPS1', '2', 40]]);
    const svg = generarUnifilar(p, res, { formato: 'A3', letrasEstado: false }).map((h) => h.svg).join('');
    expect(svg).toContain('>DPS1</text>');
    expect(svg).toContain('Protector de sobretensiones');
    expect(svg).toContain('40 A U&lt; U&gt;');
  });

  it('materiales: los dos con sus datos', () => {
    const p = tablero1();
    const l = listaMateriales(p, null, NORMA_UTE.norma, 'nuevo');
    const desc = l.filas.filter((f) => f.categoria === 'aparatos').map((f) => f.descripcion);
    expect(desc).toContain('Protector de tensión (sobre y subtensión) 1P+N · 40 A · corta fuera de 180–260 V');
    expect(desc).toContain('Protector contra sobretensiones transitorias 1P+N · tipo 2 · Imax 40 kA');
  });
});
