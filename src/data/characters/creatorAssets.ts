import { clipDefinition } from "../combat/animations";
import type { CharacterManifest, WrestlerDocument, WrestlerSummary } from "./characterLook";

export const CREATOR_ASSET_PREFIX = "assets/characters/creator/";

export interface CreatorRosterIndex {
  readonly version: number;
  readonly wrestlers: readonly string[];
  readonly summaries: readonly WrestlerSummary[];
}

export interface PreviewAnimationPreset {
  readonly id: string;
  readonly label: string;
  readonly fileId: number | null;
}

function preview(id: string, label: string, file: number): PreviewAnimationPreset {
  return { id, label, fileId: clipDefinition(file).file };
}

export const CREATOR_PREVIEW_ANIMATIONS: readonly PreviewAnimationPreset[] = Object.freeze([
  ...Array.from({ length: 7 }, (_, style) => preview(`stance-${style}`, `Idle Stance ${style + 1}`, 11737 + style)),
  preview("walk-forward", "Walk Forward", 12103),
  preview("dazed", "Dazed Stance", 12556),
  { id: "rest", label: "AKI Rest Pose", fileId: null },
]);

export function creatorAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL;
  const path = relativePath.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
  return `${base}${base.endsWith("/") || !base ? "" : "/"}${CREATOR_ASSET_PREFIX}${path}`;
}

const jsonCache = new Map<string, Promise<unknown>>();

function loadJson<T>(path: string): Promise<T> {
  let pending = jsonCache.get(path);
  if (!pending) {
    pending = fetch(creatorAssetUrl(path)).then(response => {
      if (!response.ok) throw new Error(`Cannot load creator asset ${path}: ${response.status}`);
      return response.json();
    }).catch(error => {
      jsonCache.delete(path);
      throw error;
    });
    jsonCache.set(path, pending);
  }
  return pending as Promise<T>;
}

export function loadCreatorManifest(): Promise<CharacterManifest> {
  return loadJson("manifest.json");
}

export function loadCreatorRoster(): Promise<CreatorRosterIndex> {
  return loadJson("roster.json");
}

export function loadBundledCreatorWrestler(id: string): Promise<WrestlerDocument> {
  if (!/^[a-z0-9-]+$/.test(id)) return Promise.reject(new Error(`Invalid bundled wrestler ID: ${id}`));
  return loadJson(`wrestlers/${id}.json`);
}
