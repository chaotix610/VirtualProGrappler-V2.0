#!/usr/bin/env bash
# Reproduce the shading pilot's exports and pilot_metrics.json (renders are
# made separately in the live Blender session with render_pilot.py).
#   bash docs/characters/wrestler-shading-pilot/run_pilot.sh [work_dir]
set -euo pipefail
cd "$(dirname "$0")/../../.."
PILOT=docs/characters/wrestler-shading-pilot
WORK=${1:-/tmp/vpg-shading-pilot}
BLENDER=${BLENDER:-/opt/blender/blender}
export PYTHONDONTWRITEBYTECODE=1
mkdir -p "$WORK"

"$BLENDER" -b --factory-startup --python "$PILOT/pilot_driver.py" -- --work "$WORK" --recommended A

python3 -I - "$WORK" <<'EOF'
import json, sys
work = sys.argv[1]
entries = []
for model in ("steve_austin", "aki_man", "cactus_jack"):
    entries.append({"id": model, "label": "original", "path": f"assets/characters/models/{model}.glb"})
    for preset in ("A", "B", "C"):
        entries.append({"id": model, "label": preset, "path": f"{work}/{model}_{preset}.glb"})
json.dump(entries, open(f"{work}/entries.json", "w"))
EOF
PILOT_GLBS="$WORK/entries.json" PILOT_OUT="$WORK/measure.json" \
  npx vitest run --config "$PILOT/vitest.pilot.config.ts"

python3 -I "$PILOT/merge_metrics.py" --work "$WORK"
find "$PILOT" -name __pycache__ -prune -exec rm -rf {} +
