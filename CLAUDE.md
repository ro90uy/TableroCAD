# TableroCAD — instrucciones para Claude Code

TableroCAD (nombre provisorio) es una app de escritorio para Windows para:

1. Diseñar tableros eléctricos de baja tensión en **3D** (térmicas, diferenciales, peines, borneras, cables con terminales).
2. Generar automáticamente el **esquema unifilar**.
3. **Calcular la sección de los conductores** según el Reglamento de Baja Tensión (RBT) de UTE, Uruguay.
4. Dibujar el **trazado de los circuitos sobre una planta**, importada desde DXF o dibujada en la propia app (mini‑CAD 2D).

Se trabaja **por proyectos**. Cada proyecto tiene un **tablero general** y puede tener **tableros seccionales**, conectados por alimentadores. Un proyecto puede ser una **obra nueva** o una **reforma**: en la reforma primero se carga lo existente y sobre eso se proyecta lo nuevo. Por eso todo elemento eléctrico es **existente**, **nuevo** o **a retirar**, y se distingue en la simbología.

El usuario (Rodrigo) es técnico, programa, y está formándose como electricista instalador en Uruguay. La UI va en español rioplatense.

## Leé antes de escribir código

1. `docs/01-ESPECIFICACION.md`: qué hace la app (funcional).
2. `docs/02-ARQUITECTURA.md`: stack, carpetas, modelo de datos.
3. `docs/05-PLAN-DE-TRABAJO.md`: fases con criterios de aceptación. **Trabajá de a una fase.**
4. `docs/03-CALCULO-UTE.md`: cuando toques cualquier cálculo.
5. `docs/04-COMPONENTES.md`: cuando toques el catálogo o la geometría 3D.

## Stack (no cambiarlo sin preguntar)

- **Tauri 2**: Rust mínimo, solo para diálogos de archivo y disco (`@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs`).
- **Frontend**: Vite + React + TypeScript en modo `strict`.
- **3D**: three.js con `@react-three/fiber` y `@react-three/drei`.
- **Estado**: Zustand, con `zundo` para deshacer/rehacer.
- **DXF**: `dxf-parser` para leer. Para escribir, evaluar `dxf-writer` o un generador propio mínimo (LINE, LWPOLYLINE, ARC, CIRCLE, TEXT, capas).
- **Unifilar**: SVG generado desde el modelo.
- **PDF**: `jspdf` + `svg2pdf.js`.
- **Tests**: Vitest.
- Sin backend, sin cuentas, sin red. Todo es local y funciona offline.

## Reglas

- **Nunca inventar valores normativos.** Las tablas de corriente admisible, los factores de corrección, los límites de caída de tensión, las secciones mínimas y los colores de conductores se leen de `src/data/norma-ute/*.json`. Esos JSON arrancan con `"pendiente_verificar": true` y los valores en `null`. Rodrigo los completa a partir del RBT. Si falta un dato, el cálculo devuelve un resultado "sin dato" explícito y la UI lo muestra. Nunca se usa un valor por defecto silencioso.
- Toda la lógica de cálculo, unifilar, BOM y serialización va en `src/core/` como **funciones puras**, sin React ni three.js, y con tests.
- **Existente / nuevo / a retirar**: todo elemento eléctrico del modelo lleva el campo `estado` desde la Fase 1. Ningún render, export, cálculo ni BOM puede ignorarlo. Ver `docs/01-ESPECIFICACION.md`, sección 0.
- **El modelo del proyecto es la única fuente de verdad.** El unifilar, el BOM y la memoria de cálculo se derivan del modelo y no se editan aparte.
- Unidades internas:
  - Geometría del tablero en **mm**.
  - Planta y longitudes de cable en **m**.
  - Secciones en **mm²**.
  - Corrientes en A, tensiones en V, potencias en W.
- **Liviano**: el objetivo es un instalador de menos de 20 MB. No agregues dependencias pesadas sin preguntar. Los componentes 3D se generan por código (geometría procedural, parametrizada desde el catálogo), no con archivos GLB.
- Formato de proyecto: un archivo `.tablero`, que es JSON con campo `version`. Todo cambio de esquema lleva una función de migración en `src/core/io/migraciones.ts`.
- Los identificadores y el código van en inglés o en español, pero con un solo criterio por módulo. Los textos de la UI van en español.
- Al cerrar cada fase:
  - Correr `npm run test` y `npm run build`.
  - Anotar el tamaño del instalador.
  - Resumir qué quedó, qué falta y qué decisiones necesitan a Rodrigo.

## Comandos

```bash
npm install
npm run tauri dev       # desarrollo
npm run test            # Vitest
npm run tauri build     # instalador en src-tauri/target/release/bundle/
```

## Entorno (Windows 10/11)

- Node.js LTS
- Rust (rustup, toolchain MSVC)
- Visual Studio Build Tools con la carga de trabajo "Desarrollo para el escritorio con C++"
- WebView2: ya viene con Windows 11 y con Windows 10 actualizado
