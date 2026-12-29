// ============================================================
// projects — Pantalla de gestión de proyectos
// ============================================================

import { api } from '../shared/api.js';
import { Storage } from '../core/Storage.js';
import { pushPending } from '../core/ProjectSync.js';
import { changePassword, renewCode } from './account.js';
import { el, icon, menu, formDialog, confirmDialog, notify } from './ui.js';

const SEARCH_FROM = 6; // Con pocos proyectos, buscar estorba
const NAME = { name: 'name', label: 'Nombre', maxlength: 80, autocomplete: 'off', autocapitalize: 'sentences' };

const root = document.getElementById('projects');
let user;
let onSignedOut;
let projects = [];
let inTrash = false;
let query = '';
let list;
let filters;

/**
 * @param {Object} currentUser
 * @param {(notice?: string) => void} signedOut - la sesión terminó
 * @param {string} [notice] - aviso al llegar
 */
export async function showProjects(currentUser, signedOut, notice) {
    [user, onSignedOut, projects, inTrash, query] = [currentUser, signedOut, [], false, ''];
    list = el('div', { 'aria-live': 'polite' });
    filters = el('div', { class: 'filters' });

    const noticeBox = notice && el('div', { class: 'notice', role: 'status' }, notice,
        el('button', { class: 'link', onclick: () => noticeBox.remove() }, 'Cerrar'));
    root.replaceChildren(
        el('header', { class: 'top' },
            el('span', { class: 'brand' }, 'SkeneCAD'),
            menu(`Cuenta de ${user.username}`, [user.username, icon('down')], [
                ['Cambiar contraseña', () => changePassword(user)],
                ['Nuevo código de recuperación', () => renewCode(user)],
                ['Cerrar sesión', () => run(logout)]
            ])),
        el('main', { class: 'content' },
            noticeBox,
            el('div', { class: 'heading' },
                el('h1', {}, 'Mis proyectos'),
                el('button', { class: 'button primary', onclick: createProject }, icon('plus'), 'Nuevo proyecto')),
            filters, list));
    document.getElementById('entrance').hidden = true;
    root.hidden = false;
    document.title = 'Mis proyectos · SkeneCAD';

    await refresh();
    if ((await Storage.pendingProjects().catch(() => [])).length) {
        await pushPending(); // Lo que el editor no alcanzó a subir
        await refresh();
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !root.hidden) refresh();
});

async function refresh() {
    try {
        ({ projects } = await api('GET', '/proyectos'));
        draw();
    } catch (err) {
        if (err.status === 401) return onSignedOut('Tu sesión venció. Entra de nuevo.');
        if (projects.length) return; // Se queda la lista que ya estaba
        list.replaceChildren(el('div', { class: 'empty' }, el('p', {}, err.message),
            el('button', { class: 'button', onclick: refresh }, 'Reintentar')));
    }
}

/** Ejecuta una acción y muestra su error, si falla. */
async function run(action) {
    try {
        await action();
    } catch (err) {
        if (err.status === 401) return onSignedOut('Tu sesión venció. Entra de nuevo.');
        if (!err.code) console.error(err);
        notify(err.code ? err.message : 'Algo falló. Inténtalo de nuevo.');
    }
}

// ---- Dibujo ------------------------------------------------------

function draw() {
    const active = projects.filter(p => !p.deletedAt);
    const trash = projects.filter(p => p.deletedAt);
    if (inTrash && !trash.length) inTrash = false;
    drawFilters(active.length, trash.length);

    const words = plain(query);
    const shown = (inTrash ? trash : active).filter(p => plain(p.name).includes(words));
    if (shown.length) {
        list.replaceChildren(
            inTrash ? el('p', { class: 'note' }, 'Los proyectos se eliminan definitivamente después de 30 días en la papelera.') : '',
            el('ul', { class: 'list' }, shown.map(inTrash ? trashItem : projectItem)));
    } else if (query) {
        list.replaceChildren(el('div', { class: 'empty' }, el('p', {}, 'Ningún proyecto coincide con la búsqueda.')));
    } else {
        list.replaceChildren(el('div', { class: 'empty' },
            el('h2', {}, 'Aún no tienes proyectos'),
            el('p', {}, 'Un proyecto guarda una puesta en escena: el espacio, los personajes y todo lo que coloques en él.'),
            el('button', { class: 'button', onclick: createProject }, 'Crear el primero')));
    }
}

