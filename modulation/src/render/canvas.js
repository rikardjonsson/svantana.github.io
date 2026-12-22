export const cv = document.getElementById('c');
export const ctx = cv.getContext('2d');
export const view = { dpr: 1 };

export function resize() {
  view.dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(innerWidth * view.dpr);
  cv.height = Math.round(innerHeight * view.dpr);
}
