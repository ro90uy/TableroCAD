# 05 — Plan de trabajo por fases

Trabajá **de a una fase**. Al cerrar cada una:

- `npm run test` y `npm run build` pasan.
- Resumen corto: qué quedó, qué falta y qué decisiones necesita Rodrigo.
- No arrancar la fase siguiente sin su OK.

---

## Fase 0 — Esqueleto

- Crear el proyecto Tauri 2 + Vite + React + TypeScript (strict), con ESLint y Vitest.
- Estructura de carpetas de `02-ARQUITECTURA.md`.
- Layout con las pestañas Tablero 3D, Circuitos y cálculo, Unifilar, Planta y Materiales, por ahora vacías.
- Store de Zustand con un `Proyecto` vacío. Funciones Nuevo, Abrir y Guardar `.tablero` mediante plugin-dialog y plugin-fs.
- El diálogo de **Nuevo proyecto** pide el tipo: obra nueva o reforma.
- **Acepta si:**
  - `npm run tauri build` genera un instalador.
  - Se anota su tamaño.
  - Se puede guardar un proyecto vacío y volver a abrirlo.

## Fase 1 — Núcleo de cálculo (sin UI)

- Tipos de `core/model` y migración v1, incluido el campo `estado` (existente, nuevo o a retirar) en todos los elementos eléctricos.
- `estilos-estado.json` y `core/estilos/estado.ts`.
- Selectores con filtro de vista (`todo`, `existente`, `final`).
- Modelo con varios tableros (un general y seccionales) y alimentadores, con validación de ciclos.
- `core/norma`: carga y validación de los JSON. Detecta valores `null` y `pendiente_verificar`.
- Crear los JSON de `src/data/norma-ute/` con la estructura completa y **valores en null**.
- `core/calc` completo según `03-CALCULO-UTE.md`, con trazabilidad, alimentadores y caída acumulada.
- Tests con fixtures ficticios.
- **Acepta si:**
  - Todos los casos mínimos de test pasan.
  - No hay valores normativos inventados en el código.
  - Un test confirma que lo marcado "a retirar" no entra en el cálculo.

## Fase 2 — Tablero 3D: gabinete y aparatos

- Escena R3F con iluminación neutra, cámara orbital y vistas rápidas.
- Árbol de tableros: agregar seccionales, renombrar, borrar y elegir cuál se edita en 3D.
- Gabinete parametrizable y rieles.
- Catálogo lateral.
- Arrastrar al riel con snap de módulos, mover, borrar y duplicar.
- Panel de propiedades.
- Deshacer y rehacer.
- Interruptor de modo **Relevamiento de existente / Proyecto**.
- Cambio de estado por elemento o por selección múltiple.
- Estilo 3D según el estado y filtro de vista (Todo, Solo existente, Estado final).
- Geometría procedural de termomagnética, diferencial y general.
- **Acepta si:** se arma un tablero de 2 filas con 1 general, 2 diferenciales y 6 térmicas, se guarda y se reabre idéntico.

## Fase 3 — Peines, borneras y cableado

- Peine de distribución, borneras de distribución (2P, 3P y 4P), borneras de N y de PE.
- Conexión borne a borne y salida a circuito.
- Ruteo ortogonal.
- Colores por función y punteras por sección.
- `core/topologia`: grafo eléctrico a partir de conductores, peines y puentes internos de las borneras de distribución.
- Validaciones visuales (`01-ESPECIFICACION.md` §1).
- **Acepta si:** el grafo de topología del tablero de prueba es correcto (con test) y las validaciones marcan los errores sembrados.

## Fase 4 — Circuitos, cálculo en UI y unifilar

- Tabla de circuitos editable, asociada a térmicas y diferenciales.
- Vínculo de una salida con un seccional, que genera su alimentador.
- Unifilar con una hoja por tablero y esquema general de distribución.
- Resultados con estado, traza y avisos de "sin dato".
- Balance de fases.
- Unifilar SVG automático con símbolos IEC 60617, cuadro de cargas y rótulo.
- Estilos por estado y leyenda automática en el unifilar.
- Advertencia "existente no conforme" en el cálculo.
- Aviso de módulos libres en el gabinete.
- Exportar SVG y PDF.
- **Acepta si:**
  - Al modificar una térmica en el 3D, el unifilar y el cálculo se actualizan solos.
  - Al agregar un circuito en un seccional, cambia el cálculo de su alimentador.

## Fase 5 — Planta: importar y dibujar

- Visor 2D ortográfico con zoom, pan y capas.
- Importar DXF (entidades de `01-ESPECIFICACION.md` §4) y corregir la escala.
- Dibujo básico (línea, polilínea, rectángulo, muro, texto y cota) con snaps.
- **Acepta si:** abre un DXF de una planta de vivienda real con fluidez y se puede dibujar encima con los snaps.

## Fase 6 — Planta: símbolos y trazado

- Paleta de símbolos eléctricos.
- Asignación de cada símbolo a un circuito.
- Símbolo de tablero vinculado a cada tablero del proyecto. Trazado de los alimentadores.
- Trazado de recorridos con medición de longitud y el margen configurable.
- La longitud alimenta el cálculo.
- Estilos por estado en la planta.
- Exportar DXF con capas por circuito y por estado, y PDF a escala.
- **Acepta si:** al estirar un trazado cambia la ΔU % del circuito.

## Fase 7 — Materiales, memoria y pulido

- BOM con exportación CSV, por tablero y total. Solo cuenta lo nuevo. Lo que se retira va en una lista de desmontaje aparte.
- Memoria de cálculo en PDF.
- Autoguardado y recientes.
- Ícono y nombre del ejecutable.
- Revisión del peso del instalador y del tiempo de arranque.
- **Acepta si:** el instalador final pesa menos de 20 MB y un proyecto completo de vivienda se puede hacer de punta a punta.
