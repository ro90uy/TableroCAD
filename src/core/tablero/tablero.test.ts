import { describe, expect, it } from 'vitest';
import { circuito, dispositivo, proyecto, salida, seccional, tablero } from '../../../tests/helpers/constructores.ts';
import { crearProyectoVacio } from '../model/fabricas.ts';
import type { Estado, Proyecto, Tablero } from '../model/tipos.ts';
import {
  agregarDispositivo,
  agregarSeccional,
  borrarDispositivos,
  borrarTablero,
  cambiarEstado,
  cambiarEtiqueta,
  cambiarFactorSimultaneidad,
  cambiarGabinete,
  cambiarParam,
  duplicarDispositivos,
  moverDispositivo,
  renombrarTablero,
  type ResultadoOperacion,
} from './operaciones.ts';
import { coexisten, modulosLibresFinal, motivoNoEntra, ocupacionRiel, primerLugarLibre, resumenModulos } from './riel.ts';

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

/** Tablero de 12 módulos con una térmica 2P en los módulos 2-3. */
function conRiel(estadoQ: Estado = 'existente'): Tablero {
  return tablero({
    id: 'TG',
    rieles: [{ id: 'R1', fila: 0, modulos: 12 }],
    dispositivos: [{ ...dispositivo('Q', 'termica-2p', {}, estadoQ), rielId: 'R1', modulo: 2 }],
  });
}

describe('riel', () => {
  it('ocupación y lugar libre', () => {
    const t = conRiel();
    expect(ocupacionRiel(t, 'R1')).toEqual([{ dispositivoId: 'Q', desde: 2, hasta: 4, estado: 'existente' }]);
    expect(motivoNoEntra(t, 'R1', 0, 2, 'nuevo')).toBeNull();
    expect(motivoNoEntra(t, 'R1', 1, 2, 'nuevo')).toMatch(/ocupados/);
    expect(motivoNoEntra(t, 'R1', 11, 2, 'nuevo')).toMatch(/riel tiene 12/);
    expect(primerLugarLibre(t, 'R1', 3, 'nuevo')).toBe(4);
  });

  it('lo nuevo puede ir en el lugar de lo que se retira', () => {
    expect(coexisten('retirar', 'nuevo')).toBe(false);
    expect(coexisten('existente', 'nuevo')).toBe(true);
    expect(coexisten('existente', 'retirar')).toBe(true);
    const t = conRiel('retirar');
    expect(motivoNoEntra(t, 'R1', 2, 2, 'nuevo')).toBeNull();
    expect(motivoNoEntra(t, 'R1', 2, 2, 'existente')).toMatch(/ocupados/);
  });

  it('resumen de módulos: lo que se retira deja lugar para lo nuevo', () => {
    expect(resumenModulos(conRiel('existente'))).toEqual({ total: 12, existentes: 2, nuevos: 0, libresParaNuevo: 10, libresFinal: 10 });
    expect(resumenModulos(conRiel('retirar'))).toEqual({ total: 12, existentes: 0, nuevos: 0, libresParaNuevo: 12, libresFinal: 12 });
    expect(resumenModulos(conRiel('nuevo'))).toMatchObject({ nuevos: 2, libresParaNuevo: 12, libresFinal: 10 });
  });

  it('módulos libres en el estado final no cuentan lo que se retira', () => {
    expect(modulosLibresFinal(conRiel('existente'))).toBe(10);
    expect(modulosLibresFinal(conRiel('retirar'))).toBe(12);
  });
});

