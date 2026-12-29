// ============================================================
// main — Entrada a SkeneCAD: decide qué pantalla mostrar
//   #entrar  #crear  #recuperar  #restablecer=<enlace del administrador>
//   ?volver=<proyecto>  abre ese proyecto después de entrar
//   ?aviso=<motivo>     por qué el editor devolvió aquí al usuario
// ============================================================

import { api } from '../shared/api.js';
import { showLogin, showSignup, showRecover, showReset } from './account.js';
import { showProjects, editorUrl } from './projects.js';
import { el, openDialog } from './ui.js';

const APP_URL = 'https://skenecad.lewop.workers.dev/';
const NOTICES = {
    abierto: 'Ese proyecto ya está abierto en otra pestaña. Sigue ahí, o ciérrala para abrirlo aquí.',
    'no-existe': 'Ese proyecto no existe, está en la papelera o es de otra cuenta.',
    'sin-conexion': 'No se pudo descargar el proyecto. Revisa tu conexión e inténtalo de nuevo.'
};

const params = new URLSearchParams(location.search);
const returnTo = /^[0-9a-f-]{36}$/.test(params.get('volver') || '') ? params.get('volver') : null;
let user = null;

function enter(signedUser) {
    if (returnTo) return location.replace(editorUrl(returnTo));
    user = signedUser;
    history.replaceState(null, '', '/');
    return showProjects(user, leave, NOTICES[params.get('aviso')]);
}

function leave(notice) {
    user = null;
    showLogin(enter, notice);
}

function route() {
    const [view, token] = location.hash.slice(1).split('=');
    if (view === 'restablecer') {
        history.replaceState(null, '', '/'); // Que el enlace no quede en el historial
        return showReset(token, enter);
    }
    if (user) return;
    if (view === 'crear') return showSignup(enter);
    if (view === 'recuperar') return showRecover(enter);
    showLogin(enter, returnTo && 'Entra para abrir tu proyecto.');
}

async function start() {
    if (!location.hash.startsWith('#restablecer=')) {
        try {
            return enter((await api('GET', '/cuenta')).user);
        } catch (err) {
            if (err.code === 'sin-servidor') return showNoServer();
            if (err.status !== 401) {
                const dialog = openDialog('No se pudo conectar', el('p', {}, err.message), el('div', { class: 'form-actions' },
                    el('button', { class: 'button primary', onclick() { dialog.close(); start(); } }, 'Reintentar')));
                return;
            }
        }
    }
    route();
}

/** La página se abrió con un programa que solo muestra archivos, como Live Server */
function showNoServer() {
    openDialog('Abre SkeneCAD desde su dirección',
        el('p', {}, 'Esta copia se abrió sin el servidor que maneja las cuentas y los proyectos, así que aquí no puedes entrar.'),
        el('p', { class: 'hint' }, 'Si estás programando: ejecuta «npm run dev» y abre http://localhost:8787.'),
        el('div', { class: 'form-actions' }, el('a', { class: 'button primary', href: APP_URL }, 'Ir a SkeneCAD')));
}

window.addEventListener('hashchange', route);
start();
