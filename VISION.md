# Visión de SkeneCAD

> SkeneCAD permite a un director de teatro diseñar su puesta en escena rápido y en cualquier dispositivo, verla en teatros reales y adaptarla a cada uno sin perder el diseño original.

Este documento define qué queremos lograr y por qué. Describe el destino, no el estado actual; para eso está la tabla "Estado actual" al final.

## Para quién

El usuario principal es el **director de teatro**. Cuando una decisión beneficie a otro perfil (iluminador, escenógrafo, técnico, teatro) a costa de complicarle el trabajo al director, gana el director.

## El problema

Una puesta se imagina en un espacio ideal, pero se presenta en teatros reales, cada uno con otras medidas, otra altura y otros equipos. El director necesita ver cómo quedaría su puesta en un teatro concreto, saber qué no cabe y ajustarla sin rehacerla ni perder la versión original.

## Conceptos centrales

| Concepto | Qué es | Ejemplo |
|---|---|---|
| **Puesta en escena** ("Puesta" en botones) | El diseño original del director, en su espacio ideal | Mi puesta de *Hamlet* |
| **Teatro** | El recinto real: medidas y equipos | Teatro Tecal |
| **Adaptación** | La puesta ajustada a un teatro. Guarda solo las diferencias | *Hamlet* en el Tecal |
| **Momento** | Un estado de la escena en el tiempo, con su transición al siguiente | Escena 2: sale la mesa, entra luz azul |

"Obra" es el título de la pieza y un dato del proyecto. No se usa para nombrar el diseño.

### Reglas

1. Cambiar de teatro nunca modifica la puesta original.
2. Lo que se cambia dentro de un teatro afecta solo a esa adaptación, salvo que el director elija aplicarlo a la puesta original.
3. Un cambio en la puesta original llega a todas las adaptaciones, excepto en lo que ya se ajustó en cada una.
4. El catálogo de teatros no se altera al diseñar.
5. Las posiciones deben poder expresarse en relación con el escenario (centro, boca, fondo), para que tengan sentido en espacios de distinto tamaño.

### En la interfaz

- Selector: **Puesta original / Adaptación: Tecal / Adaptación: Colón**
- Al editar dentro de un teatro: **Cambiar solo en este teatro** (por defecto) o **Cambiar en la puesta original**

El actual "Contenedor Escénico" pasa a ser el espacio ideal de la puesta original.

## Herramientas integradas

Forman parte de SkeneCAD y están al servicio del objetivo principal: diseñar la puesta y llevarla a teatros reales.

- **Directorio de teatros.** Es esencial: sin teatros reales no hay con qué comparar ni a qué adaptar la puesta. Reúne las medidas, los equipos y la ficha técnica de cada recinto, y permite buscarlos y consultarlos.
- **CAD técnico.** Medidas precisas, acotaciones, planos, posiciones de montaje y cargas, para que la puesta pueda pasar del boceto a la realización.
- **Cálculo fotométrico.** Intensidad, apertura y alcance de las luces a partir de datos reales de los equipos, para saber si la iluminación diseñada funcionará en ese teatro.

El director debe poder diseñar sin usar las herramientas técnicas. Están disponibles cuando él o su equipo necesitan más precisión.

## Principios

- **Rápido antes que exhaustivo.** Bocetar una escena debe tomar minutos.
- **Cualquier dispositivo.** Diseñar debe funcionar en computador, tablet y celular.
- **Eficiente y adaptable.** La app ajusta su calidad visual a la capacidad real de cada equipo, y el usuario puede editarla dentro de ese límite. La fluidez va antes que el realismo.
- **Visual e inmediato.** Lo que se ve es lo que se está diseñando.
- **Datos honestos.** En los teatros se distingue entre valor declarado, "no aplica" y "sin datos". Nunca se inventa una medida.
- **La IA propone y el director decide.** Ningún resultado automático reemplaza el diseño sin aprobación.

## Rendimiento adaptable

La app se adapta a la capacidad real de cómputo de cada equipo. No usa niveles fijos ni decide por el tipo de dispositivo: mide y ajusta cada efecto por separado.

### Ajustes

Cuando falta fluidez, se recorta primero lo que menos se nota:

| Orden | Ajuste | Cómo varía |
|---|---|---|
| 1 | Resolución del 3D | Gradual |
| 2 | Actualización de las sombras | Siempre, o solo cuando algo se mueve |
| 3 | Humo y haces de luz | Detallados, simples o sin humo |
| 4 | Nitidez de las sombras | Alta, media o baja |
| 5 | Cantidad de luces con sombra | De todas las posibles a ninguna; se conservan las que más influyen en la imagen |

### Modo automático (por defecto)

