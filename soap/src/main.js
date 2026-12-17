import { TRACK_COLORS } from './config.js';
import { state } from './state.js';
import { initKeyboard } from './keyboard.js';
import { initInput } from './input.js';
import { resize } from './render/canvas.js';
import { draw } from './render/tracks.js';
import { updateMeters } from './audio.js';
import { trimPatterns, dedupeStarts, eraseAt, editRow, triggerStep } from './pattern.js';

document.documentElement.style.setProperty('--bg', TRACK_COLORS[0]);
initKeyboard();
addEventListener('resize', resize);
resize();
initInput();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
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
    const old = state.beat;
    state.beat += dt * state.bpm / 60;
    for (const t of state.tracks) {
      if (t.master) continue;
      const p = t.patterns[t.pat];
      const oldStep = Math.floor(old * p.rate), step = Math.floor(state.beat * p.rate);
      if (step === oldStep) continue;
      const local = ((step % p.steps) + p.steps) % p.steps;
      if (t === state.tracks[state.cur] && ((state.eHeld && state.meta) || state.bs)) eraseAt(editRow(t));
      const hitBeat = state.beat;
      if (local % 2 && state.swing > 0) setTimeout(() => triggerStep(t, local, hitBeat), state.swing / 100 * 0.5 * 60000 / state.bpm / p.rate);
      else triggerStep(t, local, hitBeat);
      if (t === state.tracks[state.cur] && local === 0) state.fresh = true;
    }
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
