// ============================================================
// Storage — Copia local en IndexedDB
//   preferencias: ajustes de este equipo y el último nombre visto de cada proyecto
//   proyectos:    copia de trabajo de cada proyecto abierto aquí
//   pasos:        historial, con clave "<proyecto>/<paso>"
//
// Registro de proyecto: { content, undo, redo, revision, dirty, sentIds }
//   content:  estado actual en texto    undo/redo: ids de pasos, en orden
//   revision: la del servidor de la que parte
//   dirty:    tiene cambios sin subir
//   sentIds:  guardados enviados sin confirmar
// ============================================================

const DB_NAME = 'skenecad';
const DB_VERSION = 1;
const PREFS = 'preferencias';
const PROJECTS = 'proyectos';
const STEPS = 'pasos';

let connection = null;

function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            [PREFS, PROJECTS, STEPS].forEach(name => {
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
 * Resuelve con lo que devuelva `work` (o su petición) cuando ya está escrito.
 */
async function transaction(stores, mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(stores, mode);
        const result = work(tx);
        tx.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
        tx.onabort = tx.onerror = () => reject(tx.error);
    });
}

const stepsOf = id => IDBKeyRange.bound(`${id}/`, `${id}/\uffff`);

/** Lee el registro, lo cambia y lo escribe sin que nadie se cuele en medio. */
function change(tx, id, edit) {
    const store = tx.objectStore(PROJECTS);
    const result = {};
    store.get(id).onsuccess = e => {
        const record = edit(e.target.result);
        if (record) store.put(record, id);
        result.record = record;
    };
    return result;
}

export const Storage = {
    async getItem(key) {
        return await transaction(PREFS, 'readonly', tx => tx.objectStore(PREFS).get(key)) ?? null;
    },

    async setItem(key, value) {
        await transaction(PREFS, 'readwrite', tx => { tx.objectStore(PREFS).put(value, key); });
    },

    getProject(id) {
        return transaction(PROJECTS, 'readonly', tx => tx.objectStore(PROJECTS).get(id));
    },

    /**
     * Proyecto con su historial. Si falta algún paso, conserva solo los que
     * siguen conectados con el estado actual.
     */
    async loadProject(id) {
        const found = new Map();
        const record = await transaction([PROJECTS, STEPS], 'readonly', tx => {
            tx.objectStore(STEPS).openCursor(stepsOf(id)).onsuccess = e => {
                const cursor = e.target.result;
                if (!cursor) return;
                found.set(cursor.key.slice(id.length + 1), cursor.value);
                cursor.continue();
            };
            return tx.objectStore(PROJECTS).get(id);
        });
        if (!record) return null;

        const connected = ids => {
            const steps = [];
            for (const stepId of [...(ids || [])].reverse()) {
                if (!found.has(stepId)) break;
                steps.unshift({ id: stepId, data: found.get(stepId) });
            }
            return steps;
        };
        return { ...record, undo: connected(record.undo), redo: connected(record.redo) };
    },

    /**
     * Guarda juntos el estado y su historial.
     * @param {string} id
     * @param {{content: string, undo: string[], redo: string[], dirty: boolean}} state
     * @param {Array<{id: string, data: string}>} added
     * @param {string[]} removed
     */
    async saveProject(id, { content, undo, redo, dirty }, added = [], removed = []) {
        await transaction([PROJECTS, STEPS], 'readwrite', tx => {
            const steps = tx.objectStore(STEPS);
            added.forEach(step => steps.put(step.data, `${id}/${step.id}`));
            removed.forEach(stepId => steps.delete(`${id}/${stepId}`));
            change(tx, id, old => ({ revision: 0, sentIds: [], ...old, content, undo, redo, dirty: dirty || !!old?.dirty }));
        });
    },

    /** Cambia datos de sincronización. No crea el proyecto si no existe. */
    async updateProject(id, edit) {
        const result = await transaction(PROJECTS, 'readwrite', tx => change(tx, id, record => {
            if (record) edit(record);
            return record;
        }));
        return result.record;
    },

    /** Reemplaza la copia local, por ejemplo con lo que trajo el servidor. */
    async replaceProject(id, { content, revision, dirty = false }) {
        await transaction([PROJECTS, STEPS], 'readwrite', tx => {
            tx.objectStore(STEPS).delete(stepsOf(id));
            tx.objectStore(PROJECTS).put({ content, revision, dirty, undo: [], redo: [], sentIds: [] }, id);
        });
    },

    async deleteProject(id) {
        await transaction([PREFS, PROJECTS, STEPS], 'readwrite', tx => {
            tx.objectStore(PREFS).delete(`nombre:${id}`);
            tx.objectStore(STEPS).delete(stepsOf(id));
            tx.objectStore(PROJECTS).delete(id);
        });
    },

    /** Ids de los proyectos con cambios sin subir */
    async pendingProjects() {
        const ids = [];
        await transaction(PROJECTS, 'readonly', tx => {
            tx.objectStore(PROJECTS).openCursor().onsuccess = e => {
                const cursor = e.target.result;
                if (!cursor) return;
                if (cursor.value.dirty) ids.push(cursor.key);
                cursor.continue();
            };
        });
        return ids;
    },

    /** Quita de este equipo todas las copias. No toca el servidor. */
    async clearProjects() {
        await transaction([PREFS, PROJECTS, STEPS], 'readwrite', tx => {
            tx.objectStore(PREFS).delete(IDBKeyRange.bound('nombre:', 'nombre:\uffff'));
            tx.objectStore(PROJECTS).clear();
            tx.objectStore(STEPS).clear();
        });
    }
};
