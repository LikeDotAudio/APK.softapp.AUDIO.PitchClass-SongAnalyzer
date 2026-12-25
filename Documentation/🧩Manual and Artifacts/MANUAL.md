# Pitch Class and SongAnalyzer — user manual

## Purpose
The app measures a song in your browser. It gives level, spectrum, stereo, key and tempo values. It plays the song as a slow drone. It exports the results.

## Before you start
- Serve the folder over HTTP. The app does not load from a file.
- Use `https` or `localhost` for the microphone.
- Use headphones.

WARNING: When the microphone probe runs, the page also sends the microphone to your speakers. This can cause loud feedback. Use headphones.

## Install and start
You install nothing to use the app. The compiled files are in `dist/`.

To change the code, run `npm ci`, then `npm run build`.

On the portal, open `/APK:Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html`.

## How to operate
Measure a song:
1. Drop an audio file on the drop zone, or click the zone.
2. Wait for the frame count to show.
3. Read the headline and the chromagram.

To try the app without a file, click `Test Synthesized F# Major Song`.

Listen to the drone:
1. Set `LEVEL` to a low value.
2. Click `Play Stretched Drone Engine`.
3. Move `Stretch`, `Smear` and `Window`.
4. Click the same button to stop.

Measure a live signal:
1. Put on headphones.
2. Click `Start Mic / Line Probe`.
3. Permit the microphone.
4. Click the button again to stop.

Export:
1. Click `Export Sidecar (.json)` for all values.
2. Click `Export Metrics (.csv)` for a table.
3. Click `Export Stretched Take (.wav)` for 10 seconds of the drone.

## The screen
![The built-in test song measured, with the drone playing](../%F0%9F%93%B8Shots/AUDIO.PitchClass-SongAnalyzer-demo.png)

The spectrogram and the three drone sliders are at the top. The assay panel is at the bottom. Pink bars show the pitch classes of the song. Green lines show the pitch classes of the drone or the microphone.

The test song is an F sharp major chord at 97 BPM. The app reads it as F sharp major, 97 BPM. The screenshot shows the app without a broker.

## Troubleshooting
| Problem | Cause | Action |
|---|---|---|
| The metric table does not show | The host has class `apk-table-host`, and `vendor/apk-table/apk-table.css` hides it | Read the headline, or export the CSV |
| A card says that the file cannot be read | The browser cannot decode it | Use WAV, MP3, FLAC, OGG or AAC |
| The key is wrong for low notes | The FFT bins are too wide below about 400 Hz | Do not trust the key for bass only material |
| The status says `bus: unavailable` | This host has no broker | Nothing. Downloads still work |
| The microphone button gives a card | No permission, or not a secure address | Allow the microphone, use `localhost` or `https` |
| The drone stops | The audio worklet failed | Click `Retry`, then lower `Stretch` or `Window` |

## Limits
- The live probe gives no tempo.
- The fact box says `21.5 Hz`. That is true at 44.1 kHz. At 48 kHz a bin is 23.4 Hz.
- A song longer than the frame budget uses a wider hop.
- Stretch is 1 to 64 times. Window is 0.03 to 2 seconds.
