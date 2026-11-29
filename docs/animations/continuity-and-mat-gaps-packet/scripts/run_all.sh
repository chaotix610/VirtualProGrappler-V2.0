#!/usr/bin/env bash
# Reproduces every number and contact sheet of the continuity & mat-gaps packet (about 6 minutes).
#
#   docs/animations/continuity-and-mat-gaps-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Node 22 + the repo's npm dependencies, Python >= 3.11 with numpy and Pillow,
# and Blender 5.0.1 at $BLENDER (default /opt/blender/blender). Intermediate files go to work_dir (default: a new
# OS temp dir); the Vitest/Vite cache goes to the OS temp dir. Only analysis.json, proposed-catalog-manifest.json
# and screenshots/*.jpg inside the packet directory are written in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/continuity-and-mat-gaps-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
W=${1:-$(mktemp -d -t vpg-continuity-XXXXXX)}
mkdir -p "$W/out" "$W/raw"
echo "work dir: $W"

# Part A: real 30 Hz simulation recordings (Match + StrikePreview), then transition audit + blend sweep.
PROBE_OUT="$W/sim_recordings.json" npx vitest run --config $S/vitest.probe.config.mts
python3 -I $S/continuity.py "$W/sim_recordings.json" "$W/out"

# Part B: GLB survey (drag, crawl search, 153), Blender BVH placement study, clearance and catalog proposals.
python3 -I $S/mat_gaps.py "$W/out"
"$BLENDER" -b --factory-startup --python $S/blender_tool.py -- study \
  "$W/out/mat_meshes.npz" "$W/out/mat_meshes.json" "$W/out/mat_gaps.json" "$W/out/drag_bvh.json"
python3 -I $S/mat_finalize.py "$W/out" "$W/sim_recordings.json"

# Contact sheets.
python3 -I $S/tiles.py "$W/out"
for sheet in blending_comparison ground_drag_approaches roll_153_variants; do
  "$BLENDER" -b --factory-startup --python $S/blender_tool.py -- render \
    "$W/out/render_$sheet.npz" "$W/out/render_$sheet.json" "$W/raw"
done
python3 -I $S/build_sheets.py "$W/out" "$W/raw" $PKT/screenshots

# Machine-readable outputs.
python3 -I $S/build_outputs.py "$W/out" "$W/sim_recordings.json"
