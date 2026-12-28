# SkeneCAD

Editor 3D web para que directores de teatro diseñen su puesta en escena, la vean en teatros reales y la adapten a cada uno sin perder el diseño original.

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

## Autor

Leonardo Merchán · [@_ledirec](https://instagram.com/_ledirec)
