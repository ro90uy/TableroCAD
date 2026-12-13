import { describe, expect, it } from 'vitest';
import { dispositivo, proyecto, tablero } from '../../../tests/helpers/constructores.ts';
import { itemAparato, itemGabinete } from '../catalogo/catalogo.ts';
import { colocacion, geometriaGabinete, huellaFondo, puntoColocado } from '../catalogo/gabinete.ts';
import type { Dispositivo, Estado, Proyecto, Tablero } from '../model/tipos.ts';
import { ajustarAlFondo, motivoNoEntraFondo, primerLugarEnFondo } from './fondo.ts';
import {
  agregarEnFondo,
  cambiarEstado,
  cambiarGabinete,
  colocarEnFondo,
  duplicarDispositivos,
  girarEnFondo,
  moverDispositivo,
  type ResultadoOperacion,
} from './operaciones.ts';

const ids = () => {
  let n = 0;
  return () => `n${++n}`;
};

function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(`se esperaba éxito: ${r.motivo}`);
  return r.proyecto;
}

function motivo(r: ResultadoOperacion): string {
  if (r.ok) throw new Error('se esperaba que falle');
  return r.motivo;
}

/**
 * Gabinete genérico de 1 fila × 12 módulos: 276 × 205 mm, riel centrado en
 * y = 102,5 (de 85 a 120), módulos desde x = 30. Térmica 2P en los módulos 2-3
 * (x 66,5 a 101,5; y 57,5 a 147,5).
 */
function base(dispositivos: Dispositivo[] = [dispositivo('Q1', 'termica-2p', {}, 'existente')]): Tablero {
  return tablero({
    id: 'TG',
    rieles: [{ id: 'riel-1', fila: 0, modulos: 12 }],
    dispositivos: dispositivos.map((d) => (d.rielId === null ? d : { ...d, modulo: d.modulo || 2 })),
  });
}

function enFondo(id: string, catalogoId: string, xMm: number, yMm: number, vertical = false, estado: Estado = 'nuevo'): Dispositivo {
  return { id, catalogoId, rielId: null, modulo: 0, fondo: { xMm, yMm, vertical }, estado, params: {} };
}

