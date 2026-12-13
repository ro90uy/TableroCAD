/**
 * Memoria de cálculo (Fase 7, docs/01 §5): datos del proyecto y del
 * suministro, criterios, tabla de circuitos con resultados por tablero, el
 * detalle de cada cálculo (la traza: regla, valor y de dónde sale) y las
 * advertencias. Se arma como una lista de bloques; la interfaz la pasa a PDF
 * y le agrega las hojas del unifilar y de la planta.
 *
 * Todo sale del modelo y del cálculo del estado final: nada se escribe aparte.
 */
import type { ResultadoCircuito, ResultadoProyecto } from '../calc/tipos.ts';
import { CATALOGO } from '../catalogo/catalogo.ts';
import type { Catalogo } from '../catalogo/tipos.ts';
import { filtrarProyecto } from '../model/filtroVista.ts';
import type { Circuito, Destino, Ducto, EntradaDucto, Fase, Proyecto, TipoCircuito, TipoConducto } from '../model/tipos.ts';
import { fmt } from '../norma/dato.ts';
import type { NormaUte } from '../norma/tipos.ts';
import { referenciasCircuitos } from '../planta/electrico.ts';
import { tableroDeDucto } from '../tablero/ductos.ts';
import { ordenCircuitos } from '../unifilar/estructura.ts';
import { validarTablero } from '../topologia/validaciones.ts';

export interface ColumnaTabla {
  titulo: string;
  /** Ancho relativo. */
  peso: number;
  alinear?: 'izquierda' | 'derecha' | 'centro';
}

export type BloqueMemoria =
  | { tipo: 'titulo'; nivel: 1 | 2 | 3; texto: string }
  | { tipo: 'parrafo'; texto: string; suave?: boolean }
  /** Pares dato: valor. */
  | { tipo: 'datos'; filas: [string, string][] }
  | { tipo: 'tabla'; columnas: ColumnaTabla[]; filas: string[][] }
  | { tipo: 'lista'; items: string[] }
  | { tipo: 'salto' };

export interface MemoriaCalculo {
  titulo: string;
  bloques: BloqueMemoria[];
}

const TIPO: Record<TipoCircuito, string> = {
  iluminacion: 'Iluminación',
  tomacorrientes: 'Tomacorrientes',
  uso_especifico: 'Uso específico',
  motor: 'Motor',
  alimentador: 'Alimentador',
  otro: 'Otro',
  linea_general: 'Línea general',
};
const DESTINO: Record<Destino, string> = { vivienda: 'Vivienda', comercio: 'Comercio u oficina', industria: 'Industria', otro: 'Otro' };
const ESTADO_CALCULO = { ok: 'OK', advertencia: 'Aviso', error: 'Error', sin_dato: 'Sin dato' } as const;
const TIPO_CONDUCTO: Record<TipoConducto, string> = {
  aislante_liviano: 'aislante liviano',
  aislante_mediano: 'aislante mediano',
  aislante_pesado: 'aislante pesado',
  metalico_liviano: 'metálico liviano',
  metalico_pesado: 'metálico pesado',
};
const ENTRADA: Record<EntradaDucto, string> = { superior: 'por arriba', inferior: 'por abajo', izquierda: 'por la izquierda', derecha: 'por la derecha' };
const ESTADO_ELEMENTO = { existente: 'Existente', nuevo: 'Nuevo', retirar: 'A retirar' } as const;
const FASE: Record<Fase, string> = { L1: 'R', L2: 'S', L3: 'T' };

const n = (x: number | null | undefined, dec?: number) => (x === null || x === undefined ? '—' : fmt(x, dec));
const pct = (x: number | null | undefined) => (x === null || x === undefined ? '—' : `${fmt(Math.round(x * 100) / 100, 2)}`);

