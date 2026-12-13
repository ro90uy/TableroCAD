/**
 * Aceptación de la Fase 7: un proyecto completo de vivienda de punta a punta,
 * con las mismas operaciones que usa la interfaz y la norma real de la app:
 * tablero en 3D (aparatos, peine, cableado y entrada), circuitos y su
 * protección, planta (muros, símbolos y recorridos), cálculo, unifilar,
 * planta a escala, DXF, lista de materiales, memoria y el archivo .tablero.
 */
import { describe, expect, it } from 'vitest';
import { listaMateriales } from '../../src/core/bom/materiales.ts';
import { calcularProyecto } from '../../src/core/calc/proyecto.ts';
import { deserializarProyecto, serializarProyecto } from '../../src/core/io/serializacion.ts';
import { generarMemoria } from '../../src/core/memoria/memoria.ts';
import { crearProyectoVacio } from '../../src/core/model/fabricas.ts';
import type { Funcion, Proyecto, Punto2 } from '../../src/core/model/tipos.ts';
import { NORMA_UTE } from '../../src/core/norma/ute.ts';
import { convertirDxf, decodificarDxf, leerDxf } from '../../src/core/planta/dxf.ts';
import { codificarDxf, plantaADxf } from '../../src/core/planta/dxfSalida.ts';
import { agregarSimbolo, agregarTrazado, referenciasCircuitos } from '../../src/core/planta/electrico.ts';
import { escalaQueEntra, generarHojaPlanta } from '../../src/core/planta/hojaPlanta.ts';
import { agregarEntidades, asegurarCapaDibujo } from '../../src/core/planta/operaciones.ts';
import { agregarConductor, agregarEntrada, agregarPeine, cambiarSuministro } from '../../src/core/tablero/cableado.ts';
import { agregarCircuito, asignarProteccion, cambiarCircuito } from '../../src/core/tablero/circuitos.ts';
import { agregarDispositivo, agregarEnFondo, cambiarParam, type ResultadoOperacion } from '../../src/core/tablero/operaciones.ts';
import { validarTablero } from '../../src/core/topologia/validaciones.ts';
import { generarUnifilar } from '../../src/core/unifilar/hojas.ts';

function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
}

