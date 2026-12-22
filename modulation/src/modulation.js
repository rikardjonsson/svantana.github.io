import { patchControls, engineSetControl } from './engine.js';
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

export function hasTarget() {
  const t = state.page;
  return state.ctrlOverlay && !state.genie && !t.picking && !!t.sound?.patch && state.patProp < 0;
}

export function modKey(e) {
  if (!hasTarget()) return false;
  const k = e.code;
  const x = Number(k === 'ArrowRight') - Number(k === 'ArrowLeft'),
    y = Number(k === 'ArrowUp') - Number(k === 'ArrowDown');
  if (!x && !y && !(bank.amountMode && k === 'Backspace')) return bank.amountMode;
  const t = state.page;
  const list = patchControls(t.sound.patch);
  if (!list?.length || !t.ctrls) return true;
  t.links ??= {};
  if (!bank.amountMode) t.ctrlSel = (t.ctrlSel + x + list.length) % list.length;
  const c = list[t.ctrlSel],
    link = t.links[c.name];
  if (bank.amountMode) {
    if (x) {
      bank.selected = (bank.selected + bank.sources.length + x) % bank.sources.length;
      if (link) link[0] = bank.selected;
    } else {
      const depth =
        k === 'Backspace' ? 0 : Math.min(2, Math.max(0, Math.round((link?.[1] ?? 0) * 20) + y) / 20);
      if (depth) t.links[c.name] = [link?.[0] ?? bank.selected, depth];
      else if (link) {
        delete t.links[c.name];
        engineSetControl(state.cur, c.index, t.ctrls[c.name]);
      }
    }
    bank.dirty = true;
  } else if (y) {
    const [lo, hi] = c.range;
    const value = Math.max(lo, Math.min(hi, t.ctrls[c.name] + (hi - lo) * y * 0.02));
    t.ctrls[c.name] = value;
    engineSetControl(state.cur, c.index, value);
  }
  return true;
}
