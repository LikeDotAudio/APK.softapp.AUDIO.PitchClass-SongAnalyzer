# Delivery — AUDIO.PitchClass-SongAnalyzer

How it is built, tested and shipped, and where it lands.

| Step | What happens | Automated? |
|---|---|---|
| Build | `tsc -p tsconfig.json` (ES2022 modules, `src/` → `dist/`). There is no `package.json`; `npx -p typescript@7.0.2 tsc -p tsconfig.json` reproduces the committed `dist/` byte for byte (checked 2026-10-30). **Commit `dist/` with `src/`** — the page loads only `dist/`. | no |
| Test | `node --test test/*.test.mjs` — runs `test/liveProbe.test.mjs` against the committed `dist/` (the live row's measurements, pitch class, key). Build first. | no |
| Commit / push | Own repo (`origin` `https://github.com/LikeDotAudio/APK.softapp.AUDIO.PitchClass-SongAnalyzer.git`), submodule of APK.audio at `PODS/POD.THIN/Softapps/AUDIO/AUDIO.PitchClass-SongAnalyzer`; `.apk.scripts/deploy_all.py` at the monorepo root pushes every submodule and bumps the pointers. | by hand |
| Site | The monorepo's `.github/workflows/ci.yml` runs `PODS/POD.THIN/WEB.Frontend-Assets/.apk.scripts/deploy.py` on every push to `main`: FTPS upload of the checkout, the `PODS/POD.THIN/Softapps` tree to `APK:Softapps/`. It builds nothing, so a `src/` edit without a rebuilt `dist/` ships the old code. | yes, on push |
| Bench image | `PODS/POD.THIN/WEB.Frontend-Assets/Docker/Dockerfile` copies the Softapps tree into nginx at `/srv/www/Softapps` (alias `/APK:Softapps`); rebuild with `up-stack.sh WEB.Frontend-Assets`. `DATABASE.server.SQL` proxies `/APK:Softapps/` to it and carries no copy (PLAN-3421.01). | no |
| Bus | Needs mqtt.js from the host (`/engine/vendor/`, `/FrontEnd/vendor/`, `/APK:FrontEnd/vendor/` or `/APK:OS/vendor/`) and Mosquitto's websocket listener on `:9001`. | — |

**Live**: <https://apk.audio/APK%3ASoftapps/AUDIO/AUDIO.PitchClass-SongAnalyzer/index.html>
(HTTP 200 on 2026-10-30; no broker there, so `bus: unavailable`). The smoke result is on the
[wiki home](../README.md).

**Not automated**: compiling `dist/`, running the tests, rebuilding the bench image, pushing the submodule.
