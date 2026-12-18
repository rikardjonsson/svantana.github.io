import { CIRCLE, CIRCLE_RATIO, LABEL_COLOR, LABEL_SIZE, FONT, TRACK_NUM_SIZE, INACTIVE_ALPHA, KINDS, PRESETS, METER_W, METER_H, RED, rateLabel } from '../config.js';
import { state, PROPS } from '../state.js';
import { home } from '../keyboard.js';
import { ctx } from './canvas.js';
import { dot } from './glyphs.js';

const keyFades = new Map();
let lastKeyFrame = performance.now();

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
  const selection = (cx, y, alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = CIRCLE;
    ctx.beginPath();
    ctx.roundRect(cx - colW * 0.45, y - lh * 0.4, colW * 0.9, lh * 0.8, lh * 0.4);
    ctx.fill();
    ctx.restore();
  };
  const fade = t.pickFade && Math.min(1, (performance.now() - t.pickFade.at) / 150);
  const pickPos = pick => ({
    cx: x0 + w / 2 + (pick.col - (KINDS.length - 1) / 2) * colW,
    y: y0 + (pick.row + 1) * lh
  });
  if (fade != null) {
    const old = pickPos(t.pickFade.from), current = pickPos(t.pick);
    selection(old.cx, old.y, 1 - fade);
    selection(current.cx, current.y, fade);
    if (fade === 1) t.pickFade = null;
  }
  KINDS.forEach((kind, c) => {
    const cx = x0 + w / 2 + (c - (KINDS.length - 1) / 2) * colW;
    ctx.fillStyle = LABEL_COLOR;
    ctx.font = 'bold ' + fs + 'px ' + FONT;
    ctx.fillText(kind, cx, y0);
    PRESETS[kind].forEach((p, r) => {
      const y = y0 + (r + 1) * lh, sel = t.pick.col === c && t.pick.row === r;
      if (sel && fade == null) selection(cx, y);
      ctx.fillStyle = LABEL_COLOR;
      ctx.font = fs + 'px ' + FONT;
      ctx.fillText(p.name, cx, y);
    });
  });
  // Gently fence in the kit column without making the picker feel like a table.
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = CIRCLE;
  ctx.lineWidth = 1;
  for (const boundary of [1.5, 2.5]) {
    const x = x0 + w / 2 + (boundary - (KINDS.length - 1) / 2) * colW;
    ctx.beginPath();
    ctx.moveTo(x, y0 - lh * 0.55);
    ctx.lineTo(x, y0 + (rows - 0.45) * lh);
    ctx.stroke();
  }
  ctx.restore();
  const S = cell * 16, ox = x0 + (w - S) / 2, oy = (H - S) / 2;
  const kind = KINDS[t.pick.col], preset = PRESETS[kind][t.pick.row];
  const nc = kind === 'kit' ? preset.n : home.length, off = (16 - nc) / 2;
  drawLabels(ox, oy + S, cell, nc, off, kind !== 'kit');
}
export function drawLabels(ox, bottom, cell, nc, off, roots) {
  const now = performance.now(), dt = Math.min(50, now - lastKeyFrame);
  lastKeyFrame = now;
  home.forEach((hk, k) => {
    const held = k < nc && !!state.held[hk.code];
    const alpha = keyFades.get(hk.code) || 0;
    keyFades.set(hk.code, held ? Math.min(1, alpha + dt / 60) : Math.max(0, alpha - dt / 160));
  });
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
    const activeAlpha = state.mode === 2 ? 1 : INACTIVE_ALPHA;
    // Kits expose fewer voices, but keep the whole keyboard visible as a quiet map.
    const labelCount = home.length, labelOff = (16 - labelCount) / 2;
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = CIRCLE;
    ctx.beginPath();
    ctx.roundRect(ox + labelOff * cell, y - cell * 0.38, labelCount * cell, cell * 0.76, cell * 0.38);
    ctx.fill();
    ctx.restore();
    home.forEach((hk, k) => {
      const active = k < nc;
      const labelX = ox + (labelOff + k + 0.5) * cell;
      const x = labelX;
      ctx.globalAlpha = active ? activeAlpha : activeAlpha * 0.28;
      if (active && keyFades.get(hk.code) > 0) {
        ctx.globalAlpha = activeAlpha * keyFades.get(hk.code);
        dot(x, y, cell * 0.32, CIRCLE);
        ctx.globalAlpha = activeAlpha;
      }
      ctx.fillStyle = active ? LABEL_COLOR : '#817b70';
      ctx.fillText(hk.label, x, y);
    });
    ctx.globalAlpha = 1;
  }
}
