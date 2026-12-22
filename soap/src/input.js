import { editSource, modKey, hasTarget } from './modulation.js';
import { MIDDLE, KINDS, PRESETS, RATES, DEFAULT_SHIFT, CTRL_SELECT_PX, CTRL_VALUE_PX, PROP_SCROLL_PX } from './config.js';
import { home, setKey } from './keyboard.js';
import { state, PROPS, newTrack, selectPage } from './state.js';
import { ensureEngine, resumeEngine, engineNoteOn, engineNoteOff, enginePreviewOn, enginePreviewOff, engineAllOff, engineSetBeatPos, engineSetControl, patchControls, syncEngineState } from './engine.js';
import { eraseNow, addNote, isMono, isMetaTrack, isMelodic, endOf, patternOf, rowOf, setRow, setSteps, makePattern, isEmptyPattern, patternDefaults } from './pattern.js';
import { openGenie, moveGenie, keepGenie, dropGenie } from './genie.js';

// While C is held, lock the pointer so it cannot leave the window mid-edit
// (relative movement keeps flowing). Best effort: lock can be refused
// (cooldown after an exit, unsupported/headless browser) — we retry on
// key repeats while C stays held and otherwise fall back to plain
// client-delta tracking.
let lastLockTry = 0;
let lockSuppressed = false; // user Esc'd out during this hold; don't re-lock (and re-show Chrome's bubble) until C is freshly pressed
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && state.ctrlOverlay) lockSuppressed = true;
});
function lockPointer() {
  if (document.pointerLockElement || lockSuppressed) return;
  const now = performance.now();
  if (now - lastLockTry < 500) return;
  lastLockTry = now;
  const el = document.documentElement;
  const req = el.requestPointerLock || el.webkitRequestPointerLock;
  if (!req) return;
  try {
    const p = req.call(el);
    if (p && p.catch) p.catch(() => {});
  } catch {}
}
function unlockPointer() {
  if (document.pointerLockElement) document.exitPointerLock();
}

// The key left of 1. On Mac ISO keyboards it reports IntlBackslash, and the key left of Z reports
// Backquote, so the character it types (never < > |) is used to tell them apart.
function zeroKey(e) {
  return (e.code === 'Backquote' || e.code === 'IntlBackslash') && !'<>|'.includes(e.key);
}
function updateMeta(e) {
  const modifier = e.ctrlKey || e.altKey || e.metaKey;
  const amountMode = hasTarget() && modifier;
  if (amountMode && !state.bank.amountMode) {
    const t = state.page;
    const target = patchControls(t.sound.patch)?.[t.ctrlSel];
    const link = t.links?.[target?.name];
    if (link) state.bank.selected = link[0];
  }
  state.bank.amountMode = amountMode;
  state.meta = modifier && !state.bank.amountMode;
}

function changePatProp(t, d) {
  const p = patternOf(t);
  if (state.patProp === 0) setSteps(p, p.steps + d);
  else if (state.patProp === 1) {
    const i = RATES.indexOf(p.rate);
    p.rate = RATES[Math.max(0, Math.min(RATES.length - 1, i + d))];
  }
  if (state.sel) {
    state.sel.a = Math.min(state.sel.a, p.steps - 1);
    state.sel.b = Math.min(state.sel.b, p.steps - 1);
  }
  if (state.edit != null) state.edit = Math.min(state.edit, p.steps - 1);
}

function togglePlay() {
  ensureEngine();
  resumeEngine();
  state.playing = !state.playing;
  const t = state.page, edit = state.edit;
  state.edit = null;
  if (state.playing) {
    state.sel = null;
    if (t !== state.bank && !t.master && rowOf(t) === 0) state.fresh = true;
  } else {
    engineAllOff();
    if (t === state.bank || t.master) state.beat = Math.floor(state.beat * 4) / 4;
    else {
      const p = patternOf(t);
      const r = edit != null ? Math.max(0, Math.min(p.steps - 1, edit)) : rowOf(t);
      state.beat = r / p.rate;
    }
    engineSetBeatPos(state.beat);
  }
  syncEngineState(state);
}

