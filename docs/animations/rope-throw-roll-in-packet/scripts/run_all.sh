#!/usr/bin/env bash
# Reproduces every number and the contact sheet of the rope throw / roll-in packet (under a minute).
#
#   docs/animations/rope-throw-roll-in-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default
# /opt/blender/blender). Reuses the joints-only decoder in docs/animations/back-hold-run-option-packet/scripts.
# Intermediate files go to work_dir (default: a new OS temp dir). Only analysis.json and screenshots/*.jpg inside the
# packet directory are written in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/rope-throw-roll-in-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
W=${1:-$(mktemp -d -t vpg-rope-throw-XXXXXX)}
mkdir -p "$W/raw"
echo "work dir: $W"

python3 -I $S/identity_endings.py "$W"
python3 -I $S/rope_geometry.py "$W" > "$W/rope_geometry.log"
python3 -I $S/tiles.py "$W" 0.50 0.65
"$BLENDER" -b --factory-startup --python $S/blender_tool.py -- render "$W/render_rope.npz" "$W/render_rope.json" "$W/raw"
python3 -I $S/build_sheet.py "$W/raw" rope $PKT/screenshots/rope_throw_roll_in.jpg
python3 -I $S/build_outputs.py "$W" $PKT/analysis.json
