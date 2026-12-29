// Ejecuta el Wrangler instalado en el sistema (npm install -g wrangler).
// Lo busca con npm y no en el PATH: así no depende de cómo esté configurada la consola.
//
//   node scripts/wrangler.mjs dev

import { execSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const wranglerJs = join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'wrangler/bin/wrangler.js');

if (!existsSync(wranglerJs)) {
    console.error('Falta Wrangler. Instálalo con: npm install -g wrangler');
    process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const child = spawn(process.execPath, [wranglerJs, ...process.argv.slice(2)], { stdio: 'inherit' });
    process.on('SIGINT', () => {}); // Ctrl+C lo atiende Wrangler
    child.on('exit', code => process.exit(code ?? 1));
}
