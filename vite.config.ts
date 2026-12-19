/**
 * Main Vite configuration. Teaching focus: the browser build is responsible
 * for bundling the Vue app and exposing the repository's data/assets aliases;
 * gameplay modules should not contain bundler-specific path logic.
 */
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { arenaEditorPlugin } from "./tools/vite-arena-editor.mjs";
import { creatorAssetsPlugin } from "./tools/vite-creator-assets.mjs";
import { hfsmEditorPlugin } from "./tools/vite-hfsm-editor.mjs";

export default defineConfig({
  plugins: [vue(), arenaEditorPlugin(), creatorAssetsPlugin(), hfsmEditorPlugin()],
  publicDir: false,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "#data": fileURLToPath(new URL("./data", import.meta.url)),
    },
  },
  server: {
    port: 8080,
    host: "localhost",
  },
  build: {
    outDir: process.env.VPG_BUILD_DIR ?? "dist",
    chunkSizeWarningLimit: 4000,
  },
});
