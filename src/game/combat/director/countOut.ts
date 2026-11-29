/**
 * Official count-out. Teaching focus: a shared, AKI-style referee count read
 * from committed surfaces at the end of each completed active update.
 * File: src/game/combat/director/countOut.ts
 *
 * MATCH-DIRECTOR-SPEC §4 (DIR-D4). VPG design: shared count, one call per
 * second, apron counts as outside, double count-out is a draw.
 */
import { LOCATION } from "../location";
import { COUNT_OUT_INTERVAL, inactiveCountOut } from "./rules";
import type { CountOutRule, CountOutSnapshot, ParticipantIndex } from "./types";

/** The last stable surface a perch inherits. */
export type StableSurface = "ring" | "apron" | "floor";
export type SurfaceClass = "inside" | "outside" | "unsupported";

const INSIDE = LOCATION.RING | LOCATION.AREA_7;
const OUTSIDE = LOCATION.APRON | LOCATION.FLOOR;

/** The stable surface for committed location bits, or null (perch or unsupported). */
export function stableSurface(bits: number): StableSurface | null {
  if (bits & OUTSIDE) return bits & LOCATION.APRON ? "apron" : "floor";
  if (bits & INSIDE) return "ring";
  return null;
}

/**
 * Classify by committed surface. `RING` and the installed ring-anchored
 * `AREA_7` corner placements are inside; `APRON` and `FLOOR` are outside. A
 * turnbuckle perch inherits its last stable side. Anything else is outside the
 * singles arena contract.
 */
export function classifySurface(bits: number, perchOrigin: StableSurface | null): SurfaceClass {
  const stable = stableSurface(bits);
  if (stable) return stable === "ring" ? "inside" : "outside";
  if (bits === LOCATION.TURNBUCKLE && perchOrigin) return perchOrigin === "ring" ? "inside" : "outside";
  return "unsupported";
}

export interface CountOutState {
  readonly sequenceTicks: number;
  readonly outside: readonly [boolean, boolean];
  readonly outsideTicks: readonly [number, number];
  /** Shared counts started so far (cue identity). */
  readonly sequence: number;
}

export const INITIAL_COUNT_OUT: CountOutState = Object.freeze({
  sequenceTicks: 0,
  outside: Object.freeze([false, false] as const),
  outsideTicks: Object.freeze([0, 0] as const),
  sequence: 0,
});

export type CountOutDecision =
  | { readonly kind: "single"; readonly loser: ParticipantIndex; readonly winner: ParticipantIndex }
  | { readonly kind: "double" };

export interface CountOutStep {
  readonly state: CountOutState;
  /** The numbered call reached on this update (every 30 shared updates), or null. */
  readonly warning: number | null;
  /** Set only on the limit update while at least one wrestler is outside. */
  readonly decision: CountOutDecision | null;
}

/**
 * One completed active update. Individual outside durations reset per inside
 * member; the shared count keeps running while anyone is outside and resets
 * only when both are inside on a completed update.
 */
export function countOutStep(state: CountOutState, outside: readonly [boolean, boolean], rule: CountOutRule): CountOutStep {
  if (!rule.enabled) return { state: INITIAL_COUNT_OUT, warning: null, decision: null };
  const any = outside[0] || outside[1];
  const sequenceTicks = any ? state.sequenceTicks + 1 : 0;
  const next: CountOutState = Object.freeze({
    sequenceTicks,
    outside: Object.freeze([outside[0], outside[1]] as const),
    outsideTicks: Object.freeze([outside[0] ? state.outsideTicks[0] + 1 : 0, outside[1] ? state.outsideTicks[1] + 1 : 0] as const),
    sequence: any && state.sequenceTicks === 0 ? state.sequence + 1 : state.sequence,
  });
  const warning = any && sequenceTicks % COUNT_OUT_INTERVAL === 0 ? sequenceTicks / COUNT_OUT_INTERVAL : null;
  let decision: CountOutDecision | null = null;
  if (any && sequenceTicks === rule.limit * COUNT_OUT_INTERVAL) {
    decision = outside[0] && outside[1]
      ? Object.freeze({ kind: "double" as const })
      : Object.freeze({ kind: "single" as const, loser: (outside[0] ? 0 : 1) as ParticipantIndex, winner: (outside[0] ? 1 : 0) as ParticipantIndex });
  }
  return { state: next, warning, decision };
}

export function countOutSnapshot(state: CountOutState, rule: CountOutRule): CountOutSnapshot {
  if (!rule.enabled) return inactiveCountOut(rule.limit);
  return Object.freeze({
    enabled: true,
    limit: rule.limit,
    sequenceTicks: state.sequenceTicks,
    count: Math.floor(state.sequenceTicks / COUNT_OUT_INTERVAL),
    outside: state.outside,
    outsideTicks: state.outsideTicks,
  });
}
