#pragma once

#include "../Operator.h"
#include <algorithm>
#include <cmath>
#include <stdexcept>

using namespace AudioVM;

// Moog-style 4-pole lowpass ladder filter with an ADAA saturation stage.
class Ladder4 : public Operator {
public:
    enum In  { Input, FreqHz, Resonance, Reset, NumInputs };
    enum Out { Output, NumOutputs };
    std::string getName() { return "Ladder4"; }
    std::string getPortName(Port::Dir dir, int index) override {
        cStr i[]={"input","frequency","resonance","reset"};
        cStr o[]={"output"};
        return (dir==Port::In) ? i[index] : o[index];
    }
    Port::Rate getPortRate(Port::Dir dir, int index) override {
        // The signal input and output are sample-rate; frequency, resonance,
        // and reset are control-rate parameters.
        return (dir == Port::Out || (dir == Port::In && index == Input))
            ? Port::Full : Port::Block;
    }
    int getNumPorts(Port::Dir dir) override {
        return (dir == Port::Out) ? NumOutputs : NumInputs;
    }
    static const int MaxNumChannels = 2, Order = 4;
    int maxNumChannels() const override { return MaxNumChannels; }
    void configureOutputs(const std::vector<Buffer>& inputs, std::vector<Buffer>& outputs) override {
        if (inputs[Input].numChannels > maxNumChannels())
            throw std::runtime_error("filter supports at most " + std::to_string(maxNumChannels()) + " input channels");
        outputs[Output].numChannels = inputs[Input].numChannels;
    }

    void process(Buffer *i, Buffer *o, int N) override {
        Coefs T = getCoefs(i), C = mCoefs, S;
        if (i[Reset].value() > .5f) {
            reset();
            C = T;
        }
        float step = 1.f / N;
        S.lpCoef  = step * (T.lpCoef  - C.lpCoef );
        S.lpCoef2 = step * (T.lpCoef2 - C.lpCoef2);
        S.fbCoef  = step * (T.fbCoef  - C.fbCoef );
        int numChannels = o[Output].numChannels;
        if (numChannels == 1) {
            State s = mStates[0];
            const float *in = i[Input].data(0);
            float *out = o[Output].data(0);
            for (int n = 0; n < N; n++) {
                C.lpCoef  += S.lpCoef;
                C.lpCoef2 += S.lpCoef2;
                C.fbCoef  += S.fbCoef;
                out[n] = processSample(in[n], s, C);
            }
            mStates[0] = s;
        } else if (numChannels >= 2) {
            State s0 = mStates[0], s1 = mStates[1];
            const float *in0 = i[Input].data(0), *in1 = i[Input].data(1);
            float *out0 = o[Output].data(0), *out1 = o[Output].data(1);
            for (int n = 0; n < N; n++) {
                C.lpCoef  += S.lpCoef;
                C.lpCoef2 += S.lpCoef2;
                C.fbCoef  += S.fbCoef;
                out0[n] = processSample(in0[n], s0, C);
                out1[n] = processSample(in1[n], s1, C);
            }
            mStates[0] = s0;
            mStates[1] = s1;
        }
        mCoefs = C;
    }
    void reset() override {
        for (auto& state : mStates) state.reset();
    }
    struct State {
        float s[Order]{};
        float satOut = 0, satEnv = 0, prevX = 0;
        void reset() {
            for (int o = 0; o < Order; o++) s[o] = 0.f;
            satOut = satEnv = prevX = 0;
        }
    } mStates[MaxNumChannels];
    struct Coefs { float lpCoef=0, lpCoef2=0, fbCoef=0; } mCoefs;

