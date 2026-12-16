import { MIDDLE, DEFAULT_LABEL } from './config.js';

export const home = MIDDLE.slice(0, 11).map(code => ({ code, label: DEFAULT_LABEL[code] || code[3] }));

export function setKey(code, label) {
  let k = home.find(x => x.code === code);
  if (!k) {
    k = { code };
    home.push(k);
    home.sort((a, b) => MIDDLE.indexOf(a.code) - MIDDLE.indexOf(b.code));
  }
  k.label = label;
}

export function initKeyboard() {
  if (navigator.keyboard && navigator.keyboard.getLayoutMap) {
    navigator.keyboard.getLayoutMap().then(m => {
      for (const c of MIDDLE) {
        const v = m.get(c);
        // on ISO keyboards the middle row has one more key, which has the Backslash code
        if (v && (c !== 'Backslash' || m.has('IntlBackslash'))) setKey(c, v.toUpperCase());
      }
    }).catch(() => {});
  }
}
