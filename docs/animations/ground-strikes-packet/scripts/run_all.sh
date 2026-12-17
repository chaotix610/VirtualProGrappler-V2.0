#!/usr/bin/env bash
# Reproduces every number and contact sheet of the ground-strikes packet (about seven to eight minutes; the M10-08
# replays take most of it).
#
#   docs/animations/ground-strikes-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Python >= 3.11 with numpy and Pillow, Node with the repo's node_modules
# (npm install), and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless, factory startup, nothing
# saved, no MCP socket). Intermediate files go to work_dir (default: a new OS temp dir, removed on success). Only
# analysis.json and screenshots/*.jpg inside the packet directory are written in the repository. The engine probe
# runs from this scripts directory with its own Vitest config (it is never part of `npm test`); the replay copy lives
# in a temporary directory under node_modules/ that replay_scan.py deletes; __pycache__ directories created by
# imports are removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/ground-strikes-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
PY="python3 -I -B"
if [ $# -ge 1 ]; then W=$1; KEEP=1; else W=$(mktemp -d -t vpg-ground-strikes-XXXXXX); KEEP=0; fi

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
$PY $S/facts.py "$W"          # records 1118-1255, slots 209-216, roster joins, reactions, VPG code facts
$PY $S/scan.py "$W"           # all 5,789 animation GLBs: ids, low poses, engine rows, states that set 99
$PY $S/measure.py "$W"        # reactions, seams, strike paths, contact sweeps, endings, push, get-up clock
$PY $S/overlap_spec.py "$W"   # attacker / target overlap tiles (GS-D4 stage)
bl overlap "$W/spec_overlap.npz" "$W/spec_overlap.json" "$W/overlap.json"
if ! GS_FACTS="$W/facts.json" GS_PROBE_OUT="$W/probe.json" npx vitest run --config $S/vitest.probe.config.mts \
    > "$W/probe.log" 2>&1; then
  tail -60 "$W/probe.log"; exit 1
fi
grep -E 'Tests +[0-9]+ passed' "$W/probe.log"
$PY $S/replay_scan.py "$W"    # the 110 M10-08 replays with and without the prototype, ground script, directed cases
$PY $S/tiles.py "$W"          # render specs and sheet layouts
for sheet in $($PY -c "import json,sys; print(' '.join(json.load(open(sys.argv[1]))))" "$W/sheets.json"); do
  bl render "$W/spec_$sheet.npz" "$W/spec_$sheet.json" "$W/raw"
  $PY $S/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.jpg"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
if [ "$KEEP" = 0 ]; then rm -rf "$W"; fi
echo "ground-strikes packet: OK"
