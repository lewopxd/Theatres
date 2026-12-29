# Arquitectura de Datos — Theatres App

> Guía de referencia rápida sobre cómo fluyen los datos y dónde modificarlos.

## 1. La Jerarquía (4 Niveles)

La app está estructurada para ser predecible y evitar que datos falsos contaminen el proyecto del usuario. Sigue este modelo:

### Nivel 1: App Config (`public/js/data/app.config.json`)
- **Propósito**: Valores duros que definen límites y comportamientos a nivel sistema.
- **Qué contiene**: Background color de la escena, tamaño del gizmo, grid inicial.
- **¿Es modificable?**: Solo por desarrolladores. Se carga una vez al arranque.

### Nivel 2: Catálogos / Datasets (`public/js/data/catalogs/`)
- **Propósito**: Definir QUÉ cosas existen en el universo de la aplicación.
- **Qué contiene**:
  - `theatres.catalog.js`: Teatros reales (medidas de la caja, barras).
  - `scenography.catalog.js`: Volúmenes primitivos (cubos, esferas) y utilería futura.
  - `system.catalog.js`: Escenotecnia (varas, luces, telones).
  - `personas.catalog.js`: Punteros a los modelos `.glb` en la carpeta `public/assets/`.
- **¿Es modificable?**: Sí (por devs para agregar contenido). **NO por el usuario en tiempo de ejecución.**

### Nivel 3: Proyecto del Usuario (`ProjectManager.js` -> servidor)
- **Propósito**: Guardar lo que el usuario ha HECHO con los catálogos.
- **Qué contiene**: El teatro seleccionado + Las instancias 3D (posición, rotación, color, escala).
- **Flujo**:
  1. El usuario elige un teatro (Catalogo) -> Pasa al Proyecto (`theatre.catalogId`).
  2. El usuario añade un Cubo (Catalogo) -> Pasa al Proyecto como una Instancia en `scene.meshInstances`.

### Nivel 4: Overrides
- **Propósito**: ¿Qué pasa si el usuario edita el ancho del "Teatro Tecal"?
- **Flujo**: El original en el catálogo (`theatres.catalog.js`) NUNCA se toca. La modificación se guarda en `userProject.theatre.overrides`. El renderizador fusiona ambos al vuelo.

---

## 2. Reglas de Oro

1. **El Render manda, el Árbol obedece**: 
   Nunca guardes el HTML (`innerHTML`) del panel lateral. El árbol (TreeBuilder) debe generarse dinámicamente a partir del arreglo de instancias 3D (`meshInstances`).
2. **Las Personas y Assets son asíncronos**:
   Usa siempre `PersonasEngine.createPersona()` para generar instancias; el engine se encarga de descargar el GLB y conectarle el esqueleto (alometría).
3. **No uses `constants.js` para datos de la app**:
   Si necesitas una medida "por defecto" para el escenario, usa `DEFAULT_CONTAINER` de `theatres.catalog.js`. Si necesitas un color global, debe estar en `app.config.json`.

4. **Una propiedad nueva que deba guardarse va en `public/js/theatre/ElementCodec.js`**:
   Agrégala en `serializeElement()` y en `applyElement()`. Es el único lugar que traduce un elemento entre datos y 3D; lo usan guardar, abrir, deshacer y rehacer.

---

## 3. Guardado e historial

Cada cambio se guarda **al instante en el equipo** y se sube al servidor **agrupado** con los siguientes: a los 3 s de pausa, o cada 15 s si no la hay.

| Módulo | Responsabilidad |
|---|---|
| `public/js/theatre/ElementCodec.js` | Un elemento: persona, volumen o carpeta |
| `public/js/theatre/TheatreSerializer.js` | El diseño completo: leerlo de la escena y devolverlo a ella |
| `public/js/core/History.js` | Deshacer, rehacer y guardado automático |
| `public/js/core/Storage.js` | Copia en el equipo (IndexedDB) |
| `public/js/core/ProjectSync.js` | Subir los cambios al servidor |
| `public/js/core/ProjectSession.js` | Al abrir, elegir entre la copia del equipo y la del servidor |

