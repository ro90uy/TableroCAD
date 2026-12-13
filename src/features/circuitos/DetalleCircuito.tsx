/**
 * Panel del circuito elegido: avisos, resultados, todos sus datos (incluida la
 * planilla del cap. XXIV) y de dónde salió cada valor del cálculo.
 */
import type { ResultadoCircuito } from '../../core/calc/tipos.ts';
import { ESTADOS } from '../../core/estilos/estado.ts';
import type { Aislacion, Circuito, Id, Proyecto } from '../../core/model/tipos.ts';
import { fmt } from '../../core/norma/dato.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { fasesDeTablero } from '../../core/tablero/circuitos.ts';
import { CampoNumero, CampoOpciones, CampoTexto } from '../../ui/Campos.tsx';
import { ESTADO_CORTO, OPCIONES_COMANDO, OPCIONES_RECEPTOR, OPCIONES_TIPO_CIRCUITO, OPCIONES_TIPO_CONDUCTO, opcionesFases, textoFases } from '../../ui/etiquetas.ts';
import { confirmar } from '../../app/archivo.ts';
import { borrarCircuito, editarCircuito, estadoCircuito } from './acciones.ts';
import { InsigniaResultado } from './InsigniaResultado.tsx';

const OPCIONES_ESTADO = ESTADOS.map((e) => ({ valor: e, texto: ESTADO_CORTO[e] }));
const TEXTO_NIVEL = { error: 'Error', advertencia: 'Aviso', sin_dato: 'Sin dato', info: 'Info' } as const;
const num = (x: number | null | undefined, d?: number) => (x === null || x === undefined ? '—' : d === undefined ? fmt(Math.round(x * 100) / 100) : fmt(x, d));

function metodos(): { valor: string; texto: string }[] {
  const m = NORMA_UTE.norma?.corrientesAdmisibles.metodos;
  return m ? [...m].map(([clave, v]) => ({ valor: clave, texto: v.descripcion ? `${clave}: ${v.descripcion}` : clave })) : [];
}

