/**
 * Vitest config for the RAW arena alignment packet's read-only simulation probe.
 *
 *   npx vitest run --config docs/animations/raw-arena-alignment-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repo's vitest.config.ts; the cache goes to the OS temp dir and the fs module cache is off, so the
 * tracked node_modules/.vite and node_modules/.vitest-cache trees are never touched. Writes only $PROBE_OUT (default: <tmp>/vpg-raw-arena-probe/sim_fixtures.json).
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: join(tmpdir(), `vpg-raw-arena-probe-cache-${process.pid}`),
  resolve: {
    alias: {
      "@": join(repo, "src"),
      "#data": join(repo, "data"),
    },
  },
  test: {
    environment: "node",
    // Vitest 5 otherwise persists transformed modules into the tracked node_modules/.vitest-cache.
    fsModuleCache: false,
    include: ["docs/animations/raw-arena-alignment-packet/scripts/sim_fixtures.probe.ts"],
    restoreMocks: true,
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
