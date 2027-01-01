// Local Windows workaround: workerd cannot create its temporary directories under
// the machine's default TEMP when it is locked down. Keeping the runtime temp
// folder inside the project also makes local runs self-contained and easy to clean.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = path.join(root, '.wrangler', 'temp');
fs.mkdirSync(temp, { recursive: true });

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scripts/run-with-temp.mjs <command> [...args]');
  process.exit(2);
}
const command = args[0];
const bin = path.join(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? `${command}.cmd` : command,
);
const child = spawn(bin, args.slice(1), {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
  shell: process.platform === 'win32',
});
child.on('error', (error) => {
  console.error(error);
  process.exit(1);
});
child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});

