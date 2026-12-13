/**
 * Panel "Instalación" de la planta (Fase 6): paleta de símbolos, trazado de
 * recorridos, el circuito activo (con lo que mide en la planta y su caída de
 * tensión) y las propiedades de lo eléctrico elegido.
 */
import { ESTADOS, etiquetaEstado } from '../../core/estilos/estado.ts';
import { filtrarProyecto } from '../../core/model/filtroVista.ts';
import { memoizarUltimo } from '../../core/model/memo.ts';
import type { Circuito, Estado, Id, Proyecto, SimboloPlanta, TipoSimboloPlanta, TrazadoPlanta } from '../../core/model/tipos.ts';
import { fmt } from '../../core/norma/dato.ts';
import { coloresCircuitos, referenciasCircuitos } from '../../core/planta/electrico.ts';
import { medirPlanta } from '../../core/planta/longitud.ts';
import { NOMBRE_SIMBOLO, primitivasLocales, TIPOS_SIMBOLO } from '../../core/planta/simbolos.ts';
import { usePlantaUI } from '../../store/planta.ts';
import { CampoNumero, CampoOpciones } from '../../ui/Campos.tsx';
import { InsigniaResultado } from '../circuitos/InsigniaResultado.tsx';
import { editarCircuito } from '../circuitos/acciones.ts';
import { useCalculo } from '../circuitos/calculo.ts';
import { borrarSeleccionPlanta, editarSimbolo, editarTrazado, estadoEnPlanta, girarSimbolosElegidos, tamanoSimbolos } from './acciones.ts';
import { largoPolilinea } from './electricoVista.ts';

const OPCIONES_ESTADO = ESTADOS.map((e) => ({ valor: e, texto: etiquetaEstado(e) }));
const OPCIONES_TIPO = TIPOS_SIMBOLO.filter((t) => t !== 'tablero').map((t) => ({ valor: t, texto: NOMBRE_SIMBOLO[t] }));

/** Lo que mide cada circuito en la planta, en el estado final (lo que usa el cálculo). */
const medidasFinales = memoizarUltimo((p: Proyecto) => medirPlanta(filtrarProyecto(p, 'final')));

/** Dibujo chico del símbolo, con la misma geometría que en la planta. */
function IconoSimbolo({ tipo }: { tipo: TipoSimboloPlanta }) {
  const partes = primitivasLocales(tipo).map((q, i) => {
    if (q.tipo === 'linea') return <line key={i} x1={q.a[0]} y1={q.a[1]} x2={q.b[0]} y2={q.b[1]} />;
    if (q.tipo === 'circulo') return <circle key={i} cx={q.c[0]} cy={q.c[1]} r={q.r} />;
    if (q.tipo === 'arco') {
      const a = [q.c[0] + q.r * Math.cos(q.inicio), q.c[1] + q.r * Math.sin(q.inicio)];
      const b = [q.c[0] + q.r * Math.cos(q.fin), q.c[1] + q.r * Math.sin(q.fin)];
      return <path key={i} d={`M ${a[0]} ${a[1]} A ${q.r} ${q.r} 0 0 1 ${b[0]} ${b[1]}`} />;
    }
    return <polygon key={i} points={q.puntos.map((x) => x.join(',')).join(' ')} fill={q.relleno ? 'currentColor' : 'none'} />;
  });
  return (
    <svg className="icono-simbolo" viewBox="-0.75 -0.75 1.5 1.5" aria-hidden="true">
      <g transform="scale(1,-1)" fill="none" stroke="currentColor" strokeWidth={0.07} strokeLinecap="round">
        {partes}
      </g>
    </svg>
  );
}

