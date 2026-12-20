# SOAP roadmap

Future features for the sequencer. The guiding constraints stay the same: keyboard-first,
minimal, full-screen, and immediately playable. New features should hide behind
existing modifier and arrow patterns rather than adding permanent UI chrome.

## Sequencing

- **Pattern chaining / song mode**: arrange patterns into sequences per track or as
  shared scenes, with optional global song position.
- **Undo / redo**: snapshot-based history covering notes, capture buffers, pattern
  properties, track changes, and Genie edits.
- **Pattern editing tools**: copy / paste / move a pattern, rotate or shift rows,
  reverse, clear, quantize, and scale note lengths.
- **Patterns longer than 16 steps**: paginate the 16-row grid to support 32, 64, or
  arbitrary step lengths while keeping the fixed visual grid.
- **Note expressions**: per-note velocity, gate length / legato, probability, and
  ratchets, editable with existing modifier + arrow gestures.
- **More meta tracks**: scale / root / quantizer, arpeggiator, chord, velocity,
  gate, and probability controllers alongside Transpose.
- **Track controls**: mute, solo, level, pan, per-track swing, track naming, and
  explicit color selection.
- **Quantized scene / pattern launches**: queue track or pattern changes to the next
  bar from the keyboard.

## Sound

- **Synth editor**: per-track page for waveform, detune, ADSR, filter cutoff /
  resonance, and LFO, controlled from the keyboard like other views.
- **Kit editor**: per-pad sound choice, tune, decay, level, and pan for drum tracks.
- **Effects**: per-track and master sends for filter, delay, reverb, chorus,
  distortion, and a master limiter.
- **Samples and audio**: load samples into kit pads, import loops or one-shots,
  and record from the microphone into a buffer.
- **Preset management**: more factory presets, user-saved presets, and quick A/B
  comparison while editing.
- **Polyphony controls**: voice stealing / polyphony limit per track and cleaner
  voice cleanup for long releases.

## Genie

- **Reroll and seed history**: keep a generated result, browse previous seeds, and
  lock one axis while exploring the other.
- **Constraints**: limit generated notes to a register, scale, or set of kit pieces.
- **Generator styles**: bassline, chord, euclidean rhythm, and call/response
  variations in addition to the current melodic and kit generators.
- **Generate into capture buffer**: preview a Genie result without replacing the
  current pattern until it is kept.

## Input and sync

- **Web MIDI**: note input and output, external clock sync, and MIDI learn for
  master properties and transport.
- **Keyboard configuration**: choose keyboard layout, remap note and modifier keys,
  and select scale / root independently of the current default.
- **Transport helpers**: count-in, metronome toggle, and optional note-input
  quantize.
- **Touch / pointer fallback**: optional grid tapping and property dragging for
  devices without a physical keyboard, without adding persistent UI.

## Persistence and sharing

- **Autosave**: keep the current session in `localStorage` or IndexedDB and restore
  it on reload.
- **Project files**: export / import JSON projects, including tracks, patterns,
  sounds, and master settings.
- **Shareable links**: encode a compact project in the URL for quick sharing.
- **Audio export**: offline render to WAV, with per-track stems.
- **MIDI export**: export patterns or songs as MIDI files.
- **Offline app**: service worker / PWA support so SOAP runs without a network.

## Audio engine and performance

- **Lookahead scheduler**: schedule events ahead on the `AudioContext` clock instead
  of stepping from `requestAnimationFrame`, for steadier timing and background tabs.
- **Sample-accurate swing and latency compensation**: schedule swung steps and
  account for output latency in metering and live input.
- **Voice pooling and cleanup**: reuse oscillators and gain nodes for kits and short
  notes to reduce garbage collection spikes.
- **Offline rendering path**: share the same scheduling code between live playback
  and WAV export.

## UI / UX and accessibility

- **Help overlay**: a keyboard cheat sheet listing every shortcut, including all
  modifier combinations and mode transitions.
- **Status feedback**: brief confirmation for capture kept / discarded, recording,
  Genie kept / dropped, erase, and undo.
- **Accessibility**: high-contrast / reduced-motion options and live-region
  announcements for mode, selected property, and transport state.
- **Small-screen layout**: keep the grid usable on narrow or short viewports with a
  condensed property/label layout.
- **Onboarding**: a short first-run hint showing play, record, and meta keys without
  blocking the sequencer.

## Quality

- **Unit tests**: cover pattern operations, erase, mono note cutting, transpose
  math, meta-track timing, and deterministic Genie output.
- **Browser smoke tests**: load the app, play / pause, enter notes, and exercise each
  mode headlessly.
- **Visual regression checks**: screenshot key states such as playhead, selection,
  meta overlay, picker, and Genie.
