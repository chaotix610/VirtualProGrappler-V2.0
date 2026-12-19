#!/usr/bin/env bash
# Compare polishNormals.ts (src/data/characters/) with the Stage 1 pilot's
# polish_wrestler.py --preset A on composed Character Creator wrestlers.
#   bash docs/characters/wrestler-shading-pilot/caw-parity/run_caw_parity.sh [work_dir]
# Headless Blender only (no live Blender MCP session is needed).
# Env: BLENDER (default /opt/blender/blender), POLISH_SCRIPT (default the
# pilot's polish_wrestler.py), CAW_PARITY_IDS (comma-separated wrestler ids).
set -euo pipefail
cd "$(dirname "$0")/../../../.."
PARITY=docs/characters/wrestler-shading-pilot/caw-parity
export CAW_PARITY_WORK=${1:-/tmp/vpg-caw-parity}
export CAW_PARITY_IDS=${CAW_PARITY_IDS:-the-rock,steve-austin,undertaker,kane,default}
BLENDER=${BLENDER:-/opt/blender/blender}
POLISH_SCRIPT=${POLISH_SCRIPT:-docs/characters/wrestler-shading-pilot/polish_wrestler.py}
export PYTHONDONTWRITEBYTECODE=1
mkdir -p "$CAW_PARITY_WORK" tests/characters/fixtures

CAW_PARITY_STAGE=export npx vitest run --config "$PARITY/vitest.caw-parity.config.ts"
"$BLENDER" -b --factory-startup --python "$PARITY/caw_parity_driver.py" -- \
  --script "$POLISH_SCRIPT" --work "$CAW_PARITY_WORK" --ids ${CAW_PARITY_IDS//,/ }
CAW_PARITY_STAGE=compare npx vitest run --config "$PARITY/vitest.caw-parity.config.ts"
find docs/characters/wrestler-shading-pilot -name __pycache__ -prune -exec rm -rf {} +
