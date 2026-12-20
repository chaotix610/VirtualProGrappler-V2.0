#!/usr/bin/env bash
# Reproduces every number, Blender 5.0.1 BVH check, and contact sheet of the missing 1v1 dives packet
# (slots 265-269, 272-275, 278; states 113-115, 118-120; MD-D1..MD-D11).
#
#   bash docs/animations/missing-1v1-dives-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (read-only Vitest engine probe),
# Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless,
# factory startup, no MCP socket). Intermediate files go in a packet-local work directory removed on exit.
# Writes only analysis.json and screenshots/*.png inside the packet directory.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/missing-1v1-dives-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-8}
PY="python3 -I -B"

version=$("$BLENDER" -b --factory-startup --version)
[[ $version =~ ^Blender\ 5\.0\.1([[:space:]]|$) ]] || { echo "needs Blender 5.0.1 at $BLENDER"; exit 1; }
W=$(mktemp -d "$PWD/$PKT/.work-XXXXXX")
cleanup() {
  rm -rf -- "$W"
  find "$PKT" docs/animations/dives-and-pins-packet/scripts docs/animations/whip-perch-polish-packet/scripts \
    docs/characters/skinned-renderer-rig-packet/scripts -name __pycache__ -type d -prune -exec rm -rf {} + 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W"
export BLENDER S W

mkdir -p "$W/raw" "$PKT/screenshots"
echo "work dir: $W"

PROBE_OUT="$W/engine.json" PROBE_CACHE="$W/vite-cache" \
  npx vitest run --config "$S/vitest.probe.config.mts" > "$W/probe.log" 2>&1 || { tail -60 "$W/probe.log"; exit 1; }
echo "engine probe: $(grep -Eo 'Tests +[0-9]+ passed' "$W/probe.log")"

$PY "$S/facts.py" "$W"
$PY "$S/measure.py" "$W"

for key in $(cat "$W/rings.txt"); do
  echo "ring_$key.npz ring_$key.json ring_$key.out.json"
done | xargs -P "$JOBS" -L 1 sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- ring \
  "$W/$0" "$W/$1" "$W/$2" > "$W/$2.log" 2>&1 || { tail -20 "$W/$2.log"; exit 255; }'
echo "ring BVH checks: OK"

$PY "$S/tiles.py" "$W"
for sheet in $(cat "$W/sheets.txt"); do
  echo "spec_$sheet.npz spec_$sheet.json raw"
done | xargs -P "$JOBS" -L 1 sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- render \
  "$W/$0" "$W/$1" "$W/$2" > "$W/render_$0.log" 2>&1 || { tail -40 "$W/render_$0.log"; exit 255; }'

for sheet in $(cat "$W/sheets.txt"); do
  $PY "$S/build_sheet.py" "$W" "$sheet" "$PKT/screenshots/$sheet.png"
done

$PY "$S/build_outputs.py" "$W" "$PKT/analysis.json"
echo "missing-1v1-dives packet: OK"
