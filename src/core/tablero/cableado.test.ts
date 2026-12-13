import { circuitoVacio } from '../model/fabricas.ts';
import { describe, expect, it } from 'vitest';
import { proyecto, SUMINISTRO_IT, SUMINISTRO_MONO, SUMINISTRO_TRI, tablero } from '../../../tests/helpers/constructores.ts';
import type { Dispositivo, Proyecto, Suministro, Tablero } from '../model/tipos.ts';
import { construirGrafo } from '../topologia/grafo.ts';
import { validarTablero } from '../topologia/validaciones.ts';
import { vincularSeccional } from './circuitos.ts';
import { NORMA_UTE } from '../norma/ute.ts';
import {
  agregarConductor,
  agregarEntrada,
  agregarPeine,
  agregarSalidaCircuito,
  borrarConductores,
  cambiarConductor,
  cambiarPeine,
  cambiarSuministro,
  colorDeConductor,
  funcionSugerida,
  largoPeineSugerido,
  type DatosCable,
} from './cableado.ts';
import { cambiarEstado, type ResultadoOperacion } from './operaciones.ts';

const ap = (id: string, catalogoId: string, modulo: number, rielId = 'R1'): Dispositivo => ({
  id,
  catalogoId,
  rielId,
  modulo,
  estado: 'nuevo',
  params: {},
});

function base(suministro: Suministro = SUMINISTRO_MONO, dispositivos?: Dispositivo[]): Proyecto {
  return proyecto({
    suministro,
    tableros: [
      tablero({
        id: 'TG',
        rieles: [{ id: 'R1', fila: 0, modulos: 12 }],
        dispositivos: dispositivos ?? [ap('G', 'general-2p', 0), ap('T1', 'termica-1pn', 2), ap('T2', 'termica-1pn', 4), ap('PB', 'bornera-pe-8', 6)],
      }),
    ],
    lineaGeneral: false,
  });
}

const cable: DatosCable = { funcion: 'L1', seccionMm2: 2.5, terminalDesde: 'puntera', terminalHasta: 'puntera', estado: 'nuevo' };
const ids = () => {
  let n = 0;
  return () => `n${++n}`;
};
const exito = (r: ResultadoOperacion): Proyecto => {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
};
const motivo = (r: ResultadoOperacion): string => (r.ok ? 'ok' : r.motivo);
const tg = (p: Proyecto): Tablero => p.tableros[0] as Tablero;
const borne = (elementoId: string, borneId: string) => ({ tipo: 'borne' as const, elementoId, borneId });

describe('cables', () => {
  it('conecta borne a borne con color automático', () => {
    const p = exito(agregarConductor(base(), 'TG', borne('G', '2'), borne('T1', '1'), cable, ids()));
    expect(tg(p).conductores).toEqual([{ id: 'n1', desde: borne('G', '2'), hasta: borne('T1', '1'), ...cable, color: null }]);
  });

  it('rechaza bornes inexistentes, el mismo borne, cables repetidos y sección sin elegir', () => {
    const p = exito(agregarConductor(base(), 'TG', borne('G', '2'), borne('T1', '1'), cable));
    expect(motivo(agregarConductor(p, 'TG', borne('G', '9'), borne('T1', '1'), cable))).toMatch(/no existe/);
    expect(motivo(agregarConductor(p, 'TG', borne('G', '2'), borne('G', '2'), cable))).toMatch(/otro borne/);
    expect(motivo(agregarConductor(p, 'TG', borne('T1', '1'), borne('G', '2'), cable))).toMatch(/Ya hay un cable/);
    expect(motivo(agregarConductor(p, 'TG', borne('G', '4'), borne('T1', '3'), { ...cable, seccionMm2: NaN }))).toMatch(/sección/);
  });

  it('cambia función, sección o color, y borra', () => {
    let p = exito(agregarConductor(base(), 'TG', borne('G', '4'), borne('T1', '3'), cable, () => 'c'));
    p = exito(cambiarConductor(p, 'TG', 'c', { funcion: 'N', color: 'violeta' }));
    expect(tg(p).conductores[0]).toMatchObject({ funcion: 'N', color: 'violeta' });
    expect(motivo(cambiarConductor(p, 'TG', 'c', { seccionMm2: 0 }))).toMatch(/mayor que 0/);
    expect(tg(exito(borrarConductores(p, 'TG', ['c']))).conductores).toEqual([]);
  });

  it('cambia el estado de cables y peines junto con aparatos', () => {
    let p = exito(agregarConductor(base(), 'TG', borne('G', '2'), borne('T1', '1'), cable, () => 'c'));
    p = exito(agregarPeine(p, 'TG', { catalogoId: 'peine-2p-pin', rielId: 'R1', modulo: 2, largoModulos: 4, lado: 'superior', seccionEquivalenteMm2: null, estado: 'nuevo' }, () => 'P'));
    p = exito(
      cambiarEstado(
        p,
        [
          { tipo: 'conductor', tableroId: 'TG', id: 'c' },
          { tipo: 'peine', tableroId: 'TG', id: 'P' },
        ],
        'retirar',
      ),
    );
    expect(tg(p).conductores[0]?.estado).toBe('retirar');
    expect(tg(p).peines[0]?.estado).toBe('retirar');
  });
});

