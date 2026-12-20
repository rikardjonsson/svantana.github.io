import audioVM

vm = audioVM.VM()
midi = vm.midi()
kit = midi.kit(["kick", "clap", "snare", "tom", "hihat"])

fScale = vm.control("pitch", 1, range=[0.5, 2])
tScale = vm.control("length", 1, range=[0.1, 3])

mix = vm.op("buffer")
noise = vm.op("oscNoise")

onset = kit.kick.onset #### kick
envA = vm.op("envExp", {"reset": onset, "decay": tScale * 0.25})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"reset": onset, "decay": 0.03})
  sin  = vm.op("oscShape", {"frequency": (70 + 30 * envF) * fScale, "shape":0.3*envA*envA, "reset": onset})
  mix += vm.op("vca", {"gain": envA * 0.7, "reset": onset})(sin)

onset = kit.clap.onset #### clap
envA = vm.op("envExp", {"reset": onset, "decay": tScale * 0.25})
with vm.when(envA > 1e-3):
  rand = vm.op("random", {"min": 0.66, "max": 5});
  envRep = vm.op("envExp", {"reset": onset + (rand < envA), "decay": 0.04})
  noi = vm.op("oscNoise") * (envRep + 0.3 * envA);
  noiF = vm.op("filterBP", {"frequency": fScale * 1.7e3, "Q": 2.5})(noi)
  mix += noiF

onset = kit.snare.onset #### snare
envA = vm.op("envExp", {"reset": onset, "decay": tScale * 0.25})
with vm.when(envA > 1e-3):
  mod = vm.op("oscSin", {"frequency": 145 * fScale, "reset": onset})
  osc = vm.op("oscFM", {"frequency": 173 * fScale, "reset": onset})(mod * (envA * .2))
  noi = vm.op("oscNoise");
  noiF = vm.op("filterBP", {"frequency": 4e3, "Q": 2})(noi)
  envN = vm.op("envADSR", {"gate": envA>0.5, "a": 0.016, "d": 0.18, "s":0, "r": 0.18})
  mix += vm.op("vca", {"gain": envA * envA * 0.7, "reset": onset})(osc)
  mix += vm.op("vca", {"gain": envN * envN, "reset": onset})(noiF)

onset = kit.tom.onset #### tom
envA = vm.op("envExp", {"reset": onset, "decay": 0.25 * tScale})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"reset": onset, "decay": 0.05})
  freq0 = 100 * fScale + 50 * envF
  mod = vm.op("oscSin", {"frequency": freq0 * 1.71, "reset": onset})
  osc = vm.op("oscFM", {"frequency": freq0, "reset": onset})(mod * (envA*envA*.2))
  mix += vm.op("vca", {"gain": envA * 0.5, "reset": onset})(osc+mod)

onset = kit.hihat.onset #### hihat
envA = vm.op("envExp", {"reset": onset, "decay": 0.1 * tScale}) * 0.2
with vm.when(envA > 1e-3):
  mod = vm.op("oscSin", {"frequency": 1750 * fScale})
  osc = vm.op("oscFM", {"frequency": 2730 * fScale})(mod * 3)
  noi = vm.op("oscNoise");
  bp = vm.op("filterBP", {"frequency": 7e3, "Q": 1.5})(noi + osc)
  mix += vm.op("vca", {"gain": envA, "reset": onset})(bp)

vm.op("audioOut", mix)
