/**
 * Application data module. Teaching focus: how authored configuration is normalized into a small runtime API used by screens and game systems.
 * File: src/data/arenaStore.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { ArenaData } from "./arenas";
import { saves } from "./save/runtime";
import { libraryIds, validateArena } from "./save/validation";

/**
 * Player saves use the browser repository. Explicit repository authoring uses
 * the development-only endpoint; it never runs as a side effect of player Save.
 */

const ENDPOINT = "/__arena-editor";

export interface SaveResult {
  /** Whether this record did not exist before this save. */
  created: boolean;
  /** Destination description, or a repository path for an authoring operation. */
  path: string;
}

/** Whether the arena files can be written from here. */
export async function repositorySaveAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${ENDPOINT}/status`);
    if (!res.ok) return false;
    const body = await res.json();
    return body?.writable === true;
  } catch {
    // A built app has no such endpoint; the network error is the answer.
    return false;
  }
}

/**
 * Writes an arena to data/environments/arenas/<id>.json.
 *
 * Throws with the server's own message on a rejected save, so a schema
 * violation reaches the editor as the specific field that was wrong rather
 * than a generic failure.
 */
export async function saveRepositoryArena(arena: ArenaData): Promise<SaveResult> {
  validateArena(arena);
  const res = await fetch(`${ENDPOINT}/save`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ arena }),
  });

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    const details = Array.isArray(body.details) ? `: ${body.details.join("; ")}` : "";
    throw new Error(`${body.error ?? `Save failed (${res.status})`}${details}`);
  }

  return { created: !!body.created, path: String(body.path ?? "") };
}

/** Player saves always use the selected browser save, including production builds. */
export async function saveAvailable(): Promise<boolean> { return saves.status.ready; }

export async function saveArena(arena: ArenaData): Promise<SaveResult> {
  validateArena(arena, libraryIds(saves.activeSave));
  const created = !saves.activeSave.arenas.some((candidate) => candidate.id === arena.id);
  await saves.putArena(arena);
  return { created, path: `${arena.id} ${saves.status.mode === "persistent" ? "in" : "for this session in"} ${saves.activeSave.name}` };
}
