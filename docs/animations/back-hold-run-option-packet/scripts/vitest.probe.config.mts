/**
 * Vitest config for the back-hold Run option packet's read-only option probe.
 *
 *   PROBE_OUT=<abs>/option_gaps.json \
 *     npx vitest run --config docs/animations/back-hold-run-option-packet/scripts/vitest.probe.config.mts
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
  cacheDir: join(tmpdir(), `vpg-back-hold-cache-${process.pid}`),
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/animations/back-hold-run-option-packet/scripts/option_gaps.probe.ts"],
    restoreMocks: true,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
