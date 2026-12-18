import { CIRCLE, LABEL_COLOR, RED, FONT, GENIE_STEPS } from '../config.js';
import { state } from '../state.js';
import { ctx } from './canvas.js';

export function drawGenie(t) {
  const g = state.genie;
  if (!g) return;
  const W = innerWidth, H = innerHeight;
  const size = Math.min(W * 0.54, H * 0.58);
  const left = (W - size) / 2, top = (H - size) / 2;
  const step = size / GENIE_STEPS;
  const fs = Math.max(11, Math.min(18, size * 0.034));
  const px = left + ((g.qd * (GENIE_STEPS - 1) + 0.5) / GENIE_STEPS) * size;
  const py = top + (1 - (g.qc * (GENIE_STEPS - 1) + 0.5) / GENIE_STEPS) * size;

  ctx.save();
  // keep the overlay highly transparent so the generated pattern stays visible underneath
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = t.color;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // 16 by 16 grid of dots, matching the sequencer's own grid
  ctx.fillStyle = CIRCLE;
  ctx.globalAlpha = 0.24;
  const dr = Math.max(1, step * 0.075);
  for (let y = 0; y < GENIE_STEPS; y++) {
    for (let x = 0; x < GENIE_STEPS; x++) {
      ctx.beginPath();
      ctx.arc(left + (x + 0.5) * step, top + (y + 0.5) * step, dr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = CIRCLE;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = Math.max(1, size * 0.0035);
  ctx.beginPath();
  ctx.roundRect(left, top, size, size, Math.max(2, size * 0.018));
  ctx.stroke();

  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(left, py);
  ctx.lineTo(left + size, py);
  ctx.moveTo(px, top);
  ctx.lineTo(px, top + size);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const dotR = Math.max(3.5, step * 0.32);
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.arc(px, py, dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = CIRCLE;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = Math.max(1, dotR * 0.16);
  ctx.beginPath();
  ctx.arc(px, py, dotR * 1.55, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // a halo in the track colour keeps the labels readable over the transparent pattern
  const label = (s, x, y) => {
    ctx.strokeStyle = t.color;
    ctx.lineWidth = Math.max(3, fs * 0.6);
    ctx.strokeText(s, x, y);
    ctx.fillStyle = LABEL_COLOR;
    ctx.fillText(s, x, y);
  };

  ctx.font = 'bold ' + Math.max(13, fs * 1.35) + 'px ' + FONT;
  label('GENIE', W / 2, top - fs * 2.8);
  ctx.font = fs + 'px ' + FONT;
  label(t.sound.name, W / 2, top - fs * 1.35);

  ctx.save();
  ctx.translate(left - fs * 2, top + size / 2);
  ctx.rotate(-Math.PI / 2);
  label('COMPLEXITY ' + Math.round(g.qc * 100) + '%', 0, 0);
  ctx.restore();
  ctx.restore();
}
