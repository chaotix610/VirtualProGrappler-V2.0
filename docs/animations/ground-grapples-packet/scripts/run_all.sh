#!/usr/bin/env bash
# Reproduces every number and contact sheet of the ground-grapple packet (about two minutes).
#
#   docs/animations/ground-grapples-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Python >= 3.11 with numpy and Pillow, node_modules (npm install) for the
# read-only Vitest engine probe, and Blender 5.0.1 at $BLENDER (default /opt/blender/blender; headless, factory
# startup, nothing saved, no MCP socket). Intermediate files go to work_dir (default: a new OS temp dir, removed on
# success). Only analysis.json and screenshots/*.jpg inside the packet directory are written in the repository;
# __pycache__ directories created by imports are removed on exit.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/ground-grapples-packet
S=$PKT/scripts
BLENDER=${BLENDER:-/opt/blender/blender}
PY="python3 -I -B"

if [ ! -f package.json ] || [ ! -d "$S" ]; then
  echo "run_all.sh: run from the repository root" >&2; exit 2
fi
if [ ! -d node_modules ]; then
  echo "run_all.sh: node_modules missing; run 'npm install' first (needed for the Vitest engine probe)" >&2; exit 2
fi
if [ $# -ge 1 ]; then W=$1; KEEP=1; else W=$(mktemp -d -t vpg-ground-grapples-XXXXXX); KEEP=0; fi

cleanup() {
  find docs/characters/skinned-renderer-rig-packet/scripts "$S" -name __pycache__ -type d -prune -exec rm -rf {} +
}
trap cleanup EXIT

bl() {  # bl <mode> <args...>: one headless Blender run; fails the script on any Python error.
  if ! "$BLENDER" -b --factory-startup --python-exit-code 1 --python $S/blender_tool.py -- "$@" > "$W/blender.log" 2>&1; then
    tail -40 "$W/blender.log"; exit 1
  fi
  grep -E '^(scan|rendered)[: ]' "$W/blender.log" | tail -1 || true
}

mkdir -p "$W"
echo "work dir: $W"
$PY $S/enumerate.py "$W"                                   # slots 155-158/236-251, 64 wrestlers, audit, certificate
GG_PROBE_OUT="$W/engine_probe.json" npx vitest run --config $S/vitest.probe.config.mts > "$W/probe.log" 2>&1 \
  || { tail -40 "$W/probe.log"; exit 1; }                  # real StrikePreview/Mat + capability certificate
$PY -c 'import json, sys; d = json.load(open(sys.argv[1])); print("engine probe:", len(d["cases"]), "cases,", len(d["certificates"]), "certificates")' "$W/engine_probe.json"
$PY $S/measure.py prefit "$W"                              # class priors -> BVH scan spec
bl scan "$W/scan_spec.npz" "$W/scan_spec.json" "$W/scan.json"
$PY $S/measure.py final "$W"                               # windows, statuses, seams, clearance, continuation model
bl scan "$W/cont_spec.npz" "$W/cont_spec.json" "$W/cont_scan.json"
$PY $S/measure.py finish "$W"                              # continuation BVH audit
$PY $S/tiles.py "$W"
rm -rf "$W/render/raw"
for spec in "$W"/render/0*.json; do
  bl render "${spec%.json}.npz" "$spec" "$W/render/raw"
done
rm -f "$PKT"/screenshots/*.jpg
$PY $S/build_sheet.py "$W" "$PKT/screenshots"
$PY $S/build_outputs.py "$W" "$PKT"
if [ "$KEEP" = 0 ]; then rm -rf "$W"; fi
echo "ground-grapples packet: OK"
