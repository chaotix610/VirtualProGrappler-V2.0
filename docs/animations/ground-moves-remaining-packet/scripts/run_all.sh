#!/usr/bin/env bash
# Reproduces every number and contact sheet of the remaining-ground-moves packet (about three minutes).
#
#   bash docs/animations/ground-moves-remaining-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (four read-only Vitest probes: this
# packet's engine probe and the Batch-5 CPU probe, each on the engine at $BASE and then with the spec's contract applied
# in memory by contract.mts), Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default
# /opt/blender/blender; headless CLI, factory startup, nothing saved, never the MCP socket). The BVH sweep and render
# tool is the continuation-seams packet's blender_tool.py, unchanged. A packet-local scratch directory holds
# intermediates and caches and is removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/ground-moves-remaining-packet
S=$PKT/scripts
TOOL=docs/animations/continuation-seams-packet/scripts/blender_tool.py
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-8}
BASE=edded9b82fa8d33af4566ae2b0bc9d8c66a01d15
SHEETS=(singles upper_body lower_body continuations reversals)
if ! git diff --quiet "$BASE" -- src data assets tests docs/combat/cpu-batch34-probe \
    docs/animations/continuation-seams-packet docs/animations/ground-grapples-packet \
    docs/animations/giant159-kc-followup-packet docs/characters/skinned-renderer-rig-packet; then
  echo "Packet inputs differ from $BASE" >&2
  exit 1
fi
version=$("$BLENDER" -b --factory-startup --version)
if [[ $version != "Blender 5.0.1 "* && $version != "Blender 5.0.1"$'\n'* ]]; then
  echo "Expected Blender 5.0.1 at $BLENDER" >&2
  exit 1
fi
W=$(mktemp -d "$PWD/$PKT/.work.XXXXXX")
cleanup() {
  rm -rf -- "$W"
  find docs/animations/ground-moves-remaining-packet docs/animations/continuation-seams-packet \
    docs/animations/giant159-kc-followup-packet docs/characters/skinned-renderer-rig-packet \
    -name __pycache__ -type d -prune -exec rm -rf {} + 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W/tmp" XDG_CACHE_HOME="$W/cache"

probe() {  # probe <out.json> [proposed.json]: one read-only engine run
  if ! GM_ENUM="$W/enum.json" GM_OUT="$1" GM_CONTRACT="${2:-}" GM_CACHE="$W/vite-cache" \
      npx vitest run --config "$S/vitest.probe.config.mts" > "$W/probe.log" 2>&1; then
    tail -40 "$W/probe.log"; exit 1
  fi
  grep -E 'Tests +[0-9]+ passed' "$W/probe.log" | sed 's/^ */probe: /'
}

cpu() {  # cpu <out.json> [proposed.json]: the 529 Singles certificates and the 110 M10-08 replays
  if ! GM_CPU=1 GM_CONTRACT="${2:-}" GM_CACHE="$W/vite-cache-cpu" CPU_B34_MODE=baseline CPU_B34_OUT="$1" \
      npx vitest run --config "$S/vitest.probe.config.mts" > "$W/cpu.log" 2>&1; then
    tail -40 "$W/cpu.log"; exit 1
  fi
  grep -E 'Tests +[0-9]+ passed' "$W/cpu.log" | sed 's/^ */cpu: /'
}

parallel() {  # parallel <mode> <name...>: headless Blender runs, $JOBS at a time; fails on any Python error
  local mode=$1; shift
  export BLENDER TOOL W mode
  printf '%s\n' "$@" | xargs -P "$JOBS" -I{} sh -c '
    name=$1
    if [ "$mode" = sweep ]; then
      set -- "$W/$name.npz" "$W/$name.json" "$W/${name}_out.json"
    else
      set -- "$W/spec_$name.npz" "$W/spec_$name.json" "$W/raw"
    fi
    "$BLENDER" -b --factory-startup --python-exit-code 1 --python "$TOOL" -- "$mode" "$@" > "$W/$name.log" 2>&1 \
      || { tail -20 "$W/$name.log"; exit 255; }' sh {}
  echo "$mode: $# Blender runs"
}

mkdir -p "$W/raw" "$W/screenshots" "$TMPDIR" "$XDG_CACHE_HOME"
python3 -I -B "$S/enumerate.py" "$W"          # the 71 receivers, 40 opener units, shared continuation parents
probe "$W/today.json"                         # editor, reach, plays, certificates at $BASE
python3 -I -B "$S/measure.py" fit "$W"        # static seams, timing, reach; round-1 sweep specs
mapfile -t SWEEPS < "$W/sweeps1.txt"
parallel sweep "${SWEEPS[@]}"
python3 -I -B "$S/measure.py" cont "$W"       # continuity fits over the class window; round-2 sweep specs
mapfile -t SWEEPS < "$W/sweeps2.txt"
parallel sweep "${SWEEPS[@]}"
python3 -I -B "$S/measure.py" read "$W"       # objective rules -> proposed.json (the contract)
probe "$W/proposed_probe.json" "$W/proposed.json"
cpu "$W/cpu_today.json"
cpu "$W/cpu_proposed.json" "$W/proposed.json"
python3 -I -B "$S/tiles.py" "$W"              # render specs and sheet layouts
parallel render "${SHEETS[@]}"
for sheet in "${SHEETS[@]}"; do python3 -I -B "$S/build_sheet.py" "$W" "$sheet" "$W/screenshots/$sheet.png"; done
python3 -I -B "$S/build_outputs.py" "$W" "$W/analysis.json"
mkdir -p "$PKT/screenshots"
mv -- "$W/screenshots/"*.png "$PKT/screenshots/"
mv -- "$W/analysis.json" "$PKT/analysis.json"
echo "ground-moves-remaining packet: OK"