function Paleta({ p }: { p: Proyecto }) {
  const ui = usePlantaUI();
  const puestos = new Set(p.planta.simbolos.map((s) => s.tableroId).filter((x): x is Id => x !== undefined));
  const elegir = (tipo: TipoSimboloPlanta) => {
    const cambios: Partial<typeof ui> = { herramienta: 'simbolo', tipoSimbolo: tipo, seleccion: [] };
    if (tipo === 'tablero' && (!ui.tableroSimboloId || puestos.has(ui.tableroSimboloId))) {
      cambios.tableroSimboloId = p.tableros.find((t) => !puestos.has(t.id))?.id ?? null;
    }
    ui.set(cambios);
  };
  return (
    <section className="panel" aria-labelledby="titulo-simbolos">
      <h3 id="titulo-simbolos">Símbolos y recorridos</h3>
      <div className="paleta-simbolos">
        {TIPOS_SIMBOLO.map((t) => (
          <button
            key={t}
            type="button"
            className="boton-simbolo"
            aria-pressed={ui.herramienta === 'simbolo' && ui.tipoSimbolo === t}
            title={`${NOMBRE_SIMBOLO[t]} (clic en la planta para ponerlo; R lo gira)`}
            onClick={() => elegir(t)}
          >
            <IconoSimbolo tipo={t} />
            <span>{NOMBRE_SIMBOLO[t]}</span>
          </button>
        ))}
      </div>
      {ui.herramienta === 'simbolo' && ui.tipoSimbolo === 'tablero' && (
        <CampoOpciones
          etiqueta="Tablero a poner"
          valor={ui.tableroSimboloId}
          opciones={p.tableros.map((t) => ({ valor: t.id, texto: puestos.has(t.id) ? `${t.nombre} (ya está)` : t.nombre }))}
          vacio="Elegí el tablero"
          onCambiar={(v) => ui.set({ tableroSimboloId: v })}
        />
      )}
      <div className="panel-botones">
        <button
          type="button"
          className="boton"
          aria-pressed={ui.herramienta === 'trazado'}
          title="Dibujar el recorrido de la canalización del circuito activo"
          onClick={() => ui.set({ herramienta: 'trazado', seleccion: [] })}
        >
          Trazar recorrido
        </button>
      </div>
      <CampoNumero etiqueta="Tamaño de los símbolos" unidad="m" paso={0.05} valor={p.planta.tamanoSimbolosM} onConfirmar={(v) => v !== null && tamanoSimbolos(v)} />
    </section>
  );
}

