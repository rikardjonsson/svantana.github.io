import audioVM
vm = audioVM.VM()
midi = vm.midi()

pAttack = vm.control("attack", 0.5)
pBreath = vm.control("breath", 0.2)
pDampHz = vm.control("sharp", 0.3, range=[0.01, 0.5]) * 2e4
pCutHz  = vm.control("bright", 0.3, range=[0.01, 0.5]) * 2e4


feedback = -1 + pBreath ** 3
gainIn = (1.2 - feedback**2) * 0.5
release = 0.08
mix = vm.op("buffer")
with vm.poly(count=8, timeOut=release) as voice:
  lag = (2**(69/12)/880) * (2**(-1/12)) ** midi.note
  env = vm.op("envADSR", {"gate":midi.gate, "a": 0.02, "d": .1, "s":0.3, "r": 0.02})
  noise = vm.op("oscNoise", {"gain": gainIn * env})
  comb = vm.op("combfilter", {"time": lag, "gain hi": 0, "cutoff": pDampHz, "feedback": feedback, "max": 0.1})(noise)
  envOut = vm.op("envADSR", {"gate":midi.gate, "a": 0, "d": 0, "s":1, "r": release})
  mix += comb * envOut

lp = vm.op("filterLP", {"frequency": pCutHz, "Q": 1})(mix)
vm.op("audioOut", lp)