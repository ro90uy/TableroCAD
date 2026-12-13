import { describe, expect, it } from 'vitest';
import { proyecto, tablero } from '../../../tests/helpers/constructores.ts';
import dxfPrueba from '../../../tests/fixtures/dxf/planta-prueba.dxf?raw';
import type { EntidadPlanta, Proyecto } from '../model/tipos.ts';
import { deserializarProyecto, serializarProyecto } from '../io/serializacion.ts';
import type { ResultadoOperacion } from '../tablero/operaciones.ts';
import { aMetros, colorDeCapa, convertirDxf, decodificarDxf, FACTOR_UNIDAD, leerDxf, lejosDelOrigen, renglonesMtext, textoDxf, unidadSugerida } from './dxf.ts';
import { anidarContornos, arcoPorTresPuntos, barrido, cajaDe, cajaDeTodas, geometriaCota, puntosNotables, segmentosDe } from './geometria.ts';
import { crearIndice, entidadEn, entidadesEnVentana } from './indice.ts';
import {
  agregarCapa,
  agregarEntidades,
  asegurarCapaDibujo,
  borrarCapa,
  borrarEntidades,
  cambiarCapa,
  escalarPlanta,
  importarPlanta,
  moverACapa,
} from './operaciones.ts';
import { aDistancia, buscarSnap, orto, SNAPS_POR_DEFECTO } from './snaps.ts';

function exito(r: ResultadoOperacion): Proyecto {
  if (!r.ok) throw new Error(r.motivo);
  return r.proyecto;
}
const ids = () => {
  let n = 0;
  return () => `p${++n}`;
};
const cerca = (a: readonly number[], b: readonly number[], d = 6) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i] as number, d));

