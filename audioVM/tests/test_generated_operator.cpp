#include "GeneratedGain.h"

#include <cmath>
#include <iostream>

int main() {
    GeneratedGain patch;
    float source[] = {1.f, -2.f, 3.5f, 0.f};
    float gain = 0.25f;
    float result[4]{};
    AudioVM::Buffer inputs[] = {
        AudioVM::Buffer(source, 4),
        AudioVM::Buffer(&gain, 1),
    };
    AudioVM::Buffer outputs[] = {AudioVM::Buffer(result, 4)};
    patch.process(inputs, outputs, 4);

    // The graph's block-rate gain is promoted through toAudio, which starts at
    // the block-rate value rather than ramping up from zero.
    constexpr float expected[] = {0.25f, -0.5f, 0.875f, 0.f};
    for (int index = 0; index < 4; ++index) {
        if (std::fabs(result[index] - expected[index]) > 1e-6f) {
            std::cerr << "generated operator result mismatch at " << index << '\n';
            return 1;
        }
    }
    return 0;
}
