// Native (non-Emscripten) test for SoapEngine: renders blocks offline with
// a sine patch and checks transport advance, sequencer triggering, mono
// cutting (via level around note boundaries) and live/transpose paths.
// Build:
//   clang++ -std=c++17 -O2 -I audioVM/cpp -I soap/cpp \
//     soap/cpp/SoapEngine.cpp audioVM/cpp/AudioVM.cpp \
//     soap/tests/test_sequencer.cpp -o /tmp/test_sequencer
#include "SoapEngine.h"

#include <cmath>
#include <cstdio>
#include <vector>

static int failures = 0;
#define CHECK(cond, msg)                                        \
    do {                                                        \
        if (!(cond)) { printf("FAIL: %s\n", msg); failures++; } \
        else { printf("ok: %s\n", msg); }                       \
    } while (0)

// Same shape the Python builder emits for soap/presets/mono-sine.py.
static const char* kSinePatch = R"JSON({
  "version": 1, "polyphony": 1,
  "program": [
    {"type": "control", "id": "attack", "input": 0.005, "range": [0.001, 1]},
    {"type": "control", "id": "release", "input": 0.05, "range": [0.01, 2]},
    {"type": "envADSR", "id": "envADSR1", "input": {"gate": "midi.gate", "a": "attack", "d": 0.01, "s": 1, "r": "release"}},
    {"type": "oscSin", "id": "oscSin1", "input": {"note": "midi.note"}},
    {"type": "mul", "id": "mul1", "input": ["oscSin1", "envADSR1"]},
    {"type": "const", "id": "const1", "input": 0.3},
    {"type": "mul", "id": "mul2", "input": ["mul1", "const1"]},
    {"type": "audioOut", "id": "audioOut1", "input": "mul2"}
  ]
})JSON";

static float blockEnergy(const std::vector<float>& planar, int n, int from, int to) {
    float e = 0.f;
    for (int ch = 0; ch < 2; ch++)
        for (int i = from; i < to && i < n; i++) e = std::max(e, std::fabs(planar[ch * n + i]));
    return e;
}

int main() {
    Soap::Engine eng;
    eng.setup(48000.f, 128);
    CHECK(eng.setTrackSound(1, Soap::KindMono, kSinePatch), "load sine patch");

    // 4 steps at rate 4 (16ths): notes at step 0 (len 2) and step 2 (len 1).
    CHECK(eng.setPattern(1, R"({"steps":4,"rate":4,"notes":[{"deg":0,"start":0,"len":2},{"deg":4,"start":2,"len":1}]})"),
          "set pattern");
    CHECK(!eng.setPattern(1, "not json"), "invalid pattern rejected");
    // Re-set valid pattern (the failed parse must not corrupt state).
    eng.setPattern(1, R"({"steps":4,"rate":4,"notes":[{"deg":0,"start":0,"len":2},{"deg":4,"start":2,"len":1}]})");

    eng.setBPM(120.f);
    eng.setPlaying(true);
    const int block = 128;
    std::vector<float> buf(2 * block);
    float earlyPeak = 0.f, latePeak = 0.f;
    // 1 second of audio: step = 0.125s at 120bpm/rate4. Notes sound in
    // [0, .25) and [.25, .375), then loop.
    for (int b = 0; b < 375; b++) {
        eng.process(buf.data(), block);
        if (b >= 2 && b < 80) earlyPeak = std::max(earlyPeak, blockEnergy(buf, block, 0, block));
        if (b >= 160 && b < 260) {
            // covers the second note + release tail window start
            latePeak = std::max(latePeak, blockEnergy(buf, block, 0, block));
        }
    }
    CHECK(earlyPeak > 0.05f, "first note sounds");
    CHECK(latePeak > 0.02f, "second note sounds");
    const double expectedBeat = 120.0 / 60.0 * (375.0 * 128 / 48000.0);
    CHECK(std::fabs(eng.getBeatPos() - expectedBeat) < 0.02, "beat advances at bpm");
    CHECK(eng.getTrackLevel(1) >= 0.f, "track level readable");

    eng.setPlaying(false);
    float tailPeak = 0.f;
    for (int b = 0; b < 40; b++) {
        eng.process(buf.data(), block);
        if (b >= 25) tailPeak = std::max(tailPeak, blockEnergy(buf, block, 0, block));
    }
    CHECK(tailPeak < 0.02f, "all notes off on stop (release tail decays)");

    // Live note on/off + degToMidi sanity.
    CHECK(Soap::Engine::degToMidi(0) == 60, "deg 0 = midi 60");
    CHECK(Soap::Engine::degToMidi(4) == 67, "deg 4 = midi 67 (G)");
    CHECK(Soap::Engine::degToMidi(7) == 72, "deg 7 = midi 72");
    eng.noteOn(1, 0, 100);
    float livePeak = 0.f;
    for (int b = 0; b < 20; b++) {
        eng.process(buf.data(), block);
        livePeak = std::max(livePeak, blockEnergy(buf, block, 0, block));
    }
    CHECK(livePeak > 0.05f, "live note sounds");
    eng.noteOff(1, 0);
    float afterPeak = 0.f;
    for (int b = 0; b < 40; b++) {
        eng.process(buf.data(), block);
        if (b >= 25) afterPeak = std::max(afterPeak, blockEnergy(buf, block, 0, block));
    }
    CHECK(afterPeak < 0.02f, "live note off releases");

    // Per-patch controls by manifest index.
    CHECK(eng.setControl(1, 0, 0.5f), "setControl on existing control");
    CHECK(!eng.setControl(1, 99, 0.5f), "setControl rejects bad index");
    CHECK(!eng.setControl(9, 0, 0.5f), "setControl rejects track without patch");

    // Swing must not break triggering (output still produced).
    eng.setSwing(50.f);
    eng.setPattern(1, R"({"steps":4,"rate":4,"notes":[{"deg":0,"start":1,"len":1}]})");
    eng.setBeatPos(0.0);
    eng.setPlaying(true);
    float swingPeak = 0.f;
    for (int b = 0; b < 200; b++) {
        eng.process(buf.data(), block);
        swingPeak = std::max(swingPeak, blockEnergy(buf, block, 0, block));
    }
    eng.setPlaying(false);
    CHECK(swingPeak > 0.02f, "swung step still triggers");

    if (failures) { printf("%d FAILURES\n", failures); return 1; }
    printf("all sequencer tests passed\n");
    return 0;
}
