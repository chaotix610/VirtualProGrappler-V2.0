/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/countdown.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { BUTTON } from "./input/buttons";

const MASH_BUTTONS = BUTTON.A | BUTTON.B | BUTTON.L | BUTTON.R;

/** Blueprint §7 / MOVE-SYSTEM §3.4. Consumes sampled press edges, including latched taps. */
export class Countdown {
  private value = 0;
  private lastTick = -1;
  private lastPress = -Infinity;
  private presses = 0;

  get remaining(): number { return this.value; }
  get acceptedPresses(): number { return this.presses; }

  start(updates: number): void {
    if (!Number.isInteger(updates) || updates < 0) throw new RangeError("Countdown duration must be a nonnegative integer");
    this.value = updates;
    this.lastPress = -Infinity;
    this.presses = 0;
    // Retain lastTick: restarting after a normal turn must not tick again in its rerun.
  }

  /** Used when a turnbuckle climb extends a lying opponent's get-up time (MOVEMENT §7). */
  extend(updates: number): void {
    if (!Number.isInteger(updates) || updates < 0) throw new RangeError("Countdown extension must be a nonnegative integer");
    this.value += updates;
  }

  update(tick: number, pressed: number): void {
    if (!Number.isInteger(tick) || tick < 0 || tick < this.lastTick) throw new RangeError("Countdown ticks must be nondecreasing integers");
    if (tick === this.lastTick) return;
    this.lastTick = tick;
    if (this.value === 0) return;
    let extra = 0;
    if ((pressed & MASH_BUTTONS) && tick - this.lastPress >= 3) {
      this.lastPress = tick;
      this.presses++;
      if (this.presses % 4 === 0) extra = 1;
    }
    this.value = Math.max(0, this.value - 1 - extra);
  }
}
