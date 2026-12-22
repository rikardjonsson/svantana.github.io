import { state, newTrack, mkPattern, selectPage } from './src/state.js';
import { setGain } from './src/engine.js';
import { PRESETS } from './src/config.js';

function demo() {
  if (new URLSearchParams(location.search).has('blank')) return;
  function add(kind, i, notes, links) {
    if (state.tracks.at(-1).sound) newTrack();
    const t = state.tracks.at(-1);
    if (kind === 'mono') t.oct = -1;
    if (kind === 'poly' && i === 3) t.sh = 0;
    t.sound = { kind, ...PRESETS[kind][i] };
    t.pick = { col: ['mono', 'poly', 'kit'].indexOf(kind), row: i };
    t.patterns = [mkPattern(notes.map(([start, deg, len = 1]) => ({ start, deg, len })))];
    t.links = links;
  }
  add(
    'mono',
    1,
    [
      [0, -7, 3],
      [3, -3],
      [6, -7, 2],
      [8, -5, 3],
      [12, -9, 2],
      [15, -4]
    ],
    { cutoff: [0, 0.5], release: [1, 0.05] }
  );
  add(
    'poly',
    0,
    [
      [0, 0, 8],
      [0, 2, 8],
      [0, 4, 8],
      [8, -2, 8],
      [8, 0, 8],
      [8, 3, 8]
    ],
    { cutoff: [0, 1.6], detune: [2, 0.1] }
  );
  add(
    'poly',
    3,
    [
      [0, 7, 2],
      [3, 4, 2],
      [6, 9, 2],
      [10, 7, 2],
      [13, 5, 2]
    ],
    { release: [3, 0.15] }
  );
  add(
    'kit',
    0,
    [
      [0, 0],
      [2, 3],
      [4, 1],
      [6, 3],
      [8, 0],
      [10, 3],
      [11, 0],
      [12, 1],
      [14, 3]
    ],
    { pitch: [3, 0.05] }
  );
  state.bpm = 110;
  state.gainPct = 35;
  setGain(0.35);
  selectPage(-1);
}

demo();
