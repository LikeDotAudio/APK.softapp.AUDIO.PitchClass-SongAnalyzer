# Known Issues — AUDIO.PitchClass-SongAnalyzer

* **Low-note chroma is coarse at 48 kHz.** `analyzeAudioBuffer` uses 2048-point frames
  (`ASSAY_N`), so at 48 kHz a bin is 23.4 Hz wide — wider than a semitone below about 400 Hz.
  Energy of low notes lands in neighbouring pitch classes and can move the key (an A-major scale
  at A3 reads C♯ major; the same scale from A5 reads A major). At 22.05 kHz the bins are 10.8 Hz
  and the A3 scale reads correctly. A larger FFT (or a constant-Q chroma) for the chroma pass would
  fix it; the tests pin today's behaviour above 400 Hz (`test/assay.test.mjs`).
* **Tempo resolution is one STFT hop.** `detectTempo` picks a whole-frame lag, so at 48 kHz
  (hop 1024, 46.9 frames/s) a click track at 120 BPM reads within ~1 BPM; at 22.05 kHz the error
  reaches ~2.5 BPM (117.45 for 120).
* Measured 2026-10-30 in headless Chrome against the bench broker (`ws://127.0.0.1:9001`): the
  demo song published both leaves (`key` "F♯ major", `bpm` 96.98) and the WAV take rendered in the
  Worker (1 920 044 bytes, 10 s stereo 16-bit at 48 kHz). Since the audit, `bpm` is published rounded
  to 2 places and both payloads carry `v: 1`.

Checked against the code on 2026-10-30.
