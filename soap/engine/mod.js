export const shapes = [
  'Sine',
  'Triangle',
  'Square',
  'Saw',
  'Noise',
  'Hold',
  'Envelope',
  'Ramp down',
  'Inverted sine',
  'Perlin'
];
// Keep the audio IDs stable while grouping related shapes in the picker.
const order = [0, 8, 1, 2, 3, 7, 4, 9, 5, 6];
export function stepShape(id, delta) {
  return order[(order.indexOf(id) + delta + order.length) % order.length];
}
export const periods = [16, 8, 4, 2, 1, 0.5, 0.25, 0.125];
export const labels = ['4', '2', '1', '1/2', '1/4', '1/8', '1/16', '1/32'];
export const clamp = (x) => Math.max(0, Math.min(1, x));
function random(i, seed) {
  let v = Math.imul(i + 1, 1597334677) ^ Math.imul(seed + 31, 3812015801);
  v = Math.imul(v ^ (v >>> 16), 2246822507);
  return (v ^ (v >>> 13)) / 2147483648;
}
export function sample(type, x, seed) {
  const p = x - Math.floor(x);
  switch (type) {
    case 0:
      return Math.sin(p * Math.PI * 2);
    case 1:
      return 1 - 4 * Math.abs(p - 0.5);
    case 2:
      return p < 0.5 ? 1 : -1;
    case 3:
      return 2 * p - 1;
    case 4: {
      const k = Math.floor(x * 12),
        f = x * 12 - k;
      return random(k, seed) + (random(k + 1, seed) - random(k, seed)) * f * f * (3 - 2 * f);
    }
    case 5:
      return random(Math.floor(x), seed);
    case 7:
      return 1 - 2 * p;
    case 8:
      return -Math.sin(p * Math.PI * 2);
    case 9: {
      // 1D gradient noise with a quintic fade across each lattice interval.
      const u = x * 4,
        k = Math.floor(u),
        f = u - k;
      const a = (random(k, seed) < 0 ? -1 : 1) * f;
      const b = (random(k + 1, seed) < 0 ? -1 : 1) * (f - 1);
      const fade = f * f * f * (f * (f * 6 - 15) + 10);
      return 2 * (a + (b - a) * fade);
    }
    default:
      return 0;
  }
}
export function norm(control, value) {
  const [lo, hi] = control.range;
  return clamp(
    control.name === 'cutoff' ? Math.log(value / lo) / Math.log(hi / lo) : (value - lo) / (hi - lo)
  );
}
export function actual(control, x) {
  const [lo, hi] = control.range;
  return control.name === 'cutoff' ? lo * (hi / lo) ** clamp(x) : lo + (hi - lo) * clamp(x);
}

// Grow from the bottom, then lift the lower bound while keeping the top fixed.
export function modRange(depth) {
  return { low: clamp(depth - 1), high: clamp(depth) };
}
export function modValue(range, signal, type) {
  const phase = type === 6 ? signal : (signal + 1) * 0.5;
  return range.low + (range.high - range.low) * clamp(phase);
}
