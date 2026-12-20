import audioVM
vm = audioVM.VM()
midi = vm.midi()
kit = midi.kit(["kick", "rimshot", "snare", "clap", "tom_lo", "tom_mid", "tom_hi", "chh", "ohh", "crash", "ride"])

unitPitch = vm.control("pitch", 0.5)
unitLength = vm.control("length", 0.3)
unitShape = vm.control("shape", 0.25, range=[-1, 1])

mix = vm.op("buffer")
noise = vm.op("oscNoise")

# bass drum: pitch-bending VCO(s), DECAY envelope plus ATTACK click
onset = kit.kick.onset
envA = vm.op("envExp", {"reset": onset, "decay": (.005 + 0.6 * unitLength)})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"reset": onset, "decay": 0.02})
  freq = (48 + 110 * envF) * (.5 + unitPitch)
  sin  = vm.op("oscShape", {"frequency": freq, "shape": unitShape, "reset": onset})
  mix += sin * (envA * 0.75)

# rimshot: three pulse-excited bridged-T resonators
onset = kit.rimshot.onset
envA = vm.op("envExp", {"reset": onset, "decay": (.03 + 0.3 * unitLength)})
with vm.when(envA > 1e-3):
  env500 = vm.op("envExp", {"reset": onset, "decay": 0.026})
  env220 = vm.op("envExp", {"reset": onset, "decay": 0.097})
  env1000 = vm.op("envExp", {"reset": onset, "decay": 0.013})
  p500 = vm.op("oscSin", {"frequency": 500, "reset": onset})
  p220 = vm.op("oscSin", {"frequency": 220, "reset": onset})
  p1000 = vm.op("oscSin", {"frequency": 1000, "reset": onset})
  clickEnv = vm.op("envExp", {"reset": onset, "decay": 0.0015})
  click = vm.op("filterHP", {"frequency": 2500, "Q": 0.5, "reset": onset})(noise)
  rim = p500 * (env500 * 0.9) + p220 * (env220 * 0.45) + p1000 * (env1000 * 0.5) + click * (clickEnv * 0.2)
  rim = vm.op("saturation", {"pre-gain": 2.0, "post-gain": 0.6})(rim)
  rim = vm.op("filterHP", {"frequency": 200, "Q": 0.5, "reset": onset})(rim * envA)
  mix += rim

# snare: drum voice (VCO-1 + VCO-2, ~20ms pitch bend) plus snappy noise
onset = kit.snare.onset
envA = vm.op("envExp", {"reset": onset, "decay": (.01 + 0.4 * unitLength)})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"reset": onset, "decay": 0.02})
  env2 = vm.op("envExp", {"reset": onset, "decay": (.01 + 0.08 * unitLength)})
  freq = (175 + 75 * envF) * (.5 + unitPitch)
  sin  = vm.op("oscShape", {"frequency": freq, "shape": unitShape, "reset": onset})
  sin2 = vm.op("oscShape", {"frequency": 1.97 * freq, "shape": unitShape, "reset": onset})
  # snappy: high-passed noise combined with a low-pass/band path, as drawn
  envN = vm.op("envExp", {"reset": onset, "decay": (.01 + 0.5 * unitLength)})
  noiBP = vm.op("filterBP", {"frequency": 6e3, "Q": 0.8, "reset": onset})(noise)
  mix += sin * (envA * 0.45) + sin2 * (env2 * 0.2) + noiBP * envN

# clap: shared noise through a band-pass, burst envelope (ENV1 generator)
onset = kit.clap.onset
envR = vm.op("envExp", {"reset": onset, "decay": 0.015, "repeats": 2, "repeatTime": 0.015})
envD = vm.op("envExp", {"reset": onset, "decay": .04 + 0.3 * unitLength, "resetTime": -0.035})
envA = envR + envD
with vm.when(envA > 1e-3):
  noiBP = vm.op("filterBP", {"frequency": 500 + 1e3 * unitPitch, "Q": 1.2, "reset": onset})(noise)
  mix += noiBP * envA

# toms: lo/mid/hi, each VCO-1/VCO-2 with pitch bend, DECAY and a TOM NOISE click
for t in range(3):
  onset = (kit.tom_lo, kit.tom_mid, kit.tom_hi)[t].onset
  envA = vm.op("envExp", {"reset": onset, "decay": (.02 + 0.5 * unitLength)})
  with vm.when(envA > 1e-3):
    envF = vm.op("envExp", {"reset": onset, "decay": 0.03})
    env2 = vm.op("envExp", {"reset": onset, "decay": 0.02})
    freq = (85 + 40 * t + 40 * envF) * (.5 + unitPitch)
    sin  = vm.op("oscShape", {"frequency": freq, "shape": unitShape, "reset": onset})
    sin2 = vm.op("oscShape", {"frequency": 2.02 * freq, "shape": unitShape, "reset": onset})
    clickEnv = vm.op("envExp", {"reset": onset, "decay": 0.006})
    click = vm.op("filterHP", {"frequency": 800 + 400 * t, "Q": 0.5, "reset": onset})(noise)
    mix += sin * envA + sin2 * (env2 * 0.3) + click * (clickEnv * 0.35)

# hi-hats: sampled on the real machine; closed/open share data and choke,
# only the decay differs (see header). Approximated with filtered noise.
ch_on, oh_on = kit.chh.onset, kit.ohh.onset
hatOpen = vm.value(0)
with vm.when(oh_on):
  hatOpen.write(1)
with vm.when(ch_on):
  hatOpen.write(0)

envA = vm.op("envExp", {"reset": ch_on + oh_on, "decay": (.01 + hatOpen * (0.12 + 0.6 * unitLength) + 0.04 * unitLength)})
with vm.when(envA > 1e-3):
  hhHP = vm.op("filterHP", {"frequency": 9e3, "Q": 0.5, "reset": ch_on + oh_on})(noise)
  mix += hhHP * (envA * 0.3)

# crash: sampled, envelope baked into the ROM; long bright wash
onset = kit.crash.onset
envA = vm.op("envExp", {"reset": onset, "decay": (0.4 + 2.5 * unitLength)})
with vm.when(envA > 1e-3):
  crHP = vm.op("filterHP", {"frequency": 6e3, "Q": 0.5, "reset": onset})(noise)
  mix += crHP * (envA * 0.35)

# ride: sampled, shorter than crash, with a resonant stick/bell ping
onset = kit.ride.onset
envA = vm.op("envExp", {"reset": onset, "decay": (0.08 + 0.6 * unitLength)})
with vm.when(envA > 1e-3):
  envP = vm.op("envExp", {"reset": onset, "decay": 0.03})
  rdHP = vm.op("filterHP", {"frequency": 7e3, "Q": 0.5, "reset": onset})(noise)
  rdBP = vm.op("filterBP", {"frequency": 6200, "Q": 3, "reset": onset})(noise)
  mix += rdHP * (envA * 0.25) + rdBP * (envP * 0.2)

vm.op("audioOut", mix)
