#!/usr/bin/env bash
# Reproduces the style-4 flurry rev 2/4 (t0=5) packet (under half a minute).
#
#   docs/animations/flurry-t0-5-packet/scripts/run_all.sh [work_dir]
#
# Needs Python >= 3.11 with numpy and Pillow and Blender 5.0.1 at $BLENDER (default /opt/blender/blender). Reuses the
# joints-only decoder of the back-hold packet and the Blender/sheet tools of the rope throw packet. Only analysis.json
# and screenshots/*.jpg inside the packet directory are written in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/flurry-t0-5-packet
S=$PKT/scripts
R=docs/animations/rope-throw-roll-in-packet/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
W=${1:-$(mktemp -d -t vpg-flurry-XXXXXX)}
mkdir -p "$W/raw"
python3 -I $S/flurry.py "$W"
"$BLENDER" -b --factory-startup --python $R/blender_tool.py -- render "$W/render_flurry.npz" "$W/render_flurry.json" "$W/raw"
python3 -I $R/build_sheet.py "$W/raw" flurry $PKT/screenshots/flurry_rev_2_of_4.jpg
cp "$W/flurry.json" $PKT/analysis.json
