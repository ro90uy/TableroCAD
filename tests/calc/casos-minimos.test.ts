/**
 * Casos mínimos de docs/03-CALCULO-UTE.md, con la norma FICTICIA de
 * tests/fixtures/norma-prueba. Los valores esperados están calculados a mano
 * (ρθ del cobre a 70 °C = 0,017241 × (1 + 0,00393 × 50) = 0,02062886 Ω·mm²/m).
 */
import { describe, expect, it } from 'vitest';
import { COBRE } from '../../src/core/calc/constantes.ts';
import { calcularProyecto } from '../../src/core/calc/proyecto.ts';
import type { ResultadoCircuito } from '../../src/core/calc/tipos.ts';
import type { Circuito, Proyecto } from '../../src/core/model/tipos.ts';
import { NORMA_UTE } from '../../src/core/norma/ute.ts';
import {
  catalogoPrueba,
  circuito,
  dispositivo,
  proyecto,
  salida,
  seccional,
  SUMINISTRO_MONO,
  SUMINISTRO_TRI,
  tablero,
} from '../helpers/constructores.ts';
import { fuentesPrueba, normaDesde, normaPrueba, sinIz } from '../helpers/normaPrueba.ts';

const norma = normaPrueba();

/** Proyecto con un solo tablero general y los circuitos dados. */
function enTG(circuitos: Partial<Circuito>[], suministro = proyecto({ tableros: [] }).suministro, extra: Partial<Parameters<typeof proyecto>[0]> = {}): Proyecto {
  return proyecto({
    suministro,
    tableros: [tablero({ id: 'TG' })],
    circuitos: circuitos.map((c, i) => circuito({ id: `C${i + 1}`, tableroId: 'TG', ...c })),
    ...extra,
  });
}

/**
 * Con la norma real: línea general de 0 m forzada a 10 mm² (su sección mínima
 * todavía no está cargada) y una vivienda de 9 kW contratados (para la regla del PE).
 */
const REAL_EXTRA = { lineaGeneral: { metodoInstalacion: 'conducto', seccionForzadaMm2: 10 }, potenciaContratadaKW: 9 } as const;

function calcular(p: Proyecto, n = norma, opciones = {}): Record<string, ResultadoCircuito> {
  return calcularProyecto(p, n, opciones).circuitos;
}

function uno(c: Partial<Circuito>, suministro?: Proyecto['suministro'], n = norma, extra: Partial<Parameters<typeof proyecto>[0]> = {}): ResultadoCircuito {
  const r = calcular(enTG([c], suministro, extra), n)['C1'];
  if (!r) throw new Error('sin resultado');
  return r;
}

describe('monofásico simple', () => {
  const r = uno({ tipo: 'iluminacion', potenciaW: 2000, longitud: { modo: 'manual', m: 10 } });

  it('calcula Ib, In, Iz, ΔU y la sección', () => {
    expect(r.estado).toBe('ok');
    expect(r.sistema).toBe('monofasico');
    expect(r.ib).toBeCloseTo(9.0909, 3);
    expect(r.in).toBe(10);
    expect(r.inOrigen).toBe('calculada');
    expect(r.seccionPorCorriente).toBe(1.5);
    expect(r.seccionPorCaida).toBe(1.5);
    expect(r.seccionMinima).toBe(1.5);
    expect(r.seccion).toBe(1.5);
    expect(r.iz).toBe(15);
    expect(r.duTramoPct).toBeCloseTo(1.13658, 4);
    expect(r.duAcumuladaPct).toBeCloseTo(1.13658, 4);
    expect(r.seccionPE).toBe(1.5);
    expect(r.seccionNeutro).toBe(1.5);
    expect(r.diferencial).toEqual({ requiere: true, idnMa: 30 });
  });

  it('deja la traza de qué tabla y qué factor se usaron', () => {
    const regla = (n: string) => r.traza.find((t) => t.regla === n);
    expect(regla('Iz tabla')).toMatchObject({ valor: 15, fuente: 'corrientes-admisibles.json (FICTICIO (tests))' });
    expect(regla('Ft')).toMatchObject({ valor: 1, fuente: 'factores-temperatura.json (FICTICIO (tests))' });
    expect(regla('Fa')).toMatchObject({ valor: 1, fuente: 'factores-agrupamiento.json (FICTICIO (tests))' });
    expect(regla('In')?.detalle).toBe('menor In normalizada ≥ Ib');
    expect(regla('ρθ')?.valor).toBeCloseTo(0.0206289, 6);
  });
});

