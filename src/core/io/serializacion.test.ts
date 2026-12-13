import { describe, expect, it } from 'vitest';
import { crearProyectoVacio } from '../model/fabricas.ts';
import type { Proyecto } from '../model/tipos.ts';
import { VERSION_ESQUEMA } from '../model/version.ts';
import { ErrorArchivoProyecto } from './errores.ts';
import {
  conExtensionProyecto,
  deserializarProyecto,
  nombreArchivoSugerido,
  serializarProyecto,
} from './serializacion.ts';

describe('serializar / deserializar', () => {
  it.each(['obra_nueva', 'reforma'] as const)('un proyecto vacío (%s) vuelve idéntico', (tipoProyecto) => {
    const original = crearProyectoVacio({ tipoProyecto, nombre: 'Casa Pérez', fecha: new Date(2026, 11, 11) });
    const texto = serializarProyecto(original);
    expect(deserializarProyecto(texto)).toEqual(original);
  });

  it('escribe JSON con el campo version', () => {
    const texto = serializarProyecto(crearProyectoVacio({ tipoProyecto: 'obra_nueva' }));
    expect(JSON.parse(texto)).toHaveProperty('version', VERSION_ESQUEMA);
  });

  it('rechaza un elemento eléctrico sin estado válido', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'obra_nueva' });
    const texto = JSON.stringify({ ...p, tableros: [{ ...p.tableros[0], estado: 'demolido' }] });
    expect(() => deserializarProyecto(texto)).toThrow(/tableros\[0\]\.estado/);
  });

  it('rechaza un circuito sin estado', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'obra_nueva' });
    const circuito = {
      id: 'c1',
      nombre: 'Luces',
      tableroId: p.tableros[0]?.id,
      tipo: 'iluminacion',
      fases: ['L1'],
      potenciaW: 500,
      cosPhi: 1,
      factorDemanda: 1,
      metodoInstalacion: 'M',
      aislacion: 'PVC',
      conductoresCargados: 2,
      agrupamiento: 1,
      tempAmbienteC: 30,
      longitud: { modo: 'manual', m: 10 },
      receptores: '',
      tipoReceptor: null,
      comando: null,
      elementoArranque: '',
      conducto: { material: '', emplazamiento: '', diametroMm: null, tipo: null },
    };
    expect(() => deserializarProyecto(JSON.stringify({ ...p, circuitos: [circuito] }))).toThrow(
      /circuitos\[0\]\.estado/,
    );
    expect(deserializarProyecto(JSON.stringify({ ...p, circuitos: [{ ...circuito, estado: 'nuevo' }] })).circuitos).toHaveLength(1);
  });

  it('rechaza texto que no es JSON', () => {
    expect(() => deserializarProyecto('esto no es json')).toThrow(ErrorArchivoProyecto);
  });

  it.each(['[]', 'null', '42', '"hola"'])('rechaza JSON que no es un objeto: %s', (texto) => {
    expect(() => deserializarProyecto(texto)).toThrow(/no contiene un proyecto/);
  });

  it('rechaza un archivo sin versión', () => {
    const sinVersion: Partial<Proyecto> = crearProyectoVacio({ tipoProyecto: 'obra_nueva' });
    delete sinVersion.version;
    expect(() => deserializarProyecto(JSON.stringify(sinVersion))).toThrow(/versión válido/);
  });

  it('lista todos los problemas de forma juntos', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'obra_nueva' }) as unknown as Record<string, unknown>;
    delete p['meta'];
    p['tableros'] = {};
    let mensaje = '';
    try {
      deserializarProyecto(JSON.stringify(p));
    } catch (e) {
      mensaje = (e as Error).message;
    }
    expect(mensaje).toContain('"meta" falta o no es un objeto');
    expect(mensaje).toContain('"tableros" tiene que ser una lista');
  });

  it('rechaza un tipo de proyecto desconocido', () => {
    const p = crearProyectoVacio({ tipoProyecto: 'obra_nueva' });
    const texto = JSON.stringify({ ...p, meta: { ...p.meta, tipoProyecto: 'ampliacion' } });
    expect(() => deserializarProyecto(texto)).toThrow(/tipoProyecto/);
  });
});

describe('nombreArchivoSugerido', () => {
  it('reemplaza caracteres inválidos en Windows', () => {
    expect(nombreArchivoSugerido('Casa 2/3: "Pérez"')).toBe('Casa 2-3- -Pérez-.tablero');
  });

  it('quita puntos y espacios finales, y usa un nombre por defecto si queda vacío', () => {
    expect(nombreArchivoSugerido('Obra...  ')).toBe('Obra.tablero');
    expect(nombreArchivoSugerido('   ')).toBe('proyecto.tablero');
  });
});

describe('conExtensionProyecto', () => {
  it('agrega .tablero solo si falta', () => {
    expect(conExtensionProyecto('C:\\obras\\casa')).toBe('C:\\obras\\casa.tablero');
    expect(conExtensionProyecto('C:\\obras\\casa.tablero')).toBe('C:\\obras\\casa.tablero');
    expect(conExtensionProyecto('C:\\obras\\casa.TABLERO')).toBe('C:\\obras\\casa.TABLERO');
  });
});
