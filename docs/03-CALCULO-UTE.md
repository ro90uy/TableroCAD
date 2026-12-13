# 03 — Cálculo de secciones (RBT de UTE)

> **Regla de oro:** los valores normativos **no se inventan ni se completan de memoria**. Todo número que dependa de la norma vive en `src/data/norma-ute/*.json`. Rodrigo los carga y valida contra el Reglamento de Baja Tensión de UTE. Si un valor está en `null`, el resultado es `"sin_dato"` y la UI lo muestra en ámbar.

## Fuentes en el RBT de UTE (para que Rodrigo cargue los datos)

- **Cap. II y su Anexo** (instalaciones interiores o receptoras): tensiones de referencia (220/380 V, 50 Hz) y la **Tabla I de corrientes admisibles** por sistema de instalación, con sus factores de corrección.
- **Cap. V** (agrupamiento de accesorios de protección y tableros).
- **Cap. VIII** (prescripciones generales de instalaciones interiores de vivienda).
- **Cap. XXIII** (puestas a tierra): conductores de protección.
- **Cap. IX** (ejecución de las instalaciones en vivienda): puntos en salto por protección. **Cap. XIX** (motores): conductores de un motor solo al 125 %. Leídos el 2026-12-13, con los 30 capítulos (ver `docs/06-NORMA-UTE-NOTAS.md`).
- Confirmar con UTE si hay alguna revisión del RBT más nueva que la edición de junio de 2001.

## Algoritmo por circuito (`core/calc`)

### 1. Potencia de cálculo

```
P = potenciaW × factorDemanda
```

### 2. Corriente de proyecto Ib

```
Monofásico: Ib = P / (U_FN × cosφ)
Trifásico:  Ib = P / (√3 × U_FF × cosφ)
```

### 3. Corriente nominal de la protección In

Es el menor valor de `protecciones-normalizadas.json` que cumpla `In ≥ Ib`. Si el usuario asignó una térmica con otra In, se usa esa y se valida.

### 4. Corriente admisible corregida Iz(S)

```
Iz(S) = Iz_tabla(método, aislación, conductoresCargados, S) × Ft(tempAmbiente, aislación) × Fa(agrupamiento, método)
```

Con el RBT cargado (Anexo II): métodos `conducto` (Tablas X y XI), `aire_unipolares` y `aire_multipolar` (Tablas VI y VII), base 25 °C. **`agrupamiento` es la cantidad de conductores cargados en el mismo conducto** (sin el PE ni el neutro de un trifásico con neutro): hasta 3 → 1; de 4 a 7 → 0,90; más de 7 → 0,70 (num. 5.1).

### 5. Sección por corriente

Es la menor S de la tabla que cumpla `In ≤ Iz(S)`. La condición completa de coordinación es `Ib ≤ In ≤ Iz`.

**Motor solo** (circuito de tipo `motor`, RBT cap. XIX 1.1.1, `motores.json`): los conductores tienen que admitir el 125 % de la corriente a plena carga, así que además se pide `Iz(S) ≥ 1,25 × Ib` (Ib de la potencia cargada, tomada como la de plena carga). Queda en la traza como "Iz mínima (motor)" y también se verifica en una sección forzada. Si el motor es monofásico (o entre fases) y la potencia cargada pasa de 5 HP (3,73 kW, con 1 HP = 745,7 W), hay una advertencia (`motor_monofasico_potencia`): el RBT autoriza motores monofásicos hasta 5 HP (num. 1); como la potencia cargada es la eléctrica, el aviso pide verificar la placa. Todavía no se aplica la regla de varios motores (num. 1.1.2: 125 % del mayor más los demás), porque la app no sabe qué cargas de un seccional son motores.

Además, verificar `I2 ≤ 1,45 × Iz`. Para térmicas según IEC 60898, `I2 = 1,45 × In`, así que alcanza con `In ≤ Iz`. El RBT (Anexo II num. 5) pide regular la protección contra sobrecargas a la corriente admisible del cable, o sea `In ≤ Iz`: se cargó como `k2 = 1` y `factorIz = 1`. Con fusible como única protección, `In ≤ 0,8 × Iz` (todavía no hay fusibles en el catálogo).

