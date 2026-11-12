# Smoke test — AUDIO.PitchClass-SongAnalyzer

Is `AUDIO.PitchClass-SongAnalyzer` deployed? Written by `.apk.scripts/smoke.py` from the module's own shape; what each check means is in that script's header.

← [Wiki home](../README.md)

**✅ PASS** — 3/3 checks, since 2026-11-12 00:15 EST

| Check | Target | Result | Detail |
|---|---|---|---|
| pushed | [APK.softapp.AUDIO.PitchClass-SongAnalyzer](https://github.com/LikeDotAudio/APK.softapp.AUDIO.PitchClass-SongAnalyzer.git) | ✅ | HEAD is on origin |
| web | [index.html](https://apk.audio/APK%3ASoftapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html) | ✅ | HTTP 200 |
| app | `OS/Scanalyzer Song` → `PODS/POD.THIN/Softapps/SCANALYZER_SUITE/SCANALYZER.Like.audio/Web_Front/dist/index.html` | ✅ | present |

Re-run: `python3 .apk.scripts/smoke.py PODS/POD.THIN/Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer`

<!-- smoke:sig f2dfb88f258b since 2026-11-12 00:15 EST -->
