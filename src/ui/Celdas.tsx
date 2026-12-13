/**
 * Celdas editables para tablas: como los campos de Campos.tsx pero sin fila
 * de etiqueta (la etiqueta va en aria-label). Texto y número se confirman al
 * salir o con Enter; Escape deshace lo escrito.
 */
function alTeclear(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter') e.currentTarget.blur();
  if (e.key === 'Escape') {
    e.currentTarget.value = e.currentTarget.defaultValue;
    e.currentTarget.blur();
  }
}

export function CeldaTexto(props: { etiqueta: string; valor: string; onConfirmar: (v: string) => void; ancho?: string }) {
  return (
    <input
      className="celda"
      type="text"
      aria-label={props.etiqueta}
      key={props.valor}
      defaultValue={props.valor}
      style={props.ancho ? { width: props.ancho } : undefined}
      onKeyDown={alTeclear}
      onBlur={(e) => {
        if (e.currentTarget.value !== props.valor) props.onConfirmar(e.currentTarget.value);
      }}
    />
  );
}

export function CeldaNumero(props: { etiqueta: string; valor: number | null; onConfirmar: (v: number | null) => void; paso?: number; placeholder?: string }) {
  const texto = props.valor === null ? '' : String(props.valor);
  return (
    <input
      className="celda celda-numero"
      type="number"
      aria-label={props.etiqueta}
      key={texto}
      step={props.paso ?? 'any'}
      defaultValue={texto}
      placeholder={props.placeholder ?? '—'}
      onKeyDown={alTeclear}
      onBlur={(e) => {
        const v = e.currentTarget.value.trim();
        if (v === texto) return;
        props.onConfirmar(v === '' ? null : Number(v));
      }}
    />
  );
}

export function CeldaOpciones<T extends string | number>(props: {
  etiqueta: string;
  valor: T | null;
  opciones: readonly { valor: T; texto: string }[];
  onCambiar: (v: T | null) => void;
  vacio?: string;
}) {
  const indice = props.opciones.findIndex((o) => o.valor === props.valor);
  return (
    <select
      className="celda"
      aria-label={props.etiqueta}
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
  );
}
