import { stepShape, periods } from '../engine/mod.js';
import { state } from './state.js';
export const bank = state.bank;

export function editSource(e) {
  const src = bank.sources[bank.selected];
  const x = Number(e.code === 'ArrowRight') - Number(e.code === 'ArrowLeft');
  const y = Number(e.code === 'ArrowUp') - Number(e.code === 'ArrowDown');
  if (x) bank.selected = (bank.selected + 4 + x) % 4;
  if (y) bank.dirty = true;
  if (y && bank.command) src.speed = Math.max(0, Math.min(periods.length - 1, src.speed + y));
  else if (y) src.type = stepShape(src.type, y);
}
