# Delivery — AUDIO.PitchClass-SongAnalyzer

How it is built, tested and shipped, and where it lands.

| Step | What happens | Automated? |
|---|---|---|
| Build | `npm ci && npm run build` — `tsc -p tsconfig.json` (ES2022 modules, `src/` → `dist/`) with `typescript` pinned to 7.0.2 in `package.json` / `package-lock.json`. **Commit `dist/` with `src/`** — the page loads only `dist/`. | no |
| Test | `npm test` — `node --test` runs `test/*.test.mjs` against the committed `dist/` (live row, pitch class and key, the song assay and tempo on click tracks and a scale, the bus topics/payloads/publish), then `scripts/check-dist.mjs` fails if `dist/` differs from a fresh build. The one command to run before a push. | by hand |
| Commit / push | Own repo (`origin` `https://github.com/LikeDotAudio/APK.softapp.AUDIO.PitchClass-SongAnalyzer.git`), submodule of APK.audio at `PODS/POD.THIN/Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer`; `.apk.scripts/deploy_all.py` at the monorepo root pushes every submodule and bumps the pointers. | by hand |
| Site | The monorepo's `.github/workflows/ci.yml` runs `.apk.scripts/deploy.py (root)` on every push to `main`: FTPS upload of the checkout, the `PODS/POD.THIN/Softapps` tree to `APK:Softapps/`. It builds nothing, so a `src/` edit without a rebuilt `dist/` ships the old code. | yes, on push |
| Bench image | `PODS/POD.THIN/WEB.Frontend-Assets/Docker/Dockerfile` copies the Softapps tree into nginx at `/srv/www/Softapps` (alias `/APK:Softapps`); rebuild with `up-stack.sh WEB.Frontend-Assets`. `DATABASE.server.SQL` proxies `/APK:Softapps/` to it and carries no copy (PLAN-3421.01). | no |
| Bus | Needs `/FrontEnd/shared/apk-bus.js` from the host (WEB.Frontend-Assets; it brings the one vendored mqtt.js) and a broker it can find (`oa_bus_url`, the OS shell's, or the same-origin `/mqtt`). | — |

**Live**: <https://apk.audio/APK%3ASoftapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html>
(HTTP 200 on 2026-10-30; no broker there, so `bus: unavailable`). The smoke result is on the
[wiki home](../README.md).

**Not automated**: compiling `dist/`, running `npm test`, rebuilding the bench image, pushing the submodule.

## Delivered from the 2026-10-30 audit
A softapp tile in the OS Launch Pad (group Scanalyzer › Measurement Probe), carried by the WEB.Frontend-Assets image.
- **Shared bus helper adopted** — `brokerUrl()`, `isLocalOrigin()`, `loadMqtt()` and the `MQTT_SOURCES` list are gone from `src/busLink.ts`; `index.html` loads `/FrontEnd/shared/apk-bus.js` (WEB.Frontend-Assets, foundation W09) and `busLink.ts` connects through `window.APKBus` and publishes. The private `ws://<host>:9001` guess goes with it (W09's broker order: `oa_bus_url`, the OS shell's broker, same-origin `/mqtt`). Verified by `test/busLink.test.mjs` (stub APKBus: held until connect, shared-shell link, no helper / no broker / no manifest only change the state; no private bootstrap left in the source).
- **Topic spelled once** — `busLink.ts` reads `topic` from `display.json` at boot (`topicsFrom`); the hard-coded `TOPIC` is gone. Verified by `test/busLink.test.mjs` (no second spelling in `busLink.ts`).
- **Held to contracts (WS-02/WS-03/WS-06)** — the unread `arraysIn`, `dataOut` and `dataChannels` keys are gone from `display.json`; the leaves are no longer retained (the `gui` family is live-event and `Display` is not a declared state root); `test/topics.test.mjs` imports `contracts/generated/web/apk-contracts.mjs` and checks the topic, `Topics.parse(...).kind === 'gui'` and the retain flag.
- **Pinned build and a dist check** — `package.json` pins `typescript` 7.0.2 (`package-lock.json`); `npm run build` compiles; `scripts/check-dist.mjs` rebuilds into a temp dir and fails if `dist/` differs. No CI workflow: per the monorepo's rule the check is the one local command `npm test`. Verified: `check-dist: dist/ matches a fresh build (14 files)`.
- **Versioned, tested payloads** — both leaves carry `v: 1` (`PAYLOAD_VERSION`); `bpm` is rounded to 2 places (was unrounded). Verified by `test/busLink.test.mjs` (both documents' keys, rounding, nulls).
- **Assay and tempo tests** — `test/assay.test.mjs`: click tracks at 120 and 90 BPM measure within 2 BPM, 60 BPM folds to 120, a too-short envelope is `null`, a stereo A-major scale reads A major with L=R correlation 1, peak/RMS/crest consistent. The tests surfaced two measured limits, now in KNOWN_ISSUES and PRINCIPLES "Broken here": low-note chroma smears at 48 kHz (2048-point frames), and tempo resolution is one STFT hop.
- **Private FFT** — Kept by design: the analysis runs in ES modules, a module Worker and an AudioWorklet with no runtime dependency, and Frontend-Assets' `dsp.js` is a window-global script those cannot import (PRINCIPLES 9).
- **Shared pitch detector (handoff from S02-capture)** — not applicable: this app has no pitch detector to replace. The "Autocorrelation" in `index.html` labels the BPM method (onset-flux autocorrelation, `src/tempoDetector.ts`); pitch classes come from FFT bins (`src/chromagram.ts` `pcOfHz`), not from a fundamental estimate.

Tested: `npm ci && npm test` — 18/18 `node --test`, `check-dist` matches.

## Delivered 2026-11-11 – 2026-11-12

From this repository's own commits (the commit message is the record):

- vendor: apk-contracts web bundle refreshed from contracts/generated/web (report.ts: LogLine + ProblemRecord, System/Problems family) (`a4f4494`)
- vendor/apk-softapp: re-vendored — every problem card is reported through the SDK (ROAD-3695 step 2) (`be015b9`)
- vendor: apk-contracts web bundle refreshed from contracts/generated/web (five report codes, ROAD-3695; unit-gate, ROAD-3684) (`d30850a`)
- re-vendor apk-contracts web bundle: contracts 2.4.0 retires APK.audio/Tests/{suite} (ROAD-3729) (`4fa2041`)
- wiki: lanes, README and smoke result refreshed (wiki.py + smoke.py) (`7179168`)
- vendor: apk-contracts re-vendored (contracts gained the youtube_audio problem codes, root f013ba68a) (`4442c10`)
- vendor/apk-contracts: refresh to contracts/generated/web after ROAD-3759 (contracts split; CHAT_TOPIC origin note) (`1fae35d`)
- vendor: apk-softapp / apk-table re-joined from their parts (one GENERATED banner line; ROAD-3762) (`1cbb791`)

## Releases
- **Released `2.0.0`, tag `v2.0.0`** (2026-11-01, ROAD-3452, the owner's V2) — no SDK pin; every manifest says 2.0.0; GitHub release `v2.0.0`.
