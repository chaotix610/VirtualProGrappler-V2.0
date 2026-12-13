#!/usr/bin/env bash
# Reproduces every number and the contact sheet of the back-hold Run option packet (under a minute).
#
#   docs/animations/back-hold-run-option-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Node 22 + the repo's npm dependencies, Python >= 3.11 with numpy and Pillow,
# and Blender 5.0.1 at $BLENDER (default /opt/blender/blender). Intermediate files go to work_dir (default: a new
# OS temp dir). Only analysis.json and screenshots/*.jpg inside the packet directory are written in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/back-hold-run-option-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
W=${1:-$(mktemp -d -t vpg-back-hold-XXXXXX)}
mkdir -p "$W/raw"
echo "work dir: $W"

# Current behavior of each lock-up option button (StrikePreview + Match, read-only).
PROBE_OUT="$W/option_gaps.json" npx vitest run --config $S/vitest.probe.config.mts

python3 -I $S/survey.py "$W"
python3 -I $S/scan.py "$W"
python3 -I $S/chains.py "$W"
python3 -I $S/tiles.py "$W" candidates 11909 11917 11933 11935 11941 11929 11937 11945 11947 11949
"$BLENDER" -b --factory-startup --python $S/blender_tool.py -- render \
  "$W/render_candidates.npz" "$W/render_candidates.json" "$W/raw"
python3 -I $S/build_sheet.py "$W/raw" candidates $PKT/screenshots/lockup_family_classification.jpg
python3 -I $S/build_outputs.py "$W" $PKT/analysis.json
