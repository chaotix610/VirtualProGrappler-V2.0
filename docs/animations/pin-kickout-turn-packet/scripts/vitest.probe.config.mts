/**
 * Vitest config for the BLEND-D9-D3 pin kick-out packet's read-only recorder.
 *
 *   PROBE_OUT=<abs>/kickout_recordings.json \
 *     npx vitest run --config docs/animations/pin-kickout-turn-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repo's vitest.config.ts. The Vite/Vitest cache goes to the OS temp dir and the fs module cache
 * is off. The probe writes only $PROBE_OUT (default: <os tmp>/vpg-pin-kickout-probe/kickout_recordings.json).
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: join(tmpdir(), `vpg-pin-kickout-cache-${process.pid}`),
  resolve: {
    alias: {
      "@": join(repo, "src"),
      "#data": join(repo, "data"),
    },
  },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/animations/pin-kickout-turn-packet/scripts/kickout_record.probe.ts"],
    restoreMocks: true,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
