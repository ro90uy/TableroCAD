import { useState } from 'react';
import { CATALOGO, itemAparato } from '../../core/catalogo/catalogo.ts';
import type { Funcion, TipoCircuito, TipoTerminal } from '../../core/model/tipos.ts';
import { funcionSugerida } from '../../core/tablero/cableado.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { useUIStore } from '../../store/ui.ts';
import { CampoOpciones, CampoTexto } from '../../ui/Campos.tsx';
import { ETIQUETA_FUNCION, OPCIONES_FUNCION, OPCIONES_TERMINAL, OPCIONES_TIPO_CIRCUITO, textoEntrada } from '../../ui/etiquetas.ts';
import { crearEntrada, crearSalida, tableroActivo } from './acciones.ts';

/** Con la herramienta Cablear: datos de los cables nuevos y salida a circuito. */
export function PanelCableado() {
  const ajustes = useUIStore((s) => s.ajustesCable);
  const origen = useUIStore((s) => s.origenCable);
  const set = useUIStore((s) => s.set);
  const proyecto = useProyectoStore((s) => s.proyecto);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoTipo, setNuevoTipo] = useState<TipoCircuito>('otro');
  const [existente, setExistente] = useState<string | null>(null);

  const t = tableroActivo();
  const cambiar = (c: Partial<typeof ajustes>) => set({ ajustesCable: { ...ajustes, ...c } });
  const d = origen ? t?.dispositivos.find((x) => x.id === origen.elementoId) : undefined;
  const item = d ? itemAparato(d.catalogoId) : undefined;
  const sugerida: Funcion | null = proyecto && t && origen ? funcionSugerida(proyecto, t, origen.elementoId, origen.borneId) : null;
  // La línea general llega al tablero (es su entrada). Un alimentador sale solo del aparato con el que se vinculó su seccional.
  const alimentaDesdeOrigen = (id: string) =>
    proyecto?.tableros.some((s) => s.alimentacion?.circuitoId === id && s.alimentacion.dispositivoId === origen?.elementoId) ?? false;
  const circuitos =
    proyecto?.circuitos.filter((c) => c.tableroId === t?.id && (c.tipo === 'alimentador' ? alimentaDesdeOrigen(c.id) : c.tipo !== 'linea_general')) ?? [];

  return (
    <section className="panel panel-cableado" aria-label="Cablear">
      <h3>Cablear</h3>
      <CampoOpciones
        etiqueta="Sección del cable (mm²)"
        valor={ajustes.seccionMm2}
        opciones={CATALOGO.seccionesCableMm2.map((s) => ({ valor: s, texto: String(s).replace('.', ',') }))}
        vacio="Elegí la sección"
        onCambiar={(v) => cambiar({ seccionMm2: v })}
      />
      <CampoOpciones<Funcion | 'auto'>
        etiqueta="Función"
        valor={ajustes.funcion}
        opciones={[{ valor: 'auto', texto: 'Automática (según el borne)' }, ...OPCIONES_FUNCION]}
        onCambiar={(v) => cambiar({ funcion: v ?? 'auto' })}
      />
      <CampoOpciones<TipoTerminal> etiqueta="Terminal" valor={ajustes.terminal} opciones={OPCIONES_TERMINAL} onCambiar={(v) => v && cambiar({ terminal: v })} />

      {!origen ? (
        <p className="panel-ayuda">Hacé clic en el borne de origen (las esferas sobre los bornes).</p>
      ) : (
        <div className="cableado-origen">
          <p className="panel-dato">
            Origen: {item?.nombre ?? '?'}
            {d?.etiqueta ? ` "${d.etiqueta}"` : ''}, borne {origen.borneId}
            {sugerida && ajustes.funcion === 'auto' ? ` · ${ETIQUETA_FUNCION[sugerida]}` : ''}
          </p>
          <p className="panel-ayuda">Clic en el borne de destino, o hacé una salida a circuito:</p>
          {circuitos.length > 0 && (
            <CampoOpciones
              etiqueta="Circuito existente"
              valor={existente}
              opciones={circuitos.map((c) => ({ valor: c.id, texto: c.nombre }))}
              vacio="(circuito nuevo)"
              onCambiar={setExistente}
            />
          )}
          {existente === null && (
            <>
              <CampoTexto etiqueta="Nombre del circuito nuevo" valor={nuevoNombre} placeholder="Ej.: Luces cocina" onConfirmar={setNuevoNombre} />
              <CampoOpciones<TipoCircuito> etiqueta="Tipo" valor={nuevoTipo} opciones={OPCIONES_TIPO_CIRCUITO} onCambiar={(v) => v && setNuevoTipo(v)} />
            </>
          )}
          <div className="panel-botones">
            <button
              type="button"
              className="boton chico primario"
              onClick={() => {
                crearSalida(existente ? { circuitoId: existente } : { nombre: nuevoNombre, tipo: nuevoTipo });
                setNuevoNombre('');
              }}
            >
              Salida a circuito
            </button>
            <button type="button" className="boton chico" onClick={() => set({ origenCable: null })}>
              Cancelar origen
            </button>
          </div>
          {proyecto && t && (
            <>
              <p className="panel-ayuda">O, si a este borne llega {textoEntrada(proyecto, t)}:</p>
              <div className="panel-botones">
                <button type="button" className="boton chico" onClick={crearEntrada}>
                  Entrada del tablero
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
