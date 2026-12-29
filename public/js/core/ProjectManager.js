// ============================================================
// ProjectManager — Gestiona el estado completo del proyecto del usuario
// ============================================================

import { History } from './History.js';
import { State } from './State.js';

export const ProjectManager = {
    // Estado en memoria del proyecto actual
    currentProject: {
        name: '',                 // Lo pone main.js al abrir el proyecto
        theatre: {
            catalogId: "ninguno", // ID del recinto en el catálogo ('tecal', 'generico_pequeño', etc.)
            overrides: {}         // Modificaciones del usuario al recinto base
        },
        scene: {
            meshInstances: []     // El arreglo con todos los objetos que el usuario ha agregado
        }
    },

    /**
     * Devuelve el ID del teatro activo.
     */
    getActiveTheatreId() {
        return this.currentProject.theatre.catalogId;
    },

    /**
     * Cambia el teatro activo.
     * @param {string} id - ID del teatro del catálogo.
     */
    setActiveTheatreId(id) {
        this.currentProject.theatre.catalogId = id;
        // Si cambia el teatro, usualmente se limpian los overrides para empezar de cero con el nuevo.
        this.currentProject.theatre.overrides = {};
        // TODO: Notificar a UI (CatalogController y render)
    },

    /**
     * Obtiene los parámetros finales del teatro, fusionando el catálogo con los overrides del usuario.
     * @param {Object} catalogTheatre - El teatro tal como viene de theatres.catalog.js
     * @returns {Object} Los parámetros a usar por TheatreFactory.buildTheatre
     */
    getResolvedTheatreParams(catalogTheatre) {
        if (!catalogTheatre) return null;
        
        // Copiar los defaults del catálogo (asume que ya viene mapeado o se extraen las propiedades necesarias)
        const baseStage = { ...catalogTheatre.stage };
        const overrides = this.currentProject.theatre.overrides;

        // Fusionar: si el usuario cambió el width, se usa el del usuario
        return {
            ...baseStage,
            ...overrides
        };
    },
    
    /**
     * Guarda un override de las propiedades del teatro.
     */
    setTheatreOverride(key, value) {
        this.currentProject.theatre.overrides[key] = value;
    },
    
    /**
     * Actualiza la lista de meshes (llamado por TheatreSerializer antes de guardar).
     */
    updateMeshInstances(instances) {
        this.currentProject.scene.meshInstances = instances;
    }
};
