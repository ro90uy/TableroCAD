/**
 * Lo mínimo que el núcleo necesita saber del catálogo de componentes: el tipo
 * de cada ítem ("termica", "diferencial", "general", ...). El catálogo
 * completo llega en la Fase 2 (src/data/catalogo); hasta entonces el cálculo
 * recibe esta consulta como parámetro.
 */
export interface InfoCatalogo {
  tipo: string;
}

export type ConsultaCatalogo = (catalogoId: string) => InfoCatalogo | undefined;

export const TIPO_INTERRUPTOR_GENERAL = 'general';
