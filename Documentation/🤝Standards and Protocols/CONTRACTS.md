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
| `<song>_assay_metrics.csv` | header `MEASURE,SOURCE_SONG,PROBE_DRONE,UNIT`, eight measure rows (only when a song was measured), a blank line, header `PITCH_CLASS,NOTE_NAME,SOURCE_WEIGHT,PROBE_WEIGHT`, 12 rows | `src/exportEngine.ts:17` |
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
`describe()` is at `src/app.ts:503`. Problem codes in `describe()`: `file_unreadable`, `permission_denied`, `device_busy`, `unsupported_browser`, `save_failed`. The page also raises `script_error` when the stretch player stops (`src/app.ts:265`).

## Build and test
| Command | What it does |
|---|---|
| `npm run build` | `tsc` writes `dist/` (TypeScript 7.0.2) |
| `npm test` | `node --test`, then `scripts/check-dist.mjs` |

`node --test` passed 21 tests on 2026-12-24. The `dist` check was not run.

## Standards
Krumhansl-Schmuckler key profiles (`src/chromagram.ts:6`). RIFF WAVE PCM (`src/exportEngine.ts:51`).

## Message fields
| Message | Fields | Kept at |
|---|---|---|
| `load` | `sampleRate`, `channels` (up to 2 `Float32Array`), `length` | `src/stretchWorker.ts:45` |
| `params` | `stretch`, `smear`, `win` (seconds), `gen` | `src/stretchWorker.ts:53` |
| `feed` | `port` (a `MessagePort`) | `src/stretchWorker.ts:75`, `src/stretchWorklet.ts:34` |
| `render` / `rendered` | `frames` / `l`, `r` | `src/stretchWorker.ts:60` |
| `chunk` | `l`, `r`, `gen`; a chunk older than the last `flush` is dropped | `src/stretchWorker.ts:40`, `src/stretchWorklet.ts:47` |

## Sidecar assay fields
`sourceAssay` and `liveProbeAssay` have `peak_dBFS`, `rms_dBFS`, `crest_dB`, `centroid_Hz`, `flatness`, `stereoCorrelation`, `detectedKey`, `keyConfidence`, `detectedTempoBpm`, `pitchClasses` (`src/exportEngine.ts:113`). The `version` in the sidecar is `1.0.0` (`src/exportEngine.ts:6`); `package.json` says `2.0.0`.

## Control ranges
| Control | Range | Kept at |
|---|---|---|
| Stretch | 1 to 64, logarithmic | `src/app.ts:92` |
| Window | 0.03 to 2 s, logarithmic; FFT size is a power of two, 256 to 65536 | `src/app.ts:94`, `src/paulstretchEngine.ts:14` |
| Smear, level | 0 to 1 | `index.html:552`, `index.html:569` |

## Exported functions
`analyzeAudioBuffer`, `dbOf`, `dbTxt`, `hzTxt`, `signedTxt`, `flatTxt` (`src/assayEngine.ts`); `topicsFrom`, `assayPayloads`, `createBusLink`, `connectBus`, `publishAssay` (`src/busLink.ts:38`); `pcOfHz`, `detectKey` (`src/chromagram.ts:9`); `exportAssayJson`, `exportAssayCsv`, `encodeWavBlob`, `downloadWavFile` (`src/exportEngine.ts`); `FastFourierTransform`; `LiveProbe.measure` (`src/liveProbe.ts:51`); `paulWindowFrames`, `PaulstretchStretcher` (`src/paulstretchEngine.ts:14`); `SpectrogramRenderer`; `detectTempo` (`src/tempoDetector.ts:3`); `assayRows`, `METRICS`, `UiRenderer` (`src/uiRenderer.ts`).

## Files and helpers the page loads
| Contract | Kept at |
|---|---|
| `/APK:OS/vendor/apk-contracts/apk-tokens.css` (tokens `--apk-accent`, `--apk-accent-rgb`) | `index.html:9` |
| `/FrontEnd/shared/apk-bus.js` (`APKBus.connect({clientId})`; link `on`, `publish`, `connected`, `url`) | `index.html:629`, `src/busLink.ts:116` |
| Table `pitchclass-assay` (`APKTable`), columns `label`, `sv`, `dv`, `fate` | `src/uiRenderer.ts:87` |
| `display.json` also has `id`, `name`, `icon`, `group`, `subGroup`, `kind`, `class`, `app`, `description`, `autostart` | `display.json:2` |
| `test/topics.test.mjs` needs `contracts/generated/web/apk-contracts.mjs` in a parent folder | `test/topics.test.mjs:12` |

## Audit coverage
Line-by-line audit of 2026-12-24. Read: `index.html`, `display.json`, `package.json`, `tsconfig.json`, `.gitignore`, `scripts/check-dist.mjs`, all of `src/`, all of `test/` (blank, brace-only, import and whole-line script comment lines were filtered out). Not read: `dist/` (build output), `vendor/`, `package-lock.json`, `icon.svg`, `README.md`.
