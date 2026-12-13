import { describe, expect, it } from 'vitest';
import { circuito, proyecto, tablero } from '../../../tests/helpers/constructores.ts';
import { normaPrueba } from '../../../tests/helpers/normaPrueba.ts';
import { calcularProyecto } from '../calc/proyecto.ts';
import { migrarV9aV10 } from '../io/migraciones.ts';
import { deserializarProyecto, serializarProyecto } from '../io/serializacion.ts';
import type { Proyecto, Punto2 } from '../model/tipos.ts';
import { borrarTablero, type ResultadoOperacion } from '../tablero/operaciones.ts';
import {
  agregarSimbolo,
  agregarTrazado,
  borrarDePlanta,
  cambiarSimbolo,
  cambiarTrazado,
  coloresCircuitos,
  COLORES_CIRCUITO,
  moverVertice,
  referenciasCircuitos,
} from './electrico.ts';
import { medirCircuito } from './longitud.ts';
import { primitivasDe, tramosDePrimitivas } from './simbolos.ts';

function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
}
const motivo = (r: ResultadoOperacion) => (r.ok ? '(salió bien)' : r.motivo);
const ids = () => {
  let n = 0;
  return () => `e${++n}`;
};

/** TG con un circuito sin longitud cargada y un seccional. */
function base(): Proyecto {
  return proyecto({
    tableros: [tablero({ id: 'TG' }), tablero({ id: 'TS1', tipo: 'seccional' })],
    circuitos: [circuito({ id: 'C1', tableroId: 'TG', tipo: 'iluminacion', potenciaW: 1500, longitud: { modo: 'manual', m: null } })],
  });
}
const trazado = (p: Proyecto, puntos: Punto2[], g = ids()) => exito(agregarTrazado(p, { circuitoId: 'C1', puntos, estado: 'nuevo' }, g));
const conTablero = (p: Proyecto, pos: Punto2 = [0, 0]) => exito(agregarSimbolo(p, { tipo: 'tablero', pos, rot: 0, estado: 'nuevo', tableroId: 'TG' }, () => 'S-TG'));

describe('símbolos', () => {
  it('el de tablero se vincula a un tablero del proyecto, una sola vez', () => {
    const p = conTablero(base());
    expect(p.planta.simbolos[0]).toEqual({ id: 'S-TG', tipo: 'tablero', pos: [0, 0], rot: 0, estado: 'nuevo', tableroId: 'TG' });
    expect(motivo(agregarSimbolo(p, { tipo: 'tablero', pos: [1, 1], rot: 0, estado: 'nuevo', tableroId: 'TG' }))).toMatch(/ya está en la planta/);
    expect(motivo(agregarSimbolo(p, { tipo: 'tablero', pos: [1, 1], rot: 0, estado: 'nuevo' }))).toMatch(/Elegí qué tablero/);
    // Si se borra el tablero, su símbolo también.
    const q = exito(agregarSimbolo(p, { tipo: 'tablero', pos: [3, 0], rot: 0, estado: 'nuevo', tableroId: 'TS1' }, () => 'S-TS1'));
    expect(exito(borrarTablero(q, 'TS1')).planta.simbolos.map((s) => s.id)).toEqual(['S-TG']);
  });

  it('los demás llevan circuito, que se puede cambiar o sacar', () => {
    let p = exito(agregarSimbolo(base(), { tipo: 'luz', pos: [2, 1], rot: 0, estado: 'nuevo', circuitoId: 'C1' }, () => 'L1'));
    expect(p.planta.simbolos[0]).toMatchObject({ tipo: 'luz', circuitoId: 'C1' });
    expect(motivo(agregarSimbolo(base(), { tipo: 'toma', pos: [0, 0], rot: 0, estado: 'nuevo', circuitoId: 'X' }))).toMatch(/circuito no existe/);
    p = exito(cambiarSimbolo(p, 'L1', { circuitoId: null, rot: Math.PI / 2, tipo: 'caja_paso' }));
    expect(p.planta.simbolos[0]).toEqual({ id: 'L1', tipo: 'caja_paso', pos: [2, 1], rot: Math.PI / 2, estado: 'nuevo' });
    expect(motivo(cambiarSimbolo(p, 'L1', { tipo: 'tablero' }))).toMatch(/no se puede cambiar/);
  });

  it('la geometría se ubica con la escala y el giro', () => {
    const prims = primitivasDe({ tipo: 'caja_paso', pos: [10, 5], rot: Math.PI / 2 }, 0.4);
    const t = tramosDePrimitivas(prims);
    // Cuadrado de 0,2 m de lado alrededor de (10, 5).
    const xs = t.filter((_, i) => i % 2 === 0);
    const ys = t.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeCloseTo(9.9);
    expect(Math.max(...xs)).toBeCloseTo(10.1);
    expect(Math.min(...ys)).toBeCloseTo(4.9);
    expect(Math.max(...ys)).toBeCloseTo(5.1);
  });
});

