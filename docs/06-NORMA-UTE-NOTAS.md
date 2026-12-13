# Notas de la normativa UTE (lectura de `normas_ute/`)

Lectura de los PDF que dejó Rodrigo en `normas_ute/` (2026-12-12). Cada dato lleva
su fuente: documento, numeral y página. Lo que se pasó a `src/data/norma-ute/`
sigue con `"pendiente_verificar": true` hasta que Rodrigo lo confirme.

> Actualización (2026-12-12, tarde): Rodrigo sumó los capítulos III, V y XXIII y
> el **Anexo del Capítulo II**, que es donde están las tablas de corriente
> admisible, los factores, la caída de tensión y las secciones mínimas. Con eso
> se cargaron casi todos los JSON del cálculo (ver "RBT, Anexo del Capítulo II").
> Siguen en `null` la regla del PE, la del neutro reducido, las In normalizadas y
> la sección mínima de un alimentador (ver "Qué falta").

> Actualización (2026-12-13): Rodrigo pasó los capítulos que faltaban (IV, VII,
> IX a XIX, XXI, XXVII, XXVIII y XXIX). Con eso están **los 30 capítulos del RBT**.
> Los que mandó de nuevo (XXII, XXIII, XXIV y XXVI) son idénticos a los que ya
> estaban (mismo MD5). Lo nuevo está en "RBT, capítulos leídos el 2026-12-13".
> **La regla del neutro reducido y la regla general del PE no están en ninguno de los 30.**
> Rodrigo decidió (2026-12-13): **neutro igual a la fase** en trifásico, cargado en
> `conductor-neutro.json` como decisión suya, no del RBT.

## Documentos

| Archivo | Qué es | Para qué le sirve a TableroCAD |
|---|---|---|
| Capítulo 1 - TERMINOLOGÍA | RBT, cap. I (N.5, junio 2001) | Definiciones |
| Capítulo 2 - INSTALACIONES INTERIORES O RECEPTORAS | RBT, cap. II (N.5, junio 2001) | Colores, tensiones, desequilibrio, aislación |
| Capítulo 6 - PROTECCIONES CONTRA CONTACTOS DIRECTOS E INDIRECTOS | RBT, cap. VI | Diferenciales, puesta a tierra |
| REGLAMENTO DE BAJA TENSIÓN - Protecciones contra contactos… | Copia idéntica del cap. VI (mismo hash MD5) | — |
| Capítulo 20 - COMPENSACIÓN DE ENERGÍA REACTIVA | RBT, cap. XX | — |
| Capítulo 22 - INSTALACIONES AL AIRE LIBRE | RBT, cap. XXII | — |
| Capítulo 25 - SUMINISTROS COMPLEMENTARIOS | RBT, cap. XXV | — |
| Capítulo 26 - DISPOSICIONES EN LAS INSTALACIONES ELÉCTRICAS CON NEUTRO | RBT, cap. XXVI (N.5, junio 2001) | Esquemas de tierra |
| Capítulo 30 - INSTALACIONES PARA LA CARGA DE VEHÍCULOS ELÉCTRICOS | RBT, cap. XXX | — |
| Capítulo 2 - ANEXO (cálculo de secciones) | RBT, Anexo del cap. II (N.5, junio 2001), agregado después | Corriente admisible, factores, caída, secciones mínimas, cortocircuito |
| Capítulo 3 - SISTEMAS DE INSTALACIÓN DE CANALIZACIONES | RBT, cap. III, agregado después | Canalizaciones, bandejas, barras (Tabla III) |
| Capítulo 5 - AGRUPAMIENTO DE ACCESORIOS DE PROTECCIÓN - TABLEROS | RBT, cap. V, agregado después | Lo que tiene que tener un tablero |
| Capítulo 23 - PUESTAS A TIERRA | RBT, cap. XXIII, agregado después | Electrodos, secciones de tierra, resistencia |
| Capítulo 8 - PRESCRIPCIONES GENERALES DE INSTALACIONES INTERIORES DE VIVIENDA | RBT, cap. VIII, agregado después | Diferencial de 30 mA en viviendas, tablero general |
| Nueva version del Capitulo XXIV del Reglamento de Baja Tension | RBT, cap. XXIV (texto con fuente no extraíble: leído como imagen) | — |
| Norma de Instalaciones de Enlace de BT version agosto 2026 | Norma UTE de instalaciones de enlace | — |
| Actualizaciones de la Norma - Versión agosto 2026 respecto de 2024 | Cambios de la norma de enlace | — |
| NO-DIS-DI-0008-01 | Presentación de planos de instalación de enlace en BT | — |
| MA-DIS-DI-BT01-07 | Manual constructivo de líneas aéreas de BT con preensamblado | — |
| NORMA CABLEADO (MM-DIS-DI-0003/01) | Cableado de estaciones y subestaciones | — |
| PGR-TEL-1204-BNT | Bornera normalizada para telecontrol | — |
| ACOPLE | (texto convertido a curvas: leído como imagen) | — |
| Capítulo 4, 7, 9 a 19, 21, 27, 28 y 29 | RBT, agregados el 2026-12-13 (C-04 … C-29_1, copiados con nombre) | Motores (XIX) y puntos por protección (IX) en el cálculo; el resto, en las notas |

## RBT, Capítulo II: Instalaciones interiores o receptoras

- **Tensiones de UTE** (num. 2, pág. 1): sin neutro, 50 Hz, **220 V compuesta**; con neutro, 50 Hz, **380 V compuesta y 220 V fase-neutro**.
- **Colores de los conductores** (num. 3.2 i, pág. 3):

  | Conductor | Color |
  |---|---|
  | Fase R | Rojo (2) |
  | Fase S | Blanco (2) |
  | Fase T | Marrón (2) |
  | Neutro | Azul claro |
  | Protección | Bicolor verde/amarillo (1) |

  (1) Transitoriamente se admite el verde.
  (2) Estos colores se usan **hasta el tablero general del cliente**. En el resto de la instalación se pueden usar otros colores de la norma UNIT 965, salvo los de protección y neutro, y salvo verde, amarillo o azul (cuando hay neutro).
- **Aluminio** (num. 3.2 f, g): sección mínima = sección normalizada de cobre × 1,68. Para comando o protección, el conductor tiene que ser de cobre.
- **Terminales** (num. 4): los conductores cableados llevan terminal en toda conexión (se admiten los dispositivos incorporados al aparato). Uniones desmontables con elementos elásticos (arandela Belleville). Desde 300 mm², terminales adecuados. Estaño desaconsejado, prohibido arriba de 100 mm².
- **Líneas en paralelo** (num. 5): solo con secciones ≥ 70 mm² (≥ 35 mm² en aumentos o reformas, en paralelo con una existente igual).
- **Reparto de cargas** (num. 9, Tabla I): desequilibrio admitido **20 %** hasta 50 kW contratados; **15 %** más de 50 kW. Carga monofásica máxima: 5 kW (uso simultáneo) o 6,6 kW (comandada en secciones).
- **Separación y corte** (num. 10 y 11): toda instalación interior lleva, después del medidor, un interruptor limitador de carga, de **corte omnipolar**.
- **Aislación** (num. 13): resistencia de aislamiento > 1000 × U Ω, mínimo 250 000 Ω (por tramo de hasta 100 m).
- **Reformas** (num. 1): las instalaciones aprobadas antes se mantienen mientras no se modifiquen; en una reforma o ampliación se adaptan según el cap. XXIV, num. 9.4.

## RBT, Capítulo XXVI: Instalaciones con neutro (esquemas de tierra)

- Definiciones de TN-S, TN-C, TN-C-S, TT e IT (num. 1.1 a 1.3, con figuras 1A a 2B).
- **IT**: "se recomienda no distribuir el neutro" (num. 1.3).
- **Aplicación** (num. 1.4):
  - Red pública de 380 V: neutro a tierra; la instalación receptora alimentada directamente de ella es **TT**.
  - Con centro de transformación propio (media tensión): se puede elegir TT, IT o TN.
  - El suministro trifásico de **220 V de 3 hilos sin neutro es un esquema IT**.
- **Corte del neutro** (num. 1.5): el neutro se abre después que las fases y se cierra antes.
- **TN** (num. 1.8): la puesta a neutro **no está autorizada por UTE en su red de BT** (380 V). Si el neutro es de menor sección que las fases, lleva detección de sobrecorriente.
- **Sistema adoptado por UTE** (num. 2): **TT** para la instalación interior del cliente. Tierra de la instalación independiente, nunca unida al neutro. El conductor de protección sale del tablero general del cliente hacia adentro. **Siempre interruptor diferencial.**

## RBT, Capítulo XXIV: Firmas instaladoras autorizadas (N.5, enero 2010)

El PDF tiene el texto en una fuente que no se puede extraer; se leyó como imagen.

