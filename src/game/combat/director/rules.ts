/**
 * Match Director rules. Teaching focus: validate a ruleset once, freeze it, and
 * derive every official timing from plain integers.
 * File: src/game/combat/director/rules.ts
 *
 * MATCH-DIRECTOR-SPEC §§1, 3–4. VPG design values (DIR-D1–D4).
 */
import type { CountOutSnapshot, MatchRules, MatchStartOptions, RefereePhase, RefereeSnapshot } from "./types";

/** §2: the Director counts 30 successful active updates per official second. */
export const ACTIVE_UPDATES_PER_SECOND = 30;
/** §4: one numbered outside call per second for both the 10 and 20 limits. */
export const COUNT_OUT_INTERVAL = 30;
/** §3 (DIR-D3): the referee's approach before counting. */
export const REFEREE_APPROACH_UPDATES = 12;
/** §3 (DIR-D3): eligible receiver updates per count. */
export const REFEREE_COUNT_INTERVAL = 30;
export const MAX_PRE_BELL_UPDATES = 90;

/** DIR-D1: standard singles. */
export const STANDARD_SINGLES: MatchRules = Object.freeze({
  pinfall: true,
  submission: true,
  countOut: Object.freeze({ enabled: true, limit: 10 as const }),
  ko: false,
  timeLimitMinutes: null,
  ropeBreak: true,
});

/** DIR-D2/D6: immediate bell, no winner presentation (Match Dev and test default). */
export const DEFAULT_START: MatchStartOptions = Object.freeze({ preBellUpdates: 0, winnerTaunt: false });

function requireBoolean(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new TypeError(`${name} must be a boolean`);
  return value;
}

/** §1: validate, deep copy and freeze. The result is safe to hold for the run. */
export function validateRules(rules: MatchRules): MatchRules {
  if (!rules || typeof rules !== "object") throw new TypeError("Match rules are required");
  const countOut = rules.countOut;
  if (!countOut || typeof countOut !== "object") throw new TypeError("countOut rule is required");
  if (countOut.limit !== 10 && countOut.limit !== 20) throw new RangeError("Count-out limit must be 10 or 20");
  const minutes = rules.timeLimitMinutes;
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 99)) {
    throw new RangeError("Time limit must be null or an integer number of minutes from 1 to 99");
  }
  return Object.freeze({
    pinfall: requireBoolean(rules.pinfall, "pinfall"),
    submission: requireBoolean(rules.submission, "submission"),
    countOut: Object.freeze({ enabled: requireBoolean(countOut.enabled, "countOut.enabled"), limit: countOut.limit }),
    ko: requireBoolean(rules.ko, "ko"),
    timeLimitMinutes: minutes,
    ropeBreak: requireBoolean(rules.ropeBreak, "ropeBreak"),
  });
}

export function validateStartOptions(start: MatchStartOptions): MatchStartOptions {
  if (!start || typeof start !== "object") throw new TypeError("Match start options are required");
  const updates = start.preBellUpdates;
  if (!Number.isInteger(updates) || updates < 0 || updates > MAX_PRE_BELL_UPDATES) {
    throw new RangeError(`preBellUpdates must be an integer from 0 to ${MAX_PRE_BELL_UPDATES}`);
  }
  return Object.freeze({ preBellUpdates: updates, winnerTaunt: requireBoolean(start.winnerTaunt, "winnerTaunt") });
}

/** §1: `minutes * 60 * 30` eligible active updates, or null when unlimited. */
export function timeLimitTicks(rules: MatchRules): number | null {
  return rules.timeLimitMinutes === null ? null : rules.timeLimitMinutes * 60 * ACTIVE_UPDATES_PER_SECOND;
}

/** §2: `mm:ss` of whole elapsed seconds. */
export function formatClock(elapsedActiveTicks: number): string {
  const seconds = Math.floor(Math.max(0, elapsedActiveTicks) / ACTIVE_UPDATES_PER_SECOND);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/** §3 table: the official count and phase for a 1-based eligible receiver hold ordinal. */
export function refereeCadence(holdOrdinal: number): { readonly count: 0 | 1 | 2 | 3; readonly phase: RefereePhase } {
  if (!Number.isFinite(holdOrdinal) || holdOrdinal < 1) return { count: 0, phase: "idle" };
  if (holdOrdinal <= REFEREE_APPROACH_UPDATES) return { count: 0, phase: "approach" };
  if (holdOrdinal >= 3 * REFEREE_COUNT_INTERVAL) return { count: 3, phase: "decisive" };
  return { count: Math.floor(holdOrdinal / REFEREE_COUNT_INTERVAL) as 0 | 1 | 2, phase: "counting" };
}

/** The pure cadence mapping (the Match Dev `developmentRefereeCount` equivalent). */
export function refereeCountForOrdinal(holdOrdinal: number): 0 | 1 | 2 | 3 {
  return refereeCadence(holdOrdinal).count;
}

export const IDLE_REFEREE: RefereeSnapshot = Object.freeze({
  count: 0, phase: "idle", ticksInCount: 0, targetIndex: null, actorIndex: null, sequence: 0,
});

export function inactiveCountOut(limit: 10 | 20): CountOutSnapshot {
  return Object.freeze({
    enabled: false, limit, sequenceTicks: 0, count: 0,
    outside: Object.freeze([false, false] as const), outsideTicks: Object.freeze([0, 0] as const),
  });
}
