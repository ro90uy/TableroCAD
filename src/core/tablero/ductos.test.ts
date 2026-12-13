import { describe, expect, it } from 'vitest';
import { circuito, ducto, ID_LINEA_GENERAL, proyecto, seccional, tablero } from '../../../tests/helpers/constructores.ts';
import { listaMateriales } from '../bom/materiales.ts';
import { filtrarProyecto } from '../model/filtroVista.ts';
import type { Proyecto } from '../model/tipos.ts';
import { NORMA_UTE } from '../norma/ute.ts';
import { borrarCircuitos } from './circuitos.ts';
import { agregarDucto, asignarCircuitoADucto, borrarDuctos, cambiarDucto, tableroDeDucto } from './ductos.ts';
import { borrarTablero, type ResultadoOperacion } from './operaciones.ts';

function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
}
const motivo = (r: ResultadoOperacion) => (r.ok ? '(salió bien)' : r.motivo);
const ids = () => {
  let n = 0;
  return () => `d${++n}`;
};

/** TG con dos circuitos y un seccional TS1 alimentado por F1. */
function base(): Proyecto {
  return proyecto({
    tableros: [tablero({ id: 'TG' }), seccional('TS1', { desde: 'TG', dispositivoId: 'Q1', circuitoId: 'F1' })],
    circuitos: [
      circuito({ id: 'C1', tableroId: 'TG' }),
      circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1' }),
      circuito({ id: 'C5', tableroId: 'TS1' }),
    ],
  });
}
const TG = { tipo: 'tablero', tableroId: 'TG', entrada: null } as const;
const TS1 = { tipo: 'tablero', tableroId: 'TS1', entrada: null } as const;

