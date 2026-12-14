#!/usr/bin/env bash
# Rebuilds the lock-up spins packet from the repository root:
#
#     docs/animations/lockup-spins-packet/scripts/run_all.sh [work_dir]
#
# Intermediate files (facts/measure/scan/overlap JSON, render specs, raw tiles) go to work_dir (default: a new
# temporary directory, kept for inspection). Only screenshots/*.jpg and analysis.json are written into the packet.
# Headless Blender 5.0.1 only (BLENDER=/opt/blender/blender by default); never the Blender MCP socket.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/lockup-spins-packet
S=$PKT/scripts
BH=docs/animations/back-hold-run-option-packet/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
[ -f "$S/run_all.sh" ] || { echo "run from the repository root" >&2; exit 2; }
W=${1:-$(mktemp -d -t vpg-lockup-spins-XXXXXX)}
mkdir -p "$W/raw" "$PKT/screenshots"
cleanup() { rm -rf docs/characters/skinned-renderer-rig-packet/scripts/__pycache__ "$BH/__pycache__" "$S/__pycache__"; }
trap cleanup EXIT

python3 -I "$S/facts.py" "$W" > "$W/facts.log"
python3 -I "$S/measure.py" "$W"
python3 -I "$S/scan.py" "$W"
python3 -I "$S/tiles.py" "$W"
"$BLENDER" -b --factory-startup --python "$BH/blender_tool.py" -- \
  overlap "$W/render_overlap.npz" "$W/render_overlap.json" "$W/overlap.json" 2>&1 | grep -E "^overlap:|Error" || true
[ -s "$W/overlap.json" ] || { echo "Blender overlap failed" >&2; exit 1; }
rm -f "$W"/raw/*.png
for sheet in side top seams; do
  "$BLENDER" -b --factory-startup --python "$BH/blender_tool.py" -- \
    render "$W/render_$sheet.npz" "$W/render_$sheet.json" "$W/raw" 2>&1 | grep -E "^render|Error" || true
done
python3 -I "$S/build_sheet.py" "$W/raw" "$PKT/screenshots"
python3 -I "$S/build_outputs.py" "$W" "$PKT/analysis.json"
echo "work dir: $W"
