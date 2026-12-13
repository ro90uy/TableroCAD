import { useEffect, useId, useRef, useState } from 'react';
import { NOMBRE_PROYECTO_POR_DEFECTO, type OpcionesProyectoNuevo } from '../core/model/fabricas.ts';
import type { Destino, EsquemaTierra, Suministro, TipoProyecto } from '../core/model/tipos.ts';
import { OPCIONES_DESTINO, OPCIONES_ESQUEMA } from '../ui/etiquetas.ts';

interface Props {
  onCancelar: () => void;
  onCrear: (opciones: OpcionesProyectoNuevo) => void;
}

const TIPOS: { valor: TipoProyecto; titulo: string; detalle: string }[] = [
  {
    valor: 'obra_nueva',
    titulo: 'Obra nueva',
    detalle: 'Se diseña todo desde cero. Lo que agregues queda como nuevo.',
  },
  {
    valor: 'reforma',
    titulo: 'Reforma o ampliación',
    detalle: 'Primero relevás lo existente y después proyectás lo nuevo encima.',
  },
];

/**
 * Se monta solo mientras está abierto: cada apertura empieza con el formulario
 * vacío. El tipo de proyecto es obligatorio.
 */
export function DialogoNuevoProyecto({ onCancelar, onCrear }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<TipoProyecto | null>(null);
  const [suministro, setSuministro] = useState<Suministro['tipo']>('monofasico');
  const [esquema, setEsquema] = useState<EsquemaTierra | ''>('');
  const [destino, setDestino] = useState<Destino | ''>('');

  useEffect(() => {
    const dialogo = ref.current;
    if (dialogo && !dialogo.open) dialogo.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialogo"
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        // Escape: avisar al padre, que desmonta el diálogo.
        e.preventDefault();
        onCancelar();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (tipo) onCrear({ tipoProyecto: tipo, nombre, suministro, esquemaTierra: esquema === '' ? null : esquema, destino: destino === '' ? null : destino });
        }}
      >
        <h2 id={idTitulo}>Nuevo proyecto</h2>

        <label className="campo">
          <span className="campo-etiqueta">Nombre</span>
          <input
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder={NOMBRE_PROYECTO_POR_DEFECTO}
            maxLength={120}
          />
        </label>

        <fieldset className="tipos-proyecto">
          <legend className="campo-etiqueta">Tipo de proyecto</legend>
          {TIPOS.map((t) => (
            <label key={t.valor} className="opcion-tipo">
              <input
                type="radio"
                name="tipoProyecto"
                value={t.valor}
                required
                checked={tipo === t.valor}
                onChange={() => setTipo(t.valor)}
              />
              <span className="opcion-titulo">{t.titulo}</span>
              <span className="opcion-detalle">{t.detalle}</span>
            </label>
          ))}
        </fieldset>

        <div className="dialogo-fila">
          <label className="campo">
            <span className="campo-etiqueta">Suministro</span>
            <select value={suministro} onChange={(e) => setSuministro(e.currentTarget.value as Suministro['tipo'])}>
              <option value="monofasico">Monofásico</option>
              <option value="trifasico">Trifásico</option>
            </select>
          </label>
          <label className="campo">
            <span className="campo-etiqueta">Esquema de tierra</span>
            <select value={esquema} onChange={(e) => setEsquema(e.currentTarget.value as EsquemaTierra | '')}>
              <option value="">Lo elijo después</option>
              {OPCIONES_ESQUEMA.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.texto}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="dialogo-fila">
          <label className="campo">
            <span className="campo-etiqueta">Destino de la instalación</span>
            <select value={destino} onChange={(e) => setDestino(e.currentTarget.value as Destino | '')}>
              <option value="">Lo elijo después</option>
              {OPCIONES_DESTINO.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.texto}
                </option>
              ))}
            </select>
          </label>
          <p className="panel-ayuda">En viviendas el RBT pide diferencial de 30 mA (cap. VIII, num. 5 a).</p>
        </div>

        <div className="dialogo-botones">
          <button type="button" className="boton" onClick={onCancelar}>
            Cancelar
          </button>
          <button type="submit" className="boton primario">
            Crear proyecto
          </button>
        </div>
      </form>
    </dialog>
  );
}
