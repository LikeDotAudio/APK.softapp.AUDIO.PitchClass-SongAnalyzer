// WS-06 / WS-03: the two leaves are held to the contract, not restated.
// Imports the zod-free generated bundle from the checkout (contracts/generated/web),
// so a renamed root, a changed family or a changed retain class fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { topicsFrom } from '../dist/busLink.js';

let d = dirname(fileURLToPath(import.meta.url));
while (!existsSync(join(d, 'contracts/generated/web/apk-contracts.mjs'))) {
  const up = dirname(d);
  if (up === d) throw new Error('contracts/generated/web/apk-contracts.mjs not found above this repo');
  d = up;
}
const C = await import(pathToFileURL(join(d, 'contracts/generated/web/apk-contracts.mjs')).href);

const manifest = JSON.parse(fs.readFileSync(new URL('../display.json', import.meta.url), 'utf8'));
const src = fs.readFileSync(new URL('../src/busLink.ts', import.meta.url), 'utf8');
const t = topicsFrom(manifest);

test('display.json topic is the contract default Gui/Display/<id>', () => {
  assert.equal(manifest.topic, `${C.GUI_ROOT}/Display/${manifest.id}`);
});

test('both leaves parse as the contract gui family', () => {
  for (const leaf of [t.chromagram, t.keyBpm]) {
    const parsed = C.Topics.parse(leaf);
    assert.equal(parsed.kind, 'gui', `${leaf} parses as ${parsed.kind}`);
  }
});

test('publish retain flag matches the family retain class', () => {
  const cls = C.retainClassOf('gui');
  assert.equal(cls, 'live-event');
  assert.ok(!C.GUI_STATE_ROOTS.includes('Display'), 'Display is not a declared guiState root');
  const flags = [...src.matchAll(/link\.publish\([^)]*retain:\s*(true|false)/g)].map(m => m[1]);
  assert.equal(flags.length, 2);
  for (const f of flags) assert.equal(f, 'false', 'a live-event gui leaf is never retained');
});
