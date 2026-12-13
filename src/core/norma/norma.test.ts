import { describe, expect, it } from 'vitest';
import { fuentesPrueba, normaDesde, normaPrueba, sinIz } from '../../../tests/helpers/normaPrueba.ts';
import { cargarNorma } from './cargar.ts';
import {
  diferencialRequerido,
  factorAgrupamiento,
  factorTemperatura,
  izDeTabla,
  reactanciaOhmPorM,
  reglaPE,
  seccionesDisponibles,
} from './consultas.ts';
import { ARCHIVOS_NORMA } from './tipos.ts';
import { FUENTES_NORMA_UTE, NORMA_UTE } from './ute.ts';

describe('JSON reales de src/data/norma-ute', () => {
  it('tienen la estructura completa y se cargan sin errores de forma', () => {
    expect(NORMA_UTE.diagnostico.errores).toEqual([]);
    expect(NORMA_UTE.norma).not.toBeNull();
  });

  it('los diez archivos están marcados pendiente_verificar', () => {
    expect([...NORMA_UTE.diagnostico.archivosPendientesVerificar].sort()).toEqual(
      Object.values(ARCHIVOS_NORMA).sort(),
    );
  });

  it('ningún archivo tiene valores cargados sin indicar de dónde salen', () => {
    // Regla de oro (CLAUDE.md): no se inventan valores normativos. Un archivo
    // puede tener datos solo si dice de dónde salen; una vez verificado contra
    // el RBT, también la edición.
    for (const [clave, archivo] of Object.entries(ARCHIVOS_NORMA)) {
      const cargados = NORMA_UTE.diagnostico.valoresCargados[archivo] ?? 0;
      if (cargados === 0) continue;
      const crudo = FUENTES_NORMA_UTE[clave as keyof typeof ARCHIVOS_NORMA] as {
        fuente: string;
        edicion: string;
        pendiente_verificar: boolean;
      };
      expect(crudo.fuente, `${archivo} tiene ${cargados} valores pero la fuente no está completa`).not.toContain('__');
      expect(crudo.fuente.trim(), `${archivo} tiene ${cargados} valores sin fuente`).not.toBe('');
      if (!crudo.pendiente_verificar) {
        expect(crudo.edicion, `${archivo} está verificado pero falta la edición del RBT`).not.toBe('');
      }
    }
  });

  it('los colores del RBT (cap. II 3.2 i) están cargados, con su fuente y a verificar', () => {
    const c = NORMA_UTE.norma?.coloresConductores;
    expect(c?.pendienteVerificar).toBe(true);
    expect(c?.fuente).toMatch(/Cap\. II num\. 3\.2 i/);
    expect(c?.fases).toEqual({ L1: 'rojo', L2: 'blanco', L3: 'marron' });
    expect(c?.neutro).toBe('celeste');
    expect(c?.proteccion).toEqual({ PE: 'verde_amarillo', PEN: null });
    expect(c?.admitidosEnPE).toEqual(['verde_amarillo', 'verde']);
  });

  it('el diferencial es obligatorio (cap. VI num. 4) y de 30 mA en viviendas (cap. VIII num. 5 a)', () => {
    const d = NORMA_UTE.norma?.diferencial;
    expect(d?.pendienteVerificar).toBe(true);
    expect(d?.fuente).toMatch(/Cap\. VIII num\. 5 a/);
    for (const [tipo, v] of Object.entries(d?.porTipo ?? {})) {
      // La línea general (ICP → TG) no lleva el diferencial del tablero (cap. XXIII num. 9).
      expect(v).toEqual(tipo === 'linea_general' ? { requiere: false, idnMa: 'no_aplica' } : { requiere: true, idnMa: 30 });
    }
    expect(d?.aplicaIdnEnDestinos).toEqual(['vivienda']);
  });

  it('el diagnóstico lista cada dato pendiente con su ubicación', () => {
    const { pendientes } = NORMA_UTE.diagnostico;
    expect(pendientes.length).toBeGreaterThan(0);
    // Lo que el RBT no trae (o falta definir) sigue pendiente, con su ruta.
    expect(pendientes.some((x) => x.archivo === 'secciones-minimas.json')).toBe(false);
    expect(pendientes.some((x) => x.archivo === 'protecciones-normalizadas.json')).toBe(false);
    expect(pendientes.some((x) => x.archivo === 'conductor-proteccion.json')).toBe(false);
    expect(pendientes.some((x) => x.archivo === 'conductor-neutro.json')).toBe(false);
  });

  it('el neutro trifásico es igual a la fase (decisión de Rodrigo, 2026-12-13: el RBT no trae la regla)', async () => {
    const { reglaNeutroTrifasico } = await import('./consultas.ts');
    const n = NORMA_UTE.norma;
    if (!n) throw new Error('la norma real no carga');
    for (const s of [1.5, 16, 50, 240]) expect(reglaNeutroTrifasico(n, s)).toMatchObject({ tipo: 'valor', valor: { tipo: 'igual_fase' } });
    expect(n.conductorNeutro.fuente).toMatch(/Decisión de Rodrigo/);
    expect(n.conductorNeutro.pendienteVerificar).toBe(true);
  });

  it('el PE es igual a la fase (cap. XXIII num. 4 y 10.1 b, interpretación aceptada por Rodrigo)', async () => {
    const { reglaPE } = await import('./consultas.ts');
    const n = NORMA_UTE.norma;
    if (!n) throw new Error('la norma real no carga');
    const chica = { destino: 'vivienda', potenciaContratadaKW: 9, claseTension: '220' } as const;
    for (const s of [1.5, 16, 50, 240]) expect(reglaPE(n, s, chica)).toMatchObject({ tipo: 'valor', valor: { tipo: 'igual_fase' } });
    expect(n.conductorProteccion.pendienteVerificar).toBe(true);
  });

  it('la regla del PE vale solo en instalaciones chicas (cap. XXIII num. 4): fuera de eso, sin dato', async () => {
    const { reglaPE } = await import('./consultas.ts');
    const n = NORMA_UTE.norma;
    if (!n) throw new Error('la norma real no carga');
    const faltan = (d: { tipo: string; faltan?: string[] }) => (d.tipo === 'sin_dato' ? (d.faltan ?? []).join(' | ') : 'valor');
    expect(reglaPE(n, 2.5, { destino: 'comercio', potenciaContratadaKW: 20, claseTension: '380' }).tipo).toBe('valor');
    expect(faltan(reglaPE(n, 2.5, { destino: 'vivienda', potenciaContratadaKW: 16, claseTension: '220' }))).toMatch(/más de 15 kW en 220 V/);
    expect(faltan(reglaPE(n, 2.5, { destino: 'vivienda', potenciaContratadaKW: null, claseTension: '220' }))).toMatch(/^potencia contratada/);
    expect(faltan(reglaPE(n, 2.5, { destino: null, potenciaContratadaKW: 9, claseTension: '220' }))).toMatch(/^destino de la instalación/);
    expect(faltan(reglaPE(n, 2.5, { destino: 'otro', potenciaContratadaKW: 9, claseTension: '220' }))).toMatch(/regla del PE para otro destino/);
  });

  it('30 mA solo en viviendas (cap. VIII num. 5 a); la línea general no lleva el diferencial del tablero', async () => {
    const { diferencialRequerido } = await import('./consultas.ts');
    const n = NORMA_UTE.norma;
    if (!n) throw new Error('la norma real no carga');
    expect(diferencialRequerido(n, 'tomacorrientes', 'vivienda')).toMatchObject({ valor: { requiere: true, idnMa: 30 } });
    expect(diferencialRequerido(n, 'tomacorrientes', 'industria')).toMatchObject({ valor: { requiere: true, idnMa: null } });
    expect(diferencialRequerido(n, 'tomacorrientes', null).tipo).toBe('sin_dato');
    expect(diferencialRequerido(n, 'linea_general', 'vivienda')).toMatchObject({ valor: { requiere: false } });
  });

  it('la línea general: 6 mm² mínimo, la fila de derivaciones individuales del num. 9 (decisión de Rodrigo)', async () => {
    const { seccionMinima } = await import('./consultas.ts');
    const n = NORMA_UTE.norma;
    if (!n) throw new Error('la norma real no carga');
    const s = seccionMinima(n, 'linea_general');
    expect(s).toMatchObject({ tipo: 'valor', valor: 6 });
    expect(s.tipo === 'valor' && s.fuente).toMatch(/derivaciones individuales/);
    // El alimentador no tiene mínimo fijo: sale de la carga (decisión de Rodrigo).
    expect(seccionMinima(n, 'alimentador')).toMatchObject({ tipo: 'valor', valor: 'no_aplica' });
  });

  it('desequilibrio admitido: 20 % hasta 50 kW contratados y 15 % arriba (cap. II, Tabla I)', async () => {
    const { desequilibrioAdmitido } = await import('./consultas.ts');
    const n = NORMA_UTE.norma;
    if (!n) throw new Error('la norma real no carga');
    expect(desequilibrioAdmitido(n, 12)).toMatchObject({ valor: 20 });
    expect(desequilibrioAdmitido(n, 50)).toMatchObject({ valor: 20 });
    expect(desequilibrioAdmitido(n, 50.5)).toMatchObject({ valor: 15 });
    expect(desequilibrioAdmitido(n, null).tipo).toBe('sin_dato');
    expect(n.desequilibrio.pendienteVerificar).toBe(true);
  });

  it('las tablas del RBT (Anexo del Cap. II) están cargadas, con su fuente y a verificar', async () => {
    const { izDeTabla, factorTemperatura, factorAgrupamiento, limiteCaidaTotal, limiteCaidaTramo, temperaturaServicio, seccionMinima } = await import('./consultas.ts');
    const n = NORMA_UTE.norma;
    if (!n) throw new Error('la norma real no carga');
    const v = <T>(d: { tipo: string; valor?: T }) => (d.tipo === 'valor' ? d.valor : 'sin dato');
    // Tabla X (PVC, conducto) y XI (XLPE, conducto)
    expect([2.5, 4, 6, 10].map((s) => v(izDeTabla(n, 'conducto', 'PVC', 2, s)))).toEqual([25, 34, 43, 60]);
    expect([2.5, 4, 6, 10].map((s) => v(izDeTabla(n, 'conducto', 'PVC', 3, s)))).toEqual([22, 30, 38, 53]);
    expect(v(izDeTabla(n, 'conducto', 'XLPE', 2, 2.5))).toBe(32);
    // Tabla VI (PVC al aire): unipolares y multipolar
    expect(v(izDeTabla(n, 'aire_unipolares', 'PVC', 2, 2.5))).toBe(32);
    expect(v(izDeTabla(n, 'aire_multipolar', 'PVC', 3, 2.5))).toBe(26);
    // Tabla XIV, num. 5.1 y num. 8
    expect([25, 30, 40].map((t) => v(factorTemperatura(n, 'PVC', t)))).toEqual([1, 0.94, 0.82]);
    expect(v(factorTemperatura(n, 'XLPE', 80))).toBe(0.39);
    expect([2, 3, 4, 7, 8, 20].map((k) => v(factorAgrupamiento(n, 'conducto', k)))).toEqual([1, 1, 0.9, 0.9, 0.7, 0.7]);
    expect(v(factorAgrupamiento(n, 'aire_unipolares', 4))).toBe('sin dato');
    expect([v(limiteCaidaTotal(n, 'iluminacion')), v(limiteCaidaTotal(n, 'tomacorrientes')), v(limiteCaidaTramo(n, 'iluminacion'))]).toEqual([3, 5, 'no_aplica']);
    expect([v(temperaturaServicio(n, 'PVC')), v(temperaturaServicio(n, 'XLPE'))]).toEqual([70, 90]);
    expect([v(seccionMinima(n, 'iluminacion')), v(seccionMinima(n, 'tomacorrientes'))]).toEqual([0.75, 1.5]);
    for (const archivo of ['corrientesAdmisibles', 'factoresTemperatura', 'factoresAgrupamiento', 'caidaTension', 'seccionesMinimas'] as const) {
      expect(n[archivo].fuente, archivo).toMatch(/Cap\. II Anexo/);
      expect(n[archivo].pendienteVerificar, archivo).toBe(true);
    }
  });
});

