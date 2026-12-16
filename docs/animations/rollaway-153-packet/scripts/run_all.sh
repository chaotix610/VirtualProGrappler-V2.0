#!/usr/bin/env bash
# Regenerate the state-153 roll-away packet end to end:
#   docs/animations/rollaway-153-packet/analysis.json
#   docs/animations/rollaway-153-packet/screenshots/*.jpg
#
#   docs/animations/rollaway-153-packet/scripts/run_all.sh [work_dir]
#
# Stages: facts.py (reference CSVs and source anchors), scan.py (all 5,789 animation GLBs), measure.py (seams,
# travel, chains, ring space, roll-out sweep, scenarios; numpy), blender_study.py (Blender 5.0.1 headless BVH
# checks and Workbench tiles), build_sheet.py (Pillow) and build_outputs.py. Intermediate files go to work_dir
# (a temporary folder, removed afterwards, when none is given). Nothing else in the repository is written; Blender
# runs with --factory-startup and saves no .blend. BLENDER overrides the Blender binary (default
# /opt/blender/blender).
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PACKET="$(dirname "$HERE")"
REPO="$(cd "$PACKET/../../.." && pwd)"
BLENDER="${BLENDER:-/opt/blender/blender}"

if [ $# -ge 1 ]; then
  WORK="$1"
  KEEP_WORK=1
else
  WORK="$(mktemp -d)"
  KEEP_WORK=0
fi
mkdir -p "$WORK"

# The scripts set sys.dont_write_bytecode before importing the shared helpers; remove any bytecode folder this
# run still created (only those that did not exist before it).
CACHE_DIRS=("$HERE/__pycache__"
            "$REPO/docs/animations/apron-grapple-and-post-crash-packet/scripts/__pycache__"
            "$REPO/docs/characters/skinned-renderer-rig-packet/scripts/__pycache__"
            "$REPO/docs/animations/back-hold-run-option-packet/scripts/__pycache__")
PRE_EXISTING=()
for d in "${CACHE_DIRS[@]}"; do [ -e "$d" ] && PRE_EXISTING+=("$d"); done
cleanup() {
  for d in "${CACHE_DIRS[@]}"; do
    if [ -e "$d" ] && [[ ! " ${PRE_EXISTING[*]-} " == *" $d "* ]]; then rm -rf "$d"; fi
  done
  if [ "$KEEP_WORK" = 0 ]; then rm -rf "$WORK"; fi
}
trap cleanup EXIT

cd "$REPO"
echo "== Blender: $("$BLENDER" -b --factory-startup --version 2>/dev/null | head -n 1)"
echo "== work dir: $WORK"

echo "== facts.py";   python3 -I "$HERE/facts.py" "$WORK"
echo "== scan.py";    python3 -I "$HERE/scan.py" "$WORK"
echo "== measure.py"; python3 -I "$HERE/measure.py" "$WORK" > "$WORK/measure.log"
grep -E "^measure:" "$WORK/measure.log"
echo "== blender_study.py"
rm -rf "$WORK/study.json" "$WORK/raw"
if ! "$BLENDER" -b --factory-startup --python-exit-code 1 --python "$HERE/blender_study.py" -- "$WORK" \
     > "$WORK/blender.log" 2>&1; then
  tail -n 40 "$WORK/blender.log"
  exit 1
fi
grep -E "^rendered" "$WORK/blender.log"
test -s "$WORK/study.json"
for sheet in family chains seams arena; do test -s "$WORK/raw/${sheet}_manifest.json"; done
echo "== build_sheet.py"
rm -f "$PACKET"/screenshots/*.jpg
python3 -I "$HERE/build_sheet.py" "$WORK" "$PACKET/screenshots"
echo "== build_outputs.py"; python3 -I "$HERE/build_outputs.py" "$WORK" "$PACKET/analysis.json"
echo "== done"
