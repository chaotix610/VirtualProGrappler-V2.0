/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/spirit.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { RegionHooks } from "./hooks";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import type { Wrestler } from "./Wrestler";

export type SpiritMode = "normal" | "empty" | "full" | "special";

export interface SpiritSnapshot {
  readonly spirit: number;
  readonly mode: SpiritMode;
  readonly special: boolean;
  readonly timer: number;
  readonly driftUpdates: number;
}

export interface SpiritOptions {
  readonly companion?: (w: Wrestler) => boolean;
  readonly bleedingBonus?: (w: Wrestler) => -1 | 0 | 1;
}

interface SpiritState {
  spirit: number;
  mode: SpiritMode;
  timer: number;
  driftUpdates: number;
  processedAt: number;
}

export const INITIAL_SPIRIT = 50;
export const EMPTY_SPIRIT_DURATION = 300;
export const EMPTY_EXIT_SPIRIT = 40;
export const FULL_SPIRIT_DURATION = 600;
export const FULL_EXIT_SPIRIT = 70;
export const SPECIAL_DURATION = 600;
export const SPECIAL_EXIT_SPIRIT = 60;
export const SPECIAL_HIT_PENALTY = 60;
export const SPIRIT_DRIFT_INTERVAL = 120;

/** MOVE-SYSTEM §8.2: standing Spirit drift every 120 updates; -8 when in ring with opponent outside. */
export function spiritDriftDelta(spirit: number, inRingWithOpponentOutside: boolean): number {
  if (!Number.isFinite(spirit) || spirit < 0 || spirit > 100) throw new RangeError("Spirit must be 0..100");
  if (inRingWithOpponentOutside) return -8;
  if (spirit >= 51) return -1;
  if (spirit === 50) return 0;
  if (spirit >= 31) return 2;
  return 3;
}

/** MOVE-SYSTEM §8: Spirit meter (0..100), Empty/Full/Special! timers, companion cap (99), and state-1 drift. */
export class CombatSpirit {
  private players = new WeakMap<Wrestler, SpiritState>();
  private readonly companion: (w: Wrestler) => boolean;
  private bleedingBonusFn: (w: Wrestler) => -1 | 0 | 1;
  readonly region: NonNullable<RegionHooks["spirit"]> = (w, match) => this.update(w, match);

  constructor(options: SpiritOptions = {}) {
    this.companion = options.companion ?? (() => false);
    this.bleedingBonusFn = options.bleedingBonus ?? (() => 0);
  }

  setBleedingBonus(provider: (w: Wrestler) => -1 | 0 | 1): void {
    this.bleedingBonusFn = provider;
  }

  isCompanion(w: Wrestler): boolean {
    return this.companion(w);
  }

  snapshot(w: Wrestler): SpiritSnapshot {
    const state = this.for(w);
    return Object.freeze({
      spirit: state.spirit,
      mode: state.mode,
      special: state.mode === "special",
      timer: state.timer,
      driftUpdates: state.driftUpdates,
    });
  }

  /** Apply an event/record Spirit gain or drain. Frozen while Empty, Full, or Special!. */
  change(w: Wrestler, baseDelta: number, applyBleedingBonus = true): number {
    if (!Number.isFinite(baseDelta)) throw new RangeError("Spirit delta must be finite");
    const state = this.for(w);
    if (state.mode !== "normal" || baseDelta === 0) return state.spirit;
    const delta = applyBleedingBonus ? baseDelta + this.bleedingBonusFn(w) : baseDelta;
    if (delta === 0) return state.spirit;
    const cap = this.companion(w) ? 99 : 100;
    state.spirit = Math.max(0, Math.min(cap, state.spirit + delta));
    if (state.spirit === 0) {
      state.mode = "empty";
      state.timer = EMPTY_SPIRIT_DURATION;
    } else if (state.spirit === 100) {
      state.mode = "full";
      state.timer = FULL_SPIRIT_DURATION;
    }
    this.syncBody(w, state);
    return state.spirit;
  }

  /** Start Special! from Full (or explicit force for non-companion triggers). */
  startSpecial(w: Wrestler, force = false): boolean {
    if (this.companion(w)) return false;
    const state = this.for(w);
    if (!force && state.mode !== "full") return false;
    state.spirit = 100;
    state.mode = "special";
    state.timer = SPECIAL_DURATION;
    this.syncBody(w, state);
    return true;
  }

