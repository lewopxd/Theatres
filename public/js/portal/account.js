// ============================================================
// account — Entrar, crear cuenta, recuperar y cambiar la contraseña
// ============================================================

import { api } from '../shared/api.js';
import { deriveKey } from './password.js';
import { el, form, formDialog, openDialog, notify } from './ui.js';

const EMAIL = { name: 'email', label: 'Correo', type: 'email', autocomplete: 'username', maxlength: 254 };
const NEW_PASSWORD = {
    name: 'password', label: 'Contraseña', type: 'password', autocomplete: 'new-password',
    pattern: '.{8,}', title: 'Mínimo 8 caracteres', maxlength: 200, hint: 'Mínimo 8 caracteres. Una frase larga es fácil de recordar y difícil de adivinar.'
};

const panel = document.getElementById('entrance-panel');

function show(title, intro, ...content) {
    document.getElementById('projects').hidden = true;
    document.getElementById('entrance').hidden = false;
    document.title = `${title} · SkeneCAD`;
    panel.replaceChildren(
        el('div', { class: 'brand' }, 'SkeneCAD'),
        el('div', {}, el('h1', {}, title), intro && el('p', { class: 'intro' }, intro)),
        ...content
    );
    panel.querySelector('input')?.focus();
}

/** Las dos formas de entrar, siempre a la vista */
const choice = current => el('nav', { class: 'choice', 'aria-label': 'Entrar o crear una cuenta' },
    [['#entrar', 'Iniciar sesión'], ['#crear', 'Crear cuenta']].map(([href, label]) =>
        el('a', { href, 'aria-current': href === current && 'page' }, label)));

export function showLogin(onEnter, notice) {
    show('Inicia sesión', notice || 'Monta tu puesta en escena en 3D y pruébala en teatros reales.',
        choice('#entrar'),
        form({
            fields: [EMAIL, { name: 'password', label: 'Contraseña', type: 'password', autocomplete: 'current-password' }],
            submit: 'Entrar',
            busy: 'Entrando…',
            async onSubmit({ email, password }) {
                const { user } = await api('POST', '/cuenta/entrar', { email, key: await deriveKey(email, password) });
                await onEnter(user);
            }
        }),
        el('div', {}, el('a', { href: '#recuperar' }, 'Olvidé mi contraseña')));
}

export function showSignup(onEnter) {
    show('Crea tu cuenta', 'Tus proyectos se guardan en ella y los abres desde cualquier equipo.',
        choice('#crear'),
        form({
            fields: [
                EMAIL,
                { name: 'username', label: 'Nombre de usuario', autocomplete: 'nickname', minlength: 3, maxlength: 30, hint: 'De 3 a 30 letras o números, sin espacios.' },
                NEW_PASSWORD
            ],
            submit: 'Crear cuenta',
            busy: 'Creando la cuenta…',
            async onSubmit({ email, username, password }) {
                const { user, recoveryCode } = await api('POST', '/cuenta/crear', { email, username, key: await deriveKey(email, password) });
                showCode(user, recoveryCode, onEnter);
            }
        }));
}

export function showRecover(onEnter) {
    show('Recupera tu cuenta', 'Usa el código de recuperación que guardaste al crear la cuenta.',
        form({
            fields: [
                EMAIL,
                { name: 'code', label: 'Código de recuperación', autocomplete: 'off', placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX' },
                { ...NEW_PASSWORD, label: 'Contraseña nueva' }
            ],
            submit: 'Cambiar contraseña y entrar',
            busy: 'Cambiando la contraseña…',
            async onSubmit({ email, code, password }) {
                const { user, recoveryCode } = await api('POST', '/cuenta/recuperar', { email, code, key: await deriveKey(email, password) });
                showCode(user, recoveryCode, onEnter);
            }
        }),
        el('p', { class: 'hint' }, '¿Tampoco tienes el código? Pide a quien administra SkeneCAD un enlace para cambiar la contraseña.'),
        el('div', {}, el('a', { href: '#entrar' }, 'Volver a iniciar sesión')));
}

/** Enlace de un solo uso creado por el administrador */
export async function showReset(token, onEnter) {
    let email;
    try {
        ({ email } = await api('POST', '/cuenta/enlace', { token }));
    } catch (err) {
        return show('No se pudo abrir el enlace', err.message, el('div', {}, el('a', { href: '#entrar' }, 'Ir a iniciar sesión')));
    }
    show('Elige una contraseña nueva', `Para la cuenta ${email}.`, form({
        fields: [{ ...NEW_PASSWORD, label: 'Contraseña nueva' }],
        submit: 'Cambiar contraseña y entrar',
        busy: 'Cambiando la contraseña…',
        async onSubmit({ password }) {
            const { user, recoveryCode } = await api('POST', '/cuenta/restablecer', { token, key: await deriveKey(email, password) });
            showCode(user, recoveryCode, onEnter);
        }
    }));
}

function showCode(user, code, onEnter) {
    show('Guarda tu código de recuperación', 'Si olvidas la contraseña, con este código puedes elegir otra. No volveremos a mostrarlo.',
        codePanel(user, code, () => onEnter(user)));
}

function codePanel(user, code, onDone) {
    const done = el('button', { class: 'button primary', disabled: true, onclick: onDone }, 'Continuar');
    return el('div', { class: 'code-panel' },
        el('div', { class: 'code' }, code),
        el('div', { class: 'row' },
            el('button', { class: 'button', onclick: () => copy(code) }, 'Copiar'),
            el('button', { class: 'button', onclick: () => download(user, code) }, 'Descargar')),
        el('label', { class: 'check' },
            el('input', { type: 'checkbox', onchange: event => { done.disabled = !event.target.checked; } }),
            'Ya lo guardé en un lugar seguro'),
        done);
}

async function copy(code) {
    try {
        await navigator.clipboard.writeText(code);
        notify('Código copiado.');
    } catch {
        notify('No se pudo copiar. Selecciónalo y cópialo a mano.');
    }
}

function download(user, code) {
    const text = `Código de recuperación de SkeneCAD\r\n\r\nCuenta: ${user.email}\r\nCódigo: ${code}\r\n\r\nSirve una sola vez para cambiar la contraseña. Quien lo tenga puede entrar en tu cuenta.\r\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    el('a', { href: url, download: 'skenecad-codigo-de-recuperacion.txt' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

// ---- Con la sesión abierta ---------------------------------------

const CURRENT = { name: 'current', label: 'Contraseña actual', type: 'password', autocomplete: 'current-password' };

export function changePassword(user) {
    formDialog('Cambiar contraseña', {
        text: 'Se cerrará la sesión en tus otros dispositivos.',
        fields: [CURRENT, { ...NEW_PASSWORD, label: 'Contraseña nueva' }],
        submit: 'Cambiar contraseña',
        busy: 'Cambiando…',
        async onSubmit({ current, password }) {
            await api('POST', '/cuenta/clave', {
                currentKey: await deriveKey(user.email, current),
                key: await deriveKey(user.email, password)
            });
            notify('Contraseña cambiada.');
        }
    });
}

export function renewCode(user) {
    formDialog('Nuevo código de recuperación', {
        text: 'El código anterior dejará de servir.',
        fields: [CURRENT],
        submit: 'Crear código',
        busy: 'Creando…',
        async onSubmit({ current }) {
            const { recoveryCode } = await api('POST', '/cuenta/codigo', { currentKey: await deriveKey(user.email, current) });
            const dialog = openDialog('Guarda tu código nuevo', codePanel(user, recoveryCode, () => dialog.close()));
        }
    });
}
