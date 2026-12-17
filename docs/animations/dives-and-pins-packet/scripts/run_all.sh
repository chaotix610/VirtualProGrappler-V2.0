#!/usr/bin/env bash
# Reproduces every number and contact sheet of the dives-and-pins packet (about three to four minutes; the 110
# M10-08 replays take most of it).
#
#   docs/animations/dives-and-pins-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Python >= 3.11 with numpy and Pillow, Node with the repo's node_modules
# (npm install), and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless, factory startup, nothing
# saved, no MCP socket). Intermediate files go to work_dir (default: a new OS temp dir, removed on success). Only
# analysis.json and screenshots/*.jpg inside the packet directory are written in the repository; the replay copy
# lives in a temporary directory under node_modules/ that replay_scan.py deletes, and __pycache__ directories
# created by imports are removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/dives-and-pins-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
PY="python3 -I -B"
if [ $# -ge 1 ]; then W=$1; KEEP=1; else W=$(mktemp -d -t vpg-dives-XXXXXX); KEEP=0; fi
SHEETS="standing_dive_hits lying_dive_hits auto_pin_entry auto_pin_outcomes pin_alignment_sweep apron_dive_271"

cleanup() {
  find docs/characters/skinned-renderer-rig-packet/scripts "$S" -name __pycache__ -type d -prune -exec rm -rf {} +
}
trap cleanup EXIT

bl() {  # bl <mode> <spec.npz> <spec.json> <out>: one headless Blender run; fails the script on any Python error.
  if ! "$BLENDER" -b --factory-startup --python-exit-code 1 --python $S/blender_tool.py -- "$@" > "$W/blender.log" 2>&1; then
    tail -40 "$W/blender.log"; exit 1
  fi
  grep -E '^(overlap|rendered)[: ]' "$W/blender.log" || true
}

mkdir -p "$W/raw" "$PKT/screenshots"
echo "work dir: $W"
$PY $S/facts.py "$W"          # identities, slots 256-281, dive records, roster joins, VPG code facts
$PY $S/scan.py "$W"           # all animation GLBs: ids, engine reaction rows, record successor files
$PY $S/measure.py "$W"        # reactions, landing families, auto-pin geometry, VPG flight replica
$PY $S/replay_scan.py "$W"    # the 110 M10-08 replays: states visited
$PY $S/tiles.py "$W"          # render / overlap specs and sheet layouts
bl overlap "$W/spec_overlap.npz" "$W/spec_overlap.json" "$W/overlap.json"
for sheet in $SHEETS; do
  bl render "$W/spec_$sheet.npz" "$W/spec_$sheet.json" "$W/raw"
  $PY $S/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.jpg"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
if [ "$KEEP" = 0 ]; then rm -rf "$W"; fi
echo "dives-and-pins packet: OK"