function vivienda(): Proyecto {
  let n = 0;
  const id = () => `x${++n}`;
  let p = crearProyectoVacio({ tipoProyecto: 'obra_nueva', nombre: 'Vivienda Gómez', suministro: 'monofasico', esquemaTierra: 'TT', destino: 'vivienda', generarId: id, fecha: new Date(2026, 11, 12) });
  p = exito(cambiarSuministro(p, { inIcpA: 32, potenciaContratadaKW: 6.6 }));
  const tg = p.tableros[0]!;
  const riel = tg.rieles[0]!.id;
  const fase = p.suministro.fasesMonofasico[0] as Funcion;

  // Tablero: general, protector de sobretensiones, diferencial, tres térmicas y bornera de tierra.
  const poner = (dispId: string, catalogoId: string, modulo: number, params: Record<string, unknown>) => {
    p = exito(agregarDispositivo(p, { tableroId: tg.id, catalogoId, rielId: riel, modulo, estado: 'nuevo' }, () => dispId));
    for (const [k, v] of Object.entries(params)) p = exito(cambiarParam(p, tg.id, dispId, k, v));
  };
  poner('IG', 'general-2p', 0, { in: 32 });
  poner('DPS', 'dps-1pn', 2, { imaxKa: 40 });
  poner('ID', 'diferencial-2p', 4, { in: 40, idn: 30, claseDif: 'A' });
  poner('Q1', 'termica-1pn', 6, { in: 10, curva: 'C' });
  poner('Q2', 'termica-1pn', 8, { in: 16, curva: 'C' });
  poner('Q3', 'termica-1pn', 10, { in: 20, curva: 'C' });
  p = exito(agregarEnFondo(p, { tableroId: tg.id, catalogoId: 'bornera-pe-8', fondo: { xMm: 40, yMm: 12, vertical: false }, estado: 'nuevo' }, () => 'PE'));

  // Cableado: entrada a la general, general al diferencial y al DPS, peine del diferencial a las térmicas.
  const cable = (f: Funcion, s = 6) => ({ funcion: f, seccionMm2: s, terminalDesde: 'puntera' as const, terminalHasta: 'puntera' as const, estado: 'nuevo' as const });
  const b = (elementoId: string, borneId: string) => ({ tipo: 'borne' as const, elementoId, borneId });
  p = exito(agregarEntrada(p, tg.id, { elementoId: 'IG', borneId: '1' }, cable(fase, 10)));
  p = exito(agregarEntrada(p, tg.id, { elementoId: 'IG', borneId: '3' }, cable('N', 10)));
  p = exito(agregarConductor(p, tg.id, b('IG', '2'), b('ID', '1'), cable(fase)));
  p = exito(agregarConductor(p, tg.id, b('IG', '4'), b('ID', '3'), cable('N')));
  p = exito(agregarConductor(p, tg.id, b('IG', '2'), b('DPS', '1'), cable(fase)));
  p = exito(agregarConductor(p, tg.id, b('IG', '4'), b('DPS', '3'), cable('N')));
  p = exito(agregarConductor(p, tg.id, b('DPS', 'PE'), b('PE', 'T1'), cable('PE')));
  p = exito(agregarConductor(p, tg.id, b('ID', '2'), b('Q1', '1'), cable(fase)));
  p = exito(agregarConductor(p, tg.id, b('ID', '4'), b('Q1', '3'), cable('N')));
  p = exito(agregarPeine(p, tg.id, { catalogoId: 'peine-2p-horquilla', rielId: riel, modulo: 6, largoModulos: 6, lado: 'superior', seccionEquivalenteMm2: 10, estado: 'nuevo' }));

  // Circuitos con sus datos y su protección (cablea la salida desde la térmica).
  const datos = { cosPhi: 1, factorDemanda: 1, metodoInstalacion: 'conducto', aislacion: 'PVC' as const, tempAmbienteC: 25, agrupamiento: 1 };
  const circuitos: [string, 'iluminacion' | 'tomacorrientes' | 'uso_especifico', number, string, number][] = [
    ['C1', 'iluminacion', 900, 'Q1', 1.5],
    ['C2', 'tomacorrientes', 2200, 'Q2', 2.5],
    ['C3', 'uso_especifico', 3000, 'Q3', 4],
  ];
  for (const [cid, tipo, w, q, s] of circuitos) {
    p = exito(agregarCircuito(p, tg.id, 'nuevo', {}, () => cid));
    p = exito(cambiarCircuito(p, cid, { nombre: { C1: 'Luces', C2: 'Tomas', C3: 'Calefón' }[cid] as string, tipo, potenciaW: w, ...datos }));
    p = exito(asignarProteccion(p, cid, q, s, 'nuevo'));
  }
  const lg = p.circuitos.find((c) => c.tipo === 'linea_general')!;
  p = exito(cambiarCircuito(p, lg.id, { ...datos, longitud: { modo: 'manual', m: 6 } }));

  // Planta: muros de una casa de 9 × 7 m, el tablero, bocas y recorridos.
  p = exito(asegurarCapaDibujo(p, () => 'K'));
  const muros: [Punto2, Punto2][] = [[[0, 0], [9, 0]], [[9, 0], [9, 7]], [[9, 7], [0, 7]], [[0, 7], [0, 0]], [[4.5, 0], [4.5, 7]]];
  p = exito(agregarEntidades(p, muros.map(([a, bb]) => ({ capaId: 'K', tipo: 'muro' as const, a, b: bb, espesor: 0.15 }))));
  p = exito(agregarSimbolo(p, { tipo: 'tablero', pos: [0.5, 0.5], rot: 0, estado: 'nuevo', tableroId: tg.id }));
  for (const [tipo, pos, c] of [
    ['luz', [2, 5], 'C1'],
    ['luz', [7, 5], 'C1'],
    ['llave_1', [0.5, 4], 'C1'],
    ['toma', [3, 0.2], 'C2'],
    ['toma', [8.8, 3], 'C2'],
    ['toma', [6, 6.8], 'C3'],
  ] as const) {
    p = exito(agregarSimbolo(p, { tipo, pos: [...pos] as Punto2, rot: 0, estado: 'nuevo', circuitoId: c }));
  }
  p = exito(agregarTrazado(p, { circuitoId: 'C1', puntos: [[0.5, 0.5], [0.5, 5], [7, 5]], estado: 'nuevo' }));
  p = exito(agregarTrazado(p, { circuitoId: 'C1', puntos: [[0.5, 5], [0.5, 4]], estado: 'nuevo' }));
  p = exito(agregarTrazado(p, { circuitoId: 'C2', puntos: [[0.5, 0.5], [3, 0.5], [3, 0.2]], estado: 'nuevo' }));
  p = exito(agregarTrazado(p, { circuitoId: 'C2', puntos: [[3, 0.5], [8.8, 0.5], [8.8, 3]], estado: 'nuevo' }));
  p = exito(agregarTrazado(p, { circuitoId: 'C3', puntos: [[0.5, 0.5], [0.5, 6.8], [6, 6.8]], estado: 'nuevo' }));
  return { ...p, config: { ...p.config, margenLongitudPct: 10, desperdicioCablePct: 5 } };
}

