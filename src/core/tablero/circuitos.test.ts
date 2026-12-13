import { describe, expect, it } from 'vitest';
import { circuito, proyecto, SUMINISTRO_IT, SUMINISTRO_MONO, SUMINISTRO_TRI, seccional, tablero } from '../../../tests/helpers/constructores.ts';
import { normaPrueba } from '../../../tests/helpers/normaPrueba.ts';
import { calcularProyecto } from '../calc/proyecto.ts';
import type { Dispositivo, Proyecto, Suministro } from '../model/tipos.ts';
import {
  agregarCircuito,
  aplicarReparto,
  asignarProteccion,
  borrarCircuitos,
  cambiarCircuito,
  cambiarMeta,
  desvincularSeccional,
  fasesPorDefecto,
  vincularSeccional,
} from './circuitos.ts';
import { cambiarEstado, cambiarParam, type ResultadoOperacion } from './operaciones.ts';

function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
}
function motivo(r: ResultadoOperacion): string {
  return r.ok ? '(salió bien)' : r.motivo;
}
const ids = () => {
  let n = 0;
  return () => `n${++n}`;
};
const ap = (id: string, catalogoId: string, modulo: number, params: Record<string, unknown> = {}): Dispositivo => ({
  id,
  catalogoId,
  rielId: 'R1',
  modulo,
  estado: 'nuevo',
  params,
});

function base(suministro: Suministro = SUMINISTRO_MONO): Proyecto {
  return proyecto({
    suministro,
    tableros: [
      tablero({ id: 'TG', rieles: [{ id: 'R1', fila: 0, modulos: 12 }], dispositivos: [ap('T1', 'termica-1pn', 0, { in: 16 }), ap('T2', 'termica-1pn', 2), ap('T4', 'termica-4p', 4)] }),
      tablero({ id: 'TS1', tipo: 'seccional', rieles: [{ id: 'R2', fila: 0, modulos: 12 }], dispositivos: [ap('Q1', 'termica-1pn', 0)] }),
    ],
  });
}

describe('alta, cambios y baja de circuitos', () => {
  it('crea un circuito con nombre correlativo y las fases del tablero', () => {
    const p = exito(agregarCircuito(base(), 'TG', 'nuevo', {}, ids()));
    expect(p.circuitos.at(-1)).toMatchObject({ id: 'n1', nombre: 'Circuito 1', tipo: 'iluminacion', fases: ['L1'], conductoresCargados: 2, potenciaW: null });
    expect(motivo(agregarCircuito(base(), 'TG', 'nuevo', { tipo: 'alimentador' }))).toMatch(/vincular el seccional/);
  });

  it('en un tablero trifásico arranca en la fase con menos circuitos monofásicos', () => {
    let p = base(SUMINISTRO_TRI);
    p = { ...p, circuitos: [...p.circuitos, circuito({ id: 'A', tableroId: 'TG', fases: ['L1'] }), circuito({ id: 'B', tableroId: 'TG', fases: ['L2'] })] };
    const tg = p.tableros[0];
    if (!tg) throw new Error();
    expect(fasesPorDefecto(p, tg)).toEqual(['L3']);
  });

  it('valida los valores y mueve los cables de la salida si cambia la fase', () => {
    let p = exito(agregarCircuito(base(SUMINISTRO_TRI), 'TG', 'nuevo', { fases: ['L1'] }, () => 'C'));
    p = exito(asignarProteccion(p, 'C', 'T1', 2.5, 'nuevo', ids()));
    expect(motivo(cambiarCircuito(p, 'C', { cosPhi: 1.2 }))).toMatch(/cos φ/);
    expect(motivo(cambiarCircuito(p, 'C', { agrupamiento: 1.5 }))).toMatch(/entero/);
    expect(motivo(cambiarCircuito(p, 'C', { nombre: '  ' }))).toMatch(/vacío/);
    expect(motivo(cambiarCircuito(p, 'C', { tipo: 'alimentador' }))).toMatch(/no cambia de tipo/);
    p = exito(cambiarCircuito(p, 'C', { fases: ['L3'], potenciaW: 1500, seccionForzadaMm2: 4 }));
    const c = p.circuitos.find((x) => x.id === 'C');
    expect(c).toMatchObject({ fases: ['L3'], potenciaW: 1500, seccionForzadaMm2: 4 });
    expect(p.tableros[0]?.conductores.map((x) => x.funcion)).toEqual(['L3', 'N']);
    p = exito(cambiarCircuito(p, 'C', { seccionForzadaMm2: null, fases: ['L1', 'L2', 'L3'] }));
    expect(p.circuitos.find((x) => x.id === 'C')).toMatchObject({ conductoresCargados: 3 });
    expect(p.circuitos.find((x) => x.id === 'C')?.seccionForzadaMm2).toBeUndefined();
  });

  it('la línea general no cambia de fases, de tipo ni se borra', () => {
    const p = base();
    expect(motivo(cambiarCircuito(p, 'LG', { fases: ['L2'] }))).toMatch(/fases del suministro/);
    expect(motivo(cambiarCircuito(p, 'LG', { tipo: 'otro' }))).toMatch(/única/);
    expect(motivo(borrarCircuitos(p, ['LG']))).toMatch(/no se borra/);
    expect(exito(cambiarCircuito(p, 'LG', { longitud: { modo: 'manual', m: 8 } })).circuitos[0]?.longitud).toEqual({ modo: 'manual', m: 8 });
  });

  it('borrar un circuito saca sus cables de salida; cambia de estado como cualquier elemento', () => {
    let p = exito(agregarCircuito(base(), 'TG', 'nuevo', {}, () => 'C'));
    p = exito(asignarProteccion(p, 'C', 'T1', 2.5, 'nuevo', ids()));
    p = exito(cambiarEstado(p, [{ tipo: 'circuito', id: 'C' }], 'existente'));
    expect(p.circuitos.find((x) => x.id === 'C')?.estado).toBe('existente');
    p = exito(borrarCircuitos(p, ['C']));
    expect(p.circuitos.map((c) => c.id)).toEqual(['LG']);
    expect(p.tableros[0]?.conductores).toEqual([]);
  });
});

