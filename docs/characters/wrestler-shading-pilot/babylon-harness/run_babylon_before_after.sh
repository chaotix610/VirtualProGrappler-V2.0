#!/usr/bin/env bash
# Real Babylon.js WebGL before/after renders of Character Creator wrestlers.
#   bash docs/characters/wrestler-shading-pilot/babylon-harness/run_babylon_before_after.sh [before_ref] [work_dir]
# BEFORE is `git archive <before_ref>` (default edded9b8, the Stage 2B base);
# AFTER is a copy of the working tree's src/. Both trees get this harness page
# and symlinks to node_modules, assets, data and tools, run on their own Vite
# dev server, and are captured with headless Chromium (SwiftShader WebGL2).
# Env: PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH (Chromium build), OUTPUT (sheet path).
set -euo pipefail
cd "$(dirname "$0")/../../../.."
REPO=$(pwd)
HARNESS=docs/characters/wrestler-shading-pilot/babylon-harness
BEFORE_REF=${1:-edded9b8}
WORK=${2:-/tmp/vpg-babylon-harness}
OUTPUT=${OUTPUT:-docs/characters/wrestler-shading-pilot/renders/caw_babylon_before_after.jpg}
rm -rf "$WORK/before" "$WORK/after" "$WORK/shots"
mkdir -p "$WORK/before" "$WORK/after"
git archive "$BEFORE_REF" src vite.config.ts tsconfig.json package.json | tar -x -C "$WORK/before"
cp -r src vite.config.ts tsconfig.json package.json "$WORK/after/"
PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null || true' EXIT
port=8091
for tree in before after; do
  for link in node_modules assets data tools; do ln -s "$REPO/$link" "$WORK/$tree/$link"; done
  mkdir -p "$WORK/$tree/harness"
  cp "$HARNESS/index.html" "$HARNESS/main.ts" "$WORK/$tree/harness/"
  cat > "$WORK/$tree/vite.harness.config.ts" <<CONFIG
import { mergeConfig } from "vite";
import base from "./vite.config";
export default mergeConfig(base, {
  cacheDir: "$WORK/$tree/.vite-cache",
  server: { host: "127.0.0.1", port: $port, strictPort: true, fs: { allow: ["$WORK", "$REPO"] } },
});
CONFIG
  (cd "$WORK/$tree" && exec node "$REPO/node_modules/vite/bin/vite.js" --config vite.harness.config.ts > "$WORK/$tree.log" 2>&1) &
  PIDS+=($!)
  port=$((port + 1))
done
for url in http://127.0.0.1:8091 http://127.0.0.1:8092; do
  for _ in $(seq 60); do curl -sf "$url/harness/index.html" > /dev/null && break; sleep 1; done
done
node "$HARNESS/capture.mjs" "$WORK/shots"
python3 -I "$HARNESS/compose.py" "$WORK/shots" "$OUTPUT"
