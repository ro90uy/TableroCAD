/**
 * Un tablero en la pestaña de circuitos: resumen (demanda, caída en barras,
 * módulos libres), alimentación si es seccional, balance de fases y la tabla
 * editable de sus circuitos con los resultados del cálculo.
 */
import { CATALOGO } from '../../core/catalogo/catalogo.ts';
import { TIPOS_PROTECCION } from '../../core/catalogo/tipos.ts';
import type { ResultadoCircuito, ResultadoProyecto, ResultadoTablero } from '../../core/calc/tipos.ts';
import { ESTADOS } from '../../core/estilos/estado.ts';
import type { Circuito, Fase, Id, Proyecto, Tablero } from '../../core/model/tipos.ts';
import { fmt } from '../../core/norma/dato.ts';
import { fasesDeTablero } from '../../core/tablero/circuitos.ts';
import { cambiarFactorSimultaneidad } from '../../core/tablero/operaciones.ts';
import { resumenModulos } from '../../core/tablero/riel.ts';
import { fmtW } from '../../core/unifilar/svg.ts';
import { CeldaNumero, CeldaOpciones, CeldaTexto } from '../../ui/Celdas.tsx';
import { CampoNumero } from '../../ui/Campos.tsx';
import { ESTADO_CORTO, OPCIONES_TIPO_CIRCUITO, opcionesFases, textoFases } from '../../ui/etiquetas.ts';
import { ejecutar } from '../tablero3d/acciones.ts';
import { editarCircuito, elegirProteccion, estadoCircuito, moverCircuito, nuevoCircuito, ordenDelRiel, repartir } from './acciones.ts';
import type { Asociaciones } from './calculo.ts';
import { CampoAlimentacion } from './CamposInstalacion.tsx';
import { InsigniaResultado } from './InsigniaResultado.tsx';
import { PanelDuctos } from './PanelDuctos.tsx';

const OPCIONES_ESTADO = ESTADOS.map((e) => ({ valor: e, texto: ESTADO_CORTO[e] }));
const SISTEMA: Record<NonNullable<ResultadoTablero['sistema']>, string> = {
  monofasico: 'Monofásico',
  monofasico_entre_fases: 'Monofásico entre fases',
  trifasico: 'Trifásico',
};

const num = (x: number | null | undefined, d?: number) => (x === null || x === undefined ? '—' : d === undefined ? fmt(Math.round(x * 100) / 100) : fmt(x, d));

interface Props {
  p: Proyecto;
  t: Tablero;
  res: ResultadoProyecto;
  aso: Asociaciones;
  seleccionado: Id | null;
  onSeleccionar: (id: Id) => void;
}

