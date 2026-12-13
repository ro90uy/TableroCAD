# 01 — Especificación funcional

## Objetivo

Una herramienta de escritorio liviana para que un electricista instalador en Uruguay pueda:

- Armar el tablero en 3D.
- Obtener el unifilar y el cálculo de secciones según el RBT de UTE.
- Dibujar el recorrido de los circuitos en la planta de la obra.
- Sacar la lista de materiales y la memoria de cálculo.

## Pantallas (pestañas)

`Tablero 3D` · `Circuitos y cálculo` · `Unifilar` · `Planta` · `Materiales`

Todas trabajan sobre el mismo proyecto. Un cambio en una pestaña se refleja en las otras.

---

## 0. Proyectos: obra nueva o reforma sobre lo existente

Cada archivo `.tablero` es un **proyecto** (una obra). Al crearlo se elige el tipo:

- **Obra nueva:** se diseña todo desde cero y todos los elementos quedan como "nuevos".
- **Reforma / ampliación:** primero se **releva lo existente** (tablero, circuitos y planta) y después se proyecta encima la parte nueva.

### Estado de cada elemento

Todo elemento eléctrico del proyecto tiene un **estado**. Eso incluye aparatos, peines, borneras, cables, circuitos, y los símbolos y trazados de la planta. Los estados son:

- **Existente:** ya está instalado y queda.
- **Nuevo:** lo que se proyecta.
- **A retirar:** algo existente que se desmonta. Es opcional, pero en una reforma permite mostrar qué sale.

La planta base de arquitectura (el DXF importado) no lleva estado. Distinguir muros nuevos de muros a demoler queda para la v1.1.

### Flujo de trabajo en una reforma

1. En la barra superior hay un interruptor de modo. En el modo **"Relevamiento de existente"**, todo lo que se agrega queda como existente.
2. En el modo **"Proyecto"**, todo lo que se agrega queda como nuevo.
3. Cualquier elemento se puede cambiar de estado a mano, uno por uno o con selección múltiple. Marcar algo "a retirar" no lo borra del modelo.

### Cómo se diferencia en pantalla y en los planos

La convención por defecto se puede configurar en `src/data/estilos-estado.json`:

| | Existente | Nuevo | A retirar |
|---|---|---|---|
| Unifilar y planta | Trazo fino, gris, línea discontinua | Trazo grueso, color normal, línea continua | Rojo y tachado con cruces |
| 3D | Gris desaturado (semitransparente opcional) | Colores normales | Tinte rojo |
| Capas en el DXF exportado | Sufijo `-EXIST` | Sufijo `-NUEVO` | Sufijo `-RETIRAR` |

- Todos los planos llevan una **leyenda automática** con esta convención.
- Hay un **filtro de vista** con tres opciones:
  - **Todo.**
  - **Solo existente.**
  - **Estado final:** existente más nuevo, sin lo que se retira.
- Para las impresiones en blanco y negro hay una opción de rotular cada elemento con una letra (E, N o R).

### Efecto en cálculo, materiales y documentos

- **Cálculo:** se hace sobre el estado final (existente más nuevo). Los circuitos existentes también se verifican. Si alguno no cumple, aparece la advertencia "existente no conforme", que no bloquea el trabajo.
- **Capacidad del gabinete:** se avisa cuántos módulos libres quedan en el gabinete existente para la parte nueva.
- **Lista de materiales:** cuenta **solo lo nuevo**, porque lo existente no se compra. Lo que se retira va en una **lista de desmontaje** aparte.
- **Memoria de cálculo:** indica el estado de cada circuito.

---

## 1. Editor de tablero 3D

### Tableros del proyecto

- Un proyecto tiene un **tablero general** y cero o más **tableros seccionales**. Un seccional también puede alimentar a otros seccionales.
- Un panel lateral muestra el **árbol de tableros**. Ahí se agregan, renombran y borran tableros, y se elige cuál se edita en 3D. Se edita uno por vez.
- Cada seccional se vincula a la **salida del tablero que lo alimenta**, que es una térmica o un interruptor de ese tablero.
- La línea entre los dos tableros es un **alimentador**. Se calcula como cualquier circuito (ver §2).
- Los tableros también tienen estado. Por ejemplo, un seccional nuevo puede colgar de un general existente.