function pageKey(e) {
  if (state.genie || state.ctrlOverlay) return false;
  const bank = state.bank;
  const plain = !e.metaKey && !e.altKey && !e.ctrlKey;
  if (plain && e.code === 'KeyW') {
    if (!e.repeat) {
      selectPage(bank.open ? bank.previous : -1);
      state.mode = 2;
    }
    return true;
  }
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (bank.open && plain && (digit || zeroKey(e))) {
    if (!e.repeat) selectPage(digit ? Number(digit[1]) : 0);
    return true;
  }
  if (!bank.open) return false;
  bank.command = !plain;
  if (plain && e.code === 'Space') {
    if (!e.repeat) togglePlay();
  } else if (plain && e.code === 'Escape') {
    selectPage(bank.previous);
  } else if (plain && e.code === 'KeyC' && state.tracks[bank.previous]?.sound?.patch) {
    selectPage(bank.previous);
    state.ctrlOverlay = true;
    lockSuppressed = false;
    lockPointer();
  } else if (state.mode === 0 && plain && e.code === 'ArrowRight') {
    if (!e.repeat) selectPage(0);
  } else if (state.mode === 0 && e.code === 'ArrowDown') {
    state.mode = 2;
  } else if (state.mode !== 0 && e.code.startsWith('Arrow')) {
    editSource(e);
  }
  // No instrument shortcuts can fall through while the global page is active.
  return true;
}

