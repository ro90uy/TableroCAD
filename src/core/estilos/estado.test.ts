import { describe, expect, it } from 'vitest';
import {
  aplicarEstilo3D,
  capaDxf,
  ESTILOS_ESTADO,
  estilo3D,
  estiloPlano,
  leyendaEstados,
  letraEstado,
  validarEstilosEstado,
} from './estado.ts';

describe('estilos por estado (src/data/estilos-estado.json)', () => {
  it('sigue la convención de docs/01-ESPECIFICACION.md §0', () => {
    expect(estiloPlano('existente')).toMatchObject({ linea: 'discontinua', tachado: 'ninguno' });
    expect(estiloPlano('nuevo')).toMatchObject({ linea: 'continua', color: null });
    expect(estiloPlano('retirar').tachado).toBe('cruces');
    expect(estiloPlano('existente').grosorMm).toBeLessThan(estiloPlano('nuevo').grosorMm);
    expect(estilo3D('existente').modo).toBe('desaturado');
    expect(estilo3D('retirar').modo).toBe('tinte');
  });

  it('capas DXF con sufijo por estado y letras para blanco y negro', () => {
    expect(capaDxf('C1', 'existente')).toBe('C1-EXIST');
    expect(capaDxf('C1', 'nuevo')).toBe('C1-NUEVO');
    expect(capaDxf('C1', 'retirar')).toBe('C1-RETIRAR');
    expect(['existente', 'nuevo', 'retirar'].map((e) => letraEstado(e as never))).toEqual(['E', 'N', 'R']);
  });

  it('la leyenda trae los tres estados en orden', () => {
    expect(leyendaEstados().map((f) => f.etiqueta)).toEqual(['Existente', 'Nuevo', 'A retirar']);
  });

  it('aplica el estilo 3D al color base: gris para existente, tinte rojo para retirar', () => {
    expect(aplicarEstilo3D('#1f5fae', 'nuevo')).toEqual({ color: '#1f5fae', opacidad: 1 });
    const existente = aplicarEstilo3D('#1f5fae', 'existente');
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(existente.color.slice(i, i + 2), 16));
    expect(Math.max(r ?? 0, g ?? 0, b ?? 0) - Math.min(r ?? 0, g ?? 0, b ?? 0)).toBeLessThan(30); // casi gris
    expect(aplicarEstilo3D('#1f5fae', 'existente', true).opacidad).toBe(0.45);
    // El blanco mezclado con el tinte (#e53935 al 55 %) queda rojizo.
    const [rr, rg, rb] = [1, 3, 5].map((i) => Number.parseInt(aplicarEstilo3D('#ffffff', 'retirar').color.slice(i, i + 2), 16));
    expect(rr).toBe(241);
    expect((rr ?? 0) - (rg ?? 0)).toBeGreaterThan(80);
    expect((rr ?? 0) - (rb ?? 0)).toBeGreaterThan(80);
  });

  it('rechaza un JSON incompleto o con valores inválidos', () => {
    expect(() => validarEstilosEstado({})).toThrow(/estados/);
    const roto = structuredClone(ESTILOS_ESTADO) as unknown as Record<string, Record<string, unknown>>;
    delete roto['nuevo'];
    (roto['retirar']?.['plano'] as Record<string, unknown>)['color'] = 'rojo';
    expect(() => validarEstilosEstado({ estados: roto })).toThrow(/estados\.nuevo[\s\S]*plano\.color/);
  });
});
