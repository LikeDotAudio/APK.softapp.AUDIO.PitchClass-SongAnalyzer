# Character — AUDIO.PitchClass-SongAnalyzer

## What it cares about
It cares about numbers that were measured. It cares about an audio thread that never stops.

## Its voice
> The live probe row: one measurement of a stereo window, for the mic AND
> the stretched drone. Both used to have their own; the drone's filled
> `cent`, `flat` and `corr` with constants (440 / 0.15 / 0.9) and its tempo
> with the demo song's 97 BPM over the stretch.
> — `src/liveProbe.ts:1`

> `tempo` is null: one 2048-frame window holds no beat, and the live row
> claims no number it did not measure
> — `src/liveProbe.ts:10`

> A grain is two FFTs per channel at up to 65536 points — milliseconds of
> work, far more than one 128-frame render quantum can carry.
> — `src/stretchWorker.ts:3`

> Must not: block the page on the broker.
> — `src/busLink.ts:26`

The page talks about a "Drone Kiln". The sliders explain themselves: "Past about 20x the beat is gone and only harmony is left."

## Odd choices
- `dist/` is committed, and a script proves that it matches `src/`.
- The app has its own FFT, because workers and worklets cannot use the window script of the shared library.
- The bus messages are not retained. The downloads are the record.

## Scars
- The drone row once showed invented constants. One measurement path now serves the microphone and the drone.
- A `ScriptProcessor` ran the FFTs on the main thread. A worker and a worklet replaced it (PLAN-3315.01).
- The known issue with low notes is pinned by a test, not hidden (`test/assay.test.mjs`).
