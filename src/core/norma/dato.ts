/**
 * Resultado de consultar un dato normativo: o hay valor (con su fuente, para
 * la trazabilidad), o falta y se dice qué falta. Nunca hay un valor por
 * defecto silencioso.
 */
export type Dato<T> =
  | { tipo: 'valor'; valor: T; fuente: string; nota?: string }
  | { tipo: 'sin_dato'; faltan: string[] };

export function valor<T>(v: T, fuente: string, nota?: string): Dato<T> {
  return nota === undefined ? { tipo: 'valor', valor: v, fuente } : { tipo: 'valor', valor: v, fuente, nota };
}

export function sinDato<T>(...faltan: string[]): Dato<T> {
  return { tipo: 'sin_dato', faltan };
}

/** Número con coma decimal, como se escribe en Uruguay. */
export function fmt(n: number, decimales?: number): string {
  const texto = decimales === undefined ? String(n) : n.toFixed(decimales);
  return texto.replace('.', ',');
}
