import audioVM

# TR-909 voice DSP derived from the TR-909 Service Notes (15 Jun 1984),
# "Analog Voice Generators" / "Digital Voice Generators" circuit descriptions
# and the Voicing Board diagram:
#  - Bass drum, snare drum and toms share one VCO family (VCO-1 triangle plus
#    a higher VCO-2, phase-reset together) and a common control-voltage
#    generator that bends pitch for ~20 ms on trigger. Each voice nevertheless
#    has its own amplitude/decay envelope (ENV1/2/3).
#  - One shared quasi-random noise generator (two cascaded 32-stage shift
#    registers) feeds snare "snappy", clap and the tom/bass attack clicks, so
#    snare and clap played together phase against each other. A single
#    oscNoise here reproduces that behaviour.
#  - Snare = drum voice (VCO-1/VCO-2, TONE) + snappy (noise through high- and
#    low-pass paths, ENV5), not a drum voice plus a single filtered noise.
#  - Bass drum has separate DECAY and ATTACK envelopes; ATTACK gates the
#    click transient. Toms likewise have a TOM NOISE click at the attack.
#  - Rim shot is a trigger pulse ringing two resonant band-pass filters
#    (F1/F2 on the diagram), not two oscillators.
#  - Hi-hat, crash and ride are digital on the real machine: 6-bit PCM
#    recordings in ROM (HN61256P C43 hi-hat, C42 crash, C44 ride) clocked out
#    through counters and an anti-log VCA. AudioVM has no sample playback, so
#    they are approximated below with the shared noise through high-pass
#    filters, plus a resonant ping on the ride. The hi-hat keeps the
#    separate closed/open decay behaviour (the ROM data is common; only the
#    envelope charging path changes).
#  - No cowbell, clave, maracas or congas: those 808 voices are gone.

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
envA = vm.op("envExp", {"gate": onset, "decay": (.005 + 0.6 * unitLength)})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"gate": onset, "decay": 0.02})
  env2 = vm.op("envExp", {"gate": onset, "decay": 0.015})
  freq = (48 + 110 * envF) * (.5 + unitPitch)
  sin  = vm.op("oscShape", {"frequency": freq, "shape": unitShape, "reset": onset})
  sin2 = vm.op("oscShape", {"frequency": 2.02 * freq, "shape": unitShape, "reset": onset})
  clickEnv = vm.op("envExp", {"gate": onset, "decay": 0.004})
  click = vm.op("filterHP", {"frequency": 1500, "Q": 0.5, "reset": onset})(noise)
  mix += sin * (envA * 0.75) + sin2 * (env2 * 0.25) + click * (clickEnv * 0.5)

# rimshot: short pulse through two resonant band-pass filters (F1/F2)
onset = kit.rimshot.onset
envA = vm.op("envExp", {"gate": onset, "decay": (.01 + 0.1 * unitLength)})
with vm.when(envA > 1e-3):
  pingEnv = vm.op("envExp", {"gate": onset, "decay": 0.003})
  ping = noise * pingEnv
  bp1 = vm.op("filterBP", {"frequency": 1700, "Q": 2, "reset": onset})(ping)
  bp2 = vm.op("filterBP", {"frequency": 470, "Q": 2, "reset": onset})(ping)
  mix += (bp1 * 0.7 + bp2 * 0.5) * envA

# snare: drum voice (VCO-1 + VCO-2, ~20ms pitch bend) plus snappy noise
onset = kit.snare.onset
envA = vm.op("envExp", {"gate": onset, "decay": (.01 + 0.4 * unitLength)})
with vm.when(envA > 1e-3):
  envF = vm.op("envExp", {"gate": onset, "decay": 0.02})
  env2 = vm.op("envExp", {"gate": onset, "decay": (.01 + 0.08 * unitLength)})
  freq = (175 + 75 * envF) * (.5 + unitPitch)
  sin  = vm.op("oscShape", {"frequency": freq, "shape": unitShape, "reset": onset})
  sin2 = vm.op("oscShape", {"frequency": 1.97 * freq, "shape": unitShape, "reset": onset})
  # snappy: high-passed noise combined with a low-pass/band path, as drawn
  envN = vm.op("envExp", {"gate": onset, "decay": (.01 + 0.25 * unitLength)})
  noiHP = vm.op("filterHP", {"frequency": 4500, "Q": 0.5, "reset": onset})(noise)
  noiBP = vm.op("filterBP", {"frequency": 1800, "Q": 1, "reset": onset})(noise)
  mix += sin * (envA * 0.45) + sin2 * (env2 * 0.2) + (noiHP + noiBP) * (envN * 0.5)

# clap: shared noise through a band-pass, burst envelope (ENV1 generator)
onset = kit.clap.onset
envA = vm.op("envExp", {"gate": onset, "decay": (.005 + 0.1 * unitLength), "repeats": 3, "repeatTime": 0.012})
with vm.when(envA > 1e-3):
  noiBP = vm.op("filterBP", {"frequency": 500 + 1e3 * unitPitch, "Q": 1.5, "reset": onset})(noise)
  mix += noiBP * envA

# toms: lo/mid/hi, each VCO-1/VCO-2 with pitch bend, DECAY and a TOM NOISE click
for t in range(3):
  onset = (kit.tom_lo, kit.tom_mid, kit.tom_hi)[t].onset
  envA = vm.op("envExp", {"gate": onset, "decay": (.02 + 0.5 * unitLength)})
  with vm.when(envA > 1e-3):
    envF = vm.op("envExp", {"gate": onset, "decay": 0.03})
    env2 = vm.op("envExp", {"gate": onset, "decay": 0.02})
    freq = (85 + 40 * t + 40 * envF) * (.5 + unitPitch)
    sin  = vm.op("oscShape", {"frequency": freq, "shape": unitShape, "reset": onset})
    sin2 = vm.op("oscShape", {"frequency": 2.02 * freq, "shape": unitShape, "reset": onset})
    clickEnv = vm.op("envExp", {"gate": onset, "decay": 0.006})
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

envA = vm.op("envExp", {"gate": ch_on + oh_on, "decay": (.01 + hatOpen * (0.12 + 0.6 * unitLength) + 0.04 * unitLength)})
with vm.when(envA > 1e-3):
  hhHP = vm.op("filterHP", {"frequency": 9e3, "Q": 0.5, "reset": ch_on + oh_on})(noise)
  mix += hhHP * (envA * 0.3)

# crash: sampled, envelope baked into the ROM; long bright wash
onset = kit.crash.onset
envA = vm.op("envExp", {"gate": onset, "decay": (0.4 + 2.5 * unitLength)})
with vm.when(envA > 1e-3):
  crHP = vm.op("filterHP", {"frequency": 6e3, "Q": 0.5, "reset": onset})(noise)
  mix += crHP * (envA * 0.35)

# ride: sampled, shorter than crash, with a resonant stick/bell ping
onset = kit.ride.onset
envA = vm.op("envExp", {"gate": onset, "decay": (0.08 + 0.6 * unitLength)})
with vm.when(envA > 1e-3):
  envP = vm.op("envExp", {"gate": onset, "decay": 0.03})
  rdHP = vm.op("filterHP", {"frequency": 7e3, "Q": 0.5, "reset": onset})(noise)
  rdBP = vm.op("filterBP", {"frequency": 6200, "Q": 3, "reset": onset})(noise)
  mix += rdHP * (envA * 0.25) + rdBP * (envP * 0.2)

vm.op("audioOut", mix)