describe('borneras contra el fondo del gabinete', () => {
  it('las medidas de referencia del gabinete son las del catálogo', () => {
    const geo = geometriaGabinete(base().gabinete, itemGabinete(undefined));
    expect([geo.ancho, geo.alto, geo.xModulo0, geo.yFilas[0]]).toEqual([276, 205, 30, 102.5]);
  });

  it('entra abajo, fuera del riel, y no entra si se sale del fondo o tapa el riel', () => {
    const t = base();
    expect(motivoNoEntraFondo(t, 'bornera-n-8', { xMm: 10, yMm: 10, vertical: false }, 'nuevo')).toBeNull();
    expect(motivoNoEntraFondo(t, 'bornera-n-8', { xMm: 250, yMm: 10, vertical: false }, 'nuevo')).toMatch(/fuera del fondo/);
    expect(motivoNoEntraFondo(t, 'bornera-n-8', { xMm: 10, yMm: 2, vertical: false }, 'nuevo')).toMatch(/fuera del fondo/);
    expect(motivoNoEntraFondo(t, 'bornera-n-8', { xMm: 150, yMm: 90, vertical: false }, 'nuevo')).toMatch(/tapa el riel de la fila 1/);
  });

  it('entra en la parte vacía de una fila, pero no detrás de un aparato del riel', () => {
    const fondo = { xMm: 70, yMm: 62, vertical: false };
    expect(motivoNoEntraFondo(base(), 'bornera-pe-8', fondo, 'nuevo')).toMatch(/detrás de un aparato/);
    expect(motivoNoEntraFondo(base([]), 'bornera-pe-8', fondo, 'nuevo')).toBeNull();
    // Lo que se retira y lo nuevo pueden compartir lugar (regla de reforma).
    expect(motivoNoEntraFondo(base([dispositivo('Q1', 'termica-2p', {}, 'retirar')]), 'bornera-pe-8', fondo, 'nuevo')).toBeNull();
  });

  it('no choca con otra bornera del fondo, salvo lo que se retira con lo nuevo', () => {
    const t = base([enFondo('XN', 'bornera-n-8', 10, 10)]);
    expect(motivoNoEntraFondo(t, 'bornera-pe-8', { xMm: 60, yMm: 10, vertical: false }, 'nuevo')).toMatch(/otra bornera/);
    expect(motivoNoEntraFondo(t, 'bornera-pe-8', { xMm: 80, yMm: 10, vertical: false }, 'nuevo')).toBeNull();
    expect(motivoNoEntraFondo(t, 'bornera-pe-8', { xMm: 60, yMm: 10, vertical: false }, 'retirar')).toBeNull();
    // Contra sí misma no choca (al moverla).
    expect(motivoNoEntraFondo(t, 'bornera-n-8', { xMm: 12, yMm: 10, vertical: false }, 'nuevo', new Set(['XN']))).toBeNull();
  });

  it('al arrastrar cerca de un borde, la posición se corre hacia adentro', () => {
    const t = base();
    expect(ajustarAlFondo(t, 'bornera-n-8', { xMm: -20, yMm: 1, vertical: false })).toEqual({ xMm: 4, yMm: 4, vertical: false });
    // 276 − 4 − 62 = 210; vertical: 205 − 4 − 62 = 139.
    expect(ajustarAlFondo(t, 'bornera-n-8', { xMm: 260, yMm: 50, vertical: false })).toEqual({ xMm: 210, yMm: 50, vertical: false });
    expect(ajustarAlFondo(t, 'bornera-n-8', { xMm: 100, yMm: 190, vertical: true })).toEqual({ xMm: 100, yMm: 139, vertical: true });
  });

  it('los aparatos de maniobra van solo en el riel', () => {
    expect(motivoNoEntraFondo(base(), 'termica-1p', { xMm: 10, yMm: 10, vertical: false }, 'nuevo')).toMatch(/solo en el riel/);
  });

  it('vertical: el largo va hacia arriba y los bornes giran con la bornera', () => {
    const item = itemAparato('bornera-pe-8');
    if (!item) throw new Error('falta bornera-pe-8');
    expect(huellaFondo({ xMm: 5, yMm: 20, vertical: true }, item)).toEqual({ x0: 5, y0: 20, x1: 21, y1: 82 });
    const t = base([enFondo('XP', 'bornera-pe-8', 5, 20, true)]);
    const d = t.dispositivos[0] as Dispositivo;
    const c = colocacion(geometriaGabinete(t.gabinete, itemGabinete(undefined)), d, item, new Map());
    if (!c) throw new Error('sin colocación');
    const [primero, ultimo] = [item.bornes[0], item.bornes[item.bornes.length - 1]].map((b) => puntoColocado(c, item, b?.posMm ?? [0, 0, 0]));
    // Todos los tornillos en la misma vertical, del primero (abajo) al último (arriba), dentro de la huella.
    expect(primero?.[0]).toBeCloseTo(13, 6);
    expect(ultimo?.[0]).toBeCloseTo(13, 6);
    expect(primero?.[1]).toBeLessThan(ultimo?.[1] ?? 0);
    expect(primero?.[1]).toBeGreaterThan(20);
    expect(ultimo?.[1]).toBeLessThan(82);
  });

  it('primer lugar libre: de abajo hacia arriba y de izquierda a derecha, o al lado de otra', () => {
    const t = base([enFondo('XN', 'bornera-n-8', 4, 4)]);
    expect(primerLugarEnFondo(t, 'bornera-pe-8', 'nuevo')).toEqual({ xMm: 69, yMm: 4, vertical: false });
    // Al lado de la otra: 3 mm de separación.
    expect(primerLugarEnFondo(t, 'bornera-pe-8', 'nuevo', false, new Set(), { xMm: 4, yMm: 4, vertical: false })).toEqual({
      xMm: 69,
      yMm: 4,
      vertical: false,
    });
    expect(primerLugarEnFondo(t, 'termica-1p', 'nuevo')).toBeNull();
  });
});

