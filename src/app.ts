import { UiRenderer } from './uiRenderer.js';
import { analyzeAudioBuffer, ASSAY_N } from './assayEngine.js';
import { AssayResult } from './types.js';
import { LiveProbe } from './liveProbe.js';
import { paulWindowFrames } from './paulstretchEngine.js';
import { SpectrogramRenderer } from './spectrogramCanvas.js';
import { exportAssayJson, exportAssayCsv, downloadWavFile } from './exportEngine.js';
import { connectBus, publishAssay } from './busLink.js';

/* The SDK (vendor/apk-softapp, a classic script in index.html): a failure is
   drawn as what happened / why / do this, with Retry. Absent (a checkout
   without the vendor copy) the console still says it. */
function showProblem(what: any, opts: Record<string, any>): void {
    const sdk = (window as any).APKSoftapp;
    if (!sdk || typeof sdk.showProblem !== 'function') { console.warn('[PitchClass]', opts && opts.subject, what); return; }
    if (typeof what !== 'string') {
        // A thrown thing → its code first, so this page's own steps (opts.fix) still go on top.
        const p = sdk.explain(what, { subject: opts.subject });
        opts = { ...opts, detail: opts.detail || p.detail };
        what = p.code;
    }
    sdk.showProblem(what, opts);
}

let audioCtx: AudioContext | null = null;
let currentBuffer: AudioBuffer | null = null;
let sourceAssay: AssayResult | null = null;
let liveAssay: AssayResult | null = null;
let activeAnalysisJob: { cancel: () => void } | null = null;
let currentSongName: string = 'song';

// Paulstretch & Spectrogram Engine
/* The stretched drone: grains made in a Worker, played by an AudioWorklet.
   PLAN-3315.01 step 9 — the ScriptProcessor this replaces ran the FFTs on
   the page's main thread. `stretchGen` counts parameter changes, so the
   worklet can drop chunks made with the old window. */
let stretchWorker: Worker | null = null;
let stretchNode: AudioWorkletNode | null = null;
let stretchGen = 0;
let lastWindowFrames = 0; // FFT size the worker was last told
let stretchModule: Promise<void> | null = null;
let specRenderer: SpectrogramRenderer | null = null;
let mainAnalyser: AnalyserNode | null = null;
let mainGain: GainNode | null = null;
let isStretcherPlaying = false;

// Mic Probe Engine
let micStream: MediaStream | null = null;
let micSourceNode: MediaStreamAudioSourceNode | null = null;

/* The live probe row, measured the same way for the mic and the drone
   (liveProbe.ts): a stereo AnalyserNode pair on the source, read every
   200 ms. `probeOwner` says whose it is, so stopping one source never
   stops the other's. */
type ProbeOwner = 'mic' | 'drone';
let probeTimer: ReturnType<typeof setInterval> | null = null;
let probeOwner: ProbeOwner | null = null;

function startLiveProbe(owner: ProbeOwner, source: AudioNode, channels: number, durOf: () => number): void {
    const ctx = getAudioContext();
    if (probeTimer) clearInterval(probeTimer);
    const splitter = ctx.createChannelSplitter(2);
    source.connect(splitter);
    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    analyserL.fftSize = ASSAY_N;
    analyserR.fftSize = ASSAY_N;
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, channels > 1 ? 1 : 0);
    const probe = new LiveProbe(ASSAY_N, ctx.sampleRate);
    const tdL = new Float32Array(ASSAY_N);
    const tdR = new Float32Array(ASSAY_N);
    probeOwner = owner;
    probeTimer = setInterval(() => {
        analyserL.getFloatTimeDomainData(tdL);
        analyserR.getFloatTimeDomainData(tdR);
        liveAssay = probe.measure(tdL, tdR, durOf());
        if (renderer) renderer.renderAssay(sourceAssay, liveAssay);
    }, 200);
}

function stopLiveProbe(owner: ProbeOwner): void {
    if (probeOwner !== owner) return;
    if (probeTimer) clearInterval(probeTimer);
    probeTimer = null;
    probeOwner = null;
}

let renderer: UiRenderer | null = null;
let animFrameReq: number | null = null;