function textoSuministro(p: Proyecto): [string, string][] {
  const s = p.suministro;
  const it = s.esquemaTierra === 'IT';
  const tension =
    s.tipo === 'monofasico'
      ? `${fmt(it ? s.tensionFF : s.tensionFN)} V${it ? ' entre fases' : ''}`
      : `${fmt(s.tensionFF)} V entre fases${it ? '' : ` / ${fmt(s.tensionFN)} V fase-neutro`}`;
  return [
    ['Suministro', `${s.tipo === 'trifasico' ? 'Trifásico' : 'Monofásico'}, ${tension}, ${s.frecuencia} Hz`],
    ['Esquema de conexión a tierra', s.esquemaTierra ?? 'Sin elegir'],
    ...(s.tipo === 'monofasico' ? [['Fase de la red', s.fasesMonofasico.map((f) => FASE[f]).join('-') || '—'] as [string, string]] : []),
    ['Potencia contratada', s.potenciaContratadaKW !== undefined ? `${fmt(s.potenciaContratadaKW)} kW` : 'Sin cargar'],
    ['In del ICP (UTE)', s.inIcpA !== null ? `${fmt(s.inIcpA)} A` : 'Sin cargar'],
  ];
}

function filaCircuito(ref: string, c: Circuito, r: ResultadoCircuito | undefined): string[] {
  return [
    ref,
    c.nombre,
    TIPO[c.tipo],
    c.fases.map((f) => FASE[f]).join('-') || '—',
    r?.potenciaCalculoW !== null && r?.potenciaCalculoW !== undefined ? fmt(Math.round(r.potenciaCalculoW)) : '—',
    n(r?.ib, 1),
    n(r?.in),
    n(r?.iz, 1),
    r?.seccion !== null && r?.seccion !== undefined ? `${fmt(r.seccion)}${r.seccionForzada ? ' (f)' : ''}` : '—',
    n(r?.seccionPE),
    n(r?.longitudM, 1),
    pct(r?.duTramoPct),
    pct(r?.duAcumuladaPct),
    r ? ESTADO_CALCULO[r.estado] : '—',
  ];
}

const COLUMNAS_CIRCUITOS: ColumnaTabla[] = [
  { titulo: 'Ref.', peso: 7 },
  { titulo: 'Circuito', peso: 19 },
  { titulo: 'Tipo', peso: 12 },
  { titulo: 'Fases', peso: 6, alinear: 'centro' },
  { titulo: 'P (W)', peso: 7, alinear: 'derecha' },
  { titulo: 'Ib (A)', peso: 6, alinear: 'derecha' },
  { titulo: 'In (A)', peso: 6, alinear: 'derecha' },
  { titulo: 'Iz (A)', peso: 6, alinear: 'derecha' },
  { titulo: 'S (mm²)', peso: 7, alinear: 'derecha' },
  { titulo: 'PE (mm²)', peso: 7, alinear: 'derecha' },
  { titulo: 'L (m)', peso: 6, alinear: 'derecha' },
  { titulo: 'Caída tramo %', peso: 7, alinear: 'derecha' },
  { titulo: 'Caída total %', peso: 7, alinear: 'derecha' },
  { titulo: 'Estado', peso: 8, alinear: 'centro' },
];

export interface OpcionesMemoria {
  catalogo?: Catalogo;
  /** Archivos de la norma con valores todavía a verificar. */
  pendientesVerificar?: readonly string[];
  /** Fecha de emisión (texto); por defecto, la del proyecto. */
  fecha?: string;
}

