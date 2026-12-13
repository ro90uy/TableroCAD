/**
 * Campos que comparten la pestaña de circuitos y el panel del 3D: destino de
 * la instalación, potencia contratada e In del ICP, y la alimentación de un
 * seccional (vínculo con la salida de otro tablero).
 */
import { CATALOGO } from '../../core/catalogo/catalogo.ts';
import { TIPOS_PROTECCION } from '../../core/catalogo/tipos.ts';
import type { Destino, Id, Proyecto, Tablero } from '../../core/model/tipos.ts';
import { cambiarSuministro } from '../../core/tablero/cableado.ts';
import { referenciasAparatos } from '../../core/unifilar/estructura.ts';
import { CampoNumero, CampoOpciones } from '../../ui/Campos.tsx';
import { OPCIONES_DESTINO } from '../../ui/etiquetas.ts';
import { mostrarMensaje } from '../../store/ui.ts';
import { ejecutar } from '../tablero3d/acciones.ts';
import { desvincular, editarMeta, vincular } from './acciones.ts';

/** Potencia contratada e In del ICP (datos del suministro). */
export function CamposSuministroUte({ p }: { p: Proyecto }) {
  const s = p.suministro;
  return (
    <>
      <CampoNumero
        etiqueta="Potencia contratada"
        valor={s.potenciaContratadaKW ?? null}
        unidad="kW"
        placeholder="Sin cargar"
        onConfirmar={(v) => ejecutar((pr) => cambiarSuministro(pr, { potenciaContratadaKW: v }))}
      />
      <CampoNumero
        etiqueta="In del ICP (UTE)"
        valor={s.inIcpA}
        unidad="A"
        placeholder="Sin cargar"
        onConfirmar={(v) => ejecutar((pr) => cambiarSuministro(pr, { inIcpA: v }))}
      />
    </>
  );
}

export function CampoDestino({ p }: { p: Proyecto }) {
  return (
    <CampoOpciones<Destino>
      etiqueta="Destino de la instalación"
      valor={p.meta.destino}
      opciones={OPCIONES_DESTINO}
      vacio="Sin elegir"
      onCambiar={(v) => editarMeta({ destino: v })}
    />
  );
}

/** true si `posible` cuelga (directa o indirectamente) de `tableroId`. */
function cuelgaDe(p: Proyecto, posible: Id, tableroId: Id): boolean {
  const porId = new Map(p.tableros.map((t) => [t.id, t]));
  const vistos = new Set<Id>();
  let x: Id | undefined = posible;
  while (x !== undefined && !vistos.has(x)) {
    if (x === tableroId) return true;
    vistos.add(x);
    x = porId.get(x)?.alimentacion?.desdeTableroId;
  }
  return false;
}

/** Vínculo de un seccional con la salida que lo alimenta: crea (o mueve) su alimentador. */
export function CampoAlimentacion({ p, t }: { p: Proyecto; t: Tablero }) {
  if (t.tipo !== 'seccional') return null;
  const a = t.alimentacion;
  const origenes = p.tableros.filter((x) => x.id !== t.id && !cuelgaDe(p, x.id, t.id));
  const origen = p.tableros.find((x) => x.id === a?.desdeTableroId) ?? null;
  const refs = origen ? referenciasAparatos(origen, CATALOGO) : new Map<Id, string>();
  const salidas = origen
    ? origen.dispositivos
        .filter((d) => TIPOS_PROTECCION.includes(CATALOGO.aparatos.get(d.catalogoId)?.tipo ?? 'bornera_n'))
        .map((d) => ({ valor: d.id, texto: `${refs.get(d.id) ?? '?'} · ${CATALOGO.aparatos.get(d.catalogoId)?.nombre ?? d.catalogoId}` }))
        .sort((x, y) => x.texto.localeCompare(y.texto, 'es', { numeric: true }))
    : [];
  return (
    <div className="campo-alimentacion">
      <CampoOpciones<Id>
        etiqueta="Se alimenta desde"
        valor={origen?.id ?? null}
        opciones={origenes.map((x) => ({ valor: x.id, texto: x.nombre }))}
        vacio="Sin vincular"
        onCambiar={(id) => {
          if (id === null) {
            desvincular(t.id);
            return;
          }
          // Al elegir otro tablero se toma su primera salida libre; después se cambia abajo.
          const otro = p.tableros.find((x) => x.id === id);
          const libre = otro?.dispositivos.find(
            (d) =>
              TIPOS_PROTECCION.includes(CATALOGO.aparatos.get(d.catalogoId)?.tipo ?? 'bornera_n') &&
              !otro.conductores.some((c) => c.desde.tipo === 'borne' && c.desde.elementoId === d.id && c.hasta.tipo === 'salida') &&
              !p.tableros.some((x) => x.alimentacion?.dispositivoId === d.id),
          );
          if (libre) vincular(t.id, id, libre.id);
          else if (otro) mostrarMensaje(`"${otro.nombre}" no tiene una salida libre: agregá una térmica en el Tablero 3D.`, 'error');
        }}
      />
      {origen && (
        <CampoOpciones<Id>
          etiqueta="Salida (aparato que protege el alimentador)"
          valor={a?.dispositivoId ?? null}
          opciones={salidas}
          onCambiar={(id) => id && vincular(t.id, origen.id, id)}
        />
      )}
      {!a && <p className="panel-ayuda">Elegí de qué tablero y de qué salida se alimenta: así se crea su alimentador.</p>}
    </div>
  );
}