- **Categorías de técnicos** (num. 4, pág. 3-4): A sin límite; B sin límite de potencia, hasta 17,5 kV; C sin límite de potencia, en BT; **D hasta 50 kW en BT**; E hasta 20 kW solo en 230 V (sin nuevos ingresos). Num. 5: tabla de títulos por categoría (UTU/CETP "Técnico Instalador Electricista" = C; "Electricista Titulado", "Idóneo", "Operario calificado" = D, etc.).
- **Reformas** (num. 7.4, pág. 7-8): en unificaciones, divisiones, modificaciones y reformas, el reglamento rige **estrictamente para la parte a ejecutar y la directamente relacionada**. Lo existente puede seguir si reúne condiciones de seguridad: se verifican protecciones, puesta a tierra, aislación (fases, fases-tierra) y que no haya partes con tensión expuestas a contacto directo. Trámite directo (sin firma) para aumentos monofásicos hasta 7,4 kW y trifásicos hasta 8 kW, si la instalación ya estaba dimensionada.
- **Documentación técnica** (num. 8, pág. 8-11):
  - Planos en tamaños UNIT serie A, de A5 a A1. Escala 1:50 o mayor (1:100 si no entra, o distribución esquemática acotada). Firmados por la firma instaladora y el técnico.
  - Las letras, índices y valores de los planos se marcan también, legibles e indelebles, en tableros, canalizaciones, registros, etc.
  - **Esquema unifilar** (8.4): línea general, líneas principales y secundarias, canalizaciones (diámetro, material, emplazamiento), sección y material de los conductores, potencia transportada, tablero de medidores, tablero general y secundarios, y características de comando y protección.
  - **Planilla por tablero** (8.4 a): tensión; sistema (monofásico, trifásico de 3 o 4 hilos); y por circuito: número, receptores, potencia, tipo de receptor (inductivo, resistivo, capacitivo), protección contra cortocircuito (fusible o termomagnética, In y poder de corte), conductor incluido el de protección (material, sección, aislación, longitud aproximada), comando (manual o automático), elemento de arranque si corresponde, y conducto (material, emplazamiento, dimensiones).
  - **Diseño de tableros** (8.4 b): vista frontal, cortes y perfiles del tablero principal **a escala 1:10**, con materiales, ensayos y esfuerzos calculados cuando corresponda (barras desnudas). En tableros prefabricados, del catálogo del fabricante.
  - **Sistema de puesta a tierra**: plano a escala con electrodos, barras colectoras, líneas de enlace, tipo y material de electrodos, secciones y material de los conductores, y **valor de la resistencia de puesta a tierra** verificando que no se superen las tensiones de contacto (y de paso) admitidas.
  - **Proyecto**: unifilar + datos técnicos + puesta a tierra + plantas con entrada, medidores, ICP, tableros, elementos fijos, circuitos, recorrido de canalizaciones (acometida, línea general, principales y secundarias) y destino de los ambientes. Todo tiene que coincidir con el unifilar.
- **Obligaciones** (num. 9, pág. 11):
  - Toda instalación trifásica nueva, aumento o reforma debe prever el pasaje a las nuevas tensiones de UTE (**400 V** y 22 kV).
  - **Potencia mínima de dimensionado: 7,4 kW monofásica, 12 kW trifásica** (salvo quioscos, garitas, viviendas modestas con menos de 3,7 kW).
  - Certificado de potencia instalada (Anexo 4) para solicitudes de 10 kW o más en ciertos casos: la potencia instalada no puede ser menor al 70 % de la solicitada.
- **Anexo 1** (pág. 16): tensiones de BT en la solicitud: **230 V (MON), 400 V (TRIF), 230 V (TRIF)**.
- **Anexo 2, certificado de ensayos y medidas** (pág. 17-18): resistencia de puesta a tierra (método, instrumento, resultado en Ω); **aislación con 500 Vcc, ≥ 0,5 MΩ** (1000 Vcc arriba de 500 V) entre fases, fase-neutro, fase-PE y neutro-PE; continuidad de conductores (incluidos N y PE); identificación de circuitos; con tensión, tensiones y prueba del diferencial con una resistencia de 2,5 kΩ y 25 W en tres circuitos.
- **Anexo 5, documentación técnica** (pág. 21): según destino y potencia; viviendas modestas ≤ 2,3 kW: unifilar y puesta a tierra (categoría D); residenciales, comerciales, industriales: proyecto (3,7 ≤ P < 10 y 10 ≤ P ≤ 20: D; 20 < P ≤ 50: D; P > 50: C); sanitarios y riesgo de incendio o explosión: categoría A.
- **Anexo 6**: documento de asunción de responsabilidad (solicitud, reformas, rehabilitación, modificación de potencia).

## RBT, Capítulo VI: Protecciones contra contactos directos e indirectos (N.5, junio 2001)

- **Contacto directo** (num. 2): alejamiento (zona alcanzable 2,50 m arriba, 1,00 m al costado y abajo, fig. 1), obstáculos, o recubrimiento que limite la corriente a 1 mA (cuerpo humano = 2500 Ω).
- **Contacto indirecto** (num. 3): hasta 50 V en locales secos o 24 V en húmedos no hace falta protección. Arriba de 220 V a tierra siempre hace falta.
- **Clase B, puesta a tierra + diferencial** (num. 3.2.2, pág. 12):
  - Sensibilidad según la resistencia de tierra de las masas: **R ≤ 50 / IΔn** en locales secos; **R ≤ 24 / IΔn** en húmedos o mojados (R en Ω, IΔn en A).
  - Alta sensibilidad ≈ 30 mA: se puede usar en instalaciones existentes sin conductor de protección.
  - En instalaciones grandes, diferenciales en cascada para selectividad.
  - **IT**: para que el diferencial actúe, hace falta un **neutro artificial**: condensadores de cada fase a un punto común, a un electrodo de **Rt ≤ 5 Ω**, independiente de la tierra de la instalación y a **10 m como mínimo** (fig. 3). Capacidades orientativas: 30 mA → 1 µF (secos, 50 V) o 2 µF (húmedos, 24 V); 300 mA → 10 µF o 20 µF.
  - Siempre hay que verificar la actuación del diferencial antes de terminar (Anexo 2 del cap. XXIV).
- **Puesta a neutro (TN)** (num. 3.2.4): **no es el sistema adoptado por UTE en BT**. (Figuras 4 y 5: esquemas con su simbología.)
- **Sistema adoptado por UTE** (num. 4, pág. 20-21, fig. 6):
  - **TT**. La tierra de la instalación es independiente y **no se une al neutro en ningún punto**.
  - El conductor de protección sale del tablero general hacia adentro.
  - **En todos los casos, interruptor diferencial obligatorio**, de sensibilidad adecuada, que proteja toda fuga a tierra.
  - **Prohibido** usar la cañería de agua (OSE) o de gas como electrodo de tierra.
- **Figura 6** (pág. 22): esquema TT de UTE con referencias que sirven de simbología para el unifilar de la Fase 4:
  - Partes: acometida general, línea repartidora, derivación individual, instalación interior, caja general de protección, puesta a tierra, interruptor automático, cortacircuitos, envolvente.
  - Trazos: conductor de fase (continuo), neutro (trazos largos), protección (trazos cortos).
  - Símbolos: puente de neutro, borne, cortacircuito fusible, interruptor (polo sin proteger y polo protegido) y detección de corriente diferencial.

## RBT, Capítulo XXVI: figuras de disposiciones de comando y protección (pág. 8-13)

Tablas con los esquemas admitidos en el origen de cada circuito. Sirven para el unifilar (Fase 4) y para validar qué aparato va en cada circuito:
- **Monofásicos con protección unipolar** (1a a 1f): disyuntor bipolar con 1 polo protegido (= térmica 1P+N); fusible o disyuntor unipolar en la fase con seccionamiento en el neutro; seccionador bipolar con fusible; disyuntor bipolar desconectable.
- **Monofásicos con protección bipolar** (2a a 2f): disyuntor bipolar con 2 polos protegidos; fusibles con seccionador; etc.
- **Monofásicos con protección diferencial** (3a, 3b): disyuntor bipolar (1 polo protegido) con detección de corriente diferencial; fusible en la fase con interruptor bipolar diferencial.
- **Trifásicos con neutro, sin detección de sobrecorriente en el neutro** (4a a 4f, 5a a 5e): tetrapolar con 3 polos protegidos; tripolar + seccionador tetrapolar; 3 unipolares + seccionador tetrapolar; tetrapolar con 4 polos protegidos; etc.
- **Trifásicos con neutro y protección diferencial** (6a a 6d): tetrapolar con 3 polos protegidos y detección diferencial; tripolar + interruptor tetrapolar diferencial; fusibles + interruptor tetrapolar diferencial; 3 unipolares + interruptor tetrapolar diferencial.

## RBT, Capítulo I: Terminología