const STRETCH_LO = 1.0;
const STRETCH_HI = 64.0;
const WIN_LO = 0.03;
const WIN_HI = 2.0;

function logMap(t: number, lo: number, hi: number): number {
    return lo * Math.pow(hi / lo, t);
}

function readStretch(): number {
    const el = document.getElementById('stretch') as HTMLInputElement;
    return el ? logMap(parseFloat(el.value), STRETCH_LO, STRETCH_HI) : 4.3;
}

function readWin(): number {
    const el = document.getElementById('win') as HTMLInputElement;
    return el ? logMap(parseFloat(el.value), WIN_LO, WIN_HI) : 0.341;
}

function getAudioContext(): AudioContext {
    if (!audioCtx) {
        const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtxClass) {
            showProblem('unsupported_browser', { subject: 'Web Audio', detail: 'this browser has no AudioContext' });
            throw new Error('no Web Audio in this browser');
        }
        audioCtx = new AudioCtxClass();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch((err) => showProblem(err, { subject: 'Web Audio',
            fix: ['Click a button on the page once: a browser only starts audio after a click or key press.'] }));
    }
    return audioCtx;
}

function refreshSliderLabels(): void {
    const stVal = readStretch();
    const smearEl = document.getElementById('smear') as HTMLInputElement;
    const smearVal = smearEl ? parseFloat(smearEl.value) : 0.84;
    const ctx = audioCtx;
    const winVal = ctx ? paulWindowFrames(readWin(), ctx.sampleRate) / ctx.sampleRate : readWin();

    const stOut = document.getElementById('stretchV');
    if (stOut) stOut.textContent = (stVal < 10 ? stVal.toFixed(1) : Math.round(stVal).toString()) + '×';

    const smearOut = document.getElementById('smearV');
    if (smearOut) smearOut.textContent = smearVal.toFixed(2);

    const winOut = document.getElementById('winV');
    if (winOut) winOut.textContent = winVal.toFixed(3) + ' s';

    if (stretchWorker) {
        const win = readWin();
        const changedWindow = ctx !== null && paulWindowFrames(win, ctx.sampleRate) !== lastWindowFrames;
        if (changedWindow) {
            /* A new window resets the stretcher's queue; the chunks already
               queued in the worklet were made with the old one, so they go
               too — as the ScriptProcessor's queue did. */
            stretchGen++;
            lastWindowFrames = paulWindowFrames(win, ctx!.sampleRate);
            if (stretchNode) stretchNode.port.postMessage({ op: 'flush', gen: stretchGen });
        }
        stretchWorker.postMessage({ op: 'params', stretch: stVal, smear: smearVal, win, gen: stretchGen });
    }
}

function startSpectrogramLoop(): void {
    if (animFrameReq !== null) return;

    const freqData = new Uint8Array(1024);

    const draw = () => {
        animFrameReq = requestAnimationFrame(draw);
        if (mainAnalyser && specRenderer && audioCtx) {
            mainAnalyser.getByteFrequencyData(freqData);
            specRenderer.drawColumn(freqData, audioCtx.sampleRate);
        }
    };
    draw();
}

function stopSpectrogramLoop(): void {
    if (animFrameReq !== null) {
        cancelAnimationFrame(animFrameReq);
        animFrameReq = null;
    }
}

function initAudioGraph(): void {
    const ctx = getAudioContext();
    if (!mainGain) {
        mainGain = ctx.createGain();
        const gainEl = document.getElementById('gain') as HTMLInputElement;
        mainGain.gain.value = gainEl ? parseFloat(gainEl.value) : 0.7;
    }
    if (!mainAnalyser) {
        mainAnalyser = ctx.createAnalyser();
        mainAnalyser.fftSize = 2048;
        mainAnalyser.smoothingTimeConstant = 0.8;
    }
    mainGain.connect(mainAnalyser);
    mainAnalyser.connect(ctx.destination);
}

function stopStretcher(): void {
    stopLiveProbe('drone');
    if (stretchNode) {
        stretchNode.port.onmessage = null;
        stretchNode.disconnect();
        stretchNode = null;
    }
    if (stretchWorker) {
        stretchWorker.terminate();
        stretchWorker = null;
    }
}

