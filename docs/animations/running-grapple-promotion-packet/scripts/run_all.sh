#!/usr/bin/env bash
# Reproduces every number and contact sheet of the running-grapple promotion packet (the 13 hypothesis -1A running
# grapple families, the Two-Handed Facebuster's code-13 ending, the lying -1A actor exits and the CPU press window).
#
#   bash docs/animations/running-grapple-promotion-packet/scripts/run_all.sh
#
# Run from the repository root. Needs Node with the repository's node_modules (the read-only M10-08 replay scan),
# Python >= 3.11 with numpy and Pillow, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless, factory
# startup, nothing saved, no MCP socket). Intermediate files go in a packet-local directory removed on exit; only
# analysis.json and screenshots/*.png are written in the repository. About 20 minutes on 16 cores (the skinned-mesh
# grid and the per-sample detail take most of it); JOBS sets the worker count.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
PKT=docs/animations/running-grapple-promotion-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
JOBS=${JOBS:-12}
PY="python3 -I -B"

if [ ! -f package.json ] || [ ! -d "$S" ]; then echo "run_all.sh: run from the repository root" >&2; exit 2; fi
if [ ! -d node_modules ]; then echo "run_all.sh: node_modules missing; run 'npm install' first" >&2; exit 2; fi
version=$("$BLENDER" -b --factory-startup --version)
[[ $version =~ ^Blender\ 5\.0\.1([[:space:]]|$) ]] || { echo "needs Blender 5.0.1 at $BLENDER"; exit 1; }
W=$(mktemp -d "$PWD/$PKT/.work-XXXXXX")
cleanup() {
  rm -rf -- "$W"
  find docs/characters/skinned-renderer-rig-packet/scripts docs/animations/running-grapple-packet/scripts "$S" \
    -name __pycache__ -type d -prune -exec rm -rf {} +
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$W"

blender() {  # blender <mode> <args...>: one headless run; fails the script on any error.
  local log="$W/blender_$1.log"
  "$BLENDER" -b --factory-startup --python-exit-code 1 --python "$S/blender_promo.py" -- "$@" > "$log" 2>&1 \
    || { tail -30 "$log"; exit 1; }
  grep -h "^$1" "$log" || true
}

echo "work dir: $W"
$PY $S/grid.py hull_input "$W"                       # rest-pose vertices per joint for both character models
blender hulls "$W/hull_in.json" "$W/hulls.json"     # per-joint convex hulls (bmesh.ops.convex_hull)
$PY $S/grid.py sweep "$W" "$JOBS"                    # skinned-mesh placement grid, every family, both model orders
$PY $S/promote.py detail "$W" "$JOBS"                # selection, per-sample detail, connect ranges, press envelopes
$PY $S/endings.py "$W"                               # lying actor exits, Two-Handed Facebuster code 13, code-13 survey
$PY $S/bvh_check.py spec "$W"
blender bvh "$W/bvh_spec.npz" "$W/bvh_spec.json" "$W/bvh.json"   # triangle BVH cross-check of the hull measure
$PY $S/bvh_check.py summary "$W" > /dev/null
$PY $S/replay_scan.py "$W/replays"                   # the 110 M10-08 replays, read-only hook
$PY $S/cpu_window.py "$W" > /dev/null                # CPU press window over the replays
mkdir -p "$PKT/screenshots"
rm -f "$PKT"/screenshots/*.png
$PY $S/figures.py "$W" "$PKT/screenshots" "$BLENDER"  # contact sheets (Workbench, one camera per tile)
$PY $S/build_outputs.py "$W" "$PKT"                  # analysis.json
echo "running-grapple promotion packet: OK"
