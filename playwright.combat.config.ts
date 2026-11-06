/** Development-only Chromium gate for real virtual-pad combat interactions. */
import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const node = JSON.stringify(process.execPath);
const outputDir = join(tmpdir(), `vpg-combat-browser-results-${process.pid}`);

export default defineConfig({
  testDir: "./tests/browser-combat",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  workers: 1,
  outputDir,
  use: {
    baseURL: "http://127.0.0.1:4175",
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    command: `${node} node_modules/vite/bin/vite.js --config vite.combat.config.ts --configLoader bundle --host 127.0.0.1 --port 4175 --strictPort`,
    url: "http://127.0.0.1:4175/?combat=1",
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
