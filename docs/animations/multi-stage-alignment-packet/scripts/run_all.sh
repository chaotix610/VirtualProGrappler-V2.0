#!/usr/bin/env bash
# Reproduce the multi-stage arena alignment packet (RAW is WAR, Royal Rumble, Monday Nitro) end to end.
#
#   docs/animations/multi-stage-alignment-packet/scripts/run_all.sh [work-dir]
#
# Writes intermediate files (sim fixtures, pass-1 analysis, NullEngine and Chromium JSON, raw PNG tiles, logs) to
# work-dir (default: a new directory under /tmp) and only these packet files: analysis.json, screenshots/*.jpg.
# Touches no tracked file outside the packet: Vite and Vitest caches go to the OS temp dir with the Vitest fs-module
# cache off, Python never writes bytecode, Blender runs --factory-startup in the background and saves no .blend.
# Needs: npm deps (Vitest 5, Vite, Playwright 1.64), /opt/blender/blender (5.0.1), Python 3 + numpy + Pillow,
# Chromium 1254 (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH; defaults to the Playwright cache below).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
PACKET="$(cd "$HERE/.." && pwd)"
WORK="${1:-$(mktemp -d /tmp/vpg-multi-stage-XXXXXX)}"
mkdir -p "$WORK"
export PYTHONDONTWRITEBYTECODE=1
export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="${PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH:-$HOME/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome}"
BLENDER="${BLENDER:-/opt/blender/blender}"
cd "$REPO"

echo "1/7 simulation fixtures (the RAW packet's read-only probe: real Match + StrikePreview)"
PROBE_OUT="$WORK/sim_fixtures.json" npx vitest run \
  --config docs/animations/raw-arena-alignment-packet/scripts/vitest.probe.config.mts --maxWorkers=1 > "$WORK/sim_probe.log" 2>&1
echo "2/7 GLB audit, stage-keyed presets, residuals, camera clearance (pass 1)"
python3 -B "$HERE/measure_stages.py" "$WORK/sim_fixtures.json" "$WORK/analysis.json"
echo "3/7 strict loadArena audit of every bundled + user arena (Babylon NullEngine)"
PROBE_ANALYSIS="$WORK/analysis.json" PROBE_OUT="$WORK/strict_load.json" npx vitest run \
  --config "$HERE/vitest.probe.config.mts" --maxWorkers=1 > "$WORK/strict_probe.log" 2>&1
echo "4/7 Babylon.js renders in headless Chromium"
node "$HERE/babylon_probe.mjs" "$WORK/analysis.json" "$WORK/sim_fixtures.json" "$WORK/babylon" > "$WORK/babylon.log"
echo "5/7 analysis.json with the strict-load and Chromium summaries (pass 2)"
python3 -B "$HERE/measure_stages.py" "$WORK/sim_fixtures.json" "$PACKET/analysis.json" \
  "--strict=$WORK/strict_load.json" "--babylon=$WORK/babylon/babylon_probe.json"
echo "6/7 Blender 5.0.1 Workbench tiles"
"$BLENDER" -b --factory-startup --python "$HERE/blender_render.py" -- "$PACKET/analysis.json" "$WORK/sim_fixtures.json" "$WORK/blender" > "$WORK/blender.log" 2>&1
grep -q "^BLENDER 5.0.1" "$WORK/blender.log"
echo "7/7 contact sheets"
python3 -B "$HERE/build_sheets.py" "$PACKET/analysis.json" "$WORK/blender" "$WORK/babylon" "$PACKET/screenshots"
echo "done: $PACKET/analysis.json, $PACKET/screenshots/*.jpg (work files in $WORK)"
