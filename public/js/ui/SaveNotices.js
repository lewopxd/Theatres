// ============================================================
// SaveNotices — Estado del guardado y avisos sobre el proyecto
// ============================================================

import { api } from '../shared/api.js';
import { EventBus } from '../core/EventBus.js';
import { History } from '../core/History.js';
import { Storage } from '../core/Storage.js';
import { ProjectSync } from '../core/ProjectSync.js';
import { MessageDialog } from './MessageDialog.js';
import { $ } from '../utils/dom.js';

const STATUS = {
    guardado: 'Guardado',
    guardando: 'Guardando…',
    pendiente: 'Guardando…',
    'sin-conexion': 'Sin conexión: guardado en este equipo',
    conflicto: 'Hay otra versión de este proyecto',
    error: 'Guardado solo en este equipo'
};

let project = null;
let errorShown = false;

export function initSaveNotices(openedProject) {
    project = openedProject;

    EventBus.on('sync:status', ({ status, detail }) => {
        const el = $('save-status');
        el.classList.toggle('alert', !['guardado', 'guardando', 'pendiente'].includes(status));
        el.title = detail;
        if (status === 'sesion') {
            const link = document.createElement('a');
            link.href = `/?volver=${project.id}`;
            link.textContent = 'Tu sesión venció: entra de nuevo para subir los cambios';
            el.replaceChildren(link);
        } else {
            el.textContent = STATUS[status];
        }
    });

    EventBus.on('sync:conflict', remote => askConflict(remote));

    EventBus.on('storage:error', () => {
        if (errorShown) return; // Un aviso por sesión basta
        errorShown = true;
        MessageDialog.show({
            title: 'No se pudo guardar',
            message: 'El navegador rechazó el guardado; quizá no queda espacio. Los cambios que hagas ahora podrían perderse al cerrar.',
            icon: 'error'
        });
    });

    // Subir lo pendiente antes de volver, para que la lista salga al día
    $('btn-projects').addEventListener('click', async e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        await Promise.race([ProjectSync.flush(), new Promise(r => setTimeout(r, 3_000))]);
        location.href = '/';
    });
}

/** Otro dispositivo guardó antes. Nada se pierde sin que el usuario lo elija. */
async function askConflict(remote) {
    const choice = await MessageDialog.show({
        title: 'Este proyecto cambió en otro dispositivo',
        message: 'Aquí tienes cambios que no están en esa versión. Si conservas las dos, la tuya queda como un proyecto aparte y sigues trabajando en ella.',
        icon: 'warning',
        buttons: [
            { text: 'Usar la otra', value: 'other', type: 'secondary' },
            { text: 'Usar la mía', value: 'mine', type: 'secondary' },
            { text: 'Conservar las dos', value: 'both', type: 'primary' }
        ]
    });

    if (choice === 'mine') {
        await Storage.updateProject(project.id, r => { r.revision = remote.revision; r.sentIds = []; });
        return ProjectSync.resume();
    }
    if (choice === 'other') {
        History.stop();
        await Storage.deleteProject(project.id);
        return location.reload();
    }
    try {
        const copy = (await api('POST', '/proyectos', { name: `${project.name.slice(0, 65)} (mi versión)` })).project;
        const { content } = await Storage.getProject(project.id);
        History.stop();
        await Storage.replaceProject(copy.id, { content, revision: 0, dirty: true });
        await Storage.deleteProject(project.id);
        location.replace(`/editor?p=${copy.id}`);
    } catch (err) {
        await MessageDialog.show({ title: 'No se pudo crear la copia', message: err.message, icon: 'error' });
        askConflict(remote);
    }
}

/**
 * Informa de lo que no se pudo mostrar al abrir.
 * @param {{unreadable: number, backup: string|null}} report
 */
export async function showRestoreReport({ unreadable, backup }) {
    if (backup) {
        $('save-status').textContent = 'No se guardará nada';
        $('save-status').classList.add('alert');
        const download = await MessageDialog.show({
            title: 'No se pudo abrir el proyecto',
            message: 'Tu proyecto no se borró. Descarga una copia para tenerla segura. En esta sesión no se guardará nada, para no sobrescribirlo.',
            icon: 'warning',
            buttons: [
                { text: 'Ahora no', value: false, type: 'secondary' },
                { text: 'Descargar copia', value: true, type: 'primary' }
            ]
        });
        if (download) downloadText(backup, `skenecad-copia-${new Date().toISOString().slice(0, 10)}.json`);
    } else if (unreadable > 0) {
        MessageDialog.show({
            title: 'Elementos sin mostrar',
            message: `${unreadable === 1 ? 'Un elemento no se pudo leer' : `${unreadable} elementos no se pudieron leer`}. El resto del diseño está completo y lo que falta sigue guardado en el proyecto.`,
            icon: 'warning'
        });
    }
}

function downloadText(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
