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


