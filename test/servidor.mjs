// Arranca el servidor real con una base de datos local y temporal

import { spawn, execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wranglerJs } from '../scripts/wrangler.mjs';

export async function startServer(port) {
    const persist = mkdtempSync(join(tmpdir(), 'skenecad-'));
    const env = { ...process.env, WRANGLER_PERSIST: persist, WRANGLER_SEND_METRICS: 'false', CI: '1' };
    execFileSync(process.execPath, [wranglerJs, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist], { env, stdio: 'pipe' });

    let log = '';
    const child = spawn(process.execPath, [wranglerJs, 'dev', '--port', String(port), '--inspector-port', String(port + 1000), '--persist-to', persist, '--show-interactive-dev-session=false'], { env });
    child.stdout.on('data', d => { log += d; });
    child.stderr.on('data', d => { log += d; });

    const base = `http://localhost:${port}`;
    const deadline = Date.now() + 40_000;
    while (true) {
        const ready = await fetch(`${base}/api/cuenta`).then(r => r.status === 401, () => false);
        if (ready) break;
        if (Date.now() > deadline) throw new Error(`El servidor no arrancó:\n${log}`);
        await new Promise(r => setTimeout(r, 200));
    }

    return {
        base,
        env,
        log: () => log,
        async stop() {
            if (process.platform === 'win32') execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
            else child.kill();
            await new Promise(r => setTimeout(r, 500));
            rmSync(persist, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
        }
    };
}
