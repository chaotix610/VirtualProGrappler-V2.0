/**
 * Shared match resource preparation for Production Singles and the Match Dev
 * Tool (MODE-D7, CHAR-D2).
 * File: src/data/combat/matchResources.ts
 *
 * Decodes exactly the startup `strikeClipFiles(movesets, combatCatalog)` union
 * and one frozen normalized (`0.01`) hit-radius vector per distinct model path.
 * Pass the session's `CombatModelResources` so `MatchArenaScene` imports the
 * same GLB bytes the radii decoder read. Every read honours the abort signal,
 * and failed reads and decodes are dropped from the caches so a retry fetches
 * them again.
 */
import { resolveAsset as resolveBundledAsset } from "../assets";
import type { AnimationClip } from "@/game/combat/animation";
import { clipDefinition, clipLoader, type ClipBytes } from "./animations";
import { combatCatalog } from "./catalog";
import { CombatModelResources } from "./hitRadii";
import { strikeClipFiles, type StrikeClipLibrary } from "./strikeClips";
import type { ResolvedMoveset } from "./types";

export interface MatchResourceRequest {
  /** Every participant's resolved moveset, in slot order (mirrors may repeat). */
  readonly movesets: readonly ResolvedMoveset[];
  /** Every participant's repository GLB path, in slot order (mirrors may repeat). */
  readonly modelPaths: readonly string[];
  /** Cancels the attempt: pending reads reject and later on-demand loads fail. */
  readonly signal?: AbortSignal;
  /** Repository-path byte reader for clips (and models when `models` is omitted). */
  readonly bytes?: ClipBytes;
  /** Session model cache shared with the renderer; left alive for the caller to dispose. */
  readonly models?: CombatModelResources;
  /** Asset resolver for the default fetch reader. Defaults to the bundled asset map. */
  readonly resolveAsset?: (path: string) => string | null;
}

export interface MatchResources {
  /** Startup clips plus on-demand `load` for later moves. */
  readonly clips: StrikeClipLibrary;
  /** Frozen normalized hit radii by model path; mirrors share one vector. */
  readonly radii: ReadonlyMap<string, readonly number[]>;
  /** The decoded startup union, ascending. */
  readonly startupClipFiles: readonly number[];
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Settles with the signal's reason on abort even if `pending` never does; late results are dropped. */
function abortable<T>(pending: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return pending;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    pending.then(value => {
      signal.removeEventListener("abort", abort);
      if (signal.aborted) reject(signal.reason);
      else resolve(value);
    }, error => {
      signal.removeEventListener("abort", abort);
      reject(error);
    });
  });
}

/** A `fetch` reader over an asset resolver, named by repository path on failure. */
export function fetchMatchBytes(
  resolve: (path: string) => string | null = resolveBundledAsset,
): (path: string, signal?: AbortSignal) => Promise<ArrayBuffer> {
  return async (path, signal) => {
    const url = resolve(path);
    if (!url) throw new Error(`${path}: required asset is missing`);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.arrayBuffer();
  };
}

/**
 * Prepares the clips and hit radii every participant needs before the first
 * update. The returned library keeps loading on demand with the same signal.
 */
export async function loadMatchResources(request: MatchResourceRequest): Promise<MatchResources> {
  const { movesets, modelPaths, signal, models } = request;
  if (!movesets.length) throw new Error("Match resources need at least one moveset");
  if (!modelPaths.length || modelPaths.some(path => typeof path !== "string" || !path)) {
    throw new Error("Match resources need a model path for every participant");
  }
  signal?.throwIfAborted();
  const fetchBytes = fetchMatchBytes(request.resolveAsset ?? resolveBundledAsset);
  const read: ClipBytes = async path => {
    signal?.throwIfAborted();
    return abortable(request.bytes ? request.bytes(path) : fetchBytes(path, signal), signal);
  };
  // clipLoader coalesces concurrent reads per file and forgets rejected ones.
  const decode = clipLoader(read);
  const decoded = new Map<number, AnimationClip>();
  const load = async (files: readonly number[]): Promise<void> => {
    signal?.throwIfAborted();
    await Promise.all([...new Set(files)].filter(file => !decoded.has(file)).map(async file => {
      let path = "";
      try {
        path = clipDefinition(file).path;
        const clip = await abortable(decode(file), signal);
        signal?.throwIfAborted();
        decoded.set(file, clip);
      } catch (cause) {
        if (signal?.aborted) throw signal.reason;
        throw new Error(`Animation file ${file}${path ? ` (${path})` : ""}: ${message(cause)}`, { cause });
      }
    }));
  };

  const startupClipFiles = strikeClipFiles(movesets, combatCatalog);
  const resources = models ?? new CombatModelResources((path, modelSignal) => request.bytes
    ? request.bytes(path)
    : fetchBytes(path, modelSignal), signal);
  const paths = [...new Set(modelPaths)];
  let vectors: readonly (readonly number[])[];
  try {
    [vectors] = await Promise.all([
      Promise.all(paths.map(path => abortable(resources.radii(path), signal))),
      load(startupClipFiles),
    ]);
  } finally {
    if (!models) resources.dispose();
  }
  signal?.throwIfAborted();
  const radii: ReadonlyMap<string, readonly number[]> = new Map(paths.map((path, index) => [path, vectors[index]]));
  return Object.freeze({
    clips: {
      load,
      get(file: number) {
        const clip = decoded.get(file);
        if (!clip) throw new Error(`Animation file ${file} is not loaded for this match`);
        return clip;
      },
    },
    radii,
    startupClipFiles,
  });
}