function Circuitos({ p }: { p: Proyecto }) {
  const activo = usePlantaUI((s) => s.circuitoActivoId);
  const set = usePlantaUI((s) => s.set);
  const res = useCalculo();
  const refs = referenciasCircuitos(p, res);
  const colores = coloresCircuitos(p);
  const medidas = medidasFinales(p);
  const numero = (c: Circuito) => Number((refs.get(c.id) ?? '').replace(/^.*C/, '')) || 0;

  return (
    <section className="panel" aria-labelledby="titulo-circuitos-planta">
      <h3 id="titulo-circuitos-planta">Circuitos</h3>
      <p className="panel-ayuda">Los símbolos y recorridos nuevos van al circuito marcado.</p>
      <div className="lista-circuitos-planta" role="radiogroup" aria-label="Circuito activo">
        {p.tableros.map((t) => {
          const lista = p.circuitos
            .filter((c) => c.tableroId === t.id)
            .sort((a, b) => (a.tipo === 'linea_general' ? -1 : b.tipo === 'linea_general' ? 1 : numero(a) - numero(b)));
          if (lista.length === 0) return null;
          return (
            <div key={t.id} className="grupo-circuitos-planta">
              <div className="titulo-grupo">{t.nombre}</div>
              {lista.map((c) => {
                const m = medidas.get(c.id);
                const r = res?.circuitos[c.id];
                const manual = c.longitud.modo === 'manual' && c.longitud.m !== null;
                return (
                  <div key={c.id} className={`fila-circuito-planta${activo === c.id ? ' activa' : ''}`}>
                    <label>
                      <input type="radio" name="circuito-activo" checked={activo === c.id} onChange={() => set({ circuitoActivoId: c.id })} />
                      <span className="muestra-color" style={{ background: colores.get(c.id)?.hex }} />
                      <span className="ref-circuito">{refs.get(c.id)}</span>
                      <span className="nombre-circuito" title={c.nombre}>
                        {c.nombre}
                      </span>
                    </label>
                    <div className="datos-circuito-planta">
                      <span title="Recorrido más largo medido en la planta (sin el margen de subidas y bajadas)">{m ? `${fmt(m.m, 2)} m` : 'sin trazado'}</span>
                      {r?.duAcumuladaPct !== null && r?.duAcumuladaPct !== undefined && <span title="Caída de tensión acumulada">ΔU {fmt(r.duAcumuladaPct, 2)} %</span>}
                      <InsigniaResultado estado={r?.estado} />
                    </div>
                    {m && manual && (
                      <div className="aviso-longitud">
                        Usa {fmt(c.longitud.modo === 'manual' ? (c.longitud.m ?? 0) : 0, 2)} m cargados a mano.{' '}
                        <button type="button" className="boton-enlace" onClick={() => editarCircuito(c.id, { longitud: { modo: 'planta' } })}>
                          Usar la planta
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function opcionesCircuito(p: Proyecto, refs: Map<Id, string>) {
  return p.circuitos.map((c) => ({ valor: c.id, texto: `${refs.get(c.id) ?? ''} ${c.nombre}`.trim() }));
}

function PropiedadesSimbolo({ p, s, refs }: { p: Proyecto; s: SimboloPlanta; refs: Map<Id, string> }) {
  return (
    <>
      <p className="panel-dato">{NOMBRE_SIMBOLO[s.tipo]}</p>
      {s.tipo === 'tablero' ? (
        <CampoOpciones
          etiqueta="Tablero"
          valor={s.tableroId ?? null}
          opciones={p.tableros.map((t) => ({ valor: t.id, texto: t.nombre }))}
          onCambiar={(v) => v && editarSimbolo(s.id, { tableroId: v })}
        />
      ) : (
        <>
          <CampoOpciones<TipoSimboloPlanta> etiqueta="Símbolo" valor={s.tipo} opciones={OPCIONES_TIPO} onCambiar={(v) => v && editarSimbolo(s.id, { tipo: v })} />
          <CampoOpciones etiqueta="Circuito" valor={s.circuitoId ?? null} opciones={opcionesCircuito(p, refs)} vacio="(sin circuito)" onCambiar={(v) => editarSimbolo(s.id, { circuitoId: v })} />
        </>
      )}
      <CampoOpciones<Estado> etiqueta="Estado" valor={s.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && editarSimbolo(s.id, { estado: v })} />
      <div className="panel-botones">
        <button type="button" className="boton chico" title="Girar 90° (R)" onClick={girarSimbolosElegidos}>
          Girar 90°
        </button>
        <button type="button" className="boton chico" title="Borrar (Supr)" onClick={borrarSeleccionPlanta}>
          Borrar
        </button>
      </div>
    </>
  );
}

function PropiedadesTrazado({ p, t, refs }: { p: Proyecto; t: TrazadoPlanta; refs: Map<Id, string> }) {
  return (
    <>
      <p className="panel-dato">
        Recorrido de {fmt(largoPolilinea(t.puntos), 2)} m ({t.puntos.length} puntos)
      </p>
      <CampoOpciones etiqueta="Circuito" valor={t.circuitoId} opciones={opcionesCircuito(p, refs)} onCambiar={(v) => v && editarTrazado(t.id, { circuitoId: v })} />
      <CampoOpciones<Estado> etiqueta="Estado" valor={t.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && editarTrazado(t.id, { estado: v })} />
      <p className="panel-ayuda">Arrastrá los cuadraditos para estirar el recorrido.</p>
      <div className="panel-botones">
        <button type="button" className="boton chico" title="Borrar (Supr)" onClick={borrarSeleccionPlanta}>
          Borrar
        </button>
      </div>
    </>
  );
}

function Elegido({ p }: { p: Proyecto }) {
  const seleccion = usePlantaUI((s) => s.seleccion);
  const res = useCalculo();
  const simbolos = p.planta.simbolos.filter((s) => seleccion.includes(s.id));
  const trazados = p.planta.trazados.filter((t) => seleccion.includes(t.id));
  const n = simbolos.length + trazados.length;
  if (n === 0) return null;
  const refs = referenciasCircuitos(p, res);
  const ids = [...simbolos, ...trazados].map((x) => x.id);
  const unico = n === 1;
  return (
    <section className="panel" aria-labelledby="titulo-elegido-planta">
      <h3 id="titulo-elegido-planta">{unico ? 'Elegido' : `${n} elementos eléctricos elegidos`}</h3>
      {unico && simbolos[0] && <PropiedadesSimbolo p={p} s={simbolos[0]} refs={refs} />}
      {unico && trazados[0] && <PropiedadesTrazado p={p} t={trazados[0]} refs={refs} />}
      {!unico && (
        <>
          <CampoOpciones<Estado> etiqueta="Estado" valor={null} opciones={OPCIONES_ESTADO} vacio="(varios)" onCambiar={(v) => v && estadoEnPlanta(ids, v)} />
          <div className="panel-botones">
            <button type="button" className="boton chico" onClick={borrarSeleccionPlanta}>
              Borrar
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function PanelInstalacion({ p }: { p: Proyecto }) {
  return (
    <>
      <Elegido p={p} />
      <Paleta p={p} />
      <Circuitos p={p} />
    </>
  );
}