describe('trazados y su longitud', () => {
  it('un trazado pasa el circuito a longitud de planta si no tenía una cargada', () => {
    const p = trazado(base(), [
      [0, 0],
      [3, 0],
      [3, 4],
    ]);
    expect(p.circuitos.find((c) => c.id === 'C1')?.longitud).toEqual({ modo: 'planta' });
    expect(medirCircuito(p, { id: 'C1', tableroId: 'TG' })?.m).toBeCloseTo(7);
    // Con una longitud cargada a mano, se respeta.
    const q = { ...base(), circuitos: base().circuitos.map((c) => (c.id === 'C1' ? { ...c, longitud: { modo: 'manual' as const, m: 12 } } : c)) };
    expect(trazado(q, [[0, 0], [1, 0]]).circuitos.find((c) => c.id === 'C1')?.longitud).toEqual({ modo: 'manual', m: 12 });
    expect(motivo(agregarTrazado(base(), { circuitoId: 'C1', puntos: [[0, 0], [0, 0]], estado: 'nuevo' }))).toMatch(/dos puntos distintos/);
  });

  it('con una derivación en T mide el recorrido más largo desde el tablero, no la suma', () => {
    // Troncal de 10 m desde el tablero; a los 4 m sale una derivación de 3 m.
    let p = conTablero(base(), [0, 0.01]);
    const g = ids();
    p = trazado(p, [[0, 0], [10, 0]], g);
    p = trazado(p, [[4, 0], [4, 3]], g);
    const m = medirCircuito(p, { id: 'C1', tableroId: 'TG' });
    expect(m?.m).toBeCloseTo(10);
    expect(m?.totalM).toBeCloseTo(13);
    expect(m?.detalle).toMatch(/^10,00 m: recorrido más largo desde "TG" \(trazado total 13,00 m\)$/);
    // Si la punta de la derivación queda más lejos, manda ella: 4 + 9 m.
    const q = exito(moverVertice(p, 'e2', 1, [4, 9]));
    expect(medirCircuito(q, { id: 'C1', tableroId: 'TG' })?.m).toBeCloseTo(13);
    // Con el tablero en la otra punta de la troncal: 6 + 9 m. (Se pone de nuevo
    // allá: si se lo moviera, el trazado lo seguiría.)
    const r = conTablero(exito(borrarDePlanta(q, ['S-TG'])), [10, 0]);
    expect(medirCircuito(r, { id: 'C1', tableroId: 'TG' })?.m).toBeCloseTo(15);
  });

  it('sin el tablero en la planta, el recorrido más largo del trazado; con tramos sueltos, la suma', () => {
    const g = ids();
    let p = trazado(base(), [[0, 0], [10, 0]], g);
    p = trazado(p, [[4, 0], [4, 3]], g);
    // El más largo es la troncal (10 m); de la punta de la derivación a una punta hay 3 + 6 = 9 m.
    expect(medirCircuito(p, { id: 'C1', tableroId: 'TG' })?.m).toBeCloseTo(10);
    const suelto = trazado(p, [[20, 20], [21, 20]], g);
    const m = medirCircuito(suelto, { id: 'C1', tableroId: 'TG' });
    expect(m?.m).toBeCloseTo(14);
    expect(m?.detalle).toMatch(/no se unen/);
  });

  it('acepta la Fase 6: al estirar un trazado cambia la caída de tensión del circuito', () => {
    const norma = normaPrueba();
    let p = conTablero(base());
    p = trazado(p, [[0, 0], [5, 0], [5, 5]], () => 'T1');
    const antes = calcularProyecto(p, norma).circuitos['C1'];
    p = exito(moverVertice(p, 'T1', 2, [5, 25]));
    const despues = calcularProyecto(p, norma).circuitos['C1'];
    expect(antes?.duTramoPct).not.toBeNull();
    expect(despues?.duTramoPct).toBeGreaterThan(antes?.duTramoPct as number);
    // La caída es proporcional a la longitud: 30 m contra 10 m.
    expect((despues?.duTramoPct as number) / (antes?.duTramoPct as number)).toBeCloseTo(3);
    expect(motivo(moverVertice(p, 'T1', 7, [0, 0]))).toMatch(/no es del trazado/);
  });

  it('el margen por subidas y bajadas se suma a lo medido', () => {
    let p = trazado(conTablero(base()), [[0, 0], [10, 0]]);
    p = { ...p, config: { ...p.config, margenLongitudPct: 10 } };
    const r = calcularProyecto(p, normaPrueba()).circuitos['C1'];
    expect(r?.traza.some((x) => /L = 11(,00)? m/.test(x.detalle ?? ''))).toBe(true);
  });

  it('un trazado cambia de circuito y se borra', () => {
    let p = trazado(base(), [[0, 0], [1, 0]], () => 'T1');
    p = { ...p, circuitos: [...p.circuitos, circuito({ id: 'C2', tableroId: 'TG', longitud: { modo: 'manual', m: null } })] };
    p = exito(cambiarTrazado(p, 'T1', { circuitoId: 'C2' }));
    expect(p.planta.trazados[0]?.circuitoId).toBe('C2');
    expect(p.circuitos.find((c) => c.id === 'C2')?.longitud).toEqual({ modo: 'planta' });
    expect(exito(borrarDePlanta(p, ['T1'])).planta.trazados).toEqual([]);
  });
});

