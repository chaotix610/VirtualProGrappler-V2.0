/**
 * Persistence module. Teaching focus: how exhibition match history, W-L-D
 * records, and unlockables are validated and updated purely without coupling
 * combat simulation to browser storage.
 * File: src/data/save/progress.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { CpuDifficulty } from "../../game/combat/cpu/types";
import type { DirectorHalt, DirectorPhase, DrawReason, MatchFinish, MatchResult, MatchRules } from "../../game/combat/director/types";

export const PROGRESS_LIMITS = {
  recentMatches: 50,
  wrestlerRecordKeys: 200,
  unlockables: 128,
} as const;

export const MATCH_FINISHES: readonly MatchFinish[] = ["pinfall", "submission", "ko", "count_out", "time_limit"];
export const DRAW_REASONS: readonly DrawReason[] = ["double_count_out", "double_ko", "time_limit"];
export const CPU_DIFFICULTIES: readonly CpuDifficulty[] = ["easy", "normal", "hard"];
export const UNLOCK_SOURCE_MODES = ["exhibition_singles", "championship", "survival", "manual"] as const;

export type MatchModeKind = "exhibition_singles";
export type ParticipantControlKind = "human" | "cpu";
export type WrestlerSource = "bundled" | "user";
export type UnlockSourceMode = (typeof UNLOCK_SOURCE_MODES)[number];

export interface MatchParticipantRecord {
  readonly slot: 0 | 1;
  readonly wrestlerId: string;
  readonly wrestlerSource: WrestlerSource;
  /** Snapshot at match time so deleting or renaming a created wrestler never corrupts history. */
  readonly displayName: string;
  readonly control: ParticipantControlKind;
  /** Non-null iff `control === "cpu"`. */
  readonly cpuDifficulty: CpuDifficulty | null;
}

export interface MatchRecord {
  readonly runId: string;
  readonly mode: MatchModeKind;
  readonly completedAt: string;
  readonly arenaId: string;
  /** Snapshot at match time so deleting a custom arena never corrupts history. */
  readonly arenaDisplayName: string;
  readonly participants: readonly [MatchParticipantRecord, MatchParticipantRecord];
  readonly rules: MatchRules;
  readonly result: MatchResult;
}

export interface DifficultyRecord {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
}

export interface WrestlerRecordStats {
  /** Most recently observed display name snapshot. */
  readonly displayName: string;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly lastPlayedAt: string;
}

export interface ExhibitionSummary {
  readonly totalMatches: number;
  readonly decisiveMatches: number;
  readonly draws: number;
  readonly totalActiveTicks: number;
  readonly byFinish: Readonly<Record<MatchFinish, number>>;
  readonly byDrawReason: Readonly<Record<DrawReason, number>>;
  readonly vsCpu: {
    readonly wins: number;
    readonly losses: number;
    readonly draws: number;
    readonly currentWinStreak: number;
    readonly bestWinStreak: number;
    readonly byDifficulty: Readonly<Record<CpuDifficulty, DifficultyRecord>>;
  };
  readonly vsHuman: {
    readonly matches: number;
    readonly p1Wins: number;
    readonly p2Wins: number;
    readonly draws: number;
  };
}

export interface ExhibitionProgress {
  readonly summary: ExhibitionSummary;
  /** Keyed by wrestlerId; capped at `PROGRESS_LIMITS.wrestlerRecordKeys` (200). */
  readonly wrestlerRecords: Readonly<Record<string, WrestlerRecordStats>>;
  /** Newest-first bounded history; capped at `PROGRESS_LIMITS.recentMatches` (50). */
  readonly recentMatches: readonly MatchRecord[];
}

export interface UnlockableGrant {
  /** Namespaced unlock identifier, e.g. `arena:budokan`, `wrestler:<id>`. */
  readonly id: string;
  readonly unlockedAt: string;
  readonly sourceMode: UnlockSourceMode;
  readonly sourceRunId: string | null;
}

export interface UnlockablesState {
  /** Sorted unique unlocked IDs, capped at `PROGRESS_LIMITS.unlockables` (128). */
  readonly unlockedIds: readonly string[];
  /** 1:1 provenance entries matching `unlockedIds`. */
  readonly grants: readonly UnlockableGrant[];
}

/** Portable `.vpg` payload for `state/progress.json` (`component: "progress"`, `schemaVersion: 1`). */
export interface ProgressPayloadV1 {
  readonly exhibition: ExhibitionProgress;
  readonly championship: null;
  readonly survival: null;
  readonly currency: number;
}

export interface ProgressRecord extends ProgressPayloadV1 {
  readonly unlockables: UnlockablesState;
}

/**
 * Authoritative completed-match submission from a production game host.
 * Retain the exact request (including `runId`) across Retry Saving attempts.
 */
export interface MatchCompletionCommitRequest extends MatchRecord {
  /** Save selected when the match launched (`saves.activeSave.id`). */
  readonly saveId: string;
  /** Optional Director phase guard: if supplied, must be `"ending"` or `"finished"`. */
  readonly phase?: DirectorPhase;
  /** Optional Director halt guard: if supplied, must be `null`. */
  readonly halt?: DirectorHalt | null;
}

