/**
 * Application data module. Teaching focus: how authored configuration is normalized into a small runtime API used by screens and game systems.
 * File: src/data/assets.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
/**
 * Maps domain-organized repository paths to Vite URLs. All runtime resources
 * are bundled; source files under a domain's source/ directory are excluded.
 */

const modules = import.meta.glob(
  [
    "../../assets/**/*.{png,jpg,jpeg,webp,gif,svg,ico,ttf,otf,woff,woff2,glb,mp3,ogg,wav}",
    "!../../assets/**/source/**",
    // CHAR-D5: the legacy 2x AKI Man export is test-only regression evidence.
    "!../../assets/characters/models/legacy/**",
    // Modular creator library (3,149 lazy files) is served on demand via vite-creator-assets.
    "!../../assets/characters/creator/**",
    // Extractor filenames containing # cannot be used as module specifiers.
    "!../../assets/**/*#*",
  ],
  { eager: true, query: "?url", import: "default" }
) as Record<string, string>;

/**
 * Authored repository path -> emitted URL.
 *
 * Glob keys arrive relative to this file, so the `../../` prefix is stripped
 * to get back to the path as the JSON files write it.
 */
const byRepoPath = new Map<string, string>();
for (const [key, url] of Object.entries(modules)) {
  byRepoPath.set(key.replace(/^(\.\.\/)+/, ""), url);
}

/** Every bundled runtime asset, keyed by repository path. */
export function knownAssetPaths(): string[] {
  return [...byRepoPath.keys()].sort();
}

/**
 * The URL for an authored repository path, or null when there is none.
 *
 * This is the single entry point for turning a path as written in the JSON
 * content files - or in config - into something the browser can fetch,
 * across all game domains.
 */
export function resolveAsset(repoPath: string): string | null {
  return byRepoPath.get(repoPath) ?? null;
}

/**
 * The URL for an authored path, throwing when it is missing.
 *
 * Used where a missing image means the screen is broken rather than merely
 * degraded, so the failure surfaces at load instead of as an empty box.
 */
export function requireAsset(repoPath: string): string {
  const url = resolveAsset(repoPath);
  if (url === null) {
    throw new Error(
      `No bundled asset for "${repoPath}". Either the file is missing or it ` +
        `lives outside the trees globbed in src/data/assets.ts.`
    );
  }
  return url;
}

/**
 * Which of the given paths resolve to nothing.
 *
 */
export function missingAssets(repoPaths: Iterable<string>): string[] {
  const missing: string[] = [];
  for (const path of repoPaths) {
    if (resolveAsset(path) === null) missing.push(path);
  }
  return missing;
}
