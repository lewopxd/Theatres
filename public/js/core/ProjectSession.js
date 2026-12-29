// ============================================================
// ProjectSession — Decide qué versión del proyecto se abre:
// la de este equipo o la del servidor
// ============================================================

import { api } from '../shared/api.js';
import { Storage } from './Storage.js';
import { lockProject, unpack } from './ProjectSync.js';

function leave(query = '') {
    location.replace(`./${query}`);
    return null;
}

/**
 * Abre el proyecto indicado en la dirección (?p=<id>).
 * @returns {Promise<null | {id, name, content, undo, redo, dirty, offline}>}
 *   null si hubo que volver a la página de proyectos
 */
export async function openProject() {
    const id = new URLSearchParams(location.search).get('p');
    if (!id) return leave();
    if (!await lockProject(id)) return leave('?aviso=abierto');

    const local = await Storage.loadProject(id);
    let remote;
    try {
        remote = (await api('GET', `/proyectos/${id}`)).project;
    } catch (err) {
        if (err.status === 401) return leave(`?volver=${id}`);
        if (err.status === 404) return leave('?aviso=no-existe');
        if (!local) return leave('?aviso=sin-conexion');
        return { id, name: await Storage.getItem(`nombre:${id}`) || 'Proyecto', ...local, offline: true };
    }
    Storage.setItem(`nombre:${id}`, remote.name).catch(() => {});

    if (local) {
        const lostReply = local.sentIds.includes(remote.saveId); // Nuestro envío llegó, su respuesta no
        if (lostReply) await Storage.updateProject(id, r => { r.revision = remote.revision; r.sentIds = []; });

        // Con cambios sin subir se abre la copia local aunque el servidor tenga otra
        // más nueva: al subir se detecta el conflicto y decide el usuario.
        if (local.dirty || lostReply || local.revision === remote.revision) {
            return { id, name: remote.name, ...local, offline: false };
        }
    }

    try {
        const content = remote.revision ? await unpack(await api('GET', `/proyectos/${id}/contenido`)) : '';
        await Storage.replaceProject(id, { content, revision: remote.revision });
        return { id, name: remote.name, content, undo: [], redo: [], dirty: false, offline: false };
    } catch (err) {
        console.error('[ProjectSession] No se pudo descargar el proyecto:', err);
        return leave('?aviso=sin-conexion');
    }
}
