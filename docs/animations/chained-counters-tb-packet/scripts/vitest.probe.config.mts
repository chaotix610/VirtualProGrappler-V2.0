/**
 * Vitest config for the chained-counters / turnbuckle packet's read-only engine probe.
 *
 *   PROBE_OUT=<abs>/engine.json PROBE_PLACEMENTS=<abs>/placements.json PROBE_CACHE=<abs>/vite-cache \
 *     npx vitest run --config docs/animations/chained-counters-tb-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repo's vitest.config.ts. The Vite/Vitest cache goes to $PROBE_CACHE (run_all.sh: inside its work
 * directory) or the OS temp directory; the probe writes only $PROBE_OUT.
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: process.env.PROBE_CACHE ?? join(tmpdir(), `vpg-chained-counters-cache-${process.pid}`),
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/animations/chained-counters-tb-packet/scripts/engine.probe.ts"],
    restoreMocks: true,
    testTimeout: 300_000,
    hookTimeout: 180_000,
  },
});
