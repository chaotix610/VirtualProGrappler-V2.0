/**
 * Persistence module. Teaching focus: how browser storage is validated, migrated, serialized, and exposed without leaking storage details into gameplay.
 * File: src/data/save/types.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ArenaData } from "../arenas";
import type { ArenaDraft } from "../arenaDraft";
import { PLAYER_SLOTS, type PlayerControlMappings } from "../controls";
import type { AudioSettings } from "../../audio/menuAudio";
import type { Part } from "../combat/types";
import { PROGRESS_LIMITS, emptyProgress, type ProgressRecord } from "./progress";

// Database upgrades, component schemas and portable formats evolve separately.
export const DATABASE_VERSION = 2;
export const WORKSPACE_VERSION = 5;
export const FORMAT_VERSION = 4;
export const COMPONENTS = { controls: 2, audio: 1, preferences: 1, arenas: 1, drafts: 1, images: 1, progress: 1, wrestlers: 1 } as const;
export type Component = keyof typeof COMPONENTS;

export interface GlobalSettings {
  controls: PlayerControlMappings;
  audio: AudioSettings;
  preferences: { remindOnExit: boolean };
}

export interface ArenaRecovery {
  id: "editor";
  editingId: string | null;
  draft: ArenaDraft;
}

export type ImageMime = "image/png" | "image/jpeg";

/** Derived from the stored bytes: the id is their SHA-256, so equal bytes share one record. */
export interface ImageInfo {
  id: string;
  mime: ImageMime;
  width: number;
  height: number;
  byteLength: number;
}

/** One save's library membership: the shared image plus how this save names it. */
export interface LibraryImage extends ImageInfo {
  name: string;
  importedAt: string;
}

/** The repository's image record. Bytes stay out of the JSON workspace. */
export interface StoredImage extends ImageInfo {
  blob: Blob;
}

export interface WrestlerLook {
  readonly activeCostume: number;
  readonly costumes: readonly { readonly fields: Readonly<Record<string, number>> }[];
}

export interface CreatedWrestlerCombatProfile {
  readonly baseProfileId: string;
  readonly heightRaw: number;
  readonly weightLb: number;
  readonly speed: 1 | 2 | 3;
  readonly movementStyle: number;
  readonly fightingStyle: number;
  readonly reversalStyle: number;
  readonly attack: Readonly<Record<Part, number>>;
  readonly defence: Readonly<Record<Part, number>>;
  readonly diveReach: number;
  readonly bleedTendency: number;
  readonly bleedingSpiritCode: number;
  readonly standingRegen: number;
  readonly bleedingRegen: number;
  readonly submissionSkill: number;
  readonly specificWeapon: number;
  readonly finisherSlots: readonly [number, number];
  readonly combatFlags: { readonly counterCapable: boolean; readonly comboStyle: boolean };
  readonly partner?: string | null;
  readonly rivals: readonly string[];
}

export interface CreatedWrestlerMoveset {
  readonly donorId: string;
  readonly slotOverrides: Readonly<Record<string, number | null>>;
}

interface WrestlerRecord {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly displayName: string;
  readonly shortName: string;
  readonly ringName?: string | null;
  readonly updatedAt: string;
  readonly revision: number;
  readonly look: WrestlerLook;
  readonly combatProfile: CreatedWrestlerCombatProfile;
  readonly moveset: CreatedWrestlerMoveset;
}

export interface CreatedWrestlerRecord extends WrestlerRecord {
  readonly source: "user";
  readonly createdAt: string;
}

export interface BundledWrestlerEditRecord extends WrestlerRecord {
  readonly source: "bundled_edit";
}

export const WRESTLER_LIMITS = Object.freeze({ maxCreated: 40, maxBundledEdits: 65, maxStatBudget: 30, maxSlotOverrides: 157 });
export function newWrestlerId(): string { return `caw_${crypto.randomUUID()}`; }

export interface SaveRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  arenas: ArenaData[];
  drafts: ArenaRecovery[];
  images: LibraryImage[];
  progress: ProgressRecord;
  wrestlers: CreatedWrestlerRecord[];
  bundledWrestlerEdits: BundledWrestlerEditRecord[];
  source?: { id: string; createdAt: string; exportedAt: string };
  lastBackup?: { attemptedAt: string; revision: number; settingsRevision: number };
}