function togglePaulstretchPlay(play?: boolean): void {
    const ctx = getAudioContext();
    initAudioGraph();

    const playBtn = document.getElementById('playBtn') as HTMLButtonElement | null;
    const stageState = document.getElementById('stageState');

    const shouldPlay = play !== undefined ? play : !isStretcherPlaying;

    if (!shouldPlay) {
        stopStretcher();
        isStretcherPlaying = false;
        if (playBtn) {
            playBtn.textContent = '▶ Play Stretched Drone Engine';
            playBtn.classList.remove('active');
        }
        if (stageState) stageState.textContent = 'IDLE SPECTROGRAM';
        stopSpectrogramLoop();
        return;
    }

    if (!currentBuffer) return;
    stopStretcher();
    const buffer = currentBuffer;

    /* The song goes to the worker as copies of its channels, transferred —
       the page keeps its AudioBuffer for the assay and the WAV export. */
    const worker = new Worker(new URL('./stretchWorker.js', import.meta.url), { type: 'module' });
    stretchWorker = worker;
    const channels: Float32Array[] = [];
    for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c).slice());
    worker.postMessage({ op: 'load', sampleRate: ctx.sampleRate, channels, length: buffer.length },
        channels.map(ch => ch.buffer));
    lastWindowFrames = -1;
    refreshSliderLabels();

    if (!stretchModule) {
        stretchModule = ctx.audioWorklet.addModule(new URL('./stretchWorklet.js', import.meta.url).href)
            .catch((err) => { stretchModule = null; throw err; });
    }
    stretchModule.then(() => {
        if (stretchWorker !== worker) return; // stopped, or restarted, while the module loaded
        const node = new AudioWorkletNode(ctx, 'paulstretch-player', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2]
        });
        stretchNode = node;
        const feed = new MessageChannel();
        worker.postMessage({ op: 'feed', port: feed.port1 }, [feed.port1]);
        node.port.postMessage({ op: 'feed', port: feed.port2 }, [feed.port2]);

        // The live row measures what the drone actually plays.
        startLiveProbe('drone', node, 2, () => currentBuffer ? currentBuffer.duration * readStretch() : 0);
        node.onprocessorerror = () => {
            togglePaulstretchPlay(false);
            showProblem('script_error', { subject: 'Stretched drone', detail: 'the stretch player (AudioWorklet) stopped',
                fix: ['Press Retry (or ▶ Play) to start the drone again; a smaller Stretch or Window is lighter on the CPU.'],
                onRetry: () => togglePaulstretchPlay(true) });
        };
        node.connect(mainGain!);
    }).catch((err) => {
        if (stretchWorker === worker) togglePaulstretchPlay(false);
        showProblem(err, { subject: 'Stretched drone', detail: 'dist/stretchWorklet.js could not load: ' + String(err && err.message || err),
            fix: ['Reload the page; if it persists the served dist/ is incomplete (rebuild: npm run build).'],
            onRetry: () => togglePaulstretchPlay(true) });
    });

    isStretcherPlaying = true;

    if (playBtn) {
        playBtn.textContent = '■ Stop Stretched Drone Engine';
        playBtn.classList.add('active');
    }
    if (stageState) stageState.textContent = 'STRETCHING AUDIO ENGINE ACTIVE';

    startSpectrogramLoop();
}