export interface MatchCommitResult {
  readonly committed: boolean;
  readonly duplicate: boolean;
}

export interface ApplyMatchResultOptions {
  /** Bundled wrestler IDs protected from 200-key pruning. Defaults to non-`caw_*` IDs when omitted. */
  readonly bundledWrestlerIds?: ReadonlySet<string>;
  /** Active user-created wrestler IDs (`save.wrestlers` in S4) protected from 200-key pruning. */
  readonly activeUserWrestlerIds?: ReadonlySet<string>;
}

export interface ApplyMatchResultOutcome {
  readonly progress: ProgressRecord;
  readonly applied: boolean;
  readonly duplicate: boolean;
}

export interface MatchEligibilityCheck {
  readonly phase?: DirectorPhase;
  readonly halt?: DirectorHalt | null;
  readonly rules: MatchRules;
  readonly result: MatchResult | null;
  readonly participants: readonly {
    readonly control: string;
    readonly cpuDifficulty: CpuDifficulty | null;
  }[];
}

const UUID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const ISO_UTC_PATTERN = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const ARENA_ID_PATTERN = /^[a-z][a-z0-9_]*$/;
const WRESTLER_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
const UNLOCK_ID_PATTERN = /^[a-z][a-z0-9_]*:[a-z0-9_-]+$/;
const CREATED_WRESTLER_PREFIX = "caw_";

const FINISH_SET = new Set<string>(MATCH_FINISHES);
const DRAW_REASON_SET = new Set<string>(DRAW_REASONS);
const DIFFICULTY_SET = new Set<string>(CPU_DIFFICULTIES);
const UNLOCK_MODE_SET = new Set<string>(UNLOCK_SOURCE_MODES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assertKeys(value: Record<string, unknown>, allowed: readonly string[], label: string, optional: readonly string[] = []): void {
  const required = new Set(allowed);
  const permitted = new Set([...allowed, ...optional]);
  for (const key of Object.keys(value)) {
    if (!permitted.has(key)) throw new Error(`${label}: unexpected property "${key}".`);
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) throw new Error(`${label}: missing property "${key}".`);
  }
}

function assertNonNegativeInt(value: unknown, label: string): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
    throw new Error(`${label}: expected a nonnegative safe integer.`);
  }
}

function assertUuid(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new Error(`${label}: expected a lowercase UUID.`);
  }
}

function assertIsoDateTime(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || !ISO_UTC_PATTERN.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new Error(`${label}: expected an ISO-8601 UTC date-time.`);
  }
}

function assertNonEmptyName(value: unknown, maxLength: number, label: string): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength) {
    throw new Error(`${label}: expected a non-empty string up to ${maxLength} characters.`);
  }
}

function hasEnabledFinishRule(rules: MatchRules): boolean {
  return rules.pinfall || rules.submission || rules.ko || rules.countOut.enabled || rules.timeLimitMinutes !== null;
}

function emptyDifficultyRecord(): DifficultyRecord {
  return { wins: 0, losses: 0, draws: 0 };
}

/** Deterministic empty S5-alpha progress state for new saves and legacy migrations. */
export function emptyProgress(): ProgressRecord {
  return {
    exhibition: {
      summary: {
        totalMatches: 0,
        decisiveMatches: 0,
        draws: 0,
        totalActiveTicks: 0,
        byFinish: {
          pinfall: 0,
          submission: 0,
          ko: 0,
          count_out: 0,
          time_limit: 0,
        },
        byDrawReason: {
          double_count_out: 0,
          double_ko: 0,
          time_limit: 0,
        },
        vsCpu: {
          wins: 0,
          losses: 0,
          draws: 0,
          currentWinStreak: 0,
          bestWinStreak: 0,
          byDifficulty: {
            easy: emptyDifficultyRecord(),
            normal: emptyDifficultyRecord(),
            hard: emptyDifficultyRecord(),
          },
        },
        vsHuman: {
          matches: 0,
          p1Wins: 0,
          p2Wins: 0,
          draws: 0,
        },
      },
      wrestlerRecords: {},
      recentMatches: [],
    },
    unlockables: {
      unlockedIds: [],
      grants: [],
    },
    championship: null,
    survival: null,
    currency: 0,
  };
}

/** Validates frozen MatchRules and enforces at least one enabled finish condition. */
export function validateMatchRules(value: unknown, label = "Match rules"): asserts value is MatchRules {
  if (!isRecord(value)) throw new Error(`${label}: expected an object.`);
  assertKeys(value, ["pinfall", "submission", "countOut", "ko", "timeLimitMinutes", "ropeBreak"], label);
  for (const field of ["pinfall", "submission", "ko", "ropeBreak"] as const) {
    if (typeof value[field] !== "boolean") throw new Error(`${label}.${field}: expected a boolean.`);
  }
  const countOut = value.countOut;
  if (!isRecord(countOut)) throw new Error(`${label}.countOut: expected an object.`);
  assertKeys(countOut, ["enabled", "limit"], `${label}.countOut`);
  if (typeof countOut.enabled !== "boolean") throw new Error(`${label}.countOut.enabled: expected a boolean.`);
  if (countOut.limit !== 10 && countOut.limit !== 20) throw new Error(`${label}.countOut.limit: must be 10 or 20.`);
  const limit = value.timeLimitMinutes;
  if (limit !== null && (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 99)) {
    throw new Error(`${label}.timeLimitMinutes: must be null or an integer from 1 to 99.`);
  }
  if (!hasEnabledFinishRule(value as unknown as MatchRules)) {
    throw new Error(`${label}: at least one finish rule or time limit must be enabled.`);
  }
}