- **Alta sensibilidad** (def. 7): interruptor diferencial con IΔn **≤ 30 mA**.
- **Circuito** (def. 20): conjunto de materiales de distintas fases o polaridades, alimentados por la misma fuente y **protegidos contra sobrecorrientes por el mismo o los mismos dispositivos**. (Coincide con el modelo: un circuito = una salida protegida.)
- **Corte omnipolar** (def. 41): corte de todos los conductores activos; simultáneo o no (el neutro conecta antes y desconecta después).
- **Tensión nominal** (def. 78): en trifásico, la tensión compuesta. **Tensión respecto a tierra** (def. 74): con neutro aislado (IT), la nominal; con neutro a tierra, la simple.
- **Tensión de contacto** (def. 75): con 2500 Ω mano-pie. **Suelo no conductor** (def. 72): ≥ 50 000 Ω.
- Clases de aislación de los receptores 0, 0I, I, II, III (def. 1).

## RBT, Capítulo XX: Compensación de energía reactiva

- Trifásicos con 10 kW o más contratados: UTE mide reactiva; nivel previsto **cos φ = 0,92** inductivo; corte posible con cos φ medio < 0,60.
- Todo lo que alimenta un condensador (conductores, barras, interruptores, fusibles) se dimensiona para **1,35 × In del condensador**.
- BT: hasta 15 kvar, interruptor manual + fusibles al **200 %** de In; más de 15 kvar, interruptor automático de **10 kA** mínimo al **150 %**. Descarga a 75 V en 3 min (hasta 660 V).

## RBT, Capítulo XXII: Instalaciones al aire libre

- Grados de protección por código UNIT-IEC 614 (Anexo A). Establecimientos agropecuarios: con más de 8 kW de explotación, instalación independiente de la vivienda; sistema MRT (8,66 kV / 0,220 kV); diferencial de sensibilidad adecuada.
- Vallas electrificadas: alimentación ≤ 220 V; interruptor automático de **3 A** junto al control y fusibles bipolares de **1 A**.

## RBT, Capítulo XXV: Suministros complementarios

- Socorro ~15 %, reserva ~50 %, duplicado 100 % de la potencia contratada. Grupos electrógenos: nunca en paralelo con UTE sin autorización; conmutación con **seccionador tetrapolar en carga** (corta 3 fases y neutro) en 380 V. Proyecto por técnico A o B.
- Idea para una fase futura: aparato "conmutador / transferencia" en el catálogo.

## Norma de Instalaciones de Enlace de BT (NO-DYC-RE-0001/03, vigencia 2026-08-13)

Lo que va desde la red de UTE hasta el ICP. El ICP es el límite entre la instalación de enlace (de UTE) y la instalación interior (la que diseña TableroCAD).

- **Componentes** (num. 3.1): CGP o CD, acometida, regleta de distribución, transformadores de corriente, gabinete de medida, **ICP (Interruptor de Control de Potencia)**, **PDIE** (protección diferencial de la instalación de enlace, solo cuando UTE lo disponga; si va aguas abajo del ICP pasa a ser el límite), equipos de comunicación. **La línea general** (puesto de medida → unidad de consumo) **es parte de la instalación interior**.
- **Tipos de suministro** (num. 5.1):
  - **IT, trifásico con neutro aislado: monofásico 230 V y trifásico 230 V.**
  - **TT, trifásico con neutro a tierra y distribuido: monofásico 230 V y trifásico 400 V.**
  - Red aérea o subterránea; individual o centralizado; medida directa o indirecta.
- **Potencia** (num. 5.2): monofásico hasta **11,5 kW**; más, trifásico (también trifásico de 6, 8 y 10 kW). Rural MRT: monofásico 14,5 y 25 kW. **Más de 100 A (40 kW en 230 V o 70 kW en 400 V): medida indirecta.**
- **Tabla 1, potencias normalizadas a contratar (kW, fp = 1)**: monofásico 230 V: 1,4 (2) - 2,0 (3) - 2,5 (3) - 3,0 (3) - 3,5 - 4,0 - 4,5 - 5,0 - 5,5 - 6,0 - 6,5 - 7,0 - 7,5 - 8,0 - 8,5 - 9,0 - 9,5 - 10,0 - 10,5 - 11,0 - 11,5 - 14,5 (4) - 25,0 (4). Trifásico 230 V y 400 V: 6 - 8 - 10 - 12 - 15 - 20 - 25 - 30 - 35 - 40. Arriba de 40 kW, cualquier valor en kW enteros. (2) refugios, cabinas, cámaras; (3) servicios generales de hasta 3 plantas, kioscos; (4) rural MRT.
- La potencia se limita con el contactor del medidor o, si no, con el ICP; el ICP limita al menos la carga máxima de la instalación de enlace. Si hay tolerancia sobre la potencia contratada, se considera en la sección de los conductores.
- **Colores de cables y barras** (num. 6.1 y 7.4.2 h): N azul claro; R rojo; S blanco; T marrón; protección verde-amarillo (o solo verde). **Monofásico: la fase es "rojo, blanco o marrón, según sea la fase R, S o T que se tome".** Trifásico: rojo, blanco y marrón.
- **Barras generales** (7.4.1.1 b): cobre estañado, sección según la **tabla de capacidades del Capítulo III del RBT** (no está en la carpeta). Separación mínima entre partes con tensión 20 mm; disposición escalonada; **neutro arriba y luego R, S, T de arriba hacia abajo (o de izquierda a derecha)**; barras pintadas con los colores de arriba; cortocircuito 20 kA eficaces durante 1 s.
- **Barra de protección** (7.4.1.6 a): verde con franja amarilla y símbolo de tierra; un borne de 16 a 50 mm² para la línea principal de tierra y bornes de 6 a 16 mm² por unidad. **Borneras de salida** en riel DIN 46277/3, de 6 a 25 mm².
- **Derivaciones individuales** (7.4.2 g): cobre aislado en PVC (UNIT-IEC 227/228) de **6 mm² mínimo**, salvo que la carga o la caída de tensión pidan más.
- **Gabinete para ICP** (6.1.1.4, 7.4.1.3): riel DIN 46277/3; **bipolar en monofásico, tetrapolar en trifásico**; espacio mínimo por ICP 160 × 100 × 53 mm. Altura: parte inferior ≥ 0,30 m, comandos ≤ 2,00 m. A 15 m como máximo del gabinete de medida y siempre aguas arriba del tablero general; nunca en baños ni cocinas.
- Gabinetes de medida (Tabla 2), nichos de CGP (Tabla 3), medida indirecta (Tabla 4), tablero para agrupamiento (2 a 4 monofásicos en red de 230 V o 2 a 6 en 400/230 V, hasta 65 A = corriente admisible del conductor de 16 mm²).
- **Convivencia de puntos de alimentación** (4.1 b.4): en cambios de tensión o potencia, rotular cada suministro con su tensión (230 V o 400 V) y los sectores que controla.
- Para la Fase 4 o la 7: el unifilar podría arrancar en el ICP (o la PDIE), con la línea general hasta el tablero general.

## RBT, Capítulo XXX: Carga de vehículos eléctricos (febrero 2022)

- Circuito de carga exclusivo. **Caída de tensión máxima: 5 % desde el origen de la instalación interior hasta el punto de carga** (num. 9.1). Es el único límite de caída de tensión que aparece en estos PDF, y es solo para circuitos de carga de VE.
- Conductores activos y de protección de cobre: **2 mm² mínimo**; aislación 450/750 V (AC).
- Cada punto de conexión: termomagnética propia (curva C o D; se sugiere general curva D e individuales curva C) y diferencial **≤ 30 mA** de **corte omnipolar**: tipo A en modos 1, 2 y 4; en modo 3, **tipo B** o tipo A/F con detector RDC-DD (IEC 62955, 6 mA DC).
- Modos de carga 1 a 4 (modo 1: hasta 16 A, 250 V; modo 2: 32 A monofásico o trifásico), casos de conexión A, B y C, esquemas en el num. 15.
- Remite al **Capítulo V** (Agrupamiento de accesorios de protección, tableros) y al **Capítulo XXIII** (Puestas a tierra), que no están en la carpeta.
- Idea para una fase futura: tipo de circuito "carga de VE", con estas reglas.

## Otros documentos de la carpeta