describe('importación de DXF', () => {
  const conv = convertirDxf(leerDxf(dxfPrueba));
  const de = (capa: string) => conv.entidades.filter((e) => e.capaNombre === capa);

  it('lee las unidades declaradas y sugiere la escala', () => {
    expect(conv.unidadDeclarada).toBe('mm');
    expect(unidadSugerida(conv)).toBe('mm');
    expect(FACTOR_UNIDAD.mm).toBe(0.001);
  });

  it('respeta las capas, sus colores y las apagadas', () => {
    const capas = Object.fromEntries(conv.capas.map((c) => [c.nombre, c]));
    expect(Object.keys(capas).sort()).toEqual(['COTAS', 'MUROS', 'OCULTA', 'PUERTAS', 'TEXTOS']);
    expect(capas['MUROS']?.color).toBe('#000000'); // blanco del CAD → negro en fondo blanco
    expect(capas['COTAS']?.color).toBe('#ff0000');
    expect(capas['OCULTA']?.visible).toBe(false); // color negativo = capa apagada
  });

  it('convierte líneas, polilíneas con arco, círculos y omite lo que no soporta', () => {
    expect(de('MUROS').filter((e) => e.tipo === 'linea')).toHaveLength(5);
    const mesada = de('MUROS').find((e) => e.tipo === 'polilinea');
    expect(mesada?.tipo === 'polilinea' && mesada.cerrada).toBe(true);
    // Bulge 1 = media vuelta de 4000 a 5000: los puntos del arco pasan por debajo (antihorario desde x = 4000).
    if (mesada?.tipo === 'polilinea') expect(Math.min(...mesada.puntos.map((p) => p[1]))).toBeCloseTo(2500, 6);
    expect(de('MUROS').find((e) => e.tipo === 'circulo')).toMatchObject({ centro: [1000, 1000], radio: 250 });
    // El punto suelto y el sombreado (que dxf-parser saltea) se informan; los puntos de definición de las cotas, no.
    expect(conv.omitidas).toEqual({ POINT: 1, HATCH: 1 });
  });

  it('inserta bloques: girados quedan como arcos, espejados como tramos', () => {
    const puertas = de('PUERTAS');
    expect(puertas.map((e) => e.tipo).sort()).toEqual(['arco', 'linea', 'linea', 'polilinea']);
    const girada = puertas.find((e) => e.tipo === 'linea' && Math.abs(e.a[0] - 3500) < 1e-6);
    // Hoja de (0,0)-(0,800) girada 90° en (3500, 1000): de (3500,1000) a (2700,1000).
    if (girada?.tipo === 'linea') cerca([...girada.a, ...girada.b], [3500, 1000, 2700, 1000]);
    const arco = puertas.find((e) => e.tipo === 'arco');
    if (arco?.tipo === 'arco') {
      expect(arco.radio).toBeCloseTo(800, 9);
      expect(arco.inicio).toBeCloseTo(Math.PI / 2, 9);
      expect(arco.fin).toBeCloseTo(Math.PI, 9);
    }
    // La espejada abre hacia la izquierda: su arco pasó a tramos con x ≤ 2000.
    const espejo = puertas.find((e) => e.tipo === 'polilinea');
    if (espejo?.tipo === 'polilinea') expect(Math.max(...espejo.puntos.map((p) => p[0]))).toBeCloseTo(2000, 6);
  });

  it('decodifica los textos: \\U+, %%c, MTEXT con formato y renglones; las cotas vienen de su bloque', () => {
    const textos = de('TEXTOS').filter((e) => e.tipo === 'texto').map((e) => (e.tipo === 'texto' ? e.texto : ''));
    expect(textos.filter((t) => !t.startsWith('NOTA'))).toEqual(['Cocina ítem Ø50', 'Baño', 'Dormitorio', 'Principal']);
    const bano = de('TEXTOS').find((e) => e.tipo === 'texto' && e.texto === 'Baño');
    if (bano?.tipo === 'texto') expect(bano.rotacion).toBeCloseTo(Math.PI / 2, 9);
    expect(de('COTAS').map((e) => e.tipo).sort()).toEqual(['linea', 'texto']);
    expect(textoDxf('a%%db %%p1')).toBe('a°b ±1');
    expect(renglonesMtext('{\\fArial|b0;Uno}\\PDos\\~tres')).toEqual(['Uno', 'Dos tres']);
  });

  it('la caja del dibujo no cuenta los textos (una nota larga no la agranda)', () => {
    expect(conv.caja).toEqual({ minX: 0, minY: -1000, maxX: 6000, maxY: 4800 }); // 4800: el barrido de la puerta espejada sale del muro
  });

  it('pasa a metros y acerca al origen los dibujos lejanos', () => {
    const m = aMetros(conv, 0.001, false);
    expect(cajaDeTodas(m.filter((e) => e.tipo !== 'texto')).maxX).toBeCloseTo(6, 6);
    expect(lejosDelOrigen(conv, 0.001)).toBe(false);
    expect(lejosDelOrigen({ ...conv, caja: { minX: 580000, minY: 6140000, maxX: 580020, maxY: 6140015 } }, 1)).toBe(true);
    const corrido = aMetros({ ...conv, caja: { ...conv.caja, minX: 1000, minY: -1000 } }, 0.001, true);
    expect(cajaDeTodas(corrido.filter((e) => e.tipo !== 'texto')).minX).toBeCloseTo(-1, 6); // lo que estaba en x = 0 queda en x - 1000 mm
  });

  it('decodifica Windows-1252 en los DXF viejos y UTF-8 en los nuevos', () => {
    const enc = (s: string, bytesExtra: number[]) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)).concat(bytesExtra));
    const viejo = enc('0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n0\nENDSEC\n1\nBa', [0xf1, 0x6f]);
    expect(decodificarDxf(viejo)).toMatch(/Baño$/);
    const nuevo = enc('0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1032\n0\nENDSEC\n1\nBa', [0xc3, 0xb1, 0x6f]);
    expect(decodificarDxf(nuevo)).toMatch(/Baño$/);
  });

  it('colores claros se oscurecen para que se vean sobre blanco', () => {
    expect(colorDeCapa(0xffff00, 2)).not.toBe('#ffff00');
    expect(colorDeCapa(undefined, 7)).toBe('#000000');
  });
});