describe('trifásico', () => {
  const r = uno(
    {
      tipo: 'motor',
      fases: ['L1', 'L2', 'L3'],
      conductoresCargados: 3,
      potenciaW: 15000,
      cosPhi: 0.8,
      longitud: { modo: 'manual', m: 20 },
    },
    SUMINISTRO_TRI,
  );

  it('usa √3 × U_FF y la tabla de 3 conductores cargados', () => {
    expect(r.estado).toBe('ok');
    expect(r.sistema).toBe('trifasico');
    expect(r.ib).toBeCloseTo(28.4876, 3);
    expect(r.in).toBe(32);
    // Iz PVC/3: 6 mm² = 31 A < 32 A; 10 mm² = 44 A.
    expect(r.seccionPorCorriente).toBe(10);
    expect(r.seccionPorCaida).toBe(1.5);
    expect(r.seccionMinima).toBe(2.5);
    expect(r.seccion).toBe(10);
    expect(r.duTramoPct).toBeCloseTo(0.42858, 4);
    expect(r.seccionNeutro).toBe(10);
    expect(r.diferencial).toEqual({ requiere: true, idnMa: 300 });
  });
});

describe('dominancias', () => {
  it('la caída de tensión domina en un circuito largo', () => {
    const r = uno({ tipo: 'iluminacion', potenciaW: 2000, longitud: { modo: 'manual', m: 60 } });
    // ΔU%(S) = 10,2292 / S; límite de iluminación 3 % → 2,5 da 4,09 %, 4 da 2,56 %.
    expect(r.seccionPorCorriente).toBe(1.5);
    expect(r.seccionPorCaida).toBe(4);
    expect(r.seccion).toBe(4);
    expect(r.duTramoPct).toBeCloseTo(2.5573, 3);
    expect(r.estado).toBe('ok');
  });

  it('la sección mínima domina en un circuito chico', () => {
    const r = uno({ tipo: 'tomacorrientes', potenciaW: 1000, longitud: { modo: 'manual', m: 5 } });
    expect(r.in).toBe(6);
    expect(r.seccionPorCorriente).toBe(1.5);
    expect(r.seccionPorCaida).toBe(1.5);
    expect(r.seccionMinima).toBe(2.5);
    expect(r.seccion).toBe(2.5);
  });
});

describe('sección forzada', () => {
  const forzada: Partial<Circuito> = {
    tipo: 'iluminacion',
    potenciaW: 3000,
    longitud: { modo: 'manual', m: 10 },
    seccionForzadaMm2: 1.5,
  };

  it('se usa, se verifica y se avisa que no cumple', () => {
    const r = uno(forzada);
    expect(r.seccion).toBe(1.5);
    expect(r.seccionForzada).toBe(true);
    expect(r.in).toBe(16);
    expect(r.estado).toBe('error');
    expect(r.avisos).toContainEqual(expect.objectContaining({ nivel: 'error', codigo: 'forzada_no_cumple' }));
    expect(r.avisos.find((a) => a.codigo === 'forzada_no_cumple')?.mensaje).toMatch(/In = 16 A y Iz corregida = 15,0 A/);
    expect(r.avisos).toContainEqual(expect.objectContaining({ nivel: 'info', mensaje: 'Sin forzar, el cálculo da 2,5 mm².' }));
  });

  it('en un circuito existente queda como "existente no conforme" y no bloquea', () => {
    const r = uno({ ...forzada, estado: 'existente' });
    expect(r.estado).toBe('advertencia');
    expect(r.avisos).toContainEqual(expect.objectContaining({ nivel: 'advertencia', codigo: 'forzada_no_cumple' }));
    expect(r.avisos).toContainEqual(expect.objectContaining({ nivel: 'advertencia', codigo: 'existente_no_conforme' }));
  });

  it('una forzada que cumple queda ok', () => {
    expect(uno({ ...forzada, seccionForzadaMm2: 4 }).estado).toBe('ok');
  });
});