- **Actualizaciones de la Norma (2026 respecto de 2024)**: presentación de los cambios de la Norma de Enlace. Comparan, con figuras, la versión vigente y la propuesta: gabinetes de medida, tableros de centralización y para agrupamiento a escala, PDIE opcional, medidor de balance opcional y convivencia temporal de puntos de alimentación. Lo vigente ya está en la norma de 2026.
- **NO-DIS-DI-0008-01, presentación de planos de enlace en BT (2021)**: planos en PDF o DWG. **Rótulo** en el ángulo inferior derecho con fecha actualizada, número de trámite, departamento y localidad, firma instaladora, técnico, tipo de plano (ubicación, vista de frente, corte, planta, detalles) y dirección. Opcionales: nombre del proyecto, número de plano (m/n) y escala. Todas las dimensiones acotadas con su unidad. Si hay barras: material, colores, dimensiones, neutro identificado y separación. Frase "El puesto de medida cumple con la normativa respectiva vigente de UTE". Ejemplos de nichos de CGP (pág. 9-11).
- **MA-DIS-DI-BT01-07**: manual constructivo de líneas aéreas de BT con preensamblado (gálibos, cruces, apoyos, fundaciones). Es la red de UTE; no aplica al diseño de tableros.
- **NORMA CABLEADO (MM-DIS-DI-0003/01)** y **PGR-TEL-1204-BNT**: cableado y bornera de telecontrol de estaciones y subestaciones de UTE. No aplican a instalaciones interiores, pero traen dos ideas útiles: cada conductor identificado en sus dos extremos con una etiqueta **ORIGEN/DESTINO** (borne propio / tablero.celda.tramo.sector.borne del otro extremo) y secciones mínimas por función en circuitos auxiliares (comandos 1,5 mm², tensiones 2,5 mm², corrientes 4 mm²).
- **ACOPLE**: juego de 8 planos de UTE de una celda de acople ("Celdas modulares"): índice, comandos, señales locales y a telecontrol, alimentaciones CC y AC, y **mapa de borneras**. Texto convertido a curvas (se leyó como imagen). Sirve de referencia de formato: marco con grilla A-D / 1-8, rótulo UTE (proyecto, contenido, fecha, técnico, dibujante, localidad, número de plano, escala, archivo) y etiquetas de cable tipo "2/C.AD.FC".

## Respuestas a las preguntas abiertas de la Fase 3

1. **Colores de N trifásico, PE y PEN**: N azul claro (celeste), PE verde/amarillo (transitoriamente verde). PEN no tiene color en el RBT: UTE no autoriza TN en su red de BT. La puntera de 2 mm² sigue sin color: es de la DIN 46228, no del RBT.
2. **Monofásico IT, rojo y negro**: la norma no usa negro. Cada fase lleva su color (R rojo, S blanco, T marrón), también en el monofásico: "según sea la fase R, S o T que se tome". Un monofásico IT entre R y S va rojo y blanco.
3. **Tensiones por defecto en IT**: sí. La Norma de Enlace (2026) define IT 230 V (monofásico y trifásico) y TT 230 V monofásico / 400 V trifásico. Los proyectos nuevos arrancan así, y al cambiar a IT o salir de IT las tensiones se ajustan solas si eran las de UTE.
4. **Diferencial según el esquema**: no hace falta reestructurar `diferencial.json`. El RBT lo exige en todos los casos (TT, el sistema de UTE, y también IT, donde pide neutro artificial). No depende del esquema ni fija IΔn por tipo de circuito.

**Ojo, colores trifásicos**: el valor por defecto de Rodrigo (R negro, S marrón, T rojo) no coincide con el RBT (R rojo, S blanco, T marrón). Se cargó el del RBT. Después del tablero general, el RBT admite otros colores de la UNIT 965 para las fases, salvo verde, amarillo, verde/amarillo y, con neutro, azul.

## Qué cambió en TableroCAD

- `colores-conductores.json` y `diferencial.json` cargados con su fuente (ver el LEEME de la norma).
- Esquema **v6**: `suministro.fasesMonofasico` (migración v5→v6: R, o R y S en IT, como funcionaba antes). En proyectos nuevos, la fase S (blanco, el color que había elegido Rodrigo), o R y S en IT. Se elige en el panel del suministro y, al cambiarla, los cables y circuitos pasan a la fase nueva.
- Tensiones por defecto de UTE: 230/400 V (TT), 230 V entre fases (IT).
- Esquemas de tierra con la aclaración de UTE: TT, el de la red con neutro; IT, la red de 230 V sin neutro; TN, solo con transformador propio.
- Validación **color_no_admitido** para los colores elegidos a mano: neutro que no sea azul claro, PE que no sea verde/amarillo (o verde), fase verde, amarilla, verde/amarilla o, con neutro, azul.

## RBT, Anexo del Capítulo II: cálculo de secciones (N.5, junio 2001)

Es donde el Cap. III y la Norma de Enlace mandan a buscar la "tabla de capacidades". Se leyó entero; las tablas que se cargaron se verificaron fila por fila contra la capa de texto del PDF.

- **Criterio** (num. 1): la sección es la mayor de cuatro: corriente admisible, caída de tensión, resistencia mecánica y cortocircuito.
- **Corriente admisible** (num. 1.1): servicio permanente, **temperatura ambiente 25 °C**, conductores UNIT-IEC 227 (hasta 750 V). Canalizaciones movibles: −20 %. Dos grupos: "al aire libre" (grapeados, en huecos, bandeja perforada, fiador o aisladores) y "dentro de conductos".
  - Tabla I preensamblado; II agrupamiento y III temperatura de preensamblado; IV aéreo no trenzado (aluminio = cobre × 1,68); **V temperatura máxima del conductor: PVC 70 °C, goma butílica 85, EPR 90, XLPE 90, papel 80**.
  - **Tablas VI (PVC) y VII (XLPE): cobre al aire bajo techo**, columnas 2 unipolar, 3 unipolar, 1 bipolar, 1 tri/tetrapolar. **Posible errata**: Tabla VI, 150 mm² tri/tetrapolar = 228 A (120 mm² = 293 A).
  - VIII y IX: aluminio al aire. **Tablas X (PVC) y XI (XLPE): cobre dentro de conductos**, 2 y 3 conductores por circuito, de 0,75 a 400 mm². XII y XIII: aluminio en conductos.
  - **Tabla XIV: factor por temperatura ambiente** (PVC hasta 60 °C, XLPE hasta 80 °C). Al sol, además × 0,9.
  - **Num. 5.1, agrupamiento en conducto**: con más de 3 conductores cargados en un caño, de 4 a 7 × 0,90 y más de 7 × 0,70. No se cuentan el PE ni el neutro de un trifásico con neutro.
  - Tablas XV y XVI: cables armados enterrados (25 °C de terreno, 1 °C·m/W, 50 cm), con factores al aire, en caños (× 0,9), en zanja y por temperatura del terreno.
- **Protección** (num. 5): la protección contra sobrecargas se regula a la corriente admisible del cable (In ≤ Iz). Si la única protección es un fusible, su calibre es el 80 % de Iz.
- **Cortocircuito** (num. 7): Icc = 0,34 · S / √t · √(log((234 + Tf)/(234 + Ti))) (Icc en kA, S en mm², t en s). Tf: PVC 160 °C, XLPE 250 °C (160 °C si hay empalmes soldados con estaño), papel 145 °C. Aluminio: −45 % de tiempo. Tabla A: Icc en bornes de transformadores (220 y 380 V). **El poder de corte del automático tiene que ser el inmediato superior a la Icc del punto.**
- **Caída de tensión** (num. 8): **3 % alumbrado y 5 % otros usos**, entre el origen de la instalación y cualquier punto de utilización. S = 2LW/(K·e·V) monofásico y LW/(K·e·V) trifásico, sin reactancia (válido para baja reactancia: conductos, superplástico, armados). K del cobre 56,9 a 25 °C; por capacidad térmica, 48,4 (PVC, 70 °C) y 45,5 (XLPE, 90 °C).
- **Secciones mínimas por resistencia mecánica** (num. 9): líneas repartidoras 6; derivaciones individuales 6; derivaciones para alumbrado 0,75; otros usos (excepto alumbrado) 1; un solo tomacorriente 1; tomacorrientes en salto 1,5; superplástico de cobre en muros 1 (aluminio 2,5); suspendido de cobre 2 (aluminio 6); líneas aéreas de cobre hasta 15 m de vano 6; cables armados 1,5 (mm²).
- **Nuevas tensiones** (num. 10): prever el pasaje a 380 V y 22 kV (ver Norma de Enlace 2026: 400 V); ICP tetrapolar monobloc en trifásico; diferencial en todos los tableros generales; más de 45 kW, medida indirecta.

### Cómo quedó cargado

| JSON | Qué tiene | Fuente |
|---|---|---|
| `corrientes-admisibles.json` | Métodos `conducto` (Tablas X y XI), `aire_unipolares` y `aire_multipolar` (Tablas VI y VII), cobre, PVC y XLPE, 2 y 3 conductores cargados | Anexo II num. 4 y 5 |
| `factores-temperatura.json` | Tabla XIV (PVC = V, XLPE = R) | Anexo II num. 3.3.2 |
| `factores-agrupamiento.json` | Por **conductores cargados en el mismo conducto**: conducto hasta 3 → 1; hasta 7 → 0,90; más → 0,70. Al aire, solo el caso base | Anexo II num. 5.1 |
| `caida-tension.json` | Total desde el origen: alumbrado 3 %, otros 5 % (alimentador: se controla en sus circuitos); sin límite por tramo; temperatura de servicio PVC 70 °C y XLPE 90 °C; reactancia 0 | Anexo II num. 8 y Tabla V |
| `secciones-minimas.json` | Alumbrado 0,75; tomacorrientes 1,5 (en salto); uso específico, motor y otro 1; alimentador `null` | Anexo II num. 9 |
| `protecciones-normalizadas.json` | Sobrecarga In ≤ Iz (k2 = 1, factor 1). In 6, 10, 16, 20, 25, 32, 40, 50 y 63 A y curvas B, C y D: **IEC 60898-1, no RBT** (decisión de Rodrigo, 2026-12-12) | Anexo II num. 5; IEC 60898-1 |

