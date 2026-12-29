// Crea un enlace de un solo uso (1 hora) para quien perdió su contraseña Y su código.
//
//   npm run enlace-recuperacion -- correo@ejemplo.com            (cuentas reales)
//   npm run enlace-recuperacion -- correo@ejemplo.com --local    (pruebas)
//
// IMPORTANTE: quien reciba el enlace entra en la cuenta. Antes de enviarlo, confirma
// que hablas con su dueño por un medio que ya conocías, no por el que te escribió.

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { wranglerJs } from './wrangler.mjs';

const APP_URL = process.env.SKENECAD_URL || 'https://skenecad.lewop.workers.dev';
const args = process.argv.slice(2);
const local = args.includes('--local');
const email = (args.find(a => !a.startsWith('--')) || '').trim().toLowerCase();

if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    console.error('Uso: npm run enlace-recuperacion -- correo@ejemplo.com');
    process.exit(1);
}

const token = randomBytes(32).toString('hex');
const hash = createHash('sha256').update(token).digest('hex');
const sql = `INSERT INTO password_resets (token_hash, user_id, expires_at) SELECT '${hash}', id, ${Date.now() + 3_600_000} FROM users WHERE email = '${email}' RETURNING user_id`;

const params = ['d1', 'execute', 'DB', local ? '--local' : '--remote', '--json', '--command', sql];
if (process.env.WRANGLER_PERSIST) params.push('--persist-to', process.env.WRANGLER_PERSIST); // Base temporal de las pruebas
const output = execFileSync(process.execPath, [wranglerJs, ...params], { encoding: 'utf8' });

const { results } = JSON.parse(output.slice(output.indexOf('[')))[0];
if (!results.length) {
    console.error('No hay ninguna cuenta con ese correo.');
    process.exit(1);
}
console.log(`\nEnlace para ${email}. Vale 1 hora y se usa una sola vez:\n\n${local ? 'http://localhost:8787' : APP_URL}/#restablecer=${token}\n`);
