// dist/ is committed (the page loads it as is). This rebuilds src/ with the
// pinned TypeScript into a temp folder and fails if any file differs from
// dist/ — so a src/ edit without a rebuild, or a build with another tsc, is caught.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tsc = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
if (!fs.existsSync(tsc)) {
  console.error('check-dist: run `npm ci` first (typescript is pinned in package.json).');
  process.exit(2);
}
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pitchclass-dist-'));
const run = spawnSync(process.execPath, [tsc, '-p', path.join(ROOT, 'tsconfig.json'), '--outDir', out], { stdio: 'inherit' });
if (run.status !== 0) process.exit(run.status || 1);

const list = (dir) => fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const want = list(out), have = list(path.join(ROOT, 'dist'));
const problems = [];
for (const f of new Set([...want, ...have])) {
  if (!want.includes(f)) problems.push(`dist/${f} has no source in src/`);
  else if (!have.includes(f)) problems.push(`dist/${f} is missing — run npm run build`);
  else if (fs.readFileSync(path.join(out, f), 'utf8') !== fs.readFileSync(path.join(ROOT, 'dist', f), 'utf8')) {
    problems.push(`dist/${f} differs from a fresh build — run npm run build`);
  }
}
fs.rmSync(out, { recursive: true, force: true });
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`check-dist: dist/ matches a fresh build (${want.length} files)`);
