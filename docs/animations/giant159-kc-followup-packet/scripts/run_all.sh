#!/usr/bin/env bash
# Reproduces every number and contact sheet of the giant-159 / kick-catch follow-up packet (about four minutes).
#
#   docs/animations/giant159-kc-followup-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Node with the repository's node_modules (one read-only Vitest probe), Python
# >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless, factory
# startup, nothing saved, no MCP socket). Intermediate files go to work_dir (default: a new OS temp dir, removed on
# success). Only analysis.json and screenshots/*.jpg inside the packet directory are written in the repository;
# __pycache__ directories created by imports are removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/giant159-kc-followup-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-6}
PY="python3 -I -B"
if [ $# -ge 1 ]; then W=$(realpath -m "$1"); KEEP=1; else W=$(mktemp -d -t vpg-giant159-kc-XXXXXX); KEEP=0; fi
SHEETS="giant159 giant160_162 kc_review link183 missing_lockup missing_strike_counters missing_continuations"

cleanup() {
  find docs/characters/skinned-renderer-rig-packet/scripts "$S" -name __pycache__ -type d -prune -exec rm -rf {} +
}
trap cleanup EXIT

bl() {  # bl <mode> <spec> <out>: one headless Blender run; fails the script on any Python error.
  if ! "$BLENDER" -b --factory-startup --python-exit-code 1 --python $S/blender_tool.py -- "$@" > "$W/blender.log" 2>&1; then
    tail -40 "$W/blender.log"; exit 1
  fi
  grep -E '^(sweep|overlap|rendered)[: ]' "$W/blender.log" || true
}

sweeps() {  # run every sweep named in $W/sweeps.txt, $JOBS Blender processes at a time
  export BLENDER S W
  xargs -P "$JOBS" -I{} sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" \
    -- sweep "$W/{}.npz" "$W/{}.json" "$W/{}_out.json" > "$W/{}.log" 2>&1 || { tail -20 "$W/{}.log"; exit 255; }' \
    < "$W/sweeps.txt"
  echo "sweeps: $(wc -l < "$W/sweeps.txt") grids"
}

mkdir -p "$W/raw"
echo "work dir: $W"
PROBE_OUT="$W/placement_scan.json" PROBE_CACHE="$W/vite-cache" npx vitest run --config $S/vitest.probe.config.mts > "$W/probe.log" 2>&1 \
  || { tail -40 "$W/probe.log"; exit 1; }
echo "probe: $(grep -c '"slot"' "$W/placement_scan.json") rows"
$PY $S/scan.py "$W"                 # reachability of every playable paired receiver without a placement
$PY $S/facts.py "$W"                # records 747-750, link-183 owners, strike-counter pool, KC-D4 moves
$PY $S/measure.py prefit "$W"       # continuity fits, whole-move sweep specs
sweeps
$PY $S/measure.py mid "$W"          # 159 / KC / strike-counter picks, chain fits, local sweep specs
sweeps
$PY $S/measure.py post "$W"         # 159 choice, 160 local sweep spec
sweeps
$PY $S/measure.py final "$W"        # final proposals, link-183 seams, continuation audit
$PY $S/tiles.py "$W"                # render specs and sheet layouts
for sheet in $SHEETS; do
  bl render "$W/spec_$sheet.npz" "$W/spec_$sheet.json" "$W/raw"
  $PY $S/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.jpg"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
if [ "$KEEP" = 0 ]; then rm -rf "$W"; fi
echo "giant159-kc follow-up packet: OK"
