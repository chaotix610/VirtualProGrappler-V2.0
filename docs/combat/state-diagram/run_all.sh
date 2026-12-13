#!/usr/bin/env bash
# Rebuilds docs/combat/state-diagram.html from the live engine registry and the reference state table.
#
#   docs/combat/state-diagram/run_all.sh [work_dir]
#
# Run from the repository root (Node 22 + npm dependencies, Python >= 3.11). Writes only docs/combat/state-diagram.html.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
D=docs/combat/state-diagram
W=${1:-$(mktemp -d -t vpg-state-diagram-XXXXXX)}
mkdir -p "$W"
PROBE_OUT="$W/registry.json" npx vitest run --config $D/vitest.probe.config.mts
python3 -I $D/build.py "$W/registry.json" docs/combat/state-diagram.html