describe('protección asignada desde la tabla', () => {
  it('cablea la fase y el neutro desde los bornes de abajo', () => {
    let p = exito(agregarCircuito(base(), 'TG', 'nuevo', {}, () => 'C'));
    p = exito(asignarProteccion(p, 'C', 'T1', 1.5, 'nuevo', ids()));
    expect(p.tableros[0]?.conductores.map((c) => [c.desde, c.hasta, c.funcion, c.seccionMm2])).toEqual([
      [{ tipo: 'borne', elementoId: 'T1', borneId: '2' }, { tipo: 'salida', circuitoId: 'C' }, 'L1', 1.5],
      [{ tipo: 'borne', elementoId: 'T1', borneId: '4' }, { tipo: 'salida', circuitoId: 'C' }, 'N', 1.5],
    ]);
    // Cambiar de térmica reemplaza los cables; null los saca.
    p = exito(asignarProteccion(p, 'C', 'T2', 1.5, 'nuevo', ids()));
    expect(p.tableros[0]?.conductores.every((c) => c.desde.tipo === 'borne' && c.desde.elementoId === 'T2')).toBe(true);
    p = exito(asignarProteccion(p, 'C', null, null, 'nuevo'));
    expect(p.tableros[0]?.conductores).toEqual([]);
  });

  it('en IT el polo N lleva la segunda fase; pide la sección y no comparte aparato', () => {
    let p = exito(agregarCircuito(base(SUMINISTRO_IT), 'TG', 'nuevo', {}, () => 'C'));
    expect(p.circuitos.at(-1)?.fases).toEqual(['L1', 'L2']);
    expect(motivo(asignarProteccion(p, 'C', 'T1', null, 'nuevo'))).toMatch(/Falta la sección/);
    p = exito(asignarProteccion(p, 'C', 'T1', 2.5, 'nuevo', ids()));
    expect(p.tableros[0]?.conductores.map((c) => c.funcion)).toEqual(['L1', 'L2']);
    p = exito(agregarCircuito(p, 'TG', 'nuevo', {}, () => 'D'));
    expect(motivo(asignarProteccion(p, 'D', 'T1', 2.5, 'nuevo'))).toMatch(/ya protege el circuito/);
  });

  it('el cálculo toma la In de la térmica asignada y se actualiza si la térmica cambia', () => {
    let p = exito(agregarCircuito(base(), 'TG', 'nuevo', {}, () => 'C'));
    p = exito(cambiarCircuito(p, 'C', { potenciaW: 1000, cosPhi: 1, factorDemanda: 1, metodoInstalacion: 'M1', aislacion: 'PVC', agrupamiento: 1, tempAmbienteC: 30, longitud: { modo: 'manual', m: 10 } }));
    p = exito(asignarProteccion(p, 'C', 'T1', 2.5, 'nuevo', ids()));
    const norma = normaPrueba();
    expect(calcularProyecto(p, norma).circuitos['C']).toMatchObject({ in: 16, inOrigen: 'asignada' });
    p = exito(cambiarParam(p, 'TG', 'T1', 'in', 10));
    expect(calcularProyecto(p, norma).circuitos['C']).toMatchObject({ in: 10, inOrigen: 'asignada' });
  });
});

