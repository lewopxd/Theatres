# SkeneCAD

Editor 3D web para que directores de teatro diseñen su puesta en escena, la vean en teatros reales y la adapten a cada uno sin perder el diseño original.

*[English summary below](#english)*

El propósito, los conceptos y las etapas del proyecto están en [VISION.md](VISION.md).

## Qué hace hoy

- Diseñar una escena en 3D con volúmenes básicos y personas con poses y animaciones.
- Trabajar en perspectiva, vistas 2D o vista dividida.
- Ver un teatro del catálogo y comprobar qué elementos del diseño no caben en él.
- Guardar el trabajo automáticamente en el navegador.

Las adaptaciones por teatro, el storyboard, la iluminación, la importación de riders y el control DMX están planeados, pero aún no existen.

## Ejecutar

No requiere instalación ni compilación, pero sí un servidor local, porque usa módulos de JavaScript. Por ejemplo, con Python, desde la carpeta del proyecto:

```bash
python -m http.server 8000
```

Luego abre `http://localhost:8000` en un navegador actualizado. Hace falta internet: Three.js y los iconos se cargan desde un CDN.

## Estructura

| Carpeta | Contenido |
|---|---|
| `js/core` | Estado, historial, proyecto y almacenamiento |
| `js/data` | Configuración y catálogos |
| `js/engine` | Escena 3D, cámaras, gizmos, personas y verificación |
| `js/theatre` | Construcción y serialización del teatro |
| `js/tools` | Seleccionar, mover y rotar |
| `js/ui` | Paneles, menús y árbol de escena |
| `assets` | Modelos y animaciones 3D |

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
- Research and creative practice through software.

### Status

In development. Per-theatre adaptations, storyboarding, lighting simulation, technical rider import and DMX control are planned but not yet available.

### Technology

JavaScript · Three.js · 3D visualization · interactive web interfaces

## Autor / Author

SkeneCAD is part of Leonardo Merchán's practice across software development, creative technology, theatre and artistic research.

[GitHub](https://github.com/lewopxd) · [0zdev](https://github.com/0zdev) · [@_ledirec](https://instagram.com/_ledirec)
