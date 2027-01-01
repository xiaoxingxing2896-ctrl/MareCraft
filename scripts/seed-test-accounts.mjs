// Seeds the three documented test accounts. Intended for local/test environments only.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = path.join(root, '.wrangler', 'temp');
fs.mkdirSync(temp, { recursive: true });

const remote = process.argv.includes('--remote');
const password = process.env.TEST_INIT_PASSWORD || 'McMapTest123';
const accounts = [
  ['owner@test.local', 'test_owner', 'owner'],
  ['admin@test.local', 'test_admin', 'admin'],
  ['user@test.local', 'test_user', 'user'],
];

function hashPassword(value) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(value, salt, 210000, 32, 'sha512');
  return `pbkdf2_sha512$210000$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function quote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

const now = new Date().toISOString();
const statements = ['DELETE FROM rate_limits;'];
for (const [email, username, role] of accounts) {
  const id = crypto.randomUUID();
  statements.push(
    `INSERT INTO users (id, email, username, password_hash, role, email_verified, is_demo, created_at, updated_at)
     VALUES (${quote(id)}, ${quote(email)}, ${quote(username)}, ${quote(hashPassword(password))}, ${quote(role)}, 1, 1, ${quote(now)}, ${quote(now)})
     ON CONFLICT(email) DO UPDATE SET
       username = excluded.username,
       password_hash = excluded.password_hash,
       role = excluded.role,
       email_verified = 1,
       is_demo = 1,
       updated_at = ${quote(now)};`,
  );
  statements.push(
    `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ${quote(email)});`,
  );
}

if (remote) {
  console.warn('WARNING: --remote writes known test accounts to the remote database. Use only on a test deployment.');
}

const sqlPath = path.join(root, '.wrangler', 'seed-test.sql');
fs.writeFileSync(sqlPath, statements.join('\n') + '\n', 'utf8');

const args = ['wrangler', 'd1', 'execute', 'DB', remote ? '--remote' : '--local', '--file', sqlPath];
const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