### 6. Caída de tensión

```
Monofásico: ΔU = 2 × L × Ib × (R × cosφ + X × senφ)
Trifásico:  ΔU = √3 × L × Ib × (R × cosφ + X × senφ)
R (Ω/m) = ρθ / S
ρθ = ρ20 × (1 + α × (θ − 20))
```

- Cobre: ρ20 = 0,017241 Ω·mm²/m y α = 0,00393 /°C.
- θ es la temperatura de servicio del conductor según la aislación. Sale del JSON.
- X se puede despreciar para S ≤ 16 mm². Para secciones mayores se usa el valor de `caida-tension.json` (por ejemplo, del orden de 0,08 mΩ/m; **verificar**).
- `ΔU% = ΔU / U × 100`, donde U es U_FN en monofásico y U_FF en trifásico.
- La sección por caída es la menor S que cumple `ΔU% ≤ límite(tipo de circuito)`.
- Calcular también la **caída acumulada** desde el tablero general. Es la suma de las ΔU % de los alimentadores en el camino, más la del propio circuito. Se compara con el límite total **por tipo de circuito** de `caida-tension.json` (`totalPorTipo`). Si el RBT fija límites por tramo y también uno total, hay que respetar los dos.
- RBT (Anexo II num. 8): **3 % alumbrado y 5 % otros usos, desde el origen de la instalación** (salida del ICP) hasta cualquier punto de utilización; sin límite por tramo; sin reactancia.
- **Línea general (Fase 4):** el circuito de tipo `linea_general` va del ICP al tablero general. Su carga es la demanda del general, la protege el ICP (`suministro.inIcpA`; si no está cargada, se usa la menor In normalizada ≥ Ib), no lleva PE (el conductor de protección sale del tablero general hacia adentro, cap. XXVI num. 2) y su caída es la de las barras del general. Su sección mínima es 6 mm² (num. 9, fila "líneas repartidoras y derivaciones individuales"; interpretación decidida por Rodrigo el 2026-12-12). Si el proyecto no la tiene, la caída de todos los circuitos queda "sin dato". Si la In del ICP es menor que la del interruptor general, se avisa el escalonamiento.

### 7. Sección mínima

La sección mínima por tipo de circuito sale de `secciones-minimas.json`. `"no_aplica"` = sin mínimo fijo: la sección sale solo de la corriente y la caída. Así va el **alimentador** (decisión de Rodrigo, 2026-12-12): su sección sale de la carga que va a llevar, que es la demanda del seccional con los seccionales que cuelgan de él.

### 8. Sección final

```
S = max(S_corriente, S_caída, S_mínima)
```

Si hay `seccionForzadaMm2`, se usa esa y se informa si no cumple.

### 9. Conductor de protección PE

Se calcula según `conductor-proteccion.json`. Como referencia, IEC 60364‑5‑54 establece:

- PE = S, si S ≤ 16 mm².
- PE = 16 mm², si 16 < S ≤ 35 mm².
- PE = S/2, si S > 35 mm².

Hay que confirmar contra el RBT: el Cap. XXIII solo da mínimos para la línea principal de tierra (16 mm²) y la de enlace (35 mm²). Por interpretación de su num. 4 y 10.1 b), decidida por Rodrigo, se cargó **PE = fase** (instalaciones chicas). Ver docs/06.

Desde la Fase 4 la regla tiene **alcance** (`conductor-proteccion.json`, `alcance`): destinos vivienda, comercio o industria, y potencia contratada de hasta 15 kW en 220 V (monofásico o IT de 230 V) o 20 kW en 380 V (trifásico de 400 V). Sin destino, sin potencia contratada o fuera del alcance, el PE es "sin dato".

### 10. Neutro

