# SkeneCAD

Editor 3D web para que directores de teatro diseñen su puesta en escena, la vean en teatros reales y la adapten a cada uno sin perder el diseño original.

*[English summary below](#english)*

El propósito, los conceptos y las etapas del proyecto están en [VISION.md](VISION.md).

## Qué hace hoy

- Diseñar una escena en 3D con volúmenes básicos y personas con poses y animaciones.
- Trabajar en perspectiva, vistas 2D o vista dividida.
- Ver un teatro del catálogo y comprobar qué elementos del diseño no caben en él.
- Crear una cuenta y gestionar tus proyectos: crear, buscar, renombrar, duplicar y recuperar de la papelera.
- Guardar el trabajo automáticamente en tu cuenta. Si se va la conexión mientras diseñas, sigue guardando en el equipo y lo sube al volver.

Está publicado en <https://skenecad.lewop.workers.dev>.

Las adaptaciones por teatro, el storyboard, la iluminación, la importación de riders y el control DMX están planeados, pero aún no existen.

## Ejecutar

Necesitas [Node.js](https://nodejs.org) 22 o posterior y Wrangler, la herramienta de Cloudflare:

```bash
npm install -g wrangler
npm run dev
```

Luego abre `http://localhost:8787`. Live Server y similares no sirven: solo muestran archivos, sin cuentas ni proyectos. Usa una base de datos local, separada de la real. No hay compilación. Hace falta internet: Three.js y los iconos se cargan desde un CDN.

| Comando | Qué hace |
|---|---|
| `npm test` | Prueba el servidor con una base de datos temporal |
| `npm run publicar` | Actualiza la base de datos real y publica la app |
| `npm run enlace-recuperacion -- correo@ejemplo.com` | Crea un enlace para quien perdió su contraseña y su código |

Para publicar en otra cuenta de Cloudflare, crea una base con `wrangler d1 create skenecad-db`, pon su `database_id` en `wrangler.jsonc` y cambia la dirección en `scripts/enlace-recuperacion.mjs`.

## Estructura

| Carpeta | Contenido |
|---|---|
| `public` | Todo lo que llega al navegador: `index.html` (cuenta y proyectos) y `editor.html` |
| `public/js/portal` | Cuenta y lista de proyectos |
| `public/js/core` | Estado, historial, proyecto y guardado |
| `public/js/data` | Configuración y catálogos |
| `public/js/engine` | Escena 3D, cámaras, gizmos, personas y verificación |
| `public/js/theatre` | Construcción y serialización del teatro |
| `public/js/tools` | Seleccionar, mover y rotar |
| `public/js/ui` | Paneles, menús y árbol de escena |
| `public/assets` | Modelos y animaciones 3D |
| `server` | API de cuentas y proyectos (Cloudflare Workers) |
| `migrations` | Esquema de la base de datos (Cloudflare D1) |

## Documentación

- [Visión del proyecto](VISION.md)
- [Arquitectura de datos](.info/DATA_STRUCTURE.md)
- [Modelo de fichas técnicas de teatros](.info/Teatros_structure.md)

## Estado

En desarrollo.

## English

**SkeneCAD** is an interactive 3D exploration of theatre spaces at the intersection of software, spatial visualization and theatre research. It is a web-based 3D editor for theatre directors to design a staging, see it in real theatres and adapt it to each one without losing the original design.

### Concept

Theatre can be understood as a spatial system in which bodies, architecture, scenic elements, audience, light and movement establish relationships. SkeneCAD experiments with representing those relationships through an interactive digital environment.

### Technical direction

- 3D scene construction and visualization.
- Interactive spatial interfaces.
- Theatre architecture and stage configurations.
- Digital representation of scenic space.
- JavaScript-based creative technology.
- User accounts and cloud-saved projects.
- Research and creative practice through software.

### Status

In development. Per-theatre adaptations, storyboarding, lighting simulation, technical rider import and DMX control are planned but not yet available.

### Technology

JavaScript · Three.js · Cloudflare Workers · D1 · 3D visualization · interactive web interfaces

## Autor / Author

SkeneCAD is part of Leonardo Merchán's practice across software development, creative technology, theatre and artistic research.

[GitHub](https://github.com/lewopxd) · [0zdev](https://github.com/0zdev) · [@_ledirec](https://instagram.com/_ledirec)
