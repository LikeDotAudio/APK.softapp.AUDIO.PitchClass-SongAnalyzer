/* The Paulstretch engine, off the page's main thread.

   A grain is two FFTs per channel at up to 65536 points — milliseconds of
   work, far more than one 128-frame render quantum can carry. So the grains
   are made here, in a Worker, 4096 frames at a time, and handed straight to
   the worklet (stretchWorklet.ts) over the MessagePort the page gives both of
   them. The worklet only copies. PLAN-3315.01 step 9.

   From the page:     {op:'load', sampleRate, channels, length}
                      {op:'params', stretch, smear, win, gen}
                      {op:'feed', port}            the worklet's end
   From the worklet:  {op:'need'}                  one more chunk, please
   To the worklet:    {op:'chunk', l, r, gen}      4096 frames, transferred

   The WAV export uses a worker of its own (so the playing drone's read head
   is not moved), sends 'load' and 'params', then:
                      {op:'render', frames}
   and gets back      {op:'rendered', l, r}        `frames` per channel, transferred */
import { PaulstretchStretcher } from './paulstretchEngine.js';

export const STRETCH_CHUNK = 4096;

interface WorkerScope {
    onmessage: ((e: MessageEvent) => void) | null;
    postMessage(message: unknown, transfer: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

let stretcher: PaulstretchStretcher | null = null;
let feed: MessagePort | null = null;
let gen = 0;
let owed = 0; // chunks asked for before the song arrived

function sendChunk(): void {
    if (!feed) return;
    if (!stretcher) { owed++; return; }
    const l = new Float32Array(STRETCH_CHUNK);
    const r = new Float32Array(STRETCH_CHUNK);
    stretcher.pull([l, r], STRETCH_CHUNK);
    feed.postMessage({ op: 'chunk', l, r, gen }, [l.buffer, r.buffer]);
}

scope.onmessage = (e: MessageEvent) => {
    const msg = e.data || {};
    if (msg.op === 'load') {
        const channels: Float32Array[] = msg.channels;
        stretcher = new PaulstretchStretcher(msg.sampleRate, {
            numberOfChannels: channels.length,
            length: msg.length,
            getChannelData: (c: number) => channels[c]
        });
        while (owed > 0) { owed--; sendChunk(); }
    } else if (msg.op === 'params') {
        gen = msg.gen;
        if (stretcher) {
            stretcher.stretch = msg.stretch;
            stretcher.smear = msg.smear;
            stretcher.setWindow(msg.win);
        }
    } else if (msg.op === 'render') {
        const frames: number = msg.frames;
        const l = new Float32Array(frames);
        const r = new Float32Array(frames);
        if (stretcher) {
            const tl = new Float32Array(STRETCH_CHUNK);
            const tr = new Float32Array(STRETCH_CHUNK);
            for (let written = 0; written < frames; written += STRETCH_CHUNK) {
                const take = Math.min(STRETCH_CHUNK, frames - written);
                stretcher.pull([tl, tr], take);
                l.set(tl.subarray(0, take), written);
                r.set(tr.subarray(0, take), written);
            }
        }
        scope.postMessage({ op: 'rendered', l, r }, [l.buffer, r.buffer]);
    } else if (msg.op === 'feed') {
        feed = msg.port as MessagePort;
        feed.onmessage = (ev: MessageEvent) => {
            if (ev.data && ev.data.op === 'need') sendChunk();
        };
    }
};