describe('sombreados (HATCH) del DXF', () => {
  const dxf = (pares: (string | number)[]) => `${pares.join('\n')}\n`;
  const cuadradoPolilinea = (x: number, y: number, l: number) => [92, 2, 72, 0, 73, 1, 93, 4, 10, x, 20, y, 10, x + l, 20, y, 10, x + l, 20, y + l, 10, x, 20, y + l, 97, 0];
  const texto = dxf([
    0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC',
    0, 'SECTION', 2, 'BLOCKS',
    0, 'BLOCK', 8, '0', 2, 'MANCHA', 70, 0, 10, 0, 20, 0, 30, 0, 3, 'MANCHA',
    0, 'HATCH', 8, '0', 2, 'SOLID', 70, 1, 71, 0, 91, 1, ...cuadradoPolilinea(0, 0, 1), 75, 0, 76, 1, 98, 0,
    0, 'ENDBLK', 8, '0',
    0, 'ENDSEC',
    0, 'SECTION', 2, 'ENTITIES',
    // Sólido con un hueco.
    0, 'HATCH', 8, 'PISOS', 10, 0, 20, 0, 30, 0, 210, 0, 220, 0, 230, 1, 2, 'SOLID', 70, 1, 71, 0, 91, 2,
    ...cuadradoPolilinea(0, 0, 10), ...cuadradoPolilinea(2, 2, 6), 75, 0, 76, 1, 98, 0,
    // Trama con aristas: línea, arco antihorario de (4, 0) a (4, 4) por (6, 2) y línea de vuelta.
    0, 'HATCH', 8, 'TRAMA', 2, 'ANSI31', 70, 0, 71, 0, 91, 1,
    92, 1, 93, 3,
    72, 1, 10, 0, 20, 0, 11, 4, 21, 0,
    72, 2, 10, 4, 20, 2, 40, 2, 50, 270, 51, 90, 73, 1,
    72, 1, 10, 4, 20, 4, 11, 0, 21, 0,
    97, 0, 75, 0, 76, 1, 52, 0, 41, 1, 77, 0, 78, 1, 53, 45, 43, 0, 44, 0, 45, -0.088, 46, 0.088, 79, 0, 98, 0,
    // Arco horario: de (4, 0) a (0, 0) por abajo (AutoCAD guarda los ángulos reflejados: 0 y 180).
    0, 'HATCH', 8, 'HORARIO', 2, 'SOLID', 70, 1, 71, 0, 91, 1,
    92, 1, 93, 2,
    72, 1, 10, 0, 20, 0, 11, 4, 21, 0,
    72, 2, 10, 2, 20, 0, 40, 2, 50, 0, 51, 180, 73, 0,
    97, 0, 75, 0, 76, 1, 98, 0,
    // El bloque, insertado dos veces (la segunda al doble).
    0, 'INSERT', 8, 'MANCHAS', 2, 'MANCHA', 10, 100, 20, 0, 30, 0,
    0, 'INSERT', 8, 'MANCHAS', 2, 'MANCHA', 10, 200, 20, 0, 30, 0, 41, 2, 42, 2, 43, 1,
    0, 'ENDSEC', 0, 'EOF',
  ]);
  const conv = convertirDxf(leerDxf(texto));
  const sombreados = (capa: string) => conv.entidades.filter((e) => e.capaNombre === capa && e.tipo === 'sombreado');

  it('lee los contornos de polilínea, con su hueco, y si es sólido', () => {
    const [pisos] = sombreados('PISOS');
    expect(pisos?.tipo === 'sombreado' && pisos.solido).toBe(true);
    if (pisos?.tipo !== 'sombreado') throw new Error('sin sombreado');
    expect(pisos.contornos.map((c) => c[0])).toEqual([
      [0, 0],
      [2, 2],
    ]);
    const rellenos = anidarContornos(pisos.contornos);
    expect(rellenos).toHaveLength(1);
    expect(rellenos[0]?.huecos).toHaveLength(1);
    expect(conv.omitidas).toEqual({});
  });

  it('lee aristas: líneas y arcos en los dos sentidos', () => {
    const [trama] = sombreados('TRAMA');
    if (trama?.tipo !== 'sombreado') throw new Error('sin sombreado');
    expect(trama.solido).toBe(false);
    const xs = trama.contornos[0]?.map((q) => q[0]) ?? [];
    // El arco sale hacia la derecha hasta x = 6.
    expect(Math.max(...xs)).toBeCloseTo(6, 6);
    const [hor] = sombreados('HORARIO');
    if (hor?.tipo !== 'sombreado') throw new Error('sin sombreado');
    const ys = hor.contornos[0]?.map((q) => q[1]) ?? [];
    expect(Math.min(...ys)).toBeCloseTo(-2, 6);
    expect(Math.max(...ys)).toBeCloseTo(0, 6);
  });

  it('los de los bloques se insertan con la posición y la escala del bloque', () => {
    const manchas = sombreados('MANCHAS');
    expect(manchas).toHaveLength(2);
    const cajas = manchas.map((e) => cajaDe(e));
    expect(cajas[0]).toEqual({ minX: 100, minY: 0, maxX: 101, maxY: 1 });
    expect(cajas[1]).toEqual({ minX: 200, minY: 0, maxX: 202, maxY: 2 });
  });
});

