import { describe, expect, it } from 'vitest';
import { circuito, dispositivo, proyecto, tablero } from '../../../tests/helpers/constructores.ts';
import { normaPrueba } from '../../../tests/helpers/normaPrueba.ts';
import { calcularProyecto } from '../calc/proyecto.ts';
import { aWinAnsi, generarMemoria, type BloqueMemoria } from './memoria.ts';

describe('memoria de cálculo', () => {
  const p = proyecto({
    tableros: [tablero({ id: 'TG', dispositivos: [dispositivo('IG', 'general-2p', { in: 32 })] })],
    circuitos: [
      circuito({ id: 'C1', tableroId: 'TG', nombre: 'Luces', tipo: 'iluminacion', potenciaW: 1200, longitud: { modo: 'manual', m: 15 } }),
      circuito({ id: 'C2', tableroId: 'TG', nombre: 'Viejo', estado: 'retirar' }),
    ],
    lineaGeneral: { longitud: { modo: 'manual', m: 5 } },
  });
  const norma = normaPrueba();
  const res = calcularProyecto(p, norma);
  const m = generarMemoria(p, res, norma, { pendientesVerificar: ['caida-tension.json'] });
  const de = <T extends BloqueMemoria['tipo']>(tipo: T) => m.bloques.filter((b): b is Extract<BloqueMemoria, { tipo: T }> => b.tipo === tipo);

  it('trae los datos, los criterios y la nota de la norma a verificar', () => {
    expect(m.titulo).toBe('Memoria de cálculo - Prueba');
    expect(de('titulo').map((b) => b.texto)).toEqual(expect.arrayContaining(['Memoria de cálculo', 'Suministro', 'Criterios de cálculo', 'Tablero TG (general)', 'Advertencias']));
    expect(de('datos')[0]?.filas).toContainEqual(['Destino', 'Vivienda']);
    expect(de('parrafo').some((b) => b.texto.includes('a verificar contra el RBT: caida-tension.json'))).toBe(true);
  });

  it('la tabla de circuitos sale del cálculo del estado final (lo que se retira no está)', () => {
    const tabla = de('tabla')[0];
    expect(tabla?.columnas.map((c) => c.titulo)).toContain('Caída total %');
    const nombres = tabla?.filas.map((f) => f[1]);
    expect(nombres).toEqual(['Línea general', 'Luces']);
    const luces = tabla?.filas.find((f) => f[1] === 'Luces');
    expect(luces?.[0]).toBe('C1');
    expect(luces?.[10]).toBe('15,0');
    expect(luces?.[8]).toBe(String(res.circuitos['C1']?.seccion).replace('.', ','));
  });

  it('el detalle de cada circuito es su traza, con la fuente', () => {
    const titulo = de('titulo').find((b) => b.texto.startsWith('C1 Luces'));
    expect(titulo?.nivel).toBe(3);
    const traza = de('tabla').find((t) => t.columnas[0]?.titulo === 'Paso');
    expect(traza?.filas.length).toBeGreaterThan(3);
  });

  it('pasa los símbolos que no entran en las fuentes del PDF', () => {
    expect(aWinAnsi('ΔU ≤ 3 % · IΔn 30 mA · cos φ · √3 × L · Σ P → ok ✓')).toBe('DU <= 3 % · IDn 30 mA · cos fi · raíz de 3 × L · suma de P -> ok ?');
    expect(aWinAnsi('Sección 2,5 mm² – “ñandú”')).toBe('Sección 2,5 mm² – “ñandú”');
  });
});
