#!/usr/bin/env bash
# Reproduces every number and contact sheet of the pick-up (56/57) and step-over (158/159) packet.
#
#   bash docs/animations/pickup-stepover-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (a read-only Vitest engine probe and the
# M10-08 replays), Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender;
# headless, factory startup, no MCP socket). Intermediate files go in a packet-local directory removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/pickup-stepover-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-4}
PY="python3 -I -B"
SHEETS="pickup_long pickup_short pickup_facedown_placements pickup_endings stepover_158 hurdle_159"

version=$("$BLENDER" -b --factory-startup --version)
[[ $version =~ ^Blender\ 5\.0\.1([[:space:]]|$) ]] || { echo "needs Blender 5.0.1 at $BLENDER"; exit 1; }
W=$(mktemp -d "$PWD/$PKT/.work-XXXXXX")
trap 'rm -rf -- "$W"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W"

bl() {  # bl <mode> <spec> <out>: one headless Blender run; fails the script on any Python error.
  if ! "$BLENDER" -b --factory-startup --python-exit-code 1 --python $S/blender_tool.py -- "$@" > "$W/blender.log" 2>&1; then
    tail -40 "$W/blender.log"; exit 1
  fi
  grep -E '^(sweep|rendered)[: ]' "$W/blender.log" || true
}

mkdir -p "$W/raw" "$PKT/screenshots"
echo "work dir: $W"
$PY $S/facts.py "$W"                # source tables, catalog gaps, HEAD code and git facts
$PY $S/scan.py "$W"                 # every GLB: identities, the picking-up folder, hurdles, neighbours
$PY $S/measure.py "$W"              # free-pose fits, joins, endings, step clips; BVH sweep specs

export BLENDER S W                  # BVH sweeps, $JOBS Blender processes at a time
printf '%s\n' track grid over hurdle | xargs -P "$JOBS" -I{} sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 \
  --python "$S/blender_tool.py" -- sweep "$W/sweep_{}.npz" "$W/sweep_{}.json" "$W/sweep_{}_out.json" > "$W/sweep_{}.log" 2>&1 \
  || { tail -20 "$W/sweep_{}.log"; exit 255; }'
echo "sweeps: track grid over hurdle"

PROBE_OUT="$W/engine.json" PROBE_MEASURE="$W/measure.json" PROBE_CACHE="$W/vite-cache" \
  npx vitest run --config $S/vitest.probe.config.mts > "$W/probe.log" 2>&1 || { tail -60 "$W/probe.log"; exit 1; }
echo "engine probe: $(grep -Eo 'Tests +[0-9]+ passed' "$W/probe.log")"
$PY $S/replay_scan.py "$W"          # the 110 M10-08 replays, read-only hook
$PY $S/tiles.py "$W"                # render specs and sheet layouts
for sheet in $SHEETS; do
  bl render "$W/spec_$sheet.npz" "$W/spec_$sheet.json" "$W/raw"
  $PY $S/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.jpg"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
echo "pick-up and step-over packet: OK"
