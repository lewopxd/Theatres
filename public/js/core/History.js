// ============================================================
// History — Deshacer/rehacer y guardado automático del diseño
//
// Cada paso es el estado completo en texto. El último de undoStack
// es siempre el estado actual. Estado e historial se escriben en una
// sola transacción en este equipo; ProjectSync los sube al servidor.
// ============================================================

import { Registry } from './Registry.js';
import { State } from './State.js';
import { EventBus } from './EventBus.js';
import { Storage } from './Storage.js';
import { ProjectSync } from './ProjectSync.js';
import { serializeState, restoreState } from '../theatre/TheatreSerializer.js';
import { syncSelectionEdges } from '../engine/SelectionRenderer.js';
import { switchCategory } from '../ui/TreeBuilder.js';
import { createIcons, $ } from '../utils/dom.js';
import { HISTORY_MAX } from '../utils/constants.js';

const VIEW_KEY = 'vista';

const newStep = data => ({
    id: `paso-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    data
});
const snapshot = () => JSON.stringify(serializeState());

export const History = {
    projectId: null,
    undoStack: [],
    redoStack: [],

    // Deshacer, rehacer y cargar son asíncronos (los modelos tardan en llegar).
    // Van en fila: dos a la vez duplicarían personas.
    _queue: Promise.resolve(),
    _pending: 0,
    _saveRequested: false,
    _writable: true,

    /**
     * Registra el estado actual como un paso nuevo, si algo cambió.
     */
    save() {
        if (this._pending > 0) {
            this._saveRequested = true; // La escena está a medio cargar: se guarda al terminar
            return this._queue;
        }
        return this._commit();
    },

    undo() {
        return this._enqueue(async () => {
            if (this.undoStack.length <= 1) return;
            await this._show(this.undoStack[this.undoStack.length - 2]);
            this.redoStack.push(this.undoStack.pop());
            this.updateBtns();
            await this._persist();
        });
    },

    redo() {
        return this._enqueue(async () => {
            if (this.redoStack.length === 0) return;
            await this._show(this.redoStack[this.redoStack.length - 1]);
            this.undoStack.push(this.redoStack.pop());
            this.updateBtns();
            await this._persist();
        });
    },

    /**
     * Actualiza el paso actual sin crear otro. Para ajustes que no hizo el
     * usuario, como la posición final de una persona al terminar de caer.
     */
    amend() {
        const top = this.undoStack[this.undoStack.length - 1];
        if (!top || this._pending > 0 || State.get('isDragging')) return;
        const data = snapshot();
        if (data === top.data) return;
        top.data = data;
        return this._persist([top]);
    },

    updateBtns() {
        $('btn-undo')?.classList.toggle('disabled', this.undoStack.length <= 1);
        $('btn-redo')?.classList.toggle('disabled', this.redoStack.length === 0);
    },

    /**
     * Muestra un proyecto y su historial.
     * @param {{id: string, content: string, undo: Array, redo: Array}} project
     *   content vacío: proyecto nuevo
     * @returns {Promise<{unreadable: number, backup: string|null}>}
     *   backup: contenido original, si no se pudo abrir
     */
    async open(project) {
        const report = { unreadable: 0, backup: null };
        this.projectId = project.id;
        await this._enqueue(async () => {
            try {
                Object.assign(report, await restoreState(project.content ? JSON.parse(project.content) : { m: [] }));
            } catch (err) {
                console.error('[History] No se pudo abrir el proyecto:', err);
                report.backup = project.content;
                this._writable = false; // No sobrescribir lo que no se entendió
                await restoreState({ m: [] });
            }
            this._refreshUI(await Storage.getItem(VIEW_KEY) || 'escena', true);

            if (!report.backup && project.undo.at(-1)?.data === project.content) {
                this.undoStack = project.undo;
                this.redoStack = project.redo;
            } else {
                this.undoStack = [newStep(snapshot())];
                await this._persist(this.undoStack, project.undo.concat(project.redo).map(s => s.id), false);
            }
            this.updateBtns();
        });
        this._listen();
        return report;
    },

    /** Deja de guardar: la copia local se va a reemplazar */
    stop() {
        this._writable = false;
    },

    // ---- Interno ----------------------------------------------------

    _enqueue(task) {
        this._pending++;
        this._queue = this._queue
            .then(task)
            .catch(err => console.error('[History]', err))
            .finally(() => {
                this._pending--;
                if (this._pending === 0 && this._saveRequested) {
                    this._saveRequested = false;
                    this._commit();
                }
            });
        return this._queue;
    },

    _commit() {
        const data = snapshot();
        if (this.undoStack[this.undoStack.length - 1]?.data === data) return Promise.resolve();

        const step = newStep(data);
        this.undoStack.push(step);
        const discarded = this.redoStack.splice(0);
        while (this.undoStack.length > HISTORY_MAX) discarded.push(this.undoStack.shift());
        this.updateBtns();
        return this._persist([step], discarded.map(s => s.id));
    },

    async _persist(added = [], removed = [], dirty = true) {
        if (!this._writable) return;
        const state = {
            content: this.undoStack.at(-1).data,
            undo: this.undoStack.map(s => s.id),
            redo: this.redoStack.map(s => s.id),
            dirty
        };
        try {
            await Storage.saveProject(this.projectId, state, added, removed);
            if (dirty) ProjectSync.changed();
        } catch (err) {
            console.error('[History] No se pudo guardar:', err);
            EventBus.emit('storage:error', err);
        }
    },

    async _show(step) {
        await restoreState(JSON.parse(step.data));
        this._refreshUI(State.get('activeCategory'), false);
    },

    _refreshUI(category, initial) {
        EventBus.emit('project:restored', { initial });
        switchCategory(category || 'arquitectura');
        createIcons();

        const selected = State.get('selectedMesh');
        if (!selected) return;
        const mesh = Registry.findStructureById(selected.userData.id);
        if (mesh) {
            syncSelectionEdges(mesh);
            EventBus.emit('selection:restored', { mesh });
        } else {
            EventBus.emit('selection:clear');
        }
    },

    _listen() {
        EventBus.on('persona:settled', () => this.amend());
        // La pestaña abierta es una preferencia de vista, no un cambio del diseño
        EventBus.on('state:activeCategory', ({ value, old }) => {
            if (value !== old) Storage.setItem(VIEW_KEY, value).catch(() => {});
        });
    }
};
