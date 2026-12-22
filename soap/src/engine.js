// JS facade for the C++/Wasm SoapEngine (see soap/cpp/, soap/engine/).
// The engine owns transport, sequencing and all DSP (one AudioVM processor
// per track). This module owns the AudioContext/worklet plumbing, mirrors
// the JS document model into the engine (dirty-checked), and reports the
// playhead/meters back for rendering.

export const PREVIEW_TRACK = 32;
export const meter = { level: 0 };

let ctx = null;
let node = null;
let ready = false;
export const traces = Array.from({ length: 4 }, () => new Float32Array(100));
export const signals = new Float32Array(4);
let readyPromise = null;
let queue = [];
let manifest = null;
let manifestPromise = null;
const patchCache = new Map(); // patch id -> Promise<string>
const trackLevels = new Float32Array(33);
let masterLevelPeak = 0;
let anchor = null; // {beat, t, bpm} last engine beat report
let lastBpm = 120;
let masterGain = 1;

const beatNow = () => {
  if (!anchor) return 0;
  const dt = (performance.now() - anchor.t) / 1000;
  return anchor.beat + Math.max(0, dt) * (anchor.bpm / 60);
};

export function setGain(v) {
  masterGain = v;
  post({ type: 'gain', value: v });
}

export function engineBeat(state) {
  return state.playing ? beatNow() : (anchor ? anchor.beat : state.beat);
}

// Extrapolate the display beat from the last engine report.
export function updateBeat(state) {
  if (anchor) state.beat = state.playing ? beatNow() : anchor.beat;
}

export function updateMeters(tracks, dt) {
  meter.level = Math.max(masterLevelPeak, meter.level - dt * 1.5);
  masterLevelPeak = 0;
  tracks.forEach((t, i) => {
    const reported = Math.max(0, Math.min(1, (20 * Math.log10(trackLevels[i] || 1e-5) + 48) / 48));
    trackLevels[i] = 0;
    t.level = Math.max(reported, (t.level || 0) - dt * 1.5);
  });
}

function post(message) {
  if (ready) node.port.postMessage(message);
  else queue.push(message);
}

export function audio() {
  ensureEngine();
  return ctx;
}

