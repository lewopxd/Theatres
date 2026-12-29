import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { startServer } from './servidor.mjs';

let server;
before(async () => { server = await startServer(8811); });
after(() => server?.stop());

const KEY = 'a'.repeat(64);
const KEY2 = 'b'.repeat(64);

/** Un navegador: recuerda su cookie */
function client() {
    let cookie = '';
    return async (method, path, body, headers = {}) => {
        const response = await fetch(`${server.base}/api${path}`, {
            method,
            headers: { origin: server.base, cookie, ...headers },
            body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
        });
        const set = response.headers.get('set-cookie');
        if (set) cookie = set.split(';')[0];
        const text = await response.text();
        const type = response.headers.get('content-type') || '';
        return { status: response.status, data: type.includes('json') ? JSON.parse(text) : text, headers: response.headers, set };
    };
}

async function account(name) {
    const call = client();
    const { status, data, set } = await call('POST', '/cuenta/crear', { email: `${name}@Prueba.co`, username: name, key: KEY });
    assert.equal(status, 201, JSON.stringify(data));
    return { call, code: data.recoveryCode, user: data.user, set, email: `${name.toLowerCase()}@prueba.co` };
}

test('crear cuenta, entrar y salir', async () => {
    const { call, user, code, set } = await account('Ana');
    assert.equal(user.email, 'ana@prueba.co');
    assert.match(code, /^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/);
    assert.match(set, /HttpOnly; SameSite=Lax/);
    assert.equal((await call('GET', '/cuenta')).data.user.username, 'Ana');

    await call('POST', '/cuenta/salir', {});
    assert.equal((await call('GET', '/cuenta')).status, 401);
    assert.equal((await call('POST', '/cuenta/entrar', { email: 'ANA@prueba.co ', key: KEY })).status, 200);
    assert.equal((await call('GET', '/cuenta')).status, 200);

    const wrong = await client()('POST', '/cuenta/entrar', { email: 'ana@prueba.co', key: KEY2 });
    const unknown = await client()('POST', '/cuenta/entrar', { email: 'nadie@prueba.co', key: KEY });
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong.data, unknown.data, 'no revela si el correo existe');

    const again = client();
    assert.equal((await again('POST', '/cuenta/crear', { email: 'ana@prueba.co', username: 'otra', key: KEY })).data.error, 'correo');
    assert.equal((await again('POST', '/cuenta/crear', { email: 'x@prueba.co', username: 'ANA', key: KEY })).data.error, 'usuario');
    assert.equal((await again('POST', '/cuenta/crear', { email: 'mal', username: 'yo', key: KEY })).status, 400);
});

test('recuperar la contraseña con el código', async () => {
    const { call, code, email } = await account('Beto');
    const messy = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
    const other = client();
    assert.equal((await other('POST', '/cuenta/recuperar', { email, code: 'AAAA-AAAA-AAAA-AAAA-AAAA', key: KEY2 })).status, 401);

    const done = await other('POST', '/cuenta/recuperar', { email, code: messy, key: KEY2 });
    assert.equal(done.status, 200);
    assert.notEqual(done.data.recoveryCode, code);
    assert.equal((await other('GET', '/cuenta')).status, 200, 'queda dentro');
    assert.equal((await call('GET', '/cuenta')).status, 401, 'cierra las demás sesiones');
    assert.equal((await client()('POST', '/cuenta/entrar', { email, key: KEY })).status, 401, 'la anterior ya no sirve');
    assert.equal((await client()('POST', '/cuenta/recuperar', { email, code, key: KEY })).status, 401, 'el código se gasta');
});