describe('geometría, índice y snaps', () => {
  const linea = (id: string, a: [number, number], b: [number, number]): EntidadPlanta => ({ id, capaId: 'c', tipo: 'linea', a, b });
  const entidades: EntidadPlanta[] = [
    linea('h', [0, 0], [4, 0]),
    linea('v', [2, -1], [2, 1]),
    { id: 'm', capaId: 'c', tipo: 'muro', a: [0, 3], b: [4, 3], espesor: 0.2 },
    { id: 'k', capaId: 'c', tipo: 'circulo', centro: [6, 6], radio: 0.5 },
    { id: 't', capaId: 'c', tipo: 'texto', pos: [10, 10], texto: 'Living', altura: 0.2, rotacion: 0 },
  ];
  const idx = crearIndice(entidades);

  it('puntos notables, tramos del muro y cajas', () => {
    expect(puntosNotables(entidades[0] as EntidadPlanta)).toEqual({ extremos: [[0, 0], [4, 0]], medios: [[2, 0]], centros: [] });
    expect(segmentosDe(entidades[2] as EntidadPlanta)).toHaveLength(16); // 4 lados
    const c = cajaDe(entidades[2] as EntidadPlanta);
    cerca([c.minX, c.minY, c.maxX, c.maxY], [0, 2.9, 4, 3.1]);
  });

  it('engancha extremo, medio, centro e intersección; si no hay, la grilla', () => {
    expect(buscarSnap(idx, [3.95, 0.04], 0.1, SNAPS_POR_DEFECTO)).toEqual({ punto: [4, 0], tipo: 'extremo' });
    expect(buscarSnap(idx, [2.02, 0.03], 0.1, SNAPS_POR_DEFECTO)?.tipo).toBe('interseccion');
    expect(buscarSnap(idx, [6.02, 6.01], 0.1, SNAPS_POR_DEFECTO)).toEqual({ punto: [6, 6], tipo: 'centro' });
    expect(buscarSnap(idx, [1.02, 3.0], 0.1, { ...SNAPS_POR_DEFECTO, interseccion: false })).toBeNull();
    expect(buscarSnap(idx, [8.03, 8.01], 0.1, { ...SNAPS_POR_DEFECTO, grilla: true, pasoGrilla: 0.5 })).toEqual({ punto: [8, 8], tipo: 'grilla' });
    expect(orto([0, 0], [3, 0.4])).toEqual([3, 0]);
    expect(aDistancia([0, 0], [3, 4], 10)).toEqual([6, 8]);
  });

  it('elige por clic y por ventana (entera o cruzando)', () => {
    expect(entidadEn(idx, 3, 0.02, 0.05)).toBe('h');
    expect(entidadEn(idx, 10.3, 10.1, 0.05)).toBe('t');
    expect(entidadEn(idx, 3, 0.02, 0.05, (e) => e.id !== 'h')).toBeNull();
    const ventana = { minX: -0.5, minY: -0.5, maxX: 4.5, maxY: 0.5 };
    expect(entidadesEnVentana(idx, ventana, false)).toEqual(['h']);
    expect(entidadesEnVentana(idx, ventana, true).sort()).toEqual(['h', 'v']);
  });

  it('la cota mide en metros y deja el texto legible', () => {
    const g = geometriaCota({ id: 'q', capaId: 'c', tipo: 'cota', a: [4, 0], b: [0, 0], desplazamiento: 0.5, altura: 0.15 });
    expect(g.texto.texto).toBe('4,00');
    expect(g.texto.rotacion).toBeCloseTo(0, 9); // de derecha a izquierda se gira 180°
    expect(g.segmentos.length % 4).toBe(0);
  });
});