describe('dato normativo faltante', () => {
  it('un valor en null da "sin dato" y dice exactamente qué falta', () => {
    const f = fuentesPrueba();
    sinIz(f, 'M1', 0, '1.5');
    const r = uno({ tipo: 'iluminacion', potenciaW: 2000 }, undefined, normaDesde(f));
    expect(r.estado).toBe('sin_dato');
    expect(r.seccion).toBeNull();
    expect(r.ib).toBeCloseTo(9.0909, 3); // lo que no depende del dato faltante se calcula igual
    expect(r.avisos).toContainEqual({
      nivel: 'sin_dato',
      codigo: 'sin_dato',
      mensaje: 'Falta: corrientes-admisibles.json: Iz de 1,5 mm² (método "M1", PVC, 2 conductores cargados)',
    });
  });

  it('con los JSON reales, lo que falta (método inexistente, PE) da "sin dato", sin valores por defecto', () => {
    const real = NORMA_UTE.norma;
    if (!real) throw new Error('la norma real no carga');
    const r = uno({ tipo: 'iluminacion', potenciaW: 2000 }, undefined, real);
    expect(r.estado).toBe('sin_dato');
    // La In sale de la lista IEC 60898-1 (Ib = 2000 / 220 = 9,09 A → 10 A); el resto depende del método "M1", que no existe.
    expect(r.in).toBe(10);
    expect([r.iz, r.seccion, r.duTramoPct, r.seccionPE]).toEqual([null, null, null, null]);
    // El diferencial sí está cargado (RBT cap. VI num. 4): obligatorio, sin IΔn fijo por tipo.
    expect(r.diferencial).toMatchObject({ requiere: true });
    expect(r.avisos.every((a) => a.nivel === 'sin_dato')).toBe(true);
  });

  it('una longitud de planta sin trazado también es "sin dato"; con trazado suma el margen', () => {
    const p = enTG([{ tipo: 'iluminacion', potenciaW: 2000, longitud: { modo: 'planta' } }]);
    expect(calcular(p)['C1']?.estado).toBe('sin_dato');
    p.config.margenLongitudPct = 10;
    const r = calcular(p, norma, { longitudPlantaM: () => 50 })['C1'];
    // 50 m + 10 % = 55 m → ΔU%(1,5) = 2 × 55 × 9,0909 × ρθ / 1,5 / 220 × 100 = 6,2512 %
    expect(r?.traza.find((t) => t.regla === 'ΔU tramo')?.detalle).toMatch(/L = 55,00 m/);
  });
});

describe('errores de datos y de protección', () => {
  it('datos inválidos son error aunque el circuito sea existente', () => {
    const r = uno({ cosPhi: 0, estado: 'existente' });
    expect(r.estado).toBe('error');
    expect(r.avisos[0]?.codigo).toBe('datos_invalidos');
  });

  it('Ib mayor que la mayor In normalizada', () => {
    const r = uno({ potenciaW: 20000 });
    expect(r.estado).toBe('error');
    expect(r.avisos.map((a) => a.codigo)).toContain('ib_supera_in_maxima');
  });

  it('avisa si los conductores cargados no coinciden con el sistema', () => {
    const r = uno({ conductoresCargados: 3, potenciaW: 500 });
    expect(r.avisos.map((a) => a.codigo)).toContain('conductores_cargados');
  });
});

/**
 * TG (trifásico) → F1 (monofásico, 30 m, salida QF1 de 16 A) → TS1 (fs 0,8, general de 25 A).
 * TS1: C1 "otro" 2000 W a 40 m, C2 iluminación 1000 W a 10 m, C3 uso específico 3000 W A RETIRAR.
 */
function proyectoSeccional(): Proyecto {
  return proyecto({
    suministro: SUMINISTRO_TRI,
    tableros: [
      tablero({ id: 'TG', dispositivos: [dispositivo('QF1', 'termica-2p', { in: 16 })] }),
      seccional('TS1', { desde: 'TG', dispositivoId: 'QF1', circuitoId: 'F1' }, {
        nombre: 'TS1 Cocina',
        factorSimultaneidad: 0.8,
        dispositivos: [dispositivo('IG', 'general-2p', { in: 25 })],
      }),
    ],
    circuitos: [
      circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1', potenciaW: 0, longitud: { modo: 'manual', m: 30 } }),
      circuito({ id: 'C1', tableroId: 'TS1', tipo: 'otro', potenciaW: 2000, longitud: { modo: 'manual', m: 40 } }),
      circuito({ id: 'C2', tableroId: 'TS1', tipo: 'iluminacion', potenciaW: 1000, longitud: { modo: 'manual', m: 10 } }),
      circuito({ id: 'C3', tableroId: 'TS1', tipo: 'uso_especifico', potenciaW: 3000, estado: 'retirar' }),
    ],
  });
}

