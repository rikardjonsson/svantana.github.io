#!/usr/bin/env python3
"""Compile soap/presets/*.py to AudioVM graph JSON under soap/engine/presets/.

Runs the native AudioVM Python builder (audioVM/python/audioVM.py) — no
Pyodide or network needed at runtime. Also writes manifest.json mapping
preset id -> {file, controls:[{name, index, default, range}]}.
"""

import json
import pathlib
import runpy
import sys

SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
SOAP_DIR = SCRIPT_DIR.parent
REPO_DIR = SOAP_DIR.parent
sys.path.insert(0, str(REPO_DIR / "audioVM" / "python"))

import audioVM  # noqa: E402


def main() -> None:
    presets_in = SOAP_DIR / "presets"
    presets_out = SOAP_DIR / "engine" / "presets"
    presets_out.mkdir(parents=True, exist_ok=True)

    manifest = {}
    for path in sorted(presets_in.glob("*.py")):
        preset_id = path.stem
        namespace = runpy.run_path(str(path))
        vm = namespace.get("vm")
        if vm is None or not hasattr(vm, "get_json"):
            raise RuntimeError(f"{path} did not create an audioVM VM named 'vm'")
        graph = vm.get_json()
        parsed = json.loads(graph)
        controls = []
        for op in parsed["program"]:
            if op.get("type") == "control":
                controls.append({
                    "name": op["id"],
                    "index": len(controls),
                    "default": op.get("input", 0),
                    "range": op.get("range", [0, 1]),
                })
        out_name = f"{preset_id}.json"
        (presets_out / out_name).write_text(graph)
        manifest[preset_id] = {"file": out_name, "controls": controls}
        print(f"{preset_id}: {len(controls)} controls")

    (presets_out / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(f"wrote {len(manifest)} presets -> {presets_out}")


if __name__ == "__main__":
    main()
