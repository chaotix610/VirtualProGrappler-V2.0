/**
 * Vitest config for the multi-stage alignment packet's read-only NullEngine probe.
 *
 *   PROBE_ANALYSIS=<pass-1 analysis.json> PROBE_OUT=<strict_load.json> \
 *     npx vitest run --config docs/animations/multi-stage-alignment-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repo's vitest.config.ts. The Vite cache goes to the OS temp dir and the fs module cache is off,
 * so the tracked node_modules/.vite and node_modules/.vitest-cache trees are never touched. Writes only $PROBE_OUT.
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: join(tmpdir(), `vpg-multi-stage-probe-cache-${process.pid}`),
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
    include: ["docs/animations/multi-stage-alignment-packet/scripts/strict_load.probe.ts"],
    restoreMocks: true,
    unstubGlobals: true,
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
});
