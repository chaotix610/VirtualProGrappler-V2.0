#!/usr/bin/env bash
# Reproduce the RAW is WAR arena alignment packet end to end.
#
#   docs/animations/raw-arena-alignment-packet/scripts/run_all.sh [work-dir]
#
# Writes intermediate files (sim fixtures, raw PNG tiles, Babylon JSON) to work-dir (default: a new temp dir) and
# only these packet files: analysis.json, screenshots/*.jpg. Touches no tracked file outside the packet: Vite and
# Vitest caches go to the OS temp dir, Python never writes bytecode, Blender runs --factory-startup in background.
# Needs: npm deps (Vitest, Vite, Playwright 1.64), /opt/blender/blender (5.0.1), Python 3 + numpy + Pillow,
# Chromium 1254 (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH; defaults to the Playwright cache below).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
PACKET="$(cd "$HERE/.." && pwd)"
WORK="${1:-$(mktemp -d -t vpg-raw-arena-XXXXXX)}"
mkdir -p "$WORK"
export PYTHONDONTWRITEBYTECODE=1
export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="${PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH:-$HOME/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome}"
BLENDER="${BLENDER:-/opt/blender/blender}"
cd "$REPO"

echo "1/6 simulation fixtures (real Match + StrikePreview)"
PROBE_OUT="$WORK/sim_fixtures.json" npx vitest run --config "$HERE/vitest.probe.config.mts" --maxWorkers=1
echo "2/6 GLB landmarks, candidates, character contacts"
python3 -B "$HERE/measure.py" "$WORK/sim_fixtures.json" "$WORK/analysis.json"
echo "3/6 Babylon.js audit + renders in headless Chromium"
node "$HERE/babylon_probe.mjs" "$WORK/analysis.json" "$WORK/sim_fixtures.json" "$WORK/babylon" B2 > "$WORK/babylon.log"
echo "4/6 analysis.json with the Babylon runtime summary"
python3 -B "$HERE/measure.py" "$WORK/sim_fixtures.json" "$PACKET/analysis.json" "--babylon=$WORK/babylon/babylon_probe.json"
echo "5/6 Blender 5.0.1 Workbench tiles"
"$BLENDER" -b --factory-startup --python "$HERE/blender_render.py" -- "$PACKET/analysis.json" "$WORK/sim_fixtures.json" "$WORK/blender" > "$WORK/blender.log" 2>&1
grep -q "^BLENDER 5.0.1" "$WORK/blender.log"
echo "6/6 contact sheets"
python3 -B "$HERE/build_sheets.py" "$PACKET/analysis.json" "$WORK/blender" "$WORK/babylon" "$PACKET/screenshots"
python3 -B "$HERE/camera_search.py" > "$WORK/camera_search.txt"
echo "done: $PACKET/analysis.json, $PACKET/screenshots/*.jpg (work files in $WORK)"
