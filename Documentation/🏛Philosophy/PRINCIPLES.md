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
5. **The bus is the only door out** (Soft Apps law 2). The source assay is published retained on
   `APK.audio/Gui/Display/PitchClass-SongAnalyzer/chromagram` and `…/key_bpm`; the only other exit
   is a file the user downloads. — `src/busLink.ts`, `src/exportEngine.ts`.
6. **A missing broker is a status, not a failure** (law 9). No broker on a public origin, no
   mqtt.js, or a refused socket changes the `#busState` line and nothing else. — `src/busLink.ts`
   (`connectBus`, `brokerUrl`), `src/app.ts` (DOMContentLoaded).
7. **Colours are tokens** (law 6). The page's palette is custom properties on `:root`
   (`--ground`, `--panel`, `--text`, `--muted`, …). — `index.html:10`.

## Broken here

* **The live drone row partly invents numbers.** While the drone plays, `cent`, `flat` and `corr`
  are fixed (440, 0.15, 0.9) and tempo is `97 / stretch` — the demo song's BPM — rather than
  measured. — `src/app.ts` (`node.port.onmessage` in `togglePaulstretchPlay`).
* **No tests.** Nothing checks the assay, the key detector or the tempo detector against a fixture.

Measured against the code on 2026-10-30.
