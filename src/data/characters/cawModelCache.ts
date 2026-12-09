/**
 * Lazy on-demand 19-bone AKI GLB compiler & cache for Persistence S4 custom
 * wrestlers playing in Production Singles and Match Setup's 3D preview.
 */
import { CharacterLookBook, applyCostumeFieldValues, type CharacterManifest } from "./characterLook";
import { loadCreatorManifest } from "./creatorAssets";
import type { CreatedWrestlerRecord } from "@/data/save/wrestlerSchema";
import { userWrestlerById } from "@/data/wrestlers";
import { compileModularCharacterGlb, type CompileModularCharacterOptions } from "@/renderer/character/CharacterComposer";

const CAW_MODEL_PREFIX = "caw-model:";
const MAX_CACHED_MODELS = 8;

const glbCache = new Map<string, Promise<ArrayBuffer>>();
let lookBookPromise: Promise<{ manifest: CharacterManifest; lookBook: CharacterLookBook }> | undefined;

export function cawModelPath(wrestler: Pick<CreatedWrestlerRecord, "id" | "revision" | "look">): string {
  return `${CAW_MODEL_PREFIX}${wrestler.id}@${wrestler.revision}:c${wrestler.look.activeCostume}`;
}

export function isCawModelPath(path: string): boolean {
  return path.startsWith(CAW_MODEL_PREFIX);
}

export function parseCawModelPath(path: string): { id: string; revision: number; costumeIndex: number } | null {
  if (!isCawModelPath(path)) return null;
  const match = /^caw-model:(caw_[a-f0-9-]+)@(\d+):c(\d+)$/.exec(path);
  if (!match) return null;
  return { id: match[1], revision: Number(match[2]), costumeIndex: Number(match[3]) };
}

function defaultLookBook(): Promise<{ manifest: CharacterManifest; lookBook: CharacterLookBook }> {
  if (!lookBookPromise) {
    lookBookPromise = loadCreatorManifest()
      .then((manifest) => ({ manifest, lookBook: new CharacterLookBook(manifest) }))
      .catch((error) => {
        lookBookPromise = undefined;
        throw error;
      });
  }
  return lookBookPromise;
}

export interface CompileCawModelOptions extends CompileModularCharacterOptions {
  readonly manifest?: CharacterManifest;
  readonly bypassCache?: boolean;
}

/** Compiles one created wrestler's active costume into a combat-ready 19-bone AKI GLB ArrayBuffer. */
export async function compileCawModelBytes(
  wrestler: CreatedWrestlerRecord,
  options: CompileCawModelOptions = {},
): Promise<ArrayBuffer> {
  const key = cawModelPath(wrestler);
  const useCache = !options.bypassCache && !options.fetchBytes && !options.manifest;
  if (useCache) {
    const existing = glbCache.get(key);
    if (existing) {
      // LRU refresh.
      glbCache.delete(key);
      glbCache.set(key, existing);
      return existing;
    }
  }

  const pending = (async () => {
    const loaded = options.manifest
      ? { manifest: options.manifest, lookBook: new CharacterLookBook(options.manifest) }
      : await defaultLookBook();
    const savedCostume = wrestler.look.costumes[wrestler.look.activeCostume] ?? wrestler.look.costumes[0];
    const costume = applyCostumeFieldValues(loaded.lookBook, { fields: {} }, savedCostume?.fields ?? {});
    const recipe = loaded.lookBook.recipe(costume, { entrance: false });
    return compileModularCharacterGlb(loaded.manifest, recipe, {
      name: wrestler.id,
      fetchBytes: options.fetchBytes,
      encodePng: options.encodePng,
      rootScale: options.rootScale,
    });
  })();

  if (!useCache) return pending;
  pending.catch(() => {
    if (glbCache.get(key) === pending) glbCache.delete(key);
  });
  glbCache.set(key, pending);
  while (glbCache.size > MAX_CACHED_MODELS) {
    const oldest = glbCache.keys().next().value;
    if (oldest !== undefined) glbCache.delete(oldest);
    else break;
  }
  return pending;
}

/**
 * Wraps a bundled asset byte reader so synthetic `caw-model:` paths compile
 * on demand from the snapshot's `CreatedWrestlerRecord` (or the active save).
 */
export function withCawModelBytes(
  fallback: (path: string, signal?: AbortSignal) => Promise<ArrayBuffer>,
  records?: ReadonlyMap<string, CreatedWrestlerRecord>,
  compileOptions?: CompileCawModelOptions,
): (path: string, signal?: AbortSignal) => Promise<ArrayBuffer> {
  return async (path, signal) => {
    if (!isCawModelPath(path)) return fallback(path, signal);
    signal?.throwIfAborted();
    const parsed = parseCawModelPath(path);
    if (!parsed) throw new Error(`Invalid custom wrestler model path: ${path}`);
    const record = records?.get(parsed.id) ?? userWrestlerById(parsed.id);
    if (!record) throw new Error(`Custom wrestler ${parsed.id} is no longer available in this save.`);
    const buffer = await compileCawModelBytes(record, compileOptions);
    signal?.throwIfAborted();
    return buffer;
  };
}

export function clearCawModelCache(): void {
  glbCache.clear();
}
