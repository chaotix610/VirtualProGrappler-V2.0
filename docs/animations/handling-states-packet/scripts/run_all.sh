#!/usr/bin/env bash
# Reproduces every number and both contact sheets of the handling-states packet (58/59, 60/61, 89/90).
#
#   docs/animations/handling-states-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default
# /opt/blender/blender, run headless with --factory-startup). No Node packages are needed. Intermediate files go to
# work_dir (default: a new OS temp dir). Only analysis.json, proposed-catalog-manifest.json and screenshots/*.jpg
# inside the packet directory are written in the repository.
#
# Reused read-only from other packets: the glTF decoder (docs/characters/skinned-renderer-rig-packet/scripts/
# rig_tools.py), the joints-only scanner (docs/animations/back-hold-run-option-packet/scripts/scan.py) and the
# Workbench tile renderer (docs/animations/rope-throw-roll-in-packet/scripts/blender_tool.py).
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/handling-states-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
RENDER=docs/animations/rope-throw-roll-in-packet/scripts/blender_tool.py
W=${1:-$(mktemp -d -t vpg-handling-XXXXXX)}
mkdir -p "$W/raw"
echo "work dir: $W"

python3 -I $S/glb_index.py "$W"      # every GLB's file id, path and catalog / runtime-map entry
python3 -I $S/facts.py "$W"          # 0x0800/0x1000 records, masters, slots, wrestlers, reversals, timing
python3 -I $S/scan.py "$W"           # all GLBs: cornered start poses, carry-loop poses in any frame
python3 -I $S/carry.py "$W"          # carry phases, seams, fitted placements, speeds, destinations, exits
python3 -I $S/corner.py "$W"         # 58/59 / 60/61 candidates and the pairing calibration
python3 -I $S/tiles.py "$W" carry
python3 -I $S/tiles.py "$W" corner
for sheet in carry corner; do
  "$BLENDER" -b --factory-startup --python $RENDER -- render \
    "$W/render_$sheet.npz" "$W/render_$sheet.json" "$W/raw" > "$W/blender_$sheet.log" 2>&1 \
    || { tail -20 "$W/blender_$sheet.log"; exit 1; }
  grep -E "^(Blender|rendered)" "$W/blender_$sheet.log" || true
done
python3 -I $S/build_sheet.py "$W/raw" carry $PKT/screenshots/carry_chains.jpg
python3 -I $S/build_sheet.py "$W/raw" corner $PKT/screenshots/corner_candidates.jpg
python3 -I $S/build_outputs.py "$W" $PKT/analysis.json

# Headless Blender ignores PYTHONDONTWRITEBYTECODE; drop any bytecode it left in tracked doc folders.
rm -rf docs/characters/skinned-renderer-rig-packet/scripts/__pycache__ \
  docs/animations/back-hold-run-option-packet/scripts/__pycache__ \
  docs/animations/rope-throw-roll-in-packet/scripts/__pycache__ $S/__pycache__
echo "done: $PKT/analysis.json, $PKT/proposed-catalog-manifest.json, $PKT/screenshots/carry_chains.jpg, $PKT/screenshots/corner_candidates.jpg"
