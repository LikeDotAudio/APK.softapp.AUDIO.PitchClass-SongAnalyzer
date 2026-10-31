// The two live-event leaves: topics from display.json (one spelling), the payload
// shape with its version, and the publish through an APKBus-shaped stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createBusLink, topicsFrom, assayPayloads, PAYLOAD_VERSION } from '../dist/busLink.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../display.json', import.meta.url), 'utf8'));
const src = fs.readFileSync(new URL('../src/busLink.ts', import.meta.url), 'utf8');

const assay = {
  chroma: Float64Array.from([1, 0, 0.5, 0, 0.8, 0.3, 0, 0.9, 0, 0.4, 0, 0.2]),
  key: { pc: 0, mode: 0, conf: 0.8765, name: 'C major' },
  tempo: { bpm: 96.98123, conf: 1.23456 },
  dur: 10.12345
};

test('the topic is spelled once: display.json', () => {
  const t = topicsFrom(manifest);
  assert.equal(t.topic, manifest.topic);
  assert.deepEqual([t.chromagram, t.keyBpm], [`${manifest.topic}/chromagram`, `${manifest.topic}/key_bpm`]);
  for (const k of ['arraysIn', 'dataOut', 'dataChannels']) assert.ok(!(k in manifest), `${k}: no walker reads it`);
  assert.doesNotMatch(src, /APK\.audio\/Gui\/Display\/PitchClass/, 'no second spelling in busLink.ts');
  assert.equal(topicsFrom({}), null);
});

test('both payloads carry v and the documented keys; bpm is rounded', () => {
  const { chromagram, keyBpm } = assayPayloads(assay, 'demo', 123);
  assert.deepEqual(Object.keys(chromagram).sort(), ['at', 'pitchClasses', 'song', 'v', 'weights']);
  assert.deepEqual(Object.keys(keyBpm).sort(), ['at', 'bpm', 'durationSec', 'key', 'keyConfidence', 'song', 'tempoConfidence', 'v']);
  assert.equal(chromagram.v, PAYLOAD_VERSION);
  assert.equal(keyBpm.v, PAYLOAD_VERSION);
  assert.equal(chromagram.weights.length, 12);
  assert.deepEqual(Object.keys(chromagram.pitchClasses), ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']);
  assert.equal(keyBpm.bpm, 96.98);
  assert.equal(keyBpm.keyConfidence, 0.88);
  assert.equal(keyBpm.tempoConfidence, 1.23);
  assert.equal(keyBpm.durationSec, 10.123);
  const none = assayPayloads({ ...assay, key: null, tempo: null }, 's', 1).keyBpm;
  assert.equal(none.key, null);
  assert.equal(none.bpm, null);
});

function stubBus({ connected = false, refuse = false } = {}) {
  const published = []; const handlers = {};
  const link = { connected, url: 'ws://bench/mqtt', on(ev, fn) { handlers[ev] = fn; return link; },
    publish(t, p, o) { published.push([t, p, o]); return true; } };
  return { published, handlers, bus: { connect: async () => (refuse ? null : link) } };
}

test('publishAssay before the broker is up: held, then sent (not retained) on connect', async () => {
  const s = stubBus();
  const states = [];
  const link = createBusLink({ apkBus: () => s.bus, loadManifest: async () => manifest, now: () => 7 });
  link.publishAssay(assay, 'demo');
  await link.connect((st, why) => states.push(st));
  assert.equal(s.published.length, 0);
  s.handlers.connect('ws://bench/mqtt');
  assert.equal(link.state, 'live');
  assert.deepEqual(s.published.map(p => p[0]), [`${manifest.topic}/chromagram`, `${manifest.topic}/key_bpm`]);
  for (const [, payload, opts] of s.published) {
    assert.equal(opts.retain, false);
    assert.equal(payload.song, 'demo');
    assert.equal(payload.at, 7);
  }
  link.publishAssay(assay, 'again');
  assert.equal(s.published.length, 4);
  s.handlers.close();
  assert.equal(link.state, 'unavailable');
  assert.deepEqual(states.slice(0, 1), ['connecting']);
});

test('an already-connected (shared shell) link publishes at once', async () => {
  const s = stubBus({ connected: true });
  const link = createBusLink({ apkBus: () => s.bus, loadManifest: async () => manifest });
  await link.connect();
  link.publishAssay(assay, 'x');
  assert.equal(s.published.length, 2);
});

test('no helper, no broker or no manifest only changes the state', async () => {
  const a = createBusLink({ apkBus: () => undefined, loadManifest: async () => manifest });
  await a.connect();
  assert.equal(a.state, 'unavailable');
  assert.match(a.why, /apk-bus\.js/);
  const b = createBusLink({ apkBus: () => stubBus({ refuse: true }).bus, loadManifest: async () => manifest });
  await b.connect();
  assert.match(b.why, /no broker/);
  const c = createBusLink({ apkBus: () => stubBus().bus, loadManifest: async () => { throw new Error('404'); } });
  await c.connect();
  assert.match(c.why, /display\.json/);
  a.publishAssay(assay, 'x');   // does not throw
});

test('index.html loads the shared helper before the app', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const bus = html.indexOf('<script src="/FrontEnd/shared/apk-bus.js"></script>');
  assert.ok(bus > 0 && bus < html.indexOf('./dist/app.js'));
  assert.doesNotMatch(src, /mqtt\.min\.js|:9001|oa_bus_url|isLocalOrigin/, 'no private broker bootstrap left');
});