describe('ductos', () => {
  it('se numeran D1, D2… y los del ICP y de un seccional llevan solos la línea general o el alimentador', () => {
    const g = ids();
    let p = exito(agregarDucto(base(), { desde: { tipo: 'icp' }, hasta: TG, estado: 'nuevo' }, g));
    p = exito(agregarDucto(p, { desde: TG, hasta: TS1, estado: 'nuevo' }, g));
    p = exito(agregarDucto(p, { desde: TG, hasta: { tipo: 'instalacion' }, estado: 'existente' }, g));
    expect(p.ductos.map((d) => [d.nombre, d.circuitoIds, d.estado])).toEqual([
      ['D1', [ID_LINEA_GENERAL], 'nuevo'],
      ['D2', ['F1'], 'nuevo'],
      ['D3', [], 'existente'],
    ]);
    // Se muestran en el tablero donde arrancan (el del ICP, en el general).
    expect(p.ductos.map(tableroDeDucto)).toEqual(['TG', 'TG', 'TG']);
  });

  it('extremos que no sirven', () => {
    const p = base();
    expect(motivo(agregarDucto(p, { desde: { tipo: 'icp' }, hasta: TS1, estado: 'nuevo' }))).toMatch(/del ICP va al tablero general/);
    expect(motivo(agregarDucto(p, { desde: { tipo: 'instalacion' }, hasta: { tipo: 'icp' }, estado: 'nuevo' }))).toMatch(/tiene que ser un tablero/);
    expect(motivo(agregarDucto(p, { desde: TG, hasta: TG, estado: 'nuevo' }))).toMatch(/lugar a otro distinto/);
    expect(motivo(agregarDucto(p, { desde: { tipo: 'tablero', tableroId: 'X', entrada: null }, hasta: TG, estado: 'nuevo' }))).toMatch(/no existe/);
  });

  it('cambiar los extremos a un seccional agrega su alimentador; la entrada, el tipo y el diámetro se guardan', () => {
    let p = exito(agregarDucto(base(), { desde: TG, hasta: { tipo: 'instalacion' }, estado: 'nuevo' }, () => 'D'));
    p = exito(cambiarDucto(p, 'D', { hasta: { ...TS1, entrada: 'superior' }, desde: { ...TG, entrada: 'inferior' }, tipo: 'metalico_liviano', diametroMm: 25, largoM: 12 }));
    expect(p.ductos[0]).toMatchObject({
      desde: { tableroId: 'TG', entrada: 'inferior' },
      hasta: { tableroId: 'TS1', entrada: 'superior' },
      tipo: 'metalico_liviano',
      diametroMm: 25,
      largoM: 12,
      circuitoIds: ['F1'],
    });
    expect(motivo(cambiarDucto(p, 'D', { diametroMm: -3 }))).toMatch(/mayor que 0/);
    expect(motivo(cambiarDucto(p, 'D', { nombre: '  ' }))).toMatch(/nombre/);
  });

  it('solo lleva circuitos de los tableros que toca', () => {
    let p = exito(agregarDucto(base(), { desde: TG, hasta: { tipo: 'instalacion' }, estado: 'nuevo' }, () => 'D'));
    p = exito(asignarCircuitoADucto(p, 'D', 'C1', true));
    expect(p.ductos[0]?.circuitoIds).toEqual(['C1']);
    expect(motivo(asignarCircuitoADucto(p, 'D', 'C5', true))).toMatch(/no sale de los tableros/);
    p = exito(asignarCircuitoADucto(p, 'D', 'C1', false));
    expect(p.ductos[0]?.circuitoIds).toEqual([]);
  });

  it('al borrar un circuito sale de sus ductos; al borrar un tablero se van los ductos que llegan a él', () => {
    let p = proyecto({
      tableros: base().tableros,
      circuitos: base().circuitos,
      ductos: [ducto({ id: 'A', circuitoIds: ['C1', 'F1'] }), ducto({ id: 'B', hasta: TS1, circuitoIds: ['F1'] }), ducto({ id: 'C', desde: TS1, circuitoIds: ['C5'] })],
    });
    p = exito(borrarCircuitos(p, ['C1']));
    expect(p.ductos.find((d) => d.id === 'A')?.circuitoIds).toEqual(['F1']);
    p = exito(borrarTablero(p, 'TS1'));
    expect(p.ductos.map((d) => d.id)).toEqual(['A']);
    expect(exito(borrarDuctos(p, ['A'])).ductos).toEqual([]);
  });

  it('en la vista final no está lo que se retira, y cada ducto lleva solo los circuitos de la vista', () => {
    const p = proyecto({
      tableros: [tablero({ id: 'TG' })],
      circuitos: [circuito({ id: 'C1', tableroId: 'TG' }), circuito({ id: 'C2', tableroId: 'TG', estado: 'retirar' })],
      ductos: [ducto({ id: 'A', circuitoIds: ['C1', 'C2'] }), ducto({ id: 'B', estado: 'retirar' })],
    });
    expect(filtrarProyecto(p, 'final').ductos.map((d) => [d.id, d.circuitoIds])).toEqual([['A', ['C1']]]);
  });
});

describe('ductos en la lista de materiales', () => {
  it('por tipo y diámetro, en metros, con el desperdicio; sin largo, en "faltan"', () => {
    const p = proyecto({
      tableros: [tablero({ id: 'TG' })],
      ductos: [
        ducto({ id: 'A', nombre: 'D1', tipo: 'aislante_liviano', diametroMm: 20, largoM: 10 }),
        ducto({ id: 'B', nombre: 'D2', tipo: 'metalico_liviano', diametroMm: 20, largoM: 4 }),
        ducto({ id: 'C', nombre: 'D3', tipo: 'aislante_liviano', diametroMm: 20 }),
        ducto({ id: 'E', nombre: 'D4', tipo: 'aislante_liviano', diametroMm: 20, largoM: 7, estado: 'retirar' }),
      ],
    });
    p.config = { ...p.config, desperdicioCablePct: 10 };
    const l = listaMateriales(p, null, NORMA_UTE.norma, 'nuevo');
    const canal = l.filas.filter((f) => f.categoria === 'canalizaciones').map((f) => [f.descripcion, Math.round(f.total * 100) / 100]);
    expect(canal).toEqual([
      ['Caño aislante liviano (PVC), Ø 20 mm', 11],
      ['Caño metálico liviano, 3/4"', 4.4],
    ]);
    expect(l.faltan).toContain('Largo del ducto D3: no está cargado');
    // El que se retira va en la lista de desmontaje.
    const r = listaMateriales(p, null, NORMA_UTE.norma, 'retirar');
    expect(r.filas.filter((f) => f.categoria === 'canalizaciones').map((f) => f.total)).toEqual([7 * 1.1]);
  });
});
