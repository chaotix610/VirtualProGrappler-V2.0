/**
 * Production Singles pre-match setup domain (MODE-D1–MODE-D5).
 * File: src/ui/combat/singlesSetup.ts
 *
 * The setup draft is a plain record of origin, ordered wrestler IDs and writer
 * choices, CPU difficulty, arena key, rules and start options. Setup and the
 * production match both call `resolveSinglesLaunch` to turn a draft into a
 * frozen launch snapshot or a list of player-facing blocking issues.
 *
 * This module stays free of Babylon, the match runtime and the match scene:
 * Setup imports it statically and `App` imports only its types. It loads the
 * combat roster, so keep it behind Setup's async boundary.
 * [Contract](../../../docs/combat/PRODUCTION-SINGLES-CONTRACT.md#pre-match-setup)
 */
import { bundledArenaById, bundledArenaIds, type ArenaData } from "@/data/arenas";
import { resolveAsset as resolveBundledAsset } from "@/data/assets";
import { isSinglesWrestlerId, resolvePlayableSinglesWrestler, type SinglesWrestler } from "@/data/combat/singlesRoster";
import { referencedImages } from "@/data/save/images";
import { saves } from "@/data/save/runtime";
import type { CreatedWrestlerRecord, SaveRecord } from "@/data/save/types";
import { stageById } from "@/data/stages";
import { STANDARD_SINGLES, validateRules, validateStartOptions } from "@/game/combat/director/rules";
import { matchArenaUnsupportedReason } from "@/renderer/matchArenaPresets";
import type { DeviceSnapshot, DeviceStatus } from "@/game/InputRouter";
import type { CpuDifficulty } from "@/game/combat/cpu/types";
import type { CountOutRule, MatchRules, MatchStartOptions } from "@/game/combat/director/types";
import type { SinglesWriterLayout } from "./matchBootstrap";

/** Which menu opened Setup; Back returns there. */
export type SinglesOrigin = "exhibition" | "single_play";
export type SinglesControl = "human" | "cpu";

/** A bundled arena by ID, or a committed custom arena of one exact save. */
export type SinglesArenaKey =
  | { readonly kind: "bundled"; readonly arenaId: string }
  | { readonly kind: "custom"; readonly saveId: string; readonly arenaId: string };

