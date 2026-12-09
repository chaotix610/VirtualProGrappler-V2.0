/**
 * Persistence module. Teaching focus: how browser storage is validated, migrated, serialized, and exposed without leaking storage details into gameplay.
 * File: src/data/save/runtime.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { applyPlayerMappings, setPlayerMappingsPersistence } from "../controls";
import { applyAudioSettings, setAudioPersistence } from "../../audio/menuAudio";
import { publishUserArenas, isBundledArena } from "../arenas";
import { publishUserWrestlers } from "../wrestlers";
import { SaveCoordinator } from "./coordinator";
import { LIMITS, copy, type ArenaRecovery, type LibraryImage } from "./types";
import { libraryIds, validateRecovery } from "./validation";
import { libraryName, prepareImport, verifyDecodes } from "./images";
import { browserCodec } from "./imageCodec";
import type { decodeBackup } from "./archive";

export { emptyProgress, isMatchCommitEligible, type MatchCommitResult, type MatchCompletionCommitRequest, type ProgressRecord } from "./progress";
export {
  WRESTLER_LIMITS, newWrestlerId, statBudgetTotal,
  type BundledWrestlerEditRecord, type CreatedWrestlerCombatProfile, type CreatedWrestlerMoveset,
  type CreatedWrestlerProfile, type CreatedWrestlerRecord, type WrestlerLook,
} from "./wrestlerSchema";
export { bundledWrestlerEditById, bundledWrestlerEdits, userWrestlerById, userWrestlers } from "../wrestlers";

/** Load profile and moveset tools on demand. */
export function loadWrestlerTools() { return import("./wrestlers"); }

export const saves = new SaveCoordinator({
  onPublish(workspace) {
    const save = workspace.saves.find((candidate) => candidate.id === workspace.activeSaveId)!;
    publishUserArenas(save.arenas);
    publishUserWrestlers(save.wrestlers, save.bundledWrestlerEdits);
    const settings = saves.effectiveSettings;
    applyPlayerMappings(settings.controls);
    applyAudioSettings(settings.audio);
  },
});

export async function startSaves(): Promise<void> {
  await saves.start();
  setPlayerMappingsPersistence(controls => saves.settingsChanged({ ...saves.effectiveSettings, controls }));
  setAudioPersistence(audio => saves.settingsChanged({ ...saves.effectiveSettings, audio }));
  await migrateArenaDraft();
}

if (import.meta.hot) import.meta.hot.dispose(() => saves.dispose());

export const LEGACY_DRAFT_KEY = "vpg.arenaEditor.draft";

/** Only a supported, resource-valid draft migrates, and its original survives until commit. */
async function migrateArenaDraft(): Promise<void> {
  if (saves.status.mode !== "persistent" || saves.activeSave.drafts.length) return;
  try {
    const raw = sessionStorage.getItem(LEGACY_DRAFT_KEY);
    if (!raw) return;
    const parked = JSON.parse(raw);
    const recovery: ArenaRecovery = { id: "editor", editingId: parked.editingId ?? null, draft: copy(parked.draft) };
    if (recovery.editingId && isBundledArena(recovery.editingId)) {
      recovery.editingId = null;
      recovery.draft.id = `${recovery.draft.id}_copy`;
    }
    validateRecovery(recovery, libraryIds(saves.activeSave));
    saves.draftChanged(saves.activeSave.id, recovery);
    await saves.flush();
    sessionStorage.removeItem(LEGACY_DRAFT_KEY);
  } catch (error) {
    saves.status.error = `Previous editor draft was preserved but could not be migrated: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Lazy archive code keeps ZIP tooling out of the main menu bundle. */
export async function downloadBackup(): Promise<void> {
  const snapshot = await saves.snapshot(true);
  const { encodeBackup } = await import("./archive");
  const bytes = await encodeBackup(snapshot);
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: "application/zip" }));
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${snapshot.save.name.replace(/[^a-zA-Z0-9_-]/g, "_") || "my-save"}.vpg`;
    document.body.append(anchor);
    try { anchor.click(); } finally { anchor.remove(); }
    await saves.recordBackupAttempt(snapshot, new Date().toISOString());
  } finally { setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}

/** Decodes, re-encodes and stores a chosen file in the selected save's library. */
export async function importImageFile(file: File): Promise<{ image: LibraryImage; duplicate: boolean }> {
  const prepared = await prepareImport(file, browserCodec);
  return saves.importImage(prepared, libraryName(file.name));
}

export type StagedBackup = Awaited<ReturnType<typeof decodeBackup>>;

/** Everything a restore needs is extracted and checked here, before any write is offered. */
export async function stageBackup(file: File): Promise<StagedBackup> {
  if (file.size > LIMITS.archiveBytes) throw new Error("Backup exceeds 80 MiB.");
  const { decodeBackup } = await import("./archive");
  const staged = await decodeBackup(new Uint8Array(await file.arrayBuffer()));
  await verifyDecodes(staged.snapshot.save.images, staged.snapshot.images, browserCodec);
  return staged;
}
