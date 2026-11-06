/** Development browser configuration for the combat sandbox. */
import { defineConfig, mergeConfig } from "vite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import base from "./vite.config";

/** Development-only combat browser gate without touching the tracked Vite cache. */
export default defineConfig(mergeConfig(base, {
  cacheDir: join(tmpdir(), `vpg-vite-combat-cache-${process.pid}`),
}));