Cambios de código que hicieron falta:
- El agrupamiento de un circuito ahora es la **cantidad de conductores cargados en el mismo conducto** (antes, circuitos).
- El límite total de caída es **por tipo de circuito** (`totalPorTipo`; antes, uno solo).
- Una fila abierta (`sin_tope`) para "más de 7 conductores".

Caso de control (test): alumbrado de 2000 W en 230 V, 20 m en conducto, PVC, térmica de 10 A → 0,75 mm² alcanza por corriente, pero por caída hace falta 1,5 mm² (2,08 %).

## RBT, Capítulo III: Sistemas de instalación de canalizaciones (N.5, junio 2001)

No trae la tabla de corriente admisible de cables: remite al **Anexo del Cap. II** (Tablas VI a XIII).
- Bajo techo, locales secos: sobre aisladores, en conductos, fijados a paredes, preensamblado, canalizaciones prefabricadas, bandejas, barras en ductos, subterráneos.
- **Conductos** (num. 2): de 16 mm (5/8") para alumbrado y tomacorrientes; de 19 mm (3/4") como mínimo para la cocina. Todos los conductores de una línea en el mismo caño. Cada derivación con su protección, salvo:
  - hasta 5 derivaciones de alumbrado, o hasta 5 tomacorrientes monofásicos, sobre una protección, en la misma planta, en caño embutido de 16 mm o más;
  - en industria, hasta 3 de alumbrado o 5 tomacorrientes (15 A en total) "en salto".
- Hasta 5 circuitos por caño, del mismo tablero y la misma tensión. **Ocupación máxima del caño: 40 % de la sección interior.**
- Superplástico (UNIT-IEC 227-4): hasta 60 °C ambiente; protegido hasta 2 m de altura; radio de curvatura (tabla del num. 3.1) de 4 a 15 veces el diámetro según la sección.
- Cables armados: grapas cada 0,50 m (horizontal) o 0,80 m (vertical); radio 15 diámetros; tierra de la armadura con cobre estañado de 6 mm² como mínimo. Toda caja de cable armado, desde el tablero general, identificada.
- **Bandejas** (num. 6): una sola capa. Corriente de las Tablas VI a IX (perforada o escalera) y X a XIII (fondo continuo), con los coeficientes de las **Tablas I (por circuitos trifásicos y bandejas) y II (por cables y bandejas)**. Bandejas metálicas a tierra cada 50 m.
- **Barras desnudas** (num. 7): **Tabla III, corriente admisible en barras** de cobre y aluminio, pintadas o no, de 1 a 4 pletinas (de 12×2 a 100×10 mm), a 30-35 °C ambiente y 30 °C de sobretemperatura. Reducciones (num. 7.2): × 0,85 arriba de 10 kA, × 0,85 de más de 3 m, Tabla IV para pletinas de plano. Uniones (num. 7.3, Tabla V): presión entre 50 y 200 kg/cm², arandelas Belleville. Separación entre barras y partes metálicas ≥ 50 mm en ductos; soportes cada 1 m como máximo. **Sirve para cuando el tablero tenga barras.**
- Subterráneo: canal de 0,25 × 0,15 m como mínimo; cámaras de 0,40 m cada 20 m (armado) o 30 m; caños de 50 mm mínimo; pendiente 1 %.
- Al aire (intemperie): fuera del alcance de la mano (2,50 m arriba, 1,00 m abajo, 1,25 m al costado); 5,50 m sobre pasajes de vehículos; secciones mínimas de 1, 2 y 6 mm² según el montaje; columnas y soportes.

## RBT, Capítulo V: Agrupamiento de accesorios de protección, tableros (N.5, junio 2001)

- **Sobrecorrientes** (num. 1): todos los conductores activos protegidos. Sobrecarga: la protección garantiza la corriente admisible del conductor. **Cortocircuito: en el origen de todo circuito, con poder de corte acorde a la Icc del punto.** Fusibles UNIT-IEC 269; interruptores automáticos UNIT-IEC 898. La protección va en el origen y donde baje la corriente admisible (cambio de sección o de instalación).
- Elementos de comando (1.3): interruptores de alumbrado de **5 A como mínimo**; ICP bipolar (monofásico) o tetrapolar monobloc (trifásico).
- **Tablero general** (1.4.1 b): en el origen, lo más cerca del punto de alimentación, con:
  - interruptor general automático (manual, con protección contra sobrecarga y cortocircuito, corte omnipolar);
  - **interruptor diferencial**;
  - un interruptor automático por circuito (o fusibles calibrados);
  - **borne para los conductores de protección**.
  Todo tablero, general o derivado, con comando y protección para toda su carga (1.4.1 c).
- **Ubicación** (1.4.2): ICP junto a los medidores. **Espacio libre de 1 m al frente (0,80 m en viviendas y oficinas)**; 1,50 m entre tableros enfrentados. Evitar humedad, polvo, vibraciones y más de 50 °C.
- **Accesibilidad** (1.4.3):
  - Maniobra entre **0,25 m y 2 m** de altura.
  - **Cada aparato de salida con una chapa esmaltada o acrílica que diga su destino.**
  - Junto al tablero, un plano esquemático de la instalación y una planilla de tableros, cargas, líneas y derivaciones.
- **Protecciones** (1.4.4): solo quedan accesibles los comandos. **Temperatura interior ≤ ambiente + 20 °C.**
- **Tierra** (1.4.5): todos los conductores de tierra a un terminal o placa, con el símbolo de tierra pintado en la tapa.
- **Carga equilibrada** (1.4.6): desequilibrio según la Tabla I del Cap. II. En tableros con barras, fases con los colores de UTE.
- **Estructura** (1.5):
  - IEC 439 y UNE 20324 (IP); materiales incombustibles.
  - Aisladores de barras: 1 por metro como mínimo.
  - **Mazos de cables atados cada 8 cm como máximo.**
  - El tablero tiene que soportar los cortocircuitos.
- Caja de centralización: protecciones agrupadas con la arista inferior a 2 m o más; si está más abajo, es un tablero.
- Sobretensiones atmosféricas (num. 2): descargadores entre cada conductor (incluido el neutro) y tierra, con **resistencia de tierra < 10 Ω**.
- Protecciones complementarias opcionales: relé de tensión, detector de secuencia de fases.

## RBT, Capítulo XXIII: Puestas a tierra (N.5, junio 2001)

- Partes (num. 5): toma de tierra (electrodo, línea de enlace con tierra, punto de puesta a tierra seccionable para medir), línea principal de tierra, derivaciones, conductores de protección. **El neutro nunca se une a la tierra del cliente** (num. 5.4).
- Presentación (num. 3): unifilar de puesta a tierra; planos de planta y corte; corrientes de defecto, tiempos, tensiones de paso y de contacto, resistencia esperada.
- Suministros chicos (num. 4, hasta 15 kW en 220 V o 20 kW en 380 V): basta conectar la línea principal de tierra al electrodo en su cámara.
- **Electrodos** (num. 8): solo artificiales.
  - Placas de cobre de 2 mm (hierro galvanizado, 4 mm), con 0,5 m² o más.
  - **Picas de 2 m como mínimo** (copperweld, perfil de 60 mm, barra de 14 mm).
  - Conductor horizontal de cobre de 35 mm².
  - A 50 cm de profundidad como mínimo; todos del mismo metal.
- **Resistencia de tierra** (num. 9): que no haya tensiones de contacto de más de **24 V (local conductor) o 50 V**, con despeje en menos de 5 s. **Diferencial obligatorio, después del ICP, en el tablero general.** Tablas I y II de resistividad del terreno. Tabla III de fórmulas: placa R = 0,8 ρ/P; pica R = ρ/L; conductor horizontal R = 2 ρ/L.
- **Secciones** (num. 10.1): **línea principal de tierra ≥ 16 mm² y línea de enlace con tierra ≥ 35 mm² (cobre)**, salvo líneas repartidoras menores (igual a la fase). Sin seccionadores, fusibles ni interruptores en el circuito de tierra (num. 10.5). Prohibido usar caños de OSE.
- Tierras independientes (num. 7): menos de 50 V en una cuando la otra disipa la máxima corriente; de una subestación, 15 m como mínimo (num. 11).
- Revisión anual de la toma de tierra (num. 12).
- **Tierra en viviendas individuales** (num. 13, pág. 16):
  - a) Cable de cobre desnudo de 35 mm² o caño galvanizado de 2" en un pozo de 2 m, con cámara y bulón de bronce de 3/8"; para aceptarla, ≤ 5 Ω.
  - b) Chapa de cobre electrolítico de 0,50 m² y 2 mm (o hierro galvanizado de 4 mm), vertical, en un pozo de 1,50 m con humus y caño para regar.
  - **Resistencia recomendada ≤ 5 Ω**. Si no se logra con un electrodo, se ponen más, separados según el num. 7. Con el diferencial obligatorio de 30 mA, puede ser algo mayor (cap. VI 3.2.2).
