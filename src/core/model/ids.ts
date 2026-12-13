import type { Id } from './tipos.ts';

export type GeneradorId = () => Id;

/** Identificador único (UUID v4). Inyectable en las fábricas para tests deterministas. */
export const nuevoId: GeneradorId = () => globalThis.crypto.randomUUID();
