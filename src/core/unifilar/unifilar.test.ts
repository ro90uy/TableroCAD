import { describe, expect, it } from 'vitest';
import { circuito, ID_LINEA_GENERAL, proyecto, seccional, tablero } from '../../../tests/helpers/constructores.ts';
import { normaPrueba } from '../../../tests/helpers/normaPrueba.ts';
import { calcularProyecto } from '../calc/proyecto.ts';
import type { Conductor, Dispositivo, Estado, Funcion, Proyecto } from '../model/tipos.ts';
import { moverEnOrden, restablecerOrden } from '../tablero/circuitos.ts';
import { cambiarParam, type ResultadoOperacion } from '../tablero/operaciones.ts';
import { convertirDxf, decodificarDxf, leerDxf } from '../planta/dxf.ts';
import { codificarDxf } from '../planta/dxfSalida.ts';
import { SEPARACION_HOJAS_MM, unifilarADxf } from './dxf.ts';
import { estructuraDistribucion, estructuraTablero, ordenCircuitos, referenciasAparatos } from './estructura.ts';
import { generarUnifilar, textoConductor } from './hojas.ts';

const norma = normaPrueba();
const ap = (id: string, catalogoId: string, modulo: number, params: Record<string, unknown> = {}, estado: Estado = 'nuevo'): Dispositivo => ({
  id,
  catalogoId,
  rielId: 'R1',
  modulo,
  estado,
  params,
});
const cable = (id: string, a: string, ab: string, b: string | { salida: string }, bb: string, funcion: Funcion = 'L1'): Conductor => ({
  id,
  desde: { tipo: 'borne', elementoId: a, borneId: ab },
  hasta: typeof b === 'string' ? { tipo: 'borne', elementoId: b, borneId: bb } : { tipo: 'salida', circuitoId: b.salida },
  funcion,
  estado: 'nuevo',
  seccionMm2: 2.5,
  color: null,
  terminalDesde: 'puntera',
  terminalHasta: 'ninguno',
});

/**
 * TG: IG (general 2P) → ID (diferencial 2P) → Q1 y Q2 (térmicas 1P+N) → C1 y C2.
 * Q3 (térmica) alimenta a TS1. C9 no tiene protección. Q4 queda de reserva.
 */
function proyectoPrueba(): Proyecto {
  return proyecto({
    tableros: [
      tablero({
        id: 'TG',
        rieles: [{ id: 'R1', fila: 0, modulos: 18 }],
        dispositivos: [
          ap('IG', 'general-2p', 0, { in: 40 }),
          ap('ID', 'diferencial-2p', 2, { in: 40, idn: 30, claseDif: 'A' }),
          ap('Q1', 'termica-1pn', 4, { in: 10, curva: 'C', icn: 4500 }),
          ap('Q2', 'termica-1pn', 6, { in: 16, curva: 'C' }, 'existente'),
          ap('Q3', 'termica-1pn', 8, { in: 20, curva: 'C' }),
          ap('Q4', 'termica-1pn', 10, { in: 16, curva: 'C' }),
        ],
        conductores: [
          cable('a', 'IG', '2', 'ID', '1'),
          cable('b', 'IG', '4', 'ID', '3', 'N'),
          ...['Q1', 'Q2', 'Q3', 'Q4'].flatMap((q) => [cable(`${q}f`, 'ID', '2', q, '1'), cable(`${q}n`, 'ID', '4', q, '3', 'N')]),
          cable('s1', 'Q1', '2', { salida: 'C1' }, ''),
          cable('s2', 'Q2', '2', { salida: 'C2' }, ''),
        ],
      }),
      seccional('TS1', { desde: 'TG', dispositivoId: 'Q3', circuitoId: 'F1' }, { nombre: 'TS1 Cocina' }),
    ],
    circuitos: [
      circuito({ id: 'C2', tableroId: 'TG', nombre: 'Tomas & enchufes', tipo: 'tomacorrientes', potenciaW: 2000, estado: 'existente' }),
      circuito({ id: 'C1', tableroId: 'TG', nombre: 'Luces', tipo: 'iluminacion', potenciaW: 800 }),
      circuito({ id: 'C9', tableroId: 'TG', nombre: 'Patio' }),
      circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1', nombre: 'Alimentador TS1' }),
      circuito({ id: 'C5', tableroId: 'TS1', nombre: 'Horno', potenciaW: 2500 }),
    ],
    lineaGeneral: { longitud: { modo: 'manual', m: 6 } },
  });
}

