# AUDIO.PitchClass-SongAnalyzer

> 🎵 **Pitch Class and SongAnalyzer** — a browser-only measurement probe. Drop a song (or open the mic)
> and it measures level, spectrum, stereo image, key and tempo, draws a live spectrogram, and plays the
> song back as a Paulstretch drone you can export.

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
| `stretchWorker.ts` | Makes the stretched grains in a Worker, 4096 frames at a time |
| `stretchWorklet.ts` | AudioWorklet output stage: only copies chunks; reports peak and power back for the live assay |
| `spectrogramCanvas.ts` | The scrolling spectrogram |
| `uiRenderer.ts` | Metrics table, headline, chroma bars |
| `exportEngine.ts` | Downloads: JSON sidecar, CSV metrics, 16-bit PCM WAV |
| `types.ts` | `AssayResult`, `KeyResult`, `TempoResult` |

### Inputs and outputs
* **In**: an audio file (`accept="audio/*"`, decoded by the browser), the microphone/line input
  (`getUserMedia`, stereo analysers), or a synthesized F♯-major test song at 97 BPM (`⚡` button).
* **Out** (all downloads, nothing sent anywhere):
  * `<song>_assay_sidecar.json` — `{app, version, timestamp, songName, sourceAssay, liveProbeAssay}`
  * a CSV of the measures (source vs. probe) and the 12 pitch-class weights
  * `<song>_paulstretch_drone.wav` — 10 s of the stretched drone, stereo 16-bit

---

## 🚀 Usage & Integration
* **Web Portal Entry**: `APK:Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html` — served by the
  portal at `/APK:Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html`.
* **Run**: serve the folder over HTTP (module scripts, a Worker and an AudioWorklet do not load from
  `file://`) and open `index.html`.
* **Build**: there is no `package.json`; compile with any TypeScript (`tsc -p tsconfig.json`), which
  writes `dist/`. Commit `dist/` with the source — the page loads only `dist/`. Checked 2026-10-30:
  `tsc` 7.0.2 reproduces the committed `dist/` byte for byte.
* **Tests**: none.
* **Bus**: none. `display.json` declares `topic: "APK.audio/Gui/Display/PitchClass-SongAnalyzer"`,
  `dataChannels`, `arraysIn: ["song_pcm_buffer"]` and `dataOut: ["chromagram_12bin_array",
  "key_bpm_detection"]`, but no code here opens a broker connection, publishes or subscribes; the
  results leave only as the downloads above.
* **Remote Repository**: https://github.com/LikeDotAudio/APK.softapp.AUDIO.PitchClass-SongAnalyzer.git (branch `main`)

---

## 🏛 Philosophy
The principles this app follows, and where the code shows them:

* **Heavy DSP never runs on the page's main thread while you listen.** Paulstretch grains are two FFTs
  per channel at up to 65536 points, so they are made in a Worker and played by an AudioWorklet that
  only copies (PLAN-3315.01 step 9, which replaced a ScriptProcessor). — `src/stretchWorker.ts`,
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
* **Everything stays in the browser.** No network request is made; results leave as files the user
  downloads. — `src/exportEngine.ts`
* **Where it does not hold:**
  * The manifest describes a bus citizen (`topic`, `dataChannels`, `dataOut`) and the code has no bus
    at all — Soft Apps law 2 ("the bus is the only door out") is not met; there is no door. —
    `display.json` vs. `src/`
  * The WAV export renders its 10 s of Paulstretch synchronously on the main thread, the work the
    Worker exists to keep off it. — `src/app.ts` (`exportWavTake`)

<!-- wiki:smoke -->
**Smoke test** — ✅ PASS 2/2 since 2026-10-30 12:50 EDT — [results](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/SMOKE.md)
<!-- /wiki:smoke -->
