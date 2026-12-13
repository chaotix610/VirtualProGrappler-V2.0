#!/usr/bin/env bash
# Reproduces the surface collision packet's numbers and contact sheet (under half a minute).
#
#   docs/animations/surface-collision-packet/scripts/run_all.sh [work_dir]
#
# Needs Python >= 3.11 with numpy and Pillow and Blender 5.0.1 at $BLENDER (default /opt/blender/blender). Reuses the
# back-hold packet's decoder and the rope throw packet's Blender and sheet tools. Writes only analysis.json and
# screenshots/*.jpg inside the packet directory.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/surface-collision-packet
S=$PKT/scripts
R=docs/animations/rope-throw-roll-in-packet/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
W=${1:-$(mktemp -d -t vpg-surface-XXXXXX)}
mkdir -p "$W/raw"
python3 -I $S/surface.py "$W"
"$BLENDER" -b --factory-startup --python $R/blender_tool.py -- render "$W/render_surface.npz" "$W/render_surface.json" "$W/raw"
python3 -I $R/build_sheet.py "$W/raw" surface $PKT/screenshots/whip_impact_chains.jpg
cp "$W/surface.json" $PKT/analysis.json
