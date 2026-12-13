import { CATALOGO, esTextoLibre, itemAparato, itemGabinete, itemPeine, opcionesParam, problemasParams } from '../../core/catalogo/catalogo.ts';
import { geometriaGabinete } from '../../core/catalogo/gabinete.ts';
import { ESTADOS, etiquetaEstado } from '../../core/estilos/estado.ts';
import type { Conductor, Dispositivo, EsquemaTierra, Estado, Funcion, Peine, Proyecto, Tablero, TipoTerminal } from '../../core/model/tipos.ts';
import { cambiarConductor, cambiarPeine, cambiarSuministro, colorDeConductor } from '../../core/tablero/cableado.ts';
import {
  ETIQUETA_TIPO_CIRCUITO,
  OPCIONES_ESQUEMA,
  OPCIONES_FASE_MONOFASICO,
  OPCIONES_FASES_IT,
  OPCIONES_FUNCION,
  OPCIONES_TERMINAL,
  textoEntrada,
} from '../../ui/etiquetas.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import {
  cambiarEtiqueta,
  cambiarFactorSimultaneidad,
  cambiarGabinete,
  cambiarParam,
  colocarEnFondo,
  LIMITES_GABINETE,
  renombrarTablero,
} from '../../core/tablero/operaciones.ts';
import { modulosLibresFinal } from '../../core/tablero/riel.ts';
import { CampoCasilla, CampoNumero, CampoOpciones, CampoTexto } from '../../ui/Campos.tsx';
import { CampoAlimentacion, CampoDestino, CamposSuministroUte } from '../circuitos/CamposInstalacion.tsx';
import { useProyectoStore } from '../../store/proyecto.ts';
import { useUIStore } from '../../store/ui.ts';
import {
  borrarSeleccion,
  cambiarEstadoSeleccion,
  cambiarEstadoTablero,
  cambiarMontaje,
  duplicarSeleccion,
  ejecutar,
  girarBornera,
  tipoDeElemento,
} from './acciones.ts';

const OPCIONES_ESTADO = ESTADOS.map((e) => ({ valor: e, texto: etiquetaEstado(e) }));
const fmtMm = (n: number) => `${Math.round(n)} mm`;

/** Datos del suministro: van con el tablero general, que es donde entra. */
function PropiedadesSuministro({ p }: { p: Proyecto }) {
  const s = p.suministro;
  const cambiar = (c: Parameters<typeof cambiarSuministro>[1]) => ejecutar((pr) => cambiarSuministro(pr, c));
  const it = s.esquemaTierra === 'IT';
  const opcionesFase = it ? OPCIONES_FASES_IT : OPCIONES_FASE_MONOFASICO;
  return (
    <>
      <h3>Suministro</h3>
      <CampoOpciones
        etiqueta="Tipo"
        valor={s.tipo}
        opciones={[
          { valor: 'monofasico', texto: 'Monofásico' },
          { valor: 'trifasico', texto: 'Trifásico' },
        ]}
        onCambiar={(v) => v && cambiar({ tipo: v })}
      />
      <CampoOpciones<EsquemaTierra>
        etiqueta="Esquema de conexión a tierra"
        valor={s.esquemaTierra}
        opciones={OPCIONES_ESQUEMA}
        vacio="Sin elegir"
        onCambiar={(v) => cambiar({ esquemaTierra: v })}
      />
      {s.tipo === 'monofasico' && (
        <CampoOpciones
          etiqueta={it ? 'Fases de la red que toma' : 'Fase de la red que toma'}
          valor={[...s.fasesMonofasico].sort().join('-')}
          opciones={opcionesFase.map((o) => ({ valor: o.valor, texto: o.texto }))}
          onCambiar={(v) => {
            const o = opcionesFase.find((x) => x.valor === v);
            if (o) cambiar({ fasesMonofasico: o.fases });
          }}
        />
      )}
      {!it && <CampoNumero etiqueta="Tensión fase-neutro" valor={s.tensionFN} unidad="V" onConfirmar={(v) => cambiar({ tensionFN: v ?? NaN })} />}
      <CampoNumero etiqueta="Tensión entre fases" valor={s.tensionFF} unidad="V" onConfirmar={(v) => cambiar({ tensionFF: v ?? NaN })} />
      <CamposSuministroUte p={p} />
      <CampoDestino p={p} />
      <p className="panel-ayuda">
        {it
          ? 'IT: red de UTE de 230 V sin neutro; el monofásico va entre dos fases (Norma de Enlace, 5.1).'
          : 'UTE: 230 V fase-neutro y 400 V entre fases (Norma de Enlace, 5.1). El color de la fase sale de la fase que se toma.'}
      </p>
    </>
  );
}

