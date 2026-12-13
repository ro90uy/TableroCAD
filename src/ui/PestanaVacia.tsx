interface Props {
  titulo: string;
  descripcion: string;
  /** Ej.: "Fase 2". */
  fase: string;
}

/** Contenido provisorio de una pestaña que todavía no está construida. */
export function PestanaVacia({ titulo, descripcion, fase }: Props) {
  return (
    <div className="pestana-vacia">
      <h2>{titulo}</h2>
      <p>{descripcion}</p>
      <p className="pestana-vacia-fase">Se construye en la {fase}.</p>
    </div>
  );
}
