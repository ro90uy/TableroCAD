# Cambios

## 0.0.2 (2026-12-13)

### Planta
- El recorrido de los circuitos sigue al símbolo cuando se lo mueve: los trazados que llegan a un símbolo (o al tablero) se mueven con él.
- Herramienta de **arco** por tres puntos (inicio, un punto por donde pasa y final).
- Se importan los **sombreados** (HATCH) del DXF, también los que vienen dentro de bloques, y se ven como relleno en pantalla y en el PDF a escala.

### Circuitos y cálculo
- **Reordenar circuitos a mano** con flechas en la tabla, y volver al orden del riel. El orden nuevo se usa en la tabla, el unifilar, la planta y la memoria.
- **Ductos**: cada caño con su origen y destino (el ICP, un tablero y por dónde entra al gabinete, o la instalación), su tipo, su diámetro, su largo y los circuitos que lleva. Se verifica la ocupación con las tablas del RBT (cap. IV, Tablas I a VI) y sale el diámetro mínimo. El agrupamiento de los circuitos se calcula solo, a partir de los ductos.
- Motores: los conductores de un motor solo se dimensionan para el 125 % de la corriente a plena carga (RBT cap. XIX) y hay un aviso si un motor monofásico pasa de 5 HP.
- Bocas por circuito: hasta 5 luces y 5 tomacorrientes por protección (RBT cap. IX), contados en la planta.
- El neutro de los circuitos trifásicos es igual a la fase (decisión del proyecto: el RBT no trae la regla del neutro reducido).

### Tablero 3D
- Los ductos se ven saliendo del gabinete por el lado elegido, y los cables de cada circuito salen por su ducto.

### Exportación y materiales
- **Unifilar a DXF**, en mm, a escala 1:1, con capas por tipo de trazo.
- La lista de materiales suma las canalizaciones (ductos) y la memoria de cálculo trae la tabla de ductos de cada tablero.

### Norma
- Se leyeron los 30 capítulos del RBT. Datos nuevos, a verificar: motores (cap. XIX), bocas por circuito (cap. IX) y conductos (cap. IV).

### Formato del archivo
- Los proyectos pasan al formato v13. Los de la versión 0.0.1 se abren igual; si un circuito tenía cargado el diámetro de su caño, se convierte en un ducto.

## 0.0.1 (2026-12-13)

Primera versión pública: tablero en 3D, unifilar, cálculo de secciones según el RBT de UTE, planta con símbolos y recorridos, lista de materiales y memoria de cálculo.