describe('seccional con alimentador', () => {
  const res = calcularProyecto(proyectoSeccional(), norma, { catalogo: catalogoPrueba });
  const f1 = res.circuitos['F1'];
  const c1 = res.circuitos['C1'];

  it('la carga del alimentador es la demanda del seccional', () => {
    expect(res.problemas).toEqual([]);
    expect(res.tableros['TS1']).toMatchObject({ demandaW: 2400, potenciaInstaladaW: 3000, sistema: 'monofasico' });
    expect(f1?.potenciaCalculoW).toBe(2400);
    expect(f1?.ib).toBeCloseTo(10.9091, 3);
    expect(f1?.in).toBe(16);
    expect(f1?.inOrigen).toBe('asignada');
  });

  it('el alimentador se dimensiona con su propio límite de caída', () => {
    // ΔU%(S) = 6,1375 / S; límite de alimentador 1 % → 6 mm² da 1,02 %, 10 mm² da 0,61 %.
    expect(f1?.seccionPorCorriente).toBe(2.5);
    expect(f1?.seccionPorCaida).toBe(10);
    expect(f1?.seccion).toBe(10);
    expect(f1?.duTramoPct).toBeCloseTo(0.61375, 4);
    expect(res.tableros['TS1']?.duAcumuladaPct).toBeCloseTo(0.61375, 4);
  });

  it('la caída acumulada se suma y el límite total puede mandar', () => {
    // C1: ΔU%(S) = 6,8195 / S. Con 1,5 mm² el tramo da 4,55 % (≤ 5) pero acumulado 5,16 % (> 5) → 2,5 mm².
    expect(c1?.seccionPorCorriente).toBe(1.5);
    expect(c1?.seccionPorCaida).toBe(2.5);
    expect(c1?.seccion).toBe(2.5);
    expect(c1?.duTramoPct).toBeCloseTo(2.72778, 4);
    expect(c1?.duAcumuladaPct).toBeCloseTo(3.34153, 4);
  });

  it('avisa el escalonamiento: el alimentador protege con menos que el general del seccional', () => {
    expect(f1?.estado).toBe('advertencia');
    expect(f1?.avisos.find((a) => a.codigo === 'escalonamiento')?.mensaje).toMatch(/In = 16 A.*In = 25 A/);
  });

  it('un límite total que ya se supera aguas arriba se informa en los circuitos del seccional', () => {
    const p = proyectoSeccional();
    const f = p.circuitos.find((c) => c.id === 'F1');
    if (f) f.seccionForzadaMm2 = 1.5; // ΔU del alimentador: 4,09 %
    const fuentes = fuentesPrueba();
    const limites = fuentes.caidaTension['limitesPct'] as Record<string, Record<string, unknown>>;
    for (const tipo of Object.keys(limites['totalPorTipo'] ?? {})) (limites['totalPorTipo'] as Record<string, unknown>)[tipo] = 3;
    const r = calcularProyecto(p, normaDesde(fuentes)).circuitos;
    expect(r['C1']?.avisos.map((a) => a.codigo)).toContain('caida_aguas_arriba');
  });
});

describe('lo marcado "a retirar" no entra en el cálculo', () => {
  it('ni en los resultados ni en la carga del alimentador', () => {
    const res = calcularProyecto(proyectoSeccional(), norma);
    expect(res.filtro).toBe('final');
    expect(res.circuitos['C3']).toBeUndefined();
    expect(Object.keys(res.circuitos).sort()).toEqual(['C1', 'C2', 'F1', 'LG']);
    expect(res.tableros['TS1']?.demandaW).toBe(2400); // (2000 + 1000) × 0,8, sin los 3000 W de C3
  });

  it('con el filtro "todo" sí aparece (control)', () => {
    const res = calcularProyecto(proyectoSeccional(), norma, { filtro: 'todo' });
    expect(res.circuitos['C3']).toBeDefined();
    expect(res.tableros['TS1']?.demandaW).toBe(4800);
  });
});

