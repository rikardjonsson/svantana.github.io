import { CIRCLE, CIRCLE_RATIO, LABEL_COLOR, LABEL_SIZE, FONT, TRACK_NUM_SIZE, INACTIVE_ALPHA, KINDS, PRESETS, METER_W, METER_H, RED, rateLabel } from '../config.js';
import { state, PROPS } from '../state.js';
import { home } from '../keyboard.js';
import { ctx } from './canvas.js';
import { dot } from './glyphs.js';

export function drawMeter(x, y, lv) {
  ctx.beginPath();
  ctx.roundRect(x, y, METER_W, METER_H, METER_W / 2);
  ctx.fillStyle = CIRCLE;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = RED;
  ctx.fillRect(x, y + METER_H * (1 - lv), METER_W, METER_H * lv);
  ctx.restore();
}
export function drawMaster(x0, w, oy, cell, r) {
  const cx = x0 + w / 2, fs = Math.max(11, cell * 0.6), lh = fs * 2.2, bw = Math.min(w * 0.4, fs * 8);
  ctx.textBaseline = 'middle';
  PROPS.forEach((p, i) => {
    const y = innerHeight / 2 + (i - (PROPS.length - 1) / 2) * lh, sel = i === state.propSel;
    if (sel) {
      ctx.fillStyle = CIRCLE;
      ctx.beginPath();
      ctx.roundRect(cx - bw - fs, y - lh * 0.4, 2 * (bw + fs), lh * 0.8, lh * 0.4);
      ctx.fill();
    }
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = (sel ? 'bold ' : '') + fs + 'px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText(p.name, cx - bw, y);
    ctx.textAlign = 'right';
    ctx.fillText(p.get() + (p.unit || ''), cx + bw, y);
  });
  ctx.font = TRACK_NUM_SIZE + 'px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('master', cx, innerHeight - 8);
}
export function drawPatternProps(p, right, oy, cell, r) {
  const R = r * 2, x0 = right + R;
  const valFs = Math.max(12, R * 0.95), nameFs = Math.max(9, Math.min(cell * 0.36, 13));
  const rows = [['steps', String(p.steps)], ['rate', rateLabel(p.rate)]];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  rows.forEach(([name, val], i) => {
    const cx = x0 + i * 2 * R, cy = oy + R, focused = state.patProp === i;
    ctx.globalAlpha = focused ? 1 : 0.5;
    ctx.fillStyle = CIRCLE;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = 'bold ' + valFs + 'px ' + FONT;
    ctx.fillText(val, cx, cy);
    if (state.meta || state.patProp >= 0) {
      ctx.font = (focused ? 'bold ' : '') + nameFs + 'px ' + FONT;
      ctx.fillText(name, cx, oy - cell * 0.5);
    }
    ctx.globalAlpha = 1;
  });
}
export function drawPicker(t, x0, w, cell) {
  const H = innerHeight, fs = Math.max(11, cell * 0.6), lh = fs * 2, colW = Math.min(w / KINDS.length, fs * 9);
  const rows = 1 + Math.max(...KINDS.map(k => PRESETS[k].length));
  const y0 = H / 2 - rows * lh / 2 + lh / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  KINDS.forEach((kind, c) => {
    const cx = x0 + w / 2 + (c - (KINDS.length - 1) / 2) * colW;
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = 'bold ' + fs + 'px ' + FONT;
    ctx.fillText(kind, cx, y0);
    PRESETS[kind].forEach((p, r) => {
      const y = y0 + (r + 1) * lh, sel = t.pick.col === c && t.pick.row === r;
      if (sel) {
        ctx.fillStyle = CIRCLE;
        ctx.beginPath();
        ctx.roundRect(cx - colW * 0.45, y - lh * 0.4, colW * 0.9, lh * 0.8, lh * 0.4);
        ctx.fill();
      }
      ctx.fillStyle = LABEL_COLOR;
      ctx.font = (sel ? 'bold ' : '') + fs + 'px ' + FONT;
      ctx.fillText(p.name, cx, y);
    });
  });
  const S = cell * 16, ox = x0 + (w - S) / 2, oy = (H - S) / 2;
  const kind = KINDS[t.pick.col], preset = PRESETS[kind][t.pick.row];
  const nc = kind === 'kit' ? preset.n : home.length, off = (16 - nc) / 2;
  drawLabels(ox, oy + S, cell, nc, off, kind !== 'kit');
}
export function drawLabels(ox, bottom, cell, nc, off, roots) {
  if (state.genie) return;
  const fs = cell * LABEL_SIZE, y = bottom + cell * 0.5;
  const bold = 'bold ' + fs + 'px ' + FONT, plain = fs + 'px ' + FONT;
  const t = state.tracks[state.cur];
  ctx.fillStyle = LABEL_COLOR;
  ctx.textBaseline = 'middle';
  const word = (s, cx) => {
    ctx.textAlign = 'left';
    ctx.font = bold;
    const a = ctx.measureText(s[0]).width;
    ctx.font = plain;
    const b = ctx.measureText(s.slice(1)).width;
    const x = cx - (a + b) / 2;
    ctx.font = bold;
    ctx.fillText(s[0], x, y);
    ctx.font = plain;
    ctx.fillText(s.slice(1), x + a, y);
  };
  if (state.meta && !state.genie) {
    const slots = [
      ['Record', true],
      ['Keep', state.tracks[state.cur].buffer.length > 0],
      ['Erase', true],
      ['Duplicate', true],
      ['Genie', true]
    ];
    slots.forEach(([label, show], i) => {
      if (show) word(label, ox + cell * (2.5 + i * 3));
    });
  } else {
    ctx.textAlign = 'center';
    ctx.font = plain;
    ctx.globalAlpha = state.mode === 2 ? 1 : INACTIVE_ALPHA;    home.slice(0, nc).forEach((hk, k) => {
      const x = ox + (off + k + 0.5) * cell, a = ctx.globalAlpha;
      if (roots && ((((k + 7 * t.oct + t.sh) % 7) + 7) % 7) === 0) {
        ctx.globalAlpha = a * 0.5;
        dot(x, y, cell * CIRCLE_RATIO, CIRCLE);
        ctx.globalAlpha = a;
      }
      if (state.held[hk.code]) dot(x, y, cell * CIRCLE_RATIO, CIRCLE);
      ctx.fillStyle = LABEL_COLOR;
      ctx.fillText(hk.label, x, y);
    });
    ctx.globalAlpha = 1;
  }
}
