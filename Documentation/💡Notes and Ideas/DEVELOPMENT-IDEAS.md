# Development ideas — AUDIO.PitchClass-SongAnalyzer

These are directions that the code and notes show. They are not a plan. Plans live only in the root `roadmap.htm`.

- **A finer chroma pass.** The Known Issues page names a larger FFT or a constant-Q chroma as the fix for low notes.
- **A shared DSP module.** `fftEngine.ts` is private by design. The principles say to replace it when a shared module exists.
- **The measurement as an interface.** Two small versioned payloads carry key and pitch classes. A consumer that sees a higher `v` does not guess.
- **Compare source and result.** The same probe reads the drone and the microphone, so a change by the stretch is visible beside the source.
- **Work in slices.** The assay yields every 12 ms and a new file cancels it. The page stays usable on long songs.
