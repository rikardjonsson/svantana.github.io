import { CIRCLE, CIRCLE_RATIO, COMPACT, GRID_SIZE, LABEL_COLOR, LABEL_SIZE, FONT, TRACK_NUM_SIZE, BUFFER_ALPHA, PLAYHEAD, PLAYHEAD_ERASE, PLAYHEAD_RECORD, KEY_HIGHLIGHT, RED, ROW_LINE_WIDTH, METER_W, METER_H, INACTIVE_ALPHA } from '../config.js';
import { state } from '../state.js';
import { home } from '../keyboard.js';
import { ctx, view } from './canvas.js';
import { colOf } from './geometry.js';
import { capsule, dot, drawNotes } from './glyphs.js';
import { drawMeter, drawMaster, drawPicker, drawLabels } from './panels.js';
import { meter } from '../audio.js';

export function drawMain(t, x0, w, oy, cell, r, erasing) {
  const S = cell * 16, ox = x0 + (w - S) / 2;
  const nc = t.sound.kind === 'kit' ? t.sound.n : home.length, off = (16 - nc) / 2;
  ctx.strokeStyle = CIRCLE;
  ctx.lineWidth = cell * ROW_LINE_WIDTH;
  for (let y = 0; y < 16; y += 4) {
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
    ctx.lineTo(x, oy + 15.5 * cell);
    ctx.stroke();
  }
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < nc; x++) dot(ox + (off + x + 0.5) * cell, oy + (y + 0.5) * cell, r, CIRCLE);
  drawNotes(t.buffer, BUFFER_ALPHA, t, ox, oy, cell, r);
  for (const k in state.held) {
    const h = state.held[k];
    if (!h.rec || h.track !== t) continue;
    const s = Math.round(h.onset) % 16;
    const l = Math.max(1, Math.min(16 - s, Math.round((performance.now() - h.t0) / 1000 * state.bpm / 15)));
    capsule({ deg: h.deg, start: s, len: l }, BUFFER_ALPHA, t, ox, oy, cell, r);
  }
  drawNotes(t.notes, 1, t, ox, oy, cell, r);
  const row = Math.floor(state.pos) % 16;
  if (state.sel && !state.playing) {
    const lo = Math.min(state.sel.a, state.sel.b), hi = Math.max(state.sel.a, state.sel.b);
    for (let y = lo; y <= hi; y++)
      for (let x = 0; x < nc; x++) dot(ox + (off + x + 0.5) * cell, oy + (y + 0.5) * cell, r, erasing ? PLAYHEAD_ERASE : PLAYHEAD);
  }
  for (let x = 0; x < nc; x++) dot(ox + (off + x + 0.5) * cell, oy + (row + 0.5) * cell, r, erasing ? PLAYHEAD_ERASE : state.recording ? PLAYHEAD_RECORD : PLAYHEAD);
  if (!state.playing) for (const k in state.held) {
    const h = state.held[k];
    if (h.track === t) dot(ox + (colOf(t, h.deg) + 0.5) * cell, oy + (row + 0.5) * cell, r, KEY_HIGHLIGHT);
  }
  drawLabels(ox, oy + S, cell, nc, off, t.sound.kind !== 'kit');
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
  ctx.fillText(t.sound.name, x0 + w / 2, innerHeight - 8);
}
export function drawCompact(t, x0, oy, cell) {
  const px = x0 + (COMPACT - 16) / 2;
  const cl = c => Math.max(0, Math.min(15, c));
  for (const [list, a] of [[t.buffer, BUFFER_ALPHA], [t.notes, 1]]) {
    ctx.globalAlpha = a;
    ctx.fillStyle = RED;
    for (const n of list) ctx.fillRect(px + cl(colOf(t, n.deg)), oy + n.start * cell, 2, n.len * cell);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = state.recording ? PLAYHEAD_RECORD : PLAYHEAD;
  ctx.fillRect(px, oy + (Math.floor(state.pos) % 16) * cell, 16, cell);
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
}