En monofásico, el neutro es igual a la fase. En trifásico, la regla sale del JSON (`conductor-neutro.json`). El RBT no trae una regla de neutro reducido (se revisaron los 30 capítulos): **Rodrigo decidió el 2026-12-13 que el neutro es igual a la fase en todas las secciones** (`igual_fase` hasta `sin_tope`). Es una decisión suya, no un valor del RBT; coincide con lo que el RBT pide para las lámparas de descarga (cap. XVII 1.4 a).

### 10 b. Puntos en salto por protección

`bocas-por-circuito.json` (RBT cap. IX num. 4): con una sola protección, hasta 5 puntos de luz y hasta 5 tomacorrientes. Se cuentan los símbolos de luz y de tomacorriente que el circuito tiene en la planta, en la vista del cálculo (sin lo que se retira). Si pasan el máximo, el circuito no cumple (`bocas_excedidas`; en un existente, "existente no conforme"). La app no sabe en qué ambiente está cada símbolo, así que no verifica los límites de baño y cocina (3 tomacorrientes) ni los calefactores en salto (3 kW).

### 10 c. Ductos

Los ductos (caños) llevan uno o más circuitos (`Proyecto.ductos`). Con `conductos.json` (RBT cap. IV num. 1.1, Tablas I a VI) se verifica cada uno, si tiene tipo de conducto:

- **Conductores:** los de todos sus circuitos: fases, neutro si lleva y el de protección (toda canalización lo lleva: cap. IX 2 d; la línea general no lleva PE), cada uno con su sección (si la regla del PE es "sin dato", con la de la fase).
- **Ocupación** (Tablas I a V, que ya consideran el 40 % de la sección interior): cada conductor ocupa 1/N del conducto, con N = los que entran de su sección en ese diámetro (si la sección no está en la tabla, la fila siguiente); la suma no puede pasar de 1. Con una sola sección da exactamente la tabla. Es una interpretación para secciones distintas, decidida por Rodrigo (2026-12-13).
- **Circuitos** (Tabla VI): 25 mm, 2; 32 mm, 3; 40 mm, 4; 50 mm, 5. En los diámetros que la tabla no nombra no se limita la cantidad de circuitos, solo la ocupación (Rodrigo, para los de menos de 25 mm; la misma interpretación arriba de 50 mm).
- **Resultado:** el diámetro mínimo de la tabla y, si el elegido no alcanza, `ducto_lleno` o `ducto_circuitos` (en un ducto existente, "existente no conforme"). Un diámetro que no está en la tabla se toma como el inmediato inferior.
- **Extremos:** el ducto que lleva la línea general tiene que ir del ICP al tablero general; el que lleva un alimentador, de su tablero al seccional (`ducto_extremos`).
- **Agrupamiento:** un circuito que pasa por ductos toma el agrupamiento del más lleno (conductores cargados de todos sus circuitos, num. 5.1), en vez del cargado a mano; si su método no es "dentro de conductos", aviso `metodo_ducto`.

No se aplican todavía la reducción por curvas (Tabla VIII: 32 mm, 20 %; 38 mm, 20 %; 50 mm, 25 %) ni el aumento por tramos de más de 10 m entre cajas.

### 11. Protección diferencial

Los tipos de circuito que exigen diferencial, y con qué IΔn, salen de `diferencial.json`. RBT: obligatorio siempre (cap. VI num. 4), de 30 mA en viviendas (cap. VIII num. 5 a). Desde la Fase 4 el IΔn depende del **destino** (`meta.destino`): vale solo en los destinos de `aplicaIdnEnDestinos`; en los demás es "no fijado" y sin destino elegido es "sin dato". La revisión avisa (`diferencial_poco_sensible`) si los diferenciales de arriba de un circuito son de más IΔn que la pedida.

## Alimentadores de tableros seccionales

