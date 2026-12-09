// Runs every e2e script against the fake Gmail page (fake-gmail.html) with the
// built extension (.output/chrome-mv3, so run `npm run build` first).
// A script fails when it exits non-zero, times out, prints a line "FAIL", or
// reports page errors ("errors [...]" / "errs":[...] not empty).
// Usage: node e2e/run-all.mjs [name ...]   e.g. node e2e/run-all.mjs archive scan
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(dir, '../.output/chrome-mv3');
const fixture = path.join(dir, 'fake-gmail.html');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-e2e-'));
// Scripts whose 4th argument is not an output folder.
const noOut = new Set(['log-open']);
const TIMEOUT_MS = 150_000;

if (!fs.existsSync(path.join(ext, 'manifest.json'))) {
  console.error(`No build at ${ext}. Run "npm run build" first.`);
  process.exit(2);
}

const only = process.argv.slice(2);
const names = fs.readdirSync(dir)
  .filter((f) => f.endsWith('.mjs') && f !== 'run-all.mjs')
  .map((f) => f.slice(0, -4))
  .filter((n) => !only.length || only.includes(n))
  .sort();

function run(name) {
  return new Promise((resolve) => {
    const args = [path.join(dir, `${name}.mjs`), ext, fixture];
    if (!noOut.has(name)) args.push(out);
    const start = Date.now();
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (d) => (log += d));
    child.stderr.on('data', (d) => (log += d));
    const timer = setTimeout(() => { log += `\n[run-all] timed out after ${TIMEOUT_MS / 1000}s`; child.kill('SIGKILL'); }, TIMEOUT_MS);
    child.on('close', (code) => {
      clearTimeout(timer);
      const reasons = [];
      if (code !== 0) reasons.push(`exit code ${code}`);
      if (/^FAIL\b/m.test(log)) reasons.push('printed FAIL');
      if (/^errors \[(?!\])/m.test(log) || /"errs":\[(?!\])/.test(log)) reasons.push('page errors');
      resolve({ name, ok: !reasons.length, reasons, log, secs: Math.round((Date.now() - start) / 1000) });
    });
  });
}

let failed = 0;
for (const name of names) {
  const r = await run(name);
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${name} (${r.secs}s)${r.ok ? '' : ': ' + r.reasons.join(', ')}`);
  if (!r.ok) { failed++; console.log(r.log.split('\n').map((l) => '     | ' + l).join('\n')); }
}
console.log(`\n${names.length - failed} of ${names.length} e2e scripts passed. Screenshots: ${out}`);
process.exit(failed ? 1 : 0);
