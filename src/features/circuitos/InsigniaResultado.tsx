import type { EstadoCalculo } from '../../core/calc/tipos.ts';

const TEXTO: Record<EstadoCalculo, string> = { ok: 'OK', advertencia: 'Aviso', error: 'Error', sin_dato: 'Sin dato' };

/** Estado del cálculo de un circuito: OK, aviso, error o sin dato (en ámbar, docs/03). */
export function InsigniaResultado({ estado }: { estado: EstadoCalculo | undefined }) {
  if (!estado) return <span className="resultado resultado-nada">—</span>;
  return <span className={`resultado resultado-${estado}`}>{TEXTO[estado]}</span>;
}
