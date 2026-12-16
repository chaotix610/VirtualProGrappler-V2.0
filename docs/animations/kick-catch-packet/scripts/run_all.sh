#!/usr/bin/env bash
# Reproduces every number and contact sheet of the kick-catch packet (about three minutes).
#
#   docs/animations/kick-catch-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default
# /opt/blender/blender; headless, factory startup, nothing saved, no MCP socket). Intermediate files go to work_dir
# (default: a new OS temp dir, removed on success). Only analysis.json and screenshots/*.jpg inside the packet
# directory are written in the repository; __pycache__ directories created by imports are removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/kick-catch-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
PY="python3 -I -B"
if [ $# -ge 1 ]; then W=$1; KEEP=1; else W=$(mktemp -d -t vpg-kick-catch-XXXXXX); KEEP=0; fi
SHEETS="catch_pair catch_placement kick_entry followup_starts followup_overlap record170"

cleanup() {
  find docs/characters/skinned-renderer-rig-packet/scripts docs/animations/back-hold-run-option-packet/scripts "$S" \
    -name __pycache__ -type d -prune -exec rm -rf {} +
}
trap cleanup EXIT

bl() {  # bl <mode> <spec> <out>: one headless Blender run; fails the script on any Python error.
  if ! "$BLENDER" -b --factory-startup --python-exit-code 1 --python $S/blender_tool.py -- "$@" > "$W/blender.log" 2>&1; then
    tail -40 "$W/blender.log"; exit 1
  fi
  grep -E '^(fit|overlap|rendered)[: ]' "$W/blender.log" || true
}

mkdir -p "$W/raw"
echo "work dir: $W"
$PY $S/facts.py "$W"                                  # identities, states, slot tables, roster joins
$PY $S/scan.py "$W"                                   # all animation GLBs: ids, hashes, pose matches, companions
$PY $S/measure.py prefit "$W"                         # coarse catch-placement grid
bl fit "$W/fit_coarse_spec.npz" "$W/fit_coarse_spec.json" "$W/fit_coarse.json"
$PY $S/measure.py refine "$W"                         # fine grid around the coarse winner
bl fit "$W/fit_fine_spec.npz" "$W/fit_fine_spec.json" "$W/fit_fine.json"
$PY $S/measure.py final "$W"                          # placement, seams, reach, roster audit, validation spec
$PY $S/measure.py moves "$W"                          # whole-move follow-up overlap spec
bl overlap "$W/spec_validate.npz" "$W/spec_validate.json" "$W/overlap_validate.json"
bl overlap "$W/spec_moves.npz" "$W/spec_moves.json" "$W/overlap_moves.json"
$PY $S/tiles.py "$W"
for sheet in $SHEETS; do
  bl render "$W/spec_$sheet.npz" "$W/spec_$sheet.json" "$W/raw"
  $PY $S/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.jpg"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
if [ "$KEEP" = 0 ]; then rm -rf "$W"; fi
echo "kick-catch packet: OK"
