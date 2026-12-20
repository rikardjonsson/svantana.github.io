import audioVM

vm = audioVM.VM()
midi = vm.midi()
kit = midi.kit(["kick", "snare", "clap", "chh", "ohh", "tomlo", "tommid", "tomhi", "rim"])

pitch = vm.control("pitch", 0.8, range=[0.5, 2])
length = vm.control("length", 0.6, range=[0.2, 3])

mix = vm.op("buffer")
noise = vm.op("oscNoise")

pads = [
    ("kick", 150, 45, 0.4, 0.0, 0),
    ("snare", 220, 120, 0.15, 0.55, 1800),
    ("clap", 0, 0, 0.25, 1.0, 1200),
    ("chh", 0, 0, 0.05, 1.0, 8000),
    ("ohh", 0, 0, 0.3, 1.0, 8000),
    ("tomlo", 160, 90, 0.3, 0.05, 800),
    ("tommid", 220, 130, 0.25, 0.05, 1000),
    ("tomhi", 320, 200, 0.2, 0.05, 1400),
    ("rim", 1700, 1500, 0.03, 0.3, 2500),
]

for name, f0, f1, decay, namt, nhz in pads:
    onset = getattr(kit, name).onset
    envA = vm.op("envExp", {"reset": onset, "decay": decay * length})
    envF = vm.op("envExp", {"reset": onset, "decay": 0.04})
    sig = 0
    if f0 > 0:
        freq = (f1 + (f0 - f1) * envF) * pitch
        body = vm.op("oscSin", {"frequency": freq, "reset": onset})
        sig = sig + body * (1 - namt)
    if namt > 0:
        noi = vm.op("filterLP", {"frequency": 4000})(noise)
        sig = sig + noi * namt
    mix += sig * envA * 0.7

mix = vm.op("saturation", {"pre-gain": 2.0, "post-gain": 0.5})(mix)
vm.op("audioOut", mix)