  /** DAMAGE-SYSTEM §5.4: every hit taken in Special! removes 60 updates from the Special! timer. */
  takeHitInSpecial(w: Wrestler): void {
    const state = this.for(w);
    if (state.mode !== "special") return;
    state.timer = Math.max(0, state.timer - SPECIAL_HIT_PENALTY);
    if (state.timer === 0) {
      state.mode = "normal";
      state.spirit = SPECIAL_EXIT_SPIRIT;
      this.syncBody(w, state);
    }
  }

  set(w: Wrestler, values: { readonly spirit?: number; readonly mode?: SpiritMode; readonly timer?: number }): void {
    const state = this.for(w);
    const cap = this.companion(w) ? 99 : 100;
    if (values.spirit !== undefined) {
      if (!Number.isFinite(values.spirit) || values.spirit < 0 || values.spirit > 100) throw new RangeError("Spirit must be 0..100");
      state.spirit = Math.min(cap, values.spirit);
    }
    if (values.mode !== undefined) {
      if (this.companion(w) && (values.mode === "full" || values.mode === "special")) {
        throw new Error("A ringside companion cannot enter Full or Special!");
      }
      state.mode = values.mode;
      if (values.timer === undefined) {
        state.timer = values.mode === "empty" ? EMPTY_SPIRIT_DURATION
          : values.mode === "full" ? FULL_SPIRIT_DURATION
          : values.mode === "special" ? SPECIAL_DURATION : 0;
      }
      if (values.mode === "empty" && values.spirit === undefined) state.spirit = 0;
      if ((values.mode === "full" || values.mode === "special") && values.spirit === undefined) state.spirit = 100;
    } else if (values.spirit !== undefined) {
      if (state.mode === "full" && state.spirit < 100) {
        state.mode = "normal";
        state.timer = 0;
      } else if (state.mode === "normal") {
        if (state.spirit === 0) { state.mode = "empty"; state.timer = EMPTY_SPIRIT_DURATION; }
        else if (state.spirit === 100) { state.mode = "full"; state.timer = FULL_SPIRIT_DURATION; }
      }
    }
    if (values.timer !== undefined) {
      if (!Number.isInteger(values.timer) || values.timer < 0) throw new RangeError("Spirit timer must be a nonnegative integer");
      state.timer = values.timer;
    }
    this.syncBody(w, state);
  }

  reset(): void { this.players = new WeakMap(); }

  private update(w: Wrestler, match: Match): void {
    const state = this.for(w);
    if (state.processedAt === match.tick) return;
    state.processedAt = match.tick;

    if (state.mode === "full" && state.spirit < 100) {
      state.mode = "normal";
      state.timer = 0;
    } else if (state.mode !== "normal") {
      if (state.timer > 0) state.timer--;
      if (state.timer === 0) {
        const exitSpirit = state.mode === "empty" ? EMPTY_EXIT_SPIRIT
          : state.mode === "full" ? FULL_EXIT_SPIRIT : SPECIAL_EXIT_SPIRIT;
        state.mode = "normal";
        state.spirit = Math.min(this.companion(w) ? 99 : 100, exitSpirit);
      }
    }

    if (w.state !== 1) {
      state.driftUpdates = 0;
    } else {
      state.driftUpdates++;
      if (state.driftUpdates >= SPIRIT_DRIFT_INTERVAL) {
        state.driftUpdates = 0;
        const inRing = Boolean(w.body && (w.body.loc.bits & LOCATION.RING));
        const focus = w.body?.focus;
        const opponentOutside = Boolean(focus?.body && !(focus.body.loc.bits & LOCATION.RING));
        const delta = spiritDriftDelta(state.spirit, inRing && opponentOutside);
        this.change(w, delta, false);
      }
    }
    this.syncBody(w, state);
  }

  private syncBody(w: Wrestler, state: SpiritState): void {
    if (w.body) w.body.special = state.mode === "special";
  }

  private for(w: Wrestler): SpiritState {
    let state = this.players.get(w);
    if (!state) {
      const cap = this.companion(w) ? 99 : 100;
      state = { spirit: Math.min(cap, INITIAL_SPIRIT), mode: "normal", timer: 0, driftUpdates: 0, processedAt: -1 };
      this.players.set(w, state);
      this.syncBody(w, state);
    }
    return state;
  }
}
