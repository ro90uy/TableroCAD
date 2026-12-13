# Datos normativos (RBT de UTE)

Estos once JSON son la única fuente de valores normativos de TableroCAD. Arrancan con todos los valores en `null` y `"pendiente_verificar": true`. Mientras un dato esté en `null`, el cálculo muestra "sin dato" en lugar de inventarlo.

## Estado (2026-12-12)

Se leyeron los PDF de `normas_ute/` (resumen y citas en `docs/06-NORMA-UTE-NOTAS.md`). Con lo que traen se cargaron, siempre con `"pendiente_verificar": true`:

- `colores-conductores.json`: RBT cap. II num. 3.2 i y Norma de Instalaciones de Enlace (2026), 7.4.2 h.
- `diferencial.json`: RBT cap. VI num. 4 (obligatorio en todos los casos) y cap. VIII num. 5 a) (**30 mA en instalaciones domiciliarias**). Desde la Fase 4 los 30 mA valen solo para el destino vivienda (`aplicaIdnEnDestinos`); en los demás destinos el IΔn no está fijado. La línea general no lleva el diferencial del tablero (cap. XXIII num. 9: va después del ICP, en el tablero general; interpretación).

Después Rodrigo sumó el **Anexo del Capítulo II** (y los capítulos III, V y XXIII). De ahí se cargaron, también a verificar:

- `corrientes-admisibles.json`: Tablas X y XI (cobre en conductos) y VI y VII (cobre al aire).
- `factores-temperatura.json`: Tabla XIV.
- `factores-agrupamiento.json`: num. 5.1, por **conductores cargados en el mismo conducto**.
- `caida-tension.json`: num. 8 (3 % alumbrado, 5 % otros usos, total desde el origen), Tabla V (temperatura de servicio) y reactancia 0.
- `secciones-minimas.json`: num. 9. La línea general (ICP → tablero general) lleva 6 mm², de la fila "líneas repartidoras y derivaciones individuales": interpretación que decidió Rodrigo el 2026-12-12 (la línea general es la derivación individual del RBT de 2001). El alimentador va como `"no_aplica"`: no tiene mínimo fijo y su sección sale de la carga que va a llevar (decisión de Rodrigo, 2026-12-12).
- `protecciones-normalizadas.json`: num. 5 (In ≤ Iz). Las In (6 a 63 A) y las curvas (B, C, D) son de la **IEC 60898-1, no del RBT**: las eligió Rodrigo el 2026-12-12.

- `conductor-proteccion.json`: PE igual a la fase, por **interpretación** del cap. XXIII (num. 4 y 10.1 b) que decidió Rodrigo el 2026-12-12. Desde la Fase 4 lleva `alcance`: vale para viviendas, pequeños comercios e industrias con cargas de hasta 15 kW en 220 V o 20 kW en 380 V; afuera de eso (o sin destino o potencia contratada) el PE da "sin dato".
- `desequilibrio.json` (nuevo en la Fase 4): RBT cap. II num. 9 a), Tabla I: 20 % hasta 50 kW contratados y 15 % arriba. El RBT no dice cómo se calcula el porcentaje: la app usa (máx − mín) / promedio, y Rodrigo lo confirmó (2026-12-12).

Sigue en `null`, porque el RBT leído no lo trae: `conductor-neutro.json` (neutro reducido).

## Cómo completarlos

1. Completá la cabecera de cada archivo:
   - `fuente`: capítulo y tabla del RBT, por ejemplo `"RBT UTE, Cap. II Anexo, Tabla I"`.
   - `edicion`: la edición o el año del reglamento.
   - Mientras haya valores en el archivo, `fuente` no puede tener `__` y `edicion` no puede estar vacía: un test lo controla.
2. Reemplazá cada `null` por el valor del reglamento. Cada archivo tiene una `_nota` que explica sus campos y unidades.
3. Si el RBT no fija un límite de caída, poné `"no_aplica"` (no `null`).
4. En `corrientes-admisibles.json` y `factores-agrupamiento.json`, reemplazá `METODO_A_COMPLETAR` por la clave de cada método del RBT y repetí el bloque por método. Las claves tienen que coincidir en los dos archivos.
5. Agregá o quitá filas (secciones, temperaturas, cantidades de circuitos, tramos) según las tablas del RBT.
6. Cuando terminés de revisar un archivo, poné `"pendiente_verificar": false`.

Después de editar, corré `npm run test`: si un archivo quedó mal formado, el test dice cuál y dónde. El detalle de cada archivo está en `docs/03-CALCULO-UTE.md`.