- **Para guardar un cambio** basta con llamar a `History.save()` después de hacerlo. Si nada cambió, no crea un paso.
- **El estado y su historial se escriben en una sola transacción.** El historial (30 pasos) sobrevive al recargar, pero vive solo en el equipo.
- **Nadie pisa a nadie.** Cada guardado dice de qué revisión parte. Si otro dispositivo guardó antes, el servidor lo rechaza (409) y el usuario elige qué versión conservar.
- **Un proyecto se abre en una sola pestaña a la vez.**
- **Nada ilegible se borra.** Un elemento dañado se aparta en `x` y se sigue guardando. Si no abre el proyecto entero, no se guarda nada encima y se ofrece descargar una copia.
- **Al cambiar el formato**, sube `STATE_VERSION` y convierte los estados anteriores en `restoreState()`.
- **Al cerrar sesión** se borran las copias del equipo, después de subir lo pendiente.

---

## 4. Servidor y base de datos

El servidor (`server/`) es un Worker de Cloudflare con una base D1. Los archivos de `public/` se entregan sin pasar por él.

| Tabla | Contenido |
|---|---|
| `users` | Cuentas |
| `sessions` | Sesiones abiertas (30 días desde el último uso) |
| `password_resets` | Enlaces de recuperación creados por el administrador |
| `rate_limits` | Intentos recientes, para frenar abusos |
| `projects` | Nombre, dueño y papelera de cada proyecto |
| `documents` | Contenido de un proyecto. Hoy uno por proyecto (`puesta`); las adaptaciones serán más filas |

- **Para cambiar el esquema**, crea `migrations/0002_nombre.sql`. No edites una migración ya publicada. `npm run dev` la aplica en local y `npm run publicar`, en la base real.
- **Para agregar una ruta**, añade una línea en `ROUTES` (`server/index.js`). Si toca datos de un usuario, empieza por `requireUser()` y filtra por su id.
- **La contraseña no llega al servidor.** El navegador la convierte en una clave (`public/js/portal/password.js`) y la base guarda solo un resumen con sal. Cambiar esos parámetros deja sin acceso a las cuentas existentes.
- **La página de entrada no admite scripts de otros sitios** (`public/_headers`), porque ahí se escriben contraseñas.

### Recuperar una cuenta

La app no envía correos.

1. Al crear la cuenta, el usuario recibe un **código de recuperación**. Con él elige otra contraseña y recibe un código nuevo.
2. Si también perdió el código, el administrador ejecuta `npm run enlace-recuperacion -- correo@ejemplo.com` y le pasa el enlace, que vale 1 hora y sirve una vez. **Quien reciba el enlace entra en la cuenta**: confirma antes que hablas con su dueño, por un medio que ya conocías.

### Límites del plan gratuito de Cloudflare

100 000 peticiones al servidor al día, 100 000 filas escritas al día y 500 MB por base de datos. Un proyecto puede ocupar hasta 1,9 MB comprimido, y cada usuario puede tener 200.

---

## 5. ¿Cómo Extender?

### ¿Quieres agregar un nuevo Teatro?
Edita `public/js/data/catalogs/theatres.catalog.js` y agrégalo al array `THEATRES_CATALOG`. Mágicamente aparecerá en el dropdown y el renderizador 3D lo construirá basándose en las propiedades `stage`.

### ¿Quieres agregar un nuevo elemento al menú de (+) en Escena?
Edita `public/js/data/catalogs/scenography.catalog.js`. Define si es un volumen simple (geoType) o un modelo futuro (asset).

### ¿Quieres agregar una nueva Animación de Persona?
1. Copia el archivo `.glb` a `public/assets/modelos3d/personas/animaciones/`.
2. Agrégalo al array en `public/assets/modelos3d/personas/animaciones/index.json`. No necesitas tocar código JS.
