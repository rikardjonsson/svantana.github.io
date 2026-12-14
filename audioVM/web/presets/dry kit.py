import audioVM

vm = audioVM.VM()
midi = vm.midi()
kit = midi.kit(["kick", "snare", "tom", "hihat"])

fScale = vm.control("pitch", 1, range=[0.5, 2])
tScale = vm.control("length", 1, range=[0.1, 3])

mix = vm.op("buffer")
noise = vm.op("oscNoise")

# kick
onset = kit.kick.onset
envA = vm.op("envExp", {"gate": onset, "decay": tScale * 0.25})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"gate": onset, "decay": 0.03})
  sin  = vm.op("oscShape", {"frequency": (70 + 30 * envF) * fScale, "shape":0.3*envA*envA, "reset": onset})
  mix += vm.op("vca", {"gain": envA * 0.7, "reset": onset})(sin)

# snare
onset = kit.snare.onset
envA = vm.op("envExp", {"gate": onset, "decay": tScale * 0.25})
with vm.when(envA > 1e-3):
  mod = vm.op("oscSin", {"frequency": 145 * fScale, "reset": onset})
  osc = vm.op("oscFM", {"frequency": 173 * fScale, "reset": onset})(mod * (envA * .2))
  noi = vm.op("oscNoise");
  noiF = vm.op("filterBP", {"frequency": 4e3, "Q": 2})(noi)
  envN = vm.op("envADSR", {"gate": envA>0.5, "a": 0.016, "d": 0.18, "s":0, "r": 0.18})
  mix += vm.op("vca", {"gain": envA * envA * 0.7, "reset": onset})(osc)
  mix += vm.op("vca", {"gain": envN * envN, "reset": onset})(noiF)

# tom
onset = kit.tom.onset
envA = vm.op("envExp", {"gate": onset, "decay": 0.25 * tScale})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"gate": onset, "decay": 0.05})
  freq0 = 100 * fScale + 50 * envF
  mod = vm.op("oscSin", {"frequency": freq0 * 1.77, "reset": onset})
  osc = vm.op("oscFM", {"frequency": freq0, "reset": onset})(mod * (envA*.2))
  mix += vm.op("vca", {"gain": envA * 0.5, "reset": onset})(osc+mod)

# hihat
onset = kit.hihat.onset
envA = vm.op("envExp", {"gate": onset, "decay": 0.1 * tScale}) * 0.2
with vm.when(envA > 1e-3):
  mod = vm.op("oscSin", {"frequency": 1750 * fScale})
  osc = vm.op("oscFM", {"frequency": 2730 * fScale})(mod * 3)
  noi = vm.op("oscNoise");
  bp = vm.op("filterBP", {"frequency": 7e3, "Q": 1.5})(noi + osc)
  mix += vm.op("vca", {"gain": envA, "reset": onset})(bp)

vm.op("audioOut", mix)
