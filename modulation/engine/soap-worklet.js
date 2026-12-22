import {actual,modValue,modRange,sample,periods} from './mod.js';
import createSoapEngine from './soap.js';

class SoapProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.engine = 0;
    this.signals = new Float32Array(4);
    this.patterns = new Map();

    this.hit = false;
    this.wasm = null;
    this.wasmReady = null;
    this.outputPointer = 0;
    this.heap = null;
    this.blockSize = 128;
    this.lastStatsTime = 0;
    this.cpuBusy = 0;
    this.cpuAudio = 0;
    this.now = typeof globalThis.performance?.now === 'function'
      ? () => globalThis.performance.now() : () => Date.now();
    this.port.onmessage = event => this.handleMessage(event.data);
    this.port.postMessage({ type: 'status', message: 'Soap worklet ready' });
  }

  writeString(text) {
    // TextEncoder is not available in every AudioWorklet global scope.
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
      let cp = text.codePointAt(i);
      if (cp > 0xffff) i++;
      if (cp <= 0x7f) bytes.push(cp);
      else if (cp <= 0x7ff) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      else if (cp <= 0xffff) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
    bytes.push(0);
    const pointer = this.wasm._malloc(bytes.length);
    this.wasm.HEAPU8.set(bytes, pointer);
    return pointer;
  }

  readString(pointer) {
    let end = pointer;
    while (this.wasm.HEAPU8[end]) ++end;
    const bytes = this.wasm.HEAPU8.subarray(pointer, end);
    if (typeof TextDecoder === 'function') return new TextDecoder().decode(bytes);
    let text = '';
    for (let i = 0; i < bytes.length;) {
      const b = bytes[i++];
      if (b < 0x80) text += String.fromCharCode(b);
      else if ((b & 0xe0) === 0xc0) text += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
      else if ((b & 0xf0) === 0xe0) text += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
      else text += '\ufffd';
    }
    return text;
  }

  callString(fn, ...args) {
    const pointers = [];
    const converted = args.map(a => {
      if (typeof a !== 'string') return a;
      const p = this.writeString(a);
      pointers.push(p);
      return p;
    });
    const result = fn(...converted);
    pointers.forEach(p => this.wasm._free(p));
    return result;
  }

  async handleMessage(message) {
    const w = this.wasm;
    try {
      if (message.type === 'load') {
        if (!this.wasmReady) {
          this.wasmReady = createSoapEngine({
            wasmBinary: message.wasmBinary,
            locateFile: path => path,
          });
        }
        this.wasm = await this.wasmReady;
        if (this.engine) this.wasm._soap_destroy(this.engine);
        this.engine = this.wasm._soap_create();
        this.wasm._soap_setup(this.engine, sampleRate, this.blockSize);
        this.outputPointer = this.wasm._malloc(this.blockSize * 2 * 4);
        this.heap = new Float32Array(this.wasm.HEAPU8.buffer);
        this.port.postMessage({ type: 'ready' });
      } else if (!this.engine) {
        return;
      } else if (message.type === 'mod') {
        this.mod = message;
        for (const c of message.routes) {
          c.window = modRange(c.depth);
        }
      } else if (message.type === 'sound') {
        this.callString((eng, track, kind, json) => w._soap_set_track_sound(eng, track, kind, json),
          this.engine, message.track, message.kind, message.json || '');
        this.checkError();
      } else if (message.type === 'pattern') {
        const p = JSON.parse(message.json);
        this.patterns.set(message.track, { steps: p.steps, rate: p.rate, hits: new Set(p.notes.map(n => n.start)) });
        this.callString((eng, track, json) => w._soap_set_pattern(eng, track, json),
          this.engine, message.track, message.json);
        this.checkError();
      } else if (message.type === 'trackCount') {
        for (const track of this.patterns.keys()) {
          if (track >= message.count) this.patterns.delete(track);
        }
        w._soap_set_track_count(this.engine, message.count);
      } else if (message.type === 'control') {
        w._soap_set_control(this.engine, message.track, message.index, message.value);
      } else if (message.type === 'mix') {
        w._soap_set_track_mix(this.engine, message.track, message.gain, message.pan || 0, message.mute ? 1 : 0);
      } else if (message.type === 'transport') {
        if (message.play === false || Number.isFinite(message.beatPos)) {
          for (const p of this.patterns.values()) p.lastStep = undefined;
        }
        if (typeof message.play === 'boolean') this.playing = message.play;
        if (Number.isFinite(message.bpm)) w._soap_set_bpm(this.engine, message.bpm);
        if (Number.isFinite(message.swing)) w._soap_set_swing(this.engine, message.swing);
        if (typeof message.play === 'boolean') w._soap_set_playing(this.engine, message.play ? 1 : 0);
        if (Number.isFinite(message.beatPos)) w._soap_set_beat_pos(this.engine, message.beatPos);
      } else if (message.type === 'noteOn') {
        this.hit = true;
        w._soap_note_on(this.engine, message.track, message.deg, message.velocity || 100);
      } else if (message.type === 'noteOff') {
        w._soap_note_off(this.engine, message.track, message.deg);
      } else if (message.type === 'allOff') {
        w._soap_all_notes_off(this.engine);
      } else if (message.type === 'gain') {
        w._soap_set_master_gain(this.engine, message.value);
      }
    } catch (cause) {
      this.port.postMessage({ type: 'error', message: cause.message || String(cause) });
    }
  }

  checkError() {
    const text = this.readString(this.wasm._soap_get_last_error());
    if (text) this.port.postMessage({ type: 'error', message: text });
  }

  modulate(frames) {
    const w = this.wasm,
      e = this.engine,
      beat = w._soap_get_beat_pos(e);
    let hit = this.hit;
    this.hit = false;
    if (this.playing)
      for (const p of this.patterns.values()) {
        const step = Math.floor(beat * p.rate);
        if (p.lastStep !== step && p.hits.has(step % p.steps)) hit = true;
        p.lastStep = step;
      }
    for (let i = 0; i < 4; i++) {
      const s = this.mod.sources[i],
        period = periods[s.speed];
      if (s.type === 6) {
        this.signals[i] = hit
          ? 1
          : Math.max(0, this.signals[i]) * Math.exp(((-frames / sampleRate) * 6) / period);
      } else this.signals[i] = sample(s.type, beat / period, i);
    }
    for (const c of this.mod.routes) {
      const next = modValue(c.window, this.signals[c.source], this.mod.sources[c.source].type);
      c.value = (c.value ?? next) * 0.78 + next * 0.22;
      w._soap_set_control(e, c.track, c.index, actual(c, c.value));
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!this.engine || !this.wasm) {
      output.forEach(ch => ch.fill(0));
      return true;
    }
    const frames = output[0].length;
    const start = this.now();
    if (this.heap.buffer !== this.wasm.HEAPU8.buffer) {
      this.heap = new Float32Array(this.wasm.HEAPU8.buffer);
    }
    if (this.mod) this.modulate(frames);
    this.wasm._soap_process(this.engine, this.outputPointer, frames);
    const heap = this.heap;
    const base = this.outputPointer >> 2;
    for (let ch = 0; ch < output.length; ch++) {
      const off = base + ch * frames;
      output[ch].set(heap.subarray(off, off + frames));
    }
    this.cpuBusy += Math.max(0, this.now() - start);
    this.cpuAudio += frames * 1000 / sampleRate;
    if (currentTime - this.lastStatsTime >= 1 / 60) {
      const levels = [];
      for (let i = 0; i < 33; i++) levels.push(this.wasm._soap_get_track_level(this.engine, i));
      this.port.postMessage({
        type: 'stats', signals: this.signals, playing: this.playing,
        beatPos: this.wasm._soap_get_beat_pos(this.engine),
        bpm: this._bpm ?? null,
        activeVoices: this.wasm._soap_get_active_voices(this.engine),
        cpu: this.cpuAudio > 0 ? 100 * this.cpuBusy / this.cpuAudio : 0,
        levels,
        masterLevel: this.wasm._soap_get_master_level(this.engine),
      });
      this.cpuBusy = 0;
      this.cpuAudio = 0;
      this.lastStatsTime = currentTime;
    }
    return true;
  }
}

registerProcessor('soap-processor', SoapProcessor);
