import { TRACK_COLORS, MASTER_COLOR, DEFAULT_SHIFT } from './config.js';
import { setGain } from './engine.js';

export const state = {
  bpm: 100,
  playing: false,
  recording: false,
  meta: false,
  fresh: false,
  eHeld: false,
  eStart: 0,
  bs: false,
  mode: 2, // arrow mode: 0 track-select, 1 pattern-select, 2 pattern-edit
  sel: null, // selected rows in pattern-edit: { a, b }
  edit: null, // detached edit marker row during playback; null = follows playhead
  swing: 0,
  gainPct: 100,
  propSel: 0,
  patProp: -1, // focused pattern property: -1 none, 0 steps, 1 rate
  genie: null, // open pattern generator: { track, pattern, original, density, complexity, qd, qc, seed }
  ctrlOverlay: false, // true only while C is held: control-slider overlay over the pattern grid
  beat: 0,
  held: {},
  tracks: [],
  cur: 1
};

// Global properties, listed on the master track (swing delays every other 16th, up to half a step)
export const PROPS = [
  { name: 'bpm', min: 40, max: 240, step: 1, get: () => state.bpm, set: v => { state.bpm = v; } },
  { name: 'swing', min: 0, max: 100, step: 5, unit: '%', get: () => state.swing, set: v => { state.swing = v; } },
  { name: 'gain', min: 0, max: 100, step: 5, unit: '%', get: () => state.gainPct, set: v => { state.gainPct = v; setGain(v / 100); } }
];

export function mkPattern(notes = [], buffer = []) {
  return { notes, buffer, steps: 16, rate: 4 };
}
export function mkTrack(color) {
  return {
    patterns: [mkPattern()], pat: 0,
    get notes() { return this.patterns[this.pat].notes; },
    set notes(v) { this.patterns[this.pat].notes = v; },
    get buffer() { return this.patterns[this.pat].buffer; },
    set buffer(v) { this.patterns[this.pat].buffer = v; },
    oct: 0, sh: DEFAULT_SHIFT, color,
    sound: null, picking: false, pick: { col: 0, row: 0 }, voice: null,
    ctrls: null, ctrlSel: 0 // per-patch control values (by name) + selected slider
  };
}
export function newTrack() {
  state.tracks.push(mkTrack(TRACK_COLORS[(state.tracks.length - 1) % TRACK_COLORS.length]));
}
export const master = mkTrack(MASTER_COLOR);
master.master = true; // track 0: no sequencer, shows the main out meter
state.tracks.push(master);
newTrack();
