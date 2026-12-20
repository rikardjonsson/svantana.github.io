import audioVM

vm = audioVM.VM()
midi = vm.midi()

attack = vm.control("attack", 0.01, range=[0.001, 1])
release = vm.control("release", 0.08, range=[0.01, 2])
cutoff = vm.control("cutoff", 20000, range=[50, 20000])

env = vm.op("envADSR", {"gate": midi.gate, "a": attack, "d": 0.01, "s": 1, "r": release})
osc = vm.op("oscShape", {"note": midi.note, "shape": -0.5})
sig = vm.op("filterLP", {"frequency": cutoff, "Q": 0.7})(osc)
vm.op("audioOut", sig * env * 0.3)
