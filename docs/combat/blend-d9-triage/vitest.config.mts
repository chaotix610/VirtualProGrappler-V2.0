import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../../", import.meta.url));
export default defineConfig({
  root,
  cacheDir: join(tmpdir(), `vpg-d9-cache-${process.pid}`),
  resolve: { alias: { "@": join(root, "src"), "#data": join(root, "data") } },
  test: {
    fsModuleCache: false,
    include: ["docs/combat/blend-d9-triage/*.probe.ts"],
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
