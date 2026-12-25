# Principles — AUDIO.PitchClass-SongAnalyzer

The ecosystem's rules are in the monorepo's
[`Documentation/🏛Philosophy/Soft Apps/readme.Soft Apps.md`](https://github.com/LikeDotAudio/APK.audio/blob/main/Documentation/%F0%9F%8F%9BPhilosophy/Soft%20Apps/readme.Soft%20Apps.md);
this page says which this app keeps, where the code keeps it, and where it does not.

## Kept

1. **Heavy DSP never runs on the page's main thread.** Paulstretch grains (two FFTs per channel at
   up to 65536 points) are made in a Worker and played by an AudioWorklet that only copies
   (PLAN-3315.01 step 9). The 10 s WAV take is rendered by a second instance of the same Worker,
   so the playing drone's read head is not moved. — `src/stretchWorker.ts` (`'render'` op),
   `src/stretchWorklet.ts`, `src/app.ts` (`togglePaulstretchPlay`, `exportWavTake`).
2. **The audio thread never stops.** An empty queue, a thrown error or a non-finite sample plays
   silence; a parameter change bumps `stretchGen` and the worklet drops stale chunks
   (`{op:'flush', gen}`). — `src/stretchWorklet.ts`, `src/app.ts` (`refreshSliderLabels`).
3. **Long work is sliced, bounded and cancellable.** The assay runs in 12 ms slices
   (`src/assayEngine.ts:107`), a new file cancels the job in flight (`cancel`, `:184`), and a song
   over 9000 frames widens the hop and says so (`capped`, `:74`).
4. **Say "unknown" instead of guessing.** `detectKey` returns `null` for an empty chroma
   (`src/chromagram.ts:21`), `detectTempo` returns `null` for a short or tempoless envelope
   (`src/tempoDetector.ts:5`, `:20`, `:41`), and the CSV writes an empty cell for a `NaN`
   (`src/exportEngine.ts:25`). The bus payloads carry `null`, not a number (`src/busLink.ts`,
   `assayPayloads`).
5. **The bus is the only door out** (Soft Apps law 2). The source assay is published (live-event, not retained, as the contract's `gui` family says) on
   `APK.audio/Gui/Display/PitchClass-SongAnalyzer/chromagram` and `…/key_bpm`; the only other exit
   is a file the user downloads. — `src/busLink.ts`, `src/exportEngine.ts`.
6. **A missing broker is a status, not a failure** (law 9). No broker on a public origin, no
   bus helper, an unreadable `display.json` or a refused socket changes the `#busState` line and
   nothing else. — `src/busLink.ts` (`createBusLink().connect`), `src/app.ts` (DOMContentLoaded).
7. **Colours are tokens** (law 6). The page's palette is custom properties on `:root`
   (`--ground`, `--panel`, `--text`, `--muted`, …). — `index.html:10`.
8. **Broker policy is not ours.** Which broker, and the one mqtt.js, are the shared
   `/FrontEnd/shared/apk-bus.js`; `busLink.ts` only connects and publishes. The topic is spelled
   once, in `display.json`. — `src/busLink.ts`, `index.html`, `test/busLink.test.mjs`.
9. **Its own FFT, by design.** `src/fftEngine.ts` is a private radix-2 FFT because the analysis runs
   in ES modules, a module Worker and an AudioWorklet with no runtime dependency; Frontend-Assets'
   `libControl/graphing/_dsp/dsp.js` is a window-global script those contexts cannot import. If a
   shared DSP *module* is published, this is the one to replace.
10. **`dist/` is what ships, and it is proven.** `npm test` rebuilds `src/` with the pinned
   TypeScript and fails if `dist/` differs. — `scripts/check-dist.mjs`, `package-lock.json`.
## Broken here

* **The metric table is hidden.** `#mrows` has class `apk-table-host`, which `vendor/apk-table/apk-table.css:62`
  sets to `display: none`. Seen in headless Chrome on 2026-12-24.
* **The mic probe is audible.** `micSourceNode.connect(mainAnalyser)` (`src/app.ts:472`) reaches the speakers,
  because `mainAnalyser` feeds `ctx.destination`.

* **Low-note chroma at 48 kHz.** The assay's 2048-point frames have 23.4 Hz bins at 48 kHz, finer
  than a semitone only from roughly 400 Hz up, so pitch classes below that smear into neighbours
  (an A-major scale at A3 reads C♯ major; from A5 it reads A major — `test/assay.test.mjs`). See
  KNOWN_ISSUES.

Measured against the code on 2026-10-30.
