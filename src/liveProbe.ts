/* The live probe row: one measurement of a stereo window, for the mic AND
   the stretched drone. Both used to have their own; the drone's filled
   `cent`, `flat` and `corr` with constants (440 / 0.15 / 0.9) and its tempo
   with the demo song's 97 BPM over the stretch. Now both measure the same
   way, from the same two time-domain windows.

   Pure: no DOM, no AudioContext — the page hands it the samples an
   AnalyserNode pair read, and the tests hand it synthetic ones.

   `tempo` is null: one 2048-frame window holds no beat, and the live row
   claims no number it did not measure (the source row carries the song's). */
import { AssayResult } from './types.js';
import { FastFourierTransform } from './fftEngine.js';
import { pcOfHz, detectKey } from './chromagram.js';
import { dbOf } from './assayEngine.js';

/* Per-window decay of the live chroma, so the bars follow the signal. */
const CHROMA_DECAY = 0.94;

export class LiveProbe {
    readonly n: number;
    readonly sampleRate: number;
    readonly chroma = new Float64Array(12);
    private fft: FastFourierTransform;
    private re: Float64Array;
    private im: Float64Array;
    private han: Float64Array;
    private hz: Float64Array;
    private pc: Int8Array;

    constructor(n: number, sampleRate: number) {
        this.n = n;
        this.sampleRate = sampleRate;
        this.fft = new FastFourierTransform(n);
        this.re = new Float64Array(n);
        this.im = new Float64Array(n);
        this.han = new Float64Array(n);
        const half = n >> 1;
        this.hz = new Float64Array(half);
        this.pc = new Int8Array(half);
        for (let i = 0; i < n; i++) this.han[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
        for (let i = 0; i < half; i++) {
            this.hz[i] = (i * sampleRate) / n;
            this.pc[i] = pcOfHz(this.hz[i]);
        }
    }

    /* Measure one window. `left` and `right` are `n` samples each (the same
       array twice for a mono source). `dur` is what the row reports as its
       duration: 0 for the mic, the stretched length for the drone. */
    measure(left: Float32Array, right: Float32Array, dur = 0): AssayResult {
        const n = this.n;
        const half = n >> 1;
        let pk = 0, sq = 0, sll = 0, srr = 0, slr = 0;
        for (let i = 0; i < n; i++) {
            const a = left[i];
            const b = right[i];
            const mo = (a + b) * 0.5;
            if (Math.abs(a) > pk) pk = Math.abs(a);
            if (Math.abs(b) > pk) pk = Math.abs(b);
            sq += mo * mo;
            sll += a * a;
            srr += b * b;
            slr += a * b;
            this.re[i] = mo * this.han[i];
            this.im[i] = 0;
        }

        const rms = Math.sqrt(sq / n);
        const corr = (sll > 1e-12 && srr > 1e-12) ? slr / Math.sqrt(sll * srr) : 0;
        const quiet = rms < 1e-5;

        this.fft.transform(this.re, this.im);
        let cn = 0, cd = 0, lg = 0;
        for (let i = 0; i < 12; i++) this.chroma[i] *= CHROMA_DECAY;
        for (let k = 1; k < half; k++) {
            const mg = Math.sqrt(this.re[k] * this.re[k] + this.im[k] * this.im[k]);
            cn += this.hz[k] * mg;
            cd += mg;
            lg += Math.log(mg + 1e-12);
            if (!quiet) {
                const pc = this.pc[k];
                if (pc >= 0) this.chroma[pc] += mg;
            }
        }
        const am = cd / (half - 1);
        const gm = Math.exp(lg / (half - 1));

        return {
            peak: dbOf(pk),
            rms: dbOf(rms),
            crest: dbOf(pk) - dbOf(rms),
            cent: cd > 0 ? cn / cd : NaN,
            flat: am > 0 ? gm / am : NaN,
            corr,
            stereo: true,
            tempo: null,
            key: detectKey(this.chroma),
            chroma: this.chroma,
            frames: 1,
            frameRate: this.sampleRate / n,
            capped: false,
            dur,
            silent: quiet
        };
    }
}
