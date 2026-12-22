import { ctx } from './canvas.js';
import { FONT, INK, LABEL_SIZE } from '../config.js';
import { bank } from '../modulation.js';
import { state } from '../state.js';
import { signals, traces } from '../engine.js';
import { periods, labels, sample, modRange, modValue, clamp } from '../../engine/mod.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function text(label, x, y, size, color = INK, bold = false) {
  ctx.font = (bold ? '700 ' : '') + size + 'px ' + FONT;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(label, x, y);
}
function dot(x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawBank(w, cell) {
  const { ink } = state.modulation;
  const h = innerHeight;
  ctx.save();
  if (bank.open) drawSources(w, h, cell);
  else {
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = ink;
    ctx.beginPath();
    for (let i = 0; i < 32; i++) {
      const x = 5 + (i * 14) / 31;
      ctx.lineTo(x, h / 2 - 4 * Math.sin((i / 31) * Math.PI * 2));
    }
    ctx.stroke();
  }
  ctx.restore();
}
function drawWave(s, i, cx, cy, a, amp, weight, marker) {
  const { paper, ink } = state.modulation;
  const phase = state.beat / periods[s.speed],
    trace = traces[i];
  const cycles = s.type === 5 ? Math.max(1, 4 / periods[s.speed]) : 1;
  const rolling = s.type === 4 || s.type === 9;
  const start = rolling ? phase - 0.5 : Math.floor(phase / cycles) * cycles;
  const val = (p) => (s.type === 6 ? trace[Math.round(p * 99)] : sample(s.type, start + p * cycles, i));
  ctx.strokeStyle = ink;
  ctx.lineWidth = weight;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (s.type === 4) {
    // Join the noise knots directly, keeping the live point on the audio curve.
    const point = (p) => ctx.lineTo(cx - a + 2 * a * p, cy - amp * val(p));
    point(0);
    for (let k = Math.floor(start * 12) + 1; k < phase * 12; k++) point(k / 12 - start);
    point(0.5);
    for (let k = Math.floor(phase * 12) + 1; k < (start + 1) * 12; k++) point(k / 12 - start);
    point(1);
  } else if (s.type === 5) {
    // A bar of equal-width sample-and-hold intervals, with exact vertical edges.
    for (let k = 0; k < cycles; k++) {
      const level = cy - amp * sample(5, start + k, i);
      ctx.lineTo(cx - a + (2 * a * k) / cycles, level);
      ctx.lineTo(cx - a + (2 * a * (k + 1)) / cycles, level);
    }
  } else
    for (let k = 0; k <= 200; k++) {
      const p = k / 200;
      ctx.lineTo(cx - a + 2 * a * p, cy - amp * val(Math.min(0.99999, p)));
    }
  ctx.stroke();
  if (marker < 0.01) return;
  const p = rolling ? 0.5 : s.type === 6 ? 1 : (phase - start) / cycles,
    px = cx - a + 2 * a * p,
    py = cy - amp * val(p);
  dot(px, py, marker * 1.42, paper);
  dot(px, py, marker, ink);
}
function chevron(x, y, angle, r, alpha) {
  const { ink } = state.modulation;
  if (alpha < 0.005) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  // Both pairs slide out from the centre as they become visible.
  ctx.translate(0, r * 1.6 * (1 - alpha));
  const scale = 0.75 + 0.25 * alpha;
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-r, r * 0.28);
  ctx.lineTo(0, -r * 0.42);
  ctx.lineTo(r, r * 0.28);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}
const visuals = bank.sources.map((s, i) => ({
  current: { ...s },
  previous: null,
  changed: 0,
  focus: i === bank.selected ? 1 : 0
}));
let last = 0,
  command = 0;
