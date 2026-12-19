/**
 * Vitest config for the remaining-ground-moves packet's read-only engine probes.
 *
 *   GM_ENUM=<work>/enum.json GM_OUT=<work>/today.json [GM_CONTRACT=<work>/proposed.json] \
 *     npx vitest run --config docs/animations/ground-moves-remaining-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repository's vitest.config.ts. With GM_CONTRACT set, contract.mts applies the spec's data rows
 * and source edits in memory while Vite loads the modules, so the probe runs the proposed engine without touching
 * src/ or data/.
 *
 * GM_SUITE=1 runs the repository's unit suite (tests/**) instead, with or without GM_CONTRACT (spec section 8 gate:
 *   GM_SUITE=1 GM_CONTRACT=<abs>/analysis.json npx vitest run --maxWorkers=2 --config <this file>).
 *
 * GM_CPU=1 runs docs/combat/cpu-batch34-probe/probe.test.ts instead (CPU_B34_MODE=baseline, CPU_B34_OUT=<file>): the
 * 529 directed Singles certificates and the 110 M10-08 replays, with or without the contract.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";
import { contractPlugin } from "./contract.mts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: process.env.GM_CACHE ?? join(tmpdir(), `vpg-ground-moves-remaining-cache-${process.pid}`),
  plugins: process.env.GM_CONTRACT ? [contractPlugin(repo, process.env.GM_CONTRACT)] : [],
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: process.env.GM_SUITE ? ["tests/**/*.test.ts"]
      : process.env.GM_CPU ? ["docs/combat/cpu-batch34-probe/probe.test.ts"]
      : ["docs/animations/ground-moves-remaining-packet/scripts/probe.test.ts"],
    unstubGlobals: true,
    restoreMocks: true,
    testTimeout: 900_000,
    hookTimeout: 300_000,
  },
});
