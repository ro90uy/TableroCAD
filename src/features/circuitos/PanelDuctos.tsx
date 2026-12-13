/**
 * Ductos de un tablero, debajo de su tabla de circuitos: los que salen de él
 * (y, en el general, el que viene del ICP). Cada uno con sus extremos (y por
 * dónde entra a cada gabinete), tipo, diámetro, largo, los circuitos que lleva
 * y el resultado de la ocupación (RBT cap. IV).
 */
import type { ResultadoDucto, ResultadoProyecto } from '../../core/calc/tipos.ts';
import { ESTADOS } from '../../core/estilos/estado.ts';
import type { Circuito, Ducto, EntradaDucto, ExtremoDucto, Id, Proyecto, Tablero, TipoConducto } from '../../core/model/tipos.ts';
import { fmt } from '../../core/norma/dato.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { tableroDeDucto, tablerosDeDucto } from '../../core/tablero/ductos.ts';
import { CeldaNumero, CeldaOpciones, CeldaTexto } from '../../ui/Celdas.tsx';
import { ESTADO_CORTO, OPCIONES_TIPO_CONDUCTO } from '../../ui/etiquetas.ts';
import { borrarDucto, ductoLleva, editarDucto, nuevoDucto } from './acciones.ts';
import { InsigniaResultado } from './InsigniaResultado.tsx';

const OPCIONES_ESTADO = ESTADOS.map((e) => ({ valor: e, texto: ESTADO_CORTO[e] }));

const OPCIONES_ENTRADA: { valor: EntradaDucto; texto: string }[] = [
  { valor: 'superior', texto: 'Por arriba' },
  { valor: 'inferior', texto: 'Por abajo' },
  { valor: 'izquierda', texto: 'Por la izquierda' },
  { valor: 'derecha', texto: 'Por la derecha' },
];

/** Diámetros de la tabla del tipo (los metálicos en pulgadas); uno cargado que no está, se conserva. */
function opcionesDiametro(tipo: TipoConducto, actual: number | null): { valor: number; texto: string }[] {
  const t = NORMA_UTE.norma?.conductos.porTipo[tipo];
  if (!t) return [];
  return [
    ...t.diametros.map((d) => ({ valor: d.mm, texto: d.texto.endsWith('mm') ? d.texto : `${d.texto} (${d.mm} mm)` })),
    ...(actual !== null && !t.diametros.some((d) => d.mm === actual) ? [{ valor: actual, texto: `${fmt(actual)} mm (no está en la tabla)` }] : []),
  ];
}

/** Clave de un extremo para los selectores: "icp", "instalacion" o "t:<id>". */
const clave = (e: ExtremoDucto) => (e.tipo === 'tablero' ? `t:${e.tableroId}` : e.tipo);
function extremoDe(c: string, anterior: ExtremoDucto): ExtremoDucto {
  if (c === 'icp' || c === 'instalacion') return { tipo: c };
  const tableroId = c.slice(2);
  return { tipo: 'tablero', tableroId, entrada: anterior.tipo === 'tablero' && anterior.tableroId === tableroId ? anterior.entrada : null };
}

function Extremo({ etiqueta, e, opciones, onCambiar }: { etiqueta: string; e: ExtremoDucto; opciones: { valor: string; texto: string }[]; onCambiar: (e: ExtremoDucto) => void }) {
  return (
    <span className="ducto-extremo">
      <CeldaOpciones etiqueta={etiqueta} valor={clave(e)} opciones={opciones} onCambiar={(v) => v && onCambiar(extremoDe(v, e))} />
      {e.tipo === 'tablero' && (
        <CeldaOpciones
          etiqueta={`${etiqueta}: por dónde entra al gabinete`}
          valor={e.entrada}
          opciones={OPCIONES_ENTRADA}
          vacio="Entrada sin elegir"
          onCambiar={(v) => onCambiar({ ...e, entrada: v })}
        />
      )}
    </span>
  );
}

function textoResultado(d: Ducto, r: ResultadoDucto | undefined): string {
  if (!r) return '';
  const partes = [`${r.circuitos} circuito${r.circuitos === 1 ? '' : 's'}`, `${r.conductores.reduce((s, x) => s + x.cantidad, 0)} conductores`];
  if (r.ocupacion !== null) partes.push(Number.isFinite(r.ocupacion) ? `ocupa el ${fmt(Math.round(r.ocupacion * 100))} % de lo admitido` : 'no entra');
  if (r.maxCircuitos !== null) partes.push(`hasta ${r.maxCircuitos} circuitos (Tabla VI)`);
  if (d.tipo !== null && r.minimo) partes.push(`mínimo ${r.minimo.texto}`);
  return partes.join(' · ');
}

interface Props {
  p: Proyecto;
  t: Tablero;
  res: ResultadoProyecto;
  /** Circuitos de los tableros, en orden, con su número (C1, C2…; LG la línea general). */
  numeros: ReadonlyMap<Id, string>;
}

