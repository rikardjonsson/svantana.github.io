#!/usr/bin/env bash
set -euo pipefail

soap_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
repo_dir="$(cd -- "$soap_dir/.." && pwd)"
output_dir="$soap_dir/engine"
mkdir -p "$output_dir"

cache_dir="${EM_CACHE:-${TMPDIR:-/tmp}/soap-emscripten-cache}"
mkdir -p "$cache_dir"
export EM_CACHE="$(cd "$cache_dir" && pwd -P)"

em++ \
  "$soap_dir/cpp/SoapEngine.cpp" \
  "$soap_dir/cpp/SoapEmscripten.cpp" \
  "$repo_dir/audioVM/cpp/AudioVM.cpp" \
  -I "$repo_dir/audioVM/cpp" \
  -I "$soap_dir/cpp" \
  --std=c++17 \
  -O3 \
  -s MODULARIZE=1 \
  -s EXPORT_ES6=1 \
  -s EXPORT_NAME=createSoapEngine \
  -s ENVIRONMENT=web,worker \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s DISABLE_EXCEPTION_CATCHING=0 \
  -s FILESYSTEM=0 \
  -s NO_EXIT_RUNTIME=1 \
  -s INCOMING_MODULE_JS_API='["wasmBinary"]' \
  -s EXPORTED_FUNCTIONS='["_malloc","_free"]' \
  -s EXPORTED_RUNTIME_METHODS='["HEAPU8"]' \
  --no-entry \
  -o "$output_dir/soap.js"

wasm_bytes="$(wc -c < "$output_dir/soap.wasm")"
js_bytes="$(wc -c < "$output_dir/soap.js")"
total_bytes=$((wasm_bytes + js_bytes))
printf 'Generated Wasm + JS: %.1f KB\n' "$(awk "BEGIN { print $total_bytes / 1000 }")"
