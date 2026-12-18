/**
 * Vitest config for the CPU Batch 3/4 opt-in read-only probe (`probe.test.ts`).
 *
 * Modes (via `CPU_B34_MODE`):
 *   - `baseline`: untouched `main` (`fcf8703a`), no transforms applied.
 *   - `optin`: proposed CPU-D1..CPU-D6 opt-in contract applied in memory (`153` off, `158` off).
 *   - `optin-matroll`: proposed contract + `153` Mat Roll-Away (`CPU-D7` A/B comparison) applied in memory.
 *
 * Nothing is ever written to `src/`, `data/`, `tests/`, or `dist/`.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";
import { cpuBatch34Plugin } from "./contract.mts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const mode = process.env.CPU_B34_MODE ?? "optin";

export default defineConfig({
  root: repo,
  cacheDir: process.env.CPU_B34_CACHE ?? join(tmpdir(), `vpg-cpu-b34-cache-${process.pid}`),
  plugins: mode === "baseline"
    ? []
    : [cpuBatch34Plugin(repo, {
      enableMatRoll: mode === "optin-matroll",
      enableStepOver: mode === "optin-stepover",
    })],
  resolve: { alias: { "@": join(repo, "src"), "#data": join(repo, "data") } },
  test: {
    environment: "node",
    fsModuleCache: false,
    include: ["docs/combat/cpu-batch34-probe/probe.test.ts"],
    unstubGlobals: true,
    restoreMocks: true,
    testTimeout: 600_000,
    hookTimeout: 180_000,
  },
});