- **No trae una regla explícita de la sección del conductor de protección de cada circuito** (S, 16 o S/2). Hay una pista que es interpretación:
  - El num. 4 dice que en viviendas, comercios o industrias chicas (hasta 15 kW en 220 V o 20 kW en 380 V) "las secciones de los conductores de protección serán los indicados en el numeral 10".
  - El num. 10.1 b) da 16 mm² para la línea principal de tierra y 35 mm² para la de enlace, "salvo para aquellos suministros cuyas líneas repartidoras sean de sección inferior, en cuyo caso serán de igual sección que los conductores de fase".
  - Lectura posible: en instalaciones chicas, **PE de la misma sección que la fase**. El num. 10 habla de las líneas de tierra, no del PE de cada circuito: es una interpretación. **Rodrigo decidió cargarla (2026-12-12)**: `conductor-proteccion.json` = igual a la fase, para todas las secciones, a verificar. Para instalaciones de más de 15 kW (220 V) o 20 kW (380 V), el RBT leído no da la regla.

## RBT, Capítulo VIII: Prescripciones generales de instalaciones interiores de vivienda (N.5)

Se aplica a viviendas y, en lo que corresponda, a comercios, oficinas y locales parecidos.
- **Tensión de utilización** (num. 2): no más de 250 V respecto de tierra (salvo receptores especiales).
- **Tierra** (num. 3):
  - En edificación nueva, anillo de cobre desnudo de 35 mm² (o acero galvanizado de 95 mm²) en las zanjas de cimentación, o electrodos en patio o jardín (cap. XXIII).
  - Puntos de puesta a tierra: patios de cocinas y baños, centralización de medidores, ascensores, servicios generales.
  - Las líneas principales de tierra van con cobre "de igual sección, como mínimo, que la fijada para los conductores de protección", pero el capítulo **no fija esa sección**.
  - Nunca usar caños de agua, gas, calefacción, desagües ni cubiertas metálicas de cables como conductor de tierra.
- **Elementos a tierra** (num. 4): cañerías metálicas accesibles de agua y gas (si están aisladas a la entrada), masas metálicas y receptores que lo necesiten.
- **Contactos indirectos** (num. 5):
  - a) Un diferencial que proteja toda la instalación, con la sensibilidad según la resistencia de tierra (24 V en húmedos, 50 V en secos; con 650 mA, R ≤ 37 Ω). **"En instalaciones domiciliarias será obligatorio el uso del interruptor diferencial de 30 mA."** En instalaciones existentes sin tierra se admiten diferenciales de 10 mA (zonas húmedas) o 30 mA (secas).
  - b) Tierra y corte por corriente de defecto, solo con interruptores de hasta 6 A y R ≤ 3,7 Ω.
- **Medidores** (num. 6): envolvente aislante; individual en viviendas unifamiliares (en la valla o la fachada); centralizados en edificios (planta baja o subsuelo hasta 15 plantas o 60 suministros; si no, columnas montantes).
- **Tablero general** (num. 7): interruptores automáticos (UNIT-IEC 898) o cortacircuitos (UNIT-IEC 269), el dispositivo contra contactos indirectos y **un borne para los conductores de protección**. Coincide con el cap. V.
- **Conductores** (num. 8.1): de **cobre**, aislados para 750 V como mínimo (UNIT-IEC 227); secciones mínimas del Anexo II num. 9.
- **Comando y protección** (num. 8.2 y 8.3):
  - Los generales van junto al medidor.
  - Si quedan a la intemperie o poco accesibles, se repiten adentro, en un lugar visible.
  - Las protecciones de derivaciones van a 2 m de altura como mínimo, salvo en tableros.
  - Los interruptores van en el mismo ambiente que lo que comandan.
- **Apartamentos** (num. 9):
  - Interruptor general dentro de cada apartamento, además del ICP.
  - Líneas generales en conducto metálico si pasan por lugares ajenos.
  - Con más de 3 servicios, el alumbrado común va en un circuito con medidor propio.
- **Propiedad horizontal** (9.2 y 9.3):
  - Conducto de 32 mm para las derivaciones individuales y de 19 mm hasta el tomacorriente de la cocina (hasta 10 kW).
  - Espacio para medidores trifásicos de hasta 10 kW.
  - Derivaciones individuales de 6 mm² como mínimo.
- **Para la app**:
  - `diferencial.json` pasa a 30 mA para todos los tipos de circuito.
  - Aviso nuevo `diferencial_poco_sensible`: si todos los diferenciales de arriba de un circuito tienen IΔn cargada y es mayor que 30 mA.
  - **Ojo**: los 30 mA son para viviendas. La app todavía no distingue el destino (vivienda, comercio, industria); para otros destinos el RBT no fija IΔn.

## RBT, capítulos leídos el 2026-12-13

Leídos completos: IV, VII, IX, XVI, XVII y XIX; las partes que tocan a la app del XII, XVIII y XIII. Recorridos (índice y prescripciones con números): X, XI, XIV, XV, XXI, XXVII, XXVIII y XXIX. Ninguno trae la regla del neutro reducido ni una regla general del PE por circuito.

### Cap. IV: Conductos protectores (N.5, junio 2001)

- Conductos admitidos: metálicos roscados, metálicos flexibles, fibrocemento, aislantes (PVC, polipropileno) y bandejas (UNIT-IEC 614, 423; UNIT 146). Aparentes sobre materiales combustibles o a la intemperie: metálicos (los aislantes a la intemperie, solo por encima de 2,50 m y protegidos).
- **Ocupación** (1.1): Tablas I a V, cantidad de conductores unipolares (UNIT-IEC 227, clase 2) por sección y diámetro del conducto: I aislantes livianos, II aislantes medianos, III aislantes pesados (16 a 63 mm), IV metálicos livianos y V metálicos pesados (1/2" a 2"). Por ejemplo, en aislante liviano de 20 mm entran 10 conductores de 1,5 mm², 6 de 2,5 y 5 de 4 (Tabla I). Para lo que no está en las tablas, **la sección total de los conductores con aislación ≤ 40 % de la sección interior del conducto**. Las tablas son para tramos rectos. Con curvas de fábrica en conductos de más de 25 mm, la cantidad de las tablas se reduce según la Tabla VIII: 32 mm (1 1/4"), 20 %; 38 mm (1 1/2"), 20 %; 50 mm (2"), 25 % (verificado en el PDF, pág. 8). Hasta 25 mm (1"), las curvas de fábrica no tienen restricción.
- **Coexistencia de circuitos en un conducto** (Tabla VI): 25 mm → 2 circuitos; 32 → 3; 40 → 4; 50 → 5 (los conductores de control, señales y relés cuentan como parte de su circuito).
- Radios de curvatura (Tabla VII), cajas de registro cada 10 m como mínimo, curvas entre cajas ≤ 270° (num. 2).
- **Cargado (2026-12-13, a pedido de Rodrigo):** `conductos.json` con las Tablas I a VI. Los ductos del proyecto (con sus circuitos) se verifican con la ocupación proporcional y la Tabla VI; el agrupamiento sale de los ductos. Decisiones de Rodrigo: secciones distintas, proporcional a la tabla; menos de 25 mm, sin límite de circuitos (solo la ocupación). Falta: Tabla VIII (curvas) y tramos de más de 10 m.

### Cap. VII: Grado de electrificación de las viviendas (N.5, junio 2001)

- Remite al **Anexo I del Cap. I de la Norma de Instalaciones** para las cargas por nivel (no la tenemos).
- **Circuitos por nivel** (num. 2): mínima: 1 o 2 de tomacorrientes en cocina, 1 de tomacorriente en baño, 1 de tomacorrientes de uso general, 1 de luces y 1 del calentador de agua. Media: 2 de cocina, 1 de baño, 2 de uso general, 2 de luces y 1 del calentador. Elevada: la media más 1 o 2 de uso específico.
- Puntos de utilización aconsejados por ambiente (num. 3); en electrificación elevada, un tomacorriente cada 6 m de perímetro.
- **Viviendas modestas** (num. 4): instalación aparente, 2,2 kW, hasta 55 m²; hasta 5 luces y 5 tomacorrientes en salto por protección, 2 en la cocina; conducto de 16 mm (línea general) y 13 mm (derivaciones); **diferencial de 30 mA siempre** (4.2 i); sin protecciones de derivaciones en cocina ni baños.
- No entra en el cálculo (la app no tiene "nivel de electrificación"). Podría ser una lista de control para viviendas.

