/**
 * Criterio de aceptación de la Fase 2 (docs/05-PLAN-DE-TRABAJO.md):
 * se arma un tablero de 2 filas con 1 general, 2 diferenciales y 6 térmicas,
 * se guarda y se reabre idéntico. Se usa el store real, con deshacer y rehacer.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { deserializarProyecto, serializarProyecto } from '../../src/core/io/serializacion.ts';
import { crearProyectoVacio } from '../../src/core/model/fabricas.ts';
import type { Proyecto } from '../../src/core/model/tipos.ts';
import {
  agregarDispositivo,
  cambiarEstado,
  cambiarEtiqueta,
  cambiarGabinete,
  cambiarParam,
  type ResultadoOperacion,
} from '../../src/core/tablero/operaciones.ts';
import { cargarEnEditor, deshacer, rehacer, useProyectoStore } from '../../src/store/proyecto.ts';

function aplicar(op: (p: Proyecto) => ResultadoOperacion): string[] {
  const r = useProyectoStore.getState().aplicar(op);
  if (!r.ok) throw new Error(r.motivo);
  return r.ids;
}

const proyecto = () => {
  const p = useProyectoStore.getState().proyecto;
  if (!p) throw new Error('sin proyecto');
  return p;
};

describe('aceptación Fase 2', () => {
  beforeEach(() => cargarEnEditor(crearProyectoVacio({ tipoProyecto: 'reforma', nombre: 'Casa de prueba' })));

  it('arma el tablero, lo guarda y lo reabre idéntico', () => {
    const tg = proyecto().tableros[0];
    if (!tg) throw new Error('sin TG');
    aplicar((p) => cambiarGabinete(p, tg.id, { filas: 2, modulosPorFila: 12 }));
    const [fila1, fila2] = proyecto().tableros[0]?.rieles ?? [];
    if (!fila1 || !fila2) throw new Error('faltan rieles');

    const poner = (catalogoId: string, rielId: string, modulo: number, estado: 'existente' | 'nuevo' = 'nuevo') =>
      aplicar((p) => agregarDispositivo(p, { tableroId: tg.id, catalogoId, rielId, modulo, estado }))[0] ?? '';

    const general = poner('general-2p', fila1.id, 0, 'existente');
    const dif1 = poner('diferencial-2p', fila1.id, 2);
    const termicas1 = [4, 5, 6].map((m) => poner('termica-1p', fila1.id, m));
    const dif2 = poner('diferencial-2p', fila2.id, 0);
    const termicas2 = [2, 3].map((m) => poner('termica-1p', fila2.id, m));
    termicas2.push(poner('termica-2p', fila2.id, 4));

    aplicar((p) => cambiarParam(p, tg.id, general, 'in', 40));
    aplicar((p) => cambiarParam(p, tg.id, dif1, 'idn', 30));
    aplicar((p) => cambiarParam(p, tg.id, termicas1[0] ?? '', 'curva', 'C'));
    aplicar((p) => cambiarEtiqueta(p, tg.id, termicas1[0] ?? '', 'Luces'));
    aplicar((p) => cambiarEstado(p, [{ tipo: 'dispositivo', tableroId: tg.id, id: dif2 }], 'retirar'));

    const armado = proyecto();
    const t = armado.tableros[0];
    expect(t?.gabinete.filas).toBe(2);
    const cuenta = (prefijo: string) => t?.dispositivos.filter((d) => d.catalogoId.startsWith(prefijo)).length;
    expect([cuenta('general'), cuenta('diferencial'), cuenta('termica')]).toEqual([1, 2, 6]);

    // Guardar y reabrir.
    const reabierto = deserializarProyecto(serializarProyecto(armado));
    expect(reabierto).toEqual(armado);
    expect(serializarProyecto(reabierto)).toBe(serializarProyecto(armado));
  });

  it('deshacer y rehacer recorren las ediciones', () => {
    const tg = proyecto().tableros[0];
    const riel = tg?.rieles[0];
    if (!tg || !riel) throw new Error('fixture');
    const vacio = proyecto();
    aplicar((p) => agregarDispositivo(p, { tableroId: tg.id, catalogoId: 'termica-1p', rielId: riel.id, modulo: 0, estado: 'nuevo' }));
    const conUno = proyecto();
    deshacer();
    expect(proyecto()).toBe(vacio);
    rehacer();
    expect(proyecto()).toBe(conUno);
  });

  it('una operación que falla no deja paso en el historial', () => {
    const tg = proyecto().tableros[0];
    const riel = tg?.rieles[0];
    if (!tg || !riel) throw new Error('fixture');
    const r = useProyectoStore.getState().aplicar((p) =>
      agregarDispositivo(p, { tableroId: tg.id, catalogoId: 'termica-4p', rielId: riel.id, modulo: 10, estado: 'nuevo' }),
    );
    expect(r.ok).toBe(false);
    expect(useProyectoStore.temporal.getState().pastStates).toHaveLength(0);
  });
});
