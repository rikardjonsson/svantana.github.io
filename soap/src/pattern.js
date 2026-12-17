import { state, mkPattern } from './state.js';
import { tone } from './audio.js';

export const isMono = t => !!t.sound && t.sound.kind === 'mono';
export const patternOf = t => t.patterns[t.pat];
export const isEmptyPattern = p => !p.notes.length && !p.buffer.length && p.steps === 16 && p.rate === 4;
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
  const empty = p => !p.notes.length && !p.buffer.length && p.steps === 16 && p.rate === 4;
  const P = t.patterns;
  while (P.length > 1 && empty(P[P.length - 1]) && empty(P[P.length - 2])) P.pop();
  if (!empty(P[P.length - 1]) && P.length < 16) P.push(mkPattern());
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
// Erase the notes starting on the marker row, or on all selected rows
export function eraseNow() {
  if (state.sel && !state.playing) {
    const lo = Math.min(state.sel.a, state.sel.b), hi = Math.max(state.sel.a, state.sel.b);
    for (let y = lo; y <= hi; y++) eraseAt(y);
  } else {
    const t = state.tracks[state.cur];
    if (!t.master) eraseAt(rowOf(t));
  }
}
export function triggerStep(t, step) {
  if (!t.sound) return;
  const p = patternOf(t), sec = 60 / state.bpm / p.rate;
  for (const n of p.notes) {
    if (n.start !== step) continue;
    const m = t.sound.kind === 'mono' ? cutBy(p.notes, n) : null;
    tone(n.deg, (m ? m.start - n.start : n.len) * sec, t);
  }
}
