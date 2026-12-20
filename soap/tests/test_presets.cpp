// Loads soap preset JSON, triggers notes, and checks the engine produces
// audio without errors. Two modes:
//   test_presets PRESETS_DIR                  all known presets, ok/FAIL lines
//   test_presets PRESET_JSON KIND DEG         single preset, prints
//                                             "peak \t rtPpm \t idlePpm"
// The single-preset mode is what scripts/test-presets.sh drives (adapted
// from audioVM/scripts/test-presets.sh); KIND is Soap::Kind (1 mono, 2 poly,
// 3 kit) and DEG the scale degree / pad index to trigger.
//
// RT/idle measurement follows audioVM's TestPresets: render 30 s of audio
// and express the processing time relative to a fixed 44.1 kHz reference
// (ppm = 1e6 * processingTime / referenceSeconds), so numbers are
// comparable between runs. RT retriggers the note every 0.1 s; idle uses a
// fresh engine with no notes at all. Blocks are the engine's 128 frames
// (audioVM's own harness uses 32).

#include "SoapEngine.h"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

namespace {

constexpr int kSampleRate = 48000;
constexpr int kBlockSize = 128;
constexpr int kRenderSeconds = 30;
constexpr double kReferenceSampleRate = 44100.0;
constexpr int kRetriggerFrames = 4800; // every 0.1 s at 48 kHz

std::string readFile(const std::string& path) {
    std::ifstream in(path);
    std::ostringstream ss;
    ss << in.rdbuf();
    return ss.str();
}

struct Result {
    bool loaded = false;
    bool finite = true;
    float peak = 0.f;
    double rtPpm = 0.0;
    double idlePpm = 0.0;
};

double toPpm(std::chrono::duration<double> t, int totalFrames) {
    const double referenceSeconds = static_cast<double>(totalFrames) / kReferenceSampleRate;
    return 1e6 * t.count() / referenceSeconds;
}

Result renderMeasured(int kind, int deg, const std::string& json) {
    Result result;
    const int totalFrames = kSampleRate * kRenderSeconds;
    const int blocks = (totalFrames + kBlockSize - 1) / kBlockSize;
    std::vector<float> buf(2 * kBlockSize);

    { // RT pass: note retriggered every 0.1 s.
        Soap::Engine eng;
        eng.setup(static_cast<float>(kSampleRate), kBlockSize);
        if (!eng.setTrackSound(1, kind, json)) return result;
        result.loaded = true;
        eng.noteOn(1, deg, 100);
        std::chrono::duration<double> processingTime{};
        int frames = 0;
        for (int b = 0; b < blocks; b++) {
            const auto start = std::chrono::steady_clock::now();
            eng.process(buf.data(), kBlockSize);
            processingTime += std::chrono::steady_clock::now() - start;
            frames += kBlockSize;
            for (float v : buf) {
                if (!std::isfinite(v)) result.finite = false;
                result.peak = std::max(result.peak, std::fabs(v));
            }
            if (frames % kRetriggerFrames < kBlockSize) {
                eng.noteOff(1, deg);
                eng.noteOn(1, deg, 100);
            }
        }
        result.rtPpm = toPpm(processingTime, totalFrames);
    }
    { // Idle pass: fresh engine, no notes, no transport.
        Soap::Engine eng;
        eng.setup(static_cast<float>(kSampleRate), kBlockSize);
        if (!eng.setTrackSound(1, kind, json)) { result.loaded = false; return result; }
        std::chrono::duration<double> processingTime{};
        for (int b = 0; b < blocks; b++) {
            const auto start = std::chrono::steady_clock::now();
            eng.process(buf.data(), kBlockSize);
            processingTime += std::chrono::steady_clock::now() - start;
        }
        result.idlePpm = toPpm(processingTime, totalFrames);
    }
    return result;
}

} // namespace

int main(int argc, char** argv) {
    if (argc < 2) { printf("usage: test_presets PRESETS_DIR | PRESET_JSON KIND DEG\n"); return 2; }
    if (argc >= 4) {
        std::string json = readFile(argv[1]);
        if (json.empty()) { fprintf(stderr, "missing/empty preset JSON: %s\n", argv[1]); return 1; }
        Result r = renderMeasured(std::atoi(argv[2]), std::atoi(argv[3]), json);
        if (!r.loaded) { fprintf(stderr, "load failed\n"); return 1; }
        if (!r.finite) { fprintf(stderr, "produced a non-finite output sample\n"); return 1; }
        if (r.peak <= 0.005f) { fprintf(stderr, "silent (peak %g)\n", r.peak); return 1; }
        printf("%.4f\t%.0f\t%.0f\n", r.peak, r.rtPpm, r.idlePpm);
        return 0;
    }
    const std::string dir = argv[1];
    struct Case { const char* id; int kind; int deg; };
    const Case cases[] = {
        {"mono-sine", Soap::KindMono, 0}, {"mono-saw", Soap::KindMono, 2},
        {"mono-square", Soap::KindMono, 4}, {"mono-triangle", Soap::KindMono, 7},
        {"poly-pad", Soap::KindPoly, 0}, {"poly-strings", Soap::KindPoly, 4},
        {"poly-organ", Soap::KindPoly, 2}, {"poly-keys", Soap::KindPoly, 7},
        {"kit-808", Soap::KindKit, 0}, {"kit-acoustic", Soap::KindKit, 1},
        {"kit-lofi", Soap::KindKit, 3},
    };
    int failures = 0;
    for (const auto& c : cases) {
        std::string json = readFile(dir + "/" + c.id + ".json");
        if (json.empty()) { printf("FAIL: %s missing/empty\n", c.id); failures++; continue; }
        Result r = renderMeasured(c.kind, c.deg, json);
        if (!r.loaded) { printf("FAIL: %s load failed\n", c.id); failures++; continue; }
        if (!r.finite) { printf("FAIL: %s non-finite output\n", c.id); failures++; continue; }
        if (r.peak <= 0.005f) { printf("FAIL: %s silent (peak %g)\n", c.id, r.peak); failures++; }
        else printf("ok: %s peak %.3f rt %.0f idle %.0f\n", c.id, r.peak, r.rtPpm, r.idlePpm);
    }
    if (failures) { printf("%d FAILURES\n", failures); return 1; }
    printf("all presets sound\n");
    return 0;
}
