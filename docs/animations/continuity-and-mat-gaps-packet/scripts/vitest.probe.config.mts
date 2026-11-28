/**
 * Vitest config for the continuity & mat-gaps packet's read-only simulation recorder.
 *
 *   PROBE_OUT=<abs>/sim_recordings.json \
 *     npx vitest run --config docs/animations/continuity-and-mat-gaps-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repo's vitest.config.ts. The Vite/Vitest cache goes to the OS temp dir and the fs module cache
 * is off, so the tracked node_modules/.vite and node_modules/.vitest-cache trees are never touched. The probe writes
 * only $PROBE_OUT (default: <os tmp>/vpg-continuity-probe/sim_recordings.json).
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: join(tmpdir(), `vpg-continuity-probe-cache-${process.pid}`),
  resolve: {
    alias: {
      "@": join(repo, "src"),
      "#data": join(repo, "data"),
    },
  },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/animations/continuity-and-mat-gaps-packet/scripts/sim_record.probe.ts"],
    restoreMocks: true,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
