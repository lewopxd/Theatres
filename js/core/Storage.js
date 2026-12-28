// ============================================================
// Storage — IndexedDB. Una sola conexión compartida.
//   project_states: estado actual, índice del historial, preferencias
//   history_store:  un registro por paso del historial
// ============================================================

const DB_NAME = 'SkeneCAD_DB';
const DB_VERSION = 3;
const STATES = 'project_states';
const STEPS = 'history_store';
const HISTORY_INDEX = 'historial-indice';

let connection = null;

function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            [STATES, STEPS].forEach(name => {
                if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
            });
        };
        request.onsuccess = () => {
            const db = request.result;
            const forget = () => { connection = null; };
            db.onclose = forget;
            db.onversionchange = () => { db.close(); forget(); }; // No bloquear a otra pestaña
            resolve(db);
        };
        request.onerror = () => reject(request.error);
    });
    connection.catch(() => { connection = null; });
    return connection;
}

/**
 * Ejecuta `work` en una transacción: se guarda todo o no se guarda nada.
 * Resuelve cuando los datos ya están escritos.
 */
async function transaction(stores, mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(stores, mode);
        const result = work(tx);
        tx.oncomplete = () => resolve(result?.result);
        tx.onabort = tx.onerror = () => reject(tx.error);
    });
}

export const Storage = {
    async getItem(key) {
        try {
            return await transaction(STATES, 'readonly', tx => tx.objectStore(STATES).get(key)) ?? null;
        } catch (e) {
            console.warn('[Storage] IndexedDB no disponible, se lee de localStorage:', e);
            return localStorage.getItem(key);
        }
    },

    async setItem(key, value) {
        try {
            await transaction(STATES, 'readwrite', tx => { tx.objectStore(STATES).put(value, key); });
        } catch (e) {
            console.warn('[Storage] IndexedDB no disponible, se guarda en localStorage:', e);
            localStorage.setItem(key, value);
        }
    },

    async removeItem(key) {
        await transaction(STATES, 'readwrite', tx => { tx.objectStore(STATES).delete(key); });
    },

    /**
     * Guarda juntos el estado actual y los cambios del historial.
     * @param {string} key - clave del estado actual
     * @param {string} current
     * @param {{undo: string[], redo: string[]}} index - pasos vigentes, en orden
     * @param {Array<{id: string, data: string}>} added
     * @param {string[]} removed
     */
    async saveProject(key, current, index, added = [], removed = []) {
        await transaction([STATES, STEPS], 'readwrite', tx => {
            const states = tx.objectStore(STATES);
            const steps = tx.objectStore(STEPS);
            added.forEach(step => steps.put(step.data, step.id));
            removed.forEach(id => steps.delete(id));
            states.put(index, HISTORY_INDEX);
            states.put(current, key);
        });
    },

    /**
     * Lee el historial y borra los pasos que ya nadie usa. Si falta alguno,
     * conserva solo los que siguen conectados con el estado actual.
     * @returns {Promise<{undo: Array, redo: Array}>}
     */
    async loadHistory() {
        const found = new Map();
        const index = await transaction([STATES, STEPS], 'readonly', tx => {
            tx.objectStore(STEPS).openCursor().onsuccess = e => {
                const cursor = e.target.result;
                if (!cursor) return;
                found.set(cursor.key, cursor.value);
                cursor.continue();
            };
            return tx.objectStore(STATES).get(HISTORY_INDEX);
        });

        const connected = ids => {
            const steps = [];
            for (const id of [...(ids || [])].reverse()) {
                if (!found.has(id)) break;
                steps.unshift({ id, data: found.get(id) });
            }
            return steps;
        };
        const history = { undo: connected(index?.undo), redo: connected(index?.redo) };

        const used = new Set([...history.undo, ...history.redo].map(s => s.id));
        const orphans = [...found.keys()].filter(id => !used.has(id));
        if (orphans.length) {
            await transaction(STEPS, 'readwrite', tx => { orphans.forEach(id => tx.objectStore(STEPS).delete(id)); });
        }
        return history;
    },

    async clear() {
        await transaction([STATES, STEPS], 'readwrite', tx => {
            tx.objectStore(STATES).clear();
            tx.objectStore(STEPS).clear();
        });
    }
};