describe('los trazados siguen al símbolo que se mueve', () => {
  /** Tablero en (0, 0); C1: tablero → luz en (4, 0) → toma en (4, 3); C2 sale del tablero hacia (0, 5). */
  function armado(): Proyecto {
    let p = conTablero(base());
    p = { ...p, circuitos: [...p.circuitos, circuito({ id: 'C2', tableroId: 'TG', longitud: { modo: 'manual', m: null } })] };
    p = exito(agregarSimbolo(p, { tipo: 'luz', pos: [4, 0], rot: 0, estado: 'nuevo', circuitoId: 'C1' }, () => 'L1'));
    p = exito(agregarTrazado(p, { circuitoId: 'C1', puntos: [[0, 0], [4, 0], [4, 3]], estado: 'nuevo' }, () => 'T1'));
    p = exito(agregarTrazado(p, { circuitoId: 'C2', puntos: [[0, 0], [0, 5]], estado: 'nuevo' }, () => 'T2'));
    return p;
  }
  const puntos = (p: Proyecto, id: string) => p.planta.trazados.find((t) => t.id === id)?.puntos;

  it('mueve los vértices que estaban en el símbolo, también en el medio del trazado', () => {
    const p = exito(cambiarSimbolo(armado(), 'L1', { pos: [5, 1] }));
    expect(puntos(p, 'T1')).toEqual([[0, 0], [5, 1], [4, 3]]);
    expect(puntos(p, 'T2')).toEqual([[0, 0], [0, 5]]);
  });

  it('del símbolo del tablero salen todos los circuitos: se mueven todos', () => {
    const p = exito(cambiarSimbolo(armado(), 'S-TG', { pos: [-1, -1] }));
    expect(puntos(p, 'T1')?.[0]).toEqual([-1, -1]);
    expect(puntos(p, 'T2')?.[0]).toEqual([-1, -1]);
  });

  it('engancha con la misma tolerancia que la longitud (2 cm), no más lejos', () => {
    let p = armado();
    p = exito(agregarTrazado(p, { circuitoId: 'C1', puntos: [[4.015, 0], [6, 0]], estado: 'nuevo' }, () => 'T3'));
    p = exito(agregarTrazado(p, { circuitoId: 'C1', puntos: [[4.05, 0], [6, 1]], estado: 'nuevo' }, () => 'T4'));
    p = exito(cambiarSimbolo(p, 'L1', { pos: [4, 1] }));
    expect(puntos(p, 'T3')?.[0]).toEqual([4, 1]);
    expect(puntos(p, 'T4')?.[0]).toEqual([4.05, 0]);
  });

  it('girar o cambiar otros datos no toca los trazados; un trazado que queda sin largo se borra', () => {
    const girado = exito(cambiarSimbolo(armado(), 'L1', { rot: Math.PI / 2 }));
    expect(girado.planta.trazados).toEqual(armado().planta.trazados);
    // T2 va de (0, 0) a (0, 5): si el tablero se mueve a (0, 5), T2 queda en un punto.
    const p = exito(cambiarSimbolo(armado(), 'S-TG', { pos: [0, 5] }));
    expect(p.planta.trazados.map((t) => t.id)).toEqual(['T1']);
  });

  it('la longitud del circuito se mide con el trazado ya movido', () => {
    const p = exito(cambiarSimbolo(armado(), 'L1', { pos: [6, 0] }));
    // Tablero → (6, 0) → (4, 3): 6 + √13.
    expect(medirCircuito(p, { id: 'C1', tableroId: 'TG' })?.m).toBeCloseTo(6 + Math.sqrt(13), 9);
  });
});