describe('estructura del unifilar', () => {
  const p = proyectoPrueba();
  const res = calcularProyecto(p, norma);

  it('referencias en orden físico: IG, ID1, Q1…', () => {
    const tg = p.tableros[0];
    if (!tg) throw new Error();
    expect([...referenciasAparatos(tg).entries()]).toEqual([
      ['IG', 'IG'],
      ['ID', 'ID1'],
      ['Q1', 'Q1'],
      ['Q2', 'Q2'],
      ['Q3', 'Q3'],
      ['Q4', 'Q4'],
    ]);
  });

  it('el árbol sale del cableado: general → diferencial → térmicas → circuitos', () => {
    const e = estructuraTablero(p, 'TG', res);
    if (!e) throw new Error();
    expect(e.raices.map((a) => a.ref)).toEqual(['IG']);
    const id = e.raices[0]?.hijos[0];
    expect(id?.ref).toBe('ID1');
    expect(id?.hijos.map((h) => [h.ref, h.salidas.map((s) => s.nombre)])).toEqual([
      ['Q1', ['Luces']],
      ['Q2', ['Tomas & enchufes']],
      ['Q3', ['Alimentador TS1']],
      ['Q4', []],
    ]);
    expect(id?.hijos[2]?.salidas[0]?.alimenta).toEqual({ tableroId: 'TS1', nombre: 'TS1 Cocina' });
    expect(e.sinProteccion.map((s) => s.nombre)).toEqual(['Patio']);
    // Numeración de izquierda a derecha, la misma de la tabla de circuitos.
    expect(e.salidas.map((s) => `C${s.numero} ${s.nombre}`)).toEqual(['C1 Luces', 'C2 Tomas & enchufes', 'C3 Alimentador TS1', 'C4 Patio']);
    expect(ordenCircuitos(p, 'TG', res)).toEqual(['C1', 'C2', 'F1', 'C9']);
    expect(e.origen).toMatchObject({ tipo: 'icp', linea: { circuitoId: ID_LINEA_GENERAL } });
    expect(e.estados).toEqual(['existente', 'nuevo']);
  });

  it('un seccional indica de qué tablero y salida viene', () => {
    expect(estructuraTablero(p, 'TS1', res)?.origen).toMatchObject({ tipo: 'alimentado', desdeNombre: 'TG', ref: 'Q3', alimentador: { circuitoId: 'F1' } });
    const d = estructuraDistribucion(p, res);
    expect(d.raiz?.nombre).toBe('TG');
    expect(d.raiz?.hijos.map((h) => [h.nombre, h.refSalida])).toEqual([['TS1 Cocina', 'Q3']]);
  });
});

