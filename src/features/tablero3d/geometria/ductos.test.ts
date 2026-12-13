import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ducto, tablero } from '../../../../tests/helpers/constructores.ts';
import { geometriaGabinete } from '../../../core/catalogo/gabinete.ts';
import { itemGabinete } from '../../../core/catalogo/catalogo.ts';
import type { Ducto, EntradaDucto } from '../../../core/model/tipos.ts';
import { rutaCable, type ExtremoRuta } from './cables.ts';
import { bocasDeDuctos, bocasPorCircuito } from './ductos.ts';

/** Gabinete de 2 filas de 12 módulos. */
const g = { ...tablero({ id: 'TG' }).gabinete, filas: 2, modulosPorFila: 12 };
const geo = geometriaGabinete(g, itemGabinete(g.catalogoId));
const anchoModulos = g.modulosPorFila * geo.pasoModulo;
const ALTO_APARATO = 90;

const conEntrada = (id: string, entrada: EntradaDucto, circuitoIds: string[] = []): Ducto =>
  ducto({ id, desde: { tipo: 'tablero', tableroId: 'TG', entrada }, circuitoIds });

/** Borne inferior de la fila de abajo, cerca de la izquierda. */
const borne = (fila: number, lado: 'superior' | 'inferior'): ExtremoRuta => {
  const yc = geo.yFilas[fila] as number;
  return { pos: new THREE.Vector3(geo.xModulo0 + 20, lado === 'superior' ? yc + 40 : yc - 40, geo.prof - 50), lado, fila };
};

/** Ningún tramo vertical de la ruta atraviesa una fila de aparatos (dentro de la zona de módulos). */
function cruzaAlgunaFila(puntos: THREE.Vector3[]): boolean {
  for (let i = 1; i < puntos.length; i++) {
    const p = puntos[i - 1] as THREE.Vector3;
    const q = puntos[i] as THREE.Vector3;
    if (Math.abs(p.x - q.x) > 0.01 || p.x < geo.xModulo0 || p.x > geo.xModulo0 + anchoModulos) continue;
    const [a, b] = p.y < q.y ? [p.y, q.y] : [q.y, p.y];
    // El tramo que sale del borne (dentro de su propio aparato) no cuenta.
    if (i <= 2) continue;
    if (geo.yFilas.some((yc) => a < yc + ALTO_APARATO / 2 && yc - ALTO_APARATO / 2 < b)) return true;
  }
  return false;
}

describe('bocas de los ductos en el gabinete', () => {
  it('se reparten por lado y llevan sus circuitos', () => {
    const bocas = bocasDeDuctos([conEntrada('A', 'superior', ['C1']), conEntrada('B', 'superior', ['C2']), conEntrada('C', 'derecha', ['C1']), ducto({ id: 'Z' })], 'TG', geo);
    expect(bocas.map((b) => [b.ducto.id, b.lado, Math.round(b.pos[0]), Math.round(b.pos[1])])).toEqual([
      ['A', 'superior', Math.round(geo.ancho / 3), Math.round(geo.alto)],
      ['B', 'superior', Math.round((2 * geo.ancho) / 3), Math.round(geo.alto)],
      ['C', 'derecha', Math.round(geo.ancho), Math.round(geo.alto / 2)],
    ]);
    // Un circuito en dos ductos sale por el primero.
    expect(bocasPorCircuito(bocas).get('C1')?.ducto.id).toBe('A');
  });
});

describe('cables que salen por un ducto', () => {
  for (const lado of ['superior', 'inferior', 'izquierda', 'derecha'] as const) {
    it(`por ${lado}: termina dentro del caño, a su profundidad, sin cruzar filas`, () => {
      const [boca] = bocasDeDuctos([conEntrada('A', lado)], 'TG', geo);
      if (!boca) throw new Error('sin boca');
      // Desde un borne de la fila de abajo y desde uno de la de arriba.
      for (const desde of [borne(1, 'inferior'), borne(0, 'superior'), borne(1, 'superior')]) {
        const r = rutaCable(geo, anchoModulos, desde, null, 3, boca);
        const fin = r[r.length - 1] as THREE.Vector3;
        if (lado === 'superior') expect(fin.y).toBeGreaterThan(geo.alto);
        if (lado === 'inferior') expect(fin.y).toBeLessThan(0);
        if (lado === 'izquierda') expect(fin.x).toBeLessThan(0);
        if (lado === 'derecha') expect(fin.x).toBeGreaterThan(geo.ancho);
        expect(fin.z).toBeCloseTo(boca.pos[2], 9);
        expect(cruzaAlgunaFila(r)).toBe(false);
      }
    });
  }

  it('sin boca sale como antes (por arriba o por abajo del gabinete)', () => {
    const r = rutaCable(geo, anchoModulos, borne(1, 'inferior'), null, 0);
    expect((r[r.length - 1] as THREE.Vector3).y).toBeCloseTo(4, 9);
  });
});
