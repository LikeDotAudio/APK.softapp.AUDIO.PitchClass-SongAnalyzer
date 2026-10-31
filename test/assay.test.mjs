// The song assay and the tempo detector, against signals with known answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAudioBuffer, dbOf } from '../dist/assayEngine.js';
import { detectTempo } from '../dist/tempoDetector.js';

// analyzeAudioBuffer yields to the page with requestAnimationFrame; under Node, a macrotask.
globalThis.requestAnimationFrame ??= (fn) => setImmediate(fn);

const SR = 48000;

function buffer(L, R = null) {
  return { sampleRate: SR, length: L.length, numberOfChannels: R ? 2 : 1, duration: L.length / SR,
           getChannelData: (c) => (c === 0 ? L : R) };
}
const assayOf = (buf) => new Promise((resolve) => analyzeAudioBuffer(buf, () => {}, resolve));

// Short decaying noise bursts every 60/bpm seconds.
function clickTrack(bpm, seconds) {
  const out = new Float32Array(Math.round(SR * seconds));
  const every = SR * 60 / bpm;
  let x = 7;
  for (let start = 0; start < out.length; start += every) {
    for (let i = 0; i < 400 && start + i < out.length; i++) {
      x = (x * 1103515245 + 12345) % 2147483648;
      out[Math.floor(start) + i] = (x / 2147483648 - 0.5) * Math.exp(-i / 80);
    }
  }
  return out;
}

test('a click track at 120 BPM measures 120 BPM', async () => {
  const a = await assayOf(buffer(clickTrack(120, 12)));
  assert.ok(a.tempo, 'a tempo was found');
  assert.ok(Math.abs(a.tempo.bpm - 120) < 2, `bpm ${a.tempo.bpm}`);
  assert.ok(a.tempo.conf > 1, `confidence ${a.tempo.conf}`);
});

test('a click track at 90 BPM measures 90 BPM', async () => {
  const a = await assayOf(buffer(clickTrack(90, 12)));
  assert.ok(Math.abs(a.tempo.bpm - 90) < 2, `bpm ${a.tempo.bpm}`);
});

test('detectTempo folds into 70–180 and refuses too-short input', () => {
  const frameRate = 100;
  const flux = new Float32Array(2000);
  for (let i = 0; i < flux.length; i += 100) flux[i] = 1;     // one onset per second = 60 BPM
  const t = detectTempo(flux, frameRate);
  assert.ok(Math.abs(t.bpm - 120) < 1, `60 BPM folds to ${t.bpm}`);
  assert.equal(detectTempo(new Float32Array(10), frameRate), null);
});

test('levels, stereo and key of a stereo A-major scale (tonic weighted)', async () => {
  const n = SR * 4;
  const L = new Float32Array(n), R = new Float32Array(n);
  // A major scale; weights follow the tonal hierarchy (tonic, fifth, third strongest).
  // Played from A5 (880 Hz): at 48 kHz the 2048-point frames have 23.4 Hz bins, finer
  // than a semitone only from roughly 400 Hz up — see KNOWN_ISSUES (low-note chroma).
  const notes = [[220, 1.0], [246.94, 0.35], [277.18, 0.7], [293.66, 0.5], [329.63, 0.8], [369.99, 0.35], [415.30, 0.3]]
    .map(([hz, w]) => [hz * 4, w]);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let v = 0;
    for (const [hz, w] of notes) v += w * Math.sin(2 * Math.PI * hz * t);
    v *= 0.2;
    L[i] = v; R[i] = v;
  }
  const a = await assayOf(buffer(L, R));
  assert.equal(a.stereo, true);
  assert.ok(a.corr > 0.999, `L=R correlation ${a.corr}`);
  assert.ok(a.peak <= 0 && a.peak > -6, `peak ${a.peak}`);
  assert.ok(a.rms < a.peak, 'rms below peak');
  assert.ok(Math.abs(a.crest - (a.peak - a.rms)) < 1e-9);
  assert.equal(a.key.name.replace('♯', '#'), 'A major');
  assert.ok(Math.abs(a.dur - 4) < 1e-9);
});

test('dbOf of full scale is 0 dB', () => {
  assert.equal(dbOf(1), 0);
});
