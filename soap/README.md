SOAP - FOCUS - FOCAL
a music sequencer web app. 

the backend is c++/wasm. 

the gui is simple but stylish views of patterns and sound control widgets. 

very decluttered style but animating between views and subviews. 

minimal mouse interaction, qwerty keyboard control mainly. 

mostly 2d but some simple "fake depth" effects used sparingly. 
vector graphics. 
fixed window view, no scrolling.

in /soap/, 
make a html music sequencer app. 
a full screen canvas with a 16x16 circles, centered on the screen, scrolling has no effect. 
time goes from top to bottom, pitch from left to right. 
a note fills one or more circles, including the space inbetween.
only three colors: background - yellow, circles - off-white, notes - red
no other visual elements
space bar toggles play/pause
current play position is marked by lighter circles on that row
the keys asdfghjkl play the notes in a diatonic scale, these notes are centered horizontally
note recording is snapped to nearest 16th note, both onset and length
all playing is recorded to a note buffer tentavely, like in ableton's capture. these notes are shown with half opacity
holding down a meta button (command, control, option or shift) shows an overlay of what each key combo does:
meta + K: write captured notes
meta + R: toggle record
meta + arrow up/down: change bpm
meta + arrow left/right: transpose octave
meta + G: open the Genie pattern generator; move the mouse/trackpad to set density/complexity, space plays/pauses, z/x shifts octave, enter keeps, esc/backspace discards

the sound is a simple sinewave, for now

## audio engine

sequencing and dsp run in a c++/wasm engine (`soap/cpp/SoapEngine.*`) inside an
audio worklet. each track is an audioVM processor (`../audioVM`) loaded with a
preset patch from `presets/` (compiled to `engine/presets/*.json`).

rebuild after changing engine or preset sources:

    ./soap/scripts/build-presets.py
    ./soap/scripts/build-wasm.sh

tests (native, no browser; adapted from ../audioVM/scripts/test-presets.sh —
sequencer unit test first, then every preset compiled fresh and rendered
through the engine):

    ./soap/scripts/test-presets.sh



## Global modulation

Press **W** to open four shared modulation sources. Press **W** again or **Esc** to return.
Number keys still select tracks, including **0** for Master. Space toggles playback.

| Where | Keys | Action |
| --- | --- | --- |
| W | ← / → | Select a source |
| W | ↑ / ↓ | Change waveform |
| W | Cmd + ↑ / ↓ | Change speed |
| Instrument, hold C | ← / → | Select a target control |
| Instrument, hold C | ↑ / ↓ | Adjust its manual value |
| Instrument, hold C | Cmd + ← / → | Choose a source |
| Instrument, hold C | Cmd + ↑ / ↓ | Adjust modulation in five percentage point steps |
| Instrument, hold C | Cmd + Backspace | Remove routing and restore the manual value |

Hold **C first**, then add **Cmd**. Ctrl or Alt also work in place of Cmd.
With Steps or Rate focused, press Esc first to return to the instrument controls.
Mouse movement while holding C still edits the manual controls.

Try a sine wave on a filter cutoff. Start playback, select the cutoff, then
hold C and Cmd and press ↑ ten times. The lower half of the range is now active.
At 100% the source sweeps the entire range. Keep pressing ↑ to lift the lower
limit while the top stays fixed. The percentage shows the width of the range.
At the upper end, 0% holds the maximum value. Use Cmd + Backspace while holding C to unlink.

Each target takes one source. Editing a shared source affects every linked target.
Changing patches clears that track's links. Durations are shown in bars of four beats,
except for the envelope, which shows decay time in seconds and responds to global note starts.
