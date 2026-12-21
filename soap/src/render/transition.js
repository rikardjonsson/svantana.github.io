export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let selected, start, from, shares = [];

// Distribute the space left after each track gets its compact width.
// A new selection starts from the last painted frame, even mid-transition.
export function expansion(tracks, current, now, travel) {
  const target = tracks[current];
  if (selected !== target || shares.length !== tracks.length) {
    from = shares.length === tracks.length ? shares.slice() : null;
    start = now;
    selected = target;
  }
  const elapsed = now - start;
  if (elapsed >= 240 || reducedMotion.matches || travel <= 0) from = null;
  let remaining = 0;
  if (from) {
    // Damped spring with a first peak at 150 ms. Limit overshoot on wide screens.
    const phase = Math.PI * elapsed / 150;
    const decay = 1.65;
    remaining = Math.exp(-decay * phase) * (Math.cos(phase) + decay * Math.sin(phase));
    if (remaining < 0) remaining = 4 * Math.tanh(remaining * travel / 4) / travel;
  }
  shares.length = tracks.length;
  for (let i = 0; i < tracks.length; i++) {
    shares[i] = (from ? from[i] * remaining : 0) + (i === current ? 1 - remaining : 0);
  }
  return shares;
}
