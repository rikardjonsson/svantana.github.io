import { SCALE } from './config.js';

let ac = null, bus = null, analyser = null, gain = 1;
const meterBuf = new Float32Array(1024);
export const meter = { level: 0 };

export function setGain(v) {
  gain = v;
  if (bus) bus.gain.value = v;
}

export function audio() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    bus = ac.createGain();
    bus.gain.value = gain;
    analyser = ac.createAnalyser();
    analyser.fftSize = 1024;
    bus.connect(analyser);
    analyser.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
// Each track plays into its own analyser, which feeds the main bus
export function trackIn(tr) {
  if (!tr.an) {
    tr.an = audio().createAnalyser();
    tr.an.fftSize = 512;
    tr.an.connect(bus);
    tr.buf = new Float32Array(512);
  }
  return tr.an;
}
export function meterOf(an, buf, prev, dt) {
  an.getFloatTimeDomainData(buf);
  let pk = 0;
  for (let i = 0; i < buf.length; i++) pk = Math.max(pk, Math.abs(buf[i]));
  const lv = Math.max(0, Math.min(1, (20 * Math.log10(pk || 1e-5) + 48) / 48));
  return Math.max(lv, prev - dt * 1.5);
}
export function freqOf(deg) {
  const o = Math.floor(deg / 7), i = ((deg % 7) + 7) % 7;
  return 440 * Math.pow(2, (60 + 12 * o + SCALE[i] - 69) / 12);
}
const voices = new Set();
export function killVoice(h) {
  if (h.once) return;
  const t = audio().currentTime;
  h.g.gain.cancelScheduledValues(t);
  h.g.gain.setValueAtTime(h.g.gain.value, t);
  h.g.gain.linearRampToValueAtTime(0, t + 0.03);
  for (const o of h.oscs) o.stop(t + 0.05);
}
export function allOff() {
  for (const h of voices) killVoice(h);
  voices.clear();
}
export function drum(a, t, deg, s, tr) {
  const p = s.p, d = s.d;
  const out = a.createGain();
  out.gain.value = 0.35;
  out.connect(trackIn(tr));
  const osc = (f0, f1, dec, type) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0 * p, t);
    o.frequency.exponentialRampToValueAtTime(f1 * p, t + dec * d);
    g.gain.setValueAtTime(1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dec * d);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dec * d + 0.05);
  };
  const noise = (hp, dec, level) => {
    const len = Math.ceil(a.sampleRate * dec * d), buf = a.createBuffer(1, len, a.sampleRate);
    const ch = buf.getChannelData(0);
    for (let j = 0; j < len; j++) ch[j] = Math.random() * 2 - 1;
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = buf;
    f.type = 'highpass';
    f.frequency.value = hp;
    g.gain.setValueAtTime(level || 1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dec * d);
    src.connect(f).connect(g).connect(out);
    src.start(t);
  };
  switch (Math.max(0, Math.min(8, deg))) {
    case 0: osc(150, 45, 0.4); break;                          // kick
    case 1: osc(220, 120, 0.15, 'triangle'); noise(1500, 0.18); break; // snare
    case 2: noise(1000, 0.25, 0.9); break;                     // clap
    case 3: noise(7000, 0.05); break;                          // closed hat
    case 4: noise(7000, 0.3); break;                           // open hat
    case 5: osc(160, 90, 0.3); break;                          // low tom
    case 6: osc(220, 130, 0.25); break;                        // mid tom
    case 7: osc(320, 200, 0.2); break;                         // high tom
    default: osc(900, 800, 0.1, 'square');                     // rim
  }
}
export function tone(deg, dur, tr) {
  const a = audio(), now = a.currentTime, s = tr.sound;
  if (s.kind === 'kit') { drum(a, now, deg, s, tr); return { once: true, deg }; }
  if (s.kind === 'mono' && tr.voice) killVoice(tr.voice);
  const g = a.createGain(), f = a.createBiquadFilter(), peak = 0.18 / (s.det ? 1.6 : 1);
  f.type = 'lowpass';
  f.frequency.value = s.lp || 20000;
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(peak, now + s.a);
  g.connect(f).connect(trackIn(tr));
  const oscs = (s.det ? [-s.det, s.det] : [0]).map(c => {
    const o = a.createOscillator();
    o.type = s.wave;
    o.frequency.value = freqOf(deg);
    o.detune.value = c;
    o.connect(g);
    o.start(now);
    return o;
  });
  const h = { oscs, g, deg, peak, r: s.r };
  if (s.kind === 'mono') tr.voice = h;
  if (dur) {
    release(h, now + dur);
    voices.add(h);
    oscs[0].onended = () => voices.delete(h);
  }
  return h;
}
export function release(h, at) {
  if (h.once) return;
  const t = at || audio().currentTime;
  h.g.gain.setValueAtTime(at ? h.peak : h.g.gain.value, t);
  h.g.gain.linearRampToValueAtTime(0, t + h.r);
  for (const o of h.oscs) o.stop(t + h.r + 0.02);
}
// Play a preset on a hidden track, so sounds can be previewed without assigning them
const preview = { sound: null, voice: null };
export function audition(sound, deg) {
  preview.sound = sound;
  return tone(deg, 0, preview);
}
export function updateMeters(tracks, dt) {
  if (analyser) {
    analyser.getFloatTimeDomainData(meterBuf);
    let pk = 0;
    for (let i = 0; i < meterBuf.length; i++) pk = Math.max(pk, Math.abs(meterBuf[i]));
    const lv = Math.max(0, Math.min(1, (20 * Math.log10(pk || 1e-5) + 48) / 48));
    meter.level = Math.max(lv, meter.level - dt * 1.5);
  }
  for (const t of tracks) if (t.an) t.level = meterOf(t.an, t.buf, t.level || 0, dt);
}