/** Validates MatchResult shape and consistency with its MatchRules. */
export function validateMatchResult(value: unknown, rules: MatchRules, label = "Match result"): asserts value is MatchResult {
  if (!isRecord(value)) throw new Error(`${label}: expected an object.`);
  assertKeys(value, ["kind", "winner", "loser", "drawReason", "tick", "elapsedActiveTicks"], label);
  const { kind, winner, loser, drawReason, tick, elapsedActiveTicks } = value;
  if (typeof kind !== "string" || !FINISH_SET.has(kind)) throw new Error(`${label}.kind: unsupported match finish.`);
  assertNonNegativeInt(tick, `${label}.tick`);
  assertNonNegativeInt(elapsedActiveTicks, `${label}.elapsedActiveTicks`);

  const finish = kind as MatchFinish;
  if (finish === "pinfall" && !rules.pinfall) throw new Error(`${label}: pinfall finish requires pinfall rule.`);
  if (finish === "submission" && !rules.submission) throw new Error(`${label}: submission finish requires submission rule.`);
  if (finish === "ko" && !rules.ko) throw new Error(`${label}: KO finish requires KO rule.`);
  if (finish === "count_out" && !rules.countOut.enabled) throw new Error(`${label}: count-out finish requires countOut rule.`);
  if (finish === "time_limit" && rules.timeLimitMinutes === null) throw new Error(`${label}: time-limit finish requires timeLimitMinutes.`);

  if (winner !== null) {
    if (winner !== 0 && winner !== 1) throw new Error(`${label}.winner: must be 0, 1, or null.`);
    if (loser !== 1 - winner) throw new Error(`${label}.loser: must be the opposing participant index.`);
    if (drawReason !== null) throw new Error(`${label}.drawReason: must be null for decisive matches.`);
    if (finish === "time_limit") throw new Error(`${label}: time_limit finishes must be draws.`);
  } else {
    if (loser !== null) throw new Error(`${label}.loser: must be null for draws.`);
    if (typeof drawReason !== "string" || !DRAW_REASON_SET.has(drawReason)) {
      throw new Error(`${label}.drawReason: draws require a valid drawReason.`);
    }
    const reason = drawReason as DrawReason;
    if (finish === "pinfall" || finish === "submission") throw new Error(`${label}: ${finish} finishes cannot be draws.`);
    if (finish === "ko" && reason !== "double_ko") throw new Error(`${label}: KO draws require drawReason "double_ko".`);
    if (finish === "count_out" && reason !== "double_count_out") throw new Error(`${label}: count-out draws require drawReason "double_count_out".`);
    if (finish === "time_limit" && reason !== "time_limit") throw new Error(`${label}: time-limit draws require drawReason "time_limit".`);
  }
}

function validateParticipant(value: unknown, expectedSlot: 0 | 1, label: string): asserts value is MatchParticipantRecord {
  if (!isRecord(value)) throw new Error(`${label}: expected an object.`);
  assertKeys(value, ["slot", "wrestlerId", "wrestlerSource", "displayName", "control", "cpuDifficulty"], label);
  if (value.slot !== expectedSlot) throw new Error(`${label}.slot: expected ${expectedSlot}.`);
  if (typeof value.wrestlerId !== "string" || value.wrestlerId.length < 1 || value.wrestlerId.length > 80 || !WRESTLER_ID_PATTERN.test(value.wrestlerId)) {
    throw new Error(`${label}.wrestlerId: invalid wrestler identifier.`);
  }
  if (value.wrestlerSource !== "bundled" && value.wrestlerSource !== "user") {
    throw new Error(`${label}.wrestlerSource: expected "bundled" or "user".`);
  }
  assertNonEmptyName(value.displayName, 80, `${label}.displayName`);
  if (value.control !== "human" && value.control !== "cpu") {
    throw new Error(`${label}.control: expected active "human" or "cpu" control.`);
  }
  if (value.control === "cpu") {
    if (typeof value.cpuDifficulty !== "string" || !DIFFICULTY_SET.has(value.cpuDifficulty)) {
      throw new Error(`${label}.cpuDifficulty: CPU participants require a valid difficulty.`);
    }
  } else if (value.cpuDifficulty !== null) {
    throw new Error(`${label}.cpuDifficulty: human participants must have cpuDifficulty null.`);
  }
}

