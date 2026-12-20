import audioVM

vm = audioVM.VM()
midi = vm.midi()

attack = vm.control("attack", 0.01, range=[0.001, 2])
release = vm.control("release", 0.06, range=[0.01, 4])
cutoff = vm.control("cutoff", 1800, range=[50, 20000])
detune = vm.control("detune", 4, range=[0, 50])

mix = vm.op("buffer")
with vm.poly(count=8, timeOut=None) as voice:
    env = vm.op("envADSR", {"gate": midi.gate, "a": attack, "d": 0.05, "s": 0.9, "r": release})
    osc = vm.op("oscAnalog", {"note": midi.note, "color": 1.0, "pulse amount": 1.0, "pulse width": 0.45,
                              "unison count": 2, "unison spread": detune})
    sig = vm.op("filterLP", {"frequency": cutoff, "Q": 0.7})(osc)
    voiceSig = sig * env * 0.35
    mix += voiceSig
    ms = vm.op("meanSquare")(voiceSig)
    voice.kill((ms < 1e-8) * (midi.gate == 0), timeOut=0.1)

vm.op("audioOut", mix)