describe('operaciones de tableros', () => {
  const base = () => crearProyectoVacio({ tipoProyecto: 'reforma', generarId: ids() });

  it('agrega seccionales numerados, con su riel y el estado pedido', () => {
    let p = exito(agregarSeccional(base(), 'nuevo', ids()));
    p = exito(agregarSeccional(p, 'existente', () => `x${Math.random()}`));
    expect(p.tableros.map((t) => [t.nombre, t.tipo, t.estado])).toEqual([
      ['TG', 'general', 'existente'],
      ['TS1', 'seccional', 'nuevo'],
      ['TS2', 'seccional', 'existente'],
    ]);
    expect(p.tableros[1]?.rieles).toHaveLength(1);
    expect(p.tableros[1]?.alimentacion).toBeUndefined();
  });

  it('renombra sin repetir nombres ni dejarlo vacío', () => {
    const p = exito(agregarSeccional(base(), 'nuevo'));
    const ts = p.tableros[1]?.id ?? '';
    expect(exito(renombrarTablero(p, ts, '  TS Cocina ')).tableros[1]?.nombre).toBe('TS Cocina');
    expect(motivo(renombrarTablero(p, ts, 'tg'))).toMatch(/Ya hay un tablero/);
    expect(motivo(renombrarTablero(p, ts, ' '))).toMatch(/vacío/);
  });

  it('no borra el general; borra un seccional con lo que cuelga de él', () => {
    const p = proyecto({
      tableros: [
        tablero({ id: 'TG', dispositivos: [dispositivo('QF', 'termica-2p')], conductores: [salida('w', 'QF', 'C9')] }),
        seccional('TS1', { desde: 'TG', dispositivoId: 'QF', circuitoId: 'F1' }),
        seccional('TS2', { desde: 'TS1', dispositivoId: 'X', circuitoId: 'F2' }),
      ],
      circuitos: [
        circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1' }),
        circuito({ id: 'C9', tableroId: 'TS1' }),
      ],
      lineaGeneral: false,
    });
    p.planta.simbolos.push({ id: 's', tipo: 'toma', pos: [0, 0], rot: 0, circuitoId: 'C9', estado: 'nuevo' });
    p.planta.trazados.push({ id: 't', circuitoId: 'C9', puntos: [], estado: 'nuevo' });

    expect(motivo(borrarTablero(p, 'TG'))).toMatch(/general no se puede borrar/);
    const r = exito(borrarTablero(p, 'TS1'));
    expect(r.tableros.map((t) => t.id)).toEqual(['TG', 'TS2']);
    expect(r.tableros[1]?.alimentacion).toBeUndefined();
    expect(r.circuitos.map((c) => c.id)).toEqual(['F1']);
    expect(r.circuitos[0]?.alimentaTableroId).toBeUndefined();
    expect(r.tableros[0]?.conductores).toEqual([]);
    expect(r.planta.simbolos[0]?.circuitoId).toBeUndefined();
    expect(r.planta.trazados).toEqual([]);
  });

  it('factor de simultaneidad entre 0 y 1', () => {
    const p = base();
    const tg = p.tableros[0]?.id ?? '';
    expect(exito(cambiarFactorSimultaneidad(p, tg, 0.7)).tableros[0]?.factorSimultaneidad).toBe(0.7);
    expect(motivo(cambiarFactorSimultaneidad(p, tg, 1.2))).toMatch(/entre 0/);
  });
});

describe('gabinete y rieles', () => {
  function tgCon(dispositivos: Tablero['dispositivos']): Proyecto {
    return proyecto({
      tableros: [
        tablero({
          id: 'TG',
          gabinete: { filas: 2, modulosPorFila: 12, montaje: 'embutir', dimMm: null },
          rieles: [
            { id: 'R1', fila: 0, modulos: 12 },
            { id: 'R2', fila: 1, modulos: 12 },
          ],
          dispositivos,
        }),
      ],
    });
  }

  it('agregar filas crea rieles; cambiar módulos alarga todos los rieles', () => {
    const p = exito(cambiarGabinete(tgCon([]), 'TG', { filas: 3, modulosPorFila: 18 }, ids()));
    expect(p.tableros[0]?.rieles).toEqual([
      { id: 'R1', fila: 0, modulos: 18 },
      { id: 'R2', fila: 1, modulos: 18 },
      { id: 'n1', fila: 2, modulos: 18 },
    ]);
  });

  it('no deja sacar una fila con aparatos ni dejar aparatos fuera del riel', () => {
    const p = tgCon([{ ...dispositivo('Q', 'termica-2p'), rielId: 'R2', modulo: 9 }]);
    expect(motivo(cambiarGabinete(p, 'TG', { filas: 1 }))).toMatch(/fila 2 tiene aparatos/);
    expect(motivo(cambiarGabinete(p, 'TG', { modulosPorFila: 10 }))).toMatch(/fuera del riel/);
    expect(exito(cambiarGabinete(p, 'TG', { modulosPorFila: 11 })).tableros[0]?.rieles[1]?.modulos).toBe(11);
  });

  it('valida límites y medidas', () => {
    expect(motivo(cambiarGabinete(tgCon([]), 'TG', { filas: 0 }))).toMatch(/filas/);
    expect(motivo(cambiarGabinete(tgCon([]), 'TG', { modulosPorFila: 2.5 }))).toMatch(/módulos/);
    expect(motivo(cambiarGabinete(tgCon([]), 'TG', { dimMm: { ancho: 0, alto: 1, prof: 1 } }))).toMatch(/medidas/);
  });
});

