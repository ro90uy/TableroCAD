/**
 * Criterio de aceptación de la Fase 3 (docs/05-PLAN-DE-TRABAJO.md): el grafo
 * de topología del tablero de prueba es correcto y las validaciones marcan
 * los errores sembrados.
 *
 * Tablero de prueba (monofásico, TT):
 *   Fila 1: G general 2P · D diferencial 2P · T1 y T2 térmicas 1P+N con un peine 2P arriba
 *   Fila 2: T3 térmica 1P+N (sin diferencial) · NB bornera de neutro · PB bornera de tierra
 *   G → D → T1 (y por el peine, T2). G → T3 directo.
 *   Salidas: C1 (T1, con PE), C2 (T2), C3 (T3, tomacorrientes).
 *
 * Errores sembrados:
 *   E1 función: cable PE en el borne N de T3.
 *   E2 sección: cable de 25 mm² en la bornera de neutro (admite 16).
 *   E3 sin diferencial: C3 cuelga de T3, alimentada directo del general.
 *   E4 cortocircuito: un cable N de la bornera de neutro al borne de fase de T2.
 *   E5 bornes sin conectar: arriba del general (no hay acometida) y abajo del N de T3.
 */
import { describe, expect, it } from 'vitest';
import type { Conductor, Dispositivo, ExtremoConductor, Funcion } from '../../src/core/model/tipos.ts';
import { aparatosAguasArriba, construirGrafo, idBorne, idPolosPeine, idSalida } from '../../src/core/topologia/grafo.ts';
import { validarTablero } from '../../src/core/topologia/validaciones.ts';
import { circuito, proyecto, SUMINISTRO_MONO, tablero } from '../helpers/constructores.ts';
import { normaPrueba } from '../helpers/normaPrueba.ts';

const ap = (id: string, catalogoId: string, rielId: string, modulo: number): Dispositivo => ({
  id,
  catalogoId,
  rielId,
  modulo,
  estado: 'nuevo',
  params: {},
});
const b = (elementoId: string, borneId: string): ExtremoConductor => ({ tipo: 'borne', elementoId, borneId });
const s = (circuitoId: string): ExtremoConductor => ({ tipo: 'salida', circuitoId });
let n = 0;
const cable = (desde: ExtremoConductor, hasta: ExtremoConductor, funcion: Funcion, seccionMm2: number, id = `c${++n}`): Conductor => ({
  id,
  desde,
  hasta,
  funcion,
  estado: 'nuevo',
  seccionMm2,
  color: null,
  terminalDesde: 'puntera',
  terminalHasta: 'puntera',
});

function tableroDePrueba(conErrores = true) {
  const t = tablero({
    id: 'TG',
    gabinete: { filas: 2, modulosPorFila: 12, montaje: 'embutir', dimMm: null },
    rieles: [
      { id: 'R1', fila: 0, modulos: 12 },
      { id: 'R2', fila: 1, modulos: 12 },
    ],
    dispositivos: [
      ap('G', 'general-2p', 'R1', 0),
      ap('D', 'diferencial-2p', 'R1', 2),
      ap('T1', 'termica-1pn', 'R1', 4),
      ap('T2', 'termica-1pn', 'R1', 6),
      ap('T3', 'termica-1pn', 'R2', 0),
      ap('NB', 'bornera-n-8', 'R2', 2),
      ap('PB', 'bornera-pe-8', 'R2', 6),
    ],
    peines: [{ id: 'P', catalogoId: 'peine-2p-pin', rielId: 'R1', modulo: 4, largoModulos: 4, lado: 'superior', seccionEquivalenteMm2: null, estado: 'nuevo' }],
    conductores: [
      cable(b('G', '2'), b('D', '1'), 'L1', 6, 'g-d-l'),
      cable(b('G', '4'), b('D', '3'), 'N', 6, 'g-d-n'),
      cable(b('D', '2'), b('T1', '1'), 'L1', 6, 'd-t1-l'),
      cable(b('D', '4'), b('T1', '3'), 'N', 6, 'd-t1-n'),
      cable(b('T1', '2'), s('C1'), 'L1', 2.5),
      cable(b('T1', '4'), s('C1'), 'N', 2.5),
      cable(b('PB', 'T1'), s('C1'), 'PE', 2.5),
      cable(b('T2', '2'), s('C2'), 'L1', 2.5),
      cable(b('T2', '4'), s('C2'), 'N', 2.5),
      cable(b('G', '2'), b('T3', '1'), 'L1', 4, 'g-t3'),
      cable(b('T3', '2'), s('C3'), 'L1', 2.5),
      // Errores sembrados.
      ...(conErrores
        ? [
            cable(b('PB', 'T3'), b('T3', '3'), 'PE', 2.5, 'E1'),
            cable(b('NB', 'T1'), b('G', '4'), 'N', 25, 'E2'),
            cable(b('NB', 'T2'), b('T2', '1'), 'N', 2.5, 'E4'),
          ]
        : []),
    ],
  });
  return proyecto({
    suministro: SUMINISTRO_MONO,
    tableros: [t],
    circuitos: [
      circuito({ id: 'C1', nombre: 'Luces', tableroId: 'TG', tipo: 'iluminacion' }),
      circuito({ id: 'C2', nombre: 'Tomas cocina', tableroId: 'TG', tipo: 'tomacorrientes' }),
      circuito({ id: 'C3', nombre: 'Tomas patio', tableroId: 'TG', tipo: 'tomacorrientes' }),
    ],
  });
}

describe('grafo de topología del tablero de prueba (sin los errores sembrados)', () => {
  const p = tableroDePrueba(false);
  const t = p.tableros[0];
  if (!t) throw new Error('fixture');
  const g = construirGrafo(t);
  const red = (nodo: string) => g.redes[g.redDe.get(nodo) ?? -1];
  const mismaRed = (a: string, c: string) => g.redDe.get(a) !== undefined && g.redDe.get(a) === g.redDe.get(c);

  it('el peine 2P reparte la fase y el neutro del diferencial a T1 y T2, alternando', () => {
    expect(mismaRed(idBorne('D', '2'), idBorne('T1', '1'))).toBe(true);
    expect(mismaRed(idBorne('T1', '1'), idPolosPeine('P', 0))).toBe(true);
    expect(mismaRed(idBorne('T1', '1'), idBorne('T2', '1'))).toBe(true);
    expect(mismaRed(idBorne('D', '4'), idBorne('T2', '3'))).toBe(true);
    expect(mismaRed(idBorne('T1', '1'), idBorne('T1', '3'))).toBe(false);
  });

  it('los aparatos no unen redes: el de arriba y el de abajo de un polo son redes distintas', () => {
    expect(mismaRed(idBorne('T1', '1'), idBorne('T1', '2'))).toBe(false);
    expect(mismaRed(idBorne('T1', '2'), idSalida('C1', 'L1'))).toBe(true);
  });

  it('la bornera une todos sus tornillos', () => {
    expect(mismaRed(idBorne('PB', 'T1'), idBorne('PB', 'T8'))).toBe(true);
    expect(mismaRed(idBorne('PB', 'T1'), idSalida('C1', 'PE'))).toBe(true);
    expect(red(idBorne('PB', 'T5'))?.funciones).toEqual(['PE']);
  });

  it('recorre los aparatos aguas arriba de cada salida', () => {
    expect(aparatosAguasArriba(g, idSalida('C1', 'L1'))).toEqual(['T1', 'D', 'G']);
    expect(aparatosAguasArriba(g, idSalida('C2', 'L1'))).toEqual(['T2', 'D', 'G']);
    expect(aparatosAguasArriba(g, idSalida('C3', 'L1'))).toEqual(['T3', 'G']);
  });

  it('no hay cables a bornes inexistentes', () => {
    expect(g.extremosInvalidos).toEqual([]);
  });
});

describe('validaciones del tablero de prueba', () => {
  const p = tableroDePrueba();
  const t = p.tableros[0];
  if (!t) throw new Error('fixture');
  const problemas = validarTablero(p, t, normaPrueba());
  const de = (codigo: string) => problemas.filter((x) => x.codigo === codigo);

  it('E1: PE en el borne N de una térmica', () => {
    expect(de('funcion_incorrecta')).toEqual([expect.objectContaining({ conductorId: 'E1', elementoId: 'T3', borneId: '3' })]);
  });

  it('E2: sección mayor que la que admite el borne', () => {
    expect(de('seccion_mayor_que_borne')).toEqual([expect.objectContaining({ conductorId: 'E2', elementoId: 'NB', borneId: 'T1' })]);
    expect(de('seccion_mayor_que_borne')[0]?.mensaje).toMatch(/25 mm².*16 mm²/);
  });

  it('E3: circuito que requiere diferencial sin ninguno aguas arriba', () => {
    expect(de('sin_diferencial')).toEqual([expect.objectContaining({ circuitoId: 'C3', nivel: 'error' })]);
  });

  it('E4: cortocircuito entre fase y neutro', () => {
    expect(de('cortocircuito')).toHaveLength(1);
    expect(de('cortocircuito')[0]?.mensaje).toMatch(/R y N|N y R/);
  });

  it('E5: bornes sin conectar', () => {
    expect(de('borne_sin_conectar').map((x) => `${x.elementoId}.${x.borneId}`).sort()).toEqual(['G.1', 'G.3', 'T3.4']);
  });

  it('no marca nada más', () => {
    const esperados = ['funcion_incorrecta', 'seccion_mayor_que_borne', 'sin_diferencial', 'cortocircuito', 'borne_sin_conectar'];
    expect(problemas.filter((x) => !esperados.includes(x.codigo))).toEqual([]);
  });

  it('con la norma real (en null) el diferencial queda "sin dato" en lugar de error', () => {
    const sinNorma = validarTablero(p, t, null);
    expect(sinNorma.filter((x) => x.codigo === 'sin_diferencial')).toEqual([]);
    expect(sinNorma.filter((x) => x.codigo === 'diferencial_sin_dato').map((x) => x.circuitoId)).toEqual(['C3']);
  });
});

describe('reglas de función por polo', () => {
  it('en IT el polo N de un aparato puede llevar una fase', () => {
    const p = tableroDePrueba();
    p.suministro = { ...p.suministro, esquemaTierra: 'IT' };
    const t = p.tableros[0];
    if (!t) throw new Error('fixture');
    t.conductores.push(cable(b('G', '4'), b('T3', '4'), 'L2', 2.5, 'IT-fase-en-N'));
    expect(validarTablero(p, t, normaPrueba()).some((x) => x.conductorId === 'IT-fase-en-N' && x.codigo === 'funcion_incorrecta')).toBe(false);
  });
});

describe('colores elegidos a mano (RBT cap. II 3.2 i, con la norma real)', () => {
  it('marca los colores que la norma no admite para la función del cable', async () => {
    const { NORMA_UTE } = await import('../../src/core/norma/ute.ts');
    const p = tableroDePrueba(false);
    const t = p.tableros[0];
    if (!t) throw new Error('fixture');
    const conColor = (id: string, color: string) => {
      const c = t.conductores.find((x) => x.id === id);
      if (c) c.color = color;
    };
    conColor('g-d-l', 'verde'); // fase verde: nunca
    conColor('g-d-n', 'negro'); // neutro que no es azul claro
    conColor('d-t1-l', 'negro'); // fase negra: se admite después del tablero general
    conColor('d-t1-n', 'celeste'); // neutro azul claro: bien
    conColor('g-t3', 'celeste'); // fase azul con neutro presente: no
    const marcados = validarTablero(p, t, NORMA_UTE.norma)
      .filter((x) => x.codigo === 'color_no_admitido')
      .map((x) => x.conductorId)
      .sort();
    expect(marcados).toEqual(['g-d-l', 'g-d-n', 'g-t3']);
  });
});

describe('lo que tiene que tener cada tablero (RBT cap. V 1.4.1 b y c, cap. XXIII 9)', () => {
  const codigos = (t: ReturnType<typeof tablero>) =>
    validarTablero(proyecto({ tableros: [t], circuitos: [] }), t, null)
      .filter((x) => x.nivel === 'advertencia' && x.codigo !== 'borne_sin_conectar')
      .map((x) => x.codigo)
      .sort();

  it('un tablero general vacío avisa que faltan el general, el diferencial y el borne de tierra', () => {
    expect(codigos(tablero({ id: 'TG' }))).toEqual(['sin_interruptor_general', 'tablero_general_sin_borne_tierra', 'tablero_general_sin_diferencial']);
  });

  it('con general, diferencial y bornera de tierra no avisa nada', () => {
    const t = tablero({
      id: 'TG',
      rieles: [{ id: 'R1', fila: 0, modulos: 12 }],
      dispositivos: [ap('G', 'general-2p', 'R1', 0), ap('D', 'diferencial-2p', 'R1', 2), ap('PB', 'bornera-pe-8', 'R1', 4)],
    });
    expect(codigos(t)).toEqual([]);
  });

  it('un seccional solo necesita su interruptor general', () => {
    expect(codigos(tablero({ id: 'TS1', tipo: 'seccional' }))).toEqual(['sin_interruptor_general']);
  });
});

describe('sensibilidad del diferencial (RBT cap. VIII num. 5 a: 30 mA en viviendas)', () => {
  it('avisa si el diferencial de arriba es de más de 30 mA; no juzga uno sin IΔn cargada', async () => {
    const { NORMA_UTE } = await import('../../src/core/norma/ute.ts');
    const p = tableroDePrueba(false);
    const t = p.tableros[0];
    if (!t) throw new Error('fixture');
    const conIdn = (idn: number | undefined) => {
      const tt = { ...t, dispositivos: t.dispositivos.map((d) => (d.id === 'D' ? { ...d, params: idn === undefined ? {} : { idn } } : d)) };
      return validarTablero({ ...p, tableros: [tt] }, tt, NORMA_UTE.norma)
        .filter((x) => x.codigo === 'diferencial_poco_sensible')
        .map((x) => x.circuitoId)
        .sort();
    };
    expect(conIdn(300)).toEqual(['C1', 'C2']); // C3 cuelga de T3, sin diferencial: ese es otro problema
    expect(conIdn(30)).toEqual([]);
    expect(conIdn(undefined)).toEqual([]);
  });
});
