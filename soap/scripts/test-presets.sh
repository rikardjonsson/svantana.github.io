#!/usr/bin/env bash
# Adapted from audioVM/scripts/test-presets.sh: builds the native test
# harnesses, runs the sequencer unit test, then compiles every
# soap/presets/*.py with the AudioVM Python builder and renders each
# patch through SoapEngine (fresh JSON in a temp dir, committed
# engine/presets/*.json are not touched).
set -euo pipefail

soap_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
repo_dir="$(cd -- "$soap_dir/.." && pwd)"
temp_dir="$(mktemp -d "${TMPDIR:-/tmp}/soap-presets.XXXXXX")"
trap 'rm -rf "$temp_dir"' EXIT
cd "$soap_dir"

"${CXX:-c++}" \
  -std=c++17 -O3 -ffast-math \
  -I "$repo_dir/audioVM/cpp" -I "$soap_dir/cpp" \
  "$soap_dir/cpp/SoapEngine.cpp" \
  "$repo_dir/audioVM/cpp/AudioVM.cpp" \
  "$soap_dir/tests/test_sequencer.cpp" \
  -o "$temp_dir/test-sequencer"

"${CXX:-c++}" \
  -std=c++17 -O3 -ffast-math \
  -I "$repo_dir/audioVM/cpp" -I "$soap_dir/cpp" \
  "$soap_dir/cpp/SoapEngine.cpp" \
  "$repo_dir/audioVM/cpp/AudioVM.cpp" \
  "$soap_dir/tests/test_presets.cpp" \
  -o "$temp_dir/test-presets"

"$temp_dir/test-sequencer"

presets=()
while IFS= read -r -d '' preset; do
  presets+=("$preset")
done < <(find presets -type f -name '*.py' -print0 | sort -z)

if ((${#presets[@]} == 0)); then
  echo "No preset files found in presets" >&2
  exit 1
fi

ops_total=0
controls_total=0
peak_total=0
rt_total=0
idle_total=0
header_name=name
header_ops='processed ops'
header_controls=controls
header_peak=peak
header_rt='RT (ppm)'
header_idle=idle
name_width=${#header_name}
ops_width=${#header_ops}
controls_width=${#header_controls}
peak_width=${#header_peak}
rt_width=${#header_rt}
idle_width=${#header_idle}
average_name=average
((${#average_name} > name_width)) && name_width=${#average_name}
for preset in "${presets[@]}"; do
  preset_name="${preset#presets/}"
  ((${#preset_name} > name_width)) && name_width=${#preset_name}
done

printf "%-${name_width}s  %${ops_width}s  %${controls_width}s  %${peak_width}s  %${rt_width}s  %${idle_width}s\n" \
  "$header_name" "$header_ops" "$header_controls" "$header_peak" "$header_rt" "$header_idle"
for preset in "${presets[@]}"; do
  preset_name="${preset#presets/}"
  preset_id="${preset_name%.py}"
  # Engine kind (1 mono, 2 poly, 3 kit) and a degree/pad that exercises
  # more than the root where useful. New presets need a case here only
  # if their prefix does not say what kind they are.
  case "$preset_id" in
    mono-saw)       kind=1; deg=2 ;;
    mono-square)    kind=1; deg=4 ;;
    mono-triangle)  kind=1; deg=7 ;;
    mono-*)         kind=1; deg=0 ;;
    poly-strings)   kind=2; deg=4 ;;
    poly-organ)     kind=2; deg=2 ;;
    poly-keys)      kind=2; deg=7 ;;
    poly-*)         kind=2; deg=0 ;;
    kit-acoustic)   kind=3; deg=1 ;;
    kit-lofi)       kind=3; deg=3 ;;
    kit-*)          kind=3; deg=0 ;;
    *) echo "unknown preset kind for $preset_id (name it mono-*, poly-* or kit-*)" >&2; exit 1 ;;
  esac
  program_json="$temp_dir/program.json"
  PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$repo_dir/audioVM/python" \
    python3 "$repo_dir/audioVM/tests/compile_preset.py" "$preset" > "$program_json"
  read -r ops controls <<< "$(python3 -c '
import json, sys
program = json.load(open(sys.argv[1]))["program"]
print(len(program), sum(1 for op in program if op.get("type") == "control"))
' "$program_json")"
  if ! result="$("$temp_dir/test-presets" "$program_json" "$kind" "$deg")"; then
    echo "FAIL: $preset_name" >&2
    exit 1
  fi
  IFS=$'\t' read -r peak rt idle <<< "$result"
  printf -v peak_fmt '%.4f' "$peak"
  printf -v rt_fmt '%.0f' "$rt"
  printf -v idle_fmt '%.0f' "$idle"
  printf "%-${name_width}s  %${ops_width}s  %${controls_width}s  %${peak_width}s  %${rt_width}s  %${idle_width}s\n" \
    "$preset_name" "$ops" "$controls" "$peak_fmt" "$rt_fmt" "$idle_fmt"
  ops_total=$((ops_total + ops))
  controls_total=$((controls_total + controls))
  peak_total="$(awk -v total="$peak_total" -v value="$peak" 'BEGIN { print total + value }')"
  rt_total="$(awk -v total="$rt_total" -v value="$rt" 'BEGIN { print total + value }')"
  idle_total="$(awk -v total="$idle_total" -v value="$idle" 'BEGIN { print total + value }')"
done

average_ops="$(awk -v total="$ops_total" -v count="${#presets[@]}" 'BEGIN { printf "%.1f", total / count }')"
average_controls="$(awk -v total="$controls_total" -v count="${#presets[@]}" 'BEGIN { printf "%.1f", total / count }')"
average_peak="$(awk -v total="$peak_total" -v count="${#presets[@]}" 'BEGIN { printf "%.4f", total / count }')"
average_rt="$(awk -v total="$rt_total" -v count="${#presets[@]}" 'BEGIN { printf "%.0f", total / count }')"
average_idle="$(awk -v total="$idle_total" -v count="${#presets[@]}" 'BEGIN { printf "%.0f", total / count }')"
printf "%-${name_width}s  %${ops_width}s  %${controls_width}s  %${peak_width}s  %${rt_width}s  %${idle_width}s\n" \
  "$average_name" "$average_ops" "$average_controls" "$average_peak" "$average_rt" "$average_idle"