describe('aparatos', () => {
  function vacio(): Proyecto {
    return proyecto({ tableros: [tablero({ id: 'TG', rieles: [{ id: 'R1', fila: 0, modulos: 6 }, { id: 'R2', fila: 1, modulos: 6 }] })] });
  }

  it('agrega con los parámetros por defecto y avisa si no entra', () => {
    const p = exito(agregarDispositivo(vacio(), { tableroId: 'TG', catalogoId: 'termica-1p', rielId: 'R1', modulo: 0, estado: 'nuevo' }, ids()));
    expect(p.tableros[0]?.dispositivos).toEqual([
      { id: 'n1', catalogoId: 'termica-1p', rielId: 'R1', modulo: 0, estado: 'nuevo', params: { in: null, curva: null, icn: 4500 } },
    ]);
    expect(motivo(agregarDispositivo(p, { tableroId: 'TG', catalogoId: 'termica-2p', rielId: 'R1', modulo: 0, estado: 'nuevo' }))).toMatch(/ocupados/);
    expect(motivo(agregarDispositivo(p, { tableroId: 'TG', catalogoId: 'termica-4p', rielId: 'R1', modulo: 3, estado: 'nuevo' }))).toMatch(/No entra/);
    expect(motivo(agregarDispositivo(p, { tableroId: 'TG', catalogoId: 'fusible', rielId: 'R1', modulo: 3, estado: 'nuevo' }))).toMatch(/catálogo/);
  });

  it('mueve con snap a módulos y sin superponer', () => {
    let p = exito(agregarDispositivo(vacio(), { tableroId: 'TG', catalogoId: 'termica-2p', rielId: 'R1', modulo: 0, estado: 'nuevo' }, () => 'A'));
    p = exito(agregarDispositivo(p, { tableroId: 'TG', catalogoId: 'termica-2p', rielId: 'R1', modulo: 2, estado: 'nuevo' }, () => 'B'));
    expect(motivo(moverDispositivo(p, 'TG', 'A', 'R1', 1))).toMatch(/ocupados/);
    const m = exito(moverDispositivo(p, 'TG', 'A', 'R2', 4));
    expect(m.tableros[0]?.dispositivos.find((d) => d.id === 'A')).toMatchObject({ rielId: 'R2', modulo: 4 });
    expect(moverDispositivo(p, 'TG', 'A', 'R1', 0)).toEqual({ ok: true, proyecto: p, ids: ['A'] });
  });

  it('duplica a la derecha o en otro riel, con el estado del modo', () => {
    let p = exito(agregarDispositivo(vacio(), { tableroId: 'TG', catalogoId: 'termica-2p', rielId: 'R1', modulo: 0, estado: 'existente' }, () => 'A'));
    p = exito(duplicarDispositivos(p, 'TG', ['A'], 'nuevo', () => 'A2'));
    p = exito(duplicarDispositivos(p, 'TG', ['A'], 'nuevo', () => 'A3'));
    p = exito(duplicarDispositivos(p, 'TG', ['A'], 'nuevo', () => 'A4'));
    const pos = (id: string) => p.tableros[0]?.dispositivos.find((d) => d.id === id);
    expect(pos('A2')).toMatchObject({ rielId: 'R1', modulo: 2, estado: 'nuevo' });
    expect(pos('A3')).toMatchObject({ rielId: 'R1', modulo: 4 });
    expect(pos('A4')).toMatchObject({ rielId: 'R2', modulo: 0 });
    for (let i = 0; i < 2; i++) p = exito(duplicarDispositivos(p, 'TG', ['A'], 'nuevo'));
    expect(motivo(duplicarDispositivos(p, 'TG', ['A'], 'nuevo'))).toMatch(/No hay lugar/);
  });

  it('borra aparatos con sus cables, salvo una salida que alimenta un seccional', () => {
    const p = proyecto({
      tableros: [
        tablero({ id: 'TG', dispositivos: [dispositivo('Q1', 'termica-1p'), dispositivo('QF', 'termica-2p')], conductores: [salida('w', 'Q1', 'C1')] }),
        seccional('TS1', { desde: 'TG', dispositivoId: 'QF', circuitoId: 'F1' }),
      ],
    });
    const r = exito(borrarDispositivos(p, 'TG', ['Q1']));
    expect(r.tableros[0]?.dispositivos.map((d) => d.id)).toEqual(['QF']);
    expect(r.tableros[0]?.conductores).toEqual([]);
    expect(motivo(borrarDispositivos(p, 'TG', ['QF']))).toMatch(/alimenta a "TS1"/);
  });

  it('parámetros y etiqueta', () => {
    let p = exito(agregarDispositivo(vacio(), { tableroId: 'TG', catalogoId: 'termica-1p', rielId: 'R1', modulo: 0, estado: 'nuevo' }, () => 'A'));
    p = exito(cambiarParam(p, 'TG', 'A', 'in', 16));
    p = exito(cambiarEtiqueta(p, 'TG', 'A', ' Luces cocina '));
    expect(p.tableros[0]?.dispositivos[0]).toMatchObject({ params: { in: 16 }, etiqueta: 'Luces cocina' });
    expect(motivo(cambiarParam(p, 'TG', 'A', 'idn', 30))).toMatch(/no es un parámetro/);
    expect('etiqueta' in (exito(cambiarEtiqueta(p, 'TG', 'A', '')).tableros[0]?.dispositivos[0] ?? {})).toBe(false);
  });
});

