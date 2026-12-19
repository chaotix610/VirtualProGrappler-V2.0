#!/usr/bin/env bash
# Reproduces every number and contact sheet of the running-grapple packet (state 80 step 8 attempt, slots 104/105,
# moves/running/running-grapple/ and shared/running/running-grapple/grapple-attempt-kind-4.glb).
#
#   bash docs/animations/running-grapple-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (a read-only Vitest engine probe and the
# M10-08 replays), Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender;
# headless, factory startup, nothing saved, no MCP socket). Intermediate files go in a packet-local directory removed
# on exit; only analysis.json and screenshots/*.png are written in the repository. About eight minutes (the replays
# take most of it).
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/running-grapple-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-8}
PY="python3 -I -B"

if [ ! -f package.json ] || [ ! -d "$S" ]; then echo "run_all.sh: run from the repository root" >&2; exit 2; fi
if [ ! -d node_modules ]; then echo "run_all.sh: node_modules missing; run 'npm install' first" >&2; exit 2; fi
version=$("$BLENDER" -b --factory-startup --version)
[[ $version =~ ^Blender\ 5\.0\.1([[:space:]]|$) ]] || { echo "needs Blender 5.0.1 at $BLENDER"; exit 1; }
W=$(mktemp -d "$PWD/$PKT/.work-XXXXXX")
cleanup() {
  rm -rf -- "$W"
  find docs/characters/skinned-renderer-rig-packet/scripts "$S" -name __pycache__ -type d -prune -exec rm -rf {} +
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W"

blender() {  # blender <mode> <in.npz|list.json> <in.json|out.json> [out]: one headless run; fails the script on any error.
  local log="$W/blender_$1_$(basename "${3%.*}").log"
  "$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- "$@" > "$log" 2>&1 \
    || { tail -30 "$log"; exit 1; }
}
sweep() {  # sweep <name>...: BVH sweeps sweep_<name>.npz/.json -> <name>.out.json, $JOBS Blender processes at a time.
  printf '%s\n' "$@" | xargs -P "$JOBS" -I{} sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 \
    --python "$S/blender_tool.py" -- sweep "$W/sweep_{}.npz" "$W/sweep_{}.json" "$W/{}.out.json" > "$W/sweep_{}.log" 2>&1 \
    || { tail -20 "$W/sweep_{}.log"; exit 255; }'
  echo "sweeps: $*"
}
names() { $PY -c 'import json, sys; print(" ".join(json.load(open(sys.argv[1]))[sys.argv[2]]))' "$1" "$2"; }
export BLENDER S W

echo "work dir: $W"
$PY $S/facts.py "$W"                         # GLB census and identities, source tables, rosters, HEAD code, doc anchors
$PY $S/measure.py "$W"                       # attempts, seams, ends, proxy fits, 107 block; line-sweep and verify specs
blender verify "$W/verify_files.json" "$W/verify.out.json"
grep -h '^verify:' "$W"/blender_verify_*.log
sweep $(names "$W/measure.json" line_sweeps)
$PY $S/place.py line "$W"                    # line optima; off-line diagnostic grid specs
sweep $(names "$W/lines.json" coarse_sweeps)
$PY $S/place.py final "$W"                   # proposed placements, status tests, ring / floor fit; track spec
sweep track
PROBE_OUT="$W/engine.json" PROBE_CACHE="$W/vite-cache" \
  npx vitest run --config $S/vitest.probe.config.mts > "$W/probe.log" 2>&1 || { tail -60 "$W/probe.log"; exit 1; }
echo "engine probe: $(grep -Eo 'Tests +[0-9]+ passed' "$W/probe.log")"
$PY $S/replay_scan.py "$W"                   # the 110 M10-08 replays, read-only hook
$PY $S/tiles.py "$W"                         # render specs and sheet layouts
mkdir -p "$PKT/screenshots"
rm -f "$PKT"/screenshots/*.png
for sheet in $($PY -c 'import json, sys; print(" ".join(json.load(open(sys.argv[1]))))' "$W/render/sheets.json"); do
  blender render "$W/render/spec_$sheet.npz" "$W/render/spec_$sheet.json" "$W/render/raw"
  $PY $S/build_sheet.py "$W/render" "$sheet" "$PKT/screenshots/$sheet.png"
done
$PY $S/build_outputs.py "$W" "$PKT"
echo "running-grapple packet: OK"
