/**
 * Vitest config for the state diagram's read-only registry probe.
 *
 *   PROBE_OUT=<abs>/registry.json npx vitest run --config docs/combat/state-diagram/vitest.probe.config.mts
 */
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const repo = fileURLToPath(new URL("../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: join(tmpdir(), `vpg-state-diagram-cache-${process.pid}`),
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/combat/state-diagram/registry.probe.ts"],
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