function processAudioFile(file: File) {
    const ctx = getAudioContext();
    currentSongName = file.name.replace(/\.[^/.]+$/, "");

    if (renderer) renderer.updateStatus("reading file…");

    const reader = new FileReader();
    reader.onerror = () => {
        if (renderer) renderer.updateStatus('error: the file could not be read');
        showProblem('file_unreadable', { subject: file.name, detail: String(reader.error && reader.error.message || 'FileReader failed'),
            fix: ['Check the file is still where it was (not on an unplugged drive) and open it again.'],
            onRetry: () => processAudioFile(file) });
    };
    reader.onload = async (e) => {
        if (!e.target?.result) return;
        try {
            if (renderer) renderer.updateStatus("decoding audio…");
            const buf = await ctx.decodeAudioData(e.target.result as ArrayBuffer);
            currentBuffer = buf;

            const playBtn = document.getElementById('playBtn') as HTMLButtonElement | null;
            if (playBtn) playBtn.disabled = false;

            const exportWavBtn = document.getElementById('exportWavBtn') as HTMLButtonElement | null;
            if (exportWavBtn) exportWavBtn.disabled = false;

            runAssayOnBuffer(buf);
        } catch (err: any) {
            if (renderer) renderer.updateStatus(`error: ${err.message || 'decode failed'}`);
            showProblem('file_unreadable', { subject: file.name,
                detail: 'the browser could not decode it as audio: ' + String(err && err.message || err),
                fix: ['Use a WAV, MP3, FLAC, OGG or M4A/AAC file the browser can play (a video, a MIDI or a DRM-locked file will not decode).',
                    'Or press ⚡ Test Synthesized F# Major Song to check the analyzer itself.'],
                onRetry: () => processAudioFile(file) });
        }
    };
    reader.readAsArrayBuffer(file);
}

function runAssayOnBuffer(buf: AudioBuffer) {
    if (activeAnalysisJob) {
        activeAnalysisJob.cancel();
    }

    if (renderer) renderer.updateStatus("measuring STFT & chromagram · 0%");

    activeAnalysisJob = analyzeAudioBuffer(
        buf,
        (pct) => {
            if (renderer) renderer.updateStatus(`measuring STFT & chromagram · ${Math.round(pct * 100)}%`);
        },
        (result) => {
            sourceAssay = result;
            publishAssay(result, currentSongName);
            if (renderer) {
                renderer.updateStatus(`${result.frames} frames · ${(1000 / result.frameRate).toFixed(0)} ms hop`);
                renderer.renderAssay(sourceAssay, liveAssay);
            }
        }
    );
}

function generateSynthesizedSample() {
    const ctx = getAudioContext();
    currentSongName = 'synthesized_fsharp_major';
    const sr = ctx.sampleRate;
    const dur = 3;
    const len = sr * dur;
    const buf = ctx.createBuffer(2, len, sr);
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);

    // Generate F# Major Triad (F#4: 369.99Hz, A#4: 466.16Hz, C#5: 554.37Hz) with 97 BPM pulse
    const bpm = 97;
    const pulsePeriod = (60 / bpm) * sr;

    for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.pow(1 - (i % pulsePeriod) / pulsePeriod, 2);
        const sig = (
            Math.sin(2 * Math.PI * 369.99 * t) * 0.5 +
            Math.sin(2 * Math.PI * 466.16 * t) * 0.3 +
            Math.sin(2 * Math.PI * 554.37 * t) * 0.2
        ) * env;

        L[i] = sig * 0.6;
        R[i] = sig * 0.55;
    }

    currentBuffer = buf;

    const playBtn = document.getElementById('playBtn') as HTMLButtonElement | null;
    if (playBtn) playBtn.disabled = false;

    const exportWavBtn = document.getElementById('exportWavBtn') as HTMLButtonElement | null;
    if (exportWavBtn) exportWavBtn.disabled = false;

    runAssayOnBuffer(buf);
}

/* 10 s of the stretched drone as a WAV. Rendered in a worker of its own —
   the same stretchWorker.js the drone plays from, so the page's main thread
   never runs the FFTs (PLAN-3315.01 step 9), and a second instance so the
   playing drone's read head does not move. */
let exportWorker: Worker | null = null;

