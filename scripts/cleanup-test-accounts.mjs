// Removes all @test.local accounts (including the three documented ones) and
// their sessions/owned content. .test.local is reserved for local/test use.
// Intended for local test resets or a production launch after explicit confirmation.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = path.join(root, '.wrangler', 'temp');
fs.mkdirSync(temp, { recursive: true });

const args = process.argv.slice(2);
const remote = args.includes('--remote');
const confirmed =
  args.includes('--confirm-remote') || process.env.CONFIRM_TEST_ACCOUNT_CLEANUP === '1';
if (remote && !confirmed) {
  console.error(
    'Refusing to delete remote test accounts without --confirm-remote or CONFIRM_TEST_ACCOUNT_CLEANUP=1.',
  );
  process.exit(2);
}

const sql = [
  'DELETE FROM rate_limits;',
  "DELETE FROM users WHERE LOWER(email) LIKE '%@test.local';",
].join('\n');

const sqlPath = path.join(root, '.wrangler', 'cleanup-test-accounts.sql');
fs.writeFileSync(sqlPath, `${sql}\n`, 'utf8');
console.log(
  `${remote ? 'Remote' : 'Local'} cleanup will delete every @test.local account, including ` +
    'owner@test.local, admin@test.local and user@test.local. ' +
    'Owned rows with ON DELETE CASCADE are removed; tile uploader references are set to NULL.',
);

const result = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['wrangler', 'd1', 'execute', 'DB', remote ? '--remote' : '--local', '--file', sqlPath],
  {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
    shell: process.platform === 'win32',
  },
);
process.exit(result.status ?? 1);
