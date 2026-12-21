#include "SoapEngine.h"

#include <emscripten/emscripten.h>
#include <string>

namespace {
std::string lastError;
}

extern "C" {

EMSCRIPTEN_KEEPALIVE Soap::Engine* soap_create() { return new Soap::Engine(); }

EMSCRIPTEN_KEEPALIVE void soap_destroy(Soap::Engine* e) { delete e; }

EMSCRIPTEN_KEEPALIVE void soap_setup(Soap::Engine* e, float sampleRate, int blockSize) {
    e->setup(sampleRate, blockSize);
}

EMSCRIPTEN_KEEPALIVE int soap_set_track_sound(Soap::Engine* e, int track, int kind, const char* json) {
    bool ok = e->setTrackSound(track, kind, json ? json : "");
    lastError = ok ? "" : e->lastError();
    return ok ? 1 : 0;
}

EMSCRIPTEN_KEEPALIVE int soap_set_pattern(Soap::Engine* e, int track, const char* json) {
    bool ok = e->setPattern(track, json ? json : "");
    lastError = ok ? "" : e->lastError();
    return ok ? 1 : 0;
}

EMSCRIPTEN_KEEPALIVE void soap_set_track_count(Soap::Engine* e, int count) { e->setTrackCount(count); }

EMSCRIPTEN_KEEPALIVE void soap_set_track_mix(Soap::Engine* e, int track, float gain, float pan, int mute) {
    e->setTrackMix(track, gain, pan, mute != 0);
}

EMSCRIPTEN_KEEPALIVE int soap_set_control(Soap::Engine* e, int track, int index, float value) {
    bool ok = e->setControl(track, index, value);
    if (!ok) lastError = "soap_set_control: no such control";
    return ok ? 1 : 0;
}

EMSCRIPTEN_KEEPALIVE void soap_set_bpm(Soap::Engine* e, float bpm) { e->setBPM(bpm); }
EMSCRIPTEN_KEEPALIVE void soap_set_swing(Soap::Engine* e, float pct) { e->setSwing(pct); }
EMSCRIPTEN_KEEPALIVE void soap_set_master_gain(Soap::Engine* e, float gain) { e->setMasterGain(gain); }
EMSCRIPTEN_KEEPALIVE void soap_set_playing(Soap::Engine* e, int playing) { e->setPlaying(playing != 0); }
EMSCRIPTEN_KEEPALIVE void soap_set_beat_pos(Soap::Engine* e, double beatPos) { e->setBeatPos(beatPos); }

EMSCRIPTEN_KEEPALIVE void soap_note_on(Soap::Engine* e, int track, int deg, int velocity) {
    e->noteOn(track, deg, velocity);
}
EMSCRIPTEN_KEEPALIVE void soap_note_off(Soap::Engine* e, int track, int deg) { e->noteOff(track, deg); }
EMSCRIPTEN_KEEPALIVE void soap_all_notes_off(Soap::Engine* e) { e->allNotesOff(); }

// Planar stereo output (L block, then R block), buffer owned by the caller.
EMSCRIPTEN_KEEPALIVE void soap_process(Soap::Engine* e, float* out, int numSamples) {
    e->process(out, numSamples);
}

EMSCRIPTEN_KEEPALIVE double soap_get_beat_pos(Soap::Engine* e) { return e->getBeatPos(); }
EMSCRIPTEN_KEEPALIVE float soap_get_track_level(Soap::Engine* e, int track) { return e->getTrackLevel(track); }
EMSCRIPTEN_KEEPALIVE float soap_get_master_level(Soap::Engine* e) { return e->getMasterLevel(); }
EMSCRIPTEN_KEEPALIVE int soap_get_active_voices(Soap::Engine* e) { return e->getActiveVoices(); }

EMSCRIPTEN_KEEPALIVE const char* soap_get_last_error() { return lastError.c_str(); }

} // extern "C"