function PropiedadesTablero({ t }: { t: Tablero }) {
  const proyecto = useProyectoStore((s) => s.proyecto);
  const geo = geometriaGabinete(t.gabinete, itemGabinete(t.gabinete.catalogoId));
  const g = t.gabinete;
  const cambiar = (cambios: Parameters<typeof cambiarGabinete>[2]) => ejecutar((p) => cambiarGabinete(p, t.id, cambios));
  const libres = modulosLibresFinal(t);
  const totales = t.rieles.reduce((s, r) => s + r.modulos, 0);
  const chico = g.dimMm !== null && (g.dimMm.ancho < geo.minimo.ancho || g.dimMm.alto < geo.minimo.alto);

  return (
    <>
      <h3>Tablero</h3>
      <CampoTexto etiqueta="Nombre" valor={t.nombre} onConfirmar={(v) => ejecutar((p) => renombrarTablero(p, t.id, v))} />
      <CampoOpciones etiqueta="Estado" valor={t.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && cambiarEstadoTablero(t.id, v)} />
      <CampoNumero
        etiqueta="Factor de simultaneidad"
        valor={t.factorSimultaneidad}
        paso={0.05}
        onConfirmar={(v) => ejecutar((p) => cambiarFactorSimultaneidad(p, t.id, v ?? NaN))}
      />
      {t.tipo === 'seccional' && proyecto && <CampoAlimentacion p={proyecto} t={t} />}

      <h3>Gabinete</h3>
      <CampoNumero
        etiqueta="Filas"
        valor={g.filas}
        paso={1}
        onConfirmar={(v) => cambiar({ filas: v ?? NaN })}
        unidad={`máx. ${LIMITES_GABINETE.filasMax}`}
      />
      <CampoNumero etiqueta="Módulos por fila" valor={g.modulosPorFila} paso={1} onConfirmar={(v) => cambiar({ modulosPorFila: v ?? NaN })} />
      <CampoOpciones
        etiqueta="Montaje"
        valor={g.montaje}
        opciones={[
          { valor: 'embutir', texto: 'Embutir' },
          { valor: 'exterior', texto: 'Exterior' },
        ]}
        onCambiar={(v) => v && cambiar({ montaje: v })}
      />
      <CampoCasilla
        etiqueta="Medidas cargadas a mano"
        valor={g.dimMm !== null}
        onCambiar={(manual) => cambiar({ dimMm: manual ? { ancho: Math.round(geo.ancho), alto: Math.round(geo.alto), prof: Math.round(geo.prof) } : null })}
      />
      {g.dimMm ? (
        <>
          {(['ancho', 'alto', 'prof'] as const).map((k) => (
            <CampoNumero
              key={k}
              etiqueta={k === 'prof' ? 'Profundidad' : k === 'ancho' ? 'Ancho' : 'Alto'}
              valor={g.dimMm?.[k] ?? null}
              unidad="mm"
              onConfirmar={(v) => g.dimMm && cambiar({ dimMm: { ...g.dimMm, [k]: v ?? NaN } })}
            />
          ))}
          {chico && (
            <p className="aviso">
              Las medidas son menores que las necesarias ({fmtMm(geo.minimo.ancho)} × {fmtMm(geo.minimo.alto)}).
            </p>
          )}
        </>
      ) : (
        <p className="panel-dato">
          {fmtMm(geo.ancho)} × {fmtMm(geo.alto)} × {fmtMm(geo.prof)} (catálogo)
        </p>
      )}
      <p className="panel-dato">
        Módulos libres en el estado final: {libres} de {totales}
      </p>
      {t.tipo === 'general' && proyecto && <PropiedadesSuministro p={proyecto} />}
      <p className="panel-ayuda">Seleccioná un aparato, un cable o un peine en el 3D para ver sus propiedades.</p>
    </>
  );
}