describe('cargarNorma', () => {
  it('la norma ficticia de prueba carga completa, sin pendientes', () => {
    const { norma, diagnostico } = cargarNorma(fuentesPrueba());
    expect(diagnostico.errores).toEqual([]);
    expect(diagnostico.pendientes).toEqual([]);
    expect(diagnostico.archivosPendientesVerificar).toEqual([]);
    expect(norma).not.toBeNull();
  });

  it('detecta null como pendiente y pendiente_verificar por archivo', () => {
    const f = fuentesPrueba();
    const porTipo = f.seccionesMinimas['porTipo'] as Record<string, unknown>;
    f.seccionesMinimas = { ...f.seccionesMinimas, pendiente_verificar: true, porTipo: { ...porTipo, motor: null } };
    const { norma, diagnostico } = cargarNorma(f);
    expect(norma).not.toBeNull();
    expect(diagnostico.pendientes).toEqual([{ archivo: 'secciones-minimas.json', ruta: 'porTipo.motor' }]);
    expect(diagnostico.archivosPendientesVerificar).toEqual(['secciones-minimas.json']);
  });

  it('rechaza errores de forma y los junta todos', () => {
    const f = fuentesPrueba();
    f.seccionesMinimas = { ...f.seccionesMinimas, porTipo: { iluminacion: 'mucho' } };
    f.caidaTension = { ...f.caidaTension, fuente: 3 };
    delete (f as Partial<typeof f>).diferencial;
    const { norma, diagnostico } = cargarNorma(f);
    expect(norma).toBeNull();
    const texto = diagnostico.errores.join('\n');
    expect(texto).toContain('secciones-minimas.json › porTipo.iluminacion');
    expect(texto).toContain('secciones-minimas.json › porTipo.motor: falta');
    expect(texto).toContain('caida-tension.json › fuente');
    expect(texto).toContain('diferencial.json › (raíz)');
  });

  it('rechaza In normalizadas desordenadas', () => {
    const f = fuentesPrueba();
    f.proteccionesNormalizadas = { ...f.proteccionesNormalizadas, corrientesNominalesA: [10, 6] };
    expect(cargarNorma(f).diagnostico.errores.join()).toMatch(/de menor a mayor/);
  });
});

