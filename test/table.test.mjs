// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
// THE ONE TABLE (ROAD-3494): the assay registers as APKTable 'pitchclass-assay'
// (dist/uiRenderer.js on the vendored apk-table, in a stub DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { loadApkTable, rowsOf } = require('./apk-table-shim.cjs');
const APP = new URL('..', import.meta.url).pathname;

test('the assay is APKTable pitchclass-assay: eight measures, pending until a source', async () => {
  const { window, document } = loadApkTable(APP + 'vendor/apk-table/apk-table.js');
  globalThis.APKTable = window.APKTable;
  globalThis.document = document;
  const { UiRenderer, METRICS, assayRows } = await import('../dist/uiRenderer.js');
  const div = () => document.createElement('div');
  const ui = new UiRenderer(div(), div(), div(), div());
  const t = window.APKTable.get('pitchclass-assay');
  assert.ok(t, 'registers');
  assert.deepEqual(rowsOf(t).map((r) => r[0]), METRICS.map((m) => m.label + m.note));
  const cell = t.el.querySelector('tbody').children[0].children[1];
  assert.ok(cell.classList.contains('pend') && cell.classList.contains('src'));
  assert.equal(ui.constructor.name, 'UiRenderer');
  const rows = assayRows(null, null);
  assert.ok(rows.every((r) => r.sv === '—' && r.fate === '—' && r.fateCls === 'chip none'));
  delete globalThis.APKTable; delete globalThis.document;
});

test('index.html loads the vendored table and draws no <table> itself', () => {
  const html = fs.readFileSync(APP + 'index.html', 'utf8');
  assert.match(html, /vendor\/apk-table\/apk-table\.js/);
  assert.doesNotMatch(html, /<table|createElement\(['"]table/);
});