1. **Carga del alimentador:** es la demanda del seccional que alimenta. Se calcula como `Σ P(circuitos del seccional, incluidos sus propios alimentadores aguas abajo) × factorSimultaneidad del tablero`. El factor lo carga el usuario y vale 1 por defecto.
2. **Orden de cálculo:** de abajo hacia arriba, empezando por los seccionales más alejados del general.
3. **Tipo de suministro:** monofásico o trifásico, según el seccional.
4. **Algoritmo:** el mismo de los pasos 2 a 10.
5. **Escalonamiento simple:** si la In de la protección del alimentador es menor que la In del interruptor general del seccional, se muestra una advertencia. La selectividad real (curvas y cortocircuito) queda para la v2.

## Balance de fases (trifásico)

Se hace por tablero.

1. Ordenar los circuitos monofásicos por potencia, de mayor a menor.
2. Asignar cada uno a la fase con menor carga acumulada.
3. Reportar el desbalance: `(max − min) / promedio × 100`.

Es una sugerencia. El usuario puede aceptarla (botón "Aplicar reparto sugerido": cambia las fases de los circuitos y de sus cables de salida) o ignorarla.

Fase 4:
- Un alimentador trifásico lleva a su tablero las **cargas por fase de su seccional** (× su factor de simultaneidad), en lugar de P/3 en cada fase.
- **Desequilibrio admitido** (`desequilibrio.json`, RBT cap. II num. 9 a, Tabla I): 20 % hasta 50 kW contratados, 15 % arriba. Se compara en cada tablero trifásico con la potencia contratada del suministro; si falta, es "sin dato". Si se supera, el tablero muestra una advertencia (`desequilibrio_excedido`) con lo que daría el reparto sugerido. El RBT no define la fórmula del porcentaje: se usa la de arriba, que Rodrigo confirmó (2026-12-12).

## Trazabilidad

Cada resultado devuelve un objeto con las reglas que se aplicaron. Por ejemplo:

```ts
{
  ib: 12.3, in: 16, iz: 21.5, seccion: 2.5, du_pct: 2.1, pe: 2.5, estado: 'ok',
  traza: [
    { regla: 'Iz_tabla', fuente: 'RBT Cap. II Anexo Tabla I', metodo: 'B1', valor: 24 },
    { regla: 'Ft', fuente: 'factores-temperatura.json', valor: 0.94 },
    ...
  ]
}
```

## Archivos JSON de norma (`src/data/norma-ute/`)

Todos llevan esta cabecera:

```json
{ "fuente": "RBT UTE, Cap. __, Tabla __", "edicion": "", "pendiente_verificar": true }
```

