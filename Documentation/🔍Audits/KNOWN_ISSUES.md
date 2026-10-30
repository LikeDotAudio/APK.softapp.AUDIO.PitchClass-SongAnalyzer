# Known Issues — AUDIO.PitchClass-SongAnalyzer

* Tests cover only the live row and the key (`test/liveProbe.test.mjs`); the song assay and the
  tempo detector have none. No `package.json`, so the TypeScript version that builds `dist/` is a
  convention (7.0.2), not a lock.
* Measured 2026-10-30 in headless Chrome against the bench broker (`ws://127.0.0.1:9001`): the
  demo song published both leaves (`key` "F♯ major", `bpm` 96.98) and the WAV take rendered in the
  Worker (1 920 044 bytes, 10 s stereo 16-bit at 48 kHz). `bpm` is published unrounded.

Checked against the code on 2026-10-30.
