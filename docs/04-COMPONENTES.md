# 04 — Catálogo de componentes y geometría 3D

Los valores dimensionales son **típicos** (formato modular DIN 43880) y quedan editables en el catálogo. Más adelante se pueden agregar modelos de marcas concretas.

## Medidas base

- **Riel**: TS35 (35 × 7,5 mm).
- **Paso modular**: 18 mm por módulo. El ancho real de un aparato es de unos 17,5 mm.
- **Aparato modular típico**:
  - Alto ≈ 85–90 mm.
  - Profundidad ≈ 70–75 mm.
  - El frente que asoma por la tapa mide 45 mm de alto.
- **Gabinete**: altura de fila ≈ 125–150 mm según el fabricante. Se configura en el catálogo.

## Esquema de un ítem del catálogo (`src/data/catalogo/*.json`)

```json
{
  "id": "termica-1p",
  "tipo": "termica",
  "nombre": "Interruptor termomagnético 1P",
  "modulos": 1,
  "dimMm": { "ancho": 17.5, "alto": 85, "prof": 72, "altoFrente": 45 },
  "params": {
    "in":   { "tipo": "enum", "valores": [6, 10, 16, 20, 25, 32, 40, 50, 63], "defecto": 16 },
    "curva":{ "tipo": "enum", "valores": ["B", "C", "D"], "defecto": "C" },
    "icn":  { "tipo": "enum", "valores": [3000, 4500, 6000, 10000], "defecto": 4500 }
  },
  "bornes": [
    { "id": "1", "polo": "L", "lado": "superior", "posMm": [8.75, 80, 10], "seccionMaxMm2": 25 },
    { "id": "2", "polo": "L", "lado": "inferior", "posMm": [8.75, 5, 10],  "seccionMaxMm2": 25 }
  ],
  "aceptaPeine": true
}
```

### Cambios al esquema (Fase 2)

El catálogo real está en `src/data/catalogo/aparatos.json` y `gabinetes.json`, y se valida en `src/core/catalogo/cargar.ts`. Respecto del ejemplo de arriba:

- **Campos nuevos:**
  - `variante`: nombre corto ("1P", "2P"…).
  - `polos`: lista de `"L"` y `"N"`.
  - `seccionMaxBorneMm2`.
  - `colorPalanca`.
  - `dimMm.profHombro`: profundidad hasta los hombros, donde van los bornes.
- **Bornes:** si un ítem no los trae, se generan uno arriba y uno abajo por polo, sobre el hombro, a 7 mm del borde. Los impares van arriba y los pares abajo. Coordenadas: `[x desde el borde izquierdo, y desde la base, z desde el riel]`.
- **Parámetros:** cuatro tipos.
  - `enum`: lista fija.
  - `lista_norma`: In y curvas salen de `protecciones-normalizadas.json`. Mientras esa lista esté en null, se cargan a mano.
  - `numero` y `texto`: valor libre.
  - `defecto: null` = sin elegir. IΔn y tipo AC/A del diferencial arrancan sin elegir.
- **Módulos por variante:**
  - 1P+N: 2 módulos.
  - General/seccionador 2P y 4P: 2 y 4 módulos.
  - Diferencial 2P y 4P: 2 y 4 módulos.
- **Gabinete genérico:**
  - Altura de fila: 125 mm (extremo bajo del rango de arriba).
  - Márgenes, profundidades y separación del riel al fondo: valores de arranque para dibujar.
- **Rótulos del frente:** se dibujan con texturas de canvas y la fuente del sistema, no con `Text` de drei. `Text` descarga la tipografía de internet si no se le da un archivo local, y la app tiene que funcionar offline.

### Agregados de la Fase 3

- **Borneras de distribución 2P, 3P y 4P** (4 módulos):
  - Cada polo es una barra de cobre con 1 entrada (35 mm²) y 6 salidas (16 mm²), todas unidas entre sí.
  - Asignación de polos: 2P = L y N; 3P = L1, L2, L3; 4P = L1, L2, L3, N.
  - Aspecto (según la foto de referencia de Rodrigo): barras escalonadas, cada polo 12 mm más arriba y 6 mm más atrás, entre dos soportes negros, con tapa transparente. 63 mm de largo; alto 40, 52 y 64 mm; profundidad 38 a 44 mm. Una marca del color de su función en el soporte izquierdo.
  - Las barras de la mitad de abajo se cablean por abajo y las de arriba por arriba; el cable sale primero hacia adelante, por delante de las otras barras.
- **Borneras de neutro y de tierra** de 8 y 12 tornillos (4 y 6 módulos, 16 mm²), todos los tornillos unidos.
  - Aspecto (según las fotos de referencia): barra de bronce con los tornillos arriba, sobre una base aislante con soportes en los extremos. Base azul la de neutro, verde la de tierra. 62 y 92 mm de largo, 16 mm de alto, 28 mm de profundidad.
- **Montaje:** las borneras van en el riel o contra el fondo del gabinete, horizontales o verticales (campo `montajeFondo` del catálogo).
- Las medidas son de productos típicos, tomadas de fotos; se pueden editar en `aparatos.json`.
- **Conexiones internas en el catálogo:**
  - `pasos`: pares superior-inferior que une cada polo de un aparato de maniobra.
  - `puentes`: grupos de bornes unidos dentro de una bornera.
