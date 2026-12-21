#pragma once

#include <string>
#include <vector>
#include <memory>
#include <unordered_map>

#include "AudioVM.h"

// SOAP playback engine: transport + step sequencer + per-track AudioVM
// processors + stereo mixer. All timing/DSP happens here on the audio
// thread; the JS side owns the document model (patterns, editing) and
// mirrors state into the engine via the setters below.
namespace Soap {

enum Kind { KindNone = 0, KindMono = 1, KindPoly = 2, KindKit = 3, KindMeta = 4 };
constexpr int kMaxTracks = 32;
constexpr int kPreviewTrack = kMaxTracks; // dedicated audition processor

struct Note {
    int deg = 0;
    int start = 0; // in pattern steps
    int len = 1;   // in pattern steps
};

class Engine {
public:
    Engine() = default;
    ~Engine();

    void setup(float sampleRate, int blockSize);

    // Replaces the track's patch (AudioVM program JSON). Safe to call while
    // playing; the old patch's notes are released first. JSON may be empty
    // for KindNone/KindMeta tracks, which have no processor.
    bool setTrackSound(int track, int kind, const std::string& patchJson);
    // patternJson: {"steps":16,"rate":4,"notes":[{"deg":0,"start":0,"len":1}, ...]}
    bool setPattern(int track, const std::string& patternJson);
    void setTrackCount(int count); // tracks >= count are silenced and cleared
    void setTrackMix(int track, float gain, float pan, bool mute);
    // Sets one AudioVM control (by manifest index) on the track's patch.
    // Returns false if the track has no processor or the index is invalid.
    bool setControl(int track, int index, float value);

    void setBPM(float bpm);
    void setSwing(float pct); // 0..100, delays odd steps by up to half a step
    void setMasterGain(float gain);
    void setPlaying(bool playing);
    void setBeatPos(double beatPos); // paused editing / scrub

    // Live playing. `deg` is the raw scale degree (melodic) or pad index
    // (kit), exactly as stored in patterns; transposition is applied here.
    void noteOn(int track, int deg, int velocity = 100);
    void noteOff(int track, int deg);
    void allNotesOff();

    // Renders one block of stereo audio (planar: L block then R block).
    void process(float* stereoOut, int numSamples);

    double getBeatPos() const { return mBeatPos; }
    bool isPlaying() const { return mPlaying; }
    float getBPM() const { return mBpm; }
    // Peak absolute level of the track in the last processed block.
    // Reading resets the peak (get-and-clear for the stats reporter).
    float getTrackLevel(int track);
    float getMasterLevel() const { return mMasterPeak; }
    int getActiveVoices() const;
    const std::string& lastError() const { return mError; }

    static int degToMidi(int deg);

private:
    struct ScheduledOff {
        double beat;
        int midi;
        int gen;
    };
    struct Track {
        int kind = KindNone;
        std::unique_ptr<AudioVM::Processor> proc;
        struct Pattern {
            int steps = 16;
            float rate = 4.f;
            std::vector<Note> notes;
        } pattern;
        float gain = 1.f;
        float pan = 0.f;
        bool mute = false;
        double nextStepK = 0; // next global step index to fire (in units of this track's rate)
        std::vector<ScheduledOff> offs;
        std::unordered_map<int, int> activeGen; // midi -> generation of current note-on
        int genCounter = 0;
        int monoMidi = -1;
        std::vector<int> liveDegs; // live-held degs (meta tracks: transpose sources)
        float peak = 0.f;
        std::vector<float> scratch; // 2ch temp buffer, allocated at setup
        void resetPlayback(double beat);
        void clearVoices();
    };

    float mSampleRate = 48000.f;
    int mBlockSize = 128;
    double mBeatPos = 0.0;
    float mBpm = 120.f;
    float mSwing = 0.f;
    float mMasterGain = 1.f;
    bool mPlaying = false;
    std::vector<Track> mTracks; // size kMaxTracks+1 (last = preview)
    float mMasterPeak = 0.f;
    std::string mError;

    void fail(const std::string& msg) { mError = msg; }
    Track* trackAt(int i);
    const Track* trackAt(int i) const;
    int transposeAt(double beat) const; // pattern meta tracks + live meta notes
    double swingBeat(const Track& t, double stepK) const;
    void fireStep(Track& t, double stepK, double triggerBeat);
    void sendOn(Track& t, int midi, int velocity, double offBeat);
    void sendOff(Track& t, int midi);
    void processTrack(Track& t, float* out, int numSamples, double blockStartBeat);
};

} // namespace Soap
