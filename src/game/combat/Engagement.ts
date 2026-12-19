/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/Engagement.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Match } from "./Match";
import type { Wrestler } from "./Wrestler";
import type { PairedMove } from "./pairedMoves";
import type { AnimationPlayer } from "./animation";

export type PairBoundaryMode = "shared" | "sides" | "observe";
export type MotionUpdate = (w: Wrestler, match: Match, boundary?: PairBoundaryMode) => void;

interface BoundarySample {
  readonly tick: number;
  readonly actor: AnimationPlayer;
  readonly receiver: AnimationPlayer;
  readonly member: Wrestler;
  readonly solved: boolean;
}

export type EngagementKind = "grab" | "lockup" | "move" | "running" | "whip" | "whipCatch" |
  "pin" | "submission" | "carry" | "counter" | "ground" | "handling" | "apron" |
  "turnbuckle" | "chained" | "option" | "testOfStrength";

/** Shared pair ownership, hold/reversal flags and clocks; members dispatch in their own turns. */
export class Engagement {
  readonly hold = {
    strong: false, back: false, turnbuckle: false, defenderOnApron: false,
    attackerOnApron: false, specialAtGrab: false, specialRequested: false,
    swapped: false, whipMode: false,
  };
  readonly reversal = { rolled: false, reversed: false, frontPending: false, swapDone: false };
  pickTimer = 0;
  corner: number | null = null;
  ropeLeanSide: number | null = null;
  move:PairedMove|null=null;
  private boundarySample: BoundarySample | null = null;
  private boundaryStartTick = -1;
  /** Diagnostic only. Remaining penetration when a common translation could not fit. */
  boundaryResidual = 0;
  attacker: Wrestler;
  defender: Wrestler;

  constructor(public kind: EngagementKind, readonly a: Wrestler, readonly b: Wrestler) {
    this.attacker = a;
    this.defender = b;
  }

  get actor(): Wrestler { return this.attacker; }
  get receiver(): Wrestler { return this.defender; }

  resetBoundary(startTick = -1): void {
    this.boundarySample = null;
    this.boundaryStartTick = startTick;
    this.boundaryResidual = 0;
  }

  /** Both players identify the playback revision, even for changes within the same leaves. */
  boundaryReady(w: Wrestler, tick: number): boolean {
    const actor = this.actor.body?.animation, receiver = this.receiver.body?.animation;
    if (!actor || !receiver || tick === this.boundaryStartTick) return false;
    const first = this.boundarySample;
    if (first?.tick === tick && first.actor === actor && first.receiver === receiver) {
      if (first.solved || first.member === w) return false;
      this.boundarySample = { ...first, solved: true };
      return true;
    }
    this.boundarySample = { tick, actor, receiver, member: w, solved: false };
    this.boundaryResidual = 0;
    return false;
  }

  /** Follows Blueprint §2's member turn order. Does not pre-sample the partner's pad. */
  updateMember(wrestler: Wrestler, match: Match): void {
    if (wrestler !== this.a && wrestler !== this.b) throw new Error("Wrestler is not in this engagement");
    match.states.update(wrestler, match);
  }
}
