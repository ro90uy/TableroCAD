# TableroCAD

Programa de escritorio para Windows, libre y gratuito, para electricistas instaladores de Uruguay. Sirve para:

- **Armar el tablero en 3D**: gabinete, rieles, térmicas, diferenciales, protectores de tensión y de sobretensiones, peines, borneras y cables con sus terminales.
- **Sacar el esquema unifilar** automáticamente, con el cuadro de cargas y el rótulo. Se exporta en SVG, PDF o DXF.
- **Calcular la sección de los conductores** según el Reglamento de Baja Tensión (RBT) de UTE: corriente admisible con sus factores de corrección, caída de tensión desde el ICP, sección mínima, conductor de protección, neutro, diferencial y balance de fases.
- **Verificar los ductos**: cada caño con los circuitos que lleva, su ocupación según las tablas del RBT y el diámetro mínimo.
- **Dibujar la planta**: se importa un DXF (con sus sombreados) o se dibuja en el programa. Encima van los símbolos eléctricos y el recorrido de cada circuito, y la longitud medida pasa al cálculo. La planta se exporta en DXF o en PDF a escala.
- **Sacar la lista de materiales** (y la de desmontaje en una reforma) en CSV para Excel, y la **memoria de cálculo** en PDF.

Se trabaja por proyectos (archivos `.tablero`), con tablero general y tableros seccionales. Sirve para obra nueva o para reforma: cada elemento es **existente**, **nuevo** o **a retirar**, y eso se distingue en el 3D, el unifilar, la planta y los materiales.

Funciona sin internet, sin cuentas y sin servidores. El instalador pesa menos de 2 MB.

## Importante: verificá los resultados

TableroCAD es una ayuda para el proyecto. **No reemplaza el criterio de un instalador autorizado** ni la revisión de UTE. Los resultados se tienen que verificar antes de ejecutar una instalación.

Los valores de la norma (tablas, factores, límites, secciones mínimas, colores) están en [`src/data/norma-ute/`](src/data/norma-ute/). Cada archivo dice de qué capítulo, numeral y tabla del RBT sale cada dato. Todos están marcados `"pendiente_verificar": true` hasta que alguien los compare contra el reglamento. Cuando un dato falta, el cálculo muestra **"sin dato"**: nunca usa un valor inventado.

Algunos datos no están en el RBT y se cargaron por decisión del proyecto. Lo dice su campo `fuente`. Por ejemplo, el neutro en trifásico igual a la fase y la lista de corrientes nominales de la IEC 60898-1. Las notas de lectura del reglamento, con sus citas, están en [`docs/06-NORMA-UTE-NOTAS.md`](docs/06-NORMA-UTE-NOTAS.md).

## Instalación

1. Bajá `TableroCAD_x.y.z_x64-setup.exe` de la sección **Releases** de este repositorio.
2. Ejecutalo. Se instala para tu usuario, sin permisos de administrador.

Necesita Windows 10 u 11 de 64 bits con **WebView2**. Ya viene con Windows 11 y con Windows 10 actualizado; si falta, el instalador lo descarga (esa vez hace falta internet).

Como el instalador no está firmado, Windows puede mostrar **"Windows protegió su PC"**. Para seguir: **Más información → Ejecutar de todas formas**.

No hace falta instalar Rust, Node ni nada más: eso es solo para compilar el programa.

## Compilar desde el código

Hace falta:

- [Node.js](https://nodejs.org/) LTS
- [Rust](https://rustup.rs/) (toolchain MSVC)
- Visual Studio Build Tools con la carga de trabajo **"Desarrollo para el escritorio con C++"**

```bash
npm install
npm run tauri dev      # abrir en modo desarrollo
npm run test           # tests (Vitest)
npm run tauri build    # instalador en src-tauri/target/release/bundle/nsis/
```

Tecnologías: Tauri 2, React, TypeScript, three.js (React Three Fiber), Zustand, jsPDF y dxf-parser.

## Cómo está organizado

- `src/core/`: toda la lógica, en funciones puras con tests: modelo, cálculo, unifilar, planta, materiales, memoria y archivos.
- `src/features/`: las pestañas de la interfaz (Tablero 3D, Circuitos y cálculo, Unifilar, Planta, Materiales).
- `src/data/norma-ute/`: los datos del RBT, en JSON, con su fuente.
- `src/data/catalogo/`: el catálogo de aparatos, con sus medidas.
- `docs/`: especificación, arquitectura, criterios de cálculo, componentes, plan de trabajo y notas de la norma.

Los PDF del RBT no están en el repositorio porque son documentos de UTE: se bajan del sitio de UTE.

## Colaborar

Toda ayuda suma: probar el programa en obras reales, revisar los datos de la norma contra el reglamento, mejorar los símbolos o agregar funciones. Si cambiás un valor normativo, poné en el JSON el capítulo, el numeral y la tabla de donde sale.

## Cambios

Lo nuevo de cada versión está en [CHANGELOG.md](CHANGELOG.md).

## Licencia

[MIT](LICENSE): podés usarlo, copiarlo, modificarlo, distribuirlo y venderlo, con la única condición de mantener el aviso de la licencia. Se entrega **sin garantía de ningún tipo**.

Hecho por Rodrigo, con la ayuda de Claude Code (Anthropic), como un aporte a la comunidad de electricistas.