function exportWavTake(): void {
    if (!currentBuffer || exportWorker) return;
    const ctx = getAudioContext();
    const buffer = currentBuffer;
    const song = currentSongName;
    const btn = document.getElementById('exportWavBtn') as HTMLButtonElement | null;
    const label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Rendering take…'; }

    const smearEl = document.getElementById('smear') as HTMLInputElement;
    const durSec = 10; // Export 10 seconds of stretched drone take
    const frames = Math.round(durSec * ctx.sampleRate);

    const worker = new Worker(new URL('./stretchWorker.js', import.meta.url), { type: 'module' });
    exportWorker = worker;
    const done = () => {
        worker.terminate();
        exportWorker = null;
        if (btn) { btn.disabled = !currentBuffer; btn.textContent = label; }
    };
    worker.onmessage = (e: MessageEvent) => {
        const msg = e.data || {};
        if (msg.op !== 'rendered') return;
        downloadWavFile(msg.l, msg.r, ctx.sampleRate, `${song}_paulstretch_drone.wav`);
        done();
    };
    worker.onerror = (err) => {
        done();
        showProblem('save_failed', { subject: `${song}_paulstretch_drone.wav`,
            detail: 'the WAV take could not be rendered: ' + String(err && (err as ErrorEvent).message || err),
            fix: ['Press Retry; if it fails again, reload the page and load the song once more.'],
            onRetry: exportWavTake });
    };

    const channels: Float32Array[] = [];
    for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c).slice());
    worker.postMessage({ op: 'load', sampleRate: ctx.sampleRate, channels, length: buffer.length },
        channels.map(ch => ch.buffer));
    worker.postMessage({ op: 'params', stretch: readStretch(),
        smear: smearEl ? parseFloat(smearEl.value) : 0.84, win: readWin(), gen: 0 });
    worker.postMessage({ op: 'render', frames });
}