export interface Workspace {
  schemaVersion: typeof WORKSPACE_VERSION;
  revision: number;
  activeSaveId: string;
  settingsRevision: number;
  settings: GlobalSettings;
  legacyMigrated: true;
  saves: SaveRecord[];
}

export interface BackupSnapshot {
  save: SaveRecord;
  settings: GlobalSettings;
  settingsRevision: number;
  /** Bytes for every image in `save.images`, keyed by id. */
  images: Map<string, Blob>;
}

export interface BackupEntry { path: string; component: Component; schemaVersion: 1 | 2; byteLength: number }
export interface BackupImageEntry extends BackupEntry { component: "images"; schemaVersion: 1; id: string; mime: ImageMime; width: number; height: number }

export interface BackupManifest {
  format: "virtual-pro-grappler";
  formatVersion: typeof FORMAT_VERSION;
  gameVersion: string;
  save: Pick<SaveRecord, "id" | "name" | "createdAt" | "updatedAt" | "revision">;
  exportedAt: string;
  settingsRevision: number;
  components: typeof COMPONENTS;
  entries: (BackupEntry | BackupImageEntry)[];
}

type LegacyComponentsV3 = Omit<typeof COMPONENTS, "wrestlers">;
type LegacyComponentsV2ControlsV2 = Omit<LegacyComponentsV3, "progress">;
type LegacyComponentsV2ControlsV1 = Omit<LegacyComponentsV2ControlsV2, "controls"> & { controls: 1 };
type LegacyManifest = Omit<BackupManifest, "formatVersion" | "components">;

export type BackupManifestV1 = LegacyManifest & { formatVersion: 1; components: Omit<LegacyComponentsV2ControlsV1, "images"> };
export type BackupManifestV2ControlsV1 = LegacyManifest & { formatVersion: 2; components: LegacyComponentsV2ControlsV1 };
export type BackupManifestV2ControlsV2 = LegacyManifest & { formatVersion: 2; components: LegacyComponentsV2ControlsV2 };
export type BackupManifestV3 = LegacyManifest & { formatVersion: 3; components: LegacyComponentsV3 };
export type ReadableBackupManifest = BackupManifest | BackupManifestV1 | BackupManifestV2ControlsV1 | BackupManifestV2ControlsV2 | BackupManifestV3;

const MiB = 1024 * 1024;

export const LIMITS = {
  saves: 20,
  arenas: 100,
  /** Library size per save, counting unused images. */
  images: 64,
  libraryBytes: 64 * MiB,
  /** One stored (processed) image. */
  imageBytes: 4 * MiB,
  imageSide: 2048,
  imagePixels: 2048 * 2048,
  /** What an import may hand the decoder before it is downscaled. */
  importFileBytes: 32 * MiB,
  importSide: 16384,
  importPixels: 50_000_000,
  archiveBytes: 80 * MiB,
  wrestlers: WRESTLER_LIMITS.maxCreated,
  bundledWrestlerEdits: WRESTLER_LIMITS.maxBundledEdits,
  entries: 256,
  /** One JSON entry, and all JSON entries together. */
  entryBytes: 128 * 1024,
  jsonBytes: 8 * MiB,
  extractedBytes: 72 * MiB,
  ...PROGRESS_LIMITS,
} as const;

export function backupFileCount(save: SaveRecord): number {
  // Manifest, audio, preferences, image library, progress and unlockables.
  const fixedFiles = 6 + PLAYER_SLOTS.length;
  return fixedFiles + save.arenas.length + save.drafts.length + save.images.length +
    save.wrestlers.length + save.bundledWrestlerEdits.length;
}

export function copy<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }

export function newSave(name: string, now = new Date().toISOString()): SaveRecord {
  return {
    id: crypto.randomUUID(), name: name.trim(), createdAt: now, updatedAt: now, revision: 0,
    arenas: [], drafts: [], images: [], progress: emptyProgress(), wrestlers: [], bundledWrestlerEdits: [],
  };
}
