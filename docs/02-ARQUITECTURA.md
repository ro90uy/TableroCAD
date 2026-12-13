# 02 — Arquitectura

## Estructura de carpetas

```
tablerocad/
├─ CLAUDE.md
├─ docs/
├─ src-tauri/                 # Rust mínimo: config, plugins dialog y fs
├─ src/
│  ├─ app/                    # shell, layout, pestañas, atajos de teclado, Nuevo/Abrir/Guardar (único acceso a disco)
│  ├─ core/                   # LÓGICA PURA: sin React ni three.js
│  │  ├─ model/               # tipos del proyecto + fábricas
│  │  ├─ calc/                # Ib, In, Iz, sección, caída de tensión, PE, balance
│  │  ├─ norma/               # carga y validación de los JSON de norma-ute
│  │  ├─ topologia/           # grafo eléctrico desde conductores + peines
│  │  ├─ unifilar/            # grafo → layout → SVG; símbolos IEC 60617
│  │  ├─ planta/              # entidades 2D, snaps, longitudes, DXF in/out
│  │  ├─ bom/                 # lista de materiales
│  │  ├─ catalogo/            # carga del catálogo, parámetros y geometría del gabinete
│  │  ├─ tablero/             # operaciones de edición, ocupación de rieles y cableado
│  │  ├─ estilos/             # estilo por estado (lee estilos-estado.json)
│  │  ├─ selectores.ts        # vista, árbol y cálculo memoizados
│  │  └─ io/                  # serialización .tablero + migraciones
│  ├─ data/
│  │  ├─ catalogo/            # componentes (JSON)
│  │  ├─ norma-ute/           # tablas del RBT (JSON) — las carga Rodrigo
│  │  └─ estilos-estado.json  # cómo se ve existente / nuevo / a retirar
│  ├─ features/
│  │  ├─ tablero3d/           # escena R3F, geometría procedural, interacción
│  │  ├─ circuitos/           # tabla de circuitos y resultados
│  │  ├─ unifilar/            # visor SVG + export
│  │  ├─ planta/              # visor/editor 2D (three.js con cámara ortográfica)
│  │  └─ materiales/
│  ├─ store/                  # slices de Zustand (+ zundo)
│  └─ ui/                     # componentes de UI comunes
└─ tests/                     # fixtures y tests de integración del core
```

## Flujo de datos

```
Proyecto (store) ──► core/topologia ──► core/calc ──► resultados
       │                    │
       │                    └──► core/unifilar ──► SVG / PDF / DXF
       ├──► features/tablero3d (render)
       ├──► core/planta ──► longitudes por circuito ──► core/calc
       └──► core/bom ──► CSV
```

- El **store** guarda solo el `Proyecto`.
- Los resultados (cálculo, unifilar, BOM) se derivan con selectores memoizados. No se persisten.
- La topología eléctrica se reconstruye a partir de los conductores, los peines y los dispositivos. Así el unifilar siempre coincide con lo que está cableado.

## Modelo de datos (borrador; ajustalo y documentá los cambios)

