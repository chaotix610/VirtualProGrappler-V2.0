/**
 * Vitest config for the shading pilot's measurement script only. Same aliases
 * as vitest.config.ts; run from the repository root:
 *   npx vitest run --config docs/characters/wrestler-shading-pilot/vitest.pilot.config.ts
 */
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../../", import.meta.url));

export default defineConfig({
  root,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("../../../src", import.meta.url)),
      "#data": fileURLToPath(new URL("../../../data", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["docs/characters/wrestler-shading-pilot/measure_pilot.test.ts"],
  },
});
