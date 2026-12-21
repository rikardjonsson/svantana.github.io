#include "SoapEngine.h"

#include <cmath>
#include <algorithm>
#include <cstring>

#include "libs/picojson.h"

namespace Soap {
namespace {

const int SCALE[7] = {0, 2, 4, 5, 7, 9, 11};
constexpr char kNoteOn = static_cast<char>(0x90);
constexpr char kNoteOff = static_cast<char>(0x80);
constexpr int kKitBaseNote = 36; // pitch class 0,1,2,... in pad declaration order

bool isMelodicKind(int kind) { return kind == KindMono || kind == KindPoly; }
bool isTransposeKind(int kind) { return kind == KindMeta; }

// One scale-step of transpose moves around the diatonic circle of thirds
// (mirrors thirdShift() in soap/src/pattern.js).
int thirdShift(int deg) {
    int oct = static_cast<int>(std::floor(deg / 7.0));
    int pc = deg - oct * 7;
    return oct * 7 + (pc * 2) % 7;
}

double localPos(int steps, float rate, double beat) {
    double stepsPos = beat * rate;
    double m = std::fmod(stepsPos, static_cast<double>(std::max(1, steps)));
    if (m < 0) m += steps;
    return m;
}

} // namespace

int Engine::degToMidi(int deg) {
    int oct = static_cast<int>(std::floor(deg / 7.0));
    int i = ((deg % 7) + 7) % 7;
    return 60 + 12 * oct + SCALE[i];
}

Engine::~Engine() = default;

Engine::Track* Engine::trackAt(int i) {
    if (i < 0 || i > kMaxTracks) return nullptr;
    return &mTracks[static_cast<size_t>(i)];
}
const Engine::Track* Engine::trackAt(int i) const {
    if (i < 0 || i > kMaxTracks) return nullptr;
    return &mTracks[static_cast<size_t>(i)];
}

void Engine::Track::resetPlayback(double beat) {
    nextStepK = std::floor(beat * pattern.rate);
    offs.clear();
}

void Engine::Track::clearVoices() {
    activeGen.clear();
    offs.clear();
    liveDegs.clear();
    monoMidi = -1;
}

void Engine::setup(float sampleRate, int blockSize) {
    mSampleRate = sampleRate;
    mBlockSize = blockSize > 0 ? blockSize : 128;
    mTracks.clear();
    mTracks.resize(kMaxTracks + 1);
    for (auto& t : mTracks) t.scratch.assign(static_cast<size_t>(2 * mBlockSize), 0.f);
    mBeatPos = 0.0;
    mPlaying = false;
}

bool Engine::setTrackSound(int trackIdx, int kind, const std::string& patchJson) {
    Track* t = trackAt(trackIdx);
    if (!t) { fail("track index out of range"); return false; }
    t->clearVoices();
    t->kind = kind;
    if (kind == KindNone || kind == KindMeta || patchJson.empty()) {
        t->proc.reset();
        mError.clear();
        return true;
    }
    if (!t->proc) {
        t->proc = std::make_unique<AudioVM::Processor>();
        t->proc->setup(mSampleRate, 0, 2, mBlockSize);
        t->proc->setLoop(0.f); // engine clock is authoritative
    }
    try {
        t->proc->loadFromJSON(patchJson);
    } catch (const std::exception& e) {
        fail(e.what());
        t->proc.reset();
        return false;
    }
    mError.clear();
    return true;
}

bool Engine::setPattern(int trackIdx, const std::string& patternJson) {
    Track* t = trackAt(trackIdx);
    if (!t) { fail("track index out of range"); return false; }
    picojson::value v;
    const std::string err = picojson::parse(v, patternJson);
    if (!err.empty() || !v.is<picojson::object>()) { fail("invalid pattern JSON: " + err); return false; }
    const auto& o = v.get<picojson::object>();
    Track::Pattern p;
    auto getD = [&](const char* key, double dflt) {
        auto it = o.find(key);
        return (it != o.end() && it->second.is<double>()) ? it->second.get<double>() : dflt;
    };
    p.steps = std::max(1, static_cast<int>(getD("steps", 16)));
    p.rate = static_cast<float>(getD("rate", 4.0));
    if (!(p.rate > 0.f)) p.rate = 4.f;
    auto notesIt = o.find("notes");
    if (notesIt != o.end() && notesIt->second.is<picojson::array>()) {
        for (const auto& nv : notesIt->second.get<picojson::array>()) {
            if (!nv.is<picojson::object>()) continue;
            const auto& no = nv.get<picojson::object>();
            auto nd = [&](const char* key, double dflt) {
                auto it = no.find(key);
                return (it != no.end() && it->second.is<double>()) ? it->second.get<double>() : dflt;
            };
            Note n;
            n.deg = static_cast<int>(nd("deg", 0));
            n.start = static_cast<int>(nd("start", 0));
            n.len = std::max(1, static_cast<int>(nd("len", 1)));
            if (n.start >= 0 && n.start < p.steps) p.notes.push_back(n);
        }
    }
    t->pattern = std::move(p);
    // Re-anchor step firing: while playing, the next boundary fires with the
    // new pattern; while paused, play (re)starts with the current step.
    double k = std::floor(mBeatPos * t->pattern.rate);
    t->nextStepK = mPlaying ? k + 1.0 : k;
    t->offs.clear();
    mError.clear();
    return true;
}

void Engine::setTrackCount(int count) {
    for (int i = std::max(0, count); i < kMaxTracks; i++) {
        Track* t = trackAt(i);
        if (t && (t->kind != KindNone || t->proc)) {
            std::vector<int> midis;
            for (const auto& kv : t->activeGen) midis.push_back(kv.first);
            for (int midi : midis) sendOff(*t, midi);
            t->clearVoices();
            t->proc.reset();
            t->kind = KindNone;
            t->pattern = Track::Pattern();
        }
    }
}

void Engine::setTrackMix(int trackIdx, float gain, float pan, bool mute) {
    Track* t = trackAt(trackIdx);
    if (!t) return;
    t->gain = gain;
    t->pan = std::max(-1.f, std::min(1.f, pan));
    t->mute = mute;
}

bool Engine::setControl(int trackIdx, int index, float value) {
    Track* t = trackAt(trackIdx);
    if (!t || !t->proc || index < 0 || index >= t->proc->getNumControls() || !std::isfinite(value))
        return false;
    t->proc->setControlValue(index, value);
    return true;
}

void Engine::setBPM(float bpm) {
    if (std::isfinite(bpm) && bpm > 0.f) mBpm = bpm;
}

void Engine::setSwing(float pct) {
    if (std::isfinite(pct)) mSwing = std::max(0.f, std::min(100.f, pct));
}

void Engine::setMasterGain(float gain) {
    if (std::isfinite(gain)) mMasterGain = gain;
}

void Engine::setPlaying(bool playing) {
    if (playing == mPlaying) return;
    mPlaying = playing;
    if (playing) {
        // (Re)start each track at its current step, like the JS player did.
        for (auto& t : mTracks) t.resetPlayback(mBeatPos);
    } else {
        allNotesOff();
    }
}

void Engine::setBeatPos(double beatPos) {
    if (!std::isfinite(beatPos)) return;
    mBeatPos = beatPos;
    for (auto& t : mTracks) {
        t.resetPlayback(mBeatPos);
        if (mPlaying) t.nextStepK += 1.0;
    }
}

int Engine::transposeAt(double beat) const {
    int shift = 0;
    for (const auto& t : mTracks) {
        if (!isTransposeKind(t.kind)) continue;
        for (int deg : t.liveDegs) shift += thirdShift(deg);
        const auto& p = t.pattern;
        if (p.notes.empty()) continue;
        double pos = localPos(p.steps, p.rate, beat);
        for (const auto& n : p.notes)
            if (n.start <= pos && pos < n.start + n.len) shift += thirdShift(n.deg);
    }
    return shift;
}

double Engine::swingBeat(const Track& t, double stepK) const {
    double beat = stepK / t.pattern.rate;
    if (mSwing > 0.f) {
        long long k = static_cast<long long>(std::floor(stepK + 1e-9));
        long long steps = std::max(1, t.pattern.steps);
        long long local = ((k % steps) + steps) % steps;
        if (local % 2 != 0) beat += (mSwing / 100.0) * 0.5 / t.pattern.rate;
    }
    return beat;
}

// Effective length in steps for a note at `pos` in the pattern. On mono
// tracks a note is cut by the next onset inside it (mirrors cutBy()).
static int effectiveLenSteps(const std::vector<Note>& notes, const Note& n, bool mono) {
    int len = n.len;
    if (mono) {
        int cut = len;
        for (const auto& m : notes) {
            if (m.start > n.start && m.start < n.start + n.len)
                cut = std::min(cut, m.start - n.start);
        }
        len = cut;
    }
    return std::max(1, len);
}

void Engine::sendOn(Track& t, int midi, int velocity, double offBeat) {
    if (!t.proc) return;
    midi = std::max(0, std::min(127, midi));
    velocity = std::max(1, std::min(127, velocity));
    if (t.kind == KindMono && t.monoMidi >= 0 && t.monoMidi != midi) sendOff(t, t.monoMidi);
    if (t.activeGen.count(midi)) sendOff(t, midi); // retrigger same pitch
    int gen = ++t.genCounter;
    t.proc->midiEvent(kNoteOn, static_cast<char>(midi), static_cast<char>(velocity));
    t.activeGen[midi] = gen;
    if (t.kind == KindMono) t.monoMidi = midi;
    if (offBeat >= 0) t.offs.push_back({offBeat, midi, gen});
}

void Engine::sendOff(Track& t, int midi) {
    if (t.proc) t.proc->midiEvent(kNoteOff, static_cast<char>(midi), 0);
    t.activeGen.erase(midi);
    if (t.monoMidi == midi) t.monoMidi = -1;
    // Drop pending scheduled offs for this pitch.
    t.offs.erase(std::remove_if(t.offs.begin(), t.offs.end(),
                                  [midi](const ScheduledOff& o) { return o.midi == midi; }),
                 t.offs.end());
}

void Engine::fireStep(Track& t, double stepK, double triggerBeat) {
    const auto& p = t.pattern;
    long long steps = std::max(1, p.steps);
    long long k = static_cast<long long>(std::floor(stepK + 1e-9));
    int local = static_cast<int>(((k % steps) + steps) % steps);
    bool mono = t.kind == KindMono;
    int shift = isMelodicKind(t.kind) ? transposeAt(triggerBeat) : 0;
    for (const auto& n : p.notes) {
        if (n.start != local) continue;
        int lenSteps = effectiveLenSteps(p.notes, n, mono);
        double offBeat = triggerBeat + static_cast<double>(lenSteps) / p.rate;
        int midi = (t.kind == KindKit)
                       ? kKitBaseNote + std::max(0, std::min(11, n.deg))
                       : degToMidi(n.deg + shift);
        sendOn(t, midi, 100, offBeat);
    }
}

void Engine::noteOn(int trackIdx, int deg, int velocity) {
    Track* t = trackAt(trackIdx);
    if (!t) return;
    if (isTransposeKind(t->kind)) {
        t->liveDegs.push_back(deg);
        return;
    }
    if (!t->proc) return;
    t->liveDegs.push_back(deg);
    int shift = (trackIdx != kPreviewTrack && isMelodicKind(t->kind)) ? transposeAt(mBeatPos) : 0;
    int midi = (t->kind == KindKit)
                   ? kKitBaseNote + std::max(0, std::min(11, deg))
                   : degToMidi(deg + shift);
    sendOn(*t, midi, velocity, -1.0);
}

void Engine::noteOff(int trackIdx, int deg) {
    Track* t = trackAt(trackIdx);
    if (!t) return;
    auto& v = t->liveDegs;
    v.erase(std::remove(v.begin(), v.end(), deg), v.end());
    if (!t->proc || isTransposeKind(t->kind)) return;
    // Live notes are not transposed on release in a way that matters for
    // mono (gate off), but poly note-off must name the pitch that was
    // turned on; recompute with the *current* shift like the JS player
    // did implicitly by holding the voice handle. The worklet/JS sends
    // noteOff promptly, so the shift is normally unchanged.
    int shift = (trackIdx != kPreviewTrack && isMelodicKind(t->kind)) ? transposeAt(mBeatPos) : 0;
    int midi = (t->kind == KindKit)
                   ? kKitBaseNote + std::max(0, std::min(11, deg))
                   : degToMidi(deg + shift);
    if (t->activeGen.count(midi)) sendOff(*t, midi);
    else if (t->monoMidi >= 0) sendOff(*t, t->monoMidi); // mono: any release ends the voice
}

void Engine::allNotesOff() {
    for (auto& t : mTracks) {
        std::vector<int> midis;
        midis.reserve(t.activeGen.size());
        for (const auto& kv : t.activeGen) midis.push_back(kv.first);
        for (int midi : midis) sendOff(t, midi);
        t.clearVoices();
    }
}

void Engine::processTrack(Track& t, float* /*out*/, int numSamples, double blockStartBeat) {
    if (!t.proc) { t.peak = 0.f; return; }
    // Push the master clock so transport-aware patches stay in sync.
    t.proc->setBPM(mBpm);
    t.proc->setPlay(mPlaying);
    t.proc->setBeatPos(static_cast<float>(blockStartBeat));
    if (static_cast<int>(t.scratch.size()) < 2 * numSamples)
        t.scratch.assign(static_cast<size_t>(2 * numSamples), 0.f);
    t.proc->processPlanar(nullptr, t.scratch.data(), numSamples);
    float pk = 0.f;
    for (int i = 0; i < 2 * numSamples; i++) pk = std::max(pk, std::fabs(t.scratch[static_cast<size_t>(i)]));
    t.peak = pk;
}

void Engine::process(float* stereoOut, int numSamples) {
    if (!stereoOut || numSamples <= 0) return;
    float* outL = stereoOut;
    float* outR = stereoOut + numSamples;
    std::fill_n(outL, numSamples, 0.f);
    std::fill_n(outR, numSamples, 0.f);

    const double blockStartBeat = mBeatPos;
    const double beatsPerSample = mPlaying ? mBpm / (60.0 * mSampleRate) : 0.0;
    const double blockEndBeat = blockStartBeat + beatsPerSample * numSamples;

    if (mPlaying) {
        for (int i = 0; i <= kMaxTracks; i++) {
            Track* t = trackAt(i);
            if (!t || t->pattern.notes.empty()) continue;
            // Fire scheduled offs due in this block.
            for (size_t j = 0; j < t->offs.size();) {
                const auto& o = t->offs[j];
                if (o.beat < blockEndBeat + 1e-9 &&
                    t->activeGen.count(o.midi) && t->activeGen[o.midi] == o.gen) {
                    int midi = o.midi;
                    sendOff(*t, midi); // erases this entry; re-examine same index
                } else if (o.beat < blockEndBeat + 1e-9) {
                    t->offs.erase(t->offs.begin() + static_cast<long>(j)); // stale generation
                } else {
                    j++;
                }
            }
            // Fire step onsets whose (possibly swung) trigger is in this block.
            for (;;) {
                double trig = swingBeat(*t, t->nextStepK);
                if (trig >= blockEndBeat - 1e-12 && blockEndBeat > blockStartBeat) break;
                if (trig < blockStartBeat - 1.0 / std::max(1.f, t->pattern.rate)) {
                    // Missed while pattern was empty/paused; resync.
                    t->nextStepK = std::floor(blockStartBeat * t->pattern.rate);
                    continue;
                }
                fireStep(*t, t->nextStepK, trig);
                t->nextStepK += 1.0;
                if (t->nextStepK - std::floor(blockStartBeat * t->pattern.rate) > 64) break; // safety
            }
        }
    }

    float masterPeak = 0.f;
    for (int i = 0; i <= kMaxTracks; i++) {
        Track* t = trackAt(i);
        if (!t || !t->proc) continue;
        processTrack(*t, stereoOut, numSamples, blockStartBeat);
        if (t->mute) continue;
        const float gL = t->gain * (t->pan < 0.f ? 1.f : 1.f - 0.7f * t->pan) * mMasterGain;
        const float gR = t->gain * (t->pan > 0.f ? 1.f : 1.f + 0.7f * t->pan) * mMasterGain;
        const float* inL = t->scratch.data();
        const float* inR = t->scratch.data() + numSamples;
        for (int s = 0; s < numSamples; s++) {
            float l = inL[s] * gL;
            float r = inR[s] * gR;
            outL[s] += l;
            outR[s] += r;
            masterPeak = std::max(masterPeak, std::max(std::fabs(l), std::fabs(r)));
        }
    }
    mMasterPeak = masterPeak;

    if (mPlaying) mBeatPos = blockEndBeat;
}

float Engine::getTrackLevel(int trackIdx) {
    Track* t = trackAt(trackIdx);
    if (!t) return 0.f;
    float pk = t->peak;
    t->peak = 0.f;
    return pk;
}

int Engine::getActiveVoices() const {
    int n = 0;
    for (const auto& t : mTracks)
        if (t.proc) n += t.proc->getActiveVoiceCount();
    return n;
}

} // namespace Soap