```ts
type Id = string;
type Fase = 'L1' | 'L2' | 'L3';
type Funcion = Fase | 'N' | 'PE';
type Estado = 'existente' | 'nuevo' | 'retirar';   // ver 01-ESPECIFICACION, sección 0

interface Proyecto {
  version: number;                 // versión del esquema .tablero
  meta: {
    nombre: string; cliente?: string; direccion?: string; autor?: string; fecha: string;
    tipoProyecto: 'obra_nueva' | 'reforma';
  };
  suministro: {
    tipo: 'monofasico' | 'trifasico';
    tensionFN: number;             // V, por defecto 220 (RBT)
    tensionFF: number;             // V, por defecto 380 (RBT)
    frecuencia: 50;
    potenciaContratadaKW?: number;
  };
  tableros: Tablero[];             // 1 general + 0..n seccionales
  circuitos: Circuito[];
  planta: Planta;
  config: {
    margenLongitudPct: number;     // adicional por subidas y bajadas
    desperdicioCablePct: number;
    esquemaColoresPunteras: 'DIN46228' | 'FR';
  };
}

interface Tablero {
  id: Id;
  nombre: string;                  // "TG", "TS1 Cocina", etc.
  tipo: 'general' | 'seccional';
  estado: Estado;
  factorSimultaneidad: number;     // lo carga el usuario; por defecto 1
  alimentacion?: {                 // solo en los seccionales
    desdeTableroId: Id;
    dispositivoId: Id;             // salida (térmica o interruptor) en el tablero de origen
    circuitoId: Id;                // circuito de tipo 'alimentador'
  };
  gabinete: {
    catalogoId?: string;
    filas: number;
    modulosPorFila: number;
    montaje: 'embutir' | 'exterior';
    dimMm: { ancho: number; alto: number; prof: number };
  };
  rieles: { id: Id; fila: number; modulos: number }[];
  dispositivos: Dispositivo[];     // incluye las borneras, en el riel o contra el fondo
  peines: Peine[];
  conductores: Conductor[];
}

interface Dispositivo {
  id: Id;
  catalogoId: string;              // referencia a src/data/catalogo
  rielId: Id | null;               // null: bornera contra el fondo del gabinete (lleva `fondo`)
  modulo: number;                  // índice del primer módulo que ocupa (0 si va en el fondo)
  fondo?: MontajeFondo;
  etiqueta?: string;
  estado: Estado;
  params: Record<string, unknown>; // In, curva, IΔn, etc. Se valida contra el esquema del catálogo
}

// Esquina inferior izquierda de lo que ocupa, en mm desde la esquina inferior
// izquierda del gabinete. Vertical: girada 90° (el largo va hacia arriba).
interface MontajeFondo {
  xMm: number;
  yMm: number;
  vertical: boolean;
}

type ExtremoConductor =
  | { tipo: 'borne'; elementoId: Id; borneId: string }
  | { tipo: 'salida'; circuitoId: Id }
  | { tipo: 'entrada' };             // lo que llega al tablero (línea general o alimentador)

interface Conductor {
  id: Id;
  desde: ExtremoConductor;
  hasta: ExtremoConductor;
  funcion: Funcion;
  estado: Estado;
  seccionMm2: number;
  color: string;                   // clave de colores-conductores.json
  terminalDesde: TipoTerminal;
  terminalHasta: TipoTerminal;
  puntosControlMm?: [number, number, number][];
}
type TipoTerminal = 'puntera' | 'ojal' | 'horquilla' | 'pin' | 'ninguno';

interface Circuito {
  id: Id;
  nombre: string;
  estado: Estado;
  tableroId: Id;                   // tablero donde nace el circuito
  tipo: 'iluminacion' | 'tomacorrientes' | 'uso_especifico' | 'motor' | 'alimentador' | 'otro';
  alimentaTableroId?: Id;          // solo si tipo === 'alimentador'
  fases: Fase[];                   // 1 fase o 3 fases
  potenciaW: number;
  cosPhi: number;
  factorDemanda: number;
  metodoInstalacion: string;       // clave de corrientes-admisibles.json
  aislacion: 'PVC' | 'XLPE';
  conductoresCargados: 2 | 3;
  agrupamiento: number;            // cantidad de circuitos agrupados
  tempAmbienteC: number;
  longitud: { modo: 'manual'; m: number } | { modo: 'planta' };
  seccionForzadaMm2?: number;
}

interface Planta {
  unidadesDxf: 'mm' | 'cm' | 'm';
  escalaAMetros: number;
  capas: { id: Id; nombre: string; visible: boolean; bloqueada: boolean; color: string }[];
  entidades: EntidadPlanta[];      // importadas o dibujadas: line, polyline, arc, circle, text, muro, cota
  simbolos: { id: Id; tipo: string; pos: [number, number]; rot: number; circuitoId?: Id; estado: Estado }[];
  trazados: { id: Id; circuitoId: Id; puntos: [number, number][]; estado: Estado }[];
}
```

### Cambios al borrador

- **Fase 0:** los tipos viven en `src/core/model/tipos.ts` y la versión del esquema en `src/core/model/version.ts` (versión 1). `EntidadPlanta` quedó provisoria (`id`, `tipo`, `capaId`); su geometría se define en la Fase 5. El proyecto vacío no trae tableros: el tablero general se crea en la Fase 1/2.
- **Fase 1 (esquema v2):**
  - **Tablero general:** todo proyecto nuevo trae un tablero general "TG". Es existente en una reforma y nuevo en una obra nueva. La migración v1→v2 lo agrega a los archivos de la Fase 0.
  - **Gabinete sin medidas:** `gabinete.dimMm` puede ser `null` hasta que se elija un gabinete del catálogo.
  - **Validación al abrir:** se revisa la forma de cada elemento, y que todo elemento eléctrico tenga un `estado` válido.
  - **Filtro de vista** (`core/model/filtroVista.ts`):
    - `existente` incluye lo marcado "a retirar", porque hoy está instalado.
    - `final` excluye lo que se retira.
    - Lo que cuelga de algo oculto también se oculta: los circuitos de un tablero oculto, los cables de un aparato oculto, etc.
  - **Árbol de distribución** (`core/topologia/distribucion.ts`): valida que haya un solo general, que cada alimentación sea coherente (salida existente y circuito tipo `alimentador` que apunta al seccional) y que no haya ciclos.
  - **Protección de cada circuito** (`core/topologia/protecciones.ts`): se deriva del modelo; no hay campo aparte en `Circuito`.
  - **Catálogo:** el núcleo solo necesita `ConsultaCatalogo` (`core/model/catalogo.ts`), que dice el tipo de cada ítem. El catálogo completo llega en la Fase 2.
  - **Norma:** `core/norma/` carga y valida los JSON de `src/data/norma-ute` (`cargar.ts`), los consulta con trazabilidad (`consultas.ts`) y expone la norma de la app (`ute.ts`).
  - **Cálculo:** `core/calc/circuito.ts` calcula un circuito; `core/calc/proyecto.ts` calcula el proyecto (demandas de abajo hacia arriba, caídas de arriba hacia abajo, escalonamiento y balance).
  - **Selectores** (`core/selectores.ts`): memoizados por referencia.
