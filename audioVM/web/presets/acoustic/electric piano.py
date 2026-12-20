import audioVM

vm = audioVM.VM()
midi = vm.midi()

pBias = vm.control("bias", 0.5, range=[0,1])
pSharp = vm.control("sharp", 0.25, range=[0,1])
pDecay = vm.control("decay", 2, [0.1, 5])
pClean = vm.control("body", 0.125, range=[0, 0.5])

release = 0.05
fade = 5
xBias = pBias / (1 + fade * pBias**2)

mix = vm.op("buffer")
with vm.poly(count=8, timeOut=1) as voice:
  amp = 1.03 ** (88 - midi.note)
  decay  = release + (0.2*release + pDecay * midi.gate) * amp
  env = vm.op("envExp", {"reset": midi.onset, "decay": decay})
  x = vm.op("oscSin", {"note": midi.note, "reset": midi.onset, "gain": amp*env})
  o = pSharp * x + pBias
  x = pClean * x + o / (1 + fade * o * o) - xBias
  mix += x
  voice.set_priority(env - 1e-4)

mix = vm.op("filterHP", {"frequency": 80, "Q": 0.3})(mix)
vm.op("audioOut", mix)