### Cap. IX: Ejecución de las instalaciones en vivienda (N.5, junio 2001)

- Tablero general en lugar accesible y de uso general, nunca en baños ni cocinas (2 a; num. 4: se prohíben tableros en locales húmedos, baños y cocinas). ICP omnipolar, incluido el neutro (2 c).
- Toda canalización lleva como mínimo dos conductores de igual sección y un conductor de protección (2 d). Interruptores unipolares sobre la fase (2 e). Protección sobre la fase, nunca sobre el neutro (num. 4).
- **Tomacorrientes de una misma habitación en la misma fase**; si no se puede, agrupados y a 1,5 m de los de otra fase (2 g).
- **Baños** (num. 3): volumen de prohibición (bañera o ducha hasta 2,25 m de alto) y de protección (1 m alrededor). Radiadores fijos en el volumen de protección solo con **diferencial exclusivo de 10 mA**. Conexión equipotencial de cañerías y masas: **2 mm² con protección mecánica, 4 mm² sin ella**.
- **Puntos en salto por protección** (num. 4): hasta **5 puntos de luz**; hasta **5 tomacorrientes**, excepto baño y cocina; en el baño hasta 3 (mismo ambiente, fuera del alcance desde la ducha, independiente del calentador); en la cocina hasta 3 si hay un tomacorriente independiente en conducto de 19 mm. Calefactores en salto hasta 3 kW en total; sin saltos entre tomacorrientes y calefactores; conducto de 16 mm (un calefactor) o 19 mm (en salto). Calentador de agua en circuito independiente, con interruptor omnipolar. Tomacorrientes a 1 m de canillas y duchas (0,70 m si están más arriba).
- **Cargado:** `bocas-por-circuito.json` (5 luces, 5 tomacorrientes), a verificar. La app cuenta los símbolos de la planta; no verifica baño y cocina porque no sabe en qué ambiente está cada símbolo.

### Cap. X: Locales de pública concurrencia (N.5, junio 2001), recorrido

- Alumbrados especiales (emergencia, señalización, reemplazo) y qué locales los llevan (num. 2); fuentes propias (num. 3). Alumbrado general a menos de 2,5 m o con interruptores con partes metálicas: con diferencial (4 n).
- Quirófanos (7.1): transformador de aislamiento, vigilador de aislamiento, diferenciales de 30 mA para los equipos individuales, equipotencialidad con conductor verde-amarillo de 16 mm² como mínimo.
- No entra en el cálculo.

### Cap. XI: Locales con riesgo de incendio o explosión, recorrido

- Clasificación (Clase I zonas 0, 1, 2; Clase II zonas Z e Y; Clase III), modos de protección Ex. En algunos emplazamientos, PE de al menos 10 mm² y secciones mínimas de 1,5 mm². No entra en la app (instalaciones especiales).

### Cap. XII: Locales de características especiales (N.5, junio 2001)

- Húmedos (num. 1) y mojados (num. 2): canalizaciones estancas, conductores de 750 V, aparatos fuera del local o IP X4X. **Mojados** (2.4): protección en el origen de cada circuito que entra al local; **tambos y lavaderos: diferencial de 30 mA**; **duchas de vestuarios de clubes: 10 mA**.
- Corrosivos, polvorientos, temperatura alta (más de 35 °C: factor de reducción de la corriente admisible; aislaciones para 60 °C), muy baja, baterías, servicio eléctrico, estaciones de servicio y garajes.
- No entra en el cálculo: la app no tiene "tipo de local". Lo de 10 y 30 mA podría ir en `diferencial.json` si se agrega.

### Cap. XIII: Instalaciones con fines especiales (N.5, junio 2001), recorrido

- Ascensores, grúas y montacargas; piscinas (tomacorrientes a más de 3 m del borde, equipotencialidad, losas radiantes con 30 mA); instalaciones provisorias y de obra (7): **diferencial general de 300 mA como mínimo** después del ICP; en eventos y ferias, 30 mA por local o stand.

### Cap. XIV y XV: Pequeñas tensiones y tensiones especiales, recorridos

- XIV: pequeñas tensiones hasta 50 V; de seguridad con fuente de hasta 10 kVA: conductores de 250 V y **1 mm² mínimo**; timbres.
- XV: tensiones especiales: protección clase B obligatoria, conductores de 1000 V; suministros en media y alta tensión.

### Cap. XVI: Receptores (N.5, junio 2001)

- Receptores protegidos contra sobrecorrientes según el cap. V; clase II y III sin medidas contra contactos indirectos (1.2). Cordones de conexión de 350 V y **0,5 mm² como mínimo** (1.5). Compensación del factor de potencia según el cap. XX, nunca capacitiva (1.6).

### Cap. XVII: Receptores para alumbrado (N.5, junio 2001)

- Portalámparas con la parte más expuesta al neutro (1.1).
- **Lámparas de descarga** (1.4 a): el circuito se dimensiona con **la potencia nominal × 1,3** (elementos asociados y armónicos) y **el neutro tiene la misma sección que las fases**; compensación del factor de potencia obligatoria; el interruptor tiene que cortar el doble de la corriente.
- Letreros luminosos (3): carga monofásica hasta 30 A; arriba, trifásico con 30 % de desequilibrio como máximo.
- **No se cargó** el 1,3: la app no sabe si la iluminación es de descarga. Hoy la iluminación es casi toda LED; ver "Qué falta".

### Cap. XVIII: Aparatos de caldeo (N.5, junio 2001)

- Calderas de electrodos, con el agua como parte del circuito (1.3): **no se admiten en uso doméstico** ni con personal no especializado. Tierra de la cuba no menor que el mayor conductor de alimentación y de 4 mm² como mínimo; a más de 380 V, diferencial que corte con fugas de más del 10 % de la corriente nominal (15 % si hace falta); de 24 a 380 V al neutro, neutro no menor que el mayor conductor de alimentación.
- Cocinas y hornos (1.7): interruptor omnipolar y tomacorriente o dispositivo exclusivo. Soldadoras (1.8): protección contra sobrecarga al 200 % como máximo.
- Calefacción (2.1): hasta 250 V a tierra, conducto de 16 mm, calefactores en salto hasta 3 kW, sin saltos con tomacorrientes, interruptor omnipolar en cada uno. Cables calefactores en pisos o paredes (2.2): **diferencial de 30 mA como máximo**. Calefacción centralizada en edificios (2.3): dos tableros por apartamento (TD y TC), cada uno con su general y su diferencial.

### Cap. XIX: Motores, generadores, transformadores (N.5, noviembre 2011)

- **Motores monofásicos hasta 5 HP** (num. 1). Distancia a materiales combustibles: 0,5 m hasta 1 kW, 1 m arriba. Hasta 50 °C de ambiente.
- **Conductores de un motor solo: 125 % de la corriente a plena carga** (1.1.1). Varios motores: 125 % del de mayor potencia más la corriente de los demás; si arrancan juntos, 125 % de cada uno de los que arrancan (1.1.2). Carga combinada: la de los otros receptores más la de los motores (1.1.3).
- Motores de más de 0,75 kW: protección contra cortocircuito y sobrecarga en todas las fases, y contra la falta de una fase en los trifásicos (1.2). Protección contra falta de tensión (1.3).
- Arranque (1.4): directo y simultáneo hasta el 20 % de la potencia contratada (40 % si se respeta el Cuadro I); el Cuadro I limita la relación arranque / plena carga en motores de más de 4 kW.
- Grupos generadores (2.2): sin paralelo con la red salvo permiso de UTE; con 380 V y neutro, **seccionador tetrapolar en carga** entre las dos fuentes.
- **Cargado:** `motores.json` (1,25 y 5 HP), a verificar. Aplicado a los circuitos de tipo motor; la regla de varios motores no (la app no sabe qué cargas de un seccional son motores).

### Cap. XXI: Aparatos médicos y de rayos X, recorrido

- Condiciones de instalación y cargas de los aparatos de rayos X. No entra en la app.

### Cap. XXVII: Perturbaciones, recorrido

- Huecos, sobretensiones temporarias y transitorias, subtensión, flicker, armónicos y desequilibrio de tensión; cargas perturbadoras, equipos sensibles, acciones preventivas (supresores de sobretensiones escalonados, 6.1). Sin valores que entren en el cálculo.

### Cap. XXVIII: Microgeneración conectada a la red de BT (mayo 2026), recorrido

- Instalaciones de microgeneración (IMG) en suscriptores existentes (Decreto 173/010): unifilar tipo (num. 3), potencias máximas (4.1), protecciones (6.1, con diferencial general), puesta a tierra, calidad de onda, medición y ensayos. Hasta 10 kW puede ser monofásica, bifásica o trifásica con un desequilibrio de 5 kW como máximo; arriba de 10 kW, trifásica.
- Podría ser una fase futura (generación en el unifilar).

