// ============================================================
// TheatreSerializer — Estado completo del diseño: leerlo de la
// escena y devolverlo a ella. Cada elemento lo traduce ElementCodec.
// ============================================================

import { Registry } from '../core/Registry.js';
import { State } from '../core/State.js';
import { ProjectManager } from '../core/ProjectManager.js';
import { baseBgColor, updateBrightness, applyLayerVisibility } from '../engine/SceneManager.js';
import { DEFAULT_CONTAINER } from '../data/catalogs/theatres.catalog.js';
import { rebuildActiveTheatre } from './TheatreFactory.js';
import { serializeElement, assertReadable, createElement, applyElement, removeElement } from './ElementCodec.js';
import { $ } from '../utils/dom.js';

export const STATE_VERSION = 4;

// Elementos que no se pudieron leer. No se dibujan, pero se siguen
// guardando tal como llegaron para no perderlos.
let unreadable = [];

/**
 * @returns {Object} estado del diseño, listo para JSON
 */
export function serializeState() {
    const theatre = ProjectManager.currentProject.theatre;
    const container = Registry.getContainer();
    const height = theatre.height || DEFAULT_CONTAINER.height;

    const state = {
        v: STATE_VERSION,
        m: Registry.getUserElements().map(serializeElement),
        bg: baseBgColor.getHex(),
        activeTheaterId: ProjectManager.getActiveTheatreId(),
        hasContainer: !!theatre.hasContainer,
        containerDims: {
            w: theatre.width || DEFAULT_CONTAINER.width,
            h: height,
            d: theatre.depth || DEFAULT_CONTAINER.depth,
            g: theatre.grid || DEFAULT_CONTAINER.grid,
            p: container ? container.position.toArray() : [0, height / 2, 0],
            rot: container ? [container.rotation.x, container.rotation.y, container.rotation.z] : [0, 0, 0]
        }
    };
    if (unreadable.length) state.x = unreadable;
    return state;
}

/**
 * Lleva la escena al estado dado. Un elemento dañado se aparta y no
 * impide cargar los demás.
 * @param {Object} state
 * @returns {Promise<{unreadable: number}>}
 */
export async function restoreState(state) {
    if (!state || !Array.isArray(state.m)) throw new Error('El estado no contiene un diseño');

    if (Number.isFinite(state.bg)) baseBgColor.setHex(state.bg);
    restoreTheatre(state);

    const saved = [...state.m, ...(state.x || [])].filter(d => d?.id !== 'contenedor-escenico'); // Formato antiguo
    const ids = new Set(saved.map(d => d?.id));
    Registry.getUserElements().filter(m => !ids.has(m.userData.id)).forEach(removeElement);

    const failed = [];
    for (const d of saved) {
        try {
            assertReadable(d);
            const element = Registry.findStructureById(d.id) || await createElement(d);
            applyElement(element, d);
        } catch (err) {
            console.warn('[TheatreSerializer] Elemento apartado:', err.message, d);
            failed.push(d);
            const partial = d?.id && Registry.findStructureById(d.id);
            if (partial) removeElement(partial);
        }
    }
    unreadable = failed;
    Registry.sortByIds(saved.map(d => d?.id));

    const slider = $('brightness-slider');
    updateBrightness(slider ? parseFloat(slider.value) : 1);
    applyLayerVisibility(State.get('is3DMode'), State.get('isWireframe'));

    return { unreadable: failed.length };
}

function restoreTheatre(state) {
    const dims = state.containerDims || { w: 10, h: 5.5, d: 8, g: 9 };
    const sizes = { width: dims.w, height: dims.h, depth: dims.d, grid: dims.g };

    ProjectManager.setActiveTheatreId(state.activeTheaterId || 'ninguno');
    Object.assign(ProjectManager.currentProject.theatre, sizes, { hasContainer: !!state.hasContainer });
    Object.assign(DEFAULT_CONTAINER, sizes);

    rebuildActiveTheatre();

    const container = Registry.getContainer();
    if (container && dims.p) {
        container.position.fromArray(dims.p);
        if (dims.rot) container.rotation.set(dims.rot[0], dims.rot[1], dims.rot[2]);
        else container.rotation.set(0, 0, dims.rz || 0);
    }
}
