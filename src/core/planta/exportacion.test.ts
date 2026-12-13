import { describe, expect, it } from 'vitest';
import { circuito, proyecto, tablero } from '../../../tests/helpers/constructores.ts';
import type { Proyecto } from '../model/tipos.ts';
import type { ResultadoOperacion } from '../tablero/operaciones.ts';
import { convertirDxf, decodificarDxf, leerDxf } from './dxf.ts';
import { aciDe, codificarDxf, nombreCapaDxf, plantaADxf } from './dxfSalida.ts';
import { agregarSimbolo, agregarTrazado, referenciasCircuitos } from './electrico.ts';
import { escalaQueEntra, generarHojaPlanta } from './hojaPlanta.ts';
import { agregarEntidades, asegurarCapaDibujo } from './operaciones.ts';

function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
}

/** Casa de 10 × 8 m con un TG, una luz nueva con su trazado y una toma a retirar. */
function casa(): Proyecto {
  let p = proyecto({
    tableros: [tablero({ id: 'TG' })],
    circuitos: [circuito({ id: 'C1', tableroId: 'TG', nombre: 'Luces baño', tipo: 'iluminacion' }), circuito({ id: 'C2', tableroId: 'TG', nombre: 'Tomas', estado: 'retirar' })],
  });
  p = exito(asegurarCapaDibujo(p, () => 'K'));
  p = exito(agregarEntidades(p, [{ capaId: 'K', tipo: 'polilinea', puntos: [[0, 0], [10, 0], [10, 8], [0, 8]], cerrada: true }, { capaId: 'K', tipo: 'texto', pos: [1, 7], texto: 'Baño', altura: 0.2, rotacion: 0 }]));
  p = exito(agregarSimbolo(p, { tipo: 'tablero', pos: [1, 1], rot: 0, estado: 'nuevo', tableroId: 'TG' }));
  p = exito(agregarSimbolo(p, { tipo: 'luz', pos: [5, 6], rot: 0, estado: 'nuevo', circuitoId: 'C1' }));
  p = exito(agregarSimbolo(p, { tipo: 'toma', pos: [9, 2], rot: Math.PI / 2, estado: 'retirar', circuitoId: 'C2' }));
  p = exito(agregarTrazado(p, { circuitoId: 'C1', puntos: [[1, 1], [1, 6], [5, 6]], estado: 'nuevo' }));
  return p;
}

describe('DXF de la planta', () => {
  it('lo vuelve a leer el importador: capas por circuito y estado, bloques de símbolos y textos', () => {
    const p = casa();
    const refs = referenciasCircuitos(p, null);
    const dxf = plantaADxf(p, refs);
    expect(dxf.startsWith('0\r\nSECTION\r\n2\r\nHEADER\r\n9\r\n$ACADVER\r\n1\r\nAC1009\r\n')).toBe(true);
    expect(dxf.endsWith('0\r\nENDSEC\r\n0\r\nEOF\r\n')).toBe(true);

    const conv = convertirDxf(leerDxf(decodificarDxf(codificarDxf(dxf))));
    expect(conv.unidadDeclarada).toBe('m');
    const capas = conv.capas.map((c) => c.nombre);
    expect(capas).toEqual(expect.arrayContaining(['DIBUJO', 'C1-NUEVO', 'C2-RETIRAR', 'TABLEROS-NUEVO']));
    const de = (capa: string) => conv.entidades.filter((e) => e.capaNombre === capa);
    // El trazado: una polilínea abierta de 3 puntos.
    expect(de('C1-NUEVO').some((e) => e.tipo === 'polilinea' && e.puntos.length === 3 && !e.cerrada)).toBe(true);
    // La luz (bloque TC_LUZ: un círculo y dos líneas) y su rótulo.
    expect(de('C1-NUEVO').some((e) => e.tipo === 'circulo' && Math.abs(e.centro[0] - 5) < 1e-6 && Math.abs(e.centro[1] - 6) < 1e-6)).toBe(true);
    expect(de('C1-NUEVO').some((e) => e.tipo === 'texto' && e.texto === 'C1')).toBe(true);
    // Lo que se retira lleva cruces; el texto con tilde y eñe llega bien.
    expect(de('C2-RETIRAR').filter((e) => e.tipo === 'linea').length).toBeGreaterThanOrEqual(2);
    expect(de('DIBUJO').some((e) => e.tipo === 'texto' && e.texto === 'Baño')).toBe(true);
    // El nuevo con el color del circuito; lo que se retira en rojo.
    expect(conv.capas.find((c) => c.nombre === 'C2-RETIRAR')?.color).toBe('#ff0000');
  });

  it('nombres de capa, colores y codificación', () => {
    expect(nombreCapaDxf('Tomas de la cocina (planta baja)')).toBe('TOMAS_DE_LA_COCINA_PLANTA_BAJA');
    expect(nombreCapaDxf('Ñandú · baño')).toBe('NANDU_BANO');
    expect(aciDe('#d62828')).toBe(1);
    expect(aciDe('#0a14e6')).toBe(5);
    expect(aciDe('#202020')).toBe(7);
    expect([...codificarDxf('ñ€✓')]).toEqual([0xf1, 0x80, ...[...'\\U+2713'].map((c) => c.charCodeAt(0))]);
  });
});

describe('hoja a escala', () => {
  it('elige la escala más grande en la que entra y dibuja referencias y rótulo', () => {
    const p = casa();
    // 10 × 8 m: a 1:25 son 400 × 320 mm (no entra en A3); a 1:50, 200 × 160 mm.
    expect(escalaQueEntra(p, 'A3')).toBe(50);
    expect(escalaQueEntra(p, 'A4')).toBe(75);
    const h = generarHojaPlanta(p, referenciasCircuitos(p, null), null, { formato: 'A3', escala: 50 });
    expect(h.anchoMm).toBe(420);
    expect(h.svg).toContain('Escala 1:50');
    expect(h.svg).toContain('Planta: instalación eléctrica · escala 1:50');
    expect(h.svg).toContain('C1 Luces baño');
    expect(h.svg).toContain('Punto de luz');
    // El trazado de 9 m a 1:50 mide 180 mm en el papel: (1,1)→(1,6)→(5,6) son 100 + 80 mm.
    const m = /<polyline points="([^"]+)"/.exec(h.svg);
    const pts = (m?.[1] ?? '').split(' ').map((x) => x.split(',').map(Number));
    const largo = pts.reduce((s, q, i) => (i === 0 ? 0 : s + Math.hypot((q[0] as number) - (pts[i - 1]?.[0] as number), (q[1] as number) - (pts[i - 1]?.[1] as number))), 0);
    expect(largo).toBeCloseTo(180, 1);
  });
});
