import audioVM

vm = audioVM.VM()
midi = vm.midi()

attack = vm.control("attack", 0.005, range=[0.001, 2])
release = vm.control("release", 0.3, range=[0.01, 4])
cutoff = vm.control("cutoff", 20000, range=[50, 20000])
detune = vm.control("detune", 3, range=[0, 50])

mix = vm.op("buffer")
with vm.poly(count=8, timeOut=None) as voice:
    env = vm.op("envADSR", {"gate": midi.gate, "a": attack, "d": 0.8, "s": 0.25, "r": release})
    osc = vm.op("oscShape", {"note": midi.note, "shape": -0.4})
    osc = osc + vm.op("oscAnalog", {"note": midi.note, "color": 0.5}) * 0.25
    sig = vm.op("filterLP", {"frequency": cutoff, "Q": 0.7})(osc)
    voiceSig = sig * env * 0.16
    mix += voiceSig
    ms = vm.op("meanSquare")(voiceSig)
    voice.kill((ms < 1e-8) * (midi.gate == 0), timeOut=0.1)

vm.op("audioOut", mix)