describe('consultas', () => {
  const n = normaPrueba();

  it('Iz y secciones de la tabla del método', () => {
    expect(seccionesDisponibles(n, 'M1', 'PVC', 2)).toMatchObject({ valor: [1.5, 2.5, 4, 6, 10, 16, 25] });
    expect(izDeTabla(n, 'M1', 'PVC', 3, 4)).toMatchObject({ tipo: 'valor', valor: 24 });
    expect(izDeTabla(n, 'B9', 'PVC', 2, 4)).toMatchObject({ tipo: 'sin_dato' });
    expect(izDeTabla(n, 'M1', 'XLPE', 3, 4)).toMatchObject({ tipo: 'sin_dato' });
  });

  it('temperatura y agrupamiento usan la fila siguiente más alta y lo anotan', () => {
    expect(factorTemperatura(n, 'PVC', 30)).toMatchObject({ valor: 1 });
    const ft = factorTemperatura(n, 'PVC', 35);
    expect(ft).toMatchObject({ valor: 0.8 });
    expect(ft.tipo === 'valor' && ft.nota).toMatch(/35 °C no está en la tabla: se usó 40 °C/);
    expect(factorTemperatura(n, 'PVC', 55).tipo).toBe('sin_dato');
    expect(factorAgrupamiento(n, 'M1', 4)).toMatchObject({ valor: 0.5 });
    expect(factorAgrupamiento(n, 'M1', 7).tipo).toBe('sin_dato');
  });

  it('reactancia en Ω/m, reglas de PE y diferencial', () => {
    expect(reactanciaOhmPorM(n, 25)).toMatchObject({ valor: 0.00008 });
    const ctx = { destino: 'vivienda', potenciaContratadaKW: null, claseTension: '220' } as const;
    expect(reglaPE(n, 10, ctx)).toMatchObject({ valor: { tipo: 'igual_fase' } });
    expect(reglaPE(n, 25, ctx)).toMatchObject({ valor: { tipo: 'fija', mm2: 16 } });
    expect(reglaPE(n, 70, ctx)).toMatchObject({ valor: { tipo: 'fraccion_fase', factor: 0.5 } });
    expect(diferencialRequerido(n, 'alimentador', 'vivienda')).toMatchObject({ valor: { requiere: false, idnMa: null } });
    expect(diferencialRequerido(n, 'motor', 'vivienda')).toMatchObject({ valor: { requiere: true, idnMa: 300 } });
  });

  it('un dato en null da sin_dato con la descripción de lo que falta', () => {
    const f = fuentesPrueba();
    sinIz(f, 'M1', 0, '2.5');
    const r = izDeTabla(normaDesde(f), 'M1', 'PVC', 2, 2.5);
    expect(r).toEqual({
      tipo: 'sin_dato',
      faltan: ['corrientes-admisibles.json: Iz de 2,5 mm² (método "M1", PVC, 2 conductores cargados)'],
    });
  });
});
