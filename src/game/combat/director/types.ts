/**
 * Match Director contract types. Teaching focus: the immutable values a singles
 * referee publishes after each completed 30 Hz update.
 * File: src/game/combat/director/types.ts
 *
 * MATCH-DIRECTOR-SPEC §§1–5. Plain TypeScript only: results and cues carry
 * participant indices, never wrestler, engagement or Mat references.
 */

export type ParticipantIndex = 0 | 1;

export interface CountOutRule {
  readonly enabled: boolean;
  readonly limit: 10 | 20;
}

/** §1: rules are validated, deep copied and frozen for the whole run. */
export interface MatchRules {
  readonly pinfall: boolean;
  readonly submission: boolean;
  readonly countOut: CountOutRule;
  readonly ko: boolean;
  /** Integer minutes 1..99, or null for unlimited. */
  readonly timeLimitMinutes: number | null;
  readonly ropeBreak: boolean;
}

export interface MatchStartOptions {
  /** 0 = immediate bell (Match Dev/test default); a visible hold can use 30. Integer 0..90. */
  readonly preBellUpdates: number;
  /** DIR-D6: one detached slot-235 winner presentation. Off by default. */
  readonly winnerTaunt: boolean;
}

export type MatchFinish = "pinfall" | "submission" | "ko" | "count_out" | "time_limit";
export type DrawReason = "double_count_out" | "double_ko" | "time_limit";

export interface MatchResult {
  readonly kind: MatchFinish;
  readonly winner: ParticipantIndex | null;
  readonly loser: ParticipantIndex | null;
  readonly drawReason: DrawReason | null;
  /** Source `Match.tick` of the decisive update. */
  readonly tick: number;
  readonly elapsedActiveTicks: number;
}

export type DirectorPhase = "pre_bell" | "active" | "ending" | "finished" | "halted";

export type RefereePhase = "idle" | "approach" | "counting" | "decisive";

/** §3: the official pin count. Distinct from Mat's combat `PinSnapshot`. */
export interface RefereeSnapshot {
  readonly count: 0 | 1 | 2 | 3;
  readonly phase: RefereePhase;
  /** Eligible receiver updates in the current sequence; 0 when idle. */
  readonly ticksInCount: number;
  readonly targetIndex: ParticipantIndex | null;
  readonly actorIndex: ParticipantIndex | null;
  /** Pin incarnation number (1-based); 0 before the first pin. */
  readonly sequence: number;
}

/** §4: the shared count-out. All counters stay zero while disabled. */
export interface CountOutSnapshot {
  readonly enabled: boolean;
  readonly limit: 10 | 20;
  readonly sequenceTicks: number;
  readonly count: number;
  readonly outside: readonly [boolean, boolean];
  readonly outsideTicks: readonly [number, number];
}

/** Why the Director stopped without a result. */
export type DirectorHalt =
  | { readonly kind: "gap"; readonly tick: number; readonly gap: unknown }
  | { readonly kind: "error"; readonly tick: number; readonly error: string }
  | { readonly kind: "unsupported_location"; readonly tick: number; readonly index: ParticipantIndex; readonly bits: number };

interface CueBase {
  readonly generation: number;
  /** Source `Match.tick` of the update that produced the cue. */
  readonly tick: number;
}

/** §5: official cues, published once per successful update in a single ordered batch. */
export type DirectorCue =
  | (CueBase & { readonly kind: "bell" })
  | (CueBase & { readonly kind: "pin_count"; readonly count: 1 | 2 | 3; readonly sequence: number;
    readonly actorIndex: ParticipantIndex; readonly targetIndex: ParticipantIndex })
  | (CueBase & { readonly kind: "outside_count"; readonly count: number; readonly sequence: number })
  | (CueBase & { readonly kind: "result"; readonly result: MatchResult });

export interface DirectorSnapshot {
  readonly generation: number;
  readonly phase: DirectorPhase;
  readonly rules: MatchRules;
  readonly start: MatchStartOptions;
  /** Successful pre-bell updates completed. */
  readonly preBellCompleted: number;
  readonly elapsedActiveTicks: number;
  /** `mm:ss` of `floor(elapsedActiveTicks / 30)`. */
  readonly clock: string;
  /** Remaining active updates before the time limit, or null when unlimited. */
  readonly remainingActiveTicks: number | null;
  readonly referee: RefereeSnapshot;
  readonly countOut: CountOutSnapshot;
  readonly result: MatchResult | null;
  readonly halt: DirectorHalt | null;
  /** Source tick of the last published update, or null before the first. */
  readonly lastTick: number | null;
}

/** What the host publishes with the combat batch after one update. */
export interface DirectorPublication {
  readonly snapshot: DirectorSnapshot;
  readonly cues: readonly DirectorCue[];
}