describe('arco por tres puntos', () => {
  it('pasa por los tres puntos y se guarda antihorario', () => {
    // Medio círculo de radio 2 centrado en el origen, por arriba: (2, 0) → (0, 2) → (−2, 0).
    const a = arcoPorTresPuntos([2, 0], [0, 2], [-2, 0]);
    expect(a?.centro[0]).toBeCloseTo(0, 12);
    expect(a?.centro[1]).toBeCloseTo(0, 12);
    expect(a?.radio).toBeCloseTo(2, 12);
    expect(a?.inicio).toBeCloseTo(0, 12);
    expect(a?.fin).toBeCloseTo(Math.PI, 12);
    // El mismo arco marcado al revés (horario) da el mismo arco.
    const b = arcoPorTresPuntos([-2, 0], [0, 2], [2, 0]);
    expect(b?.inicio).toBeCloseTo(0, 12);
    expect(b?.fin).toBeCloseTo(Math.PI, 12);
    // Por abajo: el barrido va de π a 2π y el punto del medio queda en (0, −2).
    const c = arcoPorTresPuntos([2, 0], [0, -2], [-2, 0]);
    if (!c) throw new Error('sin arco');
    const medio = c.inicio + barrido(c.inicio, c.fin) / 2;
    expect(c.centro[0] + c.radio * Math.cos(medio)).toBeCloseTo(0, 12);
    expect(c.centro[1] + c.radio * Math.sin(medio)).toBeCloseTo(-2, 12);
  });

  it('con puntos alineados o repetidos no hay arco', () => {
    expect(arcoPorTresPuntos([0, 0], [1, 1], [2, 2])).toBeNull();
    expect(arcoPorTresPuntos([0, 0], [0, 0], [2, 2])).toBeNull();
    expect(arcoPorTresPuntos([1, 1], [1, 1], [1, 1])).toBeNull();
  });
});

describe('rellenos de los sombreados (par-impar)', () => {
  const cuadrado = (x: number, y: number, l: number): [number, number][] => [
    [x, y],
    [x + l, y],
    [x + l, y + l],
    [x, y + l],
  ];
  it('un contorno dentro de otro es un hueco; uno dentro del hueco vuelve a ser relleno', () => {
    const r = anidarContornos([cuadrado(0, 0, 10), cuadrado(2, 2, 6), cuadrado(4, 4, 2), cuadrado(20, 0, 3)]);
    expect(r.map((x) => [x.exterior[0], x.huecos.map((h) => h[0])])).toEqual([
      [[0, 0], [[2, 2]]],
      [[4, 4], []],
      [[20, 0], []],
    ]);
  });
});

