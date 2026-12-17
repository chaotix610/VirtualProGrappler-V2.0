/**
 * Vitest config for the continuation-seams packet's read-only engine probe (probe.test.ts).
 *
 *   CS_OUT=<abs>/probe.json [CS_CONTRACT=<abs>/proposed.json] \
 *     npx vitest run --config docs/animations/continuation-seams-packet/scripts/vitest.probe.config.mts
 *
 * Same aliases as the repository's vitest.config.ts. With CS_CONTRACT set, contract.mts applies the spec's data rows
 * and source edits in memory while Vite loads the modules, so the probe runs the proposed engine without touching
 * src/ or data/. The Vite cache goes to $CS_CACHE (run_all.sh: inside its work dir) or the OS temp dir.
 *
 * CS_SUITE=1 runs the repository's unit suite (tests/**) instead, with or without CS_CONTRACT; CS_TESTS=1 also applies
 * the spec's test changes (contract.mts testEdits). Spec §8 gate:
 *   CS_SUITE=1 CS_TESTS=1 CS_CONTRACT=<abs>/proposed.json npx vitest run --maxWorkers=2 --config <this file>
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";
import { contractPlugin } from "./contract.mts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root: repo,
  cacheDir: process.env.CS_CACHE ?? join(tmpdir(), `vpg-continuation-seams-cache-${process.pid}`),
  plugins: process.env.CS_CONTRACT ? [contractPlugin(repo, process.env.CS_CONTRACT, { tests: Boolean(process.env.CS_TESTS) })] : [],
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: process.env.CS_SUITE ? ["tests/**/*.test.ts"] : ["docs/animations/continuation-seams-packet/scripts/probe.test.ts"],
    unstubGlobals: true,
    restoreMocks: true,
    testTimeout: 600_000,
    hookTimeout: 180_000,
  },
});