| Archivo | Contenido |
|---|---|
| `corrientes-admisibles.json` | `metodos[clave] = { descripcion, tablas: [ { aislacion, conductoresCargados, valores: { "1.5": null, "2.5": null, ... } } ] }`: una tabla por aislación y cantidad de conductores cargados dentro de cada método (Fase 1, ver abajo) |
| `factores-temperatura.json` | `porAislacion`: `{ "PVC": { "25": null, "30": null, ... }, "XLPE": { ... } }` |
| `factores-agrupamiento.json` | `porMetodo`: `{ "<método>": { "1": null, "2": null, ... } }` (también la fila de 1 circuito arranca en null) |
| `caida-tension.json` | `limitesPct.porTipo` y `limitesPct.totalDesdeGeneral`; `temperaturaServicioC` por aislación; `reactanciaMOhmPorM` por sección (X en mΩ/m; 0 donde se desprecia) |
| `secciones-minimas.json` | `porTipo`: mm² por tipo de circuito, o `"no_aplica"` si no hay mínimo fijo (alimentador) |
| `conductor-proteccion.json` | `tramos`: `[ { hastaMm2, regla } ]`, con regla `igual_fase`, `fija` (mm2) o `fraccion_fase` (factor); `alcance` opcional (Fase 4): `{ destinos, potenciaMaxKW: { "220", "380" } }` |
| `conductor-neutro.json` | **Nuevo en la Fase 1** (§10 decía "la regla sale del JSON" sin nombrar archivo): `trifasico.tramos`, mismo formato que el PE. Cargado el 2026-12-13: neutro igual a la fase (decisión de Rodrigo, no del RBT) |
| `diferencial.json` | `porTipo`: `{ requiere, idnMa }`; `aplicaIdnEnDestinos` (Fase 4): destinos donde vale el IΔn. Cargado del RBT (cap. VI num. 4): obligatorio en todos los tipos; `idnMa` = `"no_aplica"` porque el RBT no fija un IΔn por tipo (sale de R ≤ 50/IΔn en secos y 24/IΔn en húmedos). A verificar |
| `desequilibrio.json` | **Nuevo en la Fase 4**: `admitidoPctPorPotenciaKW`, filas por potencia contratada (kW, inclusive) con `sin_tope` al final |
| `motores.json` | **Nuevo (2026-12-13)**, RBT cap. XIX: `factorConductorMotorSolo` (1,25; ≥ 1) y `potenciaMaxMonofasicoHP` (5) |
| `bocas-por-circuito.json` | **Nuevo (2026-12-13)**, RBT cap. IX 4: `maximoPorProteccion: { luz, toma }` (5 y 5) |
| `conductos.json` | **Nuevo (2026-12-13)**, RBT cap. IV: `porTipo[tipo] = { tabla, diametros: [{ mm, texto }], conductores: { "<mm²>": [valor por diámetro] } }` (Tablas I a V) y `circuitosPorDiametroMm` (Tabla VI) |
| `colores-conductores.json` | Por función (RBT cap. II 3.2 i y Norma de Enlace 7.4.2 h, a verificar): `fases` R = L1 rojo, S = L2 blanco, T = L3 marrón; `neutro` azul claro (`celeste` en la paleta); `proteccion.PE` verde/amarillo, `PEN` null; `admitidosEnPE` (verde/amarillo y, transitoriamente, verde); `prohibidosEnFase` (`siempre` y `conNeutro`) para los colores elegidos a mano. En monofásico, la fase lleva el color de la fase de la red que toma el suministro (`suministro.fasesMonofasico`) |
| `protecciones-normalizadas.json` | `corrientesNominalesA` (lista creciente), `curvas` y `sobrecarga: { k2, factorIz }` para la condición de §5 |

### Reglas de carga y de búsqueda (Fase 1)

- **`null` = dato no cargado.** Un límite que el RBT no fija se carga como `"no_aplica"`, que es distinto de `null`.
- Las claves que empiezan con `_` son comentarios (`_nota`) y se ignoran.
- **Método de instalación:** `Circuito.metodoInstalacion` es la clave del método; la tabla se elige con `Circuito.aislacion` y `Circuito.conductoresCargados`. Si no existe, el resultado es "sin dato".
- **Secciones:** salen de las claves de la tabla de Iz del circuito y se buscan exactas.
- **Temperatura y agrupamiento** que no están en la tabla: se usa la fila siguiente más alta (más conservadora) y queda anotado en la traza. Si el valor supera la última fila, es "sin dato".
- **Condición I2 (§5):** se exige `In ≤ Iz` y, si `sobrecarga` está cargada, también `k2 × In ≤ factorIz × Iz`. Si falta `sobrecarga`, se elige igual por `In ≤ Iz`, pero el resultado queda "sin dato" porque no se pudo verificar I2.
- **PE con `fraccion_fase`:** el resultado se sube a la sección siguiente de la tabla.
- **Constantes del cobre** (ρ20 y α de §6): están en `src/core/calc/constantes.ts`, porque son físicas y no del RBT.

### Esquemas de tierra y datos del circuito (Fase 3)