test('enlace del administrador para quien perdió todo', async () => {
    const { email } = await account('Caro');
    const run = who => execFileSync(process.execPath, ['scripts/enlace-recuperacion.mjs', who, '--local'], { env: server.env, encoding: 'utf8', stdio: 'pipe' });
    const token = run(email).match(/#restablecer=([0-9a-f]{64})/)[1];
    assert.throws(() => run('nadie@prueba.co'));

    const call = client();
    assert.equal((await call('POST', '/cuenta/enlace', { token })).data.email, email);
    assert.equal((await call('POST', '/cuenta/restablecer', { token, key: KEY2 })).status, 200);
    assert.equal((await call('POST', '/cuenta/restablecer', { token, key: KEY })).status, 404, 'un solo uso');
    assert.equal((await client()('POST', '/cuenta/entrar', { email, key: KEY2 })).status, 200);
});

test('cambiar contraseña y renovar el código', async () => {
    const { call, email, code } = await account('Dora');
    assert.equal((await call('POST', '/cuenta/clave', { currentKey: KEY2, key: KEY2 })).status, 403);
    assert.equal((await call('POST', '/cuenta/clave', { currentKey: KEY, key: KEY2 })).status, 200);
    assert.equal((await call('GET', '/cuenta')).status, 200);
    const renewed = await call('POST', '/cuenta/codigo', { currentKey: KEY2 });
    assert.equal(renewed.status, 200);
    assert.equal((await client()('POST', '/cuenta/recuperar', { email, code, key: KEY })).status, 401);
    assert.equal((await client()('POST', '/cuenta/recuperar', { email, code: renewed.data.recoveryCode, key: KEY })).status, 200);
});

test('frena los intentos repetidos y las peticiones de otros sitios', async () => {
    const { email, call } = await account('Eva');
    const attacker = client();
    let last;
    for (let i = 0; i < 9; i++) last = await attacker('POST', '/cuenta/entrar', { email, key: KEY2 });
    assert.equal(last.status, 429);
    assert.equal((await call('POST', '/proyectos', { name: 'x' }, { origin: 'https://otro.sitio' })).status, 403);
    assert.equal((await call('GET', '/no-existe')).status, 404);
});

test('gestión de proyectos, separada por usuario', async () => {
    const { call } = await account('Fede');
    const { call: stranger } = await account('Gina');
    const { data: { project } } = await call('POST', '/proyectos', { name: '  Hamlet   en la playa ' });
    assert.equal(project.name, 'Hamlet en la playa');
    assert.equal((await call('POST', '/proyectos', { name: ' ' })).status, 400);
    const path = `/proyectos/${project.id}`;

    const save = (c, revision, saveId, content) => c('PUT', `${path}/contenido`, content, { 'x-revision': String(revision), 'x-save-id': saveId });
    for (const [method, sub, body] of [['GET', ''], ['PATCH', '', { name: 'robado' }], ['DELETE', ''], ['POST', '/duplicar', {}], ['GET', '/contenido']]) {
        assert.equal((await stranger(method, path + sub, body)).status, 404, `${method} ${sub} ajeno`);
    }
    assert.equal((await save(stranger, 0, 'ajeno-0001', 'x')).status, 404);
    assert.equal((await client()('GET', '/proyectos')).status, 401);

    assert.equal((await save(call, 0, 'guardado-1', 'uno')).data.revision, 1);
    assert.equal((await save(call, 0, 'guardado-1', 'uno')).data.revision, 1, 'reintentar no crea conflicto');
    const conflict = await save(call, 0, 'guardado-2', 'dos');
    assert.equal(conflict.status, 409);
    assert.equal(conflict.data.revision, 1);
    const content = await call('GET', `${path}/contenido`);
    assert.equal(content.data, 'uno');
    assert.equal(content.headers.get('x-revision'), '1');
    assert.equal((await save(call, 1, 'grande-001', 'x'.repeat(1_900_001))).status, 413);
    assert.equal((await save(call, 1, 'grande-002', 'x'.repeat(1_900_000))).status, 200, 'cabe el máximo anunciado');

    assert.equal((await call('PATCH', path, { name: 'Hamlet' })).status, 200);
    const copy = (await call('POST', `${path}/duplicar`, {})).data.project;
    assert.equal(copy.name, 'Hamlet (copia)');
    assert.equal((await call('GET', `/proyectos/${copy.id}/contenido`)).data.length, 1_900_000);

    assert.equal((await call('DELETE', path)).status, 404, 'no se borra sin pasar por la papelera');
    await call('PATCH', path, { trashed: true });
    assert.equal((await call('GET', path)).status, 404);
    assert.equal((await save(call, 2, 'guardado-3', 'z')).status, 404);
    assert.ok((await call('GET', '/proyectos')).data.projects.find(p => p.id === project.id).deletedAt);
    await call('PATCH', path, { trashed: false });
    assert.equal((await call('GET', path)).data.project.revision, 2);
    await call('PATCH', path, { trashed: true });
    assert.equal((await call('DELETE', path)).status, 200);
    assert.deepEqual((await call('GET', '/proyectos')).data.projects.map(p => p.id), [copy.id]);
});