describe('cambio de estado', () => {
  it('cambia varios elementos a la vez y no los borra', () => {
    const p = proyecto({
      tableros: [tablero({ id: 'TG', estado: 'existente', dispositivos: [dispositivo('A', 'termica-1p', {}, 'existente'), dispositivo('B', 'termica-1p', {}, 'existente')] })],
    });
    p.tableros[0]?.dispositivos.forEach((d, i) => Object.assign(d, { rielId: 'riel-1', modulo: i }));
    const t0 = p.tableros[0];
    if (t0) t0.rieles = [{ id: 'riel-1', fila: 0, modulos: 12 }];
    const r = exito(
      cambiarEstado(
        p,
        [
          { tipo: 'dispositivo', tableroId: 'TG', id: 'A' },
          { tipo: 'dispositivo', tableroId: 'TG', id: 'B' },
          { tipo: 'tablero', id: 'TG' },
        ],
        'retirar',
      ),
    );
    expect(r.tableros[0]?.estado).toBe('retirar');
    expect(r.tableros[0]?.dispositivos.map((d) => d.estado)).toEqual(['retirar', 'retirar']);
  });

  it('no deja que un retirar pase a existente si hay un nuevo en su lugar', () => {
    const p = proyecto({
      tableros: [
        tablero({
          id: 'TG',
          rieles: [{ id: 'R1', fila: 0, modulos: 12 }],
          dispositivos: [
            { ...dispositivo('Viejo', 'termica-1p', {}, 'retirar'), rielId: 'R1', modulo: 0 },
            { ...dispositivo('Nuevo', 'termica-1p', {}, 'nuevo'), rielId: 'R1', modulo: 0 },
          ],
        }),
      ],
    });
    expect(motivo(cambiarEstado(p, [{ tipo: 'dispositivo', tableroId: 'TG', id: 'Viejo' }], 'existente'))).toMatch(/superpuesto/);
  });
});
