/**
 * Persistence module. Teaching focus: how browser storage is validated, migrated, serialized, and exposed without leaking storage details into gameplay.
 * File: src/data/save/migrations.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { AUDIO_STORAGE_KEY } from "../../audio/menuAudio";
import { PAD_CONTROLS, STORAGE_KEY, defaultMapping, defaultPlayerMappings, type ControlMapping } from "../controls";
import { emptyProgress } from "./progress";
import { WORKSPACE_VERSION, copy, newSave, type GlobalSettings, type Workspace } from "./types";
import { validateSettings, validateWorkspace, validateWorkspaceV1, validateWorkspaceV2, validateWorkspaceV3, validateWorkspaceV4 } from "./validation";

export function defaultSettings(): GlobalSettings {
  return { controls: defaultPlayerMappings(), audio: { muted: false, volume: 0.5 }, preferences: { remindOnExit: true } };
}

/** Legacy localStorage is consulted only when the database has no committed workspace. */
export function firstWorkspace(storage?: Pick<Storage, "getItem"> | null): { workspace: Workspace; warnings: string[] } {
  const settings = defaultSettings();
  const warnings: string[] = [];
  const read = (key: string): unknown => {
    try { const value = storage?.getItem(key); return value ? JSON.parse(value) : null; }
    catch { warnings.push(`Could not migrate ${key}; its original value was preserved.`); return null; }
  };
  const controls = read(STORAGE_KEY) as { bindings?: Record<string, unknown> } | null;
  if (controls?.bindings && typeof controls.bindings === "object") {
    const p1 = defaultMapping();
    settings.controls[0] = p1;
    const explicit = new Set<string>();
    const present = new Set<string>();
    const pattern = /^([A-Za-z][A-Za-z0-9]*|mouse:[0-9]+|gamepad:button:[0-9]+|gamepad:axis:[0-9]+:(positive|negative))$/;
    for (const control of PAD_CONTROLS) {
      const values = controls.bindings[control];
      if (!Array.isArray(values)) continue;
      present.add(control);
      p1.bindings[control] = values.filter((input): input is string => {
        if (typeof input !== "string" || !pattern.test(input) || explicit.has(input)) return false;
        explicit.add(input);
        return true;
      });
    }
    // Explicit overrides take ownership from missing controls' defaults.
    for (const control of PAD_CONTROLS) if (!present.has(control)) {
      p1.bindings[control] = p1.bindings[control].filter((input) => !explicit.has(input));
    }
  }
  const audio = read(AUDIO_STORAGE_KEY) as Record<string, unknown> | null;
  if (typeof audio?.muted === "boolean") settings.audio.muted = audio.muted;
  if (typeof audio?.volume === "number" && Number.isFinite(audio.volume)) settings.audio.volume = Math.min(1, Math.max(0, audio.volume));
  validateSettings(settings);
  const save = newSave("My Save");
  return { workspace: { schemaVersion: WORKSPACE_VERSION, revision: 0, activeSaveId: save.id, settingsRevision: 0, settings, legacyMigrated: true, saves: [save] }, warnings };
}

/** Migrate frozen historical workspaces step by step to the current version. */
export function migrateWorkspace(value: unknown): Workspace {
  const version = value && typeof value === "object" ? (value as { schemaVersion?: unknown }).schemaVersion : undefined;
  if (version === WORKSPACE_VERSION) return copy(value as Workspace);
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4) {
    throw new Error(`Unsupported local save version (${String(version)}). Update the application before opening this local save.`);
  }

  let current = copy(value) as Record<string, unknown>;
  if (current.schemaVersion === 1) {
    validateWorkspaceV1(current);
    const saves = current.saves as Array<Record<string, unknown>>;
    for (const save of saves) save.images = [];
    current.schemaVersion = 2;
  }
  if (current.schemaVersion === 2) {
    validateWorkspaceV2(current);
    const settings = current.settings as Omit<GlobalSettings, "controls"> & { controls: ControlMapping };
    current = {
      ...current,
      schemaVersion: 3,
      settings: { ...settings, controls: defaultPlayerMappings(settings.controls) },
    };
  }
  if (current.schemaVersion === 3) {
    validateWorkspaceV3(current);
    const saves = current.saves as Array<Record<string, unknown>>;
    for (const save of saves) save.progress = emptyProgress();
    current.schemaVersion = 4;
  }
  if (current.schemaVersion === 4) {
    validateWorkspaceV4(current);
    const saves = current.saves as Array<Record<string, unknown>>;
    for (const save of saves) {
      save.wrestlers = [];
      save.bundledWrestlerEdits = [];
    }
    current.schemaVersion = WORKSPACE_VERSION;
  }

  const workspace = current as unknown as Workspace;
  validateWorkspace(workspace);
  return workspace;
}