### Gabinete
- Se elige por cantidad de **filas** y **módulos por fila**.
- Montaje de **embutir** o **exterior**.
- Opciones para mostrar u ocultar la **tapa/frente con troquel** y la **puerta**.
- Las dimensiones salen del catálogo o se cargan a mano.

### Riel DIN
- Un riel TS35 por fila. Cada riel tiene sus posiciones de módulo numeradas.

### Componentes (desde un catálogo lateral)
- Interruptor termomagnético: 1P, 1P+N, 2P, 3P y 4P; curvas B, C y D; In; poder de corte.
- Interruptor diferencial: 2P y 4P; IΔn de 30 o 300 mA; tipo AC o A; In.
- Interruptor general o seccionador.
- Peine de distribución: 1P, 2P, 3P y 3P+N; tipo pin u horquilla; largo en módulos.
- Bornera de distribución (repartidor modular) de 2, 3 y 4 polos.
- Bornera de neutro.
- Bornera de tierra (PE).
- Borneras de paso para riel (opcional).
- Canaleta ranurada (versión 1.1).

### Interacción
- Arrastrar del catálogo al riel, con **snap a la grilla de módulos**.
- Mover, duplicar y borrar componentes.
- Avisar si un componente no entra en el riel.
- Panel de propiedades del componente seleccionado.
- Etiqueta de texto en el frente de cada aparato (el nombre del circuito).
- Cámara orbital, con vistas rápidas **Frontal**, **Isométrica** y **Lateral**.
- Deshacer y rehacer.

### Cableado
- Conectar **borne a borne** haciendo clic en el origen y luego en el destino.
- Un cable también puede ser una **salida a circuito**: un borne inferior de una térmica que va a un circuito de la lista.
- Cada cable tiene **sección**, **función** (L1, L2, L3, N, PE) y **color**. El color se asigna automáticamente según la función y es configurable.
- Ruteo automático ortogonal y simple. Opcionalmente se pueden agregar puntos de control a mano.
- **Terminales** visibles en los extremos de cada cable. Por defecto se usa la **puntera tubular preaislada**, que Rodrigo llama "terminal TIFF". También se puede elegir ojal, horquilla o ninguno.
- La conexión por **peine** también cuenta como conexión eléctrica en el modelo.
- En una **bornera de distribución**, todos los bornes de un mismo polo están unidos internamente. La topología lo tiene que tener en cuenta.

### Validaciones visuales
- Borne sin conectar.
- Sección del cable mayor que la que admite el borne.
- Cable de función incorrecta en un borne (por ejemplo, PE en un borne de fase).
- Circuito sin protección diferencial cuando el tipo de circuito la requiere (según el JSON de norma).

---

## 2. Circuitos y cálculo

Una tabla editable de circuitos con estas columnas:

- nombre
- tablero al que pertenece
- tipo (iluminación, tomacorrientes, uso específico, motor, **alimentador de seccional**, otro)
- fase o fases
- potencia (W)
- cos φ
- factor de demanda
- método de instalación
- aislación
- agrupamiento
- temperatura ambiente
- longitud (manual o tomada de la planta)
- protección asociada
- diferencial asociado

Resultados por circuito:

- Ib
- In elegida
- Iz corregida
- Sección por corriente, sección por caída de tensión y sección mínima
- **Sección final**
- ΔU en % del tramo y **ΔU acumulada** desde el tablero general
- Sección del PE
- Estado (OK, advertencia, error o "sin dato normativo")

Además:

