/* The analyzer's door onto the bus (Soft Apps law 2: the bus is the only door out).

   Owns: one MQTT client, and two RETAINED leaves under the topic display.json
   declares — the measurement is state, not an event, so a page or engine that
   subscribes after the song was measured still reads it.

       <TOPIC>/chromagram   {song, pitchClasses: {C: w, …, B: w}, weights: [12], at}
       <TOPIC>/key_bpm      {song, key, keyConfidence, bpm, tempoConfidence, durationSec, at}

   (the manifest's `dataOut`: chromagram_12bin_array, key_bpm_detection).

   Must not: block the page on the broker. No broker is the normal case off a
   bench — the published site has none — so a missing library or a refused
   socket only changes the status line; the downloads still work.

   Where the broker is: the same answer the Sampler gives (`oaBusUrl` in
   AUDIO.Sampler/libControl/App/mqttBus.js) — `localStorage['oa_bus_url']` when a
   bench says so, otherwise ws(s)://<page host>:9001 on a local origin, and
   nowhere on a public one. */
import { AssayResult } from './types.js';

export const TOPIC = 'APK.audio/Gui/Display/PitchClass-SongAnalyzer';
export const CHROMA_TOPIC = `${TOPIC}/chromagram`;
export const KEY_BPM_TOPIC = `${TOPIC}/key_bpm`;
const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/* The shell's own loader tries these in this order (OS/DataBus/mqtt-lib). */
const MQTT_SOURCES = [
    '/engine/vendor/mqtt.min.js',
    '/FrontEnd/vendor/mqtt.min.js',
    '/APK:FrontEnd/vendor/mqtt.min.js',
    '/APK:OS/vendor/mqtt.min.js'
];

export type BusState = 'off' | 'connecting' | 'live' | 'unavailable';
let state: BusState = 'off';
let why = 'not tried';
let client: any = null;
let onChange: ((state: BusState, why: string) => void) | null = null;
let pending: AssayResult | null = null;
let pendingSong = '';

function isLocalOrigin(): boolean {
    const host = location.hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === ''
        || /^192\.168\./.test(host) || /^10\./.test(host);
}

export function brokerUrl(): string | null {
    try {
        const override = localStorage.getItem('oa_bus_url');
        if (override) return override;
    } catch (e) { /* storage refused: no override */ }
    if (!isLocalOrigin()) return null;
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${scheme}://${location.hostname || '127.0.0.1'}:9001`;
}

function set(next: BusState, reason: string): void {
    state = next;
    why = reason;
    if (onChange) onChange(state, why);
}

function loadMqtt(index = 0): Promise<any> {
    const w = window as any;
    if (w.mqtt) return Promise.resolve(w.mqtt);
    if (index >= MQTT_SOURCES.length) return Promise.reject(new Error('no mqtt.js on this server'));
    return new Promise((resolve, reject) => {
        const tag = document.createElement('script');
        tag.src = MQTT_SOURCES[index];
        tag.onload = () => w.mqtt ? resolve(w.mqtt) : reject(new Error('mqtt.js loaded but exported nothing'));
        tag.onerror = () => { tag.remove(); loadMqtt(index + 1).then(resolve, reject); };
        document.head.appendChild(tag);
    });
}

export function connectBus(listener?: (state: BusState, why: string) => void): void {
    if (listener) onChange = listener;
    if (state !== 'off') return;
    const url = brokerUrl();
    if (!url) { set('unavailable', 'no broker on a public origin'); return; }
    set('connecting', url);
    loadMqtt().then(mqtt => {
        client = mqtt.connect(url, {
            clientId: 'pitchclass-' + Math.random().toString(16).slice(2, 8),
            reconnectPeriod: 5000,
            connectTimeout: 4000
        });
        client.on('connect', () => {
            set('live', url);
            if (pending) publishAssay(pending, pendingSong);
        });
        client.on('error', (err: any) => set('unavailable', String(err && err.message || err)));
        client.on('close', () => { if (state === 'live') set('unavailable', 'connection closed'); });
    }).catch((err: Error) => set('unavailable', err.message));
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
        chromagram: { song, pitchClasses, weights, at },
        keyBpm: {
            song,
            key: assay.key ? assay.key.name : null,
            keyConfidence: assay.key ? round(assay.key.conf, 2) : null,
            bpm: assay.tempo ? assay.tempo.bpm : null,
            tempoConfidence: assay.tempo ? round(assay.tempo.conf, 2) : null,
            durationSec: round(assay.dur, 3),
            at
        }
    };
}

/* Publish the SOURCE song's assay. Called once per finished measurement; held
   and sent on connect when the broker is not up yet. */
export function publishAssay(assay: AssayResult, song: string): void {
    pending = assay;
    pendingSong = song;
    if (!client || state !== 'live') return;
    const { chromagram, keyBpm } = assayPayloads(assay, song);
    try {
        client.publish(CHROMA_TOPIC, JSON.stringify(chromagram), { qos: 0, retain: true });
        client.publish(KEY_BPM_TOPIC, JSON.stringify(keyBpm), { qos: 0, retain: true });
        pending = null;
    } catch (err: any) {
        set('unavailable', String(err && err.message || err));
    }
}