export function generarMemoria(p: Proyecto, res: ResultadoProyecto, norma: NormaUte | null, op: OpcionesMemoria = {}): MemoriaCalculo {
  const catalogo = op.catalogo ?? CATALOGO;
  const v = filtrarProyecto(p, 'final');
  const refs = referenciasCircuitos(v, res, catalogo);
  const b: BloqueMemoria[] = [];
  const m = p.meta;

  b.push({ tipo: 'titulo', nivel: 1, texto: 'Memoria de cálculo' });
  b.push({ tipo: 'parrafo', texto: `Instalación eléctrica de baja tensión según el Reglamento de Baja Tensión (RBT) de UTE. Proyecto "${m.nombre}".` });
  b.push({
    tipo: 'datos',
    filas: [
      ['Proyecto', m.nombre],
      ['Cliente', m.cliente ?? '—'],
      ['Dirección', m.direccion ?? '—'],
      ['Autor', m.autor ?? '—'],
      ['Fecha', op.fecha ?? m.fecha],
      ['Tipo de obra', m.tipoProyecto === 'reforma' ? 'Reforma (existente + nuevo)' : 'Obra nueva'],
      ['Destino', m.destino ? DESTINO[m.destino] : 'Sin elegir'],
    ],
  });

  b.push({ tipo: 'titulo', nivel: 2, texto: 'Suministro' });
  b.push({ tipo: 'datos', filas: textoSuministro(p) });

  b.push({ tipo: 'titulo', nivel: 2, texto: 'Criterios de cálculo' });
  b.push({
    tipo: 'lista',
    items: [
      'Se calcula el estado final de la instalación: lo existente que queda más lo nuevo; lo que se retira no se cuenta.',
      'Corriente de proyecto Ib con la potencia de cada circuito (P × factor de demanda); en los alimentadores, la demanda de su seccional; en la línea general, la del tablero general.',
      'Sección por corriente admisible Iz (con los factores de temperatura y de agrupamiento), por caída de tensión y por sección mínima; se toma la mayor. Protección: In ≤ Iz.',
      'La caída de tensión se acumula desde la salida del ICP (línea general, alimentadores y el propio tramo) y se compara con el límite total del tipo de circuito.',
      `Longitudes medidas en la planta: el recorrido más largo desde el tablero, más un ${fmt(p.config.margenLongitudPct)} % por subidas y bajadas. Las demás, cargadas a mano.`,
      'Los valores del RBT (tablas, factores, límites y secciones mínimas) se leen de los archivos de la norma de la aplicación, con su capítulo y tabla en el detalle de cada circuito.',
    ],
  });
  if ((op.pendientesVerificar?.length ?? 0) > 0) {
    b.push({
      tipo: 'parrafo',
      suave: true,
      texto: `Valores de la norma cargados y todavía a verificar contra el RBT: ${op.pendientesVerificar?.join(', ')}.`,
    });
  }

  // Por tablero: resumen y tabla de circuitos.
  const general = v.tableros.find((t) => t.tipo === 'general');
  const tableros = general ? [general, ...v.tableros.filter((t) => t !== general)] : v.tableros;
  for (const t of tableros) {
    const rt = res.tableros[t.id];
    b.push({ tipo: 'salto' });
    b.push({ tipo: 'titulo', nivel: 2, texto: `Tablero ${t.nombre}${t.tipo === 'general' ? ' (general)' : ''}` });
    const origen = t.alimentacion ? v.tableros.find((x) => x.id === t.alimentacion?.desdeTableroId)?.nombre : undefined;
    const datos: [string, string][] = [
      ['Estado', ESTADO_ELEMENTO[t.estado]],
      ...(origen ? [['Se alimenta desde', origen] as [string, string]] : []),
      ['Potencia instalada', rt ? `${fmt(Math.round(rt.potenciaInstaladaW))} W` : '—'],
      ['Factor de simultaneidad', fmt(t.factorSimultaneidad)],
      ['Demanda', rt ? `${fmt(Math.round(rt.demandaW))} W${rt.demandaIncompleta ? ' (incompleta)' : ''}` : '—'],
      ['Caída en las barras', rt?.duAcumuladaPct !== null && rt?.duAcumuladaPct !== undefined ? `${pct(rt.duAcumuladaPct)} %` : '—'],
    ];
    if (rt?.balance) {
      const c = rt.balance.actual.cargasW;
      datos.push(['Cargas por fase', `R ${fmt(Math.round(c.L1))} W · S ${fmt(Math.round(c.L2))} W · T ${fmt(Math.round(c.L3))} W`]);
      datos.push([
        'Desequilibrio',
        `${pct(rt.balance.actual.desbalancePct)} %${rt.balance.admitidoPct !== null ? ` (admitido ${pct(rt.balance.admitidoPct)} %)` : ' (admitido: sin dato)'}`,
      ]);
    }
    b.push({ tipo: 'datos', filas: datos });

    const orden = ordenCircuitos(v, t.id, res, catalogo);
    const deEste = v.circuitos.filter((c) => c.tableroId === t.id);
    const lista = [
      ...deEste.filter((c) => c.tipo === 'linea_general'),
      ...orden.map((id) => deEste.find((c) => c.id === id)).filter((c): c is Circuito => c !== undefined && c.tipo !== 'linea_general'),
      ...deEste.filter((c) => c.tipo !== 'linea_general' && !orden.includes(c.id)),
    ];
    if (lista.length === 0) {
      b.push({ tipo: 'parrafo', texto: 'Sin circuitos.', suave: true });
      continue;
    }
    b.push({ tipo: 'titulo', nivel: 3, texto: 'Circuitos' });
    b.push({ tipo: 'tabla', columnas: COLUMNAS_CIRCUITOS, filas: lista.map((c) => filaCircuito(refs.get(c.id) ?? '', c, res.circuitos[c.id])) });
    b.push({ tipo: 'parrafo', suave: true, texto: '(f) sección forzada a mano. Caída total: desde la salida del ICP. "—": dato que no está o que no corresponde.' });

    // Ductos que salen de este tablero (o, en el general, el que viene del ICP).
    const ductos = v.ductos.filter((d) => tableroDeDucto(d) === t.id);
    if (ductos.length > 0) {
      const nombreTablero = new Map(v.tableros.map((x) => [x.id, x.nombre]));
      const extremo = (e: Ducto['desde']) => (e.tipo === 'icp' ? 'ICP' : e.tipo === 'instalacion' ? 'instalación' : `${nombreTablero.get(e.tableroId) ?? '?'}${e.entrada ? ` (${ENTRADA[e.entrada]})` : ''}`);
      b.push({ tipo: 'titulo', nivel: 3, texto: 'Ductos' });
      b.push({
        tipo: 'tabla',
        columnas: [
          { titulo: 'Ducto', peso: 8 },
          { titulo: 'De / a', peso: 20 },
          { titulo: 'Conducto', peso: 18 },
          { titulo: 'Circuitos', peso: 16 },
          { titulo: 'Conductores', peso: 14 },
          { titulo: 'Ocupación', peso: 9, alinear: 'derecha' },
          { titulo: 'Mínimo', peso: 8 },
          { titulo: 'Resultado', peso: 7 },
        ],
        filas: ductos.map((d) => {
          const r = res.ductos[d.id];
          const tabla = d.tipo ? norma?.conductos.porTipo[d.tipo] : null;
          const dm = tabla?.diametros.find((x) => x.mm === d.diametroMm)?.texto ?? (d.diametroMm !== null ? `${fmt(d.diametroMm)} mm` : '—');
          return [
            d.nombre,
            `${extremo(d.desde)} a ${extremo(d.hasta)}`,
            `${d.tipo ? TIPO_CONDUCTO[d.tipo] : 'tipo sin elegir'}, ${dm}`,
            d.circuitoIds.map((id) => refs.get(id) ?? '?').join(', ') || '—',
            r ? r.conductores.map((x) => `${x.cantidad} × ${fmt(x.seccion)}`).join(' + ') || '—' : '—',
            r?.ocupacion != null && Number.isFinite(r.ocupacion) ? `${fmt(Math.round(r.ocupacion * 100))} %` : '—',
            r?.minimo?.texto ?? '—',
            r ? ESTADO_CALCULO[r.estado] : '—',
          ];
        }),
      });
      b.push({
        tipo: 'parrafo',
        suave: true,
        texto:
          'Ocupación: lo que ocupan los conductores respecto de lo que admite la tabla del RBT (cap. IV, Tablas I a V, que ya consideran el 40 % de la sección); con secciones distintas, cada conductor ocupa la parte que le da la tabla. Circuitos por ducto: Tabla VI.',
      });
    }
  }

  // Detalle de cada circuito: la traza completa.
  b.push({ tipo: 'salto' });
  b.push({ tipo: 'titulo', nivel: 2, texto: 'Detalle del cálculo de cada circuito' });
  for (const t of tableros) {
    for (const c of v.circuitos.filter((x) => x.tableroId === t.id)) {
      const r = res.circuitos[c.id];
      if (!r) continue;
      b.push({ tipo: 'titulo', nivel: 3, texto: `${refs.get(c.id) ?? ''} ${c.nombre} (${TIPO[c.tipo]}): ${ESTADO_CALCULO[r.estado]}`.trim() });
      if (r.traza.length > 0) {
        b.push({
          tipo: 'tabla',
          columnas: [
            { titulo: 'Paso', peso: 16 },
            { titulo: 'Valor', peso: 14, alinear: 'derecha' },
            { titulo: 'Fuente y detalle', peso: 70 },
          ],
          filas: r.traza.map((x) => [x.regla, x.valor === undefined ? '' : `${typeof x.valor === 'number' ? fmt(x.valor, 2) : x.valor}${x.unidad ? ` ${x.unidad}` : ''}`, [x.fuente, x.detalle].filter(Boolean).join(' · ')]),
        });
      }
      if (r.avisos.length > 0) b.push({ tipo: 'lista', items: r.avisos.map((a) => `${ESTADO_CALCULO[a.nivel === 'error' ? 'error' : a.nivel === 'sin_dato' ? 'sin_dato' : 'advertencia']}: ${a.mensaje}`) });
    }
  }

  // Advertencias: del modelo, de cada tablero y de la revisión del cableado.
  const avisos: string[] = [];
  for (const x of res.problemas) avisos.push(`${x.nivel === 'error' ? 'Error' : 'Aviso'}: ${x.mensaje}`);
  for (const t of tableros) {
    for (const a of res.tableros[t.id]?.avisos ?? []) avisos.push(`Tablero ${t.nombre}: ${a.mensaje}`);
    for (const x of validarTablero(v, t, norma, { catalogo })) {
      avisos.push(`Tablero ${t.nombre}, revisión: ${x.nivel === 'error' ? 'error' : x.nivel === 'sin_dato' ? 'sin dato' : 'aviso'}: ${x.mensaje}`);
    }
  }
  for (const c of v.circuitos) {
    const r = res.circuitos[c.id];
    for (const a of r?.avisos ?? []) if (a.nivel !== 'sin_dato') avisos.push(`${refs.get(c.id) ?? ''} ${c.nombre}: ${a.mensaje}`.trim());
  }
  for (const d of v.ductos) {
    for (const a of res.ductos[d.id]?.avisos ?? []) if (a.nivel === 'error' || a.nivel === 'advertencia') avisos.push(a.mensaje);
  }
  b.push({ tipo: 'salto' });
  b.push({ tipo: 'titulo', nivel: 2, texto: 'Advertencias' });
  if (avisos.length === 0) b.push({ tipo: 'parrafo', texto: 'Sin advertencias.' });
  else b.push({ tipo: 'lista', items: [...new Set(avisos)] });
  const sinDato = v.circuitos.filter((c) => res.circuitos[c.id]?.estado === 'sin_dato').length;
  if (sinDato > 0) {
    b.push({
      tipo: 'parrafo',
      suave: true,
      texto: `${sinDato} circuito${sinDato === 1 ? '' : 's'} quedan "sin dato": falta un dato del proyecto o de la norma para verificarlo (ver el detalle de cada uno).`,
    });
  }

  return { titulo: `Memoria de cálculo - ${m.nombre}`, bloques: b };
}

/**
 * Texto para las fuentes estándar del PDF (Windows-1252): los símbolos
 * griegos y matemáticos que no entran se escriben con letras.
 */
const EXTRA_1252 = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

export function aWinAnsi(t: string): string {
  const s = t
    .replace(/ΔU/g, 'DU')
    .replace(/IΔn/g, 'IDn')
    .replace(/Δ/g, 'D')
    .replace(/φ/g, 'fi')
    .replace(/θ/g, 'tita')
    .replace(/√3/g, 'raíz de 3')
    .replace(/√/g, 'raíz de ')
    .replace(/Σ\s*/g, 'suma de ')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≈/g, '~')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/Ω/g, 'ohm');
  return [...s].map((ch) => ((ch.codePointAt(0) as number) <= 0xff || EXTRA_1252.has(ch) ? ch : '?')).join('');
}
