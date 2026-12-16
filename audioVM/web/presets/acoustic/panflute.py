import audioVM
vm = audioVM.VM()
midi = vm.midi()
vm.set("blocksize", 16)

pAttack = vm.control("attack", 0.5)
pBreath = vm.control("breath", 0.2)
pCut = vm.control("bright", 0.2, range=[0.01, 0.5]) * 2e4

feedback = 1 - pBreath ** 2
gainIn = (1.1 - feedback**2) * 0.5
release = 0.08
mix = vm.op("buffer")
with vm.poly(count=8, timeOut=release) as voice:
  lag = (2**(69/12)/880) * (2**(-1/12)) ** midi.note
  delay = vm.delay({"time": lag, "gain": feedback, "gain hi": 0, "cutoff": pCut, "max": 0.1})
  sum = vm.op("buffer")
  env = vm.op("envADSR", {"gate":midi.gate, "a": 0.02, "d": .1, "s":0.3, "r": 0.02})
  noise = vm.op("oscNoise", {"gain": gainIn * env})
  sum += noise
  sum -= delay
  delay.write(sum)
  envOut = vm.op("envADSR", {"gate":midi.gate, "a": 0, "d": 0, "s":1, "r": release})
  mix += delay * envOut

vm.op("audioOut", mix)