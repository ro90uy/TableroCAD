import { describe, expect, it } from 'vitest';
import {
  catalogoPrueba,
  circuito,
  dispositivo,
  proyecto,
  salida,
  seccional,
  tablero,
} from '../../../tests/helpers/constructores.ts';
import { construirArbol } from './distribucion.ts';
import { inDeDispositivo, interruptorGeneral, proteccionesAsignadas } from './protecciones.ts';

/** TG → TS1 → TS2, y TG → TS3. */
function arbolValido() {
  return proyecto({
    tableros: [
      tablero({ id: 'TG', dispositivos: [dispositivo('Q1', 'termica-2p'), dispositivo('Q3', 'termica-2p')] }),
      seccional('TS1', { desde: 'TG', dispositivoId: 'Q1', circuitoId: 'F1' }, { dispositivos: [dispositivo('Q2', 'termica-2p')] }),
      seccional('TS2', { desde: 'TS1', dispositivoId: 'Q2', circuitoId: 'F2' }),
      seccional('TS3', { desde: 'TG', dispositivoId: 'Q3', circuitoId: 'F3' }),
    ],
    circuitos: [
      circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1' }),
      circuito({ id: 'F2', tableroId: 'TS1', tipo: 'alimentador', alimentaTableroId: 'TS2' }),
      circuito({ id: 'F3', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS3' }),
    ],
  });
}

const codigos = (p: ReturnType<typeof proyecto>) => construirArbol(p).problemas.map((x) => x.codigo);

describe('construirArbol', () => {
  it('arma el árbol de arriba hacia abajo sin problemas', () => {
    const { arbol, problemas } = construirArbol(arbolValido());
    expect(problemas).toEqual([]);
    expect(arbol.generalId).toBe('TG');
    expect(arbol.descendente).toEqual(['TG', 'TS1', 'TS3', 'TS2']);
    expect(arbol.padre.get('TS2')).toBe('TS1');
    expect(arbol.hijos.get('TG')).toEqual(['TS1', 'TS3']);
    expect(arbol.noConectados).toEqual([]);
  });

  it('exige exactamente un tablero general', () => {
    expect(codigos(proyecto({ tableros: [] }))).toContain('sin_general');
    expect(codigos(proyecto({ tableros: [tablero({ id: 'A' }), tablero({ id: 'B' })] }))).toContain('varios_generales');
  });

  it('detecta un ciclo de alimentación y deja esos tableros sin conectar', () => {
    const p = arbolValido();
    // TS1 pasa a alimentarse desde TS2, que se alimenta de TS1.
    const ts1 = p.tableros[1];
    if (!ts1?.alimentacion) throw new Error('fixture');
    ts1.alimentacion = { desdeTableroId: 'TS2', dispositivoId: 'Q9', circuitoId: 'F9' };
    p.tableros[2]?.dispositivos.push(dispositivo('Q9', 'termica-2p'));
    p.circuitos.push(circuito({ id: 'F9', tableroId: 'TS2', tipo: 'alimentador', alimentaTableroId: 'TS1' }));
    const { arbol, problemas } = construirArbol(p);
    expect(problemas.map((x) => x.codigo)).toContain('ciclo');
    expect(problemas.find((x) => x.codigo === 'ciclo')?.mensaje).toMatch(/TS1.*TS2|TS2.*TS1/);
    expect([...arbol.noConectados].sort()).toEqual(['TS1', 'TS2']);
    expect(arbol.descendente).toEqual(['TG', 'TS3']);
  });

  it('marca seccionales sin alimentación o con alimentación incoherente', () => {
    const p = arbolValido();
    delete p.tableros[3]?.alimentacion; // TS3
    const f2 = p.circuitos[1];
    if (f2) f2.tipo = 'tomacorrientes'; // F2 ya no es alimentador
    const c = codigos(p);
    expect(c).toContain('seccional_sin_alimentacion');
    expect(c).toContain('circuito_alimentador_inconsistente');
    expect(c).toContain('alimentador_sin_destino'); // F3 quedó sin seccional
  });

  it('marca la salida inexistente y el autoalimentado', () => {
    const p = arbolValido();
    const ts3 = p.tableros[3];
    if (ts3?.alimentacion) ts3.alimentacion.dispositivoId = 'NO-EXISTE';
    const ts2 = p.tableros[2];
    if (ts2?.alimentacion) ts2.alimentacion.desdeTableroId = 'TS2';
    const c = codigos(p);
    expect(c).toContain('dispositivo_inexistente');
    expect(c).toContain('autoalimentado');
  });
});

describe('proteccionesAsignadas', () => {
  it('toma la salida del alimentador y la térmica cableada a cada circuito', () => {
    const p = proyecto({
      tableros: [
        tablero({
          id: 'TG',
          dispositivos: [dispositivo('QF', 'termica-2p', { in: 25 }), dispositivo('Q1', 'termica-1p', { in: 16 })],
          conductores: [salida('w1', 'Q1', 'C1')],
        }),
        seccional('TS1', { desde: 'TG', dispositivoId: 'QF', circuitoId: 'F1' }, {
          dispositivos: [dispositivo('IG', 'general-2p', { in: 32 })],
        }),
      ],
      circuitos: [
        circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1' }),
        circuito({ id: 'C1', tableroId: 'TG' }),
        circuito({ id: 'C2', tableroId: 'TG' }),
      ],
    });
    const m = proteccionesAsignadas(p);
    expect(m.get('F1')).toMatchObject({ dispositivoId: 'QF', inA: 25, origen: 'alimentacion' });
    expect(m.get('C1')).toMatchObject({ dispositivoId: 'Q1', inA: 16, origen: 'cableado' });
    expect(m.has('C2')).toBe(false);
    expect(interruptorGeneral(p.tableros[1] as never, catalogoPrueba)?.id).toBe('IG');
    expect(interruptorGeneral(p.tableros[1] as never, undefined)).toBeUndefined();
  });

  it('ignora In inválidas', () => {
    expect(inDeDispositivo(dispositivo('x', 't', { in: '16' }))).toBeNull();
    expect(inDeDispositivo(dispositivo('x', 't', { in: 0 }))).toBeNull();
    expect(inDeDispositivo(dispositivo('x', 't', {}))).toBeNull();
  });
});