- **Fase 2 (esquema v3):**
  - **Rieles:** cada tablero tiene un riel por fila, del largo de la fila. La migración v2→v3 los crea en archivos anteriores; las operaciones del gabinete los mantienen sincronizados.
  - **Catálogo** (`core/catalogo/`): carga y validación del catálogo, parámetros por defecto, opciones (de la norma cuando corresponde) y geometría del gabinete. Ver `docs/04-COMPONENTES.md`.
  - **Edición de tableros** (`core/tablero/`):
    - `operaciones.ts`: seccionales, gabinete, aparatos y estado. Son funciones puras que devuelven el proyecto nuevo o el motivo por el que no se puede.
    - `riel.ts`: ocupación de los rieles. Regla de reforma: "a retirar" y "nuevo" pueden ocupar los mismos módulos, porque nunca están instalados a la vez.
  - **Store:** `aplicar(operación)` deja un paso de deshacer solo si la operación sale bien y cambia el proyecto. El estado de la interfaz va en `store/ui.ts`, fuera del historial y del archivo: tablero activo, selección, modo relevamiento/proyecto, filtro, tapa, puerta y vista.
  - **Modo de edición:** solo aparece en las reformas. En relevamiento lo que se agrega queda existente; en proyecto, nuevo. En una obra nueva todo es nuevo.
  - **Seccionales:** se crean sin alimentación; el vínculo con una salida llega en la Fase 4.
  - **Editor 3D** (`features/tablero3d/`): se carga en diferido. El arrastre (desde el catálogo o para mover) usa eventos de puntero, no drag and drop HTML.
- **Fase 3 (esquema v4):**
  - **Suministro:** `esquemaTierra` (TT, IT, TN-S, TN-C, TN-C-S o sin elegir). En IT no hay neutro distribuido: el monofásico va entre dos fases.
  - **Circuito:** `fases` con 1 elemento (F-N), 2 (entre fases) o 3 (trifásico). Los datos eléctricos pueden ser `null` (circuito creado desde una salida); el cálculo los informa como faltantes.
  - **Función PEN:** para TN-C y la parte TN-C de un TN-C-S.
  - **Cables:** `Conductor.color` en `null` = automático (sale de la función y del sistema del tramo).
  - **Peines:** `Tablero.peines`, con riel, módulo de inicio, largo, lado y sección equivalente.
  - **Borneras** (distribución, neutro y tierra): son `dispositivos`.
  - **Ajuste con las fotos de Rodrigo (esquema v5):** las borneras pueden ir en el riel o contra el fondo del gabinete (`rielId: null` + `fondo`), horizontales o verticales. Desaparece `barras`; la migración v4→v5 pasa cada barra a un aparato (en su riel si tenía, si no al fondo).
    - `core/tablero/fondo.ts`: en el fondo una bornera tiene que quedar dentro del gabinete, sin tapar un riel, sin quedar detrás de un aparato del riel y sin chocar con otra bornera del fondo (con la misma regla de reforma que el riel). También busca el primer lugar libre y ajusta la posición al arrastrar cerca de un borde.
    - Operaciones: `agregarEnFondo`, `colocarEnFondo` (mover o pasar del riel al fondo), `girarEnFondo`; `moverDispositivo` también pasa del fondo al riel.
    - Editor: soltada sobre la banda de un riel (±45 mm) va al riel; fuera de esa banda, al fondo. El panel de propiedades ubica la bornera en mm, la pasa del riel al fondo y la gira 90°.
    - Cables: desde una bornera del fondo el cable va derecho a la zona del otro extremo si no atraviesa una fila; si no, por el canal lateral.
  - **Lectura de la normativa UTE (esquema v6, ver docs/06):** `suministro.fasesMonofasico`, las fases de la red que toma un monofásico (una, o dos en IT); define el color de la fase. Proyecto nuevo: 230/400 V (TT) o 230 V entre fases (IT), fase S. Al cambiar esas fases, los cables y circuitos pasan a la fase nueva. Colores por función (R rojo, S blanco, T marrón, N azul claro, PE verde/amarillo) y validación `color_no_admitido` para los elegidos a mano.
  - **RBT caps. II (Anexo), III, V y XXIII (ver docs/06):** tablas de cálculo cargadas; `agrupamiento` = conductores cargados en el mismo conducto; límite de caída total por tipo de circuito (`totalPorTipo`); revisión de lo que tiene que tener cada tablero (`sin_interruptor_general`, `tablero_general_sin_diferencial`, `tablero_general_sin_borne_tierra`).
  - **Grafo eléctrico** (`core/topologia/grafo.ts`):
    - Nodos: bornes, polos de peine y salidas a circuito (una por circuito y función).
    - Aristas: cable, peine, puente (dentro de una bornera) y paso (arriba-abajo de un aparato de maniobra).
    - Redes: lo que está unido sin atravesar aparatos.
    - Aguas arriba: se recorre suponiendo aparatos alimentados desde arriba.
  - **Validaciones** (`core/topologia/validaciones.ts`):
    - Borne sin conectar (aparatos de maniobra).
    - Sección mayor que la del borne.
    - Función que no va en el polo.
    - Cortocircuito o N y PE unidos sin PEN.
    - Circuito sin diferencial aguas arriba cuando `diferencial.json` lo exige ("sin dato" mientras esté en null).
  - **Protección de un circuito:** sale del grafo (primer aparato aguas arriba de su salida).
  - **Cableado** (`core/tablero/cableado.ts`):
    - Operaciones: cables, salidas a circuito (crean el circuito con nombre y tipo), peines y suministro.
    - Función sugerida para un cable nuevo.
    - Color automático según el sistema del tramo: el de su circuito si es una salida; si no, el del tablero.
  - **Ruteo 3D:** vertical del borne a la zona libre encima o debajo de la fila, horizontal por la zona y, si cambia de fila, por un canal lateral. Esquinas redondeadas.
  - **Interfaz:** con la herramienta Cablear, un clic en un aparato elige su borne más cercano.