- **Peines** (`peines.json`): 1P, 2P, 3P y 3P+N, tipo pin u horquilla.
  - `polos` es la secuencia que se repite módulo a módulo; cada módulo se une al borne del aparato que tiene debajo.
  - Al arrastrarlo, el largo sugerido cubre la tira de aparatos seguidos que aceptan peine.
- **Paleta** (`colores.json`): colores de pantalla de los cables. Tiene un color de "sin dato" para lo que no tiene color definido.
- **Punteras** (`punteras.json`): tabla DIN 46228-4 de arriba, más 2 mm² (pedido de Rodrigo, color sin definir).
- **Secciones de cable** (`conductores.json`): 1,5 · 2 · 2,5 · 4 · 6 · 10 · 16 · 25 mm².

## Componentes de la v1

| Tipo | Variantes | Parámetros | Notas visuales |
|---|---|---|---|
| Termomagnética | 1P, 1P+N, 2P, 3P, 4P | In, curva, Icn | Palanca, ventana con "C16" impreso, bornes arriba y abajo por polo |
| Diferencial | 2P (2 módulos), 4P (4 módulos) | In, IΔn (30/300 mA), tipo AC/A | Botón de test "T", palanca |
| General / seccionador | 2P, 4P | In | Palanca más grande |
| Protector de tensión (sobre y subtensión) | 1P+N (2 módulos), 3P+N (4 módulos) | In, tensión máxima y mínima de corte, tiempo de reconexión | Sin palanca: pantalla con la tensión y luz verde. En serie: un borne arriba y uno abajo por polo; corta él (Fase 7, decidido por Rodrigo) |
| Protector contra sobretensiones transitorias (DPS) | 1P+N (2 módulos), 3P+N (4 módulos) | tipo 1, 2 o 1+2 (por defecto 2), In de descarga, Imax, Up, Uc | Cartuchos enchufables con ventanita verde. En derivación: fase y neutro arriba, un borne de tierra abajo |
| Peine de distribución | 1P, 2P, 3P, 3P+N; pin u horquilla | largo en módulos, sección equivalente | Barra con dientes que entran en los bornes superiores. Tapas de extremo |
| Bornera de distribución | 2P, 3P, 4P | corriente nominal; entradas y salidas por polo; sección máx de entrada y de salida; asignación de polos | Bloque modular sobre riel, con una barra por polo identificada por color y tapa transparente |
| Bornera de neutro | N° de tornillos | sección máx | Cuerpo azul, sobre riel o en soporte aislado |
| Bornera de tierra | N° de tornillos | sección máx | Verde‑amarillo, fijada al chasis |
| Bornera de paso | sección | — | Opcional |
| Conductor | 1,5 / 2,5 / 4 / 6 / 10 / 16 / 25 mm² | función, color | Tubo con diámetro según la sección y radio de curvatura visible |
| Terminal | puntera tubular preaislada (**por defecto**), ojal, horquilla, pin | sección | Puntera con collar de color según la sección |

**Protectores (Fase 7):**
- El protector de tensión pasa la corriente (tiene `pasos`, como un aparato de maniobra), pero **no** es la protección de un circuito: no tiene protección contra sobrecargas. Al buscar la protección de un circuito se saltea, y no se lo puede elegir como protección ni como salida de un alimentador (`TIPOS_PROTECCION`).
- El DPS no pasa la corriente: sus bornes de fase y neutro se cablean desde la salida de un aparato y el de tierra va a la bornera PE. Solo su borne de tierra impone la función PE. La revisión avisa si le queda un borne sin conectar.
- En el unifilar, el protector de tensión es un aparato más (PT1, PT2…), con el relé de tensión (recuadro con U). El DPS (DPS1…) cuelga del aparato que lo alimenta, como una columna con el descargador a tierra.
- Los valores de los parámetros son los típicos de catálogo; no son normativos.

**Terminales:** lo que Rodrigo llama "terminal TIFF" es la **puntera tubular preaislada** (ferrule). Es el terminal por defecto en todos los cables.

**Bornera de distribución:**
- La asignación de polos por defecto es configurable:
  - 2P: L y N.
  - 3P: L1, L2 y L3.
  - 4P: L1, L2, L3 y N.
- En el catálogo, cada polo declara sus bornes de entrada y de salida, más un campo `puentesInternos` con la lista de bornes que están unidos eléctricamente. `core/topologia` usa ese campo para armar el grafo.

## Colores de punteras preaisladas

Usar el esquema **DIN 46228‑4** por defecto. Es configurable, porque también existe el código francés. Los colores van en `src/data/catalogo/punteras.json`:

| mm² | 0,5 | 0,75 | 1 | 1,5 | 2,5 | 4 | 6 | 10 | 16 | 25 |
|---|---|---|---|---|---|---|---|---|---|---|
| Color | blanco | gris | rojo | negro | azul | gris | amarillo | rojo | azul | amarillo |

## Generación procedural (`features/tablero3d/geometria/`)

- Una función por `tipo` que arma la geometría a partir de `dimMm`, `modulos` y `params`:
  - Cuerpo con chaflanes.
  - Ventana frontal.
  - Palanca.
  - Texto de rating con `Text` de drei.
  - Marcas de los bornes.
- Los materiales se comparten y se cachean. Todo el plástico es blanco mate, salvo las palancas de color según el tipo.
- Hay que instanciar cuando haya muchas piezas iguales (dientes del peine, tornillos de las borneras).
- Los bornes son objetos *pickeables* invisibles que se resaltan con hover. Así se hace la conexión.
