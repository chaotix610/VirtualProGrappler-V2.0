#!/usr/bin/env bash
# Reproduces every number and contact sheet of the missing 1v1 moves packet, part 1 (MISSING-1V1-PART1-SPEC
# M1-D1..M1-D15): slots 217 (recovering attack), 218 (apron attack into the ring), 225 (walking style) and 270
# (second-rope attack), with the 219/220/221 apron controls.
#
#   bash docs/animations/missing-1v1-part1-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (one read-only Vitest engine probe),
# Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless, factory
# startup, no MCP socket). Intermediate files go in a packet-local directory removed on exit. Writes analysis.json and
# screenshots/*.png in the packet directory; nothing else in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/missing-1v1-part1-packet
S=$PKT/scripts
WP=docs/animations/whip-perch-polish-packet/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-8}
PY="python3 -I -B"

version=$("$BLENDER" -b --factory-startup --version)
[[ $version =~ ^Blender\ 5\.0\.1([[:space:]]|$) ]] || { echo "needs Blender 5.0.1 at $BLENDER"; exit 1; }
W=$(mktemp -d "$PWD/$PKT/.work-XXXXXX")
cleanup() {
  rm -rf -- "$W"
  find "$PKT" docs/animations/whip-perch-polish-packet docs/animations/chained-counters-tb-packet \
    docs/animations/raw-arena-alignment-packet docs/characters/skinned-renderer-rig-packet \
    -name __pycache__ -type d -prune -exec rm -rf {} +
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W"
export BLENDER S W

blender_jobs() {  # lines "<mode> <name>" on stdin: <name>.npz/.json -> <name>.out.json (paths in $W)
  xargs -P "$JOBS" -L 1 sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- "$0" \
    "$W/$1.npz" "$W/$1.json" "$W/$1.out.json" > "$W/$1.log" 2>&1 || { tail -20 "$W/$1.log"; exit 255; }'
}

mkdir -p "$W/raw" "$PKT/screenshots"
echo "work dir: $W"
$PY $S/facts.py "$W"                 # source rows, catalog, records, roster, HEAD code lines, Form L, B2 ring
PROBE_OUT="$W/engine.json" PROBE_CACHE="$W/vite-cache" \
  npx vitest run --config $S/vitest.probe.config.mts > "$W/probe.log" 2>&1 || { tail -60 "$W/probe.log"; exit 1; }
echo "engine probe: $(grep -Eo 'Tests +[0-9]+ passed' "$W/probe.log")"
$PY $S/m1_measure.py "$W"            # seams, reach, hit bands, cycles, climb, dive replica; Blender job specs
blender_jobs < "$W/blender_jobs.txt" # ring (270 climb x stand distance / yaw, apron vs ropes) and contact gaps
echo "blender: $(wc -l < "$W/blender_jobs.txt") jobs"
$PY $S/tiles.py "$W"                 # render specs and sheet layouts
for sheet in $(cat "$W/sheets.txt"); do
  echo "spec_$sheet.npz spec_$sheet.json raw"
done | xargs -L 1 sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- render \
  "$W/$0" "$W/$1" "$W/$2" > "$W/render_$0.log" 2>&1 || { tail -40 "$W/render_$0.log"; exit 255; }'
for sheet in $(cat "$W/sheets.txt"); do
  $PY $WP/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.png"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
echo "missing 1v1 moves packet, part 1: OK"
