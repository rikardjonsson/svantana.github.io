import { state } from './state.js';
import { tone } from './audio.js';

export const isMono = t => !!t.sound && t.sound.kind === 'mono';
export const isMelodic = t => !!t.sound && (t.sound.kind === 'mono' || t.sound.kind === 'poly');
export const isMetaTrack = t => !!t.sound && t.sound.kind === 'meta';
export const isTransposeTrack = t => isMetaTrack(t) && t.sound.control === 'transpose';
export const patternOf = t => t.patterns[t.pat];
export const patternDefaults = t => isTransposeTrack(t) ? { steps: 4, rate: 1 / 4 } : { steps: 16, rate: 4 };
export function makePattern(t, notes = [], buffer = []) {
  const d = patternDefaults(t);
  return { notes, buffer, steps: d.steps, rate: d.rate };
}
export function isEmptyPattern(t, p) {
  const d = patternDefaults(t);
  return !p.notes.length && !p.buffer.length && p.steps === d.steps && p.rate === d.rate;
}
// End row of a note; on mono tracks it ends where the next onset inside it begins
export function endOf(list, n, mono) {
  const m = mono ? cutBy(list, n) : null;
  return m ? m.start : n.start + n.len;
}
export function addNote(list, n, mono) {
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.deg === n.deg && m.start < n.start + n.len && n.start < endOf(list, m, mono)) list.splice(i, 1);
  }
  list.push(n);
}
// Mono tracks: one noteOn per row, and a note is cut off by the next onset that falls inside it
export function dedupeStarts(list) {
  const seen = new Set();
  for (let i = list.length - 1; i >= 0; i--) {
    if (seen.has(list[i].start)) list.splice(i, 1);
    else seen.add(list[i].start);
  }
}
export function cutBy(list, n) {
  let cut = null;
  for (const m of list) {
    if (m.start > n.start && m.start < n.start + n.len && (!cut || m.start < cut.start)) cut = m;
  }
  return cut;
}
// Keep exactly one spare empty pattern at the end of each track's list
export function trimPatterns(t) {
  const empty = p => isEmptyPattern(t, p);
  const P = t.patterns;
  while (P.length > 1 && empty(P[P.length - 1]) && empty(P[P.length - 2])) P.pop();
  if (!empty(P[P.length - 1]) && P.length < 16) P.push(makePattern(t));
  if (t.pat > P.length - 1) t.pat = P.length - 1;
}
// Current playhead position of a track, in beats and in local steps
export function localPos(t, beat = state.beat) {
  const p = patternOf(t);
  return (((beat * p.rate) % p.steps) + p.steps) % p.steps;
}
export function rowOf(t, beat = state.beat) {
  return Math.floor(localPos(t, beat));
}
export function setRow(t, row) {
  const p = patternOf(t);
  const r = ((row % p.steps) + p.steps) % p.steps;
  state.beat = r / p.rate;
}
export function setSteps(p, steps) {
  p.steps = Math.max(1, Math.min(16, steps));
  const trim = list => {
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i];
      if (n.start >= p.steps) list.splice(i, 1);
      else if (n.start + n.len > p.steps) n.len = p.steps - n.start;
    }
  };
  trim(p.notes);
  trim(p.buffer);
}
export function eraseAt(s) {
  const t = state.tracks[state.cur];
  t.notes = t.notes.filter(n => n.start !== s);
  t.buffer = t.buffer.filter(n => n.start !== s);
}
// Row the edit marker points at: detached during playback if set, else the play/pause marker
export function editRow(t) {
  if (state.playing && state.edit != null) {
    const p = patternOf(t);
    return ((state.edit % p.steps) + p.steps) % p.steps;
  }
  return rowOf(t);
}
// Erase the notes starting on the edit-marker row, or on all selected rows
export function eraseNow() {
  if (state.sel && (!state.playing || state.edit != null)) {
    const lo = Math.min(state.sel.a, state.sel.b), hi = Math.max(state.sel.a, state.sel.b);
    for (let y = lo; y <= hi; y++) eraseAt(y);
  } else {
    const t = state.tracks[state.cur];
    if (!t.master) eraseAt(editRow(t));
  }
}
// A transpose step moves around the diatonic circle of thirds: one scale-step of the
// sequencer grid is one third (+2 scale degrees), wrapping around the 7-note circle.
// Octave columns keep their octave offset.
export function thirdShift(deg) {
  const oct = Math.floor(deg / 7), pc = deg - oct * 7;
  return oct * 7 + (pc * 2) % 7;
}
// Transpose notes held live on a transpose track
export function liveTranspose() {
  let shift = 0;
  for (const h of Object.values(state.held))
    if (h.track && isTransposeTrack(h.track)) shift += thirdShift(h.deg);
  return shift;
}
// Sum of active transpose notes across all transpose meta tracks at a global beat
export function transposeAt(beat = state.beat) {
  let shift = liveTranspose();
  for (const t of state.tracks) {
    if (!isTransposeTrack(t)) continue;
    const p = patternOf(t), pos = localPos(t, beat);
    for (const n of p.notes)
      if (n.start <= pos && pos < n.start + n.len) shift += thirdShift(n.deg);
  }
  return shift;
}
export const noteTriggers = new WeakMap();
export function triggerStep(t, step, beat = state.beat) {
  if (!t.sound || isMetaTrack(t)) return;
  const p = patternOf(t), sec = 60 / state.bpm / p.rate;
  const shift = isMelodic(t) ? transposeAt(beat) : 0;
  for (const n of p.notes) {
    if (n.start !== step) continue;
    const m = t.sound.kind === 'mono' ? cutBy(p.notes, n) : null;
    tone(n.deg + shift, (m ? m.start - n.start : n.len) * sec, t);
    noteTriggers.set(n, { at: performance.now(), len: m ? m.start - n.start : n.len });
  }
}
