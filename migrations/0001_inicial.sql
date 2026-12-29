-- Cuentas, sesiones y proyectos.
-- Fechas en milisegundos desde 1970. Los ids son UUID en texto.
-- Para cambiar la base: agrega un archivo 0002_*.sql. Nunca edites uno ya publicado.

CREATE TABLE users (
    id                TEXT PRIMARY KEY,
    email             TEXT NOT NULL UNIQUE,                  -- siempre en minúsculas
    username          TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_salt     TEXT NOT NULL,
    password_hash     TEXT NOT NULL,
    password_scheme   TEXT NOT NULL,                         -- permite endurecer el cifrado después
    recovery_hash     TEXT NOT NULL,
    email_verified_at INTEGER,                               -- reservado para cuando haya correo
    created_at        INTEGER NOT NULL,
    updated_at        INTEGER NOT NULL
);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Enlaces de un solo uso que genera el administrador
CREATE TABLE password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);

CREATE TABLE rate_limits (
    key      TEXT PRIMARY KEY,
    count    INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
);

CREATE TABLE projects (
    id         TEXT PRIMARY KEY,
    owner_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER                                       -- en la papelera
);
CREATE INDEX projects_owner ON projects(owner_id);

-- Contenido de un proyecto. Hoy, un documento 'puesta'. Las adaptaciones
-- serán más filas del mismo proyecto, con su teatro en `ref`.
CREATE TABLE documents (
    id         TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,
    ref        TEXT NOT NULL DEFAULT '',
    revision   INTEGER NOT NULL DEFAULT 0,                   -- sube en cada guardado
    save_id    TEXT,                                         -- último guardado: reconoce reintentos
    updated_at INTEGER NOT NULL,
    content    TEXT NOT NULL DEFAULT '',                     -- JSON, gzip y base64. Al final: es lo que más pesa
    UNIQUE (project_id, kind, ref)
);
