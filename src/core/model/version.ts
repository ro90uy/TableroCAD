/**
 * Versión actual del esquema del archivo .tablero.
 *
 * Historial:
 * - 1 (Fase 0): proyecto vacío, sin tableros.
 * - 2 (Fase 1): todo proyecto tiene un tablero general; `gabinete.dimMm` puede ser null.
 * - 3 (Fase 2): cada tablero tiene un riel por fila.
 * - 4 (Fase 3): esquema de tierra del suministro; peines; color de cable
 *   automático (null); datos eléctricos del circuito pueden ser null; fases
 *   del circuito: 1 (F-N), 2 (F-F) o 3; función PEN.
 * - 5 (Fase 3, ajuste): las borneras pueden ir contra el fondo del gabinete
 *   (`rielId: null` + `fondo`); desaparece la lista `barras`.
 * - 6 (lectura de la normativa UTE): `suministro.fasesMonofasico`, las fases
 *   de la red que toma un suministro monofásico (definen el color de la fase).
 * - 7 (Fase 4): `meta.destino`; `suministro.inIcpA`; circuito de tipo
 *   `linea_general` (ICP → tablero general) en todo proyecto; datos de la
 *   planilla del cap. XXIV en cada circuito (receptores, tipo de receptor,
 *   comando, elemento de arranque y conducto).
 * - 8 (Fase 5): geometría de las entidades de la planta (línea, polilínea,
 *   arco, círculo, texto, muro y cota, en metros); `planta.unidadesDxf`
 *   admite pulgadas y pies.
 * - 9 (cableado entre tableros): extremo de cable `entrada` (lo que llega al
 *   tablero: la línea general o el alimentador). No cambia datos existentes.
 * - 10 (Fase 6): símbolos de la planta con tipo fijo y vínculo al tablero
 *   (`tableroId`); `planta.tamanoSimbolosM`.
 * - 11 (orden de circuitos a mano): `Tablero.ordenManual`, opcional. No
 *   cambia datos existentes.
 * - 12 (sombreados del DXF y conductos): entidad de la planta `sombreado`
 *   (contornos y si es sólido); `conducto.tipo` en cada circuito (la tabla
 *   del cap. IV que le corresponde), null en los archivos anteriores.
 * - 13 (ductos): `Proyecto.ductos`, con origen, destino (ICP, tablero y por
 *   dónde entra, o la instalación), tipo, diámetro, largo y circuitos. El
 *   tipo y el diámetro dejan el conducto del circuito y pasan a un ducto.
 *
 * Al cambiar la forma de `Proyecto`:
 * 1. Subir este número.
 * 2. Agregar en src/core/io/migraciones.ts la migración desde la versión anterior.
 * 3. Agregar un test con un archivo de la versión anterior (tests/fixtures/proyectos).
 */
export const VERSION_ESQUEMA = 13;
