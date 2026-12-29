// ============================================================
// Servidor de SkeneCAD (Cloudflare Worker)
// Los archivos de public/ se sirven sin pasar por aquí.
// Para agregar una ruta: una línea en ROUTES. ":id" llega como argumento.
// ============================================================

import { ApiError, json, assertSameOrigin } from './http.js';
import * as auth from './auth.js';
import * as projects from './projects.js';

const ROUTES = {
    'POST /api/cuenta/crear': auth.signup,
    'POST /api/cuenta/entrar': auth.login,
    'POST /api/cuenta/salir': auth.logout,
    'GET /api/cuenta': auth.me,
    'POST /api/cuenta/recuperar': auth.recover,
    'POST /api/cuenta/enlace': auth.resetInfo,
    'POST /api/cuenta/restablecer': auth.reset,
    'POST /api/cuenta/clave': auth.changePassword,
    'POST /api/cuenta/codigo': auth.renewRecoveryCode,

    'GET /api/proyectos': projects.list,
    'POST /api/proyectos': projects.create,
    'GET /api/proyectos/:id': projects.get,
    'PATCH /api/proyectos/:id': projects.update,
    'DELETE /api/proyectos/:id': projects.remove,
    'POST /api/proyectos/:id/duplicar': projects.duplicate,
    'GET /api/proyectos/:id/contenido': projects.getContent,
    'PUT /api/proyectos/:id/contenido': projects.putContent
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function findRoute(method, pathname) {
    let id;
    const path = pathname.split('/').map(part => (UUID.test(part) ? (id = part, ':id') : part)).join('/');
    return { handler: ROUTES[`${method} ${path}`], id };
}

export default {
    async fetch(request, env, execution) {
        const url = new URL(request.url);
        if (!url.pathname.startsWith('/api/')) return new Response('No encontrado', { status: 404 });

        try {
            const { handler, id } = findRoute(request.method, url.pathname);
            if (!handler) throw new ApiError(404, 'ruta', 'No encontrado.');
            assertSameOrigin(request, url);

            const ctx = { request, env, url, waitUntil: p => execution.waitUntil(p), renewCookie: null };
            const response = await handler(ctx, id);
            if (ctx.renewCookie && !response.headers.has('set-cookie')) response.headers.set('set-cookie', ctx.renewCookie);
            return response;
        } catch (err) {
            if (err instanceof ApiError) return json({ error: err.code, message: err.message, ...err.extra }, err.status);
            console.error(err);
            return json({ error: 'servidor', message: 'Algo falló en el servidor. Inténtalo de nuevo.' }, 500);
        }
    }
};
