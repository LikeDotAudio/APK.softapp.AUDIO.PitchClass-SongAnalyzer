# Architecture — AUDIO.PitchClass-SongAnalyzer

How to use it, and how it works inside.

## Using it

1. Serve the folder over HTTP (module scripts, a Worker and an AudioWorklet do not load from
   `file://`) and open `index.html` — or the [published page](https://apk.audio/APK%3ASoftapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html).
2. Give it sound: drop or pick an audio file, press **⚡** for the synthesized F♯-major test song at
   97 BPM, or **🎙️ Start Mic / Line Probe**.
3. Read the assay table (source vs. probe), the 12-bin chroma bars and the headline (key, tempo).
4. **▶ Play Stretched Drone Engine** plays the song as a Paulstretch drone; the stretch (1–64×),
   window (0.03–2 s) and smear sliders act live.
5. Export: **💾** JSON sidecar, **📊** CSV of the measures, **🎵** 10 s WAV of the drone.
6. On a bench with a broker, the status line reads `bus: live` and every source assay is on the bus
   (below). Point it at another broker with `localStorage['oa_bus_url'] = 'ws://host:9001'` (read by
   `/FrontEnd/shared/apk-bus.js`).

## Data flow

```
file / demo / mic
   │ decodeAudioData (app.ts processAudioFile)
   ▼
AudioBuffer ──► assayEngine.analyzeAudioBuffer ──12 ms slices──► AssayResult (source)
   │                 │ fftEngine, chromagram.detectKey, tempoDetector.detectTempo
   │                 ├──► uiRenderer.renderAssay (table, chroma bars, headline)
   │                 └──► busLink.publishAssay ──live-event──► <topic>/chromagram, <topic>/key_bpm
   │
   ├─ channels (transferred copies) ──► stretchWorker (Worker) ──MessagePort──► stretchWorklet
   │                                                         4096-frame chunks     │
   │                       AnalyserNode ×2 (L/R) ◄──────────────────────────────────┘
   │                       ──200 ms timer──► liveProbe.measure ──► live AssayResult (probe)
   └─ channels ──► 2nd stretchWorker {op:'render', frames} ──► {op:'rendered', l, r} → WAV download
mic ──► AnalyserNode ×2 (L/R) ──200 ms timer──► liveProbe.measure (FFT 2048) ──► live AssayResult (probe)
```

## Files

| File (`src/`, compiled to `dist/`) | Role |
|---|---|
| `app.ts` | Wires the page: inputs, assay job, drone start/stop, mic probe, exports, bus status |
| `assayEngine.ts` | Peak, RMS, crest, stereo correlation, then STFT (FFT 2048, half overlap, ≤ 9000 frames) for centroid, flatness, chroma and flux |
| `chromagram.ts` | Pitch class of a frequency (55 Hz–2.2 kHz); Krumhansl-Schmuckler key (24 templates) |
| `tempoDetector.ts` | Autocorrelation of the onset envelope, 50–200 BPM |
| `fftEngine.ts` | Radix-2 FFT |
| `paulstretchEngine.ts` | The stretcher (`PcmSource` in, `pull()` out); used only inside the Worker |
| `stretchWorker.ts` | Worker: `load`, `params`, `feed`, `render` ops |
| `stretchWorklet.ts` | AudioWorklet `paulstretch-player`: copies chunks, nothing else |
| `liveProbe.ts` | The live row for mic and drone alike: peak, RMS, crest, correlation, centroid, flatness, decaying chroma and key from one stereo window; `tempo` null |
| `spectrogramCanvas.ts` | Scrolling spectrogram from the main analyser |
| `uiRenderer.ts` | Table, headline, chroma bars |
| `exportEngine.ts` | JSON / CSV / 16-bit WAV downloads |
| `busLink.ts` | The bus door: topics from `display.json`, versioned payloads, live-event (not retained) publish of the source assay through `window.APKBus` (`/FrontEnd/shared/apk-bus.js`) |
| `types.ts` | `AssayResult`, `KeyResult`, `TempoResult` |

`index.html` holds the markup and the CSS tokens and loads `./dist/app.js` as a module.
`display.json` files the app in the menu (group `Scanalyzer`, sub-group `Measurement Probe`) and
names the bus topic in `topic`; the two leaves are documented below, not in the manifest.

## Bus contract

| Topic | Retained | Payload |
|---|---|---|
| `APK.audio/Gui/Display/PitchClass-SongAnalyzer/chromagram` | no | `{v: 1, song, pitchClasses: {C…B: weight}, weights: [12], at}` |
| `APK.audio/Gui/Display/PitchClass-SongAnalyzer/key_bpm` | no | `{v: 1, song, key, keyConfidence, bpm, tempoConfidence, durationSec, at}` — `null` where unknown; `bpm` and confidences to 2 places, `durationSec` to 3 |

The topic is spelled once, in `display.json` `topic`; `busLink.ts` reads it at boot (`topicsFrom`)
and `test/topics.test.mjs` parses both leaves with the contract bundle (`contracts/generated/web/apk-contracts.mjs`): family `gui`, retain class `live-event`, so the publish passes `retain: false` (`Display` is not a declared `GUI_STATE_ROOTS` root). `v` is
`PAYLOAD_VERSION`: bump it on any change a consumer would notice. Broker: the shared softapp helper `/FrontEnd/shared/apk-bus.js` (WEB.Frontend-Assets) — `localStorage['oa_bus_url']`, else the OS shell's broker when framed in it, else the page's same-origin `/mqtt` on a bench host, else none.
The app subscribes to nothing.