- **Monofásico fase-neutro** (1 fase): U = U_FN.
- **Monofásico entre fases** (2 fases, como en IT): U = U_FF, la misma fórmula de Ib y de ΔU que el monofásico (factor 2), y sin neutro.
- **Trifásico** (3 fases): sin cambios. En IT el resultado no lleva neutro.
- **Validaciones del circuito:** en IT un circuito fase-neutro es un error de datos. Un circuito entre fases en un suministro monofásico que no es IT, también.
- **Datos vacíos:** un circuito creado desde una salida tiene sus datos eléctricos en null. Cada dato que falta aparece como "Falta: dato del circuito …" y el resultado queda "sin dato", igual que con un dato normativo.
- **Balance de fases:** un circuito entre fases suma la mitad de su potencia en cada una de sus dos fases, y la sugerencia no lo mueve.

### Resultado y estados (Fase 1)

- **Prioridad del estado:** error > sin dato > advertencia > ok. Los avisos listan todo lo que pasó, no solo lo más grave.
- **Errores de datos** (cos φ fuera de rango, fases inválidas, etc.): son errores siempre.
- **Errores de conformidad** (no cumple la norma): en un circuito **existente** bajan a advertencia, más el aviso "existente no conforme".
- **Sección forzada:** se usa y se verifica contra la corriente, la caída (de tramo y total) y la mínima. Además se informa la sección que daría el cálculo.
- **Alimentador:** su potencia es la demanda del seccional; se ignoran su `potenciaW` y su `factorDemanda`. Usa su propio cos φ y sus propias fases.
- **Protección asignada:** sale del modelo. En un alimentador es `alimentacion.dispositivoId`; en el resto, el aparato del que sale el cable "salida a circuito". Si hay una, se usa su In; si no, la menor In normalizada que sea ≥ Ib.
- **Balance de fases:** los circuitos trifásicos suman P/3 a cada fase. Un alimentador monofásico cuenta como un circuito monofásico de su tablero.
- **Longitud de planta:** mientras no haya trazado, es "sin dato". Cuando lo hay, se suma `config.margenLongitudPct`.
  - **Fase 6:** se mide en los trazados del circuito en la vista que se calcula (estado final), con `core/planta/longitud.ts`. Los trazados se unen en un grafo (puntos a menos de 2 cm son el mismo nodo; un extremo sobre un tramo de otro trazado es una derivación en T).
  - La longitud es el **recorrido más largo desde el símbolo del tablero del circuito** hasta el punto más lejano: toda la carga se supone al final, que es lo conservador. No es la suma de las derivaciones.
  - Sin el tablero en la planta, el recorrido más largo del trazado. Si hay tramos sueltos (que no se unen), se suman todos y la memoria lo dice.
  - Un circuito sin longitud cargada pasa solo a tomarla de la planta al dibujar su primer trazado. Una longitud cargada a mano se respeta; el panel de la planta ofrece "Usar la planta".

## Tests

- Los tests de `core/calc` usan **fixtures de prueba** en `tests/fixtures/norma-prueba/`, con valores ficticios marcados como tales. Para el cálculo nunca usan los JSON reales. La única excepción es un test que confirma que, con los JSON reales todavía en null, todo da "sin dato".
- Un test controla que ningún JSON real tenga valores cargados sin `fuente` (capítulo y tabla) y sin `edicion` completas.
- Casos mínimos:
  - Monofásico simple.
  - Trifásico.
  - Caso en que la caída de tensión domina.
  - Caso en que domina la sección mínima.
  - Sección forzada que no cumple.
  - Dato normativo faltante (`sin_dato`).
  - Balance de fases.
  - Seccional con alimentador: carga del alimentador, caída acumulada y advertencia de escalonamiento.

### Fase 4

- **Cables de salida:** si un cable de salida del tablero (fase, neutro o PE) es más fino que la sección que pide el cálculo, el circuito muestra una advertencia (`cable_salida_menor`).
- **Protección elegida desde la tabla:** cablea la salida desde los bornes de abajo del aparato (un cable por polo; en IT el polo N lleva la segunda fase), con la sección forzada o la que da el cálculo con esa protección.
- **Orden y número de los circuitos:** el del unifilar, de izquierda a derecha según el cableado (C1, C2…); los que no tienen protección van al final.
- Casos nuevos en `tests/calc/fase4.test.ts`.
