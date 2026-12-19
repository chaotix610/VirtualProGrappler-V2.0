/**
 * Vitest config for the Character Creator Preset-A parity script only. Same
 * aliases as vitest.config.ts; run_caw_parity.sh calls it from the repository root.
 */
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../../../", import.meta.url));

export default defineConfig({
  root,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("../../../../src", import.meta.url)),
      "#data": fileURLToPath(new URL("../../../../data", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["docs/characters/wrestler-shading-pilot/caw-parity/caw_parity.test.ts"],
  },
});