export function SeccionTablero({ p, t, res, aso, seleccionado, onSeleccionar }: Props) {
  const r = res.tableros[t.id];
  const m = resumenModulos(t);
  const reforma = p.meta.tipoProyecto === 'reforma';
  const linea = t.tipo === 'general' ? p.circuitos.find((c) => c.tipo === 'linea_general' && c.tableroId === t.id) : undefined;
  const orden = aso.orden.get(t.id) ?? [];
  const porId = new Map(p.circuitos.map((c) => [c.id, c]));
  const circuitos = [
    ...orden.map((id) => porId.get(id)).filter((c): c is Circuito => c !== undefined),
    ...p.circuitos.filter((c) => c.tableroId === t.id && c.tipo !== 'linea_general' && !orden.includes(c.id)),
  ];
  // Números de los circuitos para los ductos: C1, C2… en este tablero; "TS1-C2" en los otros.
  const numeros = new Map<Id, string>();
  for (const tt of p.tableros) {
    const ord = aso.orden.get(tt.id) ?? [];
    const todos = [...ord, ...p.circuitos.filter((c) => c.tableroId === tt.id && c.tipo !== 'linea_general' && !ord.includes(c.id)).map((c) => c.id)];
    todos.forEach((id, i) => numeros.set(id, tt.id === t.id ? `C${i + 1}` : `${tt.nombre}-C${i + 1}`));
    const lg = p.circuitos.find((c) => c.tipo === 'linea_general' && c.tableroId === tt.id);
    if (lg) numeros.set(lg.id, 'LG');
  }
  const fasesOpciones = opcionesFases(fasesDeTablero(p, t), p.suministro.esquemaTierra === 'IT');
  const salidas = t.dispositivos
    .filter((d) => TIPOS_PROTECCION.includes(CATALOGO.aparatos.get(d.catalogoId)?.tipo ?? 'bornera_n'))
    .map((d) => ({ valor: d.id, texto: aso.refs.get(d.id) ?? '?' }))
    .sort((a, b) => a.texto.localeCompare(b.texto, 'es', { numeric: true }));

  return (
    <section className="seccion-tablero" aria-labelledby={`tablero-${t.id}`}>
      <header className="seccion-cabecera">
        <h2 id={`tablero-${t.id}`}>
          {t.nombre} <span className="seccion-tipo">{t.tipo === 'general' ? 'Tablero general' : 'Tablero seccional'}</span>
          {t.estado !== 'nuevo' && <span className="seccion-tipo">· {ESTADO_CORTO[t.estado]}</span>}
        </h2>
        <dl className="resumen-tablero">
          <div>
            <dt>Sistema</dt>
            <dd>{r?.sistema ? SISTEMA[r.sistema] : 'Sin alimentación'}</dd>
          </div>
          <div>
            <dt>Potencia instalada</dt>
            <dd>{r ? `${fmtW(r.potenciaInstaladaW)} W` : '—'}</dd>
          </div>
          <div>
            <dt>Demanda</dt>
            <dd>
              {r ? `${fmtW(r.demandaW)} W` : '—'}
              {r?.demandaIncompleta && <span className="dato-incompleto" title="Hay circuitos sin datos o seccionales sin conectar"> (incompleta)</span>}
            </dd>
          </div>
          <div>
            <dt>Caída en barras</dt>
            <dd>{r?.duAcumuladaPct == null ? 'Sin dato' : `${num(r.duAcumuladaPct, 2)} %`}</dd>
          </div>
          <div>
            <dt>Módulos libres</dt>
            <dd title={reforma ? `Existentes ${m.existentes}, nuevos ${m.nuevos}` : undefined}>
              {m.libresFinal} de {m.total}
              {reforma && <span className="dato-suave"> · para lo nuevo: {m.libresParaNuevo}</span>}
            </dd>
          </div>
        </dl>
        <div className="seccion-campos">
          <CampoNumero
            etiqueta="Factor de simultaneidad"
            valor={t.factorSimultaneidad}
            paso={0.05}
            onConfirmar={(v) => ejecutar((pr) => cambiarFactorSimultaneidad(pr, t.id, v ?? NaN))}
          />
          {t.tipo === 'seccional' && <CampoAlimentacion p={p} t={t} />}
        </div>
        {m.libresFinal === 0 && m.total > 0 && <p className="aviso">El gabinete quedó sin módulos libres.</p>}
        {r && r.avisos.length > 0 && (
          <ul className="avisos-tablero">
            {r.avisos.map((a, i) => (
              <li key={i} className={`aviso-item nivel-${a.nivel}`}>
                {a.mensaje}
              </li>
            ))}
          </ul>
        )}
      </header>

      {r?.balance && <BalanceFases t={t} r={r} circuitos={circuitos} />}

      <div className="tabla-contenedor">
        <table className="tabla-circuitos">
          <thead>
            <tr>
              <th scope="col">N°</th>
              <th scope="col">Estado</th>
              <th scope="col">Circuito</th>
              <th scope="col">Tipo</th>
              <th scope="col">Fases</th>
              <th scope="col" className="num">P (W)</th>
              <th scope="col" className="num">cos φ</th>
              <th scope="col" className="num">Fd</th>
              <th scope="col" className="num">L (m)</th>
              <th scope="col">Protección</th>
              <th scope="col">Dif.</th>
              <th scope="col" className="num">Ib (A)</th>
              <th scope="col" className="num">In (A)</th>
              <th scope="col" className="num">S (mm²)</th>
              <th scope="col" className="num">Caída total</th>
              <th scope="col" className="num">PE</th>
              <th scope="col">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {linea && (
              <FilaCircuito
                c={linea}
                numero="LG"
                r={res.circuitos[linea.id]}
                p={p}
                aso={aso}
                fasesOpciones={fasesOpciones}
                salidas={salidas}
                seleccionado={seleccionado === linea.id}
                onSeleccionar={onSeleccionar}
              />
            )}
            {circuitos.map((c, i) => (
              <FilaCircuito
                key={c.id}
                c={c}
                numero={`C${i + 1}`}
                mover={{
                  primero: i === 0,
                  ultimo: i === circuitos.length - 1,
                  onMover: (delta) => moverCircuito(c.id, delta, circuitos.map((x) => x.id)),
                }}
                r={res.circuitos[c.id]}
                p={p}
                aso={aso}
                fasesOpciones={fasesOpciones}
                salidas={salidas}
                seleccionado={seleccionado === c.id}
                onSeleccionar={onSeleccionar}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="seccion-pie">
        <button
          type="button"
          className="boton chico"
          onClick={() => {
            const id = nuevoCircuito(t.id);
            if (id) onSeleccionar(id);
          }}
        >
          + Agregar circuito
        </button>
        {t.ordenManual !== undefined && (
          <button
            type="button"
            className="boton chico"
            title="Numera los circuitos otra vez según dónde está su protección en el riel, como antes de reordenarlos"
            onClick={() => ordenDelRiel(t.id)}
          >
            Volver al orden del riel
          </button>
        )}
        {circuitos.length === 0 && <span className="panel-ayuda">Sin circuitos. También se crean desde el 3D, con una salida a circuito.</span>}
      </div>
      <PanelDuctos p={p} t={t} res={res} numeros={numeros} />
    </section>
  );
}

interface PropsFila {
  c: Circuito;
  numero: string;
  /** Flechas para subir o bajar el circuito en la numeración (no en la línea general). */
  mover?: { primero: boolean; ultimo: boolean; onMover: (delta: -1 | 1) => void };
  r: ResultadoCircuito | undefined;
  p: Proyecto;
  aso: Asociaciones;
  fasesOpciones: { valor: string; texto: string; fases: Fase[] }[];
  salidas: { valor: Id; texto: string }[];
  seleccionado: boolean;
  onSeleccionar: (id: Id) => void;
}

function FilaCircuito({ c, numero, mover, r, p, aso, fasesOpciones, salidas, seleccionado, onSeleccionar }: PropsFila) {
  const lg = c.tipo === 'linea_general';
  const alim = c.tipo === 'alimentador';
  const especial = lg || alim;
  const prot = aso.proteccion.get(c.id);
  const difs = aso.diferenciales.get(c.id) ?? [];
  const destino = alim ? p.tableros.find((x) => x.id === c.alimentaTableroId) : undefined;
  const fasesValor = c.fases.join('-');
  const opcionesF = fasesOpciones.some((o) => o.valor === fasesValor) ? fasesOpciones : [...fasesOpciones, { valor: fasesValor, texto: textoFases(c.fases), fases: c.fases }];

  return (
    <tr
      className={`fila-circuito${seleccionado ? ' seleccionada' : ''} fila-${c.estado}`}
      onClick={() => onSeleccionar(c.id)}
      onFocusCapture={() => onSeleccionar(c.id)}
    >
      <td className="col-numero">
        {numero}
        {mover && (
          <span className="orden-circuito">
            <button
              type="button"
              aria-label={`Subir ${numero} (${c.nombre})`}
              title="Subir en la numeración"
              disabled={mover.primero}
              onClick={() => mover.onMover(-1)}
            >
              ▲
            </button>
            <button
              type="button"
              aria-label={`Bajar ${numero} (${c.nombre})`}
              title="Bajar en la numeración"
              disabled={mover.ultimo}
              onClick={() => mover.onMover(1)}
            >
              ▼
            </button>
          </span>
        )}
      </td>
      <td>
        <CeldaOpciones etiqueta={`Estado de ${c.nombre}`} valor={c.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && estadoCircuito(c.id, v)} />
      </td>
      <td>
        {lg ? (
          <span className="celda-texto">Línea general (ICP → TG)</span>
        ) : (
          <CeldaTexto etiqueta="Nombre del circuito" valor={c.nombre} ancho="150px" onConfirmar={(v) => editarCircuito(c.id, { nombre: v })} />
        )}
      </td>
      <td>
        {especial ? (
          <span className="celda-texto">{alim ? `Alimentador de ${destino?.nombre ?? '?'}` : 'Línea general'}</span>
        ) : (
          <CeldaOpciones etiqueta={`Tipo de ${c.nombre}`} valor={c.tipo} opciones={OPCIONES_TIPO_CIRCUITO} onCambiar={(v) => v && editarCircuito(c.id, { tipo: v })} />
        )}
      </td>
      <td>
        {especial || opcionesF.length < 2 ? (
          <span className="celda-texto">{textoFases(c.fases)}</span>
        ) : (
          <CeldaOpciones
            etiqueta={`Fases de ${c.nombre}`}
            valor={fasesValor}
            opciones={opcionesF.map((o) => ({ valor: o.valor, texto: o.texto }))}
            onCambiar={(v) => {
              const o = opcionesF.find((x) => x.valor === v);
              if (o) editarCircuito(c.id, { fases: o.fases });
            }}
          />
        )}
      </td>
      <td className="num">
        {especial ? (
          <span className="celda-texto" title={lg ? 'Demanda del tablero general' : 'Demanda del seccional'}>
            {r?.potenciaCalculoW == null ? '—' : fmtW(r.potenciaCalculoW)}
          </span>
        ) : (
          <CeldaNumero etiqueta={`Potencia de ${c.nombre}`} valor={c.potenciaW} onConfirmar={(v) => editarCircuito(c.id, { potenciaW: v })} />
        )}
      </td>
      <td className="num">
        <CeldaNumero etiqueta={`cos φ de ${c.nombre}`} valor={c.cosPhi} paso={0.01} onConfirmar={(v) => editarCircuito(c.id, { cosPhi: v })} />
      </td>
      <td className="num">
        {especial ? (
          <span className="celda-texto">—</span>
        ) : (
          <CeldaNumero etiqueta={`Factor de demanda de ${c.nombre}`} valor={c.factorDemanda} paso={0.05} onConfirmar={(v) => editarCircuito(c.id, { factorDemanda: v })} />
        )}
      </td>
      <td className="num">
        {c.longitud.modo === 'manual' ? (
          <CeldaNumero etiqueta={`Longitud de ${c.nombre}`} valor={c.longitud.m} onConfirmar={(v) => editarCircuito(c.id, { longitud: { modo: 'manual', m: v } })} />
        ) : (
          <span className="celda-texto">planta</span>
        )}
      </td>
      <td>
        {lg ? (
          <span className="celda-texto">ICP {p.suministro.inIcpA === null ? '?' : `${fmt(p.suministro.inIcpA)} A`}</span>
        ) : alim ? (
          <span className="celda-texto">{prot ? (aso.refs.get(prot.dispositivoId) ?? '?') : '—'}</span>
        ) : (
          <CeldaOpciones
            etiqueta={`Protección de ${c.nombre}`}
            valor={prot && prot.tableroId === c.tableroId ? prot.dispositivoId : null}
            opciones={salidas}
            vacio="Sin asignar"
            onCambiar={(v) => elegirProteccion(c.id, v)}
          />
        )}
      </td>
      <td>
        <span className="celda-texto">{difs.length > 0 ? difs.map((d) => aso.refs.get(d) ?? '?').join(', ') : '—'}</span>
      </td>
      <td className="num">{num(r?.ib, 1)}</td>
      <td className="num" title={r?.inOrigen === 'calculada' ? 'Calculada: la menor normalizada ≥ Ib' : undefined}>
        {num(r?.in)}
        {r?.inOrigen === 'calculada' && <span className="dato-suave"> calc.</span>}
      </td>
      <td className="num">
        {num(r?.seccion)}
        {r?.seccionForzada && <span className="dato-suave" title="Sección forzada a mano"> *</span>}
      </td>
      <td className="num">{r?.duAcumuladaPct == null ? '—' : `${num(r.duAcumuladaPct, 2)} %`}</td>
      <td className="num">{lg ? 'no lleva' : num(r?.seccionPE)}</td>
      <td>
        <InsigniaResultado estado={r?.estado} />
      </td>
    </tr>
  );
}

const NOMBRES_FASE: Record<Fase, string> = { L1: 'R', L2: 'S', L3: 'T' };

function BalanceFases({ t, r, circuitos }: { t: Tablero; r: ResultadoTablero; circuitos: Circuito[] }) {
  const b = r.balance;
  if (!b) return null;
  const max = Math.max(1, ...(['L1', 'L2', 'L3'] as Fase[]).flatMap((f) => [b.actual.cargasW[f], b.sugerido.cargasW[f]]));
  const cambios = circuitos.filter((c) => c.fases.length === 1 && b.sugerido.asignacion[c.id] && b.sugerido.asignacion[c.id] !== c.fases[0]);
  const excedido = b.admitidoPct !== null && b.actual.desbalancePct !== null && b.actual.desbalancePct > b.admitidoPct;
  return (
    <div className="balance">
      <h3>Balance de fases</h3>
      <div className="balance-barras">
        {(['L1', 'L2', 'L3'] as Fase[]).map((f) => (
          <div key={f} className="balance-fila">
            <span className="balance-fase">{NOMBRES_FASE[f]}</span>
            <span className="balance-barra" aria-hidden="true">
              <span className="balance-actual" style={{ width: `${(b.actual.cargasW[f] / max) * 100}%` }} />
              <span className="balance-sugerido" style={{ width: `${(b.sugerido.cargasW[f] / max) * 100}%` }} />
            </span>
            <span className="balance-valor">{fmtW(b.actual.cargasW[f])} W</span>
          </div>
        ))}
      </div>
      <p className={`balance-texto${excedido ? ' excedido' : ''}`}>
        Desequilibrio: {b.actual.desbalancePct === null ? '—' : `${num(b.actual.desbalancePct, 1)} %`}
        {' · '}admitido {b.admitidoPct === null ? 'sin dato (falta la potencia contratada)' : `${num(b.admitidoPct)} %`}
        {b.fuenteAdmitido && <span className="dato-suave" title={b.fuenteAdmitido}> (RBT cap. II, Tabla I)</span>}
        {cambios.length > 0 && b.sugerido.desbalancePct !== null && <> · con el reparto sugerido: {num(b.sugerido.desbalancePct, 1)} %</>}
      </p>
      {cambios.length > 0 && (
        <div className="balance-sugerencia">
          <span>
            Sugerencia: {cambios.map((c) => `${c.nombre} → ${NOMBRES_FASE[b.sugerido.asignacion[c.id] as Fase]}`).join(', ')}
          </span>
          <button type="button" className="boton chico" onClick={() => repartir(t.id, b.sugerido.asignacion)}>
            Aplicar reparto sugerido
          </button>
        </div>
      )}
    </div>
  );
}
