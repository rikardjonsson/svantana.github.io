import { INK, CONNECTOR_WIDTH } from '../config.js';
import { ctx } from './canvas.js';
import { colOf } from './geometry.js';
import { cutBy } from '../pattern.js';

export function capsule(n, alpha, t, ox, oy, cell, r) {
  const x = ox + (colOf(t, n.deg) + 0.5) * cell;
  const y1 = oy + (n.start + 0.5) * cell, y2 = oy + (n.start + n.len - 0.5) * cell;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = INK;
  ctx.beginPath();
  const link = r * (2 + (CONNECTOR_WIDTH - 2) * (n.openness ?? 1));
  if (n.len > 1) ctx.rect(x - link / 2, y1, link, y2 - y1);
  for (let i = 0; i < n.len; i++) {
    const y = y1 + i * cell;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}
export function dot(x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
// Notes of a list; on mono tracks a cut-off note ends where the note that cuts it begins,
// joined to it by a horizontal bar on the boundary between the two rows
export function drawNotes(list, alpha, t, ox, oy, cell, r, steps = 16) {
  const mono = t.sound && t.sound.kind === 'mono';
  for (const n of list) {
    if (n.start >= steps) continue;
    const maxLen = Math.min(n.len, steps - n.start);
    const m = mono ? cutBy(list, n) : null;
    if (!m || m.start >= n.start + maxLen) { capsule({ ...n, len: maxLen }, alpha, t, ox, oy, cell, r); continue; }
    capsule({ deg: n.deg, start: n.start, len: m.start - n.start }, alpha, t, ox, oy, cell, r);
    const y = oy + m.start * cell;
    const x1 = ox + (colOf(t, n.deg) + 0.5) * cell, x2 = ox + (colOf(t, m.deg) + 0.5) * cell;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    const half = cell / 2;
    const bend = Math.min(r * 0.78, Math.abs(x2 - x1) / 2);
    ctx.lineWidth = r * CONNECTOR_WIDTH;
    ctx.beginPath();
    ctx.moveTo(x1, y - half);
    if (bend) {
      ctx.arcTo(x1, y, x2, y, bend);
      ctx.arcTo(x2, y, x2, y + half, bend);
    }
    ctx.lineTo(x2, y + half);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
