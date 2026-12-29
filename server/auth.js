// Cuentas y sesiones

import { ApiError, json, readJson } from './http.js';
import { checkLimits } from './limits.js';
import {
    sha256, randomHex, sameText, hashKey, newRecoveryCode, cleanRecoveryCode, PASSWORD_SCHEME
} from './crypto.js';

const DAY = 86_400_000;
const SESSION_DAYS = 30;
const TRASH_DAYS = 30;

// ---- Sesión -----------------------------------------------------

// __Host- impide que otro subdominio la sobrescriba. En http (desarrollo) no se admite.
const cookieName = url => (url.protocol === 'https:' ? '__Host-sesion' : 'sesion');

function sessionCookie(url, token, maxAge) {
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return `${cookieName(url)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function readToken(request, url) {
    const prefix = `${cookieName(url)}=`;
    const pair = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(prefix));
    return pair ? pair.slice(prefix.length) : null;
}

async function openSession({ env, url }, user, extra = {}, status = 200) {
    const token = randomHex();
    const now = Date.now();
    await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
        .bind(await sha256(token), user.id, now, now + SESSION_DAYS * DAY).run();
    return json({ user: publicUser(user), ...extra }, status, {
        'set-cookie': sessionCookie(url, token, SESSION_DAYS * 86_400)
    });
}

/** Usuario de la petición, o error 401. Alarga la sesión mientras se usa. */
export async function requireUser(ctx) {
    const { request, env, url } = ctx;
    const token = readToken(request, url);
    const now = Date.now();
    const row = token && await env.DB.prepare(
        `SELECT u.*, s.token_hash, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`
    ).bind(await sha256(token), now).first();
    if (!row) throw new ApiError(401, 'sesion', 'Inicia sesión para continuar.');

    if (row.expires_at - now < (SESSION_DAYS - 1) * DAY) { // Como mucho, una escritura al día
        ctx.waitUntil(env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
            .bind(now + SESSION_DAYS * DAY, row.token_hash).run());
        ctx.renewCookie = sessionCookie(url, token, SESSION_DAYS * 86_400);
    }
    return row;
}

const publicUser = ({ id, email, username }) => ({ id, email, username });

// ---- Validación -------------------------------------------------

function parseEmail(value) {
    const email = String(value || '').trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new ApiError(400, 'correo', 'Escribe un correo válido.');
    }
    return email;
}

function parseUsername(value) {
    const username = String(value || '').normalize('NFC').trim();
    if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]{2,29}$/u.test(username)) {
        throw new ApiError(400, 'usuario', 'El nombre de usuario debe tener de 3 a 30 letras, números, puntos o guiones.');
    }
    return username;
}

function parseKey(value) {
    if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) {
        throw new ApiError(400, 'datos', 'Los datos enviados no son válidos.');
    }
    return value;
}

async function assertPassword(user, key) {
    if (!sameText(await hashKey(parseKey(key), user.password_salt), user.password_hash)) {
        throw new ApiError(403, 'clave', 'La contraseña actual no es correcta.');
    }
}

const clientIp = request => request.headers.get('cf-connecting-ip') || 'local';

// ---- Rutas ------------------------------------------------------

export async function signup(ctx) {
    const { request, env } = ctx;
    const body = await readJson(request);
    const email = parseEmail(body.email);
    const username = parseUsername(body.username);
    const key = parseKey(body.key);
    const limits = await checkLimits(env.DB, [['alta-ip', clientIp(request), 10, 60]]);
    await limits.hit();

    const taken = await env.DB.prepare('SELECT email FROM users WHERE email = ? OR username = ?').bind(email, username).all();
    if (taken.results.some(u => u.email === email)) throw new ApiError(409, 'correo', 'Ya existe una cuenta con ese correo.');
    if (taken.results.length) throw new ApiError(409, 'usuario', 'Ese nombre de usuario ya está en uso.');

    const now = Date.now();
    const user = { id: crypto.randomUUID(), email, username };
    const salt = randomHex(16);
    const recoveryCode = newRecoveryCode();
    try {
        await env.DB.prepare(
            `INSERT INTO users (id, email, username, password_salt, password_hash, password_scheme, recovery_hash, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(user.id, email, username, salt, await hashKey(key, salt), PASSWORD_SCHEME,
            await sha256(cleanRecoveryCode(recoveryCode)), now, now).run();
    } catch (err) { // Dos altas a la vez con los mismos datos
        if (String(err).includes('UNIQUE')) throw new ApiError(409, 'correo', 'Ese correo o nombre de usuario ya está en uso.');
        throw err;
    }
    return openSession(ctx, user, { recoveryCode }, 201);
}