/** Validates one completed Exhibition Singles match record (enforcing SAVE-D6 human participation). */
export function validateMatchRecord(value: unknown, label = "Match record"): asserts value is MatchRecord {
  if (!isRecord(value)) throw new Error(`${label}: expected an object.`);
  assertKeys(value, ["runId", "mode", "completedAt", "arenaId", "arenaDisplayName", "participants", "rules", "result"], label);
  assertUuid(value.runId, `${label}.runId`);
  if (value.mode !== "exhibition_singles") throw new Error(`${label}.mode: expected "exhibition_singles".`);
  assertIsoDateTime(value.completedAt, `${label}.completedAt`);
  if (typeof value.arenaId !== "string" || value.arenaId.length < 1 || value.arenaId.length > 80 || !ARENA_ID_PATTERN.test(value.arenaId)) {
    throw new Error(`${label}.arenaId: invalid arena identifier.`);
  }
  assertNonEmptyName(value.arenaDisplayName, 160, `${label}.arenaDisplayName`);
  if (!Array.isArray(value.participants) || value.participants.length !== 2) {
    throw new Error(`${label}.participants: expected exactly 2 participants.`);
  }
  validateParticipant(value.participants[0], 0, `${label}.participants[0]`);
  validateParticipant(value.participants[1], 1, `${label}.participants[1]`);
  if (value.participants[0].control !== "human" && value.participants[1].control !== "human") {
    throw new Error(`${label}: CPU vs. CPU matches are excluded from recorded progress.`);
  }
  validateMatchRules(value.rules, `${label}.rules`);
  validateMatchResult(value.result, value.rules, `${label}.result`);
}

/**
 * Pure commit-eligibility predicate for production match hosts (PERSISTENCE-S4-S5-SPEC §3.1, SAVE-D6).
 * Returns true iff the completed match qualifies to be submitted to `saves.recordMatchResult`.
 */
export function isMatchCommitEligible(input: MatchEligibilityCheck): boolean {
  if (input.phase !== undefined && input.phase !== "ending" && input.phase !== "finished") return false;
  if (input.halt !== undefined && input.halt !== null) return false;
  if (!input.result) return false;
  if (!Array.isArray(input.participants) || input.participants.length !== 2) return false;
  let hasHuman = false;
  for (const participant of input.participants) {
    if (participant.control !== "human" && participant.control !== "cpu") return false;
    if (participant.control === "human") {
      if (participant.cpuDifficulty !== null) return false;
      hasHuman = true;
    } else if (!participant.cpuDifficulty || !DIFFICULTY_SET.has(participant.cpuDifficulty)) {
      return false;
    }
  }
  if (!hasHuman) return false;
  try {
    validateMatchRules(input.rules);
    validateMatchResult(input.result, input.rules);
    return true;
  } catch {
    return false;
  }
}

/** Validates an incoming production match commit request before coordinator mutation. */
export function validateMatchCompletionRequest(value: unknown): asserts value is MatchCompletionCommitRequest {
  if (!isRecord(value)) throw new Error("Match commit request: expected an object.");
  assertKeys(
    value,
    ["saveId", "runId", "mode", "completedAt", "arenaId", "arenaDisplayName", "participants", "rules", "result"],
    "Match commit request",
    ["phase", "halt"],
  );
  assertUuid(value.saveId, "Match commit request.saveId");
  if (value.phase !== undefined && value.phase !== "ending" && value.phase !== "finished") {
    throw new Error(`Match commit request: cannot record a match in phase "${String(value.phase)}".`);
  }
  if (value.halt !== undefined && value.halt !== null) {
    throw new Error("Match commit request: halted matches cannot be recorded.");
  }
  const { saveId: _saveId, phase: _phase, halt: _halt, ...record } = value;
  validateMatchRecord(record, "Match commit request");
}

/** Validates `state/unlockables.json` and `ProgressRecord.unlockables`. */
export function validateUnlockables(value: unknown, label = "Unlockables"): asserts value is UnlockablesState {
  if (!isRecord(value)) throw new Error(`${label}: expected an object.`);
  assertKeys(value, ["unlockedIds", "grants"], label);
  if (!Array.isArray(value.unlockedIds) || !Array.isArray(value.grants)) {
    throw new Error(`${label}: unlockedIds and grants must be arrays.`);
  }
  if (value.unlockedIds.length > PROGRESS_LIMITS.unlockables) {
    throw new Error(`${label}: cannot exceed ${PROGRESS_LIMITS.unlockables} unlockables.`);
  }
  if (value.grants.length !== value.unlockedIds.length) {
    throw new Error(`${label}: grants must match unlockedIds 1:1.`);
  }
  const ids = new Set<string>();
  let previous = "";
  for (let i = 0; i < value.unlockedIds.length; i++) {
    const id = value.unlockedIds[i];
    if (typeof id !== "string" || id.length < 3 || id.length > 120 || !UNLOCK_ID_PATTERN.test(id)) {
      throw new Error(`${label}.unlockedIds[${i}]: invalid unlock identifier.`);
    }
    if (ids.has(id)) throw new Error(`${label}: duplicate unlock identifier "${id}".`);
    if (i > 0 && previous >= id) throw new Error(`${label}: unlockedIds must be sorted ascending.`);
    ids.add(id);
    previous = id;
  }
  const seenGrants = new Set<string>();
  for (let i = 0; i < value.grants.length; i++) {
    const grant = value.grants[i];
    const grantLabel = `${label}.grants[${i}]`;
    if (!isRecord(grant)) throw new Error(`${grantLabel}: expected an object.`);
    assertKeys(grant, ["id", "unlockedAt", "sourceMode", "sourceRunId"], grantLabel);
    if (typeof grant.id !== "string" || !ids.has(grant.id)) {
      throw new Error(`${grantLabel}.id: grant does not correspond to unlockedIds.`);
    }
    if (seenGrants.has(grant.id)) throw new Error(`${grantLabel}.id: duplicate grant for "${grant.id}".`);
    seenGrants.add(grant.id);
    assertIsoDateTime(grant.unlockedAt, `${grantLabel}.unlockedAt`);
    if (typeof grant.sourceMode !== "string" || !UNLOCK_MODE_SET.has(grant.sourceMode)) {
      throw new Error(`${grantLabel}.sourceMode: unsupported unlock source mode.`);
    }
    if (grant.sourceRunId !== null) assertUuid(grant.sourceRunId, `${grantLabel}.sourceRunId`);
  }
}

