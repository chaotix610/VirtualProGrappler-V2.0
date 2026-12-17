/**
 * Vitest config for the giant-159 / kick-catch follow-up packet's read-only runtime probe.
 *
 *   PROBE_OUT=<abs>/placement_scan.json \
 *     npx vitest run --config docs/animations/giant159-kc-followup-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repo's vitest.config.ts; the Vite/Vitest cache goes to $PROBE_CACHE (run_all.sh: inside its work
 * dir) or the OS temp dir; writes only $PROBE_OUT.
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: process.env.PROBE_CACHE ?? join(tmpdir(), `vpg-giant159-kc-cache-${process.pid}`),
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/animations/giant159-kc-followup-packet/scripts/placement_scan.probe.ts"],
    restoreMocks: true,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
