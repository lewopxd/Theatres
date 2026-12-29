// Utilidades HTTP compartidas

export class ApiError extends Error {
    constructor(status, code, message, extra = {}) {
        super(message);
        Object.assign(this, { status, code, extra });
    }
}

export const json = (data, status = 200, headers = {}) =>
    new Response(JSON.stringify(data), {
        status,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
    });

export async function readJson(request) {
    const text = await readText(request, 10_000);
    try {
        const data = JSON.parse(text);
        if (data && typeof data === 'object') return data;
    } catch { /* cae abajo */ }
    throw new ApiError(400, 'datos', 'Los datos enviados no son válidos.');
}

export async function readText(request, maxLength) {
    const tooBig = () => new ApiError(413, 'tamano', 'El contenido es demasiado grande.');
    if (Number(request.headers.get('content-length')) > maxLength) throw tooBig();
    const text = await request.text();
    if (text.length > maxLength) throw tooBig();
    return text;
}

/**
 * Solo se aceptan cambios pedidos desde la propia app. Junto con la cookie
 * SameSite, impide que otra página actúe en nombre del usuario.
 */
export function assertSameOrigin(request, url) {
    if (request.method === 'GET') return;
    if (request.headers.get('origin') !== url.origin) {
        throw new ApiError(403, 'origen', 'Petición rechazada.');
    }
}