function Resultados({ r, c }: { r: ResultadoCircuito; c: Circuito }) {
  const filas: [string, string][] = [
    ['Potencia de cálculo', r.potenciaCalculoW === null ? '—' : `${num(r.potenciaCalculoW)} W`],
    ['Ib', `${num(r.ib, 2)} A`],
    ['In', `${num(r.in)} A${r.inOrigen === 'calculada' ? ' (calculada)' : r.inOrigen === 'asignada' ? ' (asignada)' : ''}`],
    ['Iz corregida', `${num(r.iz, 1)} A`],
    ['S por corriente', `${num(r.seccionPorCorriente)} mm²`],
    ['S por caída', r.seccionPorCaida === null ? '—' : `${num(r.seccionPorCaida)} mm²`],
    ['S mínima', `${num(r.seccionMinima)} mm²`],
    ['Sección', `${num(r.seccion)} mm²${r.seccionForzada ? ' (forzada)' : ''}`],
    ['Caída del tramo', r.duTramoPct === null ? '—' : `${num(r.duTramoPct, 2)} %`],
    ['Caída total desde el ICP', r.duAcumuladaPct === null ? '—' : `${num(r.duAcumuladaPct, 2)} %`],
    ['PE', c.tipo === 'linea_general' ? 'no lleva' : `${num(r.seccionPE)} mm²`],
    ['Neutro', r.seccionNeutro === null ? '—' : `${num(r.seccionNeutro)} mm²`],
    ...(c.conducto.tipo !== null ? [['Conducto mínimo', r.conductoMinimo?.texto ?? '—'] as [string, string]] : []),
    ['Diferencial', r.diferencial === null ? '—' : r.diferencial.requiere ? (r.diferencial.idnMa === null ? 'requiere (IΔn no fijado)' : `requiere ${num(r.diferencial.idnMa)} mA`) : 'no requiere'],
  ];
  return (
    <dl className="detalle-resultados">
      {filas.map(([a, b]) => (
        <div key={a}>
          <dt>{a}</dt>
          <dd>{b}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DetalleCircuito({ p, id, r, numero, onBorrado }: { p: Proyecto; id: Id; r: ResultadoCircuito | undefined; numero: string; onBorrado: () => void }) {
  const c = p.circuitos.find((x) => x.id === id);
  if (!c) return <p className="panel-ayuda">Elegí un circuito de la tabla para ver su cálculo y todos sus datos.</p>;
  const t = p.tableros.find((x) => x.id === c.tableroId);
  const lg = c.tipo === 'linea_general';
  const alim = c.tipo === 'alimentador';
  const fasesOp = t ? opcionesFases(fasesDeTablero(p, t), p.suministro.esquemaTierra === 'IT') : [];
  const cambiar = (cambios: Parameters<typeof editarCircuito>[1]) => editarCircuito(c.id, cambios);
  // Con tipo de conducto, el diámetro se elige de su tabla (los metálicos, en pulgadas); uno cargado antes que no está, se conserva.
  const tablaConducto = c.conducto.tipo ? NORMA_UTE.norma?.conductos.porTipo[c.conducto.tipo] : null;
  const diametros = tablaConducto
    ? [
        ...tablaConducto.diametros.map((d) => ({ valor: d.mm, texto: d.texto.endsWith('mm') ? d.texto : `${d.texto} (${d.mm} mm)` })),
        ...(c.conducto.diametroMm !== null && !tablaConducto.diametros.some((d) => d.mm === c.conducto.diametroMm)
          ? [{ valor: c.conducto.diametroMm, texto: `${fmt(c.conducto.diametroMm)} mm (no está en la tabla)` }]
          : []),
      ]
    : null;

  return (
    <div className="detalle-circuito">
      <h3>
        {numero} · {lg ? 'Línea general (ICP → tablero general)' : c.nombre}
      </h3>
      <p className="panel-dato">
        <InsigniaResultado estado={r?.estado} /> {t?.nombre ?? ''} · {textoFases(c.fases)}
      </p>
      {lg && (
        <p className="panel-ayuda">
          Va del ICP al tablero general y es parte de la instalación interior: la caída de tensión se cuenta desde su origen (RBT, Anexo del cap. II, num. 8). Su carga es la demanda del tablero general; la protege el ICP.
        </p>
      )}
      {r && r.avisos.length > 0 && (
        <ul className="avisos-tablero">
          {r.avisos.map((a, i) => (
            <li key={i} className={`aviso-item nivel-${a.nivel}`}>
              <strong>{TEXTO_NIVEL[a.nivel]}:</strong> {a.mensaje}
            </li>
          ))}
        </ul>
      )}
      {!r && <p className="panel-ayuda">Sin cálculo: los circuitos a retirar no entran en el estado final.</p>}

      {r && (
        <>
          <h3>Resultado</h3>
          <Resultados r={r} c={c} />
        </>
      )}

      <h3>Datos del circuito</h3>
      {!lg && <CampoTexto etiqueta="Nombre" valor={c.nombre} onConfirmar={(v) => cambiar({ nombre: v })} />}
      <CampoOpciones etiqueta="Estado" valor={c.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && estadoCircuito(c.id, v)} />
      {!lg && !alim && <CampoOpciones etiqueta="Tipo" valor={c.tipo} opciones={OPCIONES_TIPO_CIRCUITO} onCambiar={(v) => v && cambiar({ tipo: v })} />}
      {!lg && !alim && fasesOp.length > 1 && (
        <CampoOpciones
          etiqueta="Fases"
          valor={c.fases.join('-')}
          opciones={fasesOp.map((o) => ({ valor: o.valor, texto: o.texto }))}
          onCambiar={(v) => {
            const o = fasesOp.find((x) => x.valor === v);
            if (o) cambiar({ fases: o.fases });
          }}
        />
      )}
      {!lg && !alim && <CampoNumero etiqueta="Potencia instalada" valor={c.potenciaW} unidad="W" onConfirmar={(v) => cambiar({ potenciaW: v })} />}
      <CampoNumero etiqueta="cos φ" valor={c.cosPhi} paso={0.01} onConfirmar={(v) => cambiar({ cosPhi: v })} />
      {!lg && !alim && <CampoNumero etiqueta="Factor de demanda" valor={c.factorDemanda} paso={0.05} onConfirmar={(v) => cambiar({ factorDemanda: v })} />}
      <CampoOpciones etiqueta="Método de instalación" valor={c.metodoInstalacion} opciones={metodos()} vacio="Sin elegir" onCambiar={(v) => cambiar({ metodoInstalacion: v })} />
      <CampoOpciones<Aislacion>
        etiqueta="Aislación"
        valor={c.aislacion}
        opciones={[
          { valor: 'PVC', texto: 'PVC' },
          { valor: 'XLPE', texto: 'XLPE' },
        ]}
        vacio="Sin elegir"
        onCambiar={(v) => cambiar({ aislacion: v })}
      />
      <CampoOpciones<2 | 3>
        etiqueta="Conductores cargados"
        valor={c.conductoresCargados}
        opciones={[
          { valor: 2, texto: '2 (monofásico)' },
          { valor: 3, texto: '3 (trifásico)' },
        ]}
        vacio="Sin elegir"
        onCambiar={(v) => cambiar({ conductoresCargados: v })}
      />
      <CampoNumero
        etiqueta="Agrupamiento (conductores cargados en el mismo conducto)"
        valor={c.agrupamiento}
        paso={1}
        onConfirmar={(v) => cambiar({ agrupamiento: v })}
      />
      <CampoNumero etiqueta="Temperatura ambiente" valor={c.tempAmbienteC} unidad="°C" onConfirmar={(v) => cambiar({ tempAmbienteC: v })} />
      <CampoOpciones
        etiqueta="Longitud"
        valor={c.longitud.modo}
        opciones={[
          { valor: 'manual', texto: 'Cargada a mano' },
          { valor: 'planta', texto: 'Medida en la planta' },
        ]}
        onCambiar={(v) => v && cambiar({ longitud: v === 'manual' ? { modo: 'manual', m: null } : { modo: 'planta' } })}
      />
      {c.longitud.modo === 'manual' ? (
        <CampoNumero etiqueta="Longitud del tramo" valor={c.longitud.m} unidad="m" onConfirmar={(v) => cambiar({ longitud: { modo: 'manual', m: v } })} />
      ) : (
        <p className="panel-ayuda">Se toma del trazado en la planta (Fases 5 y 6). Mientras no haya trazado, queda sin dato.</p>
      )}
      <CampoNumero
        etiqueta="Sección forzada (vacío = la calcula)"
        valor={c.seccionForzadaMm2 ?? null}
        unidad="mm²"
        onConfirmar={(v) => cambiar({ seccionForzadaMm2: v })}
      />

      <h3>Planilla del tablero (RBT cap. XXIV)</h3>
      <CampoTexto etiqueta="Receptores" valor={c.receptores} placeholder="Ej.: 8 puntos de luz" onConfirmar={(v) => cambiar({ receptores: v })} />
      <CampoOpciones etiqueta="Tipo de receptor" valor={c.tipoReceptor} opciones={OPCIONES_RECEPTOR} vacio="Sin elegir" onCambiar={(v) => cambiar({ tipoReceptor: v })} />
      <CampoOpciones etiqueta="Comando" valor={c.comando} opciones={OPCIONES_COMANDO} vacio="Sin elegir" onCambiar={(v) => cambiar({ comando: v })} />
      {c.tipo === 'motor' && <CampoTexto etiqueta="Elemento de arranque" valor={c.elementoArranque} onConfirmar={(v) => cambiar({ elementoArranque: v })} />}
      <CampoTexto etiqueta="Conducto: material" valor={c.conducto.material} placeholder="Ej.: PVC rígido" onConfirmar={(v) => cambiar({ conducto: { ...c.conducto, material: v } })} />
      <CampoTexto
        etiqueta="Conducto: emplazamiento"
        valor={c.conducto.emplazamiento}
        placeholder="Ej.: embutido en pared"
        onConfirmar={(v) => cambiar({ conducto: { ...c.conducto, emplazamiento: v } })}
      />
      <CampoOpciones
        etiqueta="Conducto: tipo (RBT cap. IV)"
        valor={c.conducto.tipo}
        opciones={OPCIONES_TIPO_CONDUCTO}
        vacio="Sin elegir (no se verifica)"
        onCambiar={(v) => cambiar({ conducto: { ...c.conducto, tipo: v } })}
      />
      {diametros ? (
        <CampoOpciones
          etiqueta="Conducto: diámetro"
          valor={c.conducto.diametroMm}
          opciones={diametros}
          vacio="Sin elegir"
          onCambiar={(v) => cambiar({ conducto: { ...c.conducto, diametroMm: v } })}
        />
      ) : (
        <CampoNumero etiqueta="Conducto: diámetro" valor={c.conducto.diametroMm} unidad="mm" onConfirmar={(v) => cambiar({ conducto: { ...c.conducto, diametroMm: v } })} />
      )}

      {r && r.traza.length > 0 && (
        <>
          <h3>Cómo se calculó</h3>
          <table className="tabla-traza">
            <thead>
              <tr>
                <th scope="col">Paso</th>
                <th scope="col">Valor</th>
                <th scope="col">De dónde sale</th>
              </tr>
            </thead>
            <tbody>
              {r.traza.map((paso, i) => (
                <tr key={i}>
                  <td>{paso.regla}</td>
                  <td className="num">
                    {typeof paso.valor === 'number' ? fmt(Math.round(paso.valor * (Math.abs(paso.valor) < 1 ? 10000 : 100)) / (Math.abs(paso.valor) < 1 ? 10000 : 100)) : (paso.valor ?? '')} {paso.unidad ?? ''}
                  </td>
                  <td>
                    {paso.fuente}
                    {paso.detalle && <span className="dato-suave"> · {paso.detalle}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {!lg && (
        <div className="panel-botones">
          <button
            type="button"
            className="boton chico"
            onClick={async () => {
              const texto = alim
                ? `¿Borrar el alimentador "${c.nombre}"? El seccional queda sin alimentación.`
                : `¿Borrar el circuito "${c.nombre}"? También se borran sus cables de salida en el tablero.`;
              if ((await confirmar(texto, 'Borrar')) && borrarCircuito(c.id)) onBorrado();
            }}
          >
            Borrar circuito
          </button>
        </div>
      )}
    </div>
  );
}