describe('balance de fases', () => {
  it('sugiere un reparto por potencia decreciente a la fase menos cargada', () => {
    const potencias = [3000, 2500, 2000, 1500, 1000, 500];
    const p = enTG(
      potencias.map((w) => ({ potenciaW: w, fases: ['L1'] as Circuito['fases'], longitud: { modo: 'manual' as const, m: 1 } })),
      SUMINISTRO_TRI,
    );
    const b = calcularProyecto(p, norma).tableros['TG']?.balance;
    expect(b?.actual.cargasW).toEqual({ L1: 10500, L2: 0, L3: 0 });
    expect(b?.actual.desbalancePct).toBeCloseTo(300, 6);
    expect(b?.sugerido.cargasW).toEqual({ L1: 3500, L2: 3500, L3: 3500 });
    expect(b?.sugerido.desbalancePct).toBe(0);
    expect(b?.sugerido.asignacion).toEqual({ C1: 'L1', C2: 'L2', C3: 'L3', C4: 'L3', C5: 'L2', C6: 'L1' });
  });

  it('no aplica en un tablero monofásico', () => {
    expect(calcularProyecto(enTG([{}]), norma).tableros['TG']?.balance).toBeNull();
  });
});

describe('problemas del modelo de tableros', () => {
  it('circuitos de un seccional desconectado quedan en error', () => {
    const p = proyectoSeccional();
    const ts1 = p.tableros[1];
    if (ts1) delete ts1.alimentacion;
    const res = calcularProyecto(p, norma);
    expect(res.problemas.map((x) => x.codigo)).toContain('seccional_sin_alimentacion');
    expect(res.circuitos['C1']?.avisos[0]?.codigo).toBe('tablero_no_conectado');
    expect(res.circuitos['F1']?.avisos[0]?.codigo).toBe('alimentador_inconsistente');
  });
});

