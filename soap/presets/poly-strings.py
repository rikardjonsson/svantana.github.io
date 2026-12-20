import audioVM

vm = audioVM.VM()
midi = vm.midi()

attack = vm.control("attack", 0.06, range=[0.001, 2])
release = vm.control("release", 0.3, range=[0.01, 4])
cutoff = vm.control("cutoff", 2600, range=[50, 20000])
detune = vm.control("detune", 12, range=[0, 50])

mix = vm.op("buffer")
with vm.poly(count=8, timeOut=None) as voice:
    env = vm.op("envADSR", {"gate": midi.gate, "a": attack, "d": 0.3, "s": 0.8, "r": release})
    osc = vm.op("oscAnalog", {"note": midi.note, "color": 0.5, "unison count": 3, "unison spread": detune})
    sig = vm.op("filterLP", {"frequency": cutoff, "Q": 0.7})(osc)
    voiceSig = sig * env * 0.1
    mix += voiceSig
    ms = vm.op("meanSquare")(voiceSig)
    voice.kill((ms < 1e-8) * (midi.gate == 0), timeOut=0.1)

vm.op("audioOut", mix)