- **Fase 4 (esquema v7):**
  - **Modelo:** `meta.destino` (vivienda, comercio, industria u otro; null = sin elegir); `suministro.inIcpA`; circuito de tipo `linea_general` (ICP → tablero general, uno solo, en el general, con las fases del suministro); en cada circuito, la planilla del cap. XXIV: `receptores`, `tipoReceptor`, `comando`, `elementoArranque` y `conducto` (material, emplazamiento, diámetro). La migración v6→v7 agrega todo eso vacío y la línea general sin datos.
  - **Norma:** `desequilibrio.json` (cap. II, Tabla I); `diferencial.json` con `aplicaIdnEnDestinos`; `conductor-proteccion.json` con `alcance` (destinos y potencia contratada); clave `linea_general` en los archivos por tipo de circuito.
  - **Cálculo** (`core/calc/proyecto.ts`): la caída se cuenta desde el ICP (línea general); balance con las cargas por fase de los seccionales trifásicos; desequilibrio admitido por tablero; aviso de cable de salida más fino que el cálculo. `ResultadoTablero` suma `avisos` y `estado`; `ResultadoProyecto`, `lineaGeneralId`.
  - **Circuitos** (`core/tablero/circuitos.ts`): alta, cambios (si cambian las fases, los cables de la salida las siguen), baja (un alimentador borrado deja el seccional sin alimentación), `vincularSeccional` (crea o mueve el alimentador; no deja ciclos ni salidas ocupadas), `desvincularSeccional`, `asignarProteccion` (cablea la salida desde los bornes de abajo del aparato), `aplicarReparto` y `cambiarMeta`. `cambiarEstado` acepta circuitos.
  - **Topología:** `diferencialesDeCircuitos` (`core/topologia/protecciones.ts`).
  - **Unifilar** (`core/unifilar/`): `estructura.ts` arma el árbol de cada tablero desde el grafo (el padre de un aparato es el primero aguas arriba de sus bornes de entrada) y el árbol de distribución; `svg.ts` tiene las primitivas y los símbolos IEC 60617 (interruptor automático, interruptor seccionador, interruptor diferencial, puesta a tierra, trazos de polos); `hojas.ts` compone cada hoja (A3 o A4 apaisado): diagrama escalado, tabla de salidas (circuito, potencia, fase, protección, conductor, caída total), cuadro de cargas, leyenda de estados y de símbolos, y rótulo. Los textos usan solo caracteres WinAnsi para que el PDF use las fuentes estándar. Referencias de aparatos: IG, ID1…, Q1… en orden físico.
  - **Interfaz:** pestaña Circuitos y cálculo (datos de la instalación, un bloque por tablero con resumen, alimentación, balance y tabla editable, y el circuito elegido con su traza); pestaña Unifilar (hojas, vista, formato, letras E/N/R, rótulo y exportación). El panel del 3D también vincula seccionales y carga potencia contratada, ICP y destino.
  - **Exportación** (`features/unifilar/exportar.ts`): SVG de una hoja y PDF con todas (jsPDF + svg2pdf.js, que se cargan recién al exportar). Permiso nuevo de Tauri: `fs:allow-write-file`, solo en la ruta que se elige al guardar.
