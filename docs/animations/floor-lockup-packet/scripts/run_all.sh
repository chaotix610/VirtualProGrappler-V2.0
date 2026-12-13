#!/usr/bin/env bash
# Reproduces every number of the floor lock-up packet (about half a minute).
#
#   docs/animations/floor-lockup-packet/scripts/run_all.sh [work_dir]
#
# Run from the repository root. Needs Node 22 + the repo's npm dependencies and Python >= 3.11 with numpy. Reuses the
# joints-only decoder in docs/animations/back-hold-run-option-packet/scripts. Only analysis.json inside the packet
# directory is written in the repository.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
PKT=docs/animations/floor-lockup-packet
S=$PKT/scripts
W=${1:-$(mktemp -d -t vpg-floor-XXXXXX)}
mkdir -p "$W"
echo "work dir: $W"
PROBE_OUT="$W/floor_grab.json" npx vitest run --config $S/vitest.probe.config.mts
python3 -I $S/floor_scope.py "$W" > "$W/floor_scope.log"
python3 -I -c "
import json, sys
w = sys.argv[1]
scope = json.load(open(w + '/floor_scope.json'))
grab = json.load(open(w + '/floor_grab.json'))
json.dump({'packet': 'Floor (ringside) lock-ups', 'current_floor_grabs': grab['rows'], **scope},
          open(sys.argv[2], 'w'), indent=1)
print('wrote', sys.argv[2])
" "$W" $PKT/analysis.json
