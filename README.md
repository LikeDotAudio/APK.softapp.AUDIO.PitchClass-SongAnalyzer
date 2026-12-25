# AUDIO.PitchClass-SongAnalyzer

> 🎵 **Pitch Class and SongAnalyzer** — a browser-only measurement probe. Drop a song (or open the mic)
> and it measures level, spectrum, stereo image, key and tempo, draws a live spectrogram, and plays the
> song back as a Paulstretch drone you can export.

**Documents**: [Manual](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/MANUAL.md) · [Contracts](Documentation/%F0%9F%A4%9DStandards%20and%20Protocols/CONTRACTS.md) · [Character](Documentation/%F0%9F%8F%9BPhilosophy/CHARACTER.md) · [Ideas](Documentation/%F0%9F%92%A1Notes%20and%20Ideas/DEVELOPMENT-IDEAS.md)

---

## 🧩 Architectural Role
* **Family**: AUDIO — `PODS/POD.THIN/Softapps/AUDIO/`
* **Category**: Launch Pad group `Scanalyzer`, sub-group `Measurement Probe` (`display.json`), `kind: "web"`, `class: "execution"`
* **Pipeline Stage**: EXECUTION — a measurement probe (`class: "execution"`)

---

## ⚙️ Repository Overview
An independent Git repository, registered as a submodule of APK.audio at
`PODS/POD.THIN/Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer`. TypeScript in `src/`, compiled by
`tsc` into `dist/` (ES2022 modules, committed), loaded by `index.html` as
`<script type="module" src="./dist/app.js">`. No framework, no runtime dependencies, no server.

| File (`src/`) | What it does |
|---|---|
| `app.ts` | Wires the page: file drop / picker, mic probe, demo song, spectrogram loop, stretch controls, exports |
| `assayEngine.ts` | The song assay: peak, RMS, crest factor, stereo correlation (one pass), then an STFT pass (FFT 2048, half-overlap, capped at 9000 frames) for spectral centroid, spectral flatness, the 12-bin chromagram and spectral flux. Runs in 12 ms slices so the page stays live, and can be cancelled |
| `chromagram.ts` | Pitch class of a frequency (55 Hz–2.2 kHz) and Krumhansl-Schmuckler key detection (major/minor profiles) |
| `tempoDetector.ts` | Tempo from autocorrelation of the onset (flux) envelope, 50–200 BPM |
| `fftEngine.ts` | Radix-2 FFT |
| `paulstretchEngine.ts` | Paulstretch: stretch 1–64×, window 0.03–2 s, smear |
| `stretchWorker.ts` | Makes the stretched grains in a Worker, 4096 frames at a time; a second instance renders the WAV take |
| `stretchWorklet.ts` | AudioWorklet output stage: only copies chunks |
| `liveProbe.ts` | The live probe row, measured the same way for the mic and the drone: level, correlation, centroid, flatness, chroma, key |
| `spectrogramCanvas.ts` | The scrolling spectrogram |
| `uiRenderer.ts` | Metrics table, headline, chroma bars |
| `exportEngine.ts` | Downloads: JSON sidecar, CSV metrics, 16-bit PCM WAV |
| `busLink.ts` | The bus door: the source assay published (live-event, not retained) on two leaves (below) through the shared `/FrontEnd/shared/apk-bus.js` |
| `types.ts` | `AssayResult`, `KeyResult`, `TempoResult` |

### Inputs and outputs
* **In**: an audio file (`accept="audio/*"`, decoded by the browser), the microphone/line input
  (`getUserMedia`, stereo analysers), or a synthesized F♯-major test song at 97 BPM (`⚡` button).