describe('referencias, colores y archivo', () => {
  it('numera los circuitos por tablero y da un color a cada uno', () => {
    const p = { ...base(), circuitos: [...base().circuitos, circuito({ id: 'C9', tableroId: 'TS1' })] };
    const refs = referenciasCircuitos(p, null);
    expect(refs.get('C1')).toBe('TG-C1');
    expect(refs.get('C9')).toBe('TS1-C1');
    const colores = coloresCircuitos(p);
    expect(new Set([...colores.values()].map((c) => c.hex)).size).toBe(Math.min(p.circuitos.length, COLORES_CIRCUITO.length));
  });

  it('se guarda y se abre igual; la migración v9 → v10 agrega el tamaño de los símbolos', () => {
    let p = conTablero(base());
    p = trazado(p, [[0, 0], [2, 0]]);
    p = exito(agregarSimbolo(p, { tipo: 'llave_combinada', pos: [2, 0], rot: 1, estado: 'existente', circuitoId: 'C1' }));
    expect(deserializarProyecto(serializarProyecto(p))).toEqual(p);
    const v9 = { version: 9, planta: { simbolos: [{ id: 'x', tipo: 'raro' }, { id: 'y', tipo: 'toma' }], trazados: [] } };
    const v10 = migrarV9aV10(v9) as { planta: { simbolos: { id: string }[]; tamanoSimbolosM: number } };
    expect(v10.planta.simbolos.map((s) => s.id)).toEqual(['y']);
    expect(v10.planta.tamanoSimbolosM).toBe(0.25);
  });
});
