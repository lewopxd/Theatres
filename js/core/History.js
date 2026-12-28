// ============================================================
// History — Deshacer/rehacer y guardado automático del diseño
//
// Cada paso es el estado completo en texto. El último de undoStack
// es siempre el estado actual. Estado e historial se escriben en una
// sola transacción, así que nunca quedan desacompasados.
// ============================================================

import { Registry } from './Registry.js';
import { State } from './State.js';
import { EventBus } from './EventBus.js';
import { Storage } from './Storage.js';
import { serializeState, restoreState, STATE_VERSION } from '../theatre/TheatreSerializer.js';
import { syncSelectionEdges } from '../engine/SelectionRenderer.js';
import { switchCategory } from '../ui/TreeBuilder.js';
import { createIcons, $ } from '../utils/dom.js';
import { HISTORY_MAX, STORAGE_KEY } from '../utils/constants.js';

const VIEW_KEY = 'vista';
const LEGACY_BACKUP_KEY = 'respaldo-formato-anterior';

const newStep = data => ({
    id: `paso-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    data
});
const snapshot = () => JSON.stringify(serializeState());

export const History = {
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
     * Carga el proyecto guardado y su historial.
     * @returns {Promise<{unreadable: number, backup: string|null, writable: boolean}>}
     *   backup: contenido original, si no se pudo abrir
     */
    async restoreFromStorage() {
        const report = { unreadable: 0, backup: null, writable: true };
        await this._enqueue(async () => {
            const saved = await Storage.getItem(STORAGE_KEY);
            let category = null;
            if (saved) {
                try {
                    const state = JSON.parse(saved);
                    category = state.activeCategory;
                    if (state.v !== STATE_VERSION) await Storage.setItem(LEGACY_BACKUP_KEY, saved);
                    Object.assign(report, await restoreState(state));
                } catch (err) {
                    console.error('[History] No se pudo abrir el proyecto; se conserva una copia:', err);
                    report.backup = saved;
                    await this._setAside(saved);
                }
            }
            report.writable = this._writable;

            const view = await Storage.getItem(VIEW_KEY);
            this._refreshUI(view || category || State.get('activeCategory'), true);
            await this._loadStacks(report.backup ? null : saved);
        });
        this._listen();
        return report;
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

    async _persist(added = [], removed = []) {
        if (!this._writable) return;
        const index = { undo: this.undoStack.map(s => s.id), redo: this.redoStack.map(s => s.id) };
        const current = this.undoStack[this.undoStack.length - 1].data;
        try {
            await Storage.saveProject(STORAGE_KEY, current, index, added, removed);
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

    async _loadStacks(saved) {
        let history = { undo: [], redo: [] };
        try {
            history = await Storage.loadHistory();
        } catch (err) {
            console.warn('[History] No se pudo leer el historial:', err);
        }

        // Solo sirve si termina justo en el estado que se acaba de abrir.
        if (saved && history.undo[history.undo.length - 1]?.data === saved) {
            this.undoStack = history.undo;
            this.redoStack = history.redo;
            this.updateBtns();
            return;
        }
        const step = newStep(snapshot());
        this.undoStack = [step];
        this.redoStack = [];
        this.updateBtns();
        await this._persist([step], [...history.undo, ...history.redo].map(s => s.id));
    },

    /** Guarda aparte un proyecto que no abre y deja la escena vacía. */
    async _setAside(saved) {
        try {
            await Storage.setItem(`recuperacion-${new Date().toISOString()}`, saved);
        } catch (err) {
            console.error('[History] Sin copia de seguridad: no se escribirá nada en esta sesión.', err);
            this._writable = false;
        }
        await restoreState({ m: [] });
    },

    _listen() {
        EventBus.on('persona:settled', () => this.amend());
        // La pestaña abierta es una preferencia de vista, no un cambio del diseño
        EventBus.on('state:activeCategory', ({ value, old }) => {
            if (value !== old) Storage.setItem(VIEW_KEY, value).catch(() => {});
        });
    }
};
