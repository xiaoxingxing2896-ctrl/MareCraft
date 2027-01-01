// Preflight check for production configuration and repository hygiene.
// Remote secrets and remote account cleanup still require the printed commands.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localMode = process.argv.includes('--local');
const failures = [];
const warnings = [];

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function git(args) {
  return spawnSync('git', args, { cwd: root, encoding: 'utf8' });
}

const wrangler = read('wrangler.jsonc');
if (/TEST_MODE|TEST_INIT_PASSWORD/.test(wrangler)) {
  failures.push('wrangler.jsonc contains TEST_MODE or TEST_INIT_PASSWORD.');
}
for (const email of ['owner@test.local', 'admin@test.local', 'user@test.local']) {
  if (wrangler.includes(email)) failures.push(`wrangler.jsonc contains test account ${email}.`);
}
if (/RESEND_API_KEY|EMAIL_FROM/.test(wrangler)) {
  failures.push('wrangler.jsonc appears to contain email credentials; use Worker secrets.');
}
const placeholderDatabase = /"database_id"\s*:\s*"7c9a1d2e-4f60-4b8a-9c31-2f5e6d7a8b9c"/.test(wrangler);
if (placeholderDatabase) {
  const message = 'wrangler.jsonc still uses the local placeholder D1 database_id.';
  if (localMode) warnings.push(`${message} Replace it before a remote deploy.`);
  else failures.push(`${message} Replace it before a production deploy.`);
}

const ignore = git(['check-ignore', '.dev.vars']);
if (ignore.status !== 0) failures.push('.dev.vars is not ignored by Git.');
const trackedDevVars = git(['ls-files', '.dev.vars', '.dev.vars.*']);
const trackedUnexpected = (trackedDevVars.stdout ?? '')
  .split(/\r?\n/)
  .filter(Boolean)
  .filter((file) => file !== '.dev.vars.example');
if (trackedUnexpected.length > 0) {
  failures.push(`Tracked local environment file(s): ${trackedUnexpected.join(', ')}`);
}

try {
  const example = read('.dev.vars.example');
  if (/RESEND_API_KEY[^\S\r\n]*=[^\S\r\n]*\S+/.test(example)) {
    failures.push('.dev.vars.example contains a non-empty RESEND_API_KEY value.');
  }
  if (/TEST_INIT_PASSWORD[^\S\r\n]*=[^\S\r\n]*McMapTest123/.test(example)) {
    failures.push('.dev.vars.example contains the documented shared test password.');
  }
} catch {
  failures.push('.dev.vars.example is missing.');
}

const secretsScan = git([
  'grep',
  '-n',
  '-I',
  '-E',
  '(^|[^A-Za-z0-9_])(re_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{20,}|-----BEGIN (RSA|OPENSSH|EC) PRIVATE KEY-----)',
]);
if (secretsScan.status === 0) {
  failures.push('Possible secret material found in tracked files:\n' + secretsScan.stdout.trim());
}

if (process.env.TEST_MODE === 'true') {
  warnings.push('The current shell has TEST_MODE=true; never deploy with this environment.');
}

for (const warning of warnings) console.warn(`WARN: ${warning}`);
for (const failure of failures) console.error(`FAIL: ${failure}`);

if (failures.length > 0) {
  console.error(`\nProduction preflight failed with ${failures.length} issue(s).`);
  process.exit(1);
}

console.log('Production preflight (local configuration and repository hygiene) passed.');
console.log(
  [
    'Remote items still requiring the production operator:',
    '  1. Replace the D1 placeholder and deploy the real migrations.',
    '  2. Set RESEND_API_KEY and EMAIL_FROM as Cloudflare secrets and confirm delivery.',
    '  3. Run: npm run db:cleanup:test -- --remote --confirm-remote',
    '  4. Confirm no TEST_MODE / TEST_INIT_PASSWORD secret exists and TEST_MODE is absent or false.',
    '  5. Only then run the production deploy; this local script does not verify remote secrets.',
  ].join('\n'),
);