function PropiedadesCable({ p, t, c }: { p: Proyecto; t: Tablero; c: Conductor }) {
  const cambiar = (cambios: Parameters<typeof cambiarConductor>[3]) => ejecutar((pr) => cambiarConductor(pr, t.id, c.id, cambios));
  const color = colorDeConductor(p, t, c, NORMA_UTE.norma);
  const salida = [c.desde, c.hasta].find((e) => e.tipo === 'salida');
  const circuito = salida?.tipo === 'salida' ? p.circuitos.find((x) => x.id === salida.circuitoId) : undefined;
  const entrada = c.desde.tipo === 'entrada' || c.hasta.tipo === 'entrada';
  // Terminal del lado del borne: en la entrada el borne es el destino; en una salida, el origen.
  const borneEsHasta = c.desde.tipo === 'entrada';
  const colores = [...CATALOGO.paleta.colores.entries()].map(([k, v]) => ({ valor: k, texto: v.nombre }));
  const nombreColor = color.clave ? (CATALOGO.paleta.colores.get(color.clave)?.nombre ?? color.clave) : 'sin dato';
  return (
    <>
      <h3>Cable</h3>
      {circuito && (
        <p className="panel-dato">
          Salida a "{circuito.nombre}" ({ETIQUETA_TIPO_CIRCUITO[circuito.tipo]})
        </p>
      )}
      {entrada && <p className="panel-dato">Entrada del tablero: llega {textoEntrada(p, t)}.</p>}
      <CampoOpciones<Funcion> etiqueta="Función" valor={c.funcion} opciones={OPCIONES_FUNCION} onCambiar={(v) => v && cambiar({ funcion: v })} />
      <CampoOpciones
        etiqueta="Sección (mm²)"
        valor={c.seccionMm2}
        opciones={CATALOGO.seccionesCableMm2.map((s) => ({ valor: s, texto: String(s).replace('.', ',') }))}
        onCambiar={(v) => v !== null && cambiar({ seccionMm2: v })}
      />
      <CampoOpciones
        etiqueta="Color"
        valor={c.color}
        opciones={colores}
        vacio={`Automático (${nombreColor})`}
        onCambiar={(v) => cambiar({ color: v })}
      />
      {color.clave === null && <p className="aviso">Color sin dato: falta en colores-conductores.json para esta función.</p>}
      {borneEsHasta ? (
        <CampoOpciones<TipoTerminal> etiqueta="Terminal en el borne" valor={c.terminalHasta} opciones={OPCIONES_TERMINAL} onCambiar={(v) => v && cambiar({ terminalHasta: v })} />
      ) : (
        <CampoOpciones<TipoTerminal> etiqueta="Terminal de origen" valor={c.terminalDesde} opciones={OPCIONES_TERMINAL} onCambiar={(v) => v && cambiar({ terminalDesde: v })} />
      )}
      {!salida && !entrada && (
        <CampoOpciones<TipoTerminal> etiqueta="Terminal de destino" valor={c.terminalHasta} opciones={OPCIONES_TERMINAL} onCambiar={(v) => v && cambiar({ terminalHasta: v })} />
      )}
      <CampoOpciones etiqueta="Estado" valor={c.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && cambiarEstadoSeleccion(v)} />
      <div className="panel-botones">
        <button type="button" className="boton chico" onClick={borrarSeleccion} title="Borrar (Supr)">
          Borrar
        </button>
      </div>
    </>
  );
}

