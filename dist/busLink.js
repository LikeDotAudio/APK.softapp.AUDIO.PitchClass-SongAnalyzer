export const PAYLOAD_VERSION = 1;
const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/* The two leaves, from the manifest's `topic`. null when it has none. */
export function topicsFrom(manifest) {
    const topic = manifest && typeof manifest.topic === 'string' ? manifest.topic.replace(/\/+$/, '') : '';
    if (!topic)
        return null;
    return { topic, chromagram: `${topic}/chromagram`, keyBpm: `${topic}/key_bpm` };
}
function round(x, places) {
    return Number.isFinite(x) ? parseFloat(x.toFixed(places)) : null;
}
/* The payloads, apart from the socket so they can be read and tested alone. */
export function assayPayloads(assay, song, at = Date.now()) {
    const pitchClasses = {};
    const weights = [];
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
/* One link: connect once, publish each finished measurement (live-event, not retained). The
   last assay is held until both the topic and the broker are known. */
export function createBusLink(deps) {
    let state = 'off';
    let why = 'not tried';
    let link = null;
    let topics = null;
    let onChange = null;
    let pending = null;
    const set = (next, reason) => {
        state = next;
        why = reason;
        if (onChange)
            onChange(state, why);
    };
    function flush() {
        if (!pending || !link || !topics || state !== 'live')
            return;
        const { chromagram, keyBpm } = assayPayloads(pending.assay, pending.song, deps.now ? deps.now() : Date.now());
        link.publish(topics.chromagram, chromagram, { qos: 0, retain: false });
        link.publish(topics.keyBpm, keyBpm, { qos: 0, retain: false });
        pending = null;
    }
    async function connect(listener) {
        if (listener)
            onChange = listener;
        if (state !== 'off')
            return;
        set('connecting', 'reading display.json');
        try {
            topics = topicsFrom(await deps.loadManifest());
        }
        catch (err) {
            topics = null;
        }
        if (!topics) {
            set('unavailable', 'display.json has no topic');
            return;
        }
        const bus = deps.apkBus();
        if (!bus || typeof bus.connect !== 'function') {
            set('unavailable', 'apk-bus.js is not served here');
            return;
        }
        set('connecting', 'finding a broker');
        try {
            link = await bus.connect({ clientId: 'pitchclass-' + Math.random().toString(16).slice(2, 8) });
        }
        catch (err) {
            set('unavailable', String(err && err.message || err));
            return;
        }
        if (!link) {
            set('unavailable', 'no broker for this page');
            return;
        }
        link.on('connect', (url) => { set('live', url || link.url || 'broker'); flush(); });
        link.on('close', () => { if (state === 'live')
            set('unavailable', 'connection closed'); });
        link.on('error', (err) => set('unavailable', String(err && err.message || err)));
        if (link.connected) {
            set('live', link.url || 'broker');
            flush();
        }
    }
    /* Publish the SOURCE song's assay. Called once per finished measurement;
       held and sent on connect when the broker is not up yet. */
    function publishAssay(assay, song) {
        pending = { assay, song };
        flush();
    }
    return { connect, publishAssay, get state() { return state; }, get why() { return why; }, get topics() { return topics; } };
}
/* The page's link: window.APKBus and the manifest beside index.html. */
const pageLink = createBusLink({
    apkBus: () => globalThis.APKBus,
    loadManifest: () => fetch(new URL('../display.json', import.meta.url)).then(r => {
        if (!r.ok)
            throw new Error(`display.json: HTTP ${r.status}`);
        return r.json();
    })
});
export function connectBus(listener) {
    void pageLink.connect(listener);
}
export function publishAssay(assay, song) {
    pageLink.publishAssay(assay, song);
}
