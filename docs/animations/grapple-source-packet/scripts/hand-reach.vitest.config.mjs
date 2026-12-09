// Runs hand_reach.check.test.ts against the real src/ hit-radius code without touching tracked
// node_modules/.vite or node_modules/.vitest-cache: Vitest's root and caches live in a fresh temp dir.
//   npx vitest run --config docs/animations/grapple-source-packet/scripts/hand-reach.vitest.config.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(scripts, "../../../..");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "vpg-hand-reach-"));

export default {
  root,
  cacheDir: path.join(root, "vite-cache"),
  resolve: { alias: { "@": path.join(repo, "src"), "#data": path.join(repo, "data") } },
  server: { fs: { allow: [repo, root] } },
  test: { environment: "node", include: [path.join(scripts, "hand_reach.check.test.ts")], disableConsoleIntercept: true },
};