describe('vivienda de punta a punta (Fase 7)', () => {
  const norma = NORMA_UTE.norma;
  const p = vivienda();
  const res = calcularProyecto(p, norma!);

  it('la norma real carga y el cálculo da resultado para cada circuito (sin errores)', () => {
    expect(norma).not.toBeNull();
    for (const c of p.circuitos) {
      const r = res.circuitos[c.id];
      expect(r, c.nombre).toBeDefined();
      expect(r?.estado, `${c.nombre}: ${r?.avisos.map((a) => a.mensaje).join(' / ')}`).not.toBe('error');
    }
    // Los circuitos toman la longitud de la planta: el recorrido más largo + 10 %.
    expect(p.circuitos.find((c) => c.id === 'C1')?.longitud).toEqual({ modo: 'planta' });
    expect(res.circuitos['C1']?.longitudM).toBeCloseTo((4.5 + 6.5) * 1.1);
    expect(res.circuitos['C2']?.duAcumuladaPct).not.toBeNull();
  });

  it('la revisión del tablero no encuentra errores', () => {
    const problemas = validarTablero(p, p.tableros[0]!, norma);
    expect(problemas.filter((x) => x.nivel === 'error')).toEqual([]);
  });

  it('salen el unifilar, la planta a escala, el DXF, los materiales y la memoria', () => {
    const hojas = generarUnifilar(p, res, { formato: 'A3', letrasEstado: false });
    expect(hojas.length).toBeGreaterThanOrEqual(1);
    expect(hojas[0]?.svg).toContain('DPS1');
    const escala = escalaQueEntra(p, 'A4');
    expect(escala).not.toBeNull();
    const planta = generarHojaPlanta(p, referenciasCircuitos(p, res), res, { formato: 'A4', escala: escala! });
    expect(planta.svg).toContain(`Escala 1:${escala}`);

    const dxf = convertirDxf(leerDxf(decodificarDxf(codificarDxf(plantaADxf(p, referenciasCircuitos(p, res))))));
    expect(dxf.capas.map((c) => c.nombre)).toEqual(expect.arrayContaining(['DIBUJO', 'C1-NUEVO', 'C2-NUEVO', 'C3-NUEVO', 'TABLEROS-NUEVO']));

    const bom = listaMateriales(p, res, norma, 'nuevo');
    const desc = bom.filas.map((f) => f.descripcion).join('\n');
    expect(desc).toMatch(/Gabinete de embutir/);
    expect(desc).toMatch(/Interruptor diferencial 2P · 40 A · 30 mA · tipo A/);
    expect(desc).toMatch(/Protector contra sobretensiones transitorias 1P\+N · tipo 2 · In 20 kA · Imax 40 kA/);
    expect(bom.filas.some((f) => f.categoria === 'cables_circuitos' && f.total > 0)).toBe(true);
    expect(bom.filas.find((f) => f.descripcion === 'Toma')?.total).toBe(3);
    expect(listaMateriales(p, res, norma, 'retirar').filas).toEqual([]);

    const memoria = generarMemoria(p, res, norma);
    const tablas = memoria.bloques.filter((x) => x.tipo === 'tabla');
    expect(tablas[0]?.tipo === 'tabla' && tablas[0].filas.map((f) => f[1])).toEqual(['Línea general', 'Luces', 'Tomas', 'Calefón']);
  });

  it('se guarda y se vuelve a abrir igual', () => {
    expect(deserializarProyecto(serializarProyecto(p))).toEqual(p);
  });
});