- **Fase 5 (esquema v8):**
  - **Modelo:** `EntidadPlanta` con geometría, en metros: línea, polilínea (los arcos de las polilíneas del DXF llegan como tramos), arco, círculo, texto, muro (eje con espesor) y cota alineada. Sin estado (la planta base no es eléctrica). `planta.unidadesDxf` suma pulgadas y pies; `unidadesDxf` y `escalaAMetros` describen el último DXF importado (las entidades ya están en metros). La migración v7→v8 descarta las entidades provisorias sin geometría (la app no las creaba).
  - **Núcleo** (`core/planta/`):
    - `geometria.ts`: tramos, cajas, puntos notables (extremos, medios, centros), cota (trazos y texto legible), escalar y trasladar.
    - `indice.ts`: índice espacial de grilla hash (tramos y puntos por celda); elegir por clic y por ventana (entera o cruzando).
    - `snaps.ts`: extremo, medio, centro, intersección (también entre capas) y grilla; ortogonal; punto a una distancia (largo tipeado).
    - `dxf.ts`: decodificación (Windows-1252 hasta AutoCAD 2004, UTF-8 desde 2007), lectura con `dxf-parser`, conversión (LINE, LWPOLYLINE y POLYLINE con bulge, ARC, CIRCLE, ELLIPSE y SPLINE aproximadas, TEXT, MTEXT sin formato y por renglones, INSERT anidados con escala, giro, espejo y grillas, y las cotas del DXF por su bloque), capas con su color (el blanco pasa a negro y los colores muy claros se oscurecen), unidad declarada ($INSUNITS) o estimada por el tamaño, y acercar al origen los dibujos lejanos. El tamaño del dibujo (para estimar las unidades y mostrarlo antes de importar) se calcula sin los textos, porque su ancho es estimado. Lo que `dxf-parser` saltea sin avisar (sombreados, directrices, imágenes…) se cuenta en el texto del archivo para informarlo; los puntos de definición de las cotas no se informan.
    - `operaciones.ts`: agregar y borrar entidades, capas (agregar, cambiar, borrar con lo suyo, mover entidades), importar (junta capas por nombre) y corregir la escala de toda la planta.
  - **Interfaz** (`features/planta/`, carga diferida): WebGL con cámara ortográfica y `frameloop="demand"` dibuja un `LineSegments` por capa y el relleno de los muros; un lienzo 2D encima dibuja los textos (con la fuente del sistema, sin descargas), la grilla, los snaps, las vistas previas y la ventana de selección. El mouse y el teclado van por referencias (moverse no re-renderiza React); los índices y los textos se cachean por lista de entidades de cada capa, así que dibujar en una capa no rehace las demás. Con 30.000 entidades, un snap tarda ~0,15 ms y cada cuadro menos de 2 ms de JavaScript.
  - **Herramientas:** seleccionar (clic o ventana; Supr borra), línea (encadenada), polilínea (Enter o clic derecho termina; clic en el primer punto la cierra), rectángulo, muro (encadenado, con espesor), texto, cota y medir (con corrección de escala). Largo tipeado + Enter con un punto marcado; F3 snaps, F8 ortogonal; rueda = zoom al cursor; botón del medio o espacio + arrastre = desplazar.
  - **Permiso nuevo de Tauri:** `fs:allow-read-file`, solo en la ruta del DXF elegido.
  - **Prueba de aceptación (2026-12-12):** el DXF de una vivienda de 15 × 26 pies que pasó Rodrigo (pulgadas, 13 capas, cotas y sombreado) se importó con las unidades detectadas; medido con snaps de esquina a esquina del muro exterior da 4,570 m (15 pies). Los sombreados no se importan.
- **Cableado entre tableros (esquema v9):**
  - Cada tablero se cablea por separado; ningún cable cruza de un tablero a otro. La unión es el alimentador (`vincularSeccional`).
  - Extremo de cable `entrada`: lo que llega al tablero, la línea general en el general y el alimentador en un seccional. En el grafo es un nodo por función (`e:L1`, `e:N`…). Con él se cablean los bornes de arriba del primer aparato (por ejemplo, el diferencial de un seccional), que así dejan de figurar sin conectar. `agregarEntrada` en `core/tablero/cableado.ts`; en el panel Cablear, botón "Entrada del tablero".
  - En el tablero de origen, la salida al alimentador se cablea con "Salida a circuito", pero solo desde el aparato con el que se vinculó el seccional. Si el seccional se vincula a otro aparato (o cambian las fases del alimentador), esos cables se sacan.
  - Cálculo: aviso `cable_entrada_menor` si un cable de entrada es más fino que la sección de la línea general o del alimentador que llega.
  - Con la salida del alimentador cableada, la revisión del tablero de origen controla también si el alimentador tiene diferencial aguas arriba (según `diferencial.json`).
  - La migración v8→v9 no cambia datos.
