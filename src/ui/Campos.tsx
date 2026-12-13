import { useId, type ReactNode } from 'react';

/**
 * Campos de formulario del panel de propiedades. Los de texto y número se
 * confirman al salir del campo o con Enter (cada edición es un solo paso de
 * deshacer). Si el valor cambia desde afuera (por ejemplo, con Deshacer), el
 * campo se reinicia.
 */

function Fila({ etiqueta, id, children }: { etiqueta: string; id: string; children: ReactNode }) {
  return (
    <div className="campo-fila">
      <label htmlFor={id}>{etiqueta}</label>
      {children}
    </div>
  );
}

function alTeclear(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter') e.currentTarget.blur();
  if (e.key === 'Escape') {
    e.currentTarget.value = e.currentTarget.defaultValue;
    e.currentTarget.blur();
  }
}

export function CampoTexto(props: { etiqueta: string; valor: string; onConfirmar: (v: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <Fila etiqueta={props.etiqueta} id={id}>
      <input
        id={id}
        key={props.valor}
        type="text"
        defaultValue={props.valor}
        placeholder={props.placeholder}
        onKeyDown={alTeclear}
        onBlur={(e) => {
          if (e.currentTarget.value !== props.valor) props.onConfirmar(e.currentTarget.value);
        }}
      />
    </Fila>
  );
}

export function CampoNumero(props: {
  etiqueta: string;
  valor: number | null;
  onConfirmar: (v: number | null) => void;
  unidad?: string;
  paso?: number;
  placeholder?: string;
}) {
  const id = useId();
  const texto = props.valor === null ? '' : String(props.valor);
  return (
    <Fila etiqueta={props.etiqueta} id={id}>
      <span className="campo-con-unidad">
        <input
          id={id}
          key={texto}
          type="number"
          step={props.paso ?? 'any'}
          defaultValue={texto}
          placeholder={props.placeholder}
          onKeyDown={alTeclear}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v === texto) return;
            props.onConfirmar(v === '' ? null : Number(v));
          }}
        />
        {props.unidad && <span className="unidad">{props.unidad}</span>}
      </span>
    </Fila>
  );
}

export function CampoOpciones<T extends string | number>(props: {
  etiqueta: string;
  valor: T | null;
  opciones: readonly { valor: T; texto: string }[];
  onCambiar: (v: T | null) => void;
  /** Texto de la opción vacía; si falta, no se puede dejar sin elegir. */
  vacio?: string;
}) {
  const id = useId();
  const indice = props.opciones.findIndex((o) => o.valor === props.valor);
  return (
    <Fila etiqueta={props.etiqueta} id={id}>
      <select
        id={id}
        value={indice < 0 ? '' : String(indice)}
        onChange={(e) => {
          const o = e.currentTarget.value === '' ? null : props.opciones[Number(e.currentTarget.value)];
          props.onCambiar(o ? o.valor : null);
        }}
      >
        {(props.vacio !== undefined || indice < 0) && <option value="">{props.vacio ?? '—'}</option>}
        {props.opciones.map((o, i) => (
          <option key={String(o.valor)} value={String(i)}>
            {o.texto}
          </option>
        ))}
      </select>
    </Fila>
  );
}

export function CampoCasilla(props: { etiqueta: string; valor: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <label className="campo-casilla">
      <input type="checkbox" checked={props.valor} onChange={(e) => props.onCambiar(e.currentTarget.checked)} />
      {props.etiqueta}
    </label>
  );
}
