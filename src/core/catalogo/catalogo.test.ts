import { describe, expect, it } from 'vitest';
import { normaPrueba } from '../../../tests/helpers/normaPrueba.ts';
import { dispositivo } from '../../../tests/helpers/constructores.ts';
import { NORMA_UTE } from '../norma/ute.ts';
import { cargarCatalogo, generarBornes } from './cargar.ts';
import {
  CATALOGO,
  colorPuntera,
  CONSULTA_CATALOGO,
  hexDeColor,
  itemAparato,
  itemPeine,
  itemGabinete,
  opcionesParam,
  paramsPorDefecto,
  problemasParams,
  rotuloFrente,
} from './catalogo.ts';
import { geometriaGabinete, posicionAparato } from './gabinete.ts';

describe('catálogo de src/data/catalogo', () => {
  it('trae las variantes de la Fase 2', () => {
    const ids = [...CATALOGO.aparatos.keys()];
    expect(ids).toEqual(
      expect.arrayContaining([
        'termica-1p',
        'termica-1pn',
        'termica-2p',
        'termica-3p',
        'termica-4p',
        'diferencial-2p',
        'diferencial-4p',
        'general-2p',
        'general-4p',
      ]),
    );
  });

  it('cada aparato de maniobra ocupa un módulo por polo y une el borne de arriba con el de abajo', () => {
    for (const item of CATALOGO.aparatos.values()) {
      // Las borneras pueden ser más angostas que sus módulos de riel, nunca más anchas.
      expect(item.dimMm.ancho, item.id).toBeLessThanOrEqual(18 * item.modulos);
      if (!['termica', 'diferencial', 'general'].includes(item.tipo)) continue;
      expect(item.dimMm.ancho, item.id).toBeCloseTo(17.5 * item.modulos, 6);
      expect(item.polos.length, item.id).toBe(item.modulos);
      expect(item.bornes, item.id).toHaveLength(2 * item.polos.length);
      expect(item.pasos, item.id).toHaveLength(item.polos.length);
    }
  });

  it('las borneras unen internamente los bornes de cada polo', () => {
    const dist = itemAparato('bornera-dist-4p');
    expect(dist?.polos).toEqual(['L1', 'L2', 'L3', 'N']);
    expect(dist?.puentes).toHaveLength(4);
    expect(dist?.puentes[0]).toEqual(['1E', '1S1', '1S2', '1S3', '1S4', '1S5', '1S6']);
    // Barras escalonadas: cada polo más arriba y más atrás.
    const entradas = ['1E', '2E', '3E', '4E'].map((id) => dist?.bornes.find((b) => b.id === id)?.posMm);
    expect(entradas.map((p) => p?.[1])).toEqual([12, 24, 36, 48]);
    expect(entradas.map((p) => p?.[2])).toEqual([42, 36, 30, 24]);
    expect(dist?.montajeFondo).toBe(true);
    // Mitad de abajo por abajo, mitad de arriba por arriba.
    expect(['1E', '2S3', '3E', '4S6'].map((id) => dist?.bornes.find((b) => b.id === id)?.lado)).toEqual(['inferior', 'inferior', 'superior', 'superior']);
    expect(itemAparato('termica-1p')?.montajeFondo).toBe(false);
    expect(dist?.bornes.find((b) => b.id === '1E')?.seccionMaxMm2).toBe(35);
    const n = itemAparato('bornera-n-8');
    expect(n?.bornes.map((b) => b.id)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8']);
    expect(n?.puentes).toEqual([n?.bornes.map((b) => b.id)]);
    expect(n?.bornes.every((b) => b.polo === 'N')).toBe(true);
  });

  it('peines, paleta, punteras y secciones de cable', () => {
    expect(itemPeine('peine-3p-pin')?.polos).toEqual(['L1', 'L2', 'L3']);
    expect(hexDeColor('celeste').hex).toMatch(/^#/);
    expect(hexDeColor(null).hex).toBe(CATALOGO.paleta.sinDato);
    expect(colorPuntera(2.5)).toBe('azul');
    expect(colorPuntera(2)).toBeNull(); // 2 mm²: color sin definir
    expect(CATALOGO.seccionesCableMm2).toEqual([1.5, 2, 2.5, 4, 6, 10, 16, 25]);
  });

  it('los colores de los cables de la norma existen en la paleta', () => {
    const c = NORMA_UTE.norma?.coloresConductores;
    const claves = [
      ...Object.values(c?.fases ?? {}),
      c?.neutro ?? null,
      ...Object.values(c?.proteccion ?? {}),
      ...(c?.admitidosEnPE ?? []),
      ...(c?.prohibidosEnFase.siempre ?? []),
      ...(c?.prohibidosEnFase.conNeutro ?? []),
    ];
    expect(claves.length).toBeGreaterThan(8);
    for (const k of claves) if (k !== null) expect(CATALOGO.paleta.colores.has(k), k).toBe(true);
  });

  it('el núcleo de cálculo reconoce el tipo de cada ítem', () => {
    expect(CONSULTA_CATALOGO('general-4p')).toEqual({ tipo: 'general' });
    expect(CONSULTA_CATALOGO('no-existe')).toBeUndefined();
  });

  it('rechaza ítems mal formados juntando los problemas', () => {
    expect(() =>
      cargarCatalogo({
        aparatos: { items: [{ id: 'x', tipo: 'fusible', modulos: 0, polos: [], params: {} }] },
        gabinetes: { items: [] },
        peines: { items: [] },
        colores: { colores: {}, sinDato: '#ff00ff' },
        punteras: { esquemas: { DIN46228: { '1.5': 'violeta-chillon' } } },
        conductores: { seccionesMm2: [] },
      }),
    ).toThrow(/tipo[\s\S]*modulos[\s\S]*polos[\s\S]*gabinetes\.json[\s\S]*violeta-chillon[\s\S]*seccionesMm2/);
  });
});

describe('bornes generados', () => {
  it('numera impares arriba y pares abajo, sobre el hombro', () => {
    const b = generarBornes({ polos: ['L', 'N'], dimMm: { ancho: 35, alto: 85, prof: 72, altoFrente: 45, profHombro: 44 } }, 25);
    expect(b.map((x) => `${x.id}${x.polo}${x.lado[0]}`)).toEqual(['1Ls', '2Li', '3Ns', '4Ni']);
    expect(b[0]?.posMm).toEqual([8.75, 78, 44]);
    expect(b[3]?.posMm).toEqual([26.25, 7, 44]);
  });
});

describe('parámetros', () => {
  const termica = itemAparato('termica-1p');
  const diferencial = itemAparato('diferencial-2p');
  if (!termica || !diferencial) throw new Error('catálogo incompleto');

  it('lo que viene de la norma arranca sin elegir; lo del catálogo, con su defecto', () => {
    expect(paramsPorDefecto(termica)).toEqual({ in: null, curva: null, icn: 4500 });
    expect(paramsPorDefecto(diferencial)).toEqual({ in: null, idn: null, claseDif: null });
  });

  it('las opciones de In y de curva salen de la norma; sin norma se cargan a mano', () => {
    const pIn = termica.params['in'];
    const pCurva = termica.params['curva'];
    if (!pIn || !pCurva) throw new Error('falta in o curva');
    // Norma real: lista de la IEC 60898-1 que eligió Rodrigo (no está en el RBT).
    expect(opcionesParam(pIn, NORMA_UTE.norma)).toEqual([6, 10, 16, 20, 25, 32, 40, 50, 63]);
    expect(opcionesParam(pCurva, NORMA_UTE.norma)).toEqual(['B', 'C', 'D']);
    expect(opcionesParam(pIn, normaPrueba())).toEqual([6, 10, 16, 20, 25, 32, 40, 50, 63]);
    expect(opcionesParam(pIn, null)).toBeNull();
  });

  it('valida los valores contra el esquema', () => {
    const d = dispositivo('Q1', 'termica-1p', { in: 13, curva: 'C', icn: 1234, otro: 1 });
    expect(problemasParams(d, termica, normaPrueba())).toEqual([
      '"otro" no es un parámetro de Interruptor termomagnético 1P.',
      'In: 13 no está entre las opciones.',
      'Poder de corte: 1234 no está entre las opciones.',
    ]);
    // Sin lista de norma, In se carga a mano y tiene que ser un número > 0.
    expect(problemasParams(dispositivo('Q1', 'termica-1p', { in: -2, curva: 'C' }), termica, null)).toEqual([
      'In tiene que ser un número mayor que 0.',
    ]);
  });

  it('rotula el frente con lo que hay y "?" en lo que falta', () => {
    expect(rotuloFrente(dispositivo('Q', 'termica-1p', { in: 16, curva: 'C' }), termica)).toBe('C16');
    expect(rotuloFrente(dispositivo('Q', 'termica-1p', { in: null, curva: null }), termica)).toBe('??');
    expect(rotuloFrente(dispositivo('D', 'diferencial-2p', { in: 40, idn: 30 }), diferencial)).toBe('40 A · 30 mA');
  });
});

describe('geometría del gabinete', () => {
  const item = itemGabinete(undefined);

  it('calcula las medidas desde filas y módulos, con las filas centradas', () => {
    const geo = geometriaGabinete({ filas: 2, modulosPorFila: 12, montaje: 'embutir', dimMm: null }, item);
    expect(geo.automatico).toBe(true);
    expect(geo.ancho).toBe(12 * 18 + 2 * 30);
    expect(geo.alto).toBe(2 * 125 + 2 * 40);
    expect(geo.prof).toBe(95);
    // Alto 330: fila de arriba centrada a 330 − 40 − 62,5 = 227,5; la de abajo, 125 más abajo.
    expect(geo.yFilas).toEqual([227.5, 102.5]);
    expect(geo.xModulo0).toBe(30);
  });

  it('respeta las medidas cargadas a mano', () => {
    const geo = geometriaGabinete({ filas: 1, modulosPorFila: 12, montaje: 'exterior', dimMm: { ancho: 400, alto: 300, prof: 120 } }, item);
    expect([geo.ancho, geo.alto, geo.prof, geo.automatico]).toEqual([400, 300, 120, false]);
    expect(geo.xModulo0).toBe((400 - 216) / 2);
  });

  it('centra el aparato en sus módulos y lo apoya sobre el riel', () => {
    const geo = geometriaGabinete({ filas: 1, modulosPorFila: 12, montaje: 'embutir', dimMm: null }, item);
    const ap = itemAparato('termica-2p');
    if (!ap) throw new Error('falta');
    const [x, y, z] = posicionAparato(geo, 0, 3, ap);
    expect(x).toBeCloseTo(30 + 3 * 18 + (36 - 35) / 2, 6);
    expect(y).toBeCloseTo((geo.yFilas[0] ?? 0) - 85 / 2, 6);
    expect(z).toBe(12 + 7.5);
  });
});
