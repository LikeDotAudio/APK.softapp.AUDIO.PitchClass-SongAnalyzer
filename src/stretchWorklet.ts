/* The stretched drone's output stage, in the audio rendering thread.

   It plays chunks the stretch worker (stretchWorker.ts) made and does nothing
   heavier than a copy, so a slow grain costs the worker a moment and never
   the page. It keeps QUEUE_AHEAD chunks asked for or queued, and every 4096
   frames played it tells the page the peak and the power of what it played —
   the numbers the page's live assay was built from when this was a
   ScriptProcessor. An empty queue plays silence; a thrown error or a
   non-finite sample plays silence rather than stopping the node.

   Page → node.port:   {op:'feed', port}   the worker's end of the chunk channel
                       {op:'flush', gen}   drop what was made before `gen`
   node.port → page:   {op:'level', pk, sq, frames} */

declare class AudioWorkletProcessor {
    readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: unknown): void;

const CHUNK = 4096;
const QUEUE_AHEAD = 6;

interface Chunk { l: Float32Array; r: Float32Array; }

class PaulstretchPlayer extends AudioWorkletProcessor {
    private queue: Chunk[] = [];
    private off = 0;
    private asked = 0;
    private gen = 0;
    private feed: MessagePort | null = null;
    private pk = 0;
    private sq = 0;
    private counted = 0;

    constructor() {
        super();
        this.port.onmessage = (e: MessageEvent) => {
            const msg = e.data || {};
            if (msg.op === 'feed') {
                this.feed = msg.port as MessagePort;
                this.feed.onmessage = (ev: MessageEvent) => this.take(ev.data);
                this.topUp();
            } else if (msg.op === 'flush') {
                this.gen = msg.gen;
                this.queue = [];
                this.off = 0;
                this.topUp();
            }
        };
    }

    private take(msg: { op: string; l: Float32Array; r: Float32Array; gen: number }): void {
        if (!msg || msg.op !== 'chunk') return;
        this.asked--;
        if (msg.gen >= this.gen) this.queue.push({ l: msg.l, r: msg.r });
        this.topUp();
    }

    private topUp(): void {
        if (!this.feed) return;
        while (this.queue.length + this.asked < QUEUE_AHEAD) {
            this.asked++;
            this.feed.postMessage({ op: 'need' });
        }
    }

    process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
        const out = outputs[0];
        const left = out[0];
        const right = out[1] || out[0];
        const frames = left.length;
        try {
            let written = 0;
            while (written < frames && this.queue.length) {
                const head = this.queue[0];
                const take = Math.min(frames - written, CHUNK - this.off);
                for (let i = 0; i < take; i++) {
                    const a = head.l[this.off + i];
                    const b = head.r[this.off + i];
                    left[written + i] = Number.isFinite(a) ? a : 0;
                    right[written + i] = Number.isFinite(b) ? b : 0;
                }
                written += take;
                this.off += take;
                if (this.off >= CHUNK) {
                    this.queue.shift();
                    this.off = 0;
                    this.topUp();
                }
            }
            for (let i = written; i < frames; i++) { left[i] = 0; right[i] = 0; }

            for (let i = 0; i < frames; i++) {
                const v = left[i];
                const a = Math.abs(v);
                if (a > this.pk) this.pk = a;
                this.sq += v * v;
            }
            this.counted += frames;
            if (this.counted >= CHUNK) {
                this.port.postMessage({ op: 'level', pk: this.pk, sq: this.sq, frames: this.counted });
                this.pk = 0; this.sq = 0; this.counted = 0;
            }
        } catch (err) {
            for (let c = 0; c < out.length; c++) out[c].fill(0);
        }
        return true;
    }
}

registerProcessor('paulstretch-player', PaulstretchPlayer);

export {};
