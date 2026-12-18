import { GENIE_STEPS, GENIE_SENSITIVITY } from './config.js';
import { state } from './state.js';
import { home } from './keyboard.js';
import { patternOf } from './pattern.js';

const clamp01 = v => Math.max(0, Math.min(1, v));
const quantize = v => Math.round(clamp01(v) * (GENIE_STEPS - 1)) / (GENIE_STEPS - 1);

// Small deterministic random generator, so the same seed and settings give the same pattern
// while the Genie's 2d control is moved around.
function seedFrom(value) {
  let hash = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function seededRandom(seed) {
  let value = seedFrom(seed);
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Degrees that fit on the visible grid of a melodic track, or the sounds of a kit.
// Transpose tracks use one octave of scale steps.
function degreeRange(t) {
  if (t.sound.kind === 'kit') return [0, t.sound.n - 1];
  if (t.sound.kind === 'meta') return [0, 6];
  const lo = 7 * t.oct + t.sh;
  return [lo, lo + home.length - 1];
}

// Density sets the number of notes; complexity moves them away from an even grid and
// makes the melody walk further.
function generateMelodic(t, steps, density, complexity, random) {
  const [min, max] = degreeRange(t);
  const count = Math.max(1, Math.min(steps, Math.round(1 + density * (steps - 1))));
  const positions = new Set();
  for (let k = 0; k < count; k++) {
    const ideal = k * steps / count;
    const halfGap = steps / (2 * count);
    const jitter = (random() - 0.5) * 2 * halfGap * complexity;
    let pos = Math.round(ideal + jitter);
    pos = ((pos % steps) + steps) % steps;
    while (positions.has(pos)) pos = (pos + 1) % steps;
    positions.add(pos);
  }
  let degree = Math.max(min, Math.min(max, Math.round((min + max) / 2) + Math.floor(random() * 3) - 1));
  const notes = [];
  for (const start of Array.from(positions).sort((a, b) => a - b)) {
    if (random() < 0.25 + complexity * 0.62) {
      const jump = random() < complexity * 0.33 ? (random() < 0.5 ? 2 : -2) : (random() < 0.5 ? 1 : -1);
      degree = Math.max(min, Math.min(max, degree + jump));
    }
    notes.push({ deg: degree, start, len: 1 });
  }
  return notes;
}

// Drum patterns keep the familiar kick/snare/hat skeleton; density fills it in and
// complexity adds off-grid hits.
function generateKit(t, steps, density, complexity, random) {
  const n = t.sound.n;
  const hits = Array.from({ length: n }, () => new Set());
  const at = f => ((Math.round(f * steps) % steps) + steps) % steps;
  const hit = (deg, step) => {
    if (deg >= 0 && deg < n) hits[deg].add(((step % steps) + steps) % steps);
  };

  hit(0, 0);
  if (density > 0.24 || random() < density) hit(0, at(0.5));
  if (density > 0.55 && random() < density) hit(0, at(0.75));
  if (complexity > 0.3 && random() < complexity) hit(0, at(random() < 0.5 ? 0.25 : 0.375));
  if (complexity > 0.68 && random() < complexity) hit(0, at(random() < 0.5 ? 0.625 : 0.875));

  [0.25, 0.75].forEach(f => {
    if (random() < 0.5 + density * 0.5) hit(1, at(f));
    if (random() < density * 0.5) hit(2, at(f + (random() < 0.5 ? 0.125 : 0)));
  });
  if (complexity > 0.5 && random() < complexity) hit(1, at(random() < 0.5 ? 0.4375 : 0.9375));
  if (complexity > 0.36 && random() < complexity) hit(5, at(random() < 0.5 ? 0.375 : 0.875));
  if (complexity > 0.74 && random() < complexity) hit(6, at(random() < 0.5 ? 0.6875 : 0.9375));

  for (let step = 0; step < steps; step += 2) {
    if (random() < 0.18 + density * 0.78) hit(3, step);
  }
  if (complexity > 0.34) {
    for (let step = 1; step < steps; step += 2) {
      if (random() < (complexity - 0.28) * (0.24 + density * 0.58)) hit(3, step);
    }
  }
  if (n > 3 && !hits[3].size) hit(3, 0);

  if (complexity > 0.5 && random() < complexity * 0.5) hit(4, at(random() < 0.5 ? 0.375 : 0.875));
  if (complexity > 0.6 && random() < complexity * 0.4) hit(8, at(random() < 0.5 ? 0.1875 : 0.6875));

  const notes = [];
  for (let deg = 0; deg < n; deg++)
    for (const start of hits[deg]) notes.push({ deg, start, len: 1 });
  return notes.sort((a, b) => a.start - b.start || a.deg - b.deg);
}

function generateNotes(t, p, density, complexity, seed) {
  const random = seededRandom(seed + ':' + t.sound.kind + ':' + p.steps);
  return t.sound.kind === 'kit'
    ? generateKit(t, p.steps, density, complexity, random)
    : generateMelodic(t, p.steps, density, complexity, random);
}

function regenerate() {
  const g = state.genie;
  if (!g) return;
  g.pattern.notes = generateNotes(g.track, g.pattern, g.qd, g.qc, g.seed);
}

export function openGenie() {
  if (state.genie) return;
  const t = state.tracks[state.cur];
  if (t.master || !t.sound || t.picking) return;
  const init = quantize(0.5);
  const g = {
    track: t,
    pattern: patternOf(t),
    original: t.notes,
    oct: t.oct,
    sh: t.sh,
    density: init,
    complexity: init,
    seed: Math.random().toString(36).slice(2)
  };
  g.qd = init;
  g.qc = init;
  state.genie = g;
  state.sel = null;
  state.patProp = -1;
  regenerate();
}

export function moveGenie(dx, dy) {
  const g = state.genie;
  if (!g) return;
  g.density = clamp01(g.density + dx * GENIE_SENSITIVITY);
  g.complexity = clamp01(g.complexity - dy * GENIE_SENSITIVITY);
  const qd = quantize(g.density), qc = quantize(g.complexity);
  if (qd === g.qd && qc === g.qc) return;
  g.qd = qd;
  g.qc = qc;
  regenerate();
}

export function keepGenie() {
  state.genie = null;
}

export function dropGenie() {
  const g = state.genie;
  if (!g) return;
  g.pattern.notes = g.original;
  g.track.oct = g.oct;
  g.track.sh = g.sh;
  state.genie = null;
}