describe('operaciones con borneras del fondo', () => {
  const p0 = () => proyecto({ tableros: [base()] });

  it('agregar, mover dentro del fondo, pasar al riel y volver al fondo', () => {
    let p = exito(agregarEnFondo(p0(), { tableroId: 'TG', catalogoId: 'bornera-n-8', fondo: { xMm: 10, yMm: 10, vertical: false }, estado: 'nuevo' }, ids()));
    let d = p.tableros[0]?.dispositivos.find((x) => x.id === 'n1');
    expect(d).toMatchObject({ rielId: null, modulo: 0, fondo: { xMm: 10, yMm: 10, vertical: false } });

    p = exito(colocarEnFondo(p, 'TG', 'n1', { xMm: 100, yMm: 12, vertical: false }));
    expect(p.tableros[0]?.dispositivos.find((x) => x.id === 'n1')?.fondo).toEqual({ xMm: 100, yMm: 12, vertical: false });
    expect(motivo(colocarEnFondo(p, 'TG', 'n1', { xMm: 100, yMm: 90, vertical: false }))).toMatch(/tapa el riel/);

    p = exito(moverDispositivo(p, 'TG', 'n1', 'riel-1', 6));
    d = p.tableros[0]?.dispositivos.find((x) => x.id === 'n1');
    expect(d).toMatchObject({ rielId: 'riel-1', modulo: 6 });
    expect(d && 'fondo' in d).toBe(false);

    p = exito(colocarEnFondo(p, 'TG', 'n1', { xMm: 10, yMm: 10, vertical: true }));
    expect(p.tableros[0]?.dispositivos.find((x) => x.id === 'n1')).toMatchObject({ rielId: null, modulo: 0, fondo: { vertical: true } });
  });

  it('girar 90°: en el lugar si entra, si no en el primer lugar libre', () => {
    const p = proyecto({ tableros: [base([enFondo('XN', 'bornera-n-8', 4, 4)])] });
    const girada = exito(girarEnFondo(p, 'TG', 'XN'));
    expect(girada.tableros[0]?.dispositivos[0]?.fondo).toEqual({ xMm: 4, yMm: 4, vertical: true });
    // Vertical desde y = 4 llega a 66 y no toca el riel (85): entra en el lugar.
    const vuelta = exito(girarEnFondo(girada, 'TG', 'XN'));
    expect(vuelta.tableros[0]?.dispositivos[0]?.fondo).toEqual({ xMm: 4, yMm: 4, vertical: false });
    expect(motivo(girarEnFondo(proyecto({ tableros: [base()] }), 'TG', 'Q1'))).toMatch(/Solo se giran/);
  });

  it('duplicar una bornera del fondo deja la copia al lado, en el fondo', () => {
    const p = proyecto({ tableros: [base([enFondo('XN', 'bornera-n-8', 4, 4)])] });
    const r = duplicarDispositivos(p, 'TG', ['XN'], 'nuevo', ids());
    const copia = exito(r).tableros[0]?.dispositivos.find((x) => x.id === 'n1');
    expect(copia).toMatchObject({ rielId: null, fondo: { yMm: 4, vertical: false } });
    expect(copia?.fondo?.xMm).toBeGreaterThan(4 + 62);
  });

  it('cambiar el estado o achicar el gabinete no puede dejar borneras superpuestas o fuera', () => {
    const p = proyecto({ tableros: [base([enFondo('XN', 'bornera-n-8', 10, 10, false, 'retirar'), enFondo('YN', 'bornera-n-8', 10, 10)])] });
    expect(motivo(cambiarEstado(p, [{ tipo: 'dispositivo', tableroId: 'TG', id: 'XN' }], 'existente'))).toMatch(/superpuesta/);
    const ancha = proyecto({ tableros: [base([enFondo('XN', 'bornera-n-8', 200, 10)])] });
    expect(motivo(cambiarGabinete(ancha, 'TG', { modulosPorFila: 8 }))).toMatch(/borneras en el fondo/);
  });
});
