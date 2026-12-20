import { TRACK_COLORS } from './config.js';
import { state } from './state.js';
import { initKeyboard } from './keyboard.js';
import { initInput } from './input.js';
import { resize } from './render/canvas.js';
import { draw } from './render/tracks.js';
import { updateMeters, updateBeat, syncEngineState } from './engine.js';
import { trimPatterns, dedupeStarts, eraseAt, editRow, rowOf } from './pattern.js';

document.documentElement.style.setProperty('--bg', TRACK_COLORS[0]);
initKeyboard();
addEventListener('resize', resize);
resize();
initInput();

let last = performance.now();
let prevRow = -1;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  updateBeat(state);
  updateMeters(state.tracks, dt);
  for (const t of state.tracks) {
    if (t.master) continue;
    trimPatterns(t);
    if (t.sound && t.sound.kind === 'mono') for (const p of t.patterns) { dedupeStarts(p.notes); dedupeStarts(p.buffer); }
  }
  if (state.eStart && ((state.eHeld && state.meta) || state.bs) && now - state.eStart >= 500) {
    const t = state.tracks[state.cur];
    t.notes = [];
    t.buffer = [];
    state.eStart = 0;
  }
  if (state.playing) {
    const t = state.tracks[state.cur];
    if (!t.master) {
      const row = rowOf(t);
      if (row !== prevRow) {
        if ((state.eHeld && state.meta) || state.bs) eraseAt(editRow(t));
        if (row === 0) state.fresh = true;
        prevRow = row;
      }
    }
  } else {
    prevRow = -1;
  }
  // Mirror pattern/sound/transport edits into the C++ engine (dirty-checked).
  syncEngineState(state);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
