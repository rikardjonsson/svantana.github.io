import audioVM
vm = audioVM.VM()

bass = vm.add("../synth/acid bass.py", name="synth")
reverb = vm.add("../fx/reverbFDN.py")(bass)

vm.op("audioOut", reverb)
