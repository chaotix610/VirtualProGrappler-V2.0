#!/usr/bin/env bash
# Reproduces every number and contact sheet of the chained-grapple / turnbuckle-counter packet (91/92, 93/94, 95/96,
# 102/103, 136/137, 208/209).
#
#   bash docs/animations/chained-counters-tb-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (a read-only Vitest engine probe and the
# M10-08 replays), Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender;
# headless, factory startup, no MCP socket). Intermediate files go in a packet-local directory removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/chained-counters-tb-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-4}
PY="python3 -I -B"

version=$("$BLENDER" -b --factory-startup --version)
[[ $version =~ ^Blender\ 5\.0\.1([[:space:]]|$) ]] || { echo "needs Blender 5.0.1 at $BLENDER"; exit 1; }
W=$(mktemp -d "$PWD/$PKT/.work-XXXXXX")
trap 'rm -rf -- "$W"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W"

sweep() {  # sweep <name>...: BVH sweeps, $JOBS Blender processes at a time; fails the script on any Python error.
  printf '%s\n' "$@" | xargs -P "$JOBS" -I{} sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 \
    --python "$S/blender_tool.py" -- sweep "$W/sweep_{}.npz" "$W/sweep_{}.json" "$W/sweep_{}_out.json" > "$W/sweep_{}.log" 2>&1 \
    || { tail -20 "$W/sweep_{}.log"; exit 255; }'
  echo "sweeps: $*"
}
export BLENDER S W

mkdir -p "$W/raw" "$PKT/screenshots"
echo "work dir: $W"
$PY $S/facts.py "$W"                # source tables, HEAD code, doc anchors and git facts
$PY $S/scan.py "$W"                 # every GLB id; whip, turnbuckle-counter, chained, strike-counter and cage inventories
$PY $S/measure.py "$W"              # seams, run / perch fits, proxy placement fits; BVH grid specs
sweep grid_w0 grid_w1 grid_w2 grid_tb
PROBE_OUT="$W/engine.json" PROBE_CACHE="$W/vite-cache" \
  npx vitest run --config $S/vitest.probe.config.mts > "$W/probe.log" 2>&1 || { tail -60 "$W/probe.log"; exit 1; }
echo "engine probe: $(grep -Eo 'Tests +[0-9]+ passed' "$W/probe.log")"
$PY $S/place.py "$W"                # placements from the grid (+ VPG perch feasibility), chained-link seams and overrides
sweep track
$PY $S/replay_scan.py "$W"          # the 110 M10-08 replays, read-only hook
$PY $S/tiles.py "$W"                # render specs and sheet layouts
for sheet in $($PY -c 'import json,sys; print(" ".join(json.load(open(sys.argv[1]))))' "$W/sheets.json"); do
  if ! "$BLENDER" -b --factory-startup --python-exit-code 1 --python $S/blender_tool.py -- render "$W/spec_$sheet.npz" \
      "$W/spec_$sheet.json" "$W/raw" > "$W/blender.log" 2>&1; then tail -40 "$W/blender.log"; exit 1; fi
  grep -E '^rendered' "$W/blender.log" || true
  $PY $S/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.jpg"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
echo "chained-counters / turnbuckle packet: OK"
