// Límite de intentos, para frenar a quien prueba contraseñas o crea cuentas en masa

import { ApiError } from './http.js';
import { sha256 } from './crypto.js';

const MINUTE = 60_000;

/**
 * @param {D1Database} db
 * @param {Array<[name: string, value: string, max: number, minutes: number]>} rules
 * @returns {Promise<{hit: () => Promise<void>}>} hit() cuenta un intento
 */
export async function checkLimits(db, rules) {
    const now = Date.now();
    const keys = await Promise.all(rules.map(([name, value]) => sha256(`${name}:${value}`)));
    const { results } = await db.prepare(
        `SELECT key, count, reset_at FROM rate_limits WHERE key IN (${keys.map(() => '?').join()}) AND reset_at > ?`
    ).bind(...keys, now).all();

    for (const row of results) {
        if (row.count >= rules[keys.indexOf(row.key)][2]) {
            const minutes = Math.ceil((row.reset_at - now) / MINUTE);
            throw new ApiError(429, 'intentos', `Demasiados intentos. Vuelve a probar en ${minutes} min.`);
        }
    }

    return {
        hit: () => db.batch(rules.map(([, , , minutes], i) => db.prepare(
            `INSERT INTO rate_limits (key, count, reset_at) VALUES (?1, 1, ?2)
             ON CONFLICT (key) DO UPDATE SET
                count    = CASE WHEN reset_at > ?3 THEN count + 1 ELSE 1 END,
                reset_at = CASE WHEN reset_at > ?3 THEN reset_at ELSE ?2 END`
        ).bind(keys[i], now + minutes * MINUTE, now)))
    };
}