* **Out on the bus** (not retained: the contract's `gui` family is live-event; once after each source assay; `src/busLink.ts`):
  * `APK.audio/Gui/Display/PitchClass-SongAnalyzer/chromagram` — `{v: 1, song, pitchClasses:{C…B}, weights:[12], at}`
  * `APK.audio/Gui/Display/PitchClass-SongAnalyzer/key_bpm` — `{v: 1, song, key, keyConfidence, bpm, tempoConfidence, durationSec, at}`

  The topic is `display.json`'s `topic`, read at boot; `test/topics.test.mjs` parses both leaves with the contract's `Topics.parse` (family `gui`) and holds the retain flag to `retainClassOf('gui')`. The broker is chosen by the shared softapp helper `/FrontEnd/shared/apk-bus.js` (WEB.Frontend-Assets) — `localStorage['oa_bus_url']`, else the OS shell's broker when framed in it, else the page's same-origin `/mqtt` on a bench host, else none
  (the published site has no broker; the status line says `bus: unavailable`).
* **Out as downloads**:
  * `<song>_assay_sidecar.json` — `{app, version, timestamp, songName, sourceAssay, liveProbeAssay}`
  * a CSV of the measures (source vs. probe) and the 12 pitch-class weights
  * `<song>_paulstretch_drone.wav` — 10 s of the stretched drone, stereo 16-bit

---

## 🚀 Usage & Integration
* **Web Portal Entry**: `APK:Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html` — served by the
  portal at `/APK:Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html`.
* **Run**: serve the folder over HTTP (module scripts, a Worker and an AudioWorklet do not load from
  `file://`) and open `index.html`.
* **Build**: `npm ci && npm run build` — `package.json` pins `typescript` 7.0.2 (locked); it writes
  `dist/`. Commit `dist/` with the source — the page loads only `dist/`.
* **Tests**: `npm test` — `node --test` (against the committed `dist/`) then `scripts/check-dist.mjs`,
  which fails if `dist/` differs from a fresh build.
* **Bus**: publishes the two leaves above (not retained); subscribes to nothing. Broker choice and mqtt.js are
  the shared `/FrontEnd/shared/apk-bus.js` (`window.APKBus`), loaded by `index.html`; nothing is vendored here.
* **Remote Repository**: https://github.com/LikeDotAudio/APK.softapp.AUDIO.PitchClass-SongAnalyzer.git (branch `main`)

---

## 🏛 Philosophy
The principles this app follows, and where the code shows them:

* **Heavy DSP never runs on the page's main thread.** Paulstretch grains are two FFTs
  per channel at up to 65536 points, so they are made in a Worker and played by an AudioWorklet that
  only copies (PLAN-3315.01 step 9, which replaced a ScriptProcessor); the 10 s WAV take is rendered by
  a second instance of the same Worker (`exportWavTake`). — `src/stretchWorker.ts`,
  `src/stretchWorklet.ts`, `src/app.ts`
* **The audio thread never stops.** An empty queue, a thrown error or a non-finite sample plays silence
  instead of stopping the node; a parameter change bumps a generation counter so stale chunks are
  dropped rather than played. — `src/stretchWorklet.ts`, `src/app.ts` (`stretchGen`)
* **Long work is sliced and cancellable.** The assay runs in 12 ms slices and a new file cancels the
  job in flight; a song too long for the frame budget widens the hop and says so (`capped`) rather
  than running unbounded. — `src/assayEngine.ts`
* **Say "unknown" instead of guessing.** Silence yields no key (`detectKey` returns `null` for an empty
  chroma), a too-short or tempoless signal yields no tempo, and the exports write an empty cell, not a
  number. — `src/chromagram.ts`, `src/tempoDetector.ts`, `src/exportEngine.ts`
* **The bus is the only door out.** The measurement leaves on two live-event topics and as files the
  user downloads; no other request is made. — `src/busLink.ts`, `src/exportEngine.ts`
* **The live row measures or says nothing:** mic and drone go through one `LiveProbe` on an analyser
  pair; one window holds no beat, so its tempo is empty rather than guessed. — `src/liveProbe.ts`, `src/app.ts` (`startLiveProbe`)

---

## 📚 Documentation
The wiki: [`Documentation/README.md`](Documentation/README.md) — principles, architecture, delivery, audits.

<!-- wiki:smoke -->
**Smoke test** — ✅ PASS 3/3 since 2026-11-12 00:15 EST — [results](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/SMOKE.md)
<!-- /wiki:smoke -->
