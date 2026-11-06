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

export type EngagementKind = "grab" | "lockup" | "move" | "whip" | "whipCatch" |
  "pin" | "submission" | "carry" | "counter" | "ground" | "handling" | "apron" |
  "turnbuckle" | "chained" | "option";

/** Shared pair ownership, hold/reversal flags and clocks; members dispatch in their own turns. */
export class Engagement {
  readonly hold = {
    strong: false, back: false, turnbuckle: false, defenderOnApron: false,
    attackerOnApron: false, specialAtGrab: false, specialRequested: false,
    swapped: false, whipMode: false,
  };
  readonly reversal = { rolled: false, reversed: false, frontPending: false, swapDone: false };
  pickTimer = 0;
  move:PairedMove|null=null;
  attacker: Wrestler;
  defender: Wrestler;

  constructor(public kind: EngagementKind, readonly a: Wrestler, readonly b: Wrestler) {
    this.attacker = a;
    this.defender = b;
  }

  get actor(): Wrestler { return this.attacker; }
  get receiver(): Wrestler { return this.defender; }

  /** Follows Blueprint §2's member turn order. Does not pre-sample the partner's pad. */
  updateMember(wrestler: Wrestler, match: Match): void {
    if (wrestler !== this.a && wrestler !== this.b) throw new Error("Wrestler is not in this engagement");
    match.states.update(wrestler, match);
  }
}