describe('salida a circuito', () => {
  it('crea el circuito con nombre y tipo, sin datos eléctricos', () => {
    const p = exito(agregarSalidaCircuito(base(), 'TG', { elementoId: 'T1', borneId: '2' }, { ...cable, nombre: ' Luces ', tipo: 'iluminacion' }, ids()));
    expect(p.circuitos).toEqual([
      {
        id: 'n1',
        nombre: 'Luces',
        estado: 'nuevo',
        tableroId: 'TG',
        tipo: 'iluminacion',
        fases: ['L1'],
        potenciaW: null,
        cosPhi: null,
        factorDemanda: null,
        metodoInstalacion: null,
        aislacion: null,
        conductoresCargados: 2,
        agrupamiento: null,
        tempAmbienteC: null,
        longitud: { modo: 'manual', m: null },
        receptores: '',
        tipoReceptor: null,
        comando: null,
        elementoArranque: '',
        conducto: { material: '', emplazamiento: '', diametroMm: null, tipo: null },
      },
    ]);
    expect(tg(p).conductores[0]?.hasta).toEqual({ tipo: 'salida', circuitoId: 'n1' });
  });

  it('suma conductores a un circuito existente y le agrega las fases', () => {
    let p = exito(agregarSalidaCircuito(base(SUMINISTRO_IT), 'TG', { elementoId: 'T1', borneId: '2' }, { ...cable, nombre: 'Horno', tipo: 'uso_especifico' }, () => 'C'));
    p = exito(agregarSalidaCircuito(p, 'TG', { elementoId: 'T1', borneId: '4' }, { ...cable, funcion: 'L2', circuitoId: 'C' }, () => 'c2'));
    p = exito(agregarSalidaCircuito(p, 'TG', { elementoId: 'PB', borneId: 'T1' }, { ...cable, funcion: 'PE', circuitoId: 'C' }, () => 'c3'));
    expect(p.circuitos).toHaveLength(1);
    expect(p.circuitos[0]?.fases).toEqual(['L1', 'L2']);
    expect(tg(p).conductores).toHaveLength(3);
  });

  it('pide nombre para un circuito nuevo', () => {
    expect(motivo(agregarSalidaCircuito(base(), 'TG', { elementoId: 'T1', borneId: '2' }, { ...cable, nombre: '' }))).toMatch(/nombre/);
  });
});