describe('orden de los circuitos a mano', () => {
  const exito = (r: ResultadoOperacion): Proyecto => {
    if (!r.ok) throw new Error(r.motivo);
    return r.proyecto;
  };
  /** Sube o baja un circuito desde el orden que se ve, como la tabla. */
  const mover = (p: Proyecto, id: string, delta: -1 | 1) => exito(moverEnOrden(p, id, delta, ordenCircuitos(p, 'TG', calcularProyecto(p, norma))));
  const numeracion = (p: Proyecto) => estructuraTablero(p, 'TG', calcularProyecto(p, norma))?.salidas.map((s) => `C${s.numero} ${s.nombre}`);

  it('subir un circuito cambia la numeración en el unifilar, el cuadro de cargas y la tabla', () => {
    let p = proyectoPrueba();
    // Patio (C4, sin protección) pasa a ser el primero.
    for (let i = 0; i < 3; i++) p = mover(p, 'C9', -1);
    expect(p.tableros.find((t) => t.id === 'TG')?.ordenManual).toEqual(['C9', 'C1', 'C2', 'F1']);
    expect(numeracion(p)).toEqual(['C1 Patio', 'C2 Luces', 'C3 Tomas & enchufes', 'C4 Alimentador TS1']);
    expect(ordenCircuitos(p, 'TG', calcularProyecto(p, norma))).toEqual(['C9', 'C1', 'C2', 'F1']);
  });

  it('en el dibujo, las térmicas hermanas van según su primer circuito', () => {
    const p = mover(proyectoPrueba(), 'C2', -1);
    const e = estructuraTablero(p, 'TG', calcularProyecto(p, norma));
    expect(e?.raices[0]?.hijos[0]?.hijos.map((h) => [h.ref, h.salidas.map((s) => `C${s.numero}`)])).toEqual([
      ['Q2', ['C1']],
      ['Q1', ['C2']],
      ['Q3', ['C3']],
      ['Q4', []],
    ]);
    // Las referencias de los aparatos siguen siendo las del riel.
    expect(e?.raices[0]?.hijos[0]?.hijos.map((h) => h.dispositivoId)).toEqual(['Q2', 'Q1', 'Q3', 'Q4']);
  });

  it('en los extremos no cambia nada; la línea general y los circuitos que no existen no se mueven', () => {
    const p = proyectoPrueba();
    const res = calcularProyecto(p, norma);
    const orden = ordenCircuitos(p, 'TG', res);
    const r = moverEnOrden(p, 'C1', -1, orden);
    expect(r.ok && r.proyecto).toBe(p);
    expect(r.ok && r.proyecto.tableros[0]?.ordenManual).toBeUndefined();
    expect(moverEnOrden(p, ID_LINEA_GENERAL, 1, orden)).toMatchObject({ ok: false, motivo: expect.stringMatching(/línea general/) });
    expect(moverEnOrden(p, 'X', 1, orden)).toMatchObject({ ok: false, motivo: expect.stringMatching(/no existe/) });
  });

  it('ignora ids viejos o repetidos y agrega al final, en orden del riel, los circuitos nuevos', () => {
    const p = proyectoPrueba();
    p.tableros = p.tableros.map((t) => (t.id === 'TG' ? { ...t, ordenManual: ['borrado', 'F1', 'F1', 'C5'] } : t));
    expect(numeracion(p)).toEqual(['C1 Alimentador TS1', 'C2 Luces', 'C3 Tomas & enchufes', 'C4 Patio']);
  });

  it('se puede volver al orden del riel', () => {
    const p = exito(restablecerOrden(mover(proyectoPrueba(), 'C9', -1), 'TG'));
    expect(p.tableros.find((t) => t.id === 'TG')).not.toHaveProperty('ordenManual');
    expect(numeracion(p)).toEqual(['C1 Luces', 'C2 Tomas & enchufes', 'C3 Alimentador TS1', 'C4 Patio']);
  });
});