function onKeydown(e) {
  updateMeta(e);
  if (modKey(e)) { e.preventDefault(); return; }
  if (pageKey(e)) {
    // Leave unrelated browser shortcuts alone without routing them to an instrument.
    if (!state.meta || e.code.startsWith('Arrow') ||
        ['KeyK','KeyR','KeyE','KeyD','KeyG'].includes(e.code)) e.preventDefault();
    return;
  }
  if (state.genie) {
    if (e.code === 'Enter') { e.preventDefault(); if (!e.repeat) keepGenie(); return; }
    if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); if (!e.repeat) dropGenie(); return; }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) togglePlay();
      return;
    }
    if (e.code === 'KeyZ' || e.code === 'KeyX') {
      e.preventDefault();
      const g = state.genie, t = g.track;
      if (!e.repeat && t.sound && t.sound.kind !== 'kit') {
        const d = e.code === 'KeyX' ? 1 : -1;
        if (e.shiftKey) {
          const before = t.sh;
          t.sh = Math.max(-6, Math.min(6, t.sh + d));
          if (isMelodic(t)) for (const n of g.pattern.notes) n.deg += t.sh - before;
        } else {
          const before = t.oct;
          t.oct = Math.max(-3, Math.min(3, t.oct + d));
          // keep the generated pattern's shape while shifting it with the octave
          if (isMelodic(t)) for (const n of g.pattern.notes) n.deg += 7 * (t.oct - before);
        }
      }
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyG'].includes(e.code)) e.preventDefault();
    return;
  }
  if (e.code === 'KeyC' && !state.meta) { if (!state.ctrlOverlay) lockSuppressed = false; state.ctrlOverlay = true; lockPointer(); return; } // momentary: sliders + mouse control + pointer lock only while held
  if (!state.meta && MIDDLE.includes(e.code) && e.key.length === 1) setKey(e.code, e.key.toUpperCase());
  // any interaction other than playing notes (or meta + K, which keeps them) drops the captured notes
  const modifier = /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code);
  const isNote = !state.meta && home.some(x => x.code === e.code);
  if (!modifier && !isNote && !(state.meta && e.code === 'KeyK')) for (const x of state.tracks) for (const p of x.patterns) p.buffer = [];
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) togglePlay();
    return;
  }
  const t = state.tracks[state.cur];
  if (e.code === 'Escape') {
    if (state.patProp >= 0) { state.patProp = -1; return; }
    if (state.sel) { state.sel = null; return; }
    if (state.playing && state.edit != null) { state.edit = null; return; }
    if (t.master) return;
    if (!t.sound) {
      if (state.tracks.length > 2) { state.tracks.splice(state.cur, 1); state.cur = Math.max(0, state.cur - 1); state.edit = null; state.sel = null; }
    } else if (t.picking) t.picking = false;
    else if (t.pat > 0 && t.pat === t.patterns.length - 1 && isEmptyPattern(t, t.patterns[t.pat])) {
      t.patterns.pop();
      t.pat--;
      state.edit = null;
      state.sel = null;
    }
    return;
  }
  if (e.code === 'Backspace') {
    // alias for meta + E
    e.preventDefault();
    state.bs = true;
    if (!e.repeat) { eraseNow(); state.eStart = performance.now(); }
    return;
  }
  if (state.meta) {
    const c = e.code;
    if (['KeyK','KeyR','KeyE','KeyD','KeyG','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(c)) e.preventDefault();
    if (e.repeat && ['KeyK','KeyR','KeyD','KeyG'].includes(c)) return;
    if (c === 'KeyK') { for (const n of t.buffer) addNote(t.notes, n); t.buffer = []; }
    else if (c === 'KeyR') state.recording = !state.recording;
    else if (c === 'KeyD') {
      if (!t.master) {
        const src = patternOf(t), copy = makePattern(t, src.notes.map(n => ({ ...n })));
        copy.steps = src.steps;
        copy.rate = src.rate;
        const P = t.patterns, last = P[P.length - 1];
        // fill the spare pattern, unless it was given its own properties
        if (isEmptyPattern(t, last)) P[P.length - 1] = copy;
        else if (P.length < 16) P.push(copy);
        else return;
        t.pat = P.length - 1;
        state.patProp = -1;
        state.edit = null;
        state.sel = null;
      }
    }
    else if (c === 'KeyG') {
      if (!e.repeat) { unlockPointer(); openGenie(); }
    }
    else if (c === 'KeyE') {
      state.eHeld = true;
      if (!e.repeat) { eraseNow(); state.eStart = performance.now(); }
    }
    else if (c === 'ArrowLeft' || c === 'ArrowRight') {
      // from pattern-edit, meta + ← → focuses the pattern properties
      if (state.mode === 2 && !t.master && t.sound && !t.picking)
        state.patProp = Math.max(-1, Math.min(1, state.patProp + (c === 'ArrowRight' ? 1 : -1)));
    }
    else if (c === 'ArrowUp' || c === 'ArrowDown') {
      if (state.mode === 2 && state.patProp >= 0 && !t.master && t.sound && !t.picking)
        changePatProp(t, c === 'ArrowUp' ? 1 : -1);
      else {
        state.mode = Math.max(0, Math.min(2, state.mode + (c === 'ArrowDown' ? 1 : -1)));
        if (state.mode !== 2) { state.patProp = -1; state.edit = null; }
      }
    }
    return;
  }
  if (!t.master && (!t.sound || t.picking)) {
    const p = t.pick;
    if (e.code.startsWith('Arrow')) {
      e.preventDefault();
      if (e.code === 'ArrowLeft') p.col = Math.max(0, p.col - 1);
      else if (e.code === 'ArrowRight') p.col = Math.min(KINDS.length - 1, p.col + 1);
      else p.row += e.code === 'ArrowDown' ? 1 : -1;
      p.row = Math.max(0, Math.min(PRESETS[KINDS[p.col]].length - 1, p.row));
      return;
    }
    if (e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) {
        const kind = KINDS[p.col];
        t.sound = { kind, ...PRESETS[kind][p.row] };
        t.picking = false;
        state.patProp = -1;
        state.edit = null;
        state.sel = null;
        if (kind === 'kit') { t.oct = 0; t.sh = 0; }
        if (kind === 'meta') {
          t.oct = 0; t.sh = DEFAULT_SHIFT;
          // convert untouched default patterns to the meta track's initial properties
          const d = patternDefaults(t);
          for (const pp of t.patterns)
            if (!pp.notes.length && !pp.buffer.length && pp.steps === 16 && pp.rate === 4) Object.assign(pp, d);
        }
      }
      return;
    }
    if (e.code === 'KeyZ' || e.code === 'KeyX') {
      if (!e.repeat && KINDS[p.col] !== 'kit') {
        const d = e.code === 'KeyX' ? 1 : -1;
        if (e.shiftKey) t.sh = Math.max(-6, Math.min(6, t.sh + d)); // shift: one scale step
        else t.oct = Math.max(-3, Math.min(3, t.oct + d));
      }
      return;
    }
    if (!/^(Digit|Numpad)\d$/.test(e.code) && !zeroKey(e)) {
      // home-row keys audition the highlighted sound without selecting it
      const k = home.findIndex(x => x.code === e.code);
      const kind = KINDS[p.col], preset = PRESETS[kind][p.row];
      if (kind !== 'meta' && k >= 0 && !e.repeat && !state.held[e.code] && !(kind === 'kit' && k >= preset.n)) {
        const h = enginePreviewOn({ kind, ...preset }, kind === 'kit' ? k : k + 7 * t.oct + t.sh);
        h.track = null;
        h.rec = false;
        state.held[e.code] = h;
      }
      return;
    }
  } else if (e.code === 'Enter' && !t.master) {
    e.preventDefault();
    if (!e.repeat) { t.picking = true; state.patProp = -1; state.edit = null; state.sel = null; }
    return;
  }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    e.preventDefault();
    if (state.mode === 2 && t.master) {
      // master track: ← → change the selected property
      const p = PROPS[state.propSel];
      const step = e.shiftKey && p.shiftStep ? p.shiftStep : p.step;
      const value = p.get() + (e.code === 'ArrowRight' ? step : -step);
      const range = p.max - p.min + 1;
      p.set(p.wrap ? p.min + (value - p.min + range) % range : Math.max(p.min, Math.min(p.max, value)));
      return;
    }
    if (e.repeat) return;
    if (state.mode === 0) {
      if (e.code === 'ArrowLeft') selectPage(state.cur - 1);
      else { if (state.cur === state.tracks.length - 1) newTrack(); state.cur++; }
      state.patProp = -1;
      state.edit = null;
      state.sel = null;
    } else if (state.mode === 1 && !t.master) {
      if (e.code === 'ArrowLeft') t.pat = Math.max(0, t.pat - 1);
      else {
        if (t.pat === t.patterns.length - 1 && t.patterns.length < 16 && (t.notes.length || t.buffer.length)) t.patterns.push(makePattern(t));
        t.pat = Math.min(t.patterns.length - 1, t.pat + 1);
      }
      state.patProp = -1;
      state.edit = null;
      state.sel = null;
    }
    return;
  }
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    e.preventDefault();
    if (state.mode === 2 && state.patProp >= 0 && !t.master && !t.picking) {
      changePatProp(t, e.code === 'ArrowUp' ? 1 : -1);
      return;
    }
    state.mode = 2; // ↑ ↓ always edit
    if (t.master) {
      state.propSel = Math.max(0, Math.min(PROPS.length - 1, state.propSel + (e.code === 'ArrowDown' ? 1 : -1)));
      return;
    }
    const d = e.code === 'ArrowDown' ? 1 : -1, hs = Object.values(state.held);
    // while playing, ↑ ↓ detaches the edit marker from the moving play marker
    if (state.playing && state.edit == null) state.edit = rowOf(t);
    const r = state.playing ? state.edit : rowOf(t);
    if (e.shiftKey && !hs.length) {
      // shift + ↑ ↓: extend a row selection from the edit marker
      const p = patternOf(t);
      if (!state.sel) state.sel = { a: r, b: r };
      state.sel.b = Math.max(0, Math.min(p.steps - 1, r + d));
      if (state.playing) state.edit = state.sel.b;
      else setRow(t, state.sel.b);
      return;
    }
    if (hs.length) {
      // held keys: the arrows draw their notes from the original row, length = distance moved
      for (const h of hs) {
        const p = patternOf(h.track);
        if (h.es === undefined) {
          // a held key picks up the note in its column that the marker overlaps, if any
          const hr = state.playing && h.track === t ? r : rowOf(h.track);
          h.note = h.track.notes.find(n => n.deg === h.deg && n.start <= hr && hr < endOf(h.track.notes, n, isMono(h.track))) || null;
          h.es = h.note ? h.note.start : hr;
          h.len = h.note ? h.note.len : 0;
          h.rel = !!h.note;
        }
        h.rec = false; // an arrow edit is not a live capture
        h.len = Math.max(0, Math.min(p.steps - h.es, h.len + d));
        const list = h.track.notes;
        if (h.note) {
          const i = list.indexOf(h.note);
          if (i >= 0) list.splice(i, 1);
          h.note = null;
        }
        if (h.len > 0) {
          h.note = { deg: h.deg, start: h.es, len: h.len };
          addNote(list, h.note, isMono(h.track));
        }
      }
      const tt = hs[0].track, p = patternOf(tt);
      const next = hs.some(h => h.rel) ? r + d : hs[0].es + hs[0].len;
      if (state.playing) state.edit = ((next % p.steps) + p.steps) % p.steps;
      else setRow(tt, next);
    } else {
      const next = r + d;
      if (state.playing) {
        const p = patternOf(t);
        state.edit = ((next % p.steps) + p.steps) % p.steps;
      } else setRow(t, next);
    }
    return;
  }
  if (t.master && !/^(Digit|Numpad)\d$/.test(e.code) && !zeroKey(e)) return;
  if (e.code === 'KeyZ' || e.code === 'KeyX') {
    if (!e.repeat && t.sound.kind !== 'kit') {
      const d = e.code === 'KeyX' ? 1 : -1;
      if (e.shiftKey) t.sh = Math.max(-6, Math.min(6, t.sh + d)); // shift: one scale step
      else t.oct = Math.max(-3, Math.min(3, t.oct + d));
    }
    return;
  }
  const d = /^(?:Digit|Numpad)(\d)$/.exec(e.code) || (zeroKey(e) ? [null, '0'] : null); // the key left of 1 is an alias for 0
  if (d) {
    const i = +d[1];
    if (i < state.tracks.length) state.cur = i;
    else {
      // an unused number creates a new track (or goes to the one still waiting for a sound)
      if (state.tracks[state.tracks.length - 1].sound) newTrack();
      state.cur = state.tracks.length - 1;
    }
    state.patProp = -1;
    state.edit = null;
    state.sel = null;
    return;
  }
  const k = home.findIndex(x => x.code === e.code);
  if (k < 0 || e.repeat || state.held[e.code] || (t.sound.kind === 'kit' && k >= t.sound.n)) return;
  state.mode = 2; // playing a note switches to pattern-edit
  const deg = t.sound.kind === 'kit' ? k : k + 7 * t.oct + t.sh;
  // Raw (untransposed) degree: the engine applies transpose/meta shifts,
  // and the capture buffer stores the same degree the pattern will hold.
  const trackIdx = state.tracks.indexOf(t);
  syncEngineState(state); // ensure the track's sound is queued before the note
  engineNoteOn(trackIdx, deg);
  const h = { once: true, oscs: [], trackIdx };
  h.deg = deg;
  h.track = t;
  // detached playback editing is manual edit mode: live keys do not enter capture/record
  h.rec = state.playing && state.edit == null;
  if (h.rec) {
    if (state.fresh) { for (const x of state.tracks) x.buffer = []; state.fresh = false; }
    h.onset = state.beat;
  }
  h.t0 = performance.now();
  state.held[e.code] = h;
}