- **Al abrir por primera vez**, la app hace una prueba breve y elige el punto de partida.
- **Durante el uso**, mide la fluidez y ajusta. Baja rápido y sube despacio, para que la imagen no parpadee. La meta es mantener al menos 30 fps.
- **En movimiento**, da prioridad a la fluidez. **En reposo**, mejora la imagen y luego deja de dibujar hasta que algo cambie.
- **Al reproducir cues**, la calidad queda fija, para que un ajuste no se confunda con un cambio de luz.

### Configuración manual

Como en los videojuegos, el usuario puede editar la calidad en Configuración:

- **Barra de calidad general**, de menor a mayor, que mueve todos los ajustes a la vez.
- **Opciones avanzadas**, para cambiar cada ajuste por separado.
- **Botón "Automático"**, para devolver el control a la app.
- **Botón "Volver a medir"**, por si la prueba inicial no reflejó la capacidad real del equipo.

**El límite lo pone el equipo.** La barra solo llega hasta lo que el equipo puede mover con fluidez, y las opciones que no soporta aparecen desactivadas, con una breve explicación. Dentro de ese límite, la app respeta lo que elija el usuario.

El límite puede cambiar, por ejemplo si la escena se vuelve más pesada o el equipo se calienta. Si un valor elegido deja de ser posible, la app lo baja hasta el nuevo límite y lo informa.

### Reglas

1. La calidad solo cambia cómo se ve. La puesta, las medidas, la verificación y los cálculos son iguales en todos los dispositivos.
2. La configuración de calidad se guarda en cada equipo, no en el proyecto. Abrir la misma puesta en otro dispositivo usa la calidad de ese dispositivo.
3. Los modelos y efectos se cargan solo cuando hacen falta.

## Tecnología

SkeneCAD se construye con **three.js** en el navegador, porque permite abrir la app con un enlace en cualquier dispositivo. Los datos de la puesta, las luces y los cues se mantienen separados del dibujo 3D, para poder cambiar o añadir formas de visualización sin rehacer la app.

## Etapas

Cada etapa debe ser útil por sí sola.

### 1. Base
Puesta, teatro y adaptación como conceptos separados en los datos y en la interfaz.

### 2. Utilidad real
Varios proyectos, exportar y compartir, uso cómodo en pantallas táctiles y la primera versión del directorio: de 5 a 10 teatros reales construidos a partir de sus riders. Incluye acotaciones y planos básicos, y la base del rendimiento adaptable: resolución gradual, movimiento y reposo, y barra de calidad.

### 3. Storyboard
Secuencia de momentos y transiciones: cómo cambian la escenografía, los personajes y el espacio.

### 4. Iluminación
Luces, varas y cues simulados sobre la misma secuencia de momentos. Primero, una imagen convincente para tomar decisiones; después, cálculo fotométrico con datos reales de los equipos. Incluye las posiciones de montaje y sus cargas. La simulación usa el rendimiento adaptable.

### 5. Asistencia inteligente
- **Rider a teatro:** se carga un PDF, un LLM extrae los datos a un esquema fijo, una persona los revisa y el código construye el 3D. Los datos dudosos quedan marcados.
- **Autoadaptación:** primero reglas (escalar, reubicar, respetar márgenes) y después propuestas de un LLM. El resultado es una adaptación editable.

### 6. En vivo
Ejecutar los cues en una función real mediante una interfaz DMX o similar. Un navegador no puede enviar Art-Net/sACN directamente, así que se prevé un programa puente local que siga funcionando si la app falla.

## Prueba de éxito de la primera versión

> ¿Puede un director montar una escena en 10 minutos desde una tablet y ver qué debe cambiar para presentarla en otro teatro?

Si algo no ayuda a responder que sí, puede esperar.

## Límites

- Las herramientas técnicas ayudan a diseñar y a detectar problemas. No sustituyen la revisión de un profesional calificado en cargas, estructuras y seguridad.
- SkeneCAD no reemplaza el criterio del director ni el del equipo técnico.

## Estado actual

Actualizado: 2026-12-28.

| Área | Estado |
|---|---|
| Editor 3D (mover, rotar, vistas, historial) | Implementado |
| Personas con poses y animaciones | Implementado |
| Cuentas y proyectos guardados en el servidor | Implementado. Sin exportar, importar ni compartir |
| Verificar si el diseño cabe en un teatro | Básico: compara volúmenes con ancho, fondo y alturas |
| Directorio de teatros | Inicial: 2 entradas, Teatro Tecal y una sala genérica |
| Puesta y adaptaciones separadas | Pendiente |
| Fichas técnicas completas | Diseñadas en documento, sin implementar |
| CAD técnico | Inicial: acotaciones, reglas y vistas 2D |
| Rendimiento adaptable | Pendiente |
| Storyboard, iluminación, cálculo fotométrico, IA y DMX | Pendiente |

## Documentos relacionados

- [Arquitectura de datos](.info/DATA_STRUCTURE.md)
- [Modelo de fichas técnicas de teatros](.info/Teatros_structure.md)