export interface SinglesParticipantDraft {
  wrestlerId: string;
  control: SinglesControl;
  /** Used only while `control === "cpu"`; retained so switching back keeps the choice. */
  difficulty: CpuDifficulty;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
/** Director rules as the form edits them; `resolveSinglesLaunch` validates and freezes a copy. */
export type SinglesRulesDraft = Mutable<MatchRules>;
export type SinglesStartDraft = Mutable<MatchStartOptions>;

export interface SinglesSetupDraft {
  origin: SinglesOrigin;
  participants: [SinglesParticipantDraft, SinglesParticipantDraft];
  arena: SinglesArenaKey;
  rules: SinglesRulesDraft;
  start: SinglesStartDraft;
}

export interface SinglesArenaOption {
  readonly key: SinglesArenaKey;
  readonly keyString: string;
  readonly arenaId: string;
  readonly displayName: string;
  readonly isCustom: boolean;
  readonly stageId: string | null;
  readonly stageName: string | null;
  /** The arena's configured preview, else its stage's namesake preview, else null. */
  readonly previewUrl: string | null;
  readonly supported: boolean;
  readonly unsupportedReason: string | null;
}

export type SinglesLaunchErrorCode =
  | "no_finish" | "invalid_rules" | "invalid_start"
  | "unknown_wrestler" | "wrestler_unavailable"
  | "p1_cpu_requires_cpu_p2" | "p1_device_unassigned" | "p1_device_disconnected"
  | "p2_device_unassigned" | "p2_device_disconnected"
  | "arena_missing" | "arena_hidden" | "arena_unsupported" | "arena_other_save" | "arena_deleted" | "arena_image_missing";

export type SinglesLaunchField = "rules" | "start" | "p1" | "p2" | "arena";

/** A blocking, player-facing setup issue. Messages never contain paths or exception text. */
export interface SinglesLaunchError {
  readonly code: SinglesLaunchErrorCode;
  readonly field: SinglesLaunchField;
  readonly message: string;
}

/** A frozen launch snapshot for one attempt (Start, Restart, Rematch or retry). */
export interface ResolvedSinglesLaunch {
  readonly origin: SinglesOrigin;
  /** The save selected at launch; null only before saves have loaded. */
  readonly originSaveId: string | null;
  /** Deep-frozen copy of the committed arena, textures included. */
  readonly arena: ArenaData;
  readonly arenaKey: string;
  readonly arenaId: string;
  readonly arenaDisplayName: string;
  /** Diagnostic label only. */
  readonly arenaPath: string;
  readonly isCustomArena: boolean;
  readonly stageId: string;
  /** Every texture value the arena names, for `acquireImageUrls`. */
  readonly textureValues: readonly string[];
  readonly participants: readonly [SinglesWrestler, SinglesWrestler];
  readonly writers: SinglesWriterLayout;
  readonly rules: MatchRules;
  readonly start: MatchStartOptions;
}

export type SinglesLaunchResolution =
  | { readonly ok: true; readonly launch: ResolvedSinglesLaunch; readonly errors: readonly [] }
  | { readonly ok: false; readonly launch: null; readonly errors: readonly SinglesLaunchError[] };

type SetupSave = Pick<SaveRecord, "id" | "arenas" | "images"> & { readonly wrestlers?: readonly CreatedWrestlerRecord[] };

/** Live state a resolution reads. Every field is injectable for tests. */
export interface SinglesSetupContext {
  /** The selected save. Defaults to `saves.activeSave`, or null before saves load. */
  readonly activeSave?: SetupSave | null;
  /**
   * Live device assignments. Omitted or null skips device checks: the match
   * host handles a disconnect through pause and rejoin instead.
   */
  readonly devices?: DeviceSnapshot | null;
  readonly bundledArenaIds?: () => readonly string[];
  readonly bundledArenaById?: (id: string) => ArenaData | null;
  readonly resolveAsset?: (path: string) => string | null;
}

export const DEFAULT_ARENA_ID = "raw";
export const NO_FINISH_MESSAGE = "Enable a finish rule or set a time limit.";
/** MODE-D4: production start options. Match Dev keeps `DEFAULT_START`. */
export const PRODUCTION_START: MatchStartOptions = Object.freeze({ preBellUpdates: 30, winnerTaunt: true });

export const PLANNED_MATCH_TYPES: readonly { readonly name: string; readonly format: string }[] = Object.freeze([
  { name: "Tag Match", format: "2 vs. 2" },
  { name: "Triple Threat Match", format: "1 vs. 1 vs. 1" },
  { name: "Handicap Match", format: "2 vs. 1" },
  { name: "Cage Match", format: "1 vs. 1" },
].map(entry => Object.freeze(entry)));

export type CountOutChoice = "10" | "20" | "off";
export const COUNT_OUT_CHOICES: readonly { readonly value: CountOutChoice; readonly label: string; readonly rule: CountOutRule }[] =
  Object.freeze([
    { value: "10", label: "10", rule: Object.freeze({ enabled: true, limit: 10 }) },
    { value: "20", label: "20", rule: Object.freeze({ enabled: true, limit: 20 }) },
    { value: "off", label: "Off", rule: Object.freeze({ enabled: false, limit: 10 }) },
  ] as const);

export type TimeLimitChoice = "unlimited" | "5" | "10" | "15" | "20" | "30";
export const TIME_LIMIT_CHOICES: readonly { readonly value: TimeLimitChoice; readonly label: string; readonly minutes: number | null }[] =
  Object.freeze([
    { value: "unlimited", label: "Unlimited", minutes: null },
    { value: "5", label: "5 min", minutes: 5 },
    { value: "10", label: "10 min", minutes: 10 },
    { value: "15", label: "15 min", minutes: 15 },
    { value: "20", label: "20 min", minutes: 20 },
    { value: "30", label: "30 min", minutes: 30 },
  ] as const);

export type PreBellChoice = "30" | "0";
export const PRE_BELL_CHOICES: readonly { readonly value: PreBellChoice; readonly label: string; readonly updates: number }[] =
  Object.freeze([
    { value: "30", label: "30 ticks", updates: 30 },
    { value: "0", label: "Immediate", updates: 0 },
  ] as const);

export const DIFFICULTY_CHOICES: readonly { readonly value: CpuDifficulty; readonly label: string }[] = Object.freeze([
  { value: "easy", label: "Easy" },
  { value: "normal", label: "Normal" },
  { value: "hard", label: "Hard" },
] as const);

const ARENA_CODES = new Set<SinglesLaunchErrorCode>([
  "arena_missing", "arena_hidden", "arena_unsupported", "arena_other_save", "arena_deleted", "arena_image_missing",
]);

/** A fresh draft for either entry: Steve Austin (P1 Human) vs. AKI Man (Normal CPU) in RAW is WAR. */
export function createDefaultSinglesDraft(origin: SinglesOrigin): SinglesSetupDraft {
  return {
    origin,
    participants: [
      { wrestlerId: "steve-austin", control: "human", difficulty: "normal" },
      { wrestlerId: "aki-man", control: "cpu", difficulty: "normal" },
    ],
    arena: { kind: "bundled", arenaId: DEFAULT_ARENA_ID },
    rules: copyRules(STANDARD_SINGLES),
    start: { ...PRODUCTION_START },
  };
}

function copyRules(rules: MatchRules): SinglesRulesDraft {
  return { ...rules, countOut: { ...rules.countOut } };
}

/** A detached copy, so screens never share one mutable record. */
export function cloneSinglesDraft(draft: SinglesSetupDraft): SinglesSetupDraft {
  return {
    origin: draft.origin,
    participants: [{ ...draft.participants[0] }, { ...draft.participants[1] }],
    arena: { ...draft.arena },
    rules: copyRules(draft.rules),
    start: { ...draft.start },
  };
}

export function arenaKeyString(key: SinglesArenaKey): string {
  return key.kind === "bundled" ? `bundled:${key.arenaId}` : `custom:${key.saveId}:${key.arenaId}`;
}

export function parseArenaKeyString(value: string): SinglesArenaKey | null {
  const bundled = /^bundled:([^:]+)$/.exec(value);
  if (bundled) return { kind: "bundled", arenaId: bundled[1] };
  const custom = /^custom:([^:]+):([^:]+)$/.exec(value);
  return custom ? { kind: "custom", saveId: custom[1], arenaId: custom[2] } : null;
}

export function sameArenaKey(a: SinglesArenaKey, b: SinglesArenaKey): boolean {
  return arenaKeyString(a) === arenaKeyString(b);
}

export function countOutChoice(rule: CountOutRule): CountOutChoice {
  return !rule.enabled ? "off" : rule.limit === 20 ? "20" : "10";
}

export function countOutRule(choice: CountOutChoice): CountOutRule {
  const found = COUNT_OUT_CHOICES.find(entry => entry.value === choice);
  if (!found) throw new RangeError(`Unknown count-out choice "${choice}"`);
  return { ...found.rule };
}

export function timeLimitChoice(minutes: number | null): TimeLimitChoice | null {
  return TIME_LIMIT_CHOICES.find(entry => entry.minutes === minutes)?.value ?? null;
}

export function timeLimitMinutes(choice: TimeLimitChoice): number | null {
  const found = TIME_LIMIT_CHOICES.find(entry => entry.value === choice);
  if (!found) throw new RangeError(`Unknown time limit choice "${choice}"`);
  return found.minutes;
}

export function preBellChoice(updates: number): PreBellChoice | null {
  return PRE_BELL_CHOICES.find(entry => entry.updates === updates)?.value ?? null;
}

export function preBellUpdates(choice: PreBellChoice): number {
  const found = PRE_BELL_CHOICES.find(entry => entry.value === choice);
  if (!found) throw new RangeError(`Unknown pre-bell choice "${choice}"`);
  return found.updates;
}

export function hasFinishRule(rules: MatchRules): boolean {
  return rules.pinfall || rules.submission || rules.ko || rules.countOut.enabled || rules.timeLimitMinutes !== null;
}

/**
 * Apply a controller choice and keep the layout legal: P1 may watch as CPU
 * only when P2 is CPU, so choosing Controller 2 returns P1 to P1 Human.
 */
export function setSinglesControl(draft: SinglesSetupDraft, slot: 0 | 1, control: SinglesControl): void {
  draft.participants[slot].control = control;
  if (slot === 1 && control === "human") draft.participants[0].control = "human";
}

export function isArenaLaunchError(error: SinglesLaunchError): boolean {
  return ARENA_CODES.has(error.code);
}

/** A device row for status text: `Connected · Keyboard & Mouse`, `Disconnected · Pad`, `Unassigned`. */
export function describeSlotDevice(status: DeviceStatus): string {
  if (status.state === "unassigned") return "Unassigned";
  return `${status.state === "connected" ? "Connected" : "Disconnected"} · ${status.label}`;
}

function contextSave(context: SinglesSetupContext): SetupSave | null {
  if (context.activeSave !== undefined) return context.activeSave;
  return saves.workspace.value ? saves.activeSave : null;
}

function catalog(context: SinglesSetupContext) {
  return {
    ids: context.bundledArenaIds ?? bundledArenaIds,
    byId: context.bundledArenaById ?? bundledArenaById,
    resolve: context.resolveAsset ?? resolveBundledAsset,
  };
}

/** Image hashes the arena names that the save's library lacks. */
function missingImages(arena: ArenaData, save: SetupSave | null): string[] {
  const library = new Set(save?.images.map(image => image.id) ?? []);
  return [...referencedImages(arena)].filter(id => !library.has(id));
}

/** RAW is WAR, Royal Rumble and Monday Nitro each have a bundled namesake arena whose preview stands in for the stage. */
function stagePreviewPath(stageId: string, context: SinglesSetupContext): string | null {
  const stage = stageById(stageId);
  if (!stage) return null;
  const { ids, byId } = catalog(context);
  for (const id of ids()) {
    const arena = byId(id);
    if (arena?.stage === stageId && arena.displayName === stage.displayName && arena.previewImage) return arena.previewImage;
  }
  return null;
}

function arenaUnavailableReason(arena: ArenaData, save: SetupSave | null, custom: boolean): string | null {
  const reason = matchArenaUnsupportedReason(arena);
  if (reason) return reason;
  if (custom && missingImages(arena, save).length) return "An imported image this arena uses is missing from the save.";
  return null;
}

function option(arena: ArenaData, key: SinglesArenaKey, save: SetupSave | null, context: SinglesSetupContext): SinglesArenaOption {
  const { resolve } = catalog(context);
  const stage = arena.stage ? stageById(arena.stage) : null;
  const preview = arena.previewImage || (arena.stage ? stagePreviewPath(arena.stage, context) : null);
  const unsupportedReason = arenaUnavailableReason(arena, save, key.kind === "custom");
  return Object.freeze({
    key: Object.freeze({ ...key }),
    keyString: arenaKeyString(key),
    arenaId: arena.id,
    displayName: arena.displayName ?? arena.id,
    isCustom: key.kind === "custom",
    stageId: arena.stage ?? null,
    stageName: stage?.displayName ?? null,
    previewUrl: preview ? resolve(preview) : null,
    supported: unsupportedReason === null,
    unsupportedReason,
  });
}

/**
 * Visible bundled arenas and the selected save's committed custom arenas,
 * ordered by display name (bundled first on a tie). Hidden arenas such as
 * Budokan and the editor's unsaved recovery drafts are never listed.
 */
export function listSinglesArenas(context: SinglesSetupContext = {}): readonly SinglesArenaOption[] {
  const save = contextSave(context);
  const { ids, byId } = catalog(context);
  const bundled = ids().map(id => byId(id)).filter((arena): arena is ArenaData => Boolean(arena) && arena!.hidden !== true)
    .map(arena => option(arena, { kind: "bundled", arenaId: arena.id }, save, context));
  const custom = save ? save.arenas.filter(arena => arena.hidden !== true)
    .map(arena => option(arena, { kind: "custom", saveId: save.id, arenaId: arena.id }, save, context)) : [];
  return Object.freeze([...bundled, ...custom].sort((a, b) =>
    a.displayName.localeCompare(b.displayName) || Number(a.isCustom) - Number(b.isCustom)));
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function textureValues(arena: ArenaData): string[] {
  return [arena.arenaTextures, arena.ringTextures]
    .flatMap(map => Object.values(map ?? {}))
    .filter((value): value is string => typeof value === "string");
}

function issue(code: SinglesLaunchErrorCode, field: SinglesLaunchField, message: string): SinglesLaunchError {
  return Object.freeze({ code, field, message });
}

function resolveRules(draft: SinglesSetupDraft, errors: SinglesLaunchError[]): { rules: MatchRules | null; start: MatchStartOptions | null } {
  let rules: MatchRules | null = null;
  let start: MatchStartOptions | null = null;
  try {
    rules = validateRules(draft.rules);
    if (!hasFinishRule(rules)) {
      errors.push(issue("no_finish", "rules", NO_FINISH_MESSAGE));
      rules = null;
    } else if (!timeLimitChoice(rules.timeLimitMinutes)) {
      errors.push(issue("invalid_rules", "rules", "Choose a listed time limit."));
      rules = null;
    }
  } catch {
    errors.push(issue("invalid_rules", "rules", "These match rules are not valid. Choose the rules again."));
  }
  try {
    start = validateStartOptions(draft.start);
    if (!preBellChoice(start.preBellUpdates)) {
      errors.push(issue("invalid_start", "start", "Choose a listed Pre-Bell Intro."));
      start = null;
    }
  } catch {
    errors.push(issue("invalid_start", "start", "These start options are not valid. Choose them again."));
  }
  return { rules, start };
}

function resolveWriters(draft: SinglesSetupDraft, devices: DeviceSnapshot | null, errors: SinglesLaunchError[]): SinglesWriterLayout | null {
  const [p1, p2] = draft.participants;
  let valid = true;
  if (p1.control === "cpu" && p2.control !== "cpu") {
    errors.push(issue("p1_cpu_requires_cpu_p2", "p1", "P1 can be CPU only for a CPU vs. CPU watch match. Set P2 Controller to CPU or P1 Controller to P1 Human."));
    valid = false;
  }
  if (devices && p1.control === "human") {
    const status = devices.slots[0];
    if (status.state === "disconnected") {
      errors.push(issue("p1_device_disconnected", "p1", "P1's controller is disconnected. Rejoin it or choose Keyboard & Mouse in P1 Device."));
      valid = false;
    } else if (status.state !== "connected") {
      errors.push(issue("p1_device_unassigned", "p1", "Assign a P1 device in P1 Device."));
      valid = false;
    }
  }
  if (devices && p2.control === "human") {
    const status = devices.slots[1];
    if (status.state === "disconnected") {
      errors.push(issue("p2_device_disconnected", "p2", "P2's gamepad is disconnected. Reconnect it in P2 Device or set P2 Controller to CPU."));
      valid = false;
    } else if (status.state !== "connected") {
      errors.push(issue("p2_device_unassigned", "p2", "Assign a connected gamepad in P2 Device to use Controller 2."));
      valid = false;
    }
  }
  for (const participant of draft.participants) {
    if (participant.control === "cpu" && !DIFFICULTY_CHOICES.some(choice => choice.value === participant.difficulty)) valid = false;
    if (participant.control !== "cpu" && participant.control !== "human") valid = false;
  }
  if (!valid) return null;
  const writer = (index: 0 | 1) => draft.participants[index].control === "human"
    ? Object.freeze({ kind: "human" as const, slot: index })
    : Object.freeze({ kind: "cpu" as const, difficulty: draft.participants[index].difficulty });
  return Object.freeze([writer(0), writer(1)] as const);
}

function resolveArena(
  draft: SinglesSetupDraft, save: SetupSave | null, context: SinglesSetupContext, errors: SinglesLaunchError[],
): ArenaData | null {
  const key = draft.arena;
  const unavailable = (arena: ArenaData) => {
    const reason = matchArenaUnsupportedReason(arena);
    if (reason) {
      errors.push(issue("arena_unsupported", "arena", `${arena.displayName ?? arena.id} is not available for Singles. ${reason} Choose another arena.`));
      return true;
    }
    return false;
  };
  if (key?.kind === "bundled") {
    const arena = catalog(context).byId(key.arenaId);
    if (!arena) {
      errors.push(issue("arena_missing", "arena", "The selected arena is no longer available. Choose another arena."));
      return null;
    }
    if (arena.hidden === true) {
      errors.push(issue("arena_hidden", "arena", "The selected arena is not available in Singles. Choose another arena."));
      return null;
    }
    return unavailable(arena) ? null : arena;
  }
  if (key?.kind === "custom") {
    if (!save || save.id !== key.saveId) {
      errors.push(issue("arena_other_save", "arena", "The selected custom arena belongs to a different save. Choose an arena from the current save."));
      return null;
    }
    const arena = save.arenas.find(candidate => candidate.id === key.arenaId);
    if (!arena) {
      errors.push(issue("arena_deleted", "arena", "The selected custom arena was deleted. Choose another arena."));
      return null;
    }
    if (arena.hidden === true) {
      errors.push(issue("arena_hidden", "arena", "The selected arena is not available in Singles. Choose another arena."));
      return null;
    }
    if (unavailable(arena)) return null;
    if (missingImages(arena, save).length) {
      errors.push(issue("arena_image_missing", "arena", `${arena.displayName} uses an imported image that is missing from this save. Choose another arena.`));
      return null;
    }
    return arena;
  }
  errors.push(issue("arena_missing", "arena", "Choose an arena."));
  return null;
}

/**
 * Validate a draft against the current roster, devices, rules and committed
 * arena, and freeze one launch snapshot. Mirrors are legal: both slots share
 * the immutable profile, moveset and model path with distinct slot indices,
 * face-off setups and writers.
 */
export function resolveSinglesLaunch(draft: SinglesSetupDraft, context: SinglesSetupContext = {}): SinglesLaunchResolution {
  const errors: SinglesLaunchError[] = [];
  const save = contextSave(context);
  const { rules, start } = resolveRules(draft, errors);
  const customWrestlers = save?.wrestlers ?? [];
  const participants = draft.participants.map((participant, index) => {
    const rawId: unknown = participant.wrestlerId;
    if (isSinglesWrestlerId(rawId)) return resolvePlayableSinglesWrestler(rawId, index, customWrestlers);
    if (typeof rawId === "string" && customWrestlers.some((wrestler) => wrestler.id === rawId)) {
      try {
        return resolvePlayableSinglesWrestler(rawId, index, customWrestlers);
      } catch {
        errors.push(issue("wrestler_unavailable", index === 0 ? "p1" : "p2",
          `The selected custom wrestler for P${index + 1} is no longer valid. Choose another wrestler.`));
        return null;
      }
    }
    if (typeof rawId === "string" && rawId.startsWith("caw_")) {
      errors.push(issue("wrestler_unavailable", index === 0 ? "p1" : "p2",
        `The selected custom wrestler for P${index + 1} is not in the current save. Choose another wrestler.`));
      return null;
    }
    errors.push(issue("unknown_wrestler", index === 0 ? "p1" : "p2", `Choose a wrestler for P${index + 1}.`));
    return null;
  });
  const writers = resolveWriters(draft, context.devices ?? null, errors);
  const arena = resolveArena(draft, save, context, errors);
  if (errors.length || !rules || !start || !writers || !arena || !participants[0] || !participants[1]) {
    return Object.freeze({ ok: false as const, launch: null, errors: Object.freeze(errors) });
  }
  const snapshot = deepFreeze(structuredClone(arena));
  const custom = draft.arena.kind === "custom";
  const launch: ResolvedSinglesLaunch = Object.freeze({
    origin: draft.origin,
    originSaveId: save?.id ?? null,
    arena: snapshot,
    arenaKey: arenaKeyString(draft.arena),
    arenaId: snapshot.id,
    arenaDisplayName: snapshot.displayName ?? snapshot.id,
    arenaPath: custom ? `custom/${save!.id}/${snapshot.id}` : `data/environments/arenas/${snapshot.id}.json`,
    isCustomArena: custom,
    stageId: snapshot.stage!,
    textureValues: Object.freeze(textureValues(snapshot)),
    participants: Object.freeze([participants[0], participants[1]] as const),
    writers,
    rules,
    start,
  });
  return Object.freeze({ ok: true as const, launch, errors: Object.freeze([]) as readonly [] });
}
