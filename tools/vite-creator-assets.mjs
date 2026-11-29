/**
 * Vite plugin serving and copying the lazy 19-bone AKI modular character creator
 * asset library (`assets/characters/creator/`) without inflating the JS entry
 * bundle's `import.meta.glob` map.
 */
import fs from "node:fs";
import path from "node:path";

const PREFIX = "/assets/characters/creator/";

const MIME = {
  ".json": "application/json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};

function serveCreatorMiddleware(creatorRoot) {
  const rootPrefix = `${creatorRoot}${path.sep}`;
  return (req, res, next) => {
    const rawUrl = req.url ?? "";
    const pathname = rawUrl.split("?")[0];
    if (!pathname.startsWith(PREFIX)) return next();
    const rel = decodeURIComponent(pathname.slice(PREFIX.length));
    const resolved = path.resolve(creatorRoot, rel);
    if (!resolved.startsWith(rootPrefix) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.setHeader("Content-Type", MIME[ext] ?? "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=3600");
    fs.createReadStream(resolved).pipe(res);
  };
}

export function creatorAssetsPlugin() {
  let projectRoot = process.cwd();
  let outDir = "dist";
  return {
    name: "vpg-creator-assets",
    configResolved(config) {
      projectRoot = config.root;
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use(serveCreatorMiddleware(path.resolve(projectRoot, "assets/characters/creator")));
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveCreatorMiddleware(path.resolve(projectRoot, "assets/characters/creator")));
    },
    writeBundle(options) {
      const source = path.resolve(projectRoot, "assets/characters/creator");
      if (!fs.existsSync(source)) return;
      const targetDir = options.dir ? path.resolve(options.dir) : path.resolve(projectRoot, outDir);
      const destination = path.join(targetDir, "assets/characters/creator");
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.cpSync(source, destination, { recursive: true, force: true });
    },
  };
}
