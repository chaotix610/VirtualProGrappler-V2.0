#!/usr/bin/env bash
# Reproduces every number and contact sheet of the BLEND-D9-D3 pin kick-out packet (well under a minute).
#
#   docs/animations/pin-kickout-turn-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Node 22 + the repo's npm dependencies, Python >= 3.11 with numpy and Pillow,
# and Blender 5.0.1 at $BLENDER (default /opt/blender/blender). Intermediate files go to work_dir (default: a new
# OS temp dir); the Vitest/Vite cache goes to the OS temp dir. Only analysis.json and screenshots/*.jpg inside the
# packet directory are written in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/pin-kickout-turn-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
W=${1:-$(mktemp -d -t vpg-pin-kickout-XXXXXX)}
mkdir -p "$W/out" "$W/raw" "$W/sheets"
echo "work dir: $W"

# Runtime recordings (StrikePreview + Match): 4 approaches x 4 headings, kick-out, rope break and rollover control.
PROBE_OUT="$W/kickout_recordings.json" npx vitest run --config $S/vitest.probe.config.mts

# Seam measurements, counterfactual turns/rebase, skinned meshes for Blender.
python3 -I $S/seam_analysis.py "$W/kickout_recordings.json" "$W/out"

# Blender: BVH actor/receiver overlap and Workbench tiles.
"$BLENDER" -b --factory-startup --python $S/blender_tool.py -- overlap \
  "$W/out/render_tiles.npz" "$W/out/render_tiles.json" "$W/out/overlap.json"
"$BLENDER" -b --factory-startup --python $S/blender_tool.py -- render \
  "$W/out/render_tiles.npz" "$W/out/render_tiles.json" "$W/raw"

python3 -I $S/build_sheet.py "$W/raw" $PKT/screenshots "$W/out/seams.json"
python3 -I $S/build_outputs.py "$W/out" "$W/kickout_recordings.json" $PKT/analysis.json