- **Fase 6 (esquema v10):**
  - **Modelo:** `SimboloPlanta.tipo` es fijo (tablero, toma, luz, llave de 1 y 2 puntos, llave combinada, caja de paso); el de tablero lleva `tableroId` (uno por tablero) y los demás `circuitoId`. `TrazadoPlanta` es una polilínea abierta en m. `planta.tamanoSimbolosM` (0,25 m por defecto, convención de dibujo). La migración v9→v10 descarta símbolos con tipo desconocido (la app no los creaba) y agrega el tamaño.
  - **Núcleo** (`core/planta/`):
    - `simbolos.ts`: geometría de cada símbolo (IEC 60617, parte 11) como primitivas en coordenadas propias; la usan la pantalla, el PDF y los bloques del DXF.
    - `electrico.ts`: agregar y cambiar símbolos y trazados, estirar (mover un vértice), borrar, estado; colores de los circuitos (con su ACI para el DXF) y referencias C1, TS1-C2… numeradas como en el unifilar.
    - `longitud.ts`: medición para la caída de tensión (ver docs/03). `calcularProyecto` la usa por defecto.
    - `dxfSalida.ts`: generador propio de DXF R12 (AC1009), en metros. Capas del dibujo con un color ACI parecido; una capa por circuito y estado ("TG-C2-NUEVO"), lo existente gris y discontinuo, lo que se retira rojo con cruces; símbolos como bloques TC_*. Texto en Windows-1252 (lo que no entra va como \\U+XXXX).
    - `hojaPlanta.ts`: hoja A3/A4 a escala 1:N en SVG (para el PDF): planta de base en gris, lo eléctrico con su color y estilo de estado, barra de escala, referencias (estados, símbolos usados, circuitos con lo que miden y su caída) y el rótulo del unifilar. Elige la escala más grande en la que entra.
    - `snaps.ts`: suma el snap "cercano" (punto más próximo sobre un tramo).
  - **Interfaz** (`features/planta/`): herramientas Símbolo (R gira) y Trazado; lo eléctrico se dibuja en el lienzo 2D (`electricoVista.ts`) con su propio índice para snaps y selección; con Seleccionar, los agarres de lo elegido mueven símbolos y estiran trazados (con el largo en vivo). Panel derecho "Instalación": paleta, circuito activo con lo que mide y su ΔU, y propiedades. "Mostrar" filtra por estado. Exportar DXF y PDF a escala desde el panel izquierdo.
  - **Prueba de aceptación (2026-12-12):** con el mouse, el recorrido de un circuito de luces pasó de 11,00 a 14,20 m y su ΔU de 0,99 % a 1,26 %. También hay un test del núcleo: de 10 a 30 m, la caída del tramo se triplica.
- **Fase 7 (materiales, memoria y pulido; sin cambio de esquema):**
  - **Lista de materiales** (`core/bom/materiales.ts`): solo lo nuevo; con `'retirar'`, la lista de desmontaje. Gabinetes (de tableros nuevos), aparatos con sus datos (In, curva, IΔn, tipo, poder de corte; los protectores con los suyos), borneras, peines, cableado del tablero (estimado: recorrido ortogonal entre bornes + 10 cm por cable), cables de los circuitos (total de sus trazados con el margen de subidas y bajadas, o la longitud cargada a mano; sección del cálculo; un conductor por fase, neutro y PE; color de la norma), terminales por tipo y sección (las punteras con su color) y bocas de la planta. A los cables se les suma el desperdicio del proyecto. Lo que falta para contar algo va en `faltan`. Exportación CSV para Excel (punto y coma, coma decimal, BOM UTF-8).
  - **Memoria de cálculo** (`core/memoria/memoria.ts`): bloques (títulos, párrafos, datos, tablas, listas) con los datos del proyecto y del suministro, criterios, cada tablero con su resumen y la tabla de circuitos, la traza completa de cada cálculo con su fuente, y las advertencias (del modelo, de cada tablero, de la revisión y de cada circuito). `features/materiales/memoriaPdf.ts` la pasa a PDF A4 con jsPDF (tablas que siguen de página con su encabezado, pie con número de página) y le agrega las hojas del unifilar y de la planta. Texto en WinAnsi: Δ, φ, ≤, √, Σ y → se escriben con letras.
  - **Configuración:** el desperdicio de cable y el margen de subidas y bajadas se editan en la pestaña Materiales (`cambiarConfig`).
  - **Protectores** de tensión y de sobretensiones transitorias (ver docs/04-COMPONENTES.md).
  - **Autoguardado y recientes** (`app/autoguardado.ts`): cada 60 s, si hay cambios sin guardar, una copia en `%LOCALAPPDATA%\uy.tablerocad.desktop\autoguardado.json`; se borra al guardar o al abrir otro proyecto; al arrancar, la bienvenida ofrece recuperarla. Recientes: las últimas 8 rutas abiertas o guardadas, en el almacenamiento local de la ventana. Permisos nuevos de Tauri: lectura y escritura en la carpeta de datos de la app, y lectura y escritura de los `.tablero` dentro de la carpeta del usuario (para abrir un reciente sin diálogo; fuera de ella, se abre el diálogo parado en el archivo).
  - **Ejecutable:** `TableroCAD.exe` (`mainBinaryName`). El ícono ya era propio desde la Fase 0.
  - **Peso y arranque:** instalador de 1,85 MiB; la ventana aparece en ~0,3 s.
  - **Aceptación:** `tests/integracion/vivienda.test.ts` arma una vivienda completa con las operaciones de la interfaz y la norma real (tablero con general, DPS, diferencial, térmicas, peine, entrada y bornera de tierra; tres circuitos con su protección; planta con muros, bocas y recorridos) y saca cálculo sin errores, revisión sin errores, unifilar, planta a escala, DXF, materiales, memoria y el archivo.
