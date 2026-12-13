/**
 * Vitest config for the floor lock-up packet read-only grab probe.
 *
 *   PROBE_OUT=<abs>/floor_grab.json \
 *     npx vitest run --config docs/animations/floor-lockup-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repo's vitest.config.ts; Vite/Vitest cache in the OS temp dir; writes only $PROBE_OUT.
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: join(tmpdir(), `vpg-floor-cache-${process.pid}`),
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/animations/floor-lockup-packet/scripts/floor_grab.probe.ts"],
    restoreMocks: true,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
