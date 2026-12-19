#!/usr/bin/env bash
# Reproduces every number and contact sheet of the whip-throw / perch-grab polish packet (WP-D1..WP-D10).
#
#   bash docs/animations/whip-perch-polish-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (a read-only Vitest engine probe, run
# twice: HEAD census and proposed), Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default
# /opt/blender/blender; headless, factory startup, no MCP socket). Intermediate files go in a packet-local directory
# removed on exit. Writes analysis.json and screenshots/*.png in the packet directory; nothing else in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/whip-perch-polish-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-8}
PY="python3 -I -B"

version=$("$BLENDER" -b --factory-startup --version)
[[ $version =~ ^Blender\ 5\.0\.1([[:space:]]|$) ]] || { echo "needs Blender 5.0.1 at $BLENDER"; exit 1; }
W=$(mktemp -d "$PWD/$PKT/.work-XXXXXX")
cleanup() { rm -rf -- "$W"; find "$PKT" -name __pycache__ -type d -prune -exec rm -rf {} +; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W"

blender_jobs() {  # blender_jobs <mode>, then lines "<npz> <json> <out>" on stdin (paths relative to $W)
  xargs -P "$JOBS" -L 1 sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- '"$1"' \
    "$W/$0" "$W/$1" "$W/$2" > "$W/$2.log" 2>&1 || { tail -20 "$W/$2.log"; exit 255; }'
}
probe() {  # probe <phase>
  PROBE_PHASE=$1 PROBE_OUT="$W/engine_$1.json" PROBE_INPUTS="$W/probe_inputs.json" PROBE_CACHE="$W/vite-cache" \
    npx vitest run --config $S/vitest.probe.config.mts > "$W/probe_$1.log" 2>&1 || { tail -60 "$W/probe_$1.log"; exit 1; }
  echo "engine probe ($1): $(grep -Eo 'Tests +[0-9]+ passed' "$W/probe_$1.log")"
}
export BLENDER S W

mkdir -p "$W/raw" "$PKT/screenshots"
echo "work dir: $W"
$PY $S/facts.py "$W"                # HEAD code rules, records, files, git, Form L exactness, B2 ring
echo '{"placements": {}, "fitted": []}' > "$W/probe_inputs.json"
probe census                        # HEAD placements; widened ready only to observe the hold/pin hand-offs
$PY $S/measure.py "$W"              # catch windows, key samples, census contacts, continuation fits, perch ends; sweep specs
for name in $($PY -c 'import json,sys; print(" ".join(json.load(open(sys.argv[1]))["sweeps"]))' "$W/measure.json"); do
  echo "sweep_$name.npz sweep_$name.json $name.out.json"
done | blender_jobs sweep
echo "sweeps: pass 1"
for k in 1 2 3 4; do                # extend the search around optima on the searched edge (same lattice, in bounds)
  $PY $S/place.py "$W" extend $k
  [[ -s "$W/extend_$k.txt" ]] || break
  sed -E 's/^(w[0-9]+)(x[0-9]+)$/sweep_\1.npz sweep_\1\2.json \1\2.out.json/' "$W/extend_$k.txt" | blender_jobs sweep
done
$PY $S/place.py "$W"                # placements, W1-W5, continuation refits, probe inputs
probe proposed                      # proposed placements, fitted edges and the WP-D3 ready rule
$PY $S/perch.py "$W" spec           # CT-D6 arc replay (+ variants), seams, ring and contact specs
for c in 0 1 2 3; do echo "ring_c$c.npz ring_c$c.json ring_c$c.out.json"; done | blender_jobs ring
for m in 4240 4230 4250; do echo "sweep_p$m.npz sweep_p$m.json p$m.out.json"; done | blender_jobs sweep
$PY $S/perch.py "$W" summary
$PY $S/tiles.py "$W"                # render specs and sheet layouts
for sheet in $(cat "$W/sheets.txt"); do
  echo "spec_$sheet.npz spec_$sheet.json raw"
done | xargs -L 1 sh -c '"$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_tool.py" -- render \
  "$W/$0" "$W/$1" "$W/$2" > "$W/render_$0.log" 2>&1 || { tail -40 "$W/render_$0.log"; exit 255; }'
for sheet in $(cat "$W/sheets.txt"); do
  $PY $S/build_sheet.py "$W" "$sheet" "$PKT/screenshots/$sheet.png"
done
$PY $S/build_outputs.py "$W" "$PKT/analysis.json"
echo "whip-throw / perch-grab polish packet: OK"
