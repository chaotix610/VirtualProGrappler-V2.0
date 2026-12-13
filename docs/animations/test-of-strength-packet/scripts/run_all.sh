#!/usr/bin/env bash
# Reproduces the Test of Strength packet: reference facts and the contact sheet (under a minute).
#
#   docs/animations/test-of-strength-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default
# /opt/blender/blender). Reuses the back-hold packet's survey, tile, render and sheet scripts. Only analysis.json and
# screenshots/test_of_strength_chain.jpg inside the packet directory are written in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/test-of-strength-packet
BH=docs/animations/back-hold-run-option-packet/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
W=${1:-$(mktemp -d -t vpg-tos-XXXXXX)}
mkdir -p "$W/raw"
echo "work dir: $W"
python3 -I $PKT/scripts/facts.py $PKT/analysis.json
python3 -I $BH/survey.py "$W"
python3 -I $BH/tiles.py "$W" tos 11945 11947 11949 15456 15458
"$BLENDER" -b --factory-startup --python $BH/blender_tool.py -- render "$W/render_tos.npz" "$W/render_tos.json" "$W/raw"
python3 -I $BH/build_sheet.py "$W/raw" tos $PKT/screenshots/test_of_strength_chain.jpg
# Blender's bundled Python ignores PYTHONDONTWRITEBYTECODE; remove the cache it leaves in the tracked rig scripts.
rm -rf docs/characters/skinned-renderer-rig-packet/scripts/__pycache__