async function toggleMicProbe(active: boolean) {
    const ctx = getAudioContext();
    initAudioGraph();
    const micBtn = document.getElementById('mic-btn');
    const stageState = document.getElementById('stageState');

    if (!active) {
        stopLiveProbe('mic');
        if (micStream) {
            micStream.getTracks().forEach(t => t.stop());
            micStream = null;
        }
        liveAssay = null;
        if (micBtn) {
            micBtn.textContent = '🎙️ Start Mic / Line Probe';
            micBtn.classList.remove('active');
        }
        if (stageState) stageState.textContent = 'IDLE SPECTROGRAM';
        stopSpectrogramLoop();
        if (renderer) renderer.renderAssay(sourceAssay, liveAssay);
        return;
    }

    try {
        if (isStretcherPlaying) togglePaulstretchPlay(false);

        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
            showProblem('unsupported_browser', { subject: 'Microphone',
                detail: 'no navigator.mediaDevices.getUserMedia here',
                fix: ['The microphone works only on https:// or http://localhost; open the analyzer from the bench (or localhost), not a plain http:// address or a file.'] });
            return;
        }
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        micSourceNode = ctx.createMediaStreamSource(micStream);

        micSourceNode.connect(mainAnalyser!);
        startLiveProbe('mic', micSourceNode, micSourceNode.channelCount, () => 0);

        if (micBtn) {
            micBtn.textContent = '■ Stop Mic Probe';
            micBtn.classList.add('active');
        }

        if (stageState) stageState.textContent = 'LIVE MIC PROBE ACTIVE';
        startSpectrogramLoop();

    } catch (err: any) {
        if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
        showProblem(err, { subject: 'Microphone',
            fix: ['Allow the microphone for this page (the icon at the left of the address bar), then press Retry.',
                'If another app (a DAW, a call) holds the input, close it; check the input is plugged in and chosen in the system sound settings.'],
            onRetry: () => toggleMicProbe(true) });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const headlineEl = document.getElementById('assayHeadline');
    const mrowsEl = document.getElementById('mrows');
    const chromaBarsEl = document.getElementById('chromaBars');
    const statusEl = document.getElementById('assayState');

    if (headlineEl && mrowsEl && chromaBarsEl && statusEl) {
        renderer = new UiRenderer(headlineEl, mrowsEl, chromaBarsEl, statusEl);
    }

    const sdk = (window as any).APKSoftapp;
    if (sdk && typeof sdk.describe === 'function') sdk.describe({
        name: 'Pitch Class and SongAnalyzer',
        does: 'Measures a song in the browser: 12-bin chromagram, key, tempo, spectral and stereo metrics; plays a Paulstretch drone of it and compares a live mic/line probe.',
        inputs: [
            { name: 'Song file', from: 'drop it on the drop zone or click to choose (any audio file the browser decodes)', kind: 'audio' },
            { name: 'Mic / line', from: 'the browser microphone (asks permission)', kind: 'audio' },
            { name: 'Test song', from: '⚡ Test Synthesized F# Major Song: a 3 s F# major triad at 97 BPM made on the page', kind: 'audio' },
            { name: 'display.json', from: 'beside index.html: the bus topic' },
        ],
        outputs: [
            { name: 'Assay', to: 'the headline, metric rows and chromagram bars' },
            { name: 'Stretched drone', to: 'your speakers, with the spectrogram', kind: 'audio' },
            { name: 'Chromagram', to: 'bus: <display.json topic>/chromagram, once per measured song (not retained)', kind: 'bus' },
            { name: 'Key and BPM', to: 'bus: <display.json topic>/key_bpm, once per measured song (not retained)', kind: 'bus' },
            { name: 'Sidecar / metrics / take', to: 'downloads: .json, .csv and a 10 s .wav of the drone' },
        ],
        controls: [
            { name: 'Mic / Line Probe', how: '🎙️ start/stop; the live row measures what it hears' },
            { name: 'Stretch, Smear, Window', how: 'the three drone sliders' },
            { name: 'Play Stretched Drone', how: '▶ / ■ (enabled once a song is loaded)' },
            { name: 'Gain', how: 'the drone output slider' },
            { name: 'Export', how: '💾 .json sidecar, 📊 .csv metrics, 🎵 .wav take' },
        ],
        problems: ['file_unreadable', 'permission_denied', 'device_busy', 'unsupported_browser', 'save_failed'],
    });

    const busEl = document.getElementById('busState');
    connectBus((state, why) => {
        if (busEl) busEl.textContent = state === 'live' ? 'bus: live' : `bus: ${state} — ${why}`;
    });

    const specCanvas = document.getElementById('specCanvas') as HTMLCanvasElement | null;
    if (specCanvas) {
        specRenderer = new SpectrogramRenderer(specCanvas);
    }

    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input') as HTMLInputElement | null;

    if (dropZone && fileInput) {
        dropZone.onclick = () => fileInput.click();
        fileInput.onchange = () => {
            if (fileInput.files && fileInput.files[0]) {
                processAudioFile(fileInput.files[0]);
            }
        };

        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });

        dropZone.addEventListener('dragleave', () => {
            dropZone.classList.remove('drag-over');
        });

        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');
            if (e.dataTransfer?.files && e.dataTransfer.files[0]) {
                processAudioFile(e.dataTransfer.files[0]);
            }
        });
    }

    const demoBtn = document.getElementById('demo-btn');
    if (demoBtn) {
        demoBtn.onclick = () => generateSynthesizedSample();
    }

    const micBtn = document.getElementById('mic-btn');
    if (micBtn) {
        micBtn.onclick = () => {
            const isActive = micBtn.classList.contains('active');
            toggleMicProbe(!isActive);
        };
    }

    const playBtn = document.getElementById('playBtn');
    if (playBtn) {
        playBtn.onclick = () => togglePaulstretchPlay();
    }

    const exportJsonBtn = document.getElementById('exportJsonBtn');
    if (exportJsonBtn) {
        exportJsonBtn.onclick = () => exportAssayJson(sourceAssay, liveAssay, currentSongName);
    }

    const exportCsvBtn = document.getElementById('exportCsvBtn');
    if (exportCsvBtn) {
        exportCsvBtn.onclick = () => exportAssayCsv(sourceAssay, liveAssay, currentSongName);
    }

    const exportWavBtn = document.getElementById('exportWavBtn');
    if (exportWavBtn) {
        exportWavBtn.onclick = () => exportWavTake();
    }

    const stretchInput = document.getElementById('stretch');
    const smearInput = document.getElementById('smear');
    const winInput = document.getElementById('win');

    [stretchInput, smearInput, winInput].forEach(inp => {
        if (inp) {
            inp.addEventListener('input', refreshSliderLabels);
        }
    });

    const gainInput = document.getElementById('gain') as HTMLInputElement | null;
    if (gainInput) {
        gainInput.addEventListener('input', () => {
            if (mainGain) mainGain.gain.value = parseFloat(gainInput.value);
        });
    }
});
