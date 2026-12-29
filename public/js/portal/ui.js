// ============================================================
// ui — Piezas de la interfaz del portal
// Los datos del usuario entran siempre como texto, nunca como HTML.
// ============================================================

/** Crea un elemento. onclick, onsubmit… registran eventos; false y undefined se omiten. */
export function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (value === undefined || value === false) continue;
        if (typeof value === 'function') node.addEventListener(name.slice(2), value);
        else node.setAttribute(name, value === true ? '' : value);
    }
    node.append(...children.flat().filter(child => child != null && child !== false));
    return node;
}

export function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
}

// ---- Formularios -------------------------------------------------

/** Campo al que corresponde cada código de error del servidor */
const ERROR_FIELD = { correo: 'email', usuario: 'username', clave: 'current', codigo: 'code', nombre: 'name' };

function field({ name, label, hint, type = 'text', ...attributes }) {
    const id = `campo-${name}`;
    const input = el('input', {
        id, name, type, required: true, autocapitalize: 'none', spellcheck: 'false',
        'aria-describedby': hint && `${id}-ayuda`, ...attributes
    });
    let control = input;
    if (type === 'password') {
        const toggle = el('button', {
            type: 'button', 'aria-label': 'Mostrar la contraseña',
            onclick() {
                const reveal = input.type === 'password';
                input.type = reveal ? 'text' : 'password';
                toggle.textContent = reveal ? 'Ocultar' : 'Mostrar';
                toggle.setAttribute('aria-label', reveal ? 'Ocultar la contraseña' : 'Mostrar la contraseña');
            }
        }, 'Mostrar');
        control = el('div', { class: 'password' }, input, toggle);
    }
    return el('div', { class: 'field' },
        el('label', { for: id }, label), control,
        hint && el('span', { class: 'hint', id: `${id}-ayuda` }, hint));
}

/**
 * @param {Object} options
 * @param {Object[]} options.fields - name, label, hint y atributos del input
 * @param {string} options.submit - texto del botón
 * @param {string} options.busy - texto mientras se envía
 * @param {(values: Object) => Promise<void>} options.onSubmit - si falla, se muestra el mensaje del error
 * @param {() => void} [options.onCancel]
 */
export function form({ fields, submit, busy, onSubmit, onCancel }) {
    const error = el('p', { class: 'form-error', role: 'alert' });
    const button = el('button', { class: 'button primary' }, submit);
    const node = el('form', {
        async onsubmit(event) {
            event.preventDefault();
            if (button.disabled) return;
            error.textContent = '';
            node.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
            button.disabled = true;
            button.textContent = busy;
            try {
                await onSubmit(Object.fromEntries(new FormData(node)));
            } catch (err) {
                if (!err.code) console.error(err);
                error.textContent = err.code ? err.message : 'Algo falló. Inténtalo de nuevo.';
                const input = node.elements[ERROR_FIELD[err.code]];
                input?.setAttribute('aria-invalid', 'true');
                input?.focus();
            } finally {
                button.disabled = false;
                button.textContent = submit;
            }
        }
    }, fields.map(field), error, el('div', { class: 'form-actions' },
        onCancel && el('button', { type: 'button', class: 'button', onclick: onCancel }, 'Cancelar'), button));
    return node;
}

// ---- Ventanas ----------------------------------------------------

export function openDialog(title, ...content) {
    const dialog = el('dialog', { 'aria-labelledby': 'dialog-title', onclose: () => dialog.remove() },
        el('h2', { id: 'dialog-title' }, title), ...content);
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
}

/** Ventana con formulario. Se cierra cuando onSubmit termina bien. */
export function formDialog(title, { text, ...options }) {
    const dialog = openDialog(title, text && el('p', {}, text), form({
        ...options,
        onCancel: () => dialog.close(),
        async onSubmit(values) {
            await options.onSubmit(values);
            dialog.close();
        }
    }));
    dialog.querySelector('input').select();
}

/** @returns {Promise<boolean>} */
export function confirmDialog(title, text, accept) {
    return new Promise(resolve => {
        const dialog = openDialog(title, el('p', {}, text), el('div', { class: 'form-actions' },
            el('button', { class: 'button', onclick: () => dialog.close() }, 'Cancelar'),
            el('button', { class: 'button danger', onclick: () => { resolve(true); dialog.close(); } }, accept)));
        dialog.addEventListener('close', () => resolve(false));
    });
}

// ---- Menús -------------------------------------------------------

/** @param {Array<[label: string, action: () => void]>} items */
export function menu(label, content, items) {
    const details = el('details', { class: 'menu' },
        el('summary', { 'aria-label': label }, content),
        el('div', {}, items.map(([text, action]) => el('button', {
            type: 'button',
            onclick() { details.open = false; action(); }
        }, text))));
    return details;
}

const closeMenus = except => document.querySelectorAll('.menu[open]').forEach(m => { if (m !== except) m.open = false; });
document.addEventListener('click', event => closeMenus(event.target.closest?.('.menu')));
document.addEventListener('keydown', event => {
    const open = document.querySelector('.menu[open]');
    if (event.key !== 'Escape' || !open) return;
    open.open = false;
    open.querySelector('summary').focus();
});

// ---- Aviso breve -------------------------------------------------

let toastTimer;

/** @param {{label: string, run: () => void}} [action] */
export function notify(text, action) {
    const toast = document.getElementById('toast');
    const hide = () => toast.replaceChildren();
    toast.replaceChildren(el('span', {}, text));
    if (action) toast.append(el('button', { class: 'link', onclick() { hide(); action.run(); } }, action.label));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hide, action ? 8_000 : 5_000);
}
