/**
 * Memoiza el último resultado: si se llama con los mismos argumentos (por
 * referencia), devuelve el resultado anterior sin recalcular. Alcanza para los
 * selectores derivados, porque el store es inmutable.
 */
export function memoizarUltimo<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let anteriores: A | null = null;
  let resultado: R;
  return (...args: A): R => {
    if (
      anteriores !== null &&
      anteriores.length === args.length &&
      args.every((a, i) => Object.is(a, (anteriores as A)[i]))
    ) {
      return resultado;
    }
    resultado = fn(...args);
    anteriores = args;
    return resultado;
  };
}