function onKeyup(e) {
  state.bank.command = state.bank.open && (e.metaKey || e.ctrlKey || e.altKey);
  if (e.code === 'KeyC') { state.ctrlOverlay = false; lockSuppressed = false; unlockPointer(); }
  updateMeta(e);
  if (e.code === 'KeyE') { state.eHeld = false; state.eStart = 0; }
  if (e.code === 'Backspace') { state.bs = false; state.eStart = 0; }
  const h = state.held[e.code];
  if (!h) return;
  delete state.held[e.code];
  if (h.preview) enginePreviewOff(h.deg);
  else if (h.trackIdx != null) engineNoteOff(h.trackIdx, h.deg);
  if (!h.rec) return;
  const p = patternOf(h.track);
  const steps = (performance.now() - h.t0) / 1000 * state.bpm / 60 * p.rate;
  const start = Math.round(h.onset * p.rate) % p.steps;
  const len = Math.max(1, Math.min(p.steps - start, Math.round(steps)));
  addNote(state.recording ? h.track.notes : h.track.buffer, { deg: h.deg, start, len }, isMono(h.track));
}

let lastX = null, lastY = null;
let ctrlAccX = 0;
let propAccY = 0;
// Mouse is otherwise only used by the Genie. Like the synth controls:
// while C is held, a vertical slider is shown for the currently selected
// thing and mouse control is enabled only then — vertical movement
// changes its value (up increases). On a track with a patch (and no
// focused pattern property), sideways movement also selects which synth
// control the slider edits. Master/pattern properties keep the selection
// made with the arrow keys: incidental sideways drift during a vertical
// drag must not shift focus (e.g. bpm -> swing).
function onPointerMove(e) {
  // Under pointer lock the OS pointer stays put; use relative movement.
  const locked = !!document.pointerLockElement;
  const dx = locked ? (e.movementX || 0) : (lastX == null ? 0 : e.clientX - lastX);
  const dy = locked ? (e.movementY || 0) : (lastY == null ? 0 : e.clientY - lastY);
  lastX = e.clientX;
  lastY = e.clientY;
  if (state.genie) { moveGenie(dx, dy); return; }
  const t = state.tracks[state.cur];
  if (!t || !state.ctrlOverlay || state.bank.amountMode) { ctrlAccX = 0; propAccY = 0; return; }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (t.master) {
    // No sideways selection here: incidental horizontal drift during a
    // vertical drag must not shift focus (bpm -> swing). The selected
    // property is chosen with the arrow keys; the mouse only sets its value.
    propAccY += dy;
    while (propAccY <= -PROP_SCROLL_PX) { const p = PROPS[state.propSel]; p.set(clamp(p.get() + p.step, p.min, p.max)); propAccY += PROP_SCROLL_PX; }
    while (propAccY >= PROP_SCROLL_PX) { const p = PROPS[state.propSel]; p.set(clamp(p.get() - p.step, p.min, p.max)); propAccY -= PROP_SCROLL_PX; }
    return;
  }
  if (state.patProp >= 0 && t.sound && !t.picking) {
    propAccY += dy;
    while (propAccY <= -PROP_SCROLL_PX) { changePatProp(t, 1); propAccY += PROP_SCROLL_PX; }
    while (propAccY >= PROP_SCROLL_PX) { changePatProp(t, -1); propAccY -= PROP_SCROLL_PX; }
    return;
  }
  if (!t.sound || t.picking || !t.sound.patch) return;
  const controls = patchControls(t.sound.patch);
  if (!controls || !controls.length || !t.ctrls) return;
  syncEngineState(state); // queue the track's sound before its controls
  t.ctrlSel = clamp(t.ctrlSel || 0, 0, controls.length - 1);
  ctrlAccX += dx;
  while (ctrlAccX >= CTRL_SELECT_PX) { t.ctrlSel = Math.min(controls.length - 1, t.ctrlSel + 1); ctrlAccX -= CTRL_SELECT_PX; }
  while (ctrlAccX <= -CTRL_SELECT_PX) { t.ctrlSel = Math.max(0, t.ctrlSel - 1); ctrlAccX += CTRL_SELECT_PX; }
  const c = controls[t.ctrlSel];
  const span = c.range[1] - c.range[0];
  const before = t.ctrls[c.name] ?? c.default;
  const v = Math.max(c.range[0], Math.min(c.range[1], before - dy * span / CTRL_VALUE_PX));
  if (v !== before) {
    t.ctrls[c.name] = v;
    engineSetControl(state.cur, c.index, v);
  }
}

export function initInput() {
  addEventListener('keydown', onKeydown);
  addEventListener('keyup', onKeyup);
  addEventListener('pointermove', onPointerMove);
  addEventListener('blur', () => { state.bank.amountMode = state.bank.command = false; state.meta = false; state.eHeld = false; state.eStart = 0; state.bs = false; state.ctrlOverlay = false; unlockPointer(); lastX = lastY = null; ctrlAccX = 0; propAccY = 0; });
}