function drawSources(w, h, cell) {
  const { ink } = state.modulation;
  const now = performance.now();
  const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-(now - last) / 58);
  last = now;
  command += (Number(bank.command) - command) * ease;
  const cols = w < 650 ? 2 : 4,
    spacing = w / cols,
    rowHeight = (h - 74) / (4 / cols);
  const size = Math.max(1, Math.min(spacing, rowHeight)),
    amp = size * 0.25;
  const weight = Math.max(2, Math.min(6, size * 0.018)),
    r = Math.min(8, size * 0.045);
  ctx.save();
  ctx.save();
  ctx.font = cell * LABEL_SIZE + 'px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = ink;
  ctx.fillText('Modulation', w / 2, h - 8);
  ctx.restore();
  for (let i = 0; i < 4; i++) {
    const s = bank.sources[i],
      x = ((i % cols) + 0.5) * spacing;
    const cy = 37 + (Math.floor(i / cols) + 0.5) * rowHeight;
    const v = visuals[i];
    v.focus += (Number(i === bank.selected) - v.focus) * ease;
    if (v.current.type !== s.type || v.current.speed !== s.speed) {
      v.previous = v.current;
      v.current = { ...s };
      v.changed = now;
    }
    const fade = reducedMotion.matches ? 1 : clamp((now - v.changed) / 180);
    const mix = fade * fade * (3 - 2 * fade);
    const label = (source) =>
      source.type === 6 ? (periods[source.speed] / 6).toFixed(2) + ' s' : labels[source.speed];
    const editing = v.focus * command;
    function paint(source, alpha) {
      if (!source || !alpha) return;
      const value = label(source);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.save();
      ctx.globalAlpha *= 0.14 + 0.09 * v.focus + 0.77 * editing;
      text(value, x, cy, size * 0.21, ink, true);
      ctx.restore();
      ctx.globalAlpha *= (0.48 + 0.52 * v.focus) * (1 - 0.86 * editing);
      drawWave(source, i, x, cy, size * 0.36, amp, weight, weight * 2);
      ctx.restore();
    }
    paint(v.previous, 1 - mix);
    paint(s, mix);
    const dy = amp + size * (0.12 - 0.17 * command);
    for (const side of [-1, 1]) {
      chevron(
        x,
        cy + side * dy,
        side < 0 ? 0 : Math.PI,
        r,
        v.focus * (1 - 0.35 * Math.sin(command * Math.PI))
      );
    }
  }
  ctx.restore();
}

let amountFade = 0,
  lastPaint = 0;
export function drawRoute(t, c, x, y, w, h, selected) {
  const { paper, ink } = state.modulation;
  const now = performance.now();
  const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-(now - lastPaint) / 50);
  lastPaint = now;
  amountFade += (Number(bank.amountMode) - amountFade) * ease;
  const link = t.links?.[c.name];
  const focus = selected ? amountFade : 0;
  if (!link && focus < 0.005) return;
  const [i, depth] = link ?? [bank.selected, 0];
  const range = modRange(depth),
    cx = x + w / 2;
  const at = (v) => y + h * (1 - clamp(v)),
    a = at(range.high),
    b = at(range.low);
  ctx.save();
  if (link) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, w * 0.45);
    ctx.clip();
    ctx.fillStyle = 'color-mix(in srgb, ' + state.colors[3] + ' 34%, transparent)';
    ctx.fillRect(x, a, w, b - a);
    ctx.restore();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w + 6, a);
    ctx.lineTo(x + w + 6, b);
    ctx.stroke();
    const py = at(modValue(range, signals[i], bank.sources[i].type));
    dot(x + w + 6, py, 5, paper);
    dot(x + w + 6, py, 3.2, ink);
  }
  const r = Math.min(w * 0.68, 26),
    sy = y - r * 0.85 - 9;
  function glyph(source, alpha) {
    if (alpha < 0.005) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.roundRect(cx - r, sy - r * 0.56, 2 * r, r * 1.12, r * 0.5);
    ctx.fill();
    drawWave(bank.sources[source], source, cx, sy, r * 0.68, r * 0.29, 1.8, 0);
    ctx.restore();
  }
  glyph(i, link ? 1 - focus : 0);
  glyph(bank.selected, focus);
  if (selected) {
    const pct = (v) => Number((v * 100).toFixed(1));
    const msg = pct(range.high - range.low) + '%';
    const my = y + h + 34;
    ctx.globalAlpha *= link ? 1 : focus;
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.roundRect(cx - 46, my - 14, 92, 28, 14);
    ctx.fill();
    text(msg, cx, my, 13, ink, true);
    for (const side of [-1, 1]) {
      chevron(cx + side * (r + 8), sy, (side * Math.PI) / 2, 4, focus);
      chevron(cx, my + side * 22, side < 0 ? 0 : Math.PI, 4, focus);
    }
  }
  ctx.restore();
}