describe('peines', () => {
  const peine = { catalogoId: 'peine-2p-pin', rielId: 'R1', modulo: 2, largoModulos: 4, lado: 'superior' as const, seccionEquivalenteMm2: null, estado: 'nuevo' as const };

  it('entra en el riel y no se superpone con otro del mismo lado', () => {
    const p = exito(agregarPeine(base(), 'TG', peine, () => 'P'));
    expect(motivo(agregarPeine(p, 'TG', { ...peine, modulo: 4 }))).toMatch(/Ya hay un peine/);
    expect(motivo(agregarPeine(p, 'TG', { ...peine, modulo: 4, lado: 'inferior' }))).toBe('ok');
    expect(motivo(agregarPeine(p, 'TG', { ...peine, modulo: 10, lado: 'inferior' }))).toMatch(/no entra/);
    expect(motivo(cambiarPeine(p, 'TG', 'P', { largoModulos: 0 }))).toMatch(/largo/);
    expect(tg(exito(cambiarPeine(p, 'TG', 'P', { seccionEquivalenteMm2: 10 }))).peines[0]?.seccionEquivalenteMm2).toBe(10);
  });

  it('sugiere el largo hasta el último aparato que acepta peine', () => {
    // G(0-1) T1(2-3) T2(4-5) y la bornera PE (6-9) no acepta peine.
    expect(largoPeineSugerido(tg(base()), 'R1', 2)).toBe(4);
    expect(largoPeineSugerido(tg(base()), 'R1', 0)).toBe(6);
    expect(largoPeineSugerido(tg(base()), 'R1', 11)).toBe(1);
  });
});

describe('suministro', () => {
  it('cambia el esquema de tierra y valida las tensiones', () => {
    expect(exito(cambiarSuministro(base(), { esquemaTierra: 'IT', tensionFF: 220 })).suministro).toMatchObject({ esquemaTierra: 'IT', tensionFF: 220 });
    expect(motivo(cambiarSuministro(base(), { tensionFN: 0 }))).toMatch(/tensiones/);
  });
});

describe('función sugerida', () => {
  it('por el polo y el sistema del tablero', () => {
    expect(funcionSugerida(base(), tg(base()), 'T1', '1')).toBe('L1');
    expect(funcionSugerida(base(), tg(base()), 'T1', '3')).toBe('N');
    expect(funcionSugerida(base(), tg(base()), 'PB', 'T4')).toBe('PE');
    // IT: el "N" de un aparato es la segunda fase.
    expect(funcionSugerida(base(SUMINISTRO_IT), tg(base(SUMINISTRO_IT)), 'T1', '3')).toBe('L2');
    // Trifásico: cada polo de un 4P es una fase distinta.
    const tri = base(SUMINISTRO_TRI, [ap('G4', 'general-4p', 0)]);
    expect(['1', '3', '5'].map((b) => funcionSugerida(tri, tg(tri), 'G4', b))).toEqual(['L1', 'L2', 'L3']);
  });

  it('respeta la función que ya tiene la red del borne', () => {
    const p = exito(agregarConductor(base(SUMINISTRO_TRI), 'TG', borne('G', '2'), borne('T1', '1'), { ...cable, funcion: 'L3' }));
    expect(funcionSugerida(p, tg(p), 'T1', '1')).toBe('L3');
  });
});

