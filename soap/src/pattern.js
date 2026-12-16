import { state } from './state.js';
import { tone } from './audio.js';

export const isMono = t => !!t.sound && t.sound.kind === 'mono';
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
  const empty = p => !p.notes.length && !p.buffer.length;
  const P = t.patterns;
  while (P.length > 1 && empty(P[P.length - 1]) && empty(P[P.length - 2])) P.pop();
  if (!empty(P[P.length - 1]) && P.length < 16) P.push({ notes: [], buffer: [] });
  if (t.pat > P.length - 1) t.pat = P.length - 1;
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
  } else eraseAt(Math.floor(state.pos));
}
export function triggerStep(step) {
  const sec = 60 / state.bpm / 4;
  for (const t of state.tracks) if (t.sound) {
    for (const n of t.notes) {
      if (n.start !== step) continue;
      const m = t.sound.kind === 'mono' ? cutBy(t.notes, n) : null;
      tone(n.deg, (m ? m.start - n.start : n.len) * sec, t);
    }
  }
}