- **RBT completo (2026-12-13, sin cambio de esquema):** con los 30 capítulos leídos, dos archivos de norma nuevos: `motores.json` (cap. XIX: Iz ≥ 1,25 × Ib en circuitos de motor; aviso de motor monofásico de más de 5 HP) y `bocas-por-circuito.json` (cap. IX 4: hasta 5 luces y 5 tomacorrientes por protección, contados en la planta). `EntradaCircuito.bocas` lleva la cuenta de cada circuito. Avisos nuevos: `bocas_excedidas` y `motor_monofasico_potencia`.
- **Pendientes de la versión final (2026-12-13, esquema v11):**
  - **Los trazados siguen al símbolo:** al mover un símbolo (`cambiarSimbolo` con `pos`), cada vértice de trazado que estaba en su punto, a menos de `TOLERANCIA_UNION_M` (2 cm, la misma con que se unen para medir), pasa al punto nuevo. Vale para todos los circuitos: del símbolo del tablero salen todos. Un trazado que queda sin largo se borra. Mientras se arrastra, la planta ya muestra los trazados movidos. Es un solo paso de deshacer.
  - **Orden de los circuitos a mano:** `Tablero.ordenManual?: Id[]` (migración v10→v11 sin cambios). Flechas ▲▼ en la tabla de circuitos (`moverEnOrden`, desde el orden que se ve) y «Volver al orden del riel» (`restablecerOrden`). Con orden manual, `estructuraTablero` numera los circuitos en ese orden (tabla, unifilar, cuadro de cargas, planta y memoria). En el dibujo, las salidas de cada aparato y los aparatos hermanos van según su primer circuito; los circuitos sin protección siguen al final. Ids viejos o repetidos se ignoran, y los circuitos que no figuran van al final, en el orden del riel. Las referencias de los aparatos (Q1, Q2…) siguen siendo las del riel.
- **Mejoras del 2026-12-13 (esquema v12):**
  - **Unifilar a DXF** (`core/unifilar/dxf.ts`): traduce las mismas hojas SVG del unifilar (línea, rectángulo, círculo, elipse, texto y grupos con `translate`/`scale`/`rotate`) a DXF R12 en mm, 1:1, una hoja al lado de la otra (20 mm). Capas por trazo (`UNIF-LINEAS`, `UNIF-EXISTENTE`, `UNIF-RETIRAR`, `UNIF-ENVOLVENTE`, `UNIF-GRILLA`, `UNIF-TEXTOS`); un tipo de línea por cada guionado; elipses como polilíneas; textos con Arial (negrita con Arial Bold), alineados y girados; los rellenos de fondo no se dibujan. Reusa el escritor de `core/planta/dxfSalida.ts` (`Escritor`, `linea`, `polilinea`, `aciDe`, `codificarDxf`). Botón «DXF» en la pestaña Unifilar.
  - **Arco por tres puntos** en la planta (`arcoPorTresPuntos`, herramienta «Arco»): inicio, un punto por donde pasa y final; se guarda antihorario; vista previa con el radio.
  - **Sombreados** (entidad `sombreado`: `contornos` cerrados con la regla par-impar y `solido`): `dxf-parser` no lee los HATCH, así que `leerDxf` los lee del texto (también los de los bloques) y los suma a las entidades. Contornos de polilínea con bulge, líneas, arcos y arcos de elipse (los horarios con los ángulos reflejados, como los guarda AutoCAD), y splines por sus puntos de control. En pantalla, un relleno por capa (WebGL, triangulado con huecos: `anidarContornos`), más suave si era una trama; el contorno solo se dibuja al elegirlo. En la hoja a escala, un relleno gris debajo de todo; en el DXF de salida, sus contornos (R12 no tiene HATCH). Sin snaps propios.
  - **Conductos** (cap. IV): `conducto.tipo` en cada circuito (aislante liviano, mediano o pesado; metálico liviano o pesado) y `conductos.json` con las Tablas I a V. El cálculo cuenta los conductores (fases, neutro si lleva y PE) con la sección más gruesa, da el conducto mínimo (`ResultadoCircuito.conductoMinimo`, paso «Conducto mínimo» en la traza) y avisa `conducto_chico` si el diámetro elegido no alcanza. En el detalle del circuito, el diámetro se elige de la tabla (los metálicos en pulgadas).
  - Migración v11→v12: agrega `conducto.tipo = null`; los sombreados no existían.
