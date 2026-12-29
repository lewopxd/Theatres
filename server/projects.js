// Proyectos del usuario y su contenido

import { ApiError, json, readJson, readText } from './http.js';
import { requireUser } from './auth.js';

const MAX_PROJECTS = 200;
const MAX_CONTENT = 1_900_000; // D1 admite 2 MB por fila

const FIELDS = 'p.id, p.name, p.created_at AS createdAt, p.updated_at AS updatedAt, p.deleted_at AS deletedAt';
const notFound = () => new ApiError(404, 'proyecto', 'Este proyecto no existe o no es tuyo.');

function parseName(value) {
    const name = String(value || '').normalize('NFC').replace(/\s+/g, ' ').trim();
    if (!name || name.length > 80) throw new ApiError(400, 'nombre', 'El nombre debe tener entre 1 y 80 caracteres.');
    return name;
}

async function assertRoom(db, userId) {
    const { total } = await db.prepare('SELECT COUNT(*) AS total FROM projects WHERE owner_id = ?').bind(userId).first();
    if (total >= MAX_PROJECTS) {
        throw new ApiError(409, 'limite', `Llegaste al máximo de ${MAX_PROJECTS} proyectos, contando la papelera.`);
    }
}

export async function list(ctx) {
    const user = await requireUser(ctx);
    const { results } = await ctx.env.DB.prepare(`SELECT ${FIELDS} FROM projects p WHERE p.owner_id = ?`).bind(user.id).all();
    return json({ projects: results.sort((a, b) => b.updatedAt - a.updatedAt) });
}

export async function create(ctx) {
    const user = await requireUser(ctx);
    const { DB } = ctx.env;
    const name = parseName((await readJson(ctx.request)).name);
    await assertRoom(DB, user.id);
    const now = Date.now();
    const project = { id: crypto.randomUUID(), name, createdAt: now, updatedAt: now, deletedAt: null };
    await DB.batch([
        DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
            .bind(project.id, user.id, name, now, now),
        DB.prepare("INSERT INTO documents (id, project_id, kind, updated_at) VALUES (?, ?, 'puesta', ?)")
            .bind(crypto.randomUUID(), project.id, now)
    ]);
    return json({ project }, 201);
}

export async function get(ctx, id) {
    const user = await requireUser(ctx);
    const project = await ctx.env.DB.prepare(
        `SELECT ${FIELDS}, d.revision, d.save_id AS saveId FROM projects p
         JOIN documents d ON d.project_id = p.id AND d.kind = 'puesta'
         WHERE p.id = ? AND p.owner_id = ? AND p.deleted_at IS NULL`
    ).bind(id, user.id).first();
    if (!project) throw notFound();
    return json({ project });
}

/** Cambia el nombre, o lo manda a la papelera y lo saca de ella. */
export async function update(ctx, id) {
    const user = await requireUser(ctx);
    const body = await readJson(ctx.request);
    const now = Date.now();
    const db = ctx.env.DB;
    let query;
    if ('name' in body) {
        query = db.prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND deleted_at IS NULL')
            .bind(parseName(body.name), now, id, user.id);
    } else if (typeof body.trashed === 'boolean') {
        query = db.prepare('UPDATE projects SET deleted_at = ? WHERE id = ? AND owner_id = ?')
            .bind(body.trashed ? now : null, id, user.id);
    } else {
        throw new ApiError(400, 'datos', 'No hay nada que cambiar.');
    }
    if (!(await query.run()).meta.changes) throw notFound();
    return json({ ok: true });
}

/** Borrado definitivo: solo desde la papelera. */
export async function remove(ctx, id) {
    const user = await requireUser(ctx);
    const { meta } = await ctx.env.DB.prepare('DELETE FROM projects WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL')
        .bind(id, user.id).run();
    if (!meta.changes) throw notFound();
    return json({ ok: true });
}

export async function duplicate(ctx, id) {
    const user = await requireUser(ctx);
    const { DB } = ctx.env;
    await assertRoom(DB, user.id);
    const source = await DB.prepare('SELECT name FROM projects WHERE id = ? AND owner_id = ? AND deleted_at IS NULL')
        .bind(id, user.id).first();
    if (!source) throw notFound();

    const now = Date.now();
    const name = `${source.name.slice(0, 72)} (copia)`;
    const project = { id: crypto.randomUUID(), name, createdAt: now, updatedAt: now, deletedAt: null };
    await DB.batch([
        DB.prepare('INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
            .bind(project.id, user.id, name, now, now),
        // El contenido se copia dentro de la base, sin pasar por aquí
        DB.prepare(
            `INSERT INTO documents (id, project_id, kind, ref, revision, updated_at, content)
             SELECT lower(hex(randomblob(16))), ?, kind, ref, revision, ?, content FROM documents WHERE project_id = ?`
        ).bind(project.id, now, id)
    ]);
    return json({ project }, 201);
}

export async function getContent(ctx, id) {
    const user = await requireUser(ctx);
    const doc = await ctx.env.DB.prepare(
        `SELECT d.content, d.revision FROM documents d JOIN projects p ON p.id = d.project_id
         WHERE p.id = ? AND p.owner_id = ? AND p.deleted_at IS NULL AND d.kind = 'puesta'`
    ).bind(id, user.id).first();
    if (!doc) throw notFound();
    return new Response(doc.content, {
        headers: { 'content-type': 'text/plain', 'cache-control': 'no-store', 'x-revision': String(doc.revision) }
    });
}

/**
 * Guarda el contenido si parte de la última revisión. Si otro dispositivo guardó
 * antes, responde 409 y no pisa nada.
 */
export async function putContent(ctx, id) {
    const user = await requireUser(ctx);
    const { request, env: { DB } } = ctx;
    const base = Number(request.headers.get('x-revision') ?? NaN);
    const saveId = request.headers.get('x-save-id') || '';
    if (!Number.isInteger(base) || !/^[\w-]{8,64}$/.test(saveId)) throw new ApiError(400, 'datos', 'Faltan datos del guardado.');
    const content = await readText(request, MAX_CONTENT);

    const now = Date.now();
    const saved = await DB.prepare(
        `UPDATE documents SET content = ?, revision = revision + 1, save_id = ?, updated_at = ?
         WHERE project_id = ? AND kind = 'puesta' AND revision = ?
           AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND owner_id = ? AND deleted_at IS NULL)
         RETURNING revision`
    ).bind(content, saveId, now, id, base, id, user.id).first();

    if (saved) {
        ctx.waitUntil(DB.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').bind(now, id).run());
        return json({ revision: saved.revision });
    }

    const current = await DB.prepare(
        `SELECT d.revision, d.save_id FROM documents d JOIN projects p ON p.id = d.project_id
         WHERE p.id = ? AND p.owner_id = ? AND p.deleted_at IS NULL AND d.kind = 'puesta'`
    ).bind(id, user.id).first();
    if (!current) throw notFound();
    if (current.save_id === saveId) return json({ revision: current.revision }); // Reintento de un guardado que sí llegó
    throw new ApiError(409, 'conflicto', 'El proyecto cambió en otro dispositivo.', { revision: current.revision });
}
