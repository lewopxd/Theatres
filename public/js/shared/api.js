// ============================================================
// api — Peticiones al servidor de SkeneCAD
// ============================================================

export class ApiFailure extends Error {
    /** status 0: no respondió el servidor de SkeneCAD (code 'red' o 'sin-servidor') */
    constructor(status, code, message, data = {}) {
        super(message);
        Object.assign(this, { status, code, data });
    }

    /** true si conviene volver a intentarlo más tarde */
    get temporary() {
        return this.status === 0 || this.status === 429 || this.status >= 500;
    }
}

/**
 * @param {string} method
 * @param {string} path - sin /api
 * @param {Object|string} [body] - un texto se envía tal cual
 * @param {RequestInit} [options]
 * @returns {Promise<any>} JSON, o texto si la respuesta no es JSON
 */
export async function api(method, path, body, options = {}) {
    let response;
    let content;
    try {
        response = await fetch(`/api${path}`, {
            method,
            body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
            ...options
        });
        content = await response.text();
    } catch {
        throw new ApiFailure(0, 'red', 'No hay conexión con el servidor.');
    }

    const type = response.headers.get('content-type') || '';
    // La API nunca responde HTML: contestó otro programa, como Live Server
    if (type.includes('html') && response.status < 500 && response.status !== 429) {
        throw new ApiFailure(0, 'sin-servidor', 'Esta página se abrió sin el servidor de SkeneCAD.');
    }
    let data = content;
    if (type.includes('json')) {
        try { data = JSON.parse(content); } catch { data = {}; }
    }
    if (!response.ok) {
        throw new ApiFailure(response.status, data.error || 'servidor', data.message || 'El servidor no pudo responder. Inténtalo de nuevo.', data);
    }
    return data;
}
