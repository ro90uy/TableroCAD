# Cómo usar este paquete

1. Instalá en tu PC: **Node.js LTS**, **Rust** (rustup) y **Visual Studio Build Tools** con la carga de trabajo "Desarrollo para el escritorio con C++".
2. Descomprimí esta carpeta (`tablerocad/`) donde vayas a tener el proyecto.
3. Abrí una terminal dentro de la carpeta y ejecutá `claude`.
4. Pegale el prompt de abajo.
5. Después de cada fase, revisá lo que hizo y respondé "OK, seguí con la fase N".
6. Antes de la Fase 4, completá los JSON de `src/data/norma-ute/` con los valores del RBT de UTE (Cap. II Anexo, Tabla I y factores de corrección). Mientras estén vacíos, la app va a mostrar "sin dato" en el cálculo.

---

## Prompt para pegar en Claude Code

```
Vas a construir TableroCAD, una app de escritorio para Windows (Tauri 2 + React + three.js)
para diseñar tableros eléctricos en 3D, generar el unifilar, calcular secciones según el
RBT de UTE (Uruguay) y trazar circuitos sobre una planta DXF.

1. Leé CLAUDE.md y todos los archivos de docs/ antes de escribir código.
2. Decime en una lista corta si ves contradicciones, huecos o decisiones que tenga que tomar yo.
3. Verificá que estén instalados Node, Rust y las Build Tools (node -v, rustc -V, cargo -V).
4. Arrancá la Fase 0 de docs/05-PLAN-DE-TRABAJO.md. El proyecto Tauri va en esta misma
   carpeta, conservando CLAUDE.md y docs/.
5. Al terminar la Fase 0, pará y mostrame el resumen con el tamaño del instalador.
   No avances a la Fase 1 sin mi OK.

Importante: nunca inventes valores de tablas normativas. Van en src/data/norma-ute/ en null
hasta que yo los cargue desde el reglamento.
```