export function PanelDuctos({ p, t, res, numeros }: Props) {
  const ductos = p.ductos.filter((d) => tableroDeDucto(d) === t.id);
  const opciones = [
    ...(t.tipo === 'general' ? [{ valor: 'icp', texto: 'ICP (medidor)' }] : []),
    ...p.tableros.map((x) => ({ valor: `t:${x.id}`, texto: x.nombre })),
    { valor: 'instalacion', texto: 'La instalación (bocas)' },
  ];
  const seccionales = p.tableros.filter((x) => x.alimentacion?.desdeTableroId === t.id);
  const nombreDe = (c: Circuito) => `${numeros.get(c.id) ?? ''} ${c.tipo === 'linea_general' ? 'Línea general' : c.nombre}`.trim();
  const tablero = (tableroId: Id): ExtremoDucto => ({ tipo: 'tablero', tableroId, entrada: null });

  return (
    <div className="ductos">
      <h3>Ductos</h3>
      {ductos.length === 0 && <p className="panel-ayuda">Sin ductos. Con los ductos y sus circuitos se verifica la ocupación de cada caño (RBT cap. IV) y el agrupamiento sale solo.</p>}
      {ductos.map((d) => {
        const r = res.ductos[d.id];
        const tableros = tablerosDeDucto(d);
        const candidatos = p.circuitos.filter((c) => tableros.includes(c.tableroId));
        return (
          <section key={d.id} className={`ducto fila-${d.estado}`} aria-label={`Ducto ${d.nombre}`}>
            <div className="ducto-fila">
              <CeldaTexto etiqueta="Nombre del ducto" valor={d.nombre} ancho="70px" onConfirmar={(v) => editarDucto(d.id, { nombre: v })} />
              <CeldaOpciones etiqueta={`Estado de ${d.nombre}`} valor={d.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && editarDucto(d.id, { estado: v })} />
              <InsigniaResultado estado={r?.estado} />
              <span className="ducto-resumen">{textoResultado(d, r)}</span>
              <button type="button" className="boton chico" onClick={() => borrarDucto(d.id)} aria-label={`Borrar el ducto ${d.nombre}`}>
                Borrar
              </button>
            </div>
            <div className="ducto-fila">
              <span className="ducto-etiqueta">Desde</span>
              <Extremo etiqueta={`Desde (${d.nombre})`} e={d.desde} opciones={opciones.filter((o) => o.valor !== 'instalacion')} onCambiar={(e) => editarDucto(d.id, { desde: e })} />
              <span className="ducto-etiqueta">hasta</span>
              <Extremo etiqueta={`Hasta (${d.nombre})`} e={d.hasta} opciones={opciones} onCambiar={(e) => editarDucto(d.id, { hasta: e })} />
            </div>
            <div className="ducto-fila">
              <CeldaOpciones
                etiqueta={`Tipo de conducto de ${d.nombre}`}
                valor={d.tipo}
                opciones={OPCIONES_TIPO_CONDUCTO}
                vacio="Tipo sin elegir"
                onCambiar={(v) => editarDucto(d.id, { tipo: v })}
              />
              {d.tipo ? (
                <CeldaOpciones
                  etiqueta={`Diámetro de ${d.nombre}`}
                  valor={d.diametroMm}
                  opciones={opcionesDiametro(d.tipo, d.diametroMm)}
                  vacio="Diámetro sin elegir"
                  onCambiar={(v) => editarDucto(d.id, { diametroMm: v })}
                />
              ) : (
                <CeldaNumero etiqueta={`Diámetro de ${d.nombre} (mm)`} valor={d.diametroMm} placeholder="Ø mm" onConfirmar={(v) => editarDucto(d.id, { diametroMm: v })} />
              )}
              <CeldaNumero etiqueta={`Largo de ${d.nombre} (m)`} valor={d.largoM} placeholder="Largo m" onConfirmar={(v) => editarDucto(d.id, { largoM: v })} />
            </div>
            <fieldset className="ducto-circuitos">
              <legend>Circuitos que lleva</legend>
              {candidatos.length === 0 && <span className="panel-ayuda">No hay circuitos en los tableros del ducto.</span>}
              {candidatos.map((c) => (
                <label key={c.id} className="ducto-circuito">
                  <input type="checkbox" checked={d.circuitoIds.includes(c.id)} onChange={(e) => ductoLleva(d.id, c.id, e.currentTarget.checked)} />
                  {nombreDe(c)}
                </label>
              ))}
            </fieldset>
            {r && r.avisos.length > 0 && (
              <ul className="avisos-tablero">
                {r.avisos.map((a, i) => (
                  <li key={i} className={`aviso-item nivel-${a.nivel}`}>
                    {a.mensaje}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <div className="seccion-pie">
        <button type="button" className="boton chico" onClick={() => nuevoDucto(tablero(t.id), { tipo: 'instalacion' })}>
          + Ducto a la instalación
        </button>
        {t.tipo === 'general' && (
          <button type="button" className="boton chico" onClick={() => nuevoDucto({ tipo: 'icp' }, tablero(t.id))}>
            + Ducto desde el ICP
          </button>
        )}
        {seccionales.map((s) => (
          <button key={s.id} type="button" className="boton chico" onClick={() => nuevoDucto(tablero(t.id), tablero(s.id))}>
            + Ducto a {s.nombre}
          </button>
        ))}
      </div>
    </div>
  );
}