### Cap. XXIX: Instalaciones para autoconsumo (agosto 2026), recorrido

- Instalaciones de autoconsumo (IAC) con generación local, almacenamiento y gestión de energía: tipos y modos, conexión a la red, protecciones (9), puesta a tierra (10), sistema de gestión (11), circuito de respaldo (12) y **conmutación automática, incluido el neutro** (13).
- Diferencial general de la IG y de la IA: **tipo B, o tipo A o F con transformador de separación**; 30 mA donde corresponda (9).
- Sobretensiones (9): se recomiendan protectores de sobretensiones temporarias o permanentes; los de transitorias y los de temporarias se eligen e instalan según el cap. V.
- Podría ser una fase futura, junto con el XXVIII.

## Qué falta (pedirle a Rodrigo)

> Actualizado el 2026-12-13, con los 30 capítulos leídos.

- **Regla del conductor de protección (PE)**: se cargó PE = fase por interpretación del cap. XXIII (num. 4 y 10.1 b), decidida por Rodrigo; falta la regla escrita, y la de instalaciones grandes.
- **Neutro reducido en trifásico** (y la regla escrita del PE): **no están en ninguno de los 30 capítulos del RBT** (revisados el 2026-12-13). **Resuelto el neutro:** Rodrigo decidió (2026-12-13) neutro igual a la fase en todas las secciones; está cargado y marcado como decisión suya. Si aparece la regla escrita, se cambian los tramos. Lo único: con lámparas de descarga el neutro va igual a la fase (cap. XVII 1.4 a) y en las calderas de electrodos, no menor que el mayor conductor (cap. XVIII 1.3, no domésticas). Antes ya se había visto que no están en los capítulos II (y su anexo), III, V, VI, **VIII**, XXIII ni XXVI. El VIII dice "la fijada para los conductores de protección" sin fijarla. Probablemente esté en la **"Norma de Instalaciones" de UTE** (un documento distinto del RBT, que citan el cap. V "num. 3.4 del Cap. III de la Norma de Instalaciones", el XXIII "Norma de Instalaciones Cap. I" y el Anexo II "Anexo I, Cap. I de la Norma de Instalaciones", para la potencia de cálculo). Fuera del alcance del cap. XXIII num. 4 (instalaciones chicas), el cálculo da el PE como "sin dato".
  - Verificado (2026-12-12): la **Norma de Instalaciones de Enlace 2026** (NO-DYC-RE-0001/03) **no es** esa "Norma de Instalaciones". No tiene capítulos, ni el num. 3.4 del Cap. III (contenido del tablero general), ni el Anexo I del Cap. I (potencia de cálculo). Del PE solo trae la barra de protección de las centralizaciones (bornes de 16-50 mm² para la línea principal de tierra y de 6-16 mm² por unidad) y la puesta a tierra del secundario de medida (6 mm²). La que cita el RBT de 2001 debe ser una versión vieja, de la misma época.
- **Decisiones nuevas (2026-12-13)**, sin cargar hasta que Rodrigo diga:
  - ~~Conductos (cap. IV)~~: hecho el 2026-12-13 (Tablas I a V); quedan la Tabla VI (coexistencia de circuitos) y la VIII (curvas).
  - Lámparas de descarga (cap. XVII 1.4 a): potencia × 1,3 y neutro igual a la fase. Hace falta un dato nuevo en los circuitos de iluminación.
  - Tipo de local (cap. IX 3 y XII 2.4): diferenciales de 10 mA (radiadores en el baño, duchas de clubes) y de 30 mA (tambos, lavaderos).
  - Nivel de electrificación de la vivienda (cap. VII): lista de control de circuitos mínimos.
  - Varios motores en un alimentador (cap. XIX 1.1.2).
- **In normalizadas y curvas**: el RBT no trae la lista. Rodrigo decidió (2026-12-12) cargar la de la IEC 60898-1: 6, 10, 16, 20, 25, 32, 40, 50 y 63 A; curvas B, C y D. La norma también tiene 8, 13, 80, 100 y 125 A, que no se cargaron. Con eso el cálculo elige la In sola, si no hay una térmica asignada.
- **Sección mínima de un alimentador** (línea entre tableros): la tabla del num. 9 no la trae. Rodrigo decidió (2026-12-12) que no tiene mínimo fijo: sale de la carga que va a llevar (`"no_aplica"`). La de la **línea general** (ICP → tablero general) quedó en 6 mm², la fila "líneas repartidoras y derivaciones individuales": Rodrigo lo decidió el 2026-12-12.
- Confirmar: tomacorrientes 1,5 mm² (en salto) y uso específico 1 mm²; y la posible errata de la Tabla VI (150 mm²).
- La línea general (ICP → tablero general) es parte de la instalación interior y el límite de caída se cuenta desde el origen: hay que modelarla en la Fase 4.
- El **destino** de la instalación (vivienda u otro) para aplicar los 30 mA solo donde corresponde (Fase 4).
- La **"Norma de Instalaciones" de UTE**: probablemente tiene la regla del PE y la potencia de cálculo por vivienda (Anexo I, Cap. I).

## Para las fases que vienen

- **Fase 4 (unifilar y circuitos)**. Hecho en la Fase 4: columnas de la planilla del cap. XXIV (receptores, tipo de receptor, comando, elemento de arranque, conducto; el poder de corte sale de la térmica), línea general ICP → TG en el cálculo y el unifilar, destino de la instalación (30 mA y alcance del PE) y desequilibrio admitido (`desequilibrio.json`). Pendiente de lo que sigue: potencias mínimas de dimensionado y potencias normalizadas a contratar, verificación R ≤ 50/IΔn, y el límite de carga de aparatos monofásicos (cap. II num. 9 b).
  - La planilla por tablero del cap. XXIV 8.4 a) define las columnas de la tabla de circuitos: número, receptores, potencia, tipo de receptor (inductivo, resistivo, capacitivo), protección (fusible o termomagnética, In y poder de corte), conductor con el de protección (material, sección, aislación, longitud aprox.), comando (manual o automático), elemento de arranque y conducto (material, emplazamiento, dimensiones). Hoy el modelo no tiene tipo de receptor, poder de corte, comando ni conducto: evaluar agregarlos.
  - El unifilar puede arrancar en el **ICP** (o la PDIE) con la línea general hasta el TG, como los esquemas del cap. XXX (ICP → interruptor general → diferencial general → protección contra sobretensiones → circuitos).
  - Simbología de referencia: figura 6 del cap. VI y tablas 1a-6d del cap. XXVI.
  - Desequilibrio admitido (cap. II, Tabla I): 20 % hasta 50 kW contratados y 15 % arriba. Podría ir a un JSON nuevo (`desequilibrio.json`) para el balance de fases.
  - Potencia mínima de dimensionado: 7,4 kW monofásica, 12 kW trifásica (cap. XXIV 9.5). Monofásico hasta 11,5 kW (Norma de Enlace 5.2). Potencias normalizadas a contratar (Tabla 1) para elegir la potencia contratada. Más de 100 A: medida indirecta.
  - Diferencial: se podría verificar R ≤ 50/IΔn (o 24/IΔn) si se carga la resistencia de tierra medida.
- **Fase 6 y 7 (planos, memoria, BOM)**:
  - Rótulo de los planos según NO-DIS-DI-0008 y cap. XXIV (firma instaladora y técnico).
  - Tamaños UNIT serie A, de A5 a A1. Planta a 1:50 (o 1:100). Tablero principal: vista frontal, cortes y perfiles a 1:10.
  - Plano de puesta a tierra (electrodos, barras, secciones, valor medido).
  - Certificado de ensayos (Anexo 2 del cap. XXIV) como plantilla de la memoria: tierra, aislación ≥ 0,5 MΩ a 500 Vcc, continuidad, identificación de circuitos y prueba de diferenciales.
  - Etiquetas de cables ORIGEN/DESTINO y "mapa de borneras" del tablero.
  - Categoría de firma instaladora mínima según potencia y destino (Anexo 5 del cap. XXIV) y aviso de documentación exigida.
- **Catálogo** (cuando toque):
  - Protector contra sobretensiones (aparece en los esquemas del cap. XXX).
  - Conmutador o seccionador tetrapolar en carga para grupo electrógeno (cap. XXV).
  - Tipo de circuito "carga de vehículo eléctrico", con las reglas del cap. XXX: exclusivo, ΔU ≤ 5 %, 2 mm² mínimo, diferencial ≤ 30 mA tipo A o B, corte omnipolar.
  - Barras generales en orden N arriba y después R, S, T (Norma de Enlace 7.4.1.1).
  - Barra de protección con bornes de 16-50 mm² para la línea principal de tierra.