function validateDifficultyRecord(value: unknown, label: string): asserts value is DifficultyRecord {
  if (!isRecord(value)) throw new Error(`${label}: expected an object.`);
  assertKeys(value, ["wins", "losses", "draws"], label);
  assertNonNegativeInt(value.wins, `${label}.wins`);
  assertNonNegativeInt(value.losses, `${label}.losses`);
  assertNonNegativeInt(value.draws, `${label}.draws`);
}

/** Validates all structural and semantic invariants of a save's S5-alpha ProgressRecord. */
export function validateProgress(value: unknown, label = "Progress"): asserts value is ProgressRecord {
  if (!isRecord(value)) throw new Error(`${label}: expected an object.`);
  assertKeys(value, ["exhibition", "unlockables", "championship", "survival", "currency"], label);
  if (value.championship !== null) throw new Error(`${label}.championship: must be null in progress v1.`);
  if (value.survival !== null) throw new Error(`${label}.survival: must be null in progress v1.`);
  if (value.currency !== 0) throw new Error(`${label}.currency: must be 0 in progress v1.`);

  const exhibition = value.exhibition;
  if (!isRecord(exhibition)) throw new Error(`${label}.exhibition: expected an object.`);
  assertKeys(exhibition, ["summary", "wrestlerRecords", "recentMatches"], `${label}.exhibition`);

  const summary = exhibition.summary;
  if (!isRecord(summary)) throw new Error(`${label}.exhibition.summary: expected an object.`);
  assertKeys(
    summary,
    ["totalMatches", "decisiveMatches", "draws", "totalActiveTicks", "byFinish", "byDrawReason", "vsCpu", "vsHuman"],
    `${label}.exhibition.summary`,
  );
  assertNonNegativeInt(summary.totalMatches, `${label}.exhibition.summary.totalMatches`);
  assertNonNegativeInt(summary.decisiveMatches, `${label}.exhibition.summary.decisiveMatches`);
  assertNonNegativeInt(summary.draws, `${label}.exhibition.summary.draws`);
  assertNonNegativeInt(summary.totalActiveTicks, `${label}.exhibition.summary.totalActiveTicks`);
  if (summary.decisiveMatches + summary.draws !== summary.totalMatches) {
    throw new Error(`${label}: decisiveMatches + draws must equal totalMatches.`);
  }

  const byFinish = summary.byFinish;
  if (!isRecord(byFinish)) throw new Error(`${label}.exhibition.summary.byFinish: expected an object.`);
  assertKeys(byFinish, MATCH_FINISHES, `${label}.exhibition.summary.byFinish`);
  let finishSum = 0;
  for (const kind of MATCH_FINISHES) {
    assertNonNegativeInt(byFinish[kind], `${label}.exhibition.summary.byFinish.${kind}`);
    finishSum += byFinish[kind];
  }
  if (finishSum !== summary.totalMatches) {
    throw new Error(`${label}: byFinish counts must sum to totalMatches.`);
  }

  const byDrawReason = summary.byDrawReason;
  if (!isRecord(byDrawReason)) throw new Error(`${label}.exhibition.summary.byDrawReason: expected an object.`);
  assertKeys(byDrawReason, DRAW_REASONS, `${label}.exhibition.summary.byDrawReason`);
  let drawReasonSum = 0;
  for (const reason of DRAW_REASONS) {
    assertNonNegativeInt(byDrawReason[reason], `${label}.exhibition.summary.byDrawReason.${reason}`);
    drawReasonSum += byDrawReason[reason];
  }
  if (drawReasonSum !== summary.draws) {
    throw new Error(`${label}: byDrawReason counts must sum to draws.`);
  }
  const finishCounts = byFinish as Record<MatchFinish, number>;
  const drawReasonCounts = byDrawReason as Record<DrawReason, number>;
  if (finishCounts.time_limit !== drawReasonCounts.time_limit) {
    throw new Error(`${label}: byFinish.time_limit must equal byDrawReason.time_limit.`);
  }
  if (drawReasonCounts.double_ko > finishCounts.ko) {
    throw new Error(`${label}: byDrawReason.double_ko cannot exceed byFinish.ko.`);
  }
  if (drawReasonCounts.double_count_out > finishCounts.count_out) {
    throw new Error(`${label}: byDrawReason.double_count_out cannot exceed byFinish.count_out.`);
  }

  const vsCpu = summary.vsCpu;
  if (!isRecord(vsCpu)) throw new Error(`${label}.exhibition.summary.vsCpu: expected an object.`);
  assertKeys(vsCpu, ["wins", "losses", "draws", "currentWinStreak", "bestWinStreak", "byDifficulty"], `${label}.exhibition.summary.vsCpu`);
  assertNonNegativeInt(vsCpu.wins, `${label}.exhibition.summary.vsCpu.wins`);
  assertNonNegativeInt(vsCpu.losses, `${label}.exhibition.summary.vsCpu.losses`);
  assertNonNegativeInt(vsCpu.draws, `${label}.exhibition.summary.vsCpu.draws`);
  assertNonNegativeInt(vsCpu.currentWinStreak, `${label}.exhibition.summary.vsCpu.currentWinStreak`);
  assertNonNegativeInt(vsCpu.bestWinStreak, `${label}.exhibition.summary.vsCpu.bestWinStreak`);
  if (vsCpu.bestWinStreak < vsCpu.currentWinStreak) {
    throw new Error(`${label}: vsCpu.bestWinStreak cannot be less than vsCpu.currentWinStreak.`);
  }
  if (vsCpu.bestWinStreak > vsCpu.wins) {
    throw new Error(`${label}: vsCpu.bestWinStreak cannot exceed vsCpu.wins.`);
  }

  const byDifficulty = vsCpu.byDifficulty;
  if (!isRecord(byDifficulty)) throw new Error(`${label}.exhibition.summary.vsCpu.byDifficulty: expected an object.`);
  assertKeys(byDifficulty, CPU_DIFFICULTIES, `${label}.exhibition.summary.vsCpu.byDifficulty`);
  let diffWins = 0, diffLosses = 0, diffDraws = 0;
  for (const difficulty of CPU_DIFFICULTIES) {
    validateDifficultyRecord(byDifficulty[difficulty], `${label}.exhibition.summary.vsCpu.byDifficulty.${difficulty}`);
    diffWins += byDifficulty[difficulty].wins;
    diffLosses += byDifficulty[difficulty].losses;
    diffDraws += byDifficulty[difficulty].draws;
  }
  if (diffWins !== vsCpu.wins || diffLosses !== vsCpu.losses || diffDraws !== vsCpu.draws) {
    throw new Error(`${label}: vsCpu.byDifficulty sums must match vsCpu wins/losses/draws.`);
  }

  const vsHuman = summary.vsHuman;
  if (!isRecord(vsHuman)) throw new Error(`${label}.exhibition.summary.vsHuman: expected an object.`);
  assertKeys(vsHuman, ["matches", "p1Wins", "p2Wins", "draws"], `${label}.exhibition.summary.vsHuman`);
  assertNonNegativeInt(vsHuman.matches, `${label}.exhibition.summary.vsHuman.matches`);
  assertNonNegativeInt(vsHuman.p1Wins, `${label}.exhibition.summary.vsHuman.p1Wins`);
  assertNonNegativeInt(vsHuman.p2Wins, `${label}.exhibition.summary.vsHuman.p2Wins`);
  assertNonNegativeInt(vsHuman.draws, `${label}.exhibition.summary.vsHuman.draws`);
  if (vsHuman.p1Wins + vsHuman.p2Wins + vsHuman.draws !== vsHuman.matches) {
    throw new Error(`${label}: vsHuman p1Wins + p2Wins + draws must equal vsHuman.matches.`);
  }
  if (vsCpu.wins + vsCpu.losses + vsCpu.draws + vsHuman.matches !== summary.totalMatches) {
    throw new Error(`${label}: vsCpu and vsHuman totals must sum to totalMatches.`);
  }
  if (vsCpu.draws + vsHuman.draws !== summary.draws) {
    throw new Error(`${label}: vsCpu.draws + vsHuman.draws must equal summary.draws.`);
  }

  const recentMatches = exhibition.recentMatches;
  if (!Array.isArray(recentMatches)) throw new Error(`${label}.exhibition.recentMatches: expected an array.`);
  if (recentMatches.length > PROGRESS_LIMITS.recentMatches) {
    throw new Error(`${label}: recentMatches cannot exceed ${PROGRESS_LIMITS.recentMatches} entries.`);
  }
  if (recentMatches.length > summary.totalMatches) {
    throw new Error(`${label}: recentMatches cannot hold more entries than summary.totalMatches.`);
  }
  const seenRunIds = new Set<string>();
  let recentTicks = 0;
  for (let i = 0; i < recentMatches.length; i++) {
    validateMatchRecord(recentMatches[i], `${label}.exhibition.recentMatches[${i}]`);
    const entry = recentMatches[i] as MatchRecord;
    if (seenRunIds.has(entry.runId)) throw new Error(`${label}: duplicate runId "${entry.runId}" in recentMatches.`);
    seenRunIds.add(entry.runId);
    recentTicks += entry.result.elapsedActiveTicks;
  }
  if (recentTicks > summary.totalActiveTicks) {
    throw new Error(`${label}: recentMatches elapsedActiveTicks exceed summary.totalActiveTicks.`);
  }

  const wrestlerRecords = exhibition.wrestlerRecords;
  if (!isRecord(wrestlerRecords)) throw new Error(`${label}.exhibition.wrestlerRecords: expected an object.`);
  const wrestlerKeys = Object.keys(wrestlerRecords);
  if (wrestlerKeys.length > PROGRESS_LIMITS.wrestlerRecordKeys) {
    throw new Error(`${label}: wrestlerRecords cannot exceed ${PROGRESS_LIMITS.wrestlerRecordKeys} keys.`);
  }
  let recordWins = 0, recordLosses = 0, recordDraws = 0;
  for (const key of wrestlerKeys) {
    if (key.length < 1 || key.length > 80 || !WRESTLER_ID_PATTERN.test(key)) {
      throw new Error(`${label}.exhibition.wrestlerRecords: invalid wrestler key "${key}".`);
    }
    const stats = wrestlerRecords[key];
    const statsLabel = `${label}.exhibition.wrestlerRecords["${key}"]`;
    if (!isRecord(stats)) throw new Error(`${statsLabel}: expected an object.`);
    assertKeys(stats, ["displayName", "wins", "losses", "draws", "lastPlayedAt"], statsLabel);
    assertNonEmptyName(stats.displayName, 80, `${statsLabel}.displayName`);
    assertNonNegativeInt(stats.wins, `${statsLabel}.wins`);
    assertNonNegativeInt(stats.losses, `${statsLabel}.losses`);
    assertNonNegativeInt(stats.draws, `${statsLabel}.draws`);
    if (stats.wins + stats.losses + stats.draws === 0) {
      throw new Error(`${statsLabel}: wrestler record must reflect at least one match.`);
    }
    assertIsoDateTime(stats.lastPlayedAt, `${statsLabel}.lastPlayedAt`);
    recordWins += stats.wins;
    recordLosses += stats.losses;
    recordDraws += stats.draws;
  }
  if (recordWins > summary.decisiveMatches || recordLosses > summary.decisiveMatches || recordDraws > summary.draws * 2) {
    throw new Error(`${label}: wrestlerRecords tallies exceed exhibition summary totals.`);
  }

  validateUnlockables(value.unlockables, `${label}.unlockables`);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function toCanonicalMatchRecord(input: MatchRecord | MatchCompletionCommitRequest): MatchRecord {
  const raw = input as unknown as Record<string, unknown>;
  if (!isRecord(raw)) throw new Error("Match record: expected an object.");
  if (Object.hasOwn(raw, "saveId") || Object.hasOwn(raw, "phase") || Object.hasOwn(raw, "halt")) {
    if (Object.hasOwn(raw, "saveId")) {
      validateMatchCompletionRequest(raw);
    } else {
      assertKeys(
        raw,
        ["runId", "mode", "completedAt", "arenaId", "arenaDisplayName", "participants", "rules", "result"],
        "Match record",
        ["phase", "halt"],
      );
      if (raw.phase !== undefined && raw.phase !== "ending" && raw.phase !== "finished") {
        throw new Error(`Match record: cannot record a match in phase "${String(raw.phase)}".`);
      }
      if (raw.halt !== undefined && raw.halt !== null) {
        throw new Error("Match record: halted matches cannot be recorded.");
      }
    }
  }
  const canonical: MatchRecord = {
    runId: input.runId,
    mode: input.mode,
    completedAt: input.completedAt,
    arenaId: input.arenaId,
    arenaDisplayName: input.arenaDisplayName,
    participants: [
      { ...input.participants[0] },
      { ...input.participants[1] },
    ],
    rules: {
      pinfall: input.rules.pinfall,
      submission: input.rules.submission,
      countOut: { enabled: input.rules.countOut.enabled, limit: input.rules.countOut.limit },
      ko: input.rules.ko,
      timeLimitMinutes: input.rules.timeLimitMinutes,
      ropeBreak: input.rules.ropeBreak,
    },
    result: { ...input.result },
  };
  validateMatchRecord(canonical);
  return canonical;
}

interface MutableDifficultyRecord { wins: number; losses: number; draws: number }
interface MutableWrestlerRecordStats { displayName: string; wins: number; losses: number; draws: number; lastPlayedAt: string }
interface MutableProgressRecord {
  exhibition: {
    summary: {
      totalMatches: number;
      decisiveMatches: number;
      draws: number;
      totalActiveTicks: number;
      byFinish: Record<MatchFinish, number>;
      byDrawReason: Record<DrawReason, number>;
      vsCpu: {
        wins: number;
        losses: number;
        draws: number;
        currentWinStreak: number;
        bestWinStreak: number;
        byDifficulty: Record<CpuDifficulty, MutableDifficultyRecord>;
      };
      vsHuman: {
        matches: number;
        p1Wins: number;
        p2Wins: number;
        draws: number;
      };
    };
    wrestlerRecords: Record<string, MutableWrestlerRecordStats>;
    recentMatches: MatchRecord[];
  };
  unlockables: {
    unlockedIds: string[];
    grants: UnlockableGrant[];
  };
  championship: null;
  survival: null;
  currency: number;
}

function selectPruneVictim(
  records: Record<string, MutableWrestlerRecordStats>,
  currentIds: ReadonlySet<string>,
  options?: ApplyMatchResultOptions,
): string {
  const isBundled = (id: string) =>
    options?.bundledWrestlerIds ? options.bundledWrestlerIds.has(id) : !id.startsWith(CREATED_WRESTLER_PREFIX);
  const isActiveUser = (id: string) => options?.activeUserWrestlerIds?.has(id) ?? false;
  const others = Object.keys(records).filter((id) => !currentIds.has(id));
  // Prefer pruning deleted/non-bundled keys first; only fall back if a synthetic save exceeds 200 protected keys.
  let candidates = others.filter((id) => !isBundled(id) && !isActiveUser(id));
  if (!candidates.length) candidates = others.filter((id) => !isBundled(id));
  if (!candidates.length) candidates = others;
  candidates.sort((a, b) => {
    const timeDiff = records[a].lastPlayedAt.localeCompare(records[b].lastPlayedAt);
    return timeDiff !== 0 ? timeDiff : a.localeCompare(b);
  });
  return candidates[0];
}

/**
 * Pure, idempotent S5-alpha match-result reducer.
 * Deduplicates by `runId`, updates Exhibition totals/streaks/wrestler records,
 * trims `recentMatches` to 50, and prunes oldest non-bundled `wrestlerRecords` past 200.
 */
export function applyMatchResult(
  progress: ProgressRecord,
  request: MatchRecord | MatchCompletionCommitRequest,
  options?: ApplyMatchResultOptions,
): ApplyMatchResultOutcome {
  validateProgress(progress);
  const record = toCanonicalMatchRecord(request);

  if (progress.exhibition.recentMatches.some((entry) => entry.runId === record.runId)) {
    return { progress: clone(progress), applied: false, duplicate: true };
  }

  const next = clone(progress) as unknown as MutableProgressRecord;
  const { summary, wrestlerRecords } = next.exhibition;

  next.exhibition.recentMatches = [record, ...next.exhibition.recentMatches].slice(0, PROGRESS_LIMITS.recentMatches);

  summary.totalMatches += 1;
  summary.totalActiveTicks += record.result.elapsedActiveTicks;
  summary.byFinish[record.result.kind] += 1;

  const isDraw = record.result.winner === null;
  if (isDraw) {
    summary.draws += 1;
    summary.byDrawReason[record.result.drawReason!] += 1;
  } else {
    summary.decisiveMatches += 1;
  }

  const [p0, p1] = record.participants;
  if (p0.control === "human" && p1.control === "human") {
    summary.vsHuman.matches += 1;
    if (isDraw) summary.vsHuman.draws += 1;
    else if (record.result.winner === 0) summary.vsHuman.p1Wins += 1;
    else summary.vsHuman.p2Wins += 1;
  } else {
    const humanSlot: 0 | 1 = p0.control === "human" ? 0 : 1;
    const cpuSlot: 0 | 1 = humanSlot === 0 ? 1 : 0;
    const difficulty = record.participants[cpuSlot].cpuDifficulty!;
    const bucket = summary.vsCpu.byDifficulty[difficulty];
    if (isDraw) {
      summary.vsCpu.draws += 1;
      bucket.draws += 1;
      summary.vsCpu.currentWinStreak = 0;
    } else if (record.result.winner === humanSlot) {
      summary.vsCpu.wins += 1;
      bucket.wins += 1;
      summary.vsCpu.currentWinStreak += 1;
      if (summary.vsCpu.currentWinStreak > summary.vsCpu.bestWinStreak) {
        summary.vsCpu.bestWinStreak = summary.vsCpu.currentWinStreak;
      }
    } else {
      summary.vsCpu.losses += 1;
      bucket.losses += 1;
      summary.vsCpu.currentWinStreak = 0;
    }
  }

  const touchWrestler = (participant: MatchParticipantRecord): MutableWrestlerRecordStats => {
    const existing = wrestlerRecords[participant.wrestlerId];
    if (existing) {
      existing.displayName = participant.displayName;
      if (record.completedAt > existing.lastPlayedAt) existing.lastPlayedAt = record.completedAt;
      return existing;
    }
    const created: MutableWrestlerRecordStats = {
      displayName: participant.displayName,
      wins: 0,
      losses: 0,
      draws: 0,
      lastPlayedAt: record.completedAt,
    };
    wrestlerRecords[participant.wrestlerId] = created;
    return created;
  };

  if (isDraw) {
    touchWrestler(p0).draws += 1;
    touchWrestler(p1).draws += 1;
  } else {
    // Handles mirror matches (p0.wrestlerId === p1.wrestlerId) cleanly: increments both wins and losses by 1.
    touchWrestler(record.participants[record.result.winner!]).wins += 1;
    touchWrestler(record.participants[record.result.loser!]).losses += 1;
  }

  const currentIds = new Set<string>([p0.wrestlerId, p1.wrestlerId]);
  while (Object.keys(wrestlerRecords).length > PROGRESS_LIMITS.wrestlerRecordKeys) {
    const victim = selectPruneVictim(wrestlerRecords, currentIds, options);
    delete wrestlerRecords[victim];
  }

  // S5-alpha has an empty deterministic unlockables table; keep existing grants intact and verified.
  validateProgress(next);
  return { progress: next, applied: true, duplicate: false };
}
