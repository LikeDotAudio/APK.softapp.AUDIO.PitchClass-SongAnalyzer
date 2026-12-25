# Contracts — AUDIO.PitchClass-SongAnalyzer

## Bus topics (publish only, not retained, QoS 0)
The base topic is `display.json` `topic`: `APK.audio/Gui/Display/PitchClass-SongAnalyzer` (`display.json:11`).

| Topic | Payload | Kept at |
|---|---|---|
| `<topic>/chromagram` | `v`, `song`, `pitchClasses` (`C` to `B`), `weights` (12), `at` | `src/busLink.ts:49` |
| `<topic>/key_bpm` | `v`, `song`, `key`, `keyConfidence`, `bpm`, `tempoConfidence`, `durationSec`, `at` | `src/busLink.ts:59` |

`v` is `1` (`src/busLink.ts:31`). A value that is not measured is `null`. The client id is `pitchclass-` and a suffix (`src/busLink.ts:116`). The broker is chosen by `/FrontEnd/shared/apk-bus.js`.

## Exported files
| File | Form | Kept at |
|---|---|---|
| `<song>_assay_sidecar.json` | `app`, `version`, `timestamp`, `songName`, `sourceAssay`, `liveProbeAssay` | `src/exportEngine.ts:3` |
| `<song>_assay_metrics.csv` | header `MEASURE,SOURCE_SONG,PROBE_DRONE,UNIT`, then 12 pitch class rows | `src/exportEngine.ts:17` |
| `<song>_paulstretch_drone.wav` | 10 s, stereo, 16-bit PCM | `src/app.ts:404` |

The slug of the song name is lower case with `_` (`src/exportEngine.ts:127`).

## Messages between threads
| From, to | Messages | Kept at |
|---|---|---|
| page to worker | `load`, `params`, `feed`, `render` | `src/stretchWorker.ts:9` |
| worklet to worker | `need` | `src/stretchWorker.ts:12` |
| worker to worklet | `chunk` (4096 frames) | `src/stretchWorker.ts:21` |
| page to worklet | `feed`, `flush` | `src/stretchWorklet.ts:10` |
| worker to page | `rendered` | `src/stretchWorker.ts:18` |

The worklet processor name is `paulstretch-player` (`src/stretchWorklet.ts:94`).

## Types
`KeyResult`, `TempoResult`, `AssayResult`, `MetricDefinition` are in `src/types.ts`. `ASSAY_N` is 2048 (`src/assayEngine.ts:28`). The frame budget is 9000 (`src/assayEngine.ts:74`).

## App description and problems
`describe()` is at `src/app.ts:503`. Problem codes: `file_unreadable`, `permission_denied`, `device_busy`, `unsupported_browser`, `save_failed`.

## Build and test
| Command | What it does |
|---|---|
| `npm run build` | `tsc` writes `dist/` (TypeScript 7.0.2) |
| `npm test` | `node --test`, then `scripts/check-dist.mjs` |

`node --test` passed 21 tests on 2026-12-24. The `dist` check was not run.

## Standards
Krumhansl-Schmuckler key profiles (`src/chromagram.ts:6`). RIFF WAVE PCM (`src/exportEngine.ts:51`).
