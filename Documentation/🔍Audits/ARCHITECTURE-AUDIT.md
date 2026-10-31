# 🔍 Architecture audit — AUDIO.PitchClass-SongAnalyzer (2026-10-30)

Audited against the APK.audio multi-repo architecture standard: coupling, boundaries, duplication, contracts.
← [Audits](INDEX.md) · Improvements: [🛣Roadmap/IMPROVEMENTS.md](../%F0%9F%9B%A3Roadmap/IMPROVEMENTS.md)

## Bounded context
A browser-only song measurement probe: level, spectrum, stereo, chromagram and key, BPM, and a Paulstretch drone with WAV export. It publishes two retained analysis leaves. TypeScript in `src/` (about 1.9k lines), compiled to a committed `dist/`, with no runtime dependencies and no server.
**What I sampled:** every file in `src/`, plus `display.json`, `index.html` (head), `tsconfig.json`, `test/liveProbe.test.mjs` and `Documentation/🔍Audits/KNOWN_ISSUES.md`.

## Context map
| Talks to | How (topic / endpoint / file / import) | Relationship |
|---|---|---|
| Broker | publishes retained `<display.json topic>/{chromagram,key_bpm}` (`src/busLink.ts`), `v: 1` payloads | Published Language |
| WEB.Frontend-Assets | `<script src="/FrontEnd/shared/apk-bus.js">` → `window.APKBus` (broker choice, the one mqtt.js) | Conformist (shared helper) |
| WEB.OsApi walker / Launch Pad | `display.json` (also the topic's one spelling, read at boot) | Conformist |

## Scorecard
| Category | Score (0–3) | Finding |
|---|---|---|
| Coupling & Cohesion | 3 | No file imports outside the repo; the one runtime reach is the shared bus helper by its published path. |
| Boundary Integrity | 3 | `busLink.ts` is the single bus door; broker policy is the shared helper's; payloads versioned. |
| Duplication Control | 3 | No private broker bootstrap; topic spelled once. The private FFT is kept by design (PRINCIPLES 9). |
| Testing & Contracts | 3 | `npm test`: live row, key, assay, tempo, payload shape and publish path, and a dist-equals-build check. |
| Change management | 3 | `typescript` pinned and locked; `PAYLOAD_VERSION`; `dist/` proven against `src/`. |
Score key: 3 meets the standard · 2 minor gaps · 1 significant gaps · 0 absent / violated.

## Findings
1. **Good: the bus is one door and optional.** `src/busLink.ts` owns the only publish; a missing helper, manifest or broker changes only the status line, and the leaves are retained because "the measurement is state, not an event".
2. **Good: no runtime dependencies.** Workers and the AudioWorklet are loaded with `new URL('./…', import.meta.url)`; nothing reaches outside the folder at build time.
3. **Measured limits (not architecture).** Low-note chroma at 48 kHz and one-hop tempo resolution — see [KNOWN_ISSUES](KNOWN_ISSUES.md).

Delivered items: see [🌍Publishing/DELIVERY.md](../%F0%9F%8C%8DPublishing/DELIVERY.md) "Delivered from the 2026-10-30 audit".