describe('color automático (RBT cap. II 3.2 i: R rojo, S blanco, T marrón, N azul claro, PE verde/amarillo)', () => {
  const norma = NORMA_UTE.norma;
  const colorDe = (p: Proyecto) => colorDeConductor(p, tg(p), tg(p).conductores[0] as never, norma).clave;

  it('monofásico: la fase lleva el color de la fase de la red que toma; neutro celeste', () => {
    const p = exito(agregarConductor(base(), 'TG', borne('G', '2'), borne('T1', '1'), cable));
    expect(colorDe(p)).toBe('rojo'); // SUMINISTRO_MONO toma R
    // Si el suministro toma la fase S, se sugiere L2 y el cable sale blanco.
    const enS = base({ ...SUMINISTRO_MONO, fasesMonofasico: ['L2'] });
    expect(funcionSugerida(enS, tg(enS), 'T1', '1')).toBe('L2');
    const s = exito(agregarConductor(enS, 'TG', borne('G', '2'), borne('T1', '1'), { ...cable, funcion: 'L2' }));
    expect(colorDe(s)).toBe('blanco');
    const n = exito(agregarConductor(base(), 'TG', borne('G', '4'), borne('T1', '3'), { ...cable, funcion: 'N' }));
    expect(colorDe(n)).toBe('celeste');
  });

  it('IT: cada fase con su color, también en el monofásico entre fases', () => {
    const p1 = exito(agregarConductor(base(SUMINISTRO_IT), 'TG', borne('G', '2'), borne('T1', '1'), cable));
    const p2 = exito(agregarConductor(base(SUMINISTRO_IT), 'TG', borne('G', '4'), borne('T1', '3'), { ...cable, funcion: 'L2' }));
    const itMono: Suministro = { ...SUMINISTRO_IT, tipo: 'monofasico', fasesMonofasico: ['L2', 'L3'] };
    const m1 = exito(agregarConductor(base(itMono), 'TG', borne('G', '2'), borne('T1', '1'), { ...cable, funcion: 'L2' }));
    const m2 = exito(agregarConductor(base(itMono), 'TG', borne('G', '4'), borne('T1', '3'), { ...cable, funcion: 'L3' }));
    expect([colorDe(m1), colorDe(m2)]).toEqual(['blanco', 'marron']);
    expect([colorDe(p1), colorDe(p2)]).toEqual(['rojo', 'blanco']);
  });

  it('trifásico RST: rojo, blanco y marrón; N celeste; PE verde/amarillo', () => {
    const tri = (f: 'L1' | 'L2' | 'L3' | 'N' | 'PE') =>
      colorDe(exito(agregarConductor(base(SUMINISTRO_TRI), 'TG', borne('G', '2'), borne('T1', '1'), { ...cable, funcion: f })));
    expect(['L1', 'L2', 'L3'].map((f) => tri(f as 'L1'))).toEqual(['rojo', 'blanco', 'marron']);
    expect(tri('N')).toBe('celeste');
    expect(tri('PE')).toBe('verde_amarillo');
  });

  it('una salida toma el color del sistema de su circuito', () => {
    // Circuito monofásico que sale de un tablero trifásico: fase blanca.
    const p = exito(agregarSalidaCircuito(base(SUMINISTRO_TRI), 'TG', { elementoId: 'T1', borneId: '2' }, { ...cable, funcion: 'L2', nombre: 'Luces' }));
    expect(colorDe(p)).toBe('blanco');
  });

  it('un color elegido a mano manda', () => {
    const p = exito(agregarConductor(base(), 'TG', borne('G', '2'), borne('T1', '1'), cable, () => 'c'));
    const conColor = exito(cambiarConductor(p, 'TG', 'c', { color: 'violeta' }));
    expect(colorDeConductor(conColor, tg(conColor), tg(conColor).conductores[0] as never, norma)).toEqual({ clave: 'violeta', automatico: false });
  });
});

describe('suministro: fases del monofásico y tensiones de UTE', () => {
  it('un proyecto nuevo arranca con las tensiones de UTE y la fase S (blanco)', async () => {
    const { crearProyectoVacio } = await import('../model/fabricas.ts');
    const tt = crearProyectoVacio({ tipoProyecto: 'obra_nueva', esquemaTierra: 'TT' }).suministro;
    expect([tt.tensionFN, tt.tensionFF, tt.fasesMonofasico]).toEqual([230, 400, ['L2']]);
    const it = crearProyectoVacio({ tipoProyecto: 'obra_nueva', esquemaTierra: 'IT' }).suministro;
    expect([it.tensionFF, it.fasesMonofasico]).toEqual([230, ['L1', 'L2']]);
  });

  it('cambiar la fase que toma el monofásico pasa los cables y los circuitos a la fase nueva', () => {
    let p = exito(agregarConductor(base(), 'TG', borne('G', '2'), borne('T1', '1'), cable, () => 'c1'));
    p = exito(agregarConductor(p, 'TG', borne('G', '4'), borne('T1', '3'), { ...cable, funcion: 'N' }, () => 'c2'));
    p = { ...p, circuitos: [{ ...circuitoVacio('C1', 'Luces', 'iluminacion', 'TG', 'nuevo', ['L1']) }] };
    const r = exito(cambiarSuministro(p, { fasesMonofasico: ['L3'] }));
    expect(tg(r).conductores.map((c) => c.funcion)).toEqual(['L3', 'N']);
    expect(r.circuitos[0]?.fases).toEqual(['L3']);
    expect(motivo(cambiarSuministro(p, { fasesMonofasico: ['L1', 'L2'] }))).toMatch(/una sola fase/);
  });

  it('pasar a IT suma la fase siguiente y, si eran las de UTE, cambia las tensiones; la fase que estaba queda', () => {
    const p = { ...base({ ...SUMINISTRO_MONO, tensionFN: 230, tensionFF: 400, fasesMonofasico: ['L2'] }) };
    const conCable = exito(agregarConductor(p, 'TG', borne('G', '2'), borne('T1', '1'), { ...cable, funcion: 'L2' }));
    const it = exito(cambiarSuministro(conCable, { esquemaTierra: 'IT' }));
    expect(it.suministro.fasesMonofasico).toEqual(['L2', 'L3']);
    expect([it.suministro.tensionFN, it.suministro.tensionFF]).toEqual([133, 230]);
    expect(tg(it).conductores[0]?.funcion).toBe('L2');
    // Tensiones a mano: no se tocan.
    const aMano = exito(cambiarSuministro(base(), { esquemaTierra: 'IT' }));
    expect([aMano.suministro.tensionFN, aMano.suministro.tensionFF]).toEqual([220, 380]);
    // Elegir otro par: la que sigue queda, la que sale pasa a la que entra.
    const otroPar = exito(cambiarSuministro(it, { fasesMonofasico: ['L1', 'L2'] }));
    expect(tg(otroPar).conductores[0]?.funcion).toBe('L2');
  });
});

