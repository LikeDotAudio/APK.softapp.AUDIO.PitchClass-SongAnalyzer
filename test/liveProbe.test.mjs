// node --test test/   — runs against the committed dist/, the code the page loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LiveProbe } from '../dist/liveProbe.js';
import { detectKey, pcOfHz } from '../dist/chromagram.js';

const SR = 48000;
const N = 2048;

function sine(hz, n = N, amp = 0.5) {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = amp * Math.sin(2 * Math.PI * hz * i / SR);
    return out;
}

function noise(seed = 1) {
    const out = new Float32Array(N);
    let x = seed;
    for (let i = 0; i < N; i++) { x = (x * 1103515245 + 12345) % 2147483648; out[i] = x / 2147483648 - 0.5; }
    return out;
}

test('the live row measures centroid, flatness and correlation, not constants', () => {
    const a = new LiveProbe(N, SR).measure(sine(1000), sine(1000));
    assert.ok(Math.abs(a.cent - 1000) < 60, `centroid ${a.cent}`);
    assert.ok(a.flat < 0.1, `flatness of a sine ${a.flat}`);
    assert.ok(a.corr > 0.999, `correlation of L=R ${a.corr}`);

    const b = new LiveProbe(N, SR).measure(sine(3000), sine(3000));
    assert.ok(Math.abs(b.cent - 3000) < 150, `centroid ${b.cent}`);
    assert.notEqual(Math.round(a.cent), Math.round(b.cent));

    const l = sine(1000);
    const r = l.map(v => -v);
    assert.ok(new LiveProbe(N, SR).measure(l, r).corr < -0.999);

    const w = new LiveProbe(N, SR).measure(noise(1), noise(7));
    assert.ok(w.flat > 0.3, `flatness of noise ${w.flat}`);
    assert.ok(Math.abs(w.corr) < 0.2, `correlation of two noises ${w.corr}`);
});

test('the live row claims no tempo and reports levels in dBFS', () => {
    const a = new LiveProbe(N, SR).measure(sine(440), sine(440), 12.5);
    assert.equal(a.tempo, null);
    assert.equal(a.dur, 12.5);
    assert.ok(Math.abs(a.peak - 20 * Math.log10(0.5)) < 0.1, `peak ${a.peak}`);
    assert.ok(Math.abs(a.rms - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.3, `rms ${a.rms}`);
});

test('silence is marked silent and adds nothing to the chroma', () => {
    const z = new Float32Array(N);
    const a = new LiveProbe(N, SR).measure(z, z);
    assert.equal(a.silent, true);
    assert.equal(a.chroma.reduce((s, v) => s + v, 0), 0);
});

test('pitch classes and key: A is 9, an F-sharp major triad reads F-sharp major', () => {
    assert.equal(pcOfHz(440), 9);
    assert.equal(pcOfHz(369.99), 6);
    const probe = new LiveProbe(N, SR);
    const triad = new Float32Array(N);
    const parts = [sine(369.99), sine(466.16), sine(554.37)];
    for (let i = 0; i < N; i++) triad[i] = parts[0][i] * 0.5 + parts[1][i] * 0.3 + parts[2][i] * 0.2;
    let k = null;
    for (let i = 0; i < 4; i++) k = probe.measure(triad, triad).key;
    assert.ok(k, 'a key');
    assert.equal(k.pc, 6);
    assert.equal(k.mode, 0);
    assert.deepEqual(detectKey(new Float64Array(12)), null);
});