describe('vínculo de un seccional con su salida', () => {
  it('crea el alimentador con las fases de la salida', () => {
    let p = exito(vincularSeccional(base(SUMINISTRO_TRI), 'TS1', 'TG', 'T4', 'nuevo', () => 'F'));
    expect(p.tableros[1]?.alimentacion).toEqual({ desdeTableroId: 'TG', dispositivoId: 'T4', circuitoId: 'F' });
    expect(p.circuitos.at(-1)).toMatchObject({ id: 'F', tipo: 'alimentador', nombre: 'Alimentador TS1', tableroId: 'TG', alimentaTableroId: 'TS1', fases: ['L1', 'L2', 'L3'], conductoresCargados: 3 });
    // Con una térmica de 1 polo, el alimentador es monofásico; conserva sus datos.
    p = exito(cambiarCircuito(p, 'F', { longitud: { modo: 'manual', m: 25 } }));
    p = exito(vincularSeccional(p, 'TS1', 'TG', 'T2', 'nuevo'));
    expect(p.circuitos.find((c) => c.id === 'F')).toMatchObject({ fases: ['L1'], longitud: { modo: 'manual', m: 25 } });
    expect(p.circuitos.filter((c) => c.tipo === 'alimentador')).toHaveLength(1);
  });

  it('no deja ciclos, salidas ocupadas ni aparatos que no cortan', () => {
    let p = exito(vincularSeccional(base(), 'TS1', 'TG', 'T2', 'nuevo'));
    p = { ...p, tableros: [...p.tableros, seccional('TS2', { desde: 'TS1', dispositivoId: 'Q1', circuitoId: 'X' })] };
    expect(motivo(vincularSeccional(p, 'TS1', 'TS2', 'Q1', 'nuevo'))).toMatch(/ciclo/);
    expect(motivo(vincularSeccional(base(), 'TG', 'TS1', 'Q1', 'nuevo'))).toMatch(/general no se alimenta/);
    let q = exito(agregarCircuito(base(), 'TG', 'nuevo', {}, () => 'C'));
    q = exito(asignarProteccion(q, 'C', 'T1', 2.5, 'nuevo', ids()));
    expect(motivo(vincularSeccional(q, 'TS1', 'TG', 'T1', 'nuevo'))).toMatch(/ya protege el circuito/);
  });

  it('al agregar un circuito en el seccional cambia el cálculo de su alimentador', () => {
    const norma = normaPrueba();
    let p = exito(vincularSeccional(base(), 'TS1', 'TG', 'T2', 'nuevo', () => 'F'));
    p = exito(cambiarCircuito(p, 'F', { cosPhi: 1, metodoInstalacion: 'M1', aislacion: 'PVC', agrupamiento: 1, tempAmbienteC: 30, longitud: { modo: 'manual', m: 10 } }));
    const antes = calcularProyecto(p, norma).circuitos['F'];
    expect(antes?.potenciaCalculoW).toBe(0);
    p = exito(agregarCircuito(p, 'TS1', 'nuevo', {}, () => 'C'));
    p = exito(cambiarCircuito(p, 'C', { potenciaW: 2200, factorDemanda: 1, cosPhi: 1 }));
    const despues = calcularProyecto(p, norma).circuitos['F'];
    expect(despues?.potenciaCalculoW).toBe(2200);
    expect(despues?.ib).toBeCloseTo(10, 6);
  });

  it('desvincular borra el alimentador; borrar el alimentador deja el seccional sin alimentación', () => {
    let p = exito(vincularSeccional(base(), 'TS1', 'TG', 'T2', 'nuevo', () => 'F'));
    const q = exito(desvincularSeccional(p, 'TS1'));
    expect(q.tableros[1]?.alimentacion).toBeUndefined();
    expect(q.circuitos.some((c) => c.id === 'F')).toBe(false);
    p = exito(borrarCircuitos(p, ['F']));
    expect(p.tableros[1]?.alimentacion).toBeUndefined();
  });
});

describe('reparto de fases y datos del proyecto', () => {
  it('aplica el reparto sugerido a los circuitos y a sus cables', () => {
    let p = exito(agregarCircuito(base(SUMINISTRO_TRI), 'TG', 'nuevo', { fases: ['L1'] }, () => 'C'));
    p = exito(asignarProteccion(p, 'C', 'T1', 2.5, 'nuevo', ids()));
    p = exito(aplicarReparto(p, 'TG', { C: 'L2' }));
    expect(p.circuitos.find((c) => c.id === 'C')?.fases).toEqual(['L2']);
    expect(p.tableros[0]?.conductores.map((c) => c.funcion)).toEqual(['L2', 'N']);
  });

  it('valida el rótulo y el destino', () => {
    const p = base();
    expect(motivo(cambiarMeta(p, { fecha: '12/12/2026' }))).toMatch(/AAAA-MM-DD/);
    const q = exito(cambiarMeta(p, { cliente: ' Pérez ', autor: '', destino: 'comercio', fecha: '2026-12-12' }));
    expect(q.meta).toMatchObject({ cliente: 'Pérez', destino: 'comercio', fecha: '2026-12-12' });
    expect(q.meta.autor).toBeUndefined();
  });
});