describe('línea general y suministro', () => {
  const conLinea = (s: Suministro) => proyecto({ suministro: s, tableros: [tablero({ id: 'TG' })] });
  const linea = (p: Proyecto) => p.circuitos.find((c) => c.tipo === 'linea_general');

  it('la línea general sigue las fases del suministro', () => {
    let p = conLinea(SUMINISTRO_MONO);
    expect(linea(p)?.fases).toEqual(['L1']);
    let r = cambiarSuministro(p, { fasesMonofasico: ['L3'] });
    if (!r.ok) throw new Error(r.motivo);
    p = r.proyecto;
    expect(linea(p)).toMatchObject({ fases: ['L3'], conductoresCargados: 2 });
    r = cambiarSuministro(p, { tipo: 'trifasico' });
    if (!r.ok) throw new Error(r.motivo);
    expect(linea(r.proyecto)).toMatchObject({ fases: ['L1', 'L2', 'L3'], conductoresCargados: 3 });
  });

  it('carga y borra la potencia contratada y la In del ICP', () => {
    const p = conLinea(SUMINISTRO_MONO);
    let r = cambiarSuministro(p, { potenciaContratadaKW: 9.2, inIcpA: 40 });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.proyecto.suministro).toMatchObject({ potenciaContratadaKW: 9.2, inIcpA: 40 });
    r = cambiarSuministro(r.proyecto, { potenciaContratadaKW: null, inIcpA: null });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.proyecto.suministro.potenciaContratadaKW).toBeUndefined();
    expect(r.proyecto.suministro.inIcpA).toBeNull();
    expect(cambiarSuministro(p, { potenciaContratadaKW: -1 }).ok).toBe(false);
  });
});

describe('salida a circuito: lo que no va por una salida', () => {
  it('no deja cablear una salida a la línea general', () => {
    const p = proyecto({ tableros: [tablero({ id: 'TG', rieles: [{ id: 'R1', fila: 0, modulos: 12 }], dispositivos: [{ id: 'T1', catalogoId: 'termica-1pn', rielId: 'R1', modulo: 0, estado: 'nuevo', params: {} }] })] });
    const r = agregarSalidaCircuito(p, 'TG', { elementoId: 'T1', borneId: '2' }, { funcion: 'L1', seccionMm2: 2.5, terminalDesde: 'puntera', terminalHasta: 'ninguno', estado: 'nuevo', circuitoId: 'LG' });
    expect(r.ok ? 'salió bien' : r.motivo).toMatch(/cableala como entrada del tablero/);
  });
});