export async function login(ctx) {
    const { request, env } = ctx;
    const body = await readJson(request);
    const email = parseEmail(body.email);
    const key = parseKey(body.key);
    const ip = clientIp(request);
    const limits = await checkLimits(env.DB, [
        ['entrar-correo-ip', `${email}|${ip}`, 8, 15],
        ['entrar-correo', email, 60, 60],
        ['entrar-ip', ip, 40, 15]
    ]);

    const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    if (!user || !sameText(await hashKey(key, user.password_salt), user.password_hash)) {
        await limits.hit();
        throw new ApiError(401, 'credenciales', 'El correo o la contraseña no son correctos.');
    }
    ctx.waitUntil(cleanUp(env.DB, user.id));
    return openSession(ctx, user);
}

export async function logout({ request, env, url }) {
    const token = readToken(request, url);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(url, '', 0) });
}

export async function me(ctx) {
    return json({ user: publicUser(await requireUser(ctx)) });
}

/** Contraseña nueva con el código de recuperación. El código se gasta y se entrega otro. */
export async function recover(ctx) {
    const { request, env } = ctx;
    const body = await readJson(request);
    const email = parseEmail(body.email);
    const key = parseKey(body.key);
    const ip = clientIp(request);
    const limits = await checkLimits(env.DB, [['recuperar-correo', email, 20, 60], ['recuperar-ip', ip, 20, 60]]);

    const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    if (!user || !sameText(await sha256(cleanRecoveryCode(body.code)), user.recovery_hash)) {
        await limits.hit();
        throw new ApiError(401, 'codigo', 'El correo o el código de recuperación no son correctos.');
    }
    return replacePassword(ctx, user, key);
}

/** Enlace del administrador: a quién pertenece (el navegador necesita el correo para cifrar). */
export async function resetInfo({ request, env }) {
    const { token } = await readJson(request);
    return json({ email: (await findReset(env.DB, token)).email });
}

export async function reset(ctx) {
    const body = await readJson(ctx.request);
    const key = parseKey(body.key);
    return replacePassword(ctx, await findReset(ctx.env.DB, body.token), key);
}

async function findReset(db, token) {
    const user = await db.prepare(
        `SELECT u.* FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ? AND r.expires_at > ?`
    ).bind(await sha256(String(token || '')), Date.now()).first();
    if (!user) throw new ApiError(404, 'enlace', 'Este enlace ya se usó o venció. Pide uno nuevo.');
    return user;
}

export async function changePassword(ctx) {
    const user = await requireUser(ctx);
    const body = await readJson(ctx.request);
    await guardPassword(ctx, user, body.currentKey);
    return replacePassword(ctx, user, parseKey(body.key), { keepCode: true });
}

export async function renewRecoveryCode(ctx) {
    const user = await requireUser(ctx);
    const body = await readJson(ctx.request);
    await guardPassword(ctx, user, body.currentKey);
    const recoveryCode = newRecoveryCode();
    await ctx.env.DB.prepare('UPDATE users SET recovery_hash = ?, updated_at = ? WHERE id = ?')
        .bind(await sha256(cleanRecoveryCode(recoveryCode)), Date.now(), user.id).run();
    return json({ recoveryCode });
}

async function guardPassword({ env }, user, key) {
    const limits = await checkLimits(env.DB, [['confirmar', user.id, 10, 15]]);
    try {
        await assertPassword(user, key);
    } catch (err) {
        await limits.hit();
        throw err;
    }
}

/** Cambia la contraseña, cierra todas las sesiones y abre una nueva aquí. */
async function replacePassword(ctx, user, key, { keepCode = false } = {}) {
    const { DB } = ctx.env;
    const salt = randomHex(16);
    const recoveryCode = keepCode ? undefined : newRecoveryCode();
    await DB.batch([
        DB.prepare(
            `UPDATE users SET password_salt = ?, password_hash = ?, password_scheme = ?, recovery_hash = ?, updated_at = ? WHERE id = ?`
        ).bind(salt, await hashKey(key, salt), PASSWORD_SCHEME,
            keepCode ? user.recovery_hash : await sha256(cleanRecoveryCode(recoveryCode)), Date.now(), user.id),
        DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
        DB.prepare('DELETE FROM password_resets WHERE user_id = ?').bind(user.id)
    ]);
    return openSession(ctx, user, { recoveryCode });
}

/** Limpieza de lo vencido. Se hace al entrar para no depender de tareas programadas. */
function cleanUp(db, userId) {
    const now = Date.now();
    return db.batch([
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(userId, now),
        db.prepare('DELETE FROM password_resets WHERE expires_at < ?').bind(now),
        db.prepare('DELETE FROM rate_limits WHERE reset_at < ?').bind(now),
        db.prepare('DELETE FROM projects WHERE owner_id = ? AND deleted_at < ?').bind(userId, now - TRASH_DAYS * DAY)
    ]);
}
