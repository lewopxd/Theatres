// ============================================================
// ProjectSync — Sube al servidor los cambios de la copia local
//
// Cada cambio se guarda al instante en este equipo (Storage) y se sube
// agrupado con los siguientes. Sin conexión se sigue trabajando.
// ============================================================

import { api } from '../shared/api.js';
import { Storage } from './Storage.js';
import { EventBus } from './EventBus.js';

const IDLE_MS = 3_000;       // Se sube cuando el usuario hace una pausa…
const MAX_WAIT_MS = 15_000;  // …o como mucho cada 15 s si no para
const RETRY_MAX_MS = 60_000;
const KEEPALIVE_LIMIT = 60_000; // Lo que el navegador deja enviar al cerrar

// ---- Empaquetado: texto → gzip → base64 --------------------------

const through = (blob, transform) => new Response(blob.stream().pipeThrough(transform));

export async function pack(text) {
    const zipped = await through(new Blob([text]), new CompressionStream('gzip')).blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(zipped);
    });
}

export async function unpack(base64) {
    if (!base64) return '';
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    return through(new Blob([bytes]), new DecompressionStream('gzip')).text();
}

// ---- Una pestaña por proyecto ------------------------------------

/**
 * Reserva el proyecto para esta pestaña mientras siga abierta.
 * @returns {Promise<boolean>} false si ya está abierto en otra
 */
export function lockProject(id, waitMs = 1_500) {
    if (!navigator.locks) return Promise.resolve(true);
    return new Promise(resolve => {
        navigator.locks.request(`skenecad-${id}`, { signal: AbortSignal.timeout(waitMs) }, () => {
            resolve(true);
            return new Promise(() => {}); // Se libera al cerrar la pestaña
        }).catch(() => resolve(false));
    });
}

// ---- Subida ------------------------------------------------------

/**
 * Sube lo pendiente de un proyecto.
 * @returns {Promise<boolean>} true si ya no queda nada por subir
 * @throws {ApiFailure} con code 'conflicto' y `remote` si otro dispositivo guardó antes
 */
export async function pushProject(id, { keepalive = false } = {}) {
    for (let round = 0; round < 3; round++) {
        const record = await Storage.getProject(id);
        if (!record?.dirty) return true;

        const body = await pack(record.content);
        const saveId = crypto.randomUUID();
        await Storage.updateProject(id, r => { r.sentIds = [...r.sentIds, saveId].slice(-20); });
        try {
            const { revision } = await api('PUT', `/proyectos/${id}/contenido`, body, {
                headers: { 'content-type': 'text/plain', 'x-revision': record.revision, 'x-save-id': saveId },
                keepalive: keepalive && body.length < KEEPALIVE_LIMIT
            });
            const after = await Storage.updateProject(id, r => {
                r.revision = revision;
                r.sentIds = [];
                if (r.content === record.content) r.dirty = false;
            });
            if (!after?.dirty) return true;
        } catch (err) {
            if (err.code !== 'conflicto') throw err;
            // ¿La última versión del servidor es un envío nuestro cuya respuesta se perdió?
            const { project } = await api('GET', `/proyectos/${id}`);
            const { sentIds } = await Storage.getProject(id);
            if (!sentIds.includes(project.saveId)) throw Object.assign(err, { remote: project });
            await Storage.updateProject(id, r => { r.revision = project.revision; r.sentIds = []; });
        }
    }
    return false;
}

/** Sube lo que haya quedado pendiente en este equipo. No falla: lo que no pueda, sigue pendiente. */
export async function pushPending() {
    for (const id of await Storage.pendingProjects()) {
        const attempt = lock => (lock ? pushProject(id) : null); // Si está abierto, lo sube su pestaña
        try {
            if (navigator.locks) await navigator.locks.request(`skenecad-${id}`, { ifAvailable: true }, attempt);
            else await attempt(true);
        } catch (err) {
            console.warn('[ProjectSync] Sigue pendiente:', id, err.message);
        }
    }
}

// ---- Sincronización del proyecto abierto en el editor ------------

/** Estados que emite 'sync:status': guardado | guardando | pendiente | sin-conexion | sesion | conflicto | error */
export const ProjectSync = {
    id: null,
    status: 'guardado',
    _timer: null,
    _firstChange: 0,
    _retryMs: IDLE_MS,
    _running: null,

    start(id, { dirty }) {
        this.id = id;
        window.addEventListener('online', () => this.flush());
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') this.flush({ keepalive: true });
        });
        if (dirty) this.flush();
        else this._setStatus('guardado');
    },

    /** Hay cambios nuevos en la copia local */
    changed() {
        if (!this.id || this.status === 'conflicto') return;
        const now = Date.now();
        if (!this._firstChange) this._firstChange = now;
        if (this.status === 'guardado') this._setStatus('pendiente');
        if (this.status === 'sin-conexion') return; // Ya hay un reintento en marcha
        this._schedule(Math.min(IDLE_MS, Math.max(0, this._firstChange + MAX_WAIT_MS - now)));
    },

    /** Sube ahora mismo. Resuelve al terminar, haya podido o no. */
    flush(options) {
        if (!this.id || this.status === 'conflicto') return Promise.resolve();
        clearTimeout(this._timer);
        this._running ??= this._push(options).finally(() => { this._running = null; });
        return this._running;
    },

    /** Tras resolver un conflicto */
    resume() {
        this.status = 'pendiente';
        return this.flush();
    },

    async _push(options) {
        this._firstChange = 0;
        if (this.status === 'pendiente') this._setStatus('guardando');
        try {
            const done = await pushProject(this.id, options);
            this._retryMs = IDLE_MS;
            if (done && !this._firstChange) this._setStatus('guardado');
            else this._schedule(IDLE_MS);
        } catch (err) {
            if (err.code === 'conflicto') {
                this._setStatus('conflicto');
                EventBus.emit('sync:conflict', err.remote);
            } else if (err.status === 401) {
                this._setStatus('sesion');
            } else if (err.status === 0 || err.temporary) {
                this._setStatus('sin-conexion');
                this._schedule(this._retryMs);
                this._retryMs = Math.min(this._retryMs * 2, RETRY_MAX_MS);
            } else {
                console.error('[ProjectSync]', err);
                this._setStatus('error', err.message);
            }
        }
    },

    _schedule(ms) {
        clearTimeout(this._timer);
        this._timer = setTimeout(() => this.flush(), ms);
    },

    _setStatus(status, detail = '') {
        this.status = status;
        EventBus.emit('sync:status', { status, detail });
    }
};
