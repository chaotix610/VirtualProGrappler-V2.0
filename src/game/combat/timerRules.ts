/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/timerRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { LOCATION } from "./location";

export interface TimerCondition {
  readonly health: number;
  readonly spirit: number;
  readonly special: boolean;
}

export type StunRequest =
  | { readonly type: 2 | 4 | 10 }
  | { readonly type: 3 | 5; readonly attackerSpirit: number }
  | { readonly type: 7; readonly strong: boolean };

export interface GetUpCondition extends TimerCondition {
  readonly lastDamage: number;
  /** Stored consecutive entries; a special move adjusts only the calculation, not this count. */
  readonly knockdowns: number;
  readonly specialMove: boolean;
  readonly locationBits: number;
  readonly matchOptions: number;
  /** Semantic integration hook: the original lying-flag bit is untraced. */
  readonly forceFifteen: boolean;
}

function condition(value: TimerCondition): void {
  if (!Number.isFinite(value.health) || value.health < 0 || value.health > 255) throw new RangeError("Health must be 0..255");
  spirit(value.spirit);
}

function spirit(value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new RangeError("Spirit must be 0..100");
}

/** Blueprint §§7.1–7.2: approved rounding applies to the final expression only. */
function duration(value: number): number { return Math.max(0, Math.floor(value)); }

export function stunDuration(request: StunRequest, target: TimerCondition): number {
  condition(target);
  if (request.type === 3 || request.type === 5) spirit(request.attackerSpirit);
  // VPG decision: all documented stun types become zero in Special!, except type 3 (60).
  if (target.special) return request.type === 3 ? 60 : 0;
  const base = 100 - (target.spirit / 2 + target.health / 4);
  switch (request.type) {
    case 2: return duration(base);
    case 3:
    case 5:
      return duration(((request.type === 3 ? 300 : 200) + request.attackerSpirit / 2 - target.spirit / 4 - target.health) / 2);
    case 4: return duration(180 - (target.spirit / 2 + target.health / 4));
    case 7: return duration(base * (request.strong ? 8 : 4));
    case 10: return duration(base * 4);
  }
}

export function getUpDuration(value: GetUpCondition): number {
  condition(value);
  if (!Number.isFinite(value.lastDamage) || value.lastDamage < 0) throw new RangeError("Last damage must be nonnegative");
  if (!Number.isInteger(value.knockdowns) || value.knockdowns < 0) throw new RangeError("Consecutive knockdowns must be a nonnegative integer");
  if (value.special) return 0;
  // UNVERIFIED: HFSM-BLUEPRINT §7.2: no packed flag is assigned; the caller supplies its meaning.
  if (value.forceFifteen) return 15;
  const effectiveK = value.knockdowns - (value.specialMove ? 2 : 0);
  let result = 3 * value.lastDamage + 180 - (value.health + value.spirit) / 2 - 80 * effectiveK;
  // Inferred location multipliers in HFSM-BLUEPRINT §7.2; location bits are not animation codes.
  if ((value.locationBits & LOCATION.FLOOR) && (value.matchOptions & 0x2000)) result *= 1.5;
  if (value.locationBits & LOCATION.APRON) result *= 0.65;
  return duration(result);
}

/** Type 7 is a probability threshold, not a duration: retain its fractional threshold. */
export function lyingEntryChance(value: TimerCondition): number {
  condition(value);
  return value.special ? 0 : Math.floor((100 - value.spirit) / 40) / (value.health >= 128 ? 32 : 16) * 1000;
}
