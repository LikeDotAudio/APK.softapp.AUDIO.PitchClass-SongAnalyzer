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
   (below). Point it at another broker with `localStorage['oa_bus_url'] = 'ws://host:9001'`.

## Data flow

```
file / demo / mic
   │ decodeAudioData (app.ts processAudioFile)
   ▼
AudioBuffer ──► assayEngine.analyzeAudioBuffer ──12 ms slices──► AssayResult (source)
   │                 │ fftEngine, chromagram.detectKey, tempoDetector.detectTempo
   │                 ├──► uiRenderer.renderAssay (table, chroma bars, headline)
   │                 └──► busLink.publishAssay ──retained──► <topic>/chromagram, <topic>/key_bpm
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
| `busLink.ts` | MQTT client (shell's mqtt.js), retained publish of the source assay |
| `types.ts` | `AssayResult`, `KeyResult`, `TempoResult` |

`index.html` holds the markup and the CSS tokens and loads `./dist/app.js` as a module.
`display.json` files the app in the menu (group `Scanalyzer`, sub-group `Measurement Probe`) and
names the bus leaves in `dataChannels`.

## Bus contract

| Topic | Retained | Payload |
|---|---|---|
| `APK.audio/Gui/Display/PitchClass-SongAnalyzer/chromagram` | yes | `{song, pitchClasses: {C…B: weight}, weights: [12], at}` |
| `APK.audio/Gui/Display/PitchClass-SongAnalyzer/key_bpm` | yes | `{song, key, keyConfidence, bpm, tempoConfidence, durationSec, at}` — `null` where unknown |

Broker: `localStorage['oa_bus_url']`, else `ws(s)://<page host>:9001` on a local origin
(localhost, 127.0.0.1, 10.x, 192.168.x), else none. The app subscribes to nothing.