describe('operaciones de la planta', () => {
  const base = () => proyecto({ tableros: [tablero({ id: 'TG' })] });

  it('crea la capa de dibujo, agrega y borra entidades, y no toca capas bloqueadas', () => {
    let p = base();
    const r = asegurarCapaDibujo(p, ids());
    p = exito(r);
    const capa = r.ok ? (r.ids[0] as string) : '';
    expect(p.planta.capas).toEqual([{ id: capa, nombre: 'Dibujo', visible: true, bloqueada: false, color: '#1f5fae' }]);
    p = exito(agregarEntidades(p, [{ capaId: capa, tipo: 'linea', a: [0, 0], b: [1, 0] }], () => 'e1'));
    expect(p.planta.entidades).toHaveLength(1);
    expect(agregarEntidades(p, [{ capaId: capa, tipo: 'linea', a: [0, 0], b: [0, 0] }]).ok).toBe(false);
    p = exito(cambiarCapa(p, capa, { bloqueada: true }));
    expect(agregarEntidades(p, [{ capaId: capa, tipo: 'linea', a: [0, 0], b: [1, 1] }]).ok).toBe(false);
    expect(exito(borrarEntidades(p, ['e1'])).planta.entidades).toHaveLength(1);
    p = exito(cambiarCapa(p, capa, { bloqueada: false }));
    expect(exito(borrarEntidades(p, ['e1'])).planta.entidades).toHaveLength(0);
  });

  it('capas: nombres únicos, mover entidades y borrar una capa con lo suyo', () => {
    let p = exito(asegurarCapaDibujo(base(), () => 'c1'));
    expect(agregarCapa(p, ' dibujo ').ok).toBe(false);
    p = exito(agregarCapa(p, 'Muros', '#333333', () => 'c2'));
    p = exito(agregarEntidades(p, [{ capaId: 'c1', tipo: 'linea', a: [0, 0], b: [1, 0] }], () => 'e1'));
    p = exito(moverACapa(p, ['e1'], 'c2'));
    expect(p.planta.entidades[0]?.capaId).toBe('c2');
    p = exito(borrarCapa(p, 'c2'));
    expect(p.planta.capas.map((c) => c.nombre)).toEqual(['Dibujo']);
    expect(p.planta.entidades).toEqual([]);
  });

  it('importa el DXF a metros juntando capas por nombre', () => {
    const conv = convertirDxf(leerDxf(dxfPrueba));
    let p = exito(agregarCapa(base(), 'muros', '#123456', () => 'existente'));
    p = exito(importarPlanta(p, { capas: conv.capas, entidades: aMetros(conv, 0.001, false), unidad: 'mm', factor: 0.001 }, ids()));
    expect(p.planta.capas.find((c) => c.id === 'existente')?.color).toBe('#123456');
    expect(p.planta.capas).toHaveLength(5);
    expect(p.planta.entidades.filter((e) => e.capaId === 'existente').length).toBeGreaterThan(0);
    expect(p.planta.unidadesDxf).toBe('mm');
    expect(cajaDeTodas(p.planta.entidades.filter((e) => e.tipo !== 'texto')).maxX).toBeCloseTo(6, 6);
  });

  it('corrige la escala de toda la planta respecto de un punto', () => {
    let p = exito(asegurarCapaDibujo(base(), () => 'c1'));
    p = exito(agregarEntidades(p, [{ capaId: 'c1', tipo: 'muro', a: [1, 1], b: [3, 1], espesor: 0.1 }], () => 'e1'));
    p = exito(escalarPlanta(p, 2, [1, 1]));
    expect(p.planta.entidades[0]).toMatchObject({ a: [1, 1], b: [5, 1], espesor: 0.2 });
    expect(escalarPlanta(p, 0).ok).toBe(false);
  });
});

describe('guardar y abrir una planta', () => {
  it('todas las entidades pasan por el archivo .tablero sin cambios', () => {
    let p = exito(asegurarCapaDibujo(proyecto({ tableros: [tablero({ id: 'TG' })] }), () => 'c1'));
    p = exito(
      agregarEntidades(
        p,
        [
          { capaId: 'c1', tipo: 'linea', a: [0, 0], b: [1, 0] },
          { capaId: 'c1', tipo: 'polilinea', puntos: [[0, 0], [1, 0], [1, 1]], cerrada: true },
          { capaId: 'c1', tipo: 'arco', centro: [0, 0], radio: 1, inicio: 0, fin: Math.PI / 2 },
          { capaId: 'c1', tipo: 'circulo', centro: [2, 2], radio: 0.3 },
          { capaId: 'c1', tipo: 'texto', pos: [3, 3], texto: 'Baño', altura: 0.2, rotacion: 0 },
          { capaId: 'c1', tipo: 'muro', a: [0, 5], b: [4, 5], espesor: 0.15 },
          { capaId: 'c1', tipo: 'cota', a: [0, 5], b: [4, 5], desplazamiento: 0.5, altura: 0.15 },
        ],
        ids(),
      ),
    );
    const leido = deserializarProyecto(serializarProyecto(p));
    expect(leido.planta).toEqual(p.planta);
    const roto = JSON.parse(serializarProyecto(p));
    roto.planta.entidades[0].a = [0];
    expect(() => deserializarProyecto(JSON.stringify(roto))).toThrow(/planta\.entidades\[0\]\.a/);
  });
});