export function ensureEngine() {
  if (readyPromise) return readyPromise;
  if (!manifestPromise) {
    const manifestUrl = new URL('../engine/presets/manifest.json', import.meta.url);
    manifestPromise = fetch(manifestUrl).then(r => r.json()).then(m => { manifest = m; return m; });
  }
  readyPromise = (async () => {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const workletUrl = new URL('../engine/soap-worklet.js', import.meta.url).href;
    await ctx.audioWorklet.addModule(workletUrl);
    node = new AudioWorkletNode(ctx, 'soap-processor', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    node.connect(analyser);
    analyser.connect(ctx.destination);
    node.port.onmessage = event => {
      const m = event.data;
      if (m.type === 'ready') {
        ready = true;
        for (const q of queue) node.port.postMessage(q);
        queue = [];
        post({ type: 'gain', value: masterGain });
      } else if (m.type === 'stats') {
        if (m.signals) {
          signals.set(m.signals);
          if (m.playing)
            traces.forEach((trace, i) => {
              trace.copyWithin(0, 1);
              trace[trace.length - 1] = signals[i];
            });
        }
        anchor = { beat: m.beatPos, t: performance.now(), bpm: lastBpm };
        m.levels.forEach((v, i) => { trackLevels[i] = Math.max(trackLevels[i], v); });
        masterLevelPeak = Math.max(masterLevelPeak, m.masterLevel || 0);
      } else if (m.type === 'error') {
        console.warn('[soap-engine]', m.message);
      }
    };
    const wasmUrl = new URL('../engine/soap.wasm', import.meta.url);
    const wasmBinary = await (await fetch(wasmUrl)).arrayBuffer();
    manifest = await manifestPromise;
    node.port.postMessage({ type: 'load', wasmBinary });
    if (ctx.state === 'suspended') await ctx.resume();
  })().catch(err => {
    console.warn('[soap-engine] failed to start', err);
    readyPromise = null;
  });
  return readyPromise;
}

function patchJson(patchId) {
  if (!patchCache.has(patchId)) {
    patchCache.set(patchId, (async () => {
      ensureEngine();
      if (!manifest) manifest = await manifestPromise;
      const entry = manifest && manifest[patchId];
      if (!entry) throw new Error(`unknown patch ${patchId}`);
      const url = new URL(`../engine/presets/${entry.file}`, import.meta.url);
      return await (await fetch(url)).text();
    })());
  }
  return patchCache.get(patchId);
}

const KIND_ID = { mono: 1, poly: 2, kit: 3, meta: 4 };
const soundKeys = new Map();
const soundGens = new Map();
const patternKeys = new Map();
let lastTrackCount = -1;
let lastTransportKey = '';

let soundChain = Promise.resolve();

function postSound(trackIdx, sound) {
  const gen = (soundGens.get(trackIdx) || 0) + 1;
  soundGens.set(trackIdx, gen);
  soundChain = soundChain.then(async () => {
    if (!sound) {
      post({ type: 'sound', track: trackIdx, kind: 0, json: '' });
      return;
    }
    const kind = KIND_ID[sound.kind] || 0;
    let json = '';
    if (sound.patch) json = await patchJson(sound.patch);
    if (soundGens.get(trackIdx) !== gen) return; // superseded while loading
    post({ type: 'sound', track: trackIdx, kind, json });
  }).catch(err => console.warn('[soap-engine] sound load failed', err));
  return soundChain;
}

export function engineNoteOn(trackIdx, deg, velocity = 100) {
  ensureEngine();
  resumeEngine();
  // Order after any pending sound load for the track (patch fetch is async).
  soundChain.then(() => post({ type: 'noteOn', track: trackIdx, deg, velocity }));
}

// [{name, index, default, range}] for a patch id, once the manifest loaded.
export function patchControls(patchId) {
  return (manifest && manifest[patchId] && manifest[patchId].controls) || null;
}

function controlDefaults(patchId) {
  const controls = patchControls(patchId);
  if (!controls) return null;
  const out = {};
  for (const c of controls) out[c.name] = c.default;
  return out;
}

// Post all current control values for a track, ordered after its sound load.
function postTrackControls(trackIdx, t) {
  const controls = t.sound && patchControls(t.sound.patch);
  if (!controls || !t.ctrls) return;
  soundChain.then(() => {
    for (const c of controls)
      if (c.name in t.ctrls) post({ type: 'control', track: trackIdx, index: c.index, value: t.ctrls[c.name] });
  });
}

export function engineSetControl(trackIdx, index, value) {
  ensureEngine();
  soundChain.then(() => post({ type: 'control', track: trackIdx, index, value }));
}

export function engineNoteOff(trackIdx, deg) {
  post({ type: 'noteOff', track: trackIdx, deg });
}

export function engineAllOff() {
  post({ type: 'allOff' });
}

export function engineSetBeatPos(beat) {
  anchor = { beat, t: performance.now(), bpm: lastBpm };
  post({ type: 'transport', beatPos: beat });
}

let previewChain = Promise.resolve();
let previewSoundKey = '';

export function enginePreviewOn(sound, deg) {
  ensureEngine();
  resumeEngine();
  const h = { preview: true, deg, once: true, oscs: [] };
  const key = sound ? `${sound.kind}:${sound.patch || ''}` : '';
  previewChain = previewChain.then(async () => {
    if (key !== previewSoundKey) {
      previewSoundKey = key;
      let json = '';
      if (sound && sound.patch) json = await patchJson(sound.patch);
      post({ type: 'sound', track: PREVIEW_TRACK, kind: sound ? (KIND_ID[sound.kind] || 0) : 0, json });
    }
    post({ type: 'noteOn', track: PREVIEW_TRACK, deg, velocity: 100 });
  });
  return h;
}

export function enginePreviewOff(deg) {
  previewChain = previewChain.then(() => post({ type: 'noteOff', track: PREVIEW_TRACK, deg }));
}

// Dirty-checked mirror of the JS document model into the engine.
// Call every frame; only changes are posted.
export function resumeEngine() {
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

export function syncEngineState(state) {
  ensureEngine();
  lastBpm = state.bpm;
  const transportKey = `${state.bpm}|${state.swing}|${state.playing ? 1 : 0}`;
  if (transportKey !== lastTransportKey) {
    lastTransportKey = transportKey;
    const { bpm, swing, playing } = state;
    soundChain.then(() => post({ type: 'transport', bpm, swing, play: playing }));
  }
  if (state.tracks.length !== lastTrackCount) {
    state.bank.dirty = true;
    for (let i = state.tracks.length; i < lastTrackCount; i++) {
      soundKeys.delete(i);
      patternKeys.delete(i);
    }
    lastTrackCount = state.tracks.length;
    post({ type: 'trackCount', count: state.tracks.length });
  }
  state.tracks.forEach((t, i) => {
    if (t.master) return;
    const sound = t.sound;
    const sKey = sound ? `${sound.kind}:${sound.patch || ''}` : '';
    if (soundKeys.get(i) !== sKey) {
      state.bank.dirty = true;
      soundKeys.set(i, sKey);
      if (t.linkPatch && t.linkPatch !== sound?.patch) t.links = {};
      t.linkPatch = sound?.patch;
      t.ctrlSel = 0;
      t.ctrls = sound && sound.patch ? controlDefaults(sound.patch) : null;
      postSound(i, sound).then(() => postTrackControls(i, t));
    } else if (sound && sound.patch && !t.ctrls && patchControls(sound.patch)) {
      // Sound was assigned before the manifest arrived; defaults now known.
      t.ctrls = controlDefaults(sound.patch);
      postTrackControls(i, t);
    }
    if (!sound) return;
    const p = t.patterns[t.pat];
    const pKey = `${p.steps}|${p.rate}|${JSON.stringify(p.notes)}`;
    if (patternKeys.get(i) !== pKey) {
      patternKeys.set(i, pKey);
      post({ type: 'pattern', track: i, json: JSON.stringify({ steps: p.steps, rate: p.rate, notes: p.notes }) });
    }
  });

  if (!state.bank.dirty) return;
  state.bank.dirty = false;
  const routes = [];
  state.tracks.forEach((t, track) => {
    if (!t.links || !t.sound?.patch) return;
    for (const c of patchControls(t.sound.patch) || []) {
      const link = t.links[c.name];
      if (link) routes.push({ ...c, track, source: link[0], depth: link[1] });
    }
  });
  const sources = state.bank.sources.map(s => ({ ...s }));
  soundChain.then(() => post({ type: 'mod', sources, routes }));
}
