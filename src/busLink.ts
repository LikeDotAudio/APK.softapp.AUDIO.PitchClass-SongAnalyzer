/* The analyzer's door onto the bus (Soft Apps law 2: the bus is the only door out).

   Owns: two leaves under the topic display.json declares, published once per
   finished measurement and NOT retained. The topic is in the contract's `gui`
   family (APKContracts.Topics.parse -> kind 'gui'), whose retain class is
   'live-event'; `Display` is not one of GUI_STATE_ROOTS, and a literal Gui/
   publish with retain:true would mint a state root the contract does not
   declare. A subscriber that joins later sees the next measurement; the
   files (CSV/JSON downloads) are the record. test/topics.test.mjs holds this
   to contracts.

       <topic>/chromagram   {v: 1, song, pitchClasses: {C: w, …, B: w}, weights: [12], at}
       <topic>/key_bpm      {v: 1, song, key, keyConfidence, bpm, tempoConfidence, durationSec, at}

   `v` is PAYLOAD_VERSION: a consumer that sees a higher major than it knows
   must not guess. bpm is rounded to 2 places, confidences to 2, durationSec to 3.

   ONE SPELLING of the topic: display.json's `topic`, read at boot
   (topicsFrom). The two leaf names are documented here and in the README;
   test/topics.test.mjs parses them with the contract's Topics.parse.

   Does not own: the broker. Broker choice, the mqtt.js load and reconnects are
   the shared softapp helper /FrontEnd/shared/apk-bus.js (window.APKBus,
   WEB.Frontend-Assets), loaded by index.html. Here: connect, then publish.

   Must not: block the page on the broker. No broker is the normal case off a
   bench — the published site has none — so a missing helper, an unreadable
   manifest or no broker only changes the status line; the downloads still work. */
import { AssayResult } from './types.js';

export const PAYLOAD_VERSION = 1;
const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export type BusState = 'off' | 'connecting' | 'live' | 'unavailable';
export interface Topics { topic: string; chromagram: string; keyBpm: string; }

/* The two leaves, from the manifest's `topic`. null when it has none. */
export function topicsFrom(manifest: any): Topics | null {
    const topic = manifest && typeof manifest.topic === 'string' ? manifest.topic.replace(/\/+$/, '') : '';
    if (!topic) return null;
    return { topic, chromagram: `${topic}/chromagram`, keyBpm: `${topic}/key_bpm` };
}

function round(x: number, places: number): number | null {
    return Number.isFinite(x) ? parseFloat(x.toFixed(places)) : null;
}

/* The payloads, apart from the socket so they can be read and tested alone. */
export function assayPayloads(assay: AssayResult, song: string, at: number = Date.now()) {
    const pitchClasses: Record<string, number> = {};
    const weights: number[] = [];
    for (let i = 0; i < 12; i++) {
        const w = round(assay.chroma[i], 4) ?? 0;
        pitchClasses[PITCH_NAMES[i]] = w;
        weights.push(w);
    }
    return {
        chromagram: { v: PAYLOAD_VERSION, song, pitchClasses, weights, at },
        keyBpm: {
            v: PAYLOAD_VERSION,
            song,
            key: assay.key ? assay.key.name : null,
            keyConfidence: assay.key ? round(assay.key.conf, 2) : null,
            bpm: assay.tempo ? round(assay.tempo.bpm, 2) : null,
            tempoConfidence: assay.tempo ? round(assay.tempo.conf, 2) : null,
            durationSec: round(assay.dur, 3),
            at
        }
    };
}

export interface BusLinkDeps {
    apkBus: () => any;                       // window.APKBus, or undefined where the helper is not served
    loadManifest: () => Promise<any>;        // display.json
    now?: () => number;
}

/* One link: connect once, publish each finished measurement (live-event, not retained). The
   last assay is held until both the topic and the broker are known. */
export function createBusLink(deps: BusLinkDeps) {
    let state: BusState = 'off';
    let why = 'not tried';
    let link: any = null;
    let topics: Topics | null = null;
    let onChange: ((state: BusState, why: string) => void) | null = null;
    let pending: { assay: AssayResult; song: string } | null = null;

    const set = (next: BusState, reason: string) => {
        state = next;
        why = reason;
        if (onChange) onChange(state, why);
    };

    function flush(): void {
        if (!pending || !link || !topics || state !== 'live') return;
        const { chromagram, keyBpm } = assayPayloads(pending.assay, pending.song, deps.now ? deps.now() : Date.now());
        link.publish(topics.chromagram, chromagram, { qos: 0, retain: false });
        link.publish(topics.keyBpm, keyBpm, { qos: 0, retain: false });
        pending = null;
    }

    async function connect(listener?: (state: BusState, why: string) => void): Promise<void> {
        if (listener) onChange = listener;
        if (state !== 'off') return;
        set('connecting', 'reading display.json');
        try {
            topics = topicsFrom(await deps.loadManifest());
        } catch (err: any) {
            topics = null;
        }
        if (!topics) { set('unavailable', 'display.json has no topic'); return; }
        const bus = deps.apkBus();
        if (!bus || typeof bus.connect !== 'function') { set('unavailable', 'apk-bus.js is not served here'); return; }
        set('connecting', 'finding a broker');
        try {
            link = await bus.connect({ clientId: 'pitchclass-' + Math.random().toString(16).slice(2, 8) });
        } catch (err: any) {
            set('unavailable', String(err && err.message || err));
            return;
        }
        if (!link) { set('unavailable', 'no broker for this page'); return; }
        link.on('connect', (url: string) => { set('live', url || link.url || 'broker'); flush(); });
        link.on('close', () => { if (state === 'live') set('unavailable', 'connection closed'); });
        link.on('error', (err: any) => set('unavailable', String(err && err.message || err)));
        if (link.connected) { set('live', link.url || 'broker'); flush(); }
    }

    /* Publish the SOURCE song's assay. Called once per finished measurement;
       held and sent on connect when the broker is not up yet. */
    function publishAssay(assay: AssayResult, song: string): void {
        pending = { assay, song };
        flush();
    }

    return { connect, publishAssay, get state() { return state; }, get why() { return why; }, get topics() { return topics; } };
}

/* The page's link: window.APKBus and the manifest beside index.html. */
const pageLink = createBusLink({
    apkBus: () => (globalThis as any).APKBus,
    loadManifest: () => fetch(new URL('../display.json', import.meta.url)).then(r => {
        if (!r.ok) throw new Error(`display.json: HTTP ${r.status}`);
        return r.json();
    })
});

export function connectBus(listener?: (state: BusState, why: string) => void): void {
    void pageLink.connect(listener);
}

export function publishAssay(assay: AssayResult, song: string): void {
    pageLink.publishAssay(assay, song);
}