function PropiedadesPeine({ t, pe }: { t: Tablero; pe: Peine }) {
  const item = itemPeine(pe.catalogoId);
  const fila = t.rieles.find((r) => r.id === pe.rielId)?.fila ?? 0;
  const cambiar = (cambios: Parameters<typeof cambiarPeine>[3]) => ejecutar((p) => cambiarPeine(p, t.id, pe.id, cambios));
  return (
    <>
      <h3>{item?.nombre ?? 'Peine'}</h3>
      <CampoNumero etiqueta={`Desde el módulo (fila ${fila + 1})`} valor={pe.modulo + 1} paso={1} onConfirmar={(v) => cambiar({ modulo: (v ?? NaN) - 1 })} />
      <CampoNumero etiqueta="Largo" valor={pe.largoModulos} paso={1} unidad="módulos" onConfirmar={(v) => cambiar({ largoModulos: v ?? NaN })} />
      <CampoOpciones
        etiqueta="Lado"
        valor={pe.lado}
        opciones={[
          { valor: 'superior', texto: 'Bornes de arriba' },
          { valor: 'inferior', texto: 'Bornes de abajo' },
        ]}
        onCambiar={(v) => v && cambiar({ lado: v })}
      />
      <CampoNumero
        etiqueta="Sección equivalente"
        valor={pe.seccionEquivalenteMm2}
        unidad="mm²"
        placeholder="Sin cargar"
        onConfirmar={(v) => cambiar({ seccionEquivalenteMm2: v })}
      />
      <CampoOpciones etiqueta="Estado" valor={pe.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && cambiarEstadoSeleccion(v)} />
      <div className="panel-botones">
        <button type="button" className="boton chico" onClick={borrarSeleccion} title="Borrar (Supr)">
          Borrar
        </button>
      </div>
    </>
  );
}

function PropiedadesAparato({ t, d }: { t: Tablero; d: Dispositivo }) {
  const item = itemAparato(d.catalogoId);
  const fila = t.rieles.find((r) => r.id === d.rielId)?.fila;
  if (!item) return <p className="aviso">El aparato "{d.catalogoId}" no está en el catálogo.</p>;
  const problemas = problemasParams(d, item, NORMA_UTE.norma);
  const param = (clave: string, valor: unknown) => ejecutar((p) => cambiarParam(p, t.id, d.id, clave, valor));

  return (
    <>
      <h3>{item.nombre}</h3>
      <CampoTexto
        etiqueta="Etiqueta (circuito)"
        valor={d.etiqueta ?? ''}
        placeholder="Ej.: Luces cocina"
        onConfirmar={(v) => ejecutar((p) => cambiarEtiqueta(p, t.id, d.id, v))}
      />
      <CampoOpciones etiqueta="Estado" valor={d.estado} opciones={OPCIONES_ESTADO} onCambiar={(v) => v && cambiarEstadoSeleccion(v)} />
      {Object.entries(item.params).map(([clave, p]) => {
        const actual = d.params[clave];
        const opciones = opcionesParam(p, NORMA_UTE.norma);
        const etiqueta = p.tipo !== 'texto' && p.unidad ? `${p.etiqueta} (${p.unidad})` : p.etiqueta;
        if (opciones) {
          return (
            <CampoOpciones
              key={clave}
              etiqueta={etiqueta}
              valor={(actual ?? null) as string | number | null}
              opciones={opciones.map((o) => ({ valor: o, texto: String(o) }))}
              vacio="Sin elegir"
              onCambiar={(v) => param(clave, v)}
            />
          );
        }
        if (esTextoLibre(p)) {
          return <CampoTexto key={clave} etiqueta={etiqueta} valor={typeof actual === 'string' ? actual : ''} onConfirmar={(v) => param(clave, v.trim() || null)} />;
        }
        return (
          <CampoNumero key={clave} etiqueta={etiqueta} valor={typeof actual === 'number' ? actual : null} onConfirmar={(v) => param(clave, v)} />
        );
      })}
      {Object.values(item.params).some((p) => p.tipo === 'lista_norma') && !NORMA_UTE.norma?.proteccionesNormalizadas.corrientesNominalesA && (
        <p className="panel-ayuda">La lista de In y curvas normalizadas todavía no está cargada: se escriben a mano.</p>
      )}
      {problemas.map((m) => (
        <p key={m} className="aviso">
          {m}
        </p>
      ))}
      {d.rielId !== null ? (
        <p className="panel-dato">
          En el riel: fila {(fila ?? 0) + 1}, módulo {d.modulo + 1} · {item.modulos} módulo(s)
        </p>
      ) : (
        d.fondo && <MontajeEnFondo t={t} d={d} fondo={d.fondo} />
      )}
      {item.montajeFondo && (
        <div className="panel-botones">
          <button type="button" className="boton chico" onClick={() => cambiarMontaje(d.id)}>
            {d.rielId === null ? 'Pasar al riel' : 'Pasar al fondo'}
          </button>
          {d.rielId === null && (
            <button type="button" className="boton chico" onClick={() => girarBornera(d.id)} title="Horizontal o vertical">
              Girar 90°
            </button>
          )}
        </div>
      )}
      <div className="panel-botones">
        <button type="button" className="boton chico" onClick={duplicarSeleccion} title="Duplicar (Ctrl+D)">
          Duplicar
        </button>
        <button type="button" className="boton chico" onClick={borrarSeleccion} title="Borrar (Supr)">
          Borrar
        </button>
      </div>
    </>
  );
}

