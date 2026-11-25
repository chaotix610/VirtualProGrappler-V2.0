// Runs this packet's *.check.test.ts files against the real src/ catalog and moveset pipeline without
// touching tracked node_modules/.vite or node_modules/.vitest-cache: Vitest's root and caches live in a
// fresh temporary directory.
//   npx vitest run --config docs/animations/back-grapple-source-packet/scripts/packet.vitest.config.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(scripts, "../../../..");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "vpg-back-grapple-"));

export default {
  root,
  cacheDir: path.join(root, "vite-cache"),
  resolve: { alias: { "@": path.join(repo, "src"), "#data": path.join(repo, "data") } },
  server: { fs: { allow: [repo, root] } },
  test: { environment: "node", include: [path.join(scripts, "*.check.test.ts")], disableConsoleIntercept: true },
};
