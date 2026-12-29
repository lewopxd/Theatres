// ============================================================
// DeleteEngine — Elimina elementos/grupos de forma segura
// ============================================================

import { State } from '../core/State.js';
import { Registry } from '../core/Registry.js';
import { History } from '../core/History.js';
import { EventBus } from '../core/EventBus.js';
import { removeElement } from '../theatre/ElementCodec.js';

export const DeleteEngine = {
    /**
     * Elimina el elemento actualmente seleccionado.
     */
    execute() {
        const mesh = State.get('selectedMesh');
        const li = State.get('selectedLi');

        if (!mesh && (!li || li.dataset.type !== 'grupo')) {
            console.warn('[DeleteEngine] Nada seleccionado para borrar.');
            return;
        }

        if (mesh) {
            this.deleteMesh(mesh);
        } else if (li && li.dataset.type === 'grupo') {
            this.deleteGroup(li);
        }

        EventBus.emit('selection:clear');
        History.save();
    },

    /**
     * Elimina un mesh, su wire y limpia memoria
     */
    deleteMesh(mesh) {
        if (!mesh) return;

        const id = mesh.userData.id;

        removeElement(mesh);

        // Remover del DOM
        const treeNode = document.querySelector(`.tree-node[data-id="${id}"]`);
        if (treeNode) {
            // Remove the wrapper div (parent of .tree-node)
            const wrapper = treeNode.parentElement;
            if (wrapper) wrapper.remove();
            else treeNode.remove();
        }
    },

    /**
     * Elimina un grupo y todos sus descendientes de forma recursiva
     */
    deleteGroup(groupLi) {
        if (!groupLi) return;
        
        // Los del árbol más los del registro: el árbol puede no mostrarlos todos
        const wrapper = groupLi.parentElement;
        const ids = new Set(this.descendantIds(groupLi.dataset.id));
        wrapper?.querySelectorAll('.tree-node[data-id]').forEach(node => ids.add(node.dataset.id));
        ids.add(groupLi.dataset.id); // La carpeta también está en el registro

        ids.forEach(id => this.deleteMesh(Registry.findStructureById(id)));

        // Los grupos fijos (Escenografía, Personas…) se vacían; las carpetas se quitan
        if (window._switchCategory) window._switchCategory(State.get('activeCategory'));
    },

    /**
     * Ids de todo lo que hay dentro de un grupo, incluidas las subcarpetas
     */
    descendantIds(groupId) {
        return Registry.getUserElements()
            .filter(m => groupId && m.userData.group === groupId)
            .flatMap(m => [m.userData.id, ...(m.userData.isFolder ? this.descendantIds(m.userData.id) : [])]);
    }
};