describe('con las tablas reales del RBT (Anexo del Cap. II)', () => {
  it('alumbrado de 2000 W en 230 V, 20 m en conducto, PVC, térmica de 10 A: 1,5 mm² por caída', () => {
    const real = NORMA_UTE.norma;
    if (!real) throw new Error('la norma real no carga');
    const p = proyecto({
      ...REAL_EXTRA,
      suministro: { ...SUMINISTRO_MONO, tensionFN: 230, tensionFF: 400 },
      tableros: [
        tablero({
          id: 'TG',
          dispositivos: [dispositivo('T1', 'termica-1pn', { in: 10, curva: 'C' })],
          conductores: [salida('s1', 'T1', 'C1')],
        }),
      ],
      circuitos: [
        circuito({
          id: 'C1',
          tableroId: 'TG',
          tipo: 'iluminacion',
          potenciaW: 2000,
          metodoInstalacion: 'conducto',
          aislacion: 'PVC',
          conductoresCargados: 2,
          agrupamiento: 2,
          tempAmbienteC: 25,
          longitud: { modo: 'manual', m: 20 },
        }),
      ],
    });
    const r = calcularProyecto(p, real).circuitos['C1'];
    if (!r) throw new Error('sin resultado');
    expect(r.ib).toBeCloseTo(8.6957, 3); // 2000 / 230
    expect([r.in, r.inOrigen]).toEqual([10, 'asignada']);
    expect(r.seccionMinima).toBe(0.75); // num. 9: derivaciones para alumbrado
    expect(r.seccionPorCaida).toBe(1.5); // 0,75 → 4,16 %; 1 → 3,12 %; 1,5 → 2,08 % (límite 3 %)
    expect(r.seccion).toBe(1.5);
    expect(r.iz).toBe(19); // Tabla X, 1,5 mm², 2 conductores × Ft 1 × Fa 1
    expect(r.duTramoPct).toBeCloseTo(2.0798, 3);
    // PE igual a la fase (RBT cap. XXIII num. 4 y 10.1 b, interpretación aceptada por Rodrigo).
    expect(r.seccionPE).toBe(1.5);
    expect(r.traza.find((t) => t.regla === 'PE')?.fuente).toMatch(/Cap\. XXIII num\. 4 y 10\.1 b/);
  });

  it('tomacorrientes de 3500 W en 230 V, 15 m en conducto, 30 °C, sin térmica asignada: In 16 A (IEC 60898-1), 1,5 mm²', () => {
    const real = NORMA_UTE.norma;
    if (!real) throw new Error('la norma real no carga');
    const r = uno(
      {
        tipo: 'tomacorrientes',
        potenciaW: 3500,
        metodoInstalacion: 'conducto',
        aislacion: 'PVC',
        conductoresCargados: 2,
        agrupamiento: 2,
        tempAmbienteC: 30,
        longitud: { modo: 'manual', m: 15 },
      },
      { ...SUMINISTRO_MONO, tensionFN: 230, tensionFF: 400 },
      real,
      REAL_EXTRA,
    );
    expect(r.ib).toBeCloseTo(15.2174, 3); // 3500 / 230
    expect([r.in, r.inOrigen]).toEqual([16, 'calculada']);
    expect(r.iz).toBeCloseTo(17.86, 2); // Tabla X 1,5 mm² = 19 A × Ft(30 °C) 0,94
    expect(r.seccion).toBe(1.5); // también la mínima para tomacorrientes en salto
    expect(r.duTramoPct).toBeCloseTo(2.7297, 3); // límite 5 %
  });

  it('la línea general sin forzar va a 6 mm² (sección mínima) y su caída se suma desde el ICP', () => {
    const real = NORMA_UTE.norma;
    if (!real) throw new Error('la norma real no carga');
    const p = enTG(
      [{ tipo: 'tomacorrientes', potenciaW: 3500, metodoInstalacion: 'conducto', aislacion: 'PVC', conductoresCargados: 2, agrupamiento: 2, tempAmbienteC: 30, longitud: { modo: 'manual', m: 15 } }],
      { ...SUMINISTRO_MONO, tensionFN: 230, tensionFF: 400 },
      { potenciaContratadaKW: 9, lineaGeneral: { metodoInstalacion: 'conducto', aislacion: 'PVC', agrupamiento: 2, tempAmbienteC: 30, longitud: { modo: 'manual', m: 10 } } },
    );
    const res = calcularProyecto(p, real).circuitos;
    const lg = res['LG'];
    const rho70 = COBRE.rho20 * (1 + COBRE.alfa * 50);
    const duLinea = ((2 * 10 * (3500 / 230) * rho70) / 6 / 230) * 100;
    expect(lg?.seccionPorCorriente).toBe(1.5);
    expect(lg?.seccionMinima).toBe(6);
    expect(lg?.seccion).toBe(6);
    expect(lg?.duTramoPct).toBeCloseTo(duLinea, 6); // ≈ 0,455 %
    expect(lg?.estado).toBe('ok');
    expect(res['C1']?.duAcumuladaPct).toBeCloseTo(duLinea + 2.7297, 3);
  });

  it('el alimentador no tiene mínimo fijo: su sección sale de la carga del seccional', () => {
    const real = NORMA_UTE.norma;
    if (!real) throw new Error('la norma real no carga');
    const datos = { metodoInstalacion: 'conducto', aislacion: 'PVC', conductoresCargados: 2, agrupamiento: 2, tempAmbienteC: 30 } as const;
    const p = proyecto({
      ...REAL_EXTRA,
      suministro: { ...SUMINISTRO_MONO, tensionFN: 230, tensionFF: 400 },
      tableros: [tablero({ id: 'TG', dispositivos: [dispositivo('Q1', 'termica-1pn', { in: 16 })] }), seccional('TS1', { desde: 'TG', dispositivoId: 'Q1', circuitoId: 'F1' })],
      circuitos: [
        circuito({ id: 'F1', tableroId: 'TG', tipo: 'alimentador', alimentaTableroId: 'TS1', ...datos, longitud: { modo: 'manual', m: 15 } }),
        circuito({ id: 'C1', tableroId: 'TS1', tipo: 'uso_especifico', potenciaW: 2200, ...datos, longitud: { modo: 'manual', m: 6 } }),
      ],
    });
    const res = calcularProyecto(p, real).circuitos;
    const f1 = res['F1'];
    const rho70 = COBRE.rho20 * (1 + COBRE.alfa * 50);
    expect(f1?.seccionMinima).toBeNull();
    expect(f1?.traza.find((t) => t.regla === 'S mínima')).toMatchObject({ valor: 'no aplica' });
    expect(f1?.seccion).toBe(1.5); // In 16 A ≤ Iz 17,86 A (Tabla X, 1,5 mm², 30 °C)
    expect(f1?.duTramoPct).toBeCloseTo(((2 * 15 * (2200 / 230) * rho70) / 1.5 / 230) * 100, 6);
    expect(f1?.estado).toBe('ok');
    const c1 = res['C1'];
    expect(c1?.duAcumuladaPct).toBeCloseTo((f1?.duTramoPct ?? NaN) + (c1?.duTramoPct ?? NaN), 9);
  });
});