- **Ductos (2026-12-13, esquema v13, a pedido de Rodrigo):**
  - **Modelo:** `Proyecto.ductos: Ducto[]` (nombre, estado, `desde`/`hasta`, tipo de conducto, diámetro, largo y `circuitoIds`). Extremos: `{ tipo: 'icp' }`, `{ tipo: 'tablero', tableroId, entrada }` (entrada: `superior`, `inferior`, `izquierda`, `derecha` o null) o `{ tipo: 'instalacion' }`. El conducto del circuito queda con material y emplazamiento: el tipo y el diámetro pasan a los ductos (la migración v12→v13 crea un ducto por circuito que los tenía: la línea general del ICP a su tablero, un alimentador de su tablero al seccional, los demás a la instalación).
  - **Operaciones** (`core/tablero/ductos.ts`): `agregarDucto` (D1, D2…; el del ICP va al tablero general y lleva la línea general; el que une dos tableros lleva el alimentador del seccional, que se agrega solo), `cambiarDucto`, `asignarCircuitoADucto` (solo circuitos de los tableros que toca), `borrarDuctos`. Al borrar un circuito sale de sus ductos; al borrar un tablero se van los ductos que llegan a él. Cada ducto se muestra en el tablero donde arranca (`tableroDeDucto`; el del ICP, en el general).
  - **Cálculo** (`core/calc/ductos.ts`): `agrupamientoPorDuctos` (conductores cargados del ducto más lleno por donde pasa cada circuito; entra en `EntradaCircuito.agrupamiento` y reemplaza al cargado a mano) y `calcularDuctos` (`ResultadoProyecto.ductos`): conductores por sección (fases, neutro y PE; la línea general sin PE), ocupación proporcional con las Tablas I a V, circuitos por conducto (Tabla VI), diámetro mínimo, extremos de la línea general y de los alimentadores. Avisos `ducto_lleno`, `ducto_circuitos`, `ducto_extremos`, `ducto_vacio`, `ducto_sin_tipo` y, en el circuito, `metodo_ducto`. Un ducto existente que no cumple es "existente no conforme".
  - **Interfaz:** panel «Ductos» debajo de la tabla de circuitos de cada tablero (`features/circuitos/PanelDuctos.tsx`): extremos con la entrada al gabinete, tipo, diámetro de la tabla, largo, circuitos que lleva (casillas) y resultado. En el detalle del circuito, los ductos por donde pasa y el agrupamiento que le dan. En el 3D (`Ductos3D.tsx`), un tramo de caño de 90 mm que sale del gabinete por el lado elegido, con su diámetro y el estilo de su estado.
  - **Materiales:** categoría «Canalizaciones (ductos)», por tipo y diámetro, con el largo y el desperdicio. **Memoria:** tabla de ductos en cada tablero.

## Decisiones técnicas

- **Varios tableros**:
  - `core/topologia` arma un grafo por tablero y después los une a través de los alimentadores en un árbol de distribución.
  - El cálculo recorre ese árbol de abajo hacia arriba para las cargas de los alimentadores, y de arriba hacia abajo para la caída acumulada.
  - Hay que validar que no haya ciclos y que exista un solo tablero general.
  - La vista 3D muestra un tablero por vez (el que está seleccionado en el árbol).

- **Existente / nuevo / a retirar**:
  - El estilo de cada estado se resuelve en un solo lugar, `core/estilos/estado.ts`, que lee `estilos-estado.json`. El 3D, el unifilar, la planta, el DXF y el PDF lo consultan ahí, nunca con colores sueltos en el código.
  - Los selectores derivados (topología, cálculo, unifilar, BOM) reciben un filtro de vista: `todo`, `existente` o `final`.
  - El modo de edición (relevamiento o proyecto) es estado de la UI y define el `estado` por defecto de lo que se agrega.

- **Tablero 3D**: cada tipo del catálogo tiene un generador procedural del estilo `(params, dims) => <group>`. Es un cuerpo con la grilla de módulos, la palanca, los bornes y la etiqueta. Los bornes exponen su posición local para el ruteo y el picking.
- **Ruteo de cables 3D**:
  - El cable sale vertical desde el borne hasta una "zona de canaleta" (encima o debajo del riel), sigue horizontal y baja o sube hasta el destino.
  - Se arma como polilínea con esquinas redondeadas, luego `TubeGeometry`.
  - El diámetro sale de la sección.
- **Planta**:
  - Se renderiza con three.js y una cámara ortográfica (WebGL), para que DXF grandes anden fluidos.
  - El DXF importado se convierte a `EntidadPlanta` propias, para poder editarlas.
  - Los snaps se calculan en `core/planta` con un índice espacial simple (grilla hash).
- **Unifilar**:
  - El layout va en columnas, con una salida por térmica, agrupadas bajo su diferencial.
  - Los símbolos son funciones que devuelven paths SVG.
  - El mismo grafo exporta a DXF.
- **Persistencia**: `plugin-dialog` para abrir y guardar, y `plugin-fs` para leer y escribir. El autoguardado se hace cada 60 s en el directorio de datos de la app.
- **Exportación PDF**: `jspdf` + `svg2pdf.js`, en A4 o A3 con rótulo.