/** Posición de una bornera contra el fondo, en mm desde la esquina inferior izquierda del gabinete. */
function MontajeEnFondo({ t, d, fondo }: { t: Tablero; d: Dispositivo; fondo: NonNullable<Dispositivo['fondo']> }) {
  const colocar = (cambios: Partial<typeof fondo>) => ejecutar((p) => colocarEnFondo(p, t.id, d.id, { ...fondo, ...cambios }));
  return (
    <>
      <p className="panel-dato">Contra el fondo, {fondo.vertical ? 'vertical' : 'horizontal'}. Se arrastra con el mouse o se ubica acá:</p>
      <CampoNumero etiqueta="Desde la izquierda" unidad="mm" valor={fondo.xMm} paso={1} onConfirmar={(v) => v !== null && colocar({ xMm: v })} />
      <CampoNumero etiqueta="Desde abajo" unidad="mm" valor={fondo.yMm} paso={1} onConfirmar={(v) => v !== null && colocar({ yMm: v })} />
    </>
  );
}

function PropiedadesVarios({ seleccionados }: { seleccionados: { estado: Estado }[] }) {
  const estados = new Set(seleccionados.map((d) => d.estado));
  const comun: Estado | null = estados.size === 1 ? (seleccionados[0]?.estado ?? null) : null;
  return (
    <>
      <h3>{seleccionados.length} elementos seleccionados</h3>
      <CampoOpciones etiqueta="Estado" valor={comun} opciones={OPCIONES_ESTADO} vacio="(varios)" onCambiar={(v) => v && cambiarEstadoSeleccion(v)} />
      <div className="panel-botones">
        <button type="button" className="boton chico" onClick={duplicarSeleccion}>
          Duplicar
        </button>
        <button type="button" className="boton chico" onClick={borrarSeleccion}>
          Borrar
        </button>
      </div>
    </>
  );
}

export function Propiedades() {
  const proyecto = useProyectoStore((s) => s.proyecto);
  const tableroActivoId = useUIStore((s) => s.tableroActivoId);
  const seleccion = useUIStore((s) => s.seleccion);
  const t = proyecto?.tableros.find((x) => x.id === tableroActivoId);
  if (!proyecto || !t) return null;
  const ids = seleccion.filter((id) => tipoDeElemento(t, id) !== null);
  const unico = ids.length === 1 ? ids[0] : undefined;
  const d = unico ? t.dispositivos.find((x) => x.id === unico) : undefined;
  const c = unico ? t.conductores.find((x) => x.id === unico) : undefined;
  const pe = unico ? t.peines.find((x) => x.id === unico) : undefined;
  const varios = [...t.dispositivos, ...t.conductores, ...t.peines].filter((x) => ids.includes(x.id));

  return (
    <section className="panel panel-propiedades" aria-label="Propiedades">
      {ids.length === 0 && <PropiedadesTablero t={t} />}
      {d && <PropiedadesAparato t={t} d={d} />}
      {c && <PropiedadesCable p={proyecto} t={t} c={c} />}
      {pe && <PropiedadesPeine t={t} pe={pe} />}
      {ids.length > 1 && <PropiedadesVarios seleccionados={varios} />}
    </section>
  );
}
