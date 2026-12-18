import audioVM

vm = audioVM.VM()

# The detector sees peaks before their delayed audio reaches the output.  Its
# zero attack catches those peaks immediately; release keeps attenuation in
# place while the corresponding delayed samples pass through.
ceiling = vm.control("ceiling", 0.9, range=[0.01, 1])
lookahead = vm.control("lookahead ms", 5, range=[0, 20]) * 1e-3
attack = vm.control("attack ms", 5, range=[0, 20]) * 1e-3
release = vm.control("release ms", 60, range=[1, 500]) * 1e-3

signal = vm.op("audioIn")
envelope = vm.op("envFollow", {"input": signal, "attack": attack, "release": release})
gain = ceiling / vm.op("max", [envelope, ceiling])

# Keep the capacity independent of the adjustable look-ahead time.  Changes
# to the control use sample-delay's short crossfade, avoiding clicks.
delayed = vm.op("sample-delay", {"input": signal, "time": lookahead, "max": 0.02})
vm.op("audioOut", delayed * gain)
