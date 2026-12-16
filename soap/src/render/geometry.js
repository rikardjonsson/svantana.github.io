import { home } from '../keyboard.js';

// Grid column of a note; kits are centered and use only as many columns as they have sounds
export function colOf(t, deg) {
  return t.sound && t.sound.kind === 'kit' ? deg + (16 - t.sound.n) / 2 : deg - 7 * t.oct - t.sh + (16 - home.length) / 2;
}
