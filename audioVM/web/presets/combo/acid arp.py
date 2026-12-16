from audioVM import VM

vm = VM()
arp = vm.add("../midi/midi arp.py", name="arp")
synth = vm.add("../synth/acid bass.py", name="synth", midi={"midi": arp.midi_outputs["output"]})
vm.op("audioOut", synth)
