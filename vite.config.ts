import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { arenaEditorPlugin } from "./tools/vite-arena-editor.mjs";

export default defineConfig({
  plugins: [vue(), arenaEditorPlugin()],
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
    chunkSizeWarningLimit: 4000,
  },
});