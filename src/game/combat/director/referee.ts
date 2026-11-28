/**
 * Official pin count. Teaching focus: a referee count is keyed to one pin
 * incarnation and advances only on eligible receiver hold updates.
 * File: src/game/combat/director/referee.ts
 *
 * MATCH-DIRECTOR-SPEC §3 (DIR-D3). Pure value transitions: the Director keeps
 * the last published state and can discard a failed update's work.
 */
import { IDLE_REFEREE, refereeCadence } from "./rules";
import type { ParticipantIndex, RefereePhase, RefereeSnapshot } from "./types";

/** One cover or pin-type hold, from its first eligible receiver update. */
export interface PinIncarnation {
  readonly engagementId: number;
  readonly actor: ParticipantIndex;
  readonly receiver: ParticipantIndex;
  readonly sequence: number;
  readonly firstTick: number;
  readonly lastTick: number;
  readonly ordinal: number;
  readonly count: 0 | 1 | 2 | 3;
  readonly phase: RefereePhase;
  /** Source tick on which `count` last increased, or -1. */
  readonly countTick: number;
}

export interface RefereeState {
  readonly current: PinIncarnation | null;
  /** Incarnations started so far. */
  readonly sequence: number;
}

export const INITIAL_REFEREE: RefereeState = Object.freeze({ current: null, sequence: 0 });

/** Mat's eligible receiver hold call: identity, roles, source tick and 1-based ordinal. */
export interface RefereeCall {
  readonly engagementId: number;
  readonly actor: ParticipantIndex;
  readonly receiver: ParticipantIndex;
  readonly tick: number;
  readonly ordinal: number;
}

export interface PinCountCue {
  readonly count: 1 | 2 | 3;
  readonly sequence: number;
  readonly actorIndex: ParticipantIndex;
  readonly targetIndex: ParticipantIndex;
  readonly tick: number;
}

export interface RefereeCallResult {
  readonly state: RefereeState;
  readonly count: 0 | 1 | 2 | 3;
  /** A count increase to announce, staged until the update publishes. */
  readonly cue: PinCountCue | null;
}

function sameCover(current: PinIncarnation | null, engagementId: number, actor: number, receiver: number): current is PinIncarnation {
  return current !== null && current.engagementId === engagementId && current.actor === actor && current.receiver === receiver;
}

/**
 * Advance the official count for one eligible receiver update. A duplicate or
 * rerun call for the same incarnation and tick returns the same count with no
 * cue. Ordinal 1 on a later tick, a different engagement or swapped roles
 * starts a fresh incarnation (including a reused engagement object).
 */
export function refereeCall(state: RefereeState, call: RefereeCall): RefereeCallResult {
  const current = state.current;
  if (!Number.isInteger(call.ordinal) || call.ordinal < 1) return { state, count: 0, cue: null };
  const same = sameCover(current, call.engagementId, call.actor, call.receiver);
  if (same && current.lastTick === call.tick) return { state, count: current.count, cue: null };
  const fresh = !same || call.ordinal === 1 || call.tick < current.lastTick;
  const cadence = refereeCadence(call.ordinal);
  const sequence = fresh ? state.sequence + 1 : state.sequence;
  const previousCount = fresh ? 0 : current!.count;
  const increased = cadence.count > previousCount;
  const next: PinIncarnation = Object.freeze({
    engagementId: call.engagementId,
    actor: call.actor,
    receiver: call.receiver,
    sequence,
    firstTick: fresh ? call.tick : current!.firstTick,
    lastTick: call.tick,
    ordinal: call.ordinal,
    count: cadence.count,
    phase: cadence.phase,
    countTick: increased ? call.tick : fresh ? -1 : current!.countTick,
  });
  const cue: PinCountCue | null = increased && cadence.count > 0 ? Object.freeze({
    count: cadence.count as 1 | 2 | 3, sequence, actorIndex: call.actor, targetIndex: call.receiver, tick: call.tick,
  }) : null;
  return { state: Object.freeze({ current: next, sequence }), count: cadence.count, cue };
}

/** The live cover found after both wrestler turns. */
export interface LivePin {
  readonly engagementId: number;
  readonly actor: ParticipantIndex;
  readonly receiver: ParticipantIndex;
  /** Mat's public pin phase. */
  readonly phase: "entry" | "hold" | "release" | "defeat";
}

export interface RefereeReconcile {
  readonly state: RefereeState;
  /** The incarnation ended on this update. */
  readonly cancelled: PinIncarnation | null;
  /** It ended on the same tick its count increased: discard that cue. */
  readonly discardCountOnTick: boolean;
}

/**
 * Reconcile after both turns against the actual pair identity and Mat phase.
 * Kick-out, release, rope break, interruption, role change or pair end clears
 * the official timer. A held count of three survives in Mat's defeat phase.
 */
export function refereeReconcile(state: RefereeState, live: LivePin | null, tick: number): RefereeReconcile {
  const current = state.current;
  if (!current) return { state, cancelled: null, discardCountOnTick: false };
  const valid = live !== null && sameCover(current, live.engagementId, live.actor, live.receiver)
    && (live.phase === "hold" || live.phase === "defeat");
  if (valid) return { state, cancelled: null, discardCountOnTick: false };
  return {
    state: Object.freeze({ current: null, sequence: state.sequence }),
    cancelled: current,
    discardCountOnTick: current.countTick === tick,
  };
}

export function refereeSnapshot(state: RefereeState): RefereeSnapshot {
  const current = state.current;
  if (!current) return state.sequence ? Object.freeze({ ...IDLE_REFEREE, sequence: state.sequence }) : IDLE_REFEREE;
  return Object.freeze({
    count: current.count,
    phase: current.phase,
    ticksInCount: current.ordinal,
    targetIndex: current.receiver,
    actorIndex: current.actor,
    sequence: current.sequence,
  });
}