describe('hojas SVG', () => {
  const p = proyectoPrueba();
  const res = calcularProyecto(p, norma);
  const hojas = generarUnifilar(p, res, { formato: 'A3', letrasEstado: false });

  it('una hoja de distribución y una por tablero, en A3 con rótulo', () => {
    expect(hojas.map((h) => [h.id, h.titulo])).toEqual([
      ['distribucion', 'Esquema general de distribución'],
      ['tablero:TG', 'Unifilar TG'],
      ['tablero:TS1', 'Unifilar TS1 Cocina'],
    ]);
    for (const h of hojas) {
      expect(h.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm"')).toBe(true);
      expect(h.svg.endsWith('</svg>')).toBe(true);
      expect(h.svg).toContain('>Prueba</text>');
    }
    expect(hojas[1]?.svg).toContain('>2 de 3</text>');
  });

  it('muestra protección, sección, caída y el cuadro de cargas; escapa los textos', () => {
    const svg = hojas[1]?.svg ?? '';
    expect(svg).toContain('>C10</text>'); // Q1: curva C, 10 A
    expect(svg).toContain('>4,5 kA</text>');
    expect(svg).toContain('>40 A 30 mA A</text>');
    expect(svg).toContain('Tomas &amp; enchufes');
    expect(svg).toContain('>sigue en hoja 3</text>');
    expect(svg).toContain('Cuadro de cargas · TG');
    expect(svg).toContain('>Línea general</text>');
    expect(svg).toContain('>Reserva</text>');
    expect(svg).toContain('>Sin protección</text>');
    // Sin caracteres fuera de WinAnsi (el PDF usa las fuentes estándar).
    expect(svg).not.toMatch(/[ΔφΦ→≤√]/);
  });

  it('cada estado con su estilo y la leyenda de los estados presentes', () => {
    const svg = hojas[1]?.svg ?? '';
    expect(svg).toContain('stroke="#808080" stroke-width="0.18"'); // existente: gris fino y discontinuo
    expect(svg).toContain('stroke-dasharray="3 1.5"');
    expect(svg).toContain('>Existente</text>');
    expect(svg).toContain('>Nuevo</text>');
    expect(svg).not.toContain('>A retirar</text>');
    const conLetras = generarUnifilar(p, res, { formato: 'A4', letrasEstado: true })[1]?.svg ?? '';
    expect(conLetras).toContain('width="297mm" height="210mm"');
    expect(conLetras).toContain('>Existente (E)</text>');
  });

  it('al cambiar la térmica en el 3D, el unifilar se actualiza solo', () => {
    const r: ResultadoOperacion = cambiarParam(p, 'TG', 'Q1', 'in', 16);
    if (!r.ok) throw new Error(r.motivo);
    const otra = generarUnifilar(r.proyecto, calcularProyecto(r.proyecto, norma), { formato: 'A3', letrasEstado: false })[1]?.svg ?? '';
    expect(otra).toContain('>C16</text>');
    expect(otra).not.toContain('>C10</text>');
  });

  it('formato del conductor: fases, neutro y PE', () => {
    const r = { seccion: 2.5, seccionNeutro: 2.5, seccionPE: 2.5 } as Parameters<typeof textoConductor>[1];
    expect(textoConductor(['L1'], r)).toBe('2×2,5+T2,5');
    expect(textoConductor(['L1', 'L2', 'L3'], { ...r, seccion: 10, seccionNeutro: 6, seccionPE: 10 } as typeof r)).toBe('3×10+N6+T10');
    expect(textoConductor(['L1', 'L2'], { ...r, seccionNeutro: null, seccionPE: null } as typeof r)).toBe('2×2,5');
    expect(textoConductor(['L1'], undefined)).toBe('—');
  });
});

describe('unifilar en DXF', () => {
  const p = proyectoPrueba();
  const res = calcularProyecto(p, norma);
  const hojas = generarUnifilar(p, res, { formato: 'A3', letrasEstado: false });
  const dxf = unifilarADxf(hojas);
  const conv = convertirDxf(leerDxf(decodificarDxf(codificarDxf(dxf))));

  it('es un DXF R12 en mm que el importador vuelve a leer', () => {
    expect(dxf.startsWith('0\r\nSECTION\r\n2\r\nHEADER\r\n9\r\n$ACADVER\r\n1\r\nAC1009\r\n')).toBe(true);
    expect(dxf.endsWith('0\r\nENDSEC\r\n0\r\nEOF\r\n')).toBe(true);
    expect(conv.unidadDeclarada).toBe('mm');
    expect(conv.entidades.length).toBeGreaterThan(100);
  });

  it('las hojas van una al lado de la otra, a escala 1:1, con la Y hacia arriba', () => {
    expect(hojas.length).toBe(3);
    const xs = conv.entidades.flatMap((e) => (e.tipo === 'linea' ? [e.a[0], e.b[0]] : e.tipo === 'polilinea' ? e.puntos.map((q) => q[0]) : []));
    const ys = conv.entidades.flatMap((e) => (e.tipo === 'linea' ? [e.a[1], e.b[1]] : e.tipo === 'polilinea' ? e.puntos.map((q) => q[1]) : []));
    // El marco de cada hoja A3 (10 mm de margen): la última empieza después de dos hojas y dos separaciones.
    expect(Math.min(...xs)).toBeCloseTo(10, 6);
    expect(Math.max(...xs)).toBeCloseTo(3 * 420 + 2 * SEPARACION_HOJAS_MM - 10, 6);
    expect(Math.min(...ys)).toBeCloseTo(10, 6);
    expect(Math.max(...ys)).toBeCloseTo(297 - 10, 6);
  });

  it('textos con su contenido (con &, tildes y alineación) y capas por trazo', () => {
    const textos = conv.entidades.filter((e) => e.tipo === 'texto').map((e) => e.texto);
    expect(textos).toEqual(expect.arrayContaining(['Unifilar TG', 'C1 Luces']));
    expect(textos.some((t) => t.includes('Tomas & enchufes'))).toBe(true);
    const capas = conv.capas.map((c) => c.nombre);
    expect(capas).toEqual(expect.arrayContaining(['UNIF-LINEAS', 'UNIF-TEXTOS', 'UNIF-EXISTENTE', 'UNIF-ENVOLVENTE']));
    // Q2 y su circuito son existentes: van en su capa, gris y discontinua.
    expect(conv.entidades.some((e) => e.capaNombre === 'UNIF-EXISTENTE' && e.tipo === 'linea')).toBe(true);
    expect(dxf).toMatch(/2\r\nUNIF-EXISTENTE\r\n70\r\n0\r\n62\r\n\d+\r\n6\r\nTC_GUION\d+\r\n/);
    // El fondo blanco de la hoja no se dibuja: no hay un rectángulo del tamaño de la hoja.
    expect(conv.entidades.some((e) => e.tipo === 'polilinea' && e.puntos.some((q) => Math.abs(q[0]) < 1e-9 && Math.abs(q[1]) < 1e-9))).toBe(false);
  });
});

