import { mkdirSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const storage = globalThis as typeof globalThis & { marecraftDb?: DatabaseSync }

export function getDb() {
  if (storage.marecraftDb) return storage.marecraftDb
  // Nuxt preview starts Nitro with .output as its working directory.
  const cwd = process.cwd()
  const directory = resolve(basename(cwd) === '.output' ? dirname(cwd) : cwd, '.data')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(resolve(directory, 'marecraft.sqlite'))
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
      email_verified_at TEXT,
      password_hash TEXT NOT NULL,
      avatar TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
      disabled INTEGER NOT NULL DEFAULT 0,
      revision INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email <> '';
    CREATE TABLE IF NOT EXISTS avatars (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      name TEXT UNIQUE NOT NULL, image BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS smtp_settings (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_settings (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS email_verifications (
      email TEXT NOT NULL COLLATE NOCASE, purpose TEXT NOT NULL, user_id INTEGER NOT NULL DEFAULT 0,
      nonce TEXT NOT NULL, code_hash TEXT NOT NULL, sent_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(email,purpose,user_id)
    );
    CREATE TABLE IF NOT EXISTS oauth_accounts (
      provider TEXT NOT NULL, provider_user_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL, PRIMARY KEY(provider, provider_user_id)
    );
    CREATE TABLE IF NOT EXISTS history_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, author_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT,
      revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS history_images (
      id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id),
      post_id INTEGER REFERENCES history_posts(id) ON DELETE CASCADE,
      position INTEGER, created_at INTEGER NOT NULL, name TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
      image BLOB NOT NULL, thumbnail BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS history_images_post ON history_images(post_id,position);
    CREATE TABLE IF NOT EXISTS terrain_settings (
      id INTEGER PRIMARY KEY CHECK(id=1), source TEXT NOT NULL CHECK(source IN ('public','local'))
    );
    CREATE TABLE IF NOT EXISTS terrain_tiles (
      id TEXT PRIMARY KEY, world TEXT NOT NULL, x INTEGER NOT NULL, z INTEGER NOT NULL,
      image BLOB NOT NULL, UNIQUE(world,x,z)
    );
    CREATE TABLE IF NOT EXISTS map_markers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, author_id INTEGER NOT NULL REFERENCES users(id),
      world TEXT NOT NULL, x INTEGER NOT NULL, z INTEGER NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, icon TEXT NOT NULL,
      is_public INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS map_markers_world ON map_markers(world);
    CREATE TABLE IF NOT EXISTS transit (
      id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS wiki (
      id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS wiki_images (
      id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id),
      private_since INTEGER, image BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS wiki_images_visibility ON wiki_images(private_since,id);
  `)
  storage.marecraftDb = db
  return db
}

export function transaction<T>(db: DatabaseSync, action: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = action()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
