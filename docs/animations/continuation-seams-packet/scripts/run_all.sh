#!/usr/bin/env bash
# Reproduces every number and contact sheet of the continuation-seam / ground-reversal packet (about two minutes).
#
#   bash docs/animations/continuation-seams-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (two read-only Vitest probes: the engine
# at 8776e8ae, then the same engine with the spec's contract applied in memory by contract.mts), Python >= 3.11 with
# numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless, factory startup, nothing
# saved, no MCP socket). A packet-local scratch directory holds intermediates and caches and is removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/continuation-seams-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-8}
BASE=8776e8ae2a2f2051e291fb07d3e58eab4fec00c2
SHEETS=(a_pin_entries a_hold_entries a_loops a_turns_releases b_classes b_openers b_continuations b_reversals)
if ! git diff --quiet "$BASE" -- src data assets tests \
    docs/animations/ground-grapples-packet docs/animations/giant159-kc-followup-packet \
    docs/characters/skinned-renderer-rig-packet; then
  echo "Packet inputs differ from $BASE" >&2
  exit 1
fi
version=$("$BLENDER" -b --factory-startup --version)
if [[ $version != "Blender 5.0.1 "* && $version != "Blender 5.0.1"$'\n'* ]]; then
  echo "Expected Blender 5.0.1 at $BLENDER" >&2
  exit 1
fi
W=$(mktemp -d "$PWD/$PKT/.work.XXXXXX")
trap 'rm -rf -- "$W"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W/tmp" XDG_CACHE_HOME="$W/cache"

probe() {  # probe <out.json> [proposed.json]: one read-only engine run
  if ! CS_OUT="$1" CS_CONTRACT="${2:-}" CS_CACHE="$W/vite-cache" CS_SUITE= CS_TESTS= \
      npx vitest run --config "$S/vitest.probe.config.mts" \
      > "$W/probe.log" 2>&1; then
    tail -40 "$W/probe.log"; exit 1
  fi
  grep -E 'Tests +[0-9]+ passed' "$W/probe.log" | sed 's/^ */probe: /'
}

parallel() {  # parallel <mode> <name...>: headless Blender runs, $JOBS at a time; fails on any Python error
  local mode=$1; shift
  export BLENDER S W mode
  printf '%s\n' "$@" | xargs -P "$JOBS" -I{} sh -c '
    name=$1
    if [ "$mode" = sweep ]; then
      set -- "$W/$name.npz" "$W/$name.json" "$W/${name}_out.json"
    else
      set -- "$W/spec_$name.npz" "$W/spec_$name.json" "$W/raw"
    fi
    "$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- "$mode" "$@" > "$W/$name.log" 2>&1 \
      || { tail -20 "$W/$name.log"; exit 255; }' sh {}
  echo "$mode: $# Blender runs"
}

mkdir -p "$W/raw" "$W/screenshots" "$TMPDIR" "$XDG_CACHE_HOME"
probe "$W/today.json"                         # every reachable continuation edge, reversal and opener at 8776e8ae
python3 -I -B "$S/measure.py" fit "$W"        # seams, continuity fits, proposed rows, BVH sweep specs
mapfile -t SWEEPS < "$W/sweeps.txt"
parallel sweep "${SWEEPS[@]}"
python3 -I -B "$S/measure.py" read "$W"       # BVH contact; every decision is checked against its evidence
probe "$W/proposed_probe.json" "$W/proposed.json"   # the same runs with the contract applied
python3 -I -B "$S/tiles.py" "$W"             # render specs and sheet layouts
parallel render "${SHEETS[@]}"
for sheet in "${SHEETS[@]}"; do python3 -I -B "$S/build_sheet.py" "$W" "$sheet" "$W/screenshots/$sheet.jpg"; done
python3 -I -B "$S/build_outputs.py" "$W" "$W/analysis.json"
mkdir -p "$PKT/screenshots"
mv -- "$W/screenshots/"*.jpg "$PKT/screenshots/"
mv -- "$W/analysis.json" "$PKT/analysis.json"
echo "continuation-seams packet: OK"