    static inline float satGain(float a) {
        return (1+a)/(1 + a*(1+a));
    }
    static inline float processSample(float x, State &S, const Coefs &C) {
#if 0 // classic algorithm
        float input = x - C.fbCoef * S.satOut;
        S.s[0] += C.lpCoef  * (input  - S.s[0]);
        S.s[1] += C.lpCoef  * (S.s[0] - S.s[1]);
        S.s[2] += C.lpCoef  * (S.s[1] - S.s[2]);
        S.s[3] += C.lpCoef2 * (S.s[2] - S.s[3]);
#else // parallelized version - about 2x faster
        const float c = C.lpCoef, d = C.lpCoef2, fb = C.fbCoef;
        const float a = 1.f - c, e = 1.f - d;
        const float c2 = c * c, c3 = c2 * c;
        const float ca = c * a, c2a = c2 * a;
        const float da = d * a, dca = d * ca, dc2a = d * c2a, dc3 = d * c3;
        const float s0 = S.s[0], s1 = S.s[1], s2 = S.s[2], s3 = S.s[3];
        const float input = x - fb * S.satOut;
        // Expanded cascade: the state-only terms are independent of `input`,
        // so each stage is a single FMA on the per-sample dependency chain.
        const float p0 = a * s0;
        const float p1 = a * s1 + ca * s0;
        const float p2 = a * s2 + ca * s1 + c2a * s0;
        const float p3 = e * s3 + da * s2 + dca * s1 + dc2a * s0;
        S.s[0] = p0 + c   * input;
        S.s[1] = p1 + c2  * input;
        S.s[2] = p2 + c3  * input;
        S.s[3] = p3 + dc3 * input;
#endif
        float satIn = .5f * (S.s[3] + S.prevX);
        S.prevX = S.s[3];
        S.satEnv += .2f * (fabsf(satIn) - S.satEnv);
        S.satOut = satIn * satGain(S.satEnv);

        return satIn;
    }
    static Coefs getCoefs(float f, float resonance) {
        return design(f, resonance);
    }
    Coefs getCoefs(Buffer *i) {
        float f = i[FreqHz].value() / mSamplerate;
        return getCoefs(f, i[Resonance].value());
    }

private:
    static inline float tabLerp(float *x, int tabSize, float pos) {
        int i = std::min(tabSize-2, (int)pos);
        float d = pos-(float)i;
        return x[i] * (1-d) + x[i+1] * d;
    }
    static Coefs design(float freq, float unitRez) {
        const int kTabSize = 64;
        float kLpCoef0Tab[kTabSize]={0.f,0.038745f,0.0753232f,0.109909f,0.142712f,0.173858f,0.203509f,0.231772f,0.258766f,0.284591f,0.309338f,0.333097f,0.355937f,0.377927f,0.399138f,0.419623f,0.439438f,0.458634f,0.477257f,0.495351f,0.512957f,0.53011f,0.546851f,0.563211f,0.579222f,0.594915f,0.610316f,0.625459f,0.640366f,0.655063f,0.669577f,0.683931f,0.698149f,0.712256f,0.726274f,0.740228f,0.754153f,0.745161f,0.73594f,0.733092f,0.732372f,0.732726f,0.733697f,0.735047f,0.736638f,0.73838f,0.740214f,0.742097f,0.744001f,0.745902f,0.747787f,0.749642f,0.751459f,0.753231f,0.754952f,0.756619f,0.758229f,0.759781f,0.761272f,0.762703f,0.764072f,0.76538f,0.766626f,0.76781f};
        float kLpCoef1Tab[kTabSize]={0.f,0.0387169f,0.0752631f,0.109893f,0.142678f,0.173851f,0.203485f,0.231753f,0.258749f,0.284579f,0.309337f,0.333085f,0.355925f,0.377924f,0.399128f,0.419614f,0.439429f,0.458625f,0.477249f,0.495343f,0.512948f,0.530109f,0.546848f,0.563206f,0.579214f,0.594906f,0.610312f,0.625449f,0.640355f,0.655051f,0.669564f,0.683917f,0.698131f,0.712233f,0.726243f,0.740181f,0.754032f,0.835825f,0.916626f,0.977557f,1.0313f,1.08097f,1.12792f,1.17284f,1.21611f,1.25798f,1.2986f,1.33807f,1.37646f,1.41381f,1.45013f,1.48543f,1.51973f,1.553f,1.58525f,1.61645f,1.64659f,1.67564f,1.7036f,1.73043f,1.75611f,1.78063f,1.80396f,1.82608f};
        float kRezScaleTab[kTabSize]={4.f,4.07845f,4.15425f,4.22728f,4.29732f,4.36417f,4.42764f,4.48754f,4.54369f,4.59591f,4.64401f,4.68782f,4.72719f,4.76195f,4.79194f,4.81702f,4.83705f,4.8519f,4.86146f,4.8656f,4.86424f,4.85728f,4.84464f,4.82626f,4.80208f,4.77206f,4.73619f,4.69443f,4.64681f,4.59333f,4.53404f,4.46898f,4.39823f,4.32187f,4.24f,4.15276f,4.06029f,3.99881f,3.99726f,3.99569f,3.9941f,3.9924f,3.99064f,3.98883f,3.98695f,3.98499f,3.98295f,3.98085f,3.97866f,3.9764f,3.97405f,3.97163f,3.96912f,3.96653f,3.96385f,3.96108f,3.95823f,3.95527f,3.95221f,3.94904f,3.94576f,3.94236f,3.93882f,3.93516f};

        const float kTabMaxFreq = 0.4f;
        freq -= std::max(0.f, freq - kTabMaxFreq) * std::min(1.f, unitRez);
        float tabPos = std::min(kTabMaxFreq, freq) * (kTabSize - 1) / kTabMaxFreq;
        
        Coefs T;
        T.lpCoef = tabLerp(kLpCoef0Tab , kTabSize, tabPos);
        T.lpCoef2= tabLerp(kLpCoef1Tab , kTabSize, tabPos);
        T.fbCoef = tabLerp(kRezScaleTab, kTabSize, tabPos) * unitRez;
        if (freq > kTabMaxFreq) {
            T.lpCoef = 1 - (1-T.lpCoef) * kTabMaxFreq / freq;
        }
        return T;
    }
};
