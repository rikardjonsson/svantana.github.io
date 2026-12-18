import { CIRCLE, CIRCLE_RATIO, COMPACT, GRID_SIZE, LABEL_COLOR, LABEL_SIZE, FONT, TRACK_NUM_SIZE, BUFFER_ALPHA, PLAYHEAD, PLAYHEAD_ERASE, PLAYHEAD_RECORD, EDITHEAD, KEY_HIGHLIGHT, RED, ROW_LINE_WIDTH, METER_W, METER_H, INACTIVE_ALPHA } from '../config.js';
import { state } from '../state.js';
import { home } from '../keyboard.js';
import { ctx, view } from './canvas.js';
import { colOf } from './geometry.js';
import { capsule, dot, drawNotes } from './glyphs.js';
import { drawMeter, drawMaster, drawPicker, drawLabels, drawPatternProps } from './panels.js';
import { drawGenie } from './genie.js';
import { meter } from '../audio.js';
import { patternOf, rowOf, noteTriggers } from '../pattern.js';

const gridFades = new WeakMap();

export function drawMain(t, x0, w, oy, cell, r, erasing) {
  const p = patternOf(t), steps = p.steps;
  const S = cell * 16, ox = x0 + (w - S) / 2;
  const nc = t.sound.kind === 'kit' ? t.sound.n : home.length, off = (16 - nc) / 2;
  const gridA = state.patProp >= 0 ? 0.5 : 1;
  ctx.globalAlpha = gridA;
  if (state.patProp < 0) {
    ctx.strokeStyle = CIRCLE;
    ctx.lineWidth = cell * ROW_LINE_WIDTH;
    for (let y = 0; y < steps; y += 4) {
      ctx.beginPath();
      ctx.moveTo(ox + (off + 0.5) * cell, oy + (y + 0.5) * cell);
      ctx.lineTo(ox + (off + nc - 0.5) * cell, oy + (y + 0.5) * cell);
      ctx.stroke();
    }
    // root notes (C) get a line through their column
    if (t.sound.kind !== 'kit') for (let k = 0; k < nc; k++) {
      if ((((k + 7 * t.oct + t.sh) % 7) + 7) % 7) continue;
      const x = ox + (off + k + 0.5) * cell;
      ctx.beginPath();
      ctx.moveTo(x, oy + 0.5 * cell);
      ctx.lineTo(x, oy + (steps - 0.5) * cell);
      ctx.stroke();
    }
  }
  for (let y = 0; y < steps; y++)
    for (let x = 0; x < nc; x++) dot(ox + (off + x + 0.5) * cell, oy + (y + 0.5) * cell, r, CIRCLE);
  const playRow = rowOf(t);
  ctx.globalAlpha = gridA;
  for (let x = 0; x < nc; x++) dot(ox + (off + x + 0.5) * cell, oy + (playRow + 0.5) * cell, r, erasing ? PLAYHEAD_ERASE : state.recording ? PLAYHEAD_RECORD : PLAYHEAD);
  drawNotes(t.buffer, BUFFER_ALPHA * gridA, t, ox, oy, cell, r, steps);
  for (const k in state.held) {
    const h = state.held[k];
    if (!h.rec || h.track !== t) continue;
    const s = Math.round(h.onset * p.rate) % steps;
    const l = Math.max(1, Math.min(steps - s, Math.round((performance.now() - h.t0) / 1000 * state.bpm / 60 * p.rate)));
    capsule({ deg: h.deg, start: s, len: l }, BUFFER_ALPHA * gridA, t, ox, oy, cell, r);
  }
  drawNotes(t.notes, gridA, t, ox, oy, cell, r, steps);
  // Pulse the note itself on actual audio triggers, including swing timing.
  if (state.playing) for (const n of t.notes) {
    const trigger = noteTriggers.get(n);
    if (!trigger || n.start >= steps) continue;
    const age = performance.now() - trigger.at;
    const alpha = Math.max(0, Math.min(1, age / 25, (240 - age) / 180));
    if (alpha > 0) capsule({ ...n, len: Math.min(trigger.len, steps - n.start) },
      alpha * 0.65 * gridA, t, ox, oy, cell, r, CIRCLE);
  }
  const editing = state.playing && state.edit != null;
  const edit = editing ? Math.max(0, Math.min(steps - 1, state.edit)) : playRow;
  ctx.globalAlpha = gridA;
  if (state.sel && (!state.playing || editing)) {
    const lo = Math.max(0, Math.min(steps - 1, Math.min(state.sel.a, state.sel.b)));
    const hi = Math.max(0, Math.min(steps - 1, Math.max(state.sel.a, state.sel.b)));
    for (let y = lo; y <= hi; y++)
      for (let x = 0; x < nc; x++) dot(ox + (off + x + 0.5) * cell, oy + (y + 0.5) * cell, r, erasing ? PLAYHEAD_ERASE : PLAYHEAD);
  }
  if (editing) for (let x = 0; x < nc; x++)
    dot(ox + (off + x + 0.5) * cell, oy + (edit + 0.5) * cell, r, erasing ? PLAYHEAD_ERASE : EDITHEAD);
  const now = performance.now();
  let fades = gridFades.get(t);
  if (!fades) {
    fades = { at: now, cells: new Map() };
    gridFades.set(t, fades);
  }
  const dt = Math.min(50, now - fades.at);
  fades.at = now;
  for (const mark of fades.cells.values()) mark.held = false;
  if (!state.playing || editing) for (const h of Object.values(state.held)) {
    if (h.track !== t) continue;
    const col = colOf(t, h.deg), key = `${t.pat}:${edit}:${col}`;
    if (!fades.cells.has(key)) fades.cells.set(key, { col, row: edit, pat: t.pat, alpha: 0 });
    fades.cells.get(key).held = true;
  }
  for (const [key, mark] of fades.cells) {
    mark.alpha = mark.held ? Math.min(1, mark.alpha + dt / 60) : Math.max(0, mark.alpha - dt / 160);
    if (!mark.alpha) { fades.cells.delete(key); continue; }
    if (mark.pat !== t.pat || mark.row >= steps) continue;
    ctx.globalAlpha = gridA * mark.alpha;
    dot(ox + (mark.col + 0.5) * cell, oy + (mark.row + 0.5) * cell, r, KEY_HIGHLIGHT);
  }
  ctx.globalAlpha = 1;
  drawLabels(ox, oy + S, cell, nc, off, t.sound.kind !== 'kit');
  drawPatternProps(p, ox + (off + nc - 0.5) * cell + r, oy, cell, r);
  const pf = cell * LABEL_SIZE, py = oy - cell * 0.5;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = state.mode === 1 ? 1 : INACTIVE_ALPHA;
  t.patterns.forEach((_, i) => {
    const px = ox + (off + i + 0.5) * cell;
    if (i === t.pat) dot(px, py, r, CIRCLE);
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = (i === t.pat ? 'bold ' : '') + pf + 'px ' + FONT;
    ctx.fillText(String.fromCharCode(65 + i), px, py);
  });
  ctx.globalAlpha = 1;
  ctx.fillStyle = LABEL_COLOR;
  ctx.font = TRACK_NUM_SIZE + 'px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  if (!state.genie) ctx.fillText(t.sound.name, x0 + w / 2, innerHeight - 8);
}
export function drawCompact(t, x0, oy, cell) {
  const p = patternOf(t), steps = p.steps, px = x0 + (COMPACT - 16) / 2;
  const cl = c => Math.max(0, Math.min(15, c));
  for (const [list, a] of [[t.buffer, BUFFER_ALPHA], [t.notes, 1]]) {
    ctx.globalAlpha = a;
    ctx.fillStyle = RED;
    for (const n of list) {
      if (n.start >= steps) continue;
      ctx.fillRect(px + cl(colOf(t, n.deg)), oy + n.start * cell, 2, Math.min(n.len, steps - n.start) * cell);
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = state.recording ? PLAYHEAD_RECORD : PLAYHEAD;
  ctx.fillRect(px, oy + rowOf(t) * cell, 16, cell);
}
export function draw() {
  const W = innerWidth, H = innerHeight;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  const cw = Math.max(COMPACT, W - COMPACT * (state.tracks.length - 1));
  const S = Math.min(cw, H) * GRID_SIZE, cell = S / 16, r = cell * CIRCLE_RATIO, oy = (H - S) / 2;
  const erasing = (state.eHeld && state.meta) || state.bs;
  let x = 0;
  state.tracks.forEach((t, i) => {
    const w = i === state.cur ? cw : COMPACT;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, w, H);
    ctx.clip();
    ctx.fillStyle = t.color;
    ctx.fillRect(x, 0, w, H);
    if (t.master) {
      if (i === state.cur) drawMaster(x, w, oy, cell, r);
    } else if (i === state.cur) {
      if (!t.sound || t.picking) drawPicker(t, x, w, cell);
      else drawMain(t, x, w, oy, cell, r, erasing);
    } else if (t.sound) drawCompact(t, x, oy, cell);
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = (i === state.cur ? 'bold ' : '') + TRACK_NUM_SIZE + 'px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.globalAlpha = state.mode === 0 ? 1 : INACTIVE_ALPHA;
    ctx.fillText(String(i), x + 6, 6);
    ctx.globalAlpha = 1;
    drawMeter(x + w - 6 - METER_W, H - 6 - METER_H, t.master ? meter.level : t.level || 0);
    ctx.restore();
    x += w;
  });
  if (state.genie) drawGenie(state.genie.track);
}
