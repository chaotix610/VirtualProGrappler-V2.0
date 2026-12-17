/**
 * Vitest configuration for the ground-grapple packet's read-only engine probe (engine_probe.test.ts).
 * Same aliases as vitest.config.ts; includes only the probe, so `npm test` never runs it.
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
    include: ["docs/animations/ground-grapples-packet/scripts/engine_probe.test.ts"],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
