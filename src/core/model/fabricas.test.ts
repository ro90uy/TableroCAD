import { describe, expect, it } from 'vitest';
import { crearProyectoVacio, estadoInicial, fechaIso, NOMBRE_PROYECTO_POR_DEFECTO } from './fabricas.ts';
import { VERSION_ESQUEMA } from './version.ts';

const idsFijos = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe('crearProyectoVacio', () => {
  it('crea una obra nueva con la versión de esquema actual y un tablero general nuevo', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'obra_nueva', fecha: new Date(2026, 0, 5), generarId: idsFijos() });
    expect(p.version).toBe(VERSION_ESQUEMA);
    expect(p.meta.tipoProyecto).toBe('obra_nueva');
    expect(p.meta.fecha).toBe('2026-01-05');
    expect(p.tableros).toHaveLength(1);
    expect(p.tableros[0]).toMatchObject({ id: 'id-1', nombre: 'TG', tipo: 'general', estado: 'nuevo' });
    expect(p.tableros[0]?.alimentacion).toBeUndefined();
    expect(p.tableros[0]?.gabinete.dimMm).toBeNull();
    // Fase 4: todo proyecto trae su línea general (ICP → TG), sin datos.
    expect(p.circuitos).toHaveLength(1);
    expect(p.circuitos[0]).toMatchObject({ tipo: 'linea_general', tableroId: 'id-1', estado: 'nuevo', fases: ['L2'], conductoresCargados: 2, potenciaW: null });
    expect(p.meta.destino).toBeNull();
    expect(p.suministro.inIcpA).toBeNull();
  });

  it('la línea general toma las tres fases en trifásico y el destino elegido', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'reforma', suministro: 'trifasico', esquemaTierra: 'TT', destino: 'vivienda' });
    expect(p.circuitos[0]).toMatchObject({ tipo: 'linea_general', estado: 'existente', fases: ['L1', 'L2', 'L3'], conductoresCargados: 3 });
    expect(p.meta.destino).toBe('vivienda');
  });

  it('en una reforma el tablero general arranca como existente', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'reforma' });
    expect(p.meta.tipoProyecto).toBe('reforma');
    expect(p.tableros[0]?.estado).toBe('existente');
  });

  it('usa el nombre por defecto si viene vacío y recorta espacios', () => {
    expect(crearProyectoVacio({ tipoProyecto: 'obra_nueva', nombre: '   ' }).meta.nombre).toBe(
      NOMBRE_PROYECTO_POR_DEFECTO,
    );
    expect(crearProyectoVacio({ tipoProyecto: 'obra_nueva', nombre: '  Casa Pérez ' }).meta.nombre).toBe(
      'Casa Pérez',
    );
  });

  it('devuelve objetos independientes con ids distintos', () => {
    const a = crearProyectoVacio({ tipoProyecto: 'obra_nueva' });
    const b = crearProyectoVacio({ tipoProyecto: 'obra_nueva' });
    a.circuitos.push({} as never);
    expect(b.circuitos).toHaveLength(1);
    expect(a.tableros[0]?.id).not.toBe(b.tableros[0]?.id);
  });
});

describe('estadoInicial', () => {
  it('reforma → existente, obra nueva → nuevo', () => {
    expect(estadoInicial('reforma')).toBe('existente');
    expect(estadoInicial('obra_nueva')).toBe('nuevo');
  });
});

describe('fechaIso', () => {
  it('rellena con ceros', () => {
    expect(fechaIso(new Date(2026, 8, 9))).toBe('2026-09-09');
  });
});
