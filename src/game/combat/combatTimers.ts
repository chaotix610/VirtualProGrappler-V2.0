/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/combatTimers.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { Countdown } from "./countdown";
import type { RegionHooks } from "./hooks";
import type { Match } from "./Match";
import { getUpDuration, stunDuration } from "./timerRules";
import type { GetUpCondition, StunRequest, TimerCondition } from "./timerRules";
import type { Wrestler } from "./Wrestler";

interface Timers {
  readonly stun: Countdown;
  readonly getUp: Countdown;
  knockdowns: number;
}

export interface TimerSnapshot {
  readonly stun: number;
  readonly getUp: number;
  readonly knockdowns: number;
}

export type GetUpSetup = Omit<GetUpCondition, keyof TimerCondition>;

/** Main states start/read clocks; only the final timer region decrements them (Blueprint §2). */
export class CombatTimers {
  private readonly players = new WeakMap<Wrestler, Timers>();
  readonly region: NonNullable<RegionHooks["timers"]> = (w, match) => this.update(w, match);

  constructor(private readonly condition: (w: Wrestler) => TimerCondition) {}

  snapshot(w: Wrestler): TimerSnapshot {
    const timers = this.for(w);
    return Object.freeze({ stun: timers.stun.remaining, getUp: timers.getUp.remaining, knockdowns: timers.knockdowns });
  }

  startStun(w: Wrestler, request: StunRequest, minimumUpdates = 0): void {
    this.for(w).stun.start(Math.max(minimumUpdates, stunDuration(request, this.condition(w))));
  }

  clearStun(w: Wrestler): void { this.for(w).stun.start(0); }

  startGetUp(w: Wrestler, setup: GetUpSetup): void {
    this.for(w).getUp.start(getUpDuration({ ...this.condition(w), ...setup }));
  }

  extendGetUp(w: Wrestler, updates: number): void { this.for(w).getUp.extend(updates); }

  // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D8. Half pick-up preserves the pre-57 get-up countdown and knockdown count.
  restoreGetUp(w: Wrestler, saved: Pick<TimerSnapshot, "getUp" | "knockdowns">): void {
    const timers = this.for(w);
    timers.getUp.start(saved.getUp);
    timers.knockdowns = saved.knockdowns;
  }

  /** Called on entry to numeric state 49, not on each lying update or same-leaf step. */
  recordKnockdown(w: Wrestler): number { return ++this.for(w).knockdowns; }

  /** Call at the start of state 1, before an input can transition away from standing. */
  standingUpdate(w: Wrestler): void { this.for(w).knockdowns = 0; }

  private update(w: Wrestler, match: Match): void {
    const timers = this.for(w);
    timers.stun.update(match.tick, w.pad.pressed);
    timers.getUp.update(match.tick, w.pad.pressed);
  }

  private for(w: Wrestler): Timers {
    let timers = this.players.get(w);
    if (!timers) {
      timers = { stun: new Countdown(), getUp: new Countdown(), knockdowns: 0 };
      this.players.set(w, timers);
    }
    return timers;
  }
}