function drawFilters(activeCount, trashCount) {
    const showTabs = trashCount > 0;
    const showSearch = projects.length >= SEARCH_FROM;
    filters.hidden = !showTabs && !showSearch;

    const tab = (label, trash) => el('button', {
        'aria-pressed': String(inTrash === trash),
        onclick() { inTrash = trash; draw(); }
    }, label);
    filters.querySelector('.tabs')?.remove();
    if (showTabs) filters.prepend(el('div', { class: 'tabs' }, tab(`Proyectos (${activeCount})`, false), tab(`Papelera (${trashCount})`, true)));

    // El buscador se conserva entre dibujos para no perder el cursor
    const search = filters.querySelector('.search');
    if (!showSearch) {
        search?.remove();
        query = '';
    } else if (!search) {
        filters.append(el('div', { class: 'search' }, icon('search'), el('input', {
            type: 'search', 'aria-label': 'Buscar proyecto', placeholder: 'Buscar',
            oninput(event) { query = event.target.value; draw(); }
        })));
    }
}

function projectItem(project) {
    return el('li', { class: 'item' },
        el('a', { class: 'open', href: editorUrl(project.id) },
            el('span', { class: 'name' }, project.name), when('Editado', project.updatedAt)),
        menu(`Opciones de ${project.name}`, icon('more'), [
            ['Cambiar nombre', () => renameProject(project)],
            ['Duplicar', () => run(() => duplicateProject(project))],
            ['Mover a la papelera', () => run(() => setTrashed(project, true))]
        ]));
}

function trashItem(project) {
    return el('li', { class: 'item' },
        el('div', { class: 'open' }, el('span', { class: 'name' }, project.name), when('Eliminado', project.deletedAt)),
        el('button', { class: 'button', onclick: () => run(() => setTrashed(project, false)) }, 'Restaurar'),
        menu(`Opciones de ${project.name}`, icon('more'), [
            ['Eliminar para siempre', () => run(() => deleteForever(project))]
        ]));
}

function when(verb, timestamp) {
    const date = new Date(timestamp);
    return el('time', { datetime: date.toISOString(), title: date.toLocaleString('es') }, `${verb} ${ago(timestamp)}`);
}

const relative = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const UNITS = [['minute', 60], ['hour', 3_600], ['day', 86_400]];

function ago(timestamp) {
    const seconds = Math.max(0, (Date.now() - timestamp) / 1000);
    if (seconds < 60) return 'hace un momento';
    if (seconds > 30 * 86_400) return `el ${new Date(timestamp).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    const [unit, size] = UNITS.findLast(([, s]) => seconds >= s);
    return relative.format(-Math.floor(seconds / size), unit);
}

/** Sin mayúsculas ni tildes, para buscar */
const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
export const editorUrl = id => `/editor?p=${id}`;

// ---- Acciones ----------------------------------------------------

function createProject() {
    formDialog('Nuevo proyecto', {
        fields: [{ ...NAME, placeholder: 'Por ejemplo, el título de la obra' }],
        submit: 'Crear y abrir',
        busy: 'Creando…',
        async onSubmit({ name }) {
            const { project } = await api('POST', '/proyectos', { name });
            location.href = editorUrl(project.id);
        }
    });
}

function renameProject(project) {
    formDialog('Cambiar nombre', {
        fields: [{ ...NAME, value: project.name }],
        submit: 'Guardar',
        busy: 'Guardando…',
        async onSubmit({ name }) {
            await api('PATCH', `/proyectos/${project.id}`, { name });
            await refresh();
        }
    });
}

async function duplicateProject(project) {
    const copy = (await api('POST', `/proyectos/${project.id}/duplicar`)).project;
    await refresh();
    notify(`Se creó «${copy.name}».`);
}

async function setTrashed(project, trashed) {
    await api('PATCH', `/proyectos/${project.id}`, { trashed });
    await refresh();
    if (trashed) notify(`«${project.name}» está en la papelera.`, { label: 'Deshacer', run: () => run(() => setTrashed(project, false)) });
    else notify(`«${project.name}» volvió a tus proyectos.`);
}

async function deleteForever(project) {
    if (!await confirmDialog(`¿Eliminar «${project.name}» para siempre?`, 'No se podrá recuperar.', 'Eliminar para siempre')) return;
    await api('DELETE', `/proyectos/${project.id}`);
    await Storage.deleteProject(project.id).catch(() => {});
    await refresh();
}

/** Sale sin dejar copias en este equipo. Antes sube lo pendiente. */
async function logout() {
    await pushPending();
    const pending = (await Storage.pendingProjects()).length;
    if (pending && !await confirmDialog('Hay cambios sin subir',
        `${pending === 1 ? 'Un proyecto tiene' : `${pending} proyectos tienen`} cambios que solo están en este equipo. Si sales ahora, se pierden.`,
        'Salir y perderlos')) return;
    await api('POST', '/cuenta/salir');
    await Storage.clearProjects();
    onSignedOut();
}