describe('entre tableros: entrada del tablero y alimentador', () => {
  const cableE: DatosCable = { funcion: 'L1', seccionMm2: 6, terminalDesde: 'puntera', terminalHasta: 'ninguno', estado: 'nuevo' };
  /** TG con general y térmica; TS1 con un diferencial, vinculado a la general del TG. */
  function dos(): Proyecto {
    const p = proyecto({
      tableros: [
        tablero({ id: 'TG', rieles: [{ id: 'R1', fila: 0, modulos: 12 }], dispositivos: [ap('IG', 'general-2p', 0), ap('T1', 'termica-1pn', 2)] }),
        tablero({ id: 'TS1', tipo: 'seccional', rieles: [{ id: 'R1', fila: 0, modulos: 12 }], dispositivos: [ap('ID', 'diferencial-2p', 0)] }),
      ],
      lineaGeneral: false,
    });
    return exito(vincularSeccional(p, 'TS1', 'TG', 'IG', 'nuevo', () => 'A1'));
  }

  it('cablea la entrada del seccional hasta los bornes de arriba del diferencial', () => {
    let p = exito(agregarEntrada(dos(), 'TS1', { elementoId: 'ID', borneId: '1' }, cableE, () => 'e1'));
    p = exito(agregarEntrada(p, 'TS1', { elementoId: 'ID', borneId: '3' }, { ...cableE, funcion: 'N' }, () => 'e2'));
    const ts = p.tableros.find((t) => t.id === 'TS1') as Tablero;
    expect(ts.conductores[0]).toMatchObject({ desde: { tipo: 'entrada' }, hasta: { tipo: 'borne', elementoId: 'ID', borneId: '1' }, terminalHasta: 'puntera' });
    // En el grafo, la fase y el neutro que entran son nodos distintos.
    const g = construirGrafo(ts);
    expect(g.nodos.get('e:L1')?.tipo).toBe('entrada');
    expect(g.redDe.get('e:L1')).not.toBe(g.redDe.get('e:N'));
    // Los bornes de arriba ya no quedan sin conectar.
    const sueltos = validarTablero(p, ts, NORMA_UTE.norma).filter((x) => x.codigo === 'borne_sin_conectar').map((x) => x.borneId);
    expect(sueltos.sort()).toEqual(['2', '4']);
    expect(motivo(agregarEntrada(p, 'TS1', { elementoId: 'ID', borneId: '1' }, cableE))).toMatch(/ya tiene un cable de la entrada/);
    expect(motivo(agregarEntrada(p, 'TS1', { elementoId: 'ID', borneId: '9' }, cableE))).toMatch(/no existe/);
  });

  it('el alimentador sale solo del aparato con el que se vinculó el seccional', () => {
    const p = exito(agregarSalidaCircuito(dos(), 'TG', { elementoId: 'IG', borneId: '2' }, { ...cableE, circuitoId: 'A1' }, () => 's1'));
    const tg = p.tableros.find((t) => t.id === 'TG') as Tablero;
    expect(tg.conductores.at(-1)).toMatchObject({ desde: { elementoId: 'IG', borneId: '2' }, hasta: { tipo: 'salida', circuitoId: 'A1' } });
    expect(motivo(agregarSalidaCircuito(dos(), 'TG', { elementoId: 'T1', borneId: '2' }, { ...cableE, circuitoId: 'A1' }))).toMatch(/sale de otro aparato/);
  });

  it('al cambiar la salida del seccional se sacan los cables del alimentador del aparato anterior', () => {
    let p = exito(agregarSalidaCircuito(dos(), 'TG', { elementoId: 'IG', borneId: '2' }, { ...cableE, circuitoId: 'A1' }, () => 's1'));
    p = exito(vincularSeccional(p, 'TS1', 'TG', 'IG', 'nuevo'));
    expect(p.tableros.find((t) => t.id === 'TG')?.conductores.map((c) => c.id)).toEqual(['s1']);
    p = exito(vincularSeccional(p, 'TS1', 'TG', 'T1', 'nuevo'));
    expect(p.tableros.find((t) => t.id === 'TG')?.conductores).toEqual([]);
  });
});