- Se puede **forzar** una sección a mano. Si no cumple, la app lo avisa.
- **Balance de fases** en suministros trifásicos, por tablero, con sugerencia automática de reparto.
- **Alimentadores:** su carga es la demanda del seccional que alimentan. Esa demanda es la suma de sus circuitos multiplicada por el factor de simultaneidad del tablero.
- Cada resultado muestra **de dónde salió**: qué tabla y qué factor se usaron.

La metodología completa está en `03-CALCULO-UTE.md`.

---

## 3. Unifilar

- Se **genera automáticamente** a partir del tablero y los circuitos. No se dibuja a mano.
- La estructura es: acometida, luego general, luego diferenciales, luego térmicas, luego circuitos.
- Se genera **una hoja por tablero**, más un **esquema general de distribución**. Ese esquema muestra el árbol de tableros con sus alimentadores (protección, sección y longitud).
- Cuando una salida alimenta un seccional, se indica a qué hoja sigue. Cada seccional indica de qué tablero y de qué salida se alimenta.
- Usa simbología IEC 60617.
- Distingue existente, nuevo y a retirar, con su leyenda (ver la sección 0).
- Debajo de cada salida muestra: nombre, In y curva, sección y ΔU %.
- Incluye un cuadro de cargas al costado, con la potencia total y la demandada.
- Lleva un rótulo con proyecto, cliente, dirección, autor y fecha.
- Se exporta a **SVG**, **PDF** y **DXF**.

---

## 4. Planta (mini‑CAD 2D)

### Importar DXF
- Entidades: LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE, TEXT, MTEXT e INSERT (bloques).
- Respeta las capas.
- Detecta las unidades y permite corregir la escala.

### Dibujar
- Muro (línea con espesor), línea, polilínea, rectángulo, arco, texto y cota.

### Herramientas
- Zoom y pan.
- Capas: visibilidad y bloqueo.
- Snaps: extremo, punto medio, intersección, grilla y modo ortogonal.
- Selección por ventana.

### Símbolos eléctricos
- Tablero, toma, punto de luz, llave de luz (de 1 o 2 puntos y combinada) y caja de paso.

### Trazado
- Cada símbolo se asigna a un circuito.
- Cada símbolo de tablero se vincula a un tablero del proyecto. El alimentador se traza como cualquier circuito, desde el tablero de origen hasta el seccional.
- El recorrido de la canalización se dibuja como una polilínea asociada al circuito.
- La **longitud medida** alimenta el cálculo de caída de tensión, con un adicional configurable para bajadas y subidas.
- Cada circuito se ve en un color distinto.

### Exportar
- **DXF** con capas por circuito y por estado.
- **PDF** imprimible a escala.

---

## 5. Materiales (BOM) y documentos

- **Lista de materiales**, que cuenta solo lo nuevo (lo que se retira va en la lista de desmontaje; ver la sección 0), con:
  - Aparatos por tipo, polos, In y curva, desglosados por tablero y en total.
  - Metros de cable por sección y color, con un porcentaje de desperdicio configurable.
  - Terminales por tipo y sección.
  - Peines, borneras y gabinete.
- Se exporta a **CSV**.
- **Memoria de cálculo** en PDF: datos del suministro, tabla de circuitos con resultados, unifilar y advertencias.

## 6. Proyecto

- Al crear un proyecto se elige el tipo: obra nueva o reforma.
- Abrir y guardar archivos `.tablero`.
- Lista de proyectos recientes.
- Autoguardado en AppData.
- Datos del proyecto: nombre, cliente, dirección, autor y fecha.
- Datos del suministro: monofásico o trifásico, tensiones (por defecto las del RBT, 220/380 V a 50 Hz, configurables) y potencia contratada.

## Fuera de alcance de la v1

- Cálculo de cortocircuito y selectividad (queda para la v2).
- Precios y presupuestos (v2).
- Cálculo de iluminación.
- Media tensión.
- Colaboración multiusuario.

## Requisitos no funcionales

- Windows 10 y 11.
- Instalador de menos de 20 MB.
- Arranque en menos de 2 segundos.
- Funciona offline.
- Fluido con DXF de plantas de vivienda típicas.
