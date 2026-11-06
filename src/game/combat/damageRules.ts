/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/damageRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { MoveRecord, Part } from "../../data/combat/types";
import { LOCATION } from "./location";

export type HeldLimb = 0 | 1 | 2 | 3;
export type DamageMode = 0 | 1 | 2;
export type Joints = readonly [number, number, number, number, number];

export const PART_INDEX: Readonly<Record<Part, 0 | 1 | 2 | 3 | 4>> = Object.freeze({
  head: 0, body: 1, arms: 2, legs: 3, flying: 4,
});

export function partIndex(part: Part): 0 | 1 | 2 | 3 | 4 {
  const index = PART_INDEX[part];
  if (index === undefined) throw new RangeError(`Unknown body part: ${String(part)}`);
  return index;
}

/** DAMAGE-SYSTEM §6.2 & PARAMETERS §6 field 22: 0 = Expert, 1 = Normal, 2 = Novice. */
const SUBMISSION_SKILL_MATRIX: readonly (readonly [number, number, number])[] = Object.freeze([
  Object.freeze([0, 0.5, 1.0] as const),
  Object.freeze([-0.3, 0, 0.3] as const),
  Object.freeze([-0.5, -0.3, 0] as const),
]);

export function submissionSkillBonus(attackerSkill: number, defenderSkill: number): number {
  for (const skill of [attackerSkill, defenderSkill]) {
    if (!Number.isInteger(skill) || skill < 0 || skill > 2) throw new RangeError("Submission skill must be 0..2");
  }
  return SUBMISSION_SKILL_MATRIX[attackerSkill][defenderSkill];
}

// UNVERIFIED: DAMAGE-SYSTEM §5.4: approved profile-field-5 mapping [0, 1, 2, 3] -> [-1, 0, +1, +1].
const BLEEDING_SPIRIT_BONUS = Object.freeze([-1, 0, 1, 1] as const);

export function bleedingSpiritBonus(field5: number): -1 | 0 | 1 {
  if (!Number.isInteger(field5) || field5 < 0 || field5 >= BLEEDING_SPIRIT_BONUS.length) {
    throw new RangeError("Profile field 5 bleeding Spirit code must be 0..3");
  }
  return BLEEDING_SPIRIT_BONUS[field5];
}

export const KO_CHANCES = Object.freeze([16, 133, 166, 222, 333, 666] as const);

/** DAMAGE-SYSTEM §8: KO requires record KO != 0, health < 25, not on apron, not in Special!. */
export function koChance(input: {
  readonly knockoutChance: number;
  readonly health: number;
  readonly locationBits: number;
  readonly special: boolean;
}): number {
  if (!Number.isInteger(input.knockoutChance) || input.knockoutChance < 0 || input.knockoutChance >= KO_CHANCES.length) {
    throw new RangeError("Record knockoutChance must be 0..5");
  }
  if (!Number.isFinite(input.health) || input.health < 0 || input.health > 255) throw new RangeError("Health must be 0..255");
  if (input.knockoutChance === 0 || input.health >= 25 || Boolean(input.locationBits & LOCATION.APRON) || input.special) return 0;
  return KO_CHANCES[input.knockoutChance];
}

/** DAMAGE-SYSTEM §8: fresh cut roll when bleeding rule on, not already bleeding, record bleed != 0, field 2 != 0, non-partners. */
export function bleedChance(input: {
  readonly bleedEnabled: boolean;
  readonly alreadyBleeding: boolean;
  readonly recordBleed: number;
  readonly bleedTendency: number;
  readonly spirit: number;
  readonly partners: boolean;
}): number {
  if (!Number.isInteger(input.recordBleed) || input.recordBleed < 0) throw new RangeError("Record bleedChance must be nonnegative");
  if (!Number.isInteger(input.bleedTendency) || input.bleedTendency < 0) throw new RangeError("Bleed tendency must be nonnegative");
  if (!Number.isFinite(input.spirit) || input.spirit < 0 || input.spirit > 100) throw new RangeError("Spirit must be 0..100");
  if (!input.bleedEnabled || input.alreadyBleeding || input.recordBleed === 0 || input.bleedTendency === 0 || input.partners) return 0;
  const denominator = 15 - input.bleedTendency - input.recordBleed - Math.floor(input.spirit / 30);
  return denominator <= 1 ? 1000 : 1000 / denominator;
}

/** DAMAGE-SYSTEM §4.1: replace base damage when the named previous record was the attacker's last move. */
export function effectiveBaseDamage(
  record: Pick<MoveRecord, "baseDamage" | "specialDamage" | "specialDamageIfPreviousRecord">,
  attackerPreviousRecord: number | null,
): number {
  return record.specialDamageIfPreviousRecord > 0 && attackerPreviousRecord === record.specialDamageIfPreviousRecord
    ? record.specialDamage
    : record.baseDamage;
}

/** DAMAGE-SYSTEM §5.1: 0 Normal, 1 Held (69/73/75), 2 Technical (no_health_loss). */
export function damageMode(defenderState: number, technicalNoHealthLoss: boolean): DamageMode {
  if (technicalNoHealthLoss) return 2;
  if (defenderState === 69 || defenderState === 73 || defenderState === 75) return 1;
  return 0;
}

export interface MainDamageInput {
  readonly baseDamage: number;
  readonly attackerJoint: number;
  readonly attackerOffense: number;
  readonly defenderDefense: number;
  readonly attackerSpirit: number;
  readonly defenderSpirit: number;
  readonly attackerSpecial: boolean;
}

export interface MainDamageResult {
  readonly baseDamage: number;
  readonly factor1: number;
  readonly factor2: number;
  readonly factor3: number;
  readonly raw: number;
  readonly total: number;
  readonly maxHealthDamage: number;
}

/** DAMAGE-SYSTEM §§1.2, 4.2–4.5: four factors, each truncated toward zero and never negative. */
export function mainHealthDamage(input: MainDamageInput): MainDamageResult {
  if (!Number.isFinite(input.baseDamage) || input.baseDamage < 0) throw new RangeError("Base damage must be nonnegative");
  if (!Number.isFinite(input.attackerJoint) || input.attackerJoint < 0 || input.attackerJoint > 50) {
    throw new RangeError("Joint stamina must be 0..50");
  }
  for (const spirit of [input.attackerSpirit, input.defenderSpirit]) {
    if (!Number.isFinite(spirit) || spirit < 0 || spirit > 100) throw new RangeError("Spirit must be 0..100");
  }
  const D = input.baseDamage;
  const S = input.attackerSpecial ? 50 : input.attackerJoint;
  const factor1 = Math.max(0, Math.floor((S + 50) * D * 0.01));
  const factor2 = Math.max(0, Math.floor(Math.max(0, input.attackerOffense - input.defenderDefense) * D * 0.1));
  const factor3 = D !== 0 ? Math.floor(Math.max(0, input.attackerSpirit - input.defenderSpirit) / 20) : 0;
  const raw = factor1 + factor2 + factor3;
  const total = input.attackerSpecial ? Math.floor(raw * 1.2) : raw;
  const maxHealthDamage = D !== 0 ? Math.max(1, Math.floor(total / 4)) : 0;
  return Object.freeze({ baseDamage: D, factor1, factor2, factor3, raw, total, maxHealthDamage });
}

export function applyHealthDamage(
  health: number, maxHealth: number, mainDamage: number, maxDamage: number, mode: DamageMode,
): { readonly health: number; readonly maxHealth: number } {
  if (mode === 2) return Object.freeze({ health, maxHealth });
  const nextMaxHealth = Math.max(64, maxHealth - maxDamage);
  const nextHealth = Math.min(nextMaxHealth, Math.max(0, health - mainDamage));
  return Object.freeze({ health: nextHealth, maxHealth: nextMaxHealth });
}

/** DAMAGE-SYSTEM §§2.1–2.2, 6.1–6.2: submission skill applies only while held in a submission (state 73). */
export function applyJointDamage(input: {
  readonly joints: readonly number[];
  readonly recordDamage: readonly number[];
  readonly partHit: Part;
  readonly heldLimb: HeldLimb | null;
  readonly defenderState: number;
  readonly attackerSubmissionSkill: number;
  readonly defenderSubmissionSkill: number;
  readonly recordSubmission?: boolean;
}): { readonly joints: Joints; readonly heldLimb: HeldLimb | null } {
  if (input.joints.length !== 5 || input.recordDamage.length !== 5) throw new RangeError("Expected five joint pools");
  const skill = input.defenderState === 73 && (input.recordSubmission ?? true)
    ? submissionSkillBonus(input.attackerSubmissionSkill, input.defenderSubmissionSkill)
    : 0;
  const next = input.joints.map((stamina, index) => {
    const moveDamage = input.recordDamage[index];
    if (!Number.isFinite(stamina) || !Number.isFinite(moveDamage) || moveDamage < 0) {
      throw new RangeError("Invalid joint stamina or damage");
    }
    const delta = moveDamage !== 0 ? Math.max(0, moveDamage + skill) : 0;
    return Math.max(0, Math.min(50, Math.round((stamina - delta) * 10) / 10));
  }) as unknown as [number, number, number, number, number];
  let heldLimb = input.heldLimb;
  if (input.partHit !== "flying") {
    const hitIndex = partIndex(input.partHit) as HeldLimb;
    const hitStamina = next[hitIndex];
    if (hitStamina <= 50 && hitStamina <= next[0] && hitStamina <= next[1] && hitStamina <= next[2] && hitStamina <= next[3]) {
      heldLimb = hitIndex;
    }
  }
  return Object.freeze({ joints: Object.freeze(next), heldLimb });
}

export function hitSpiritDelta(baseDelta: number, bleeding: boolean, bleedingBonus: -1 | 0 | 1): number {
  if (baseDelta === 0) return 0;
  return bleeding ? baseDelta + bleedingBonus : baseDelta;
}

export function attackerHitSpiritGain(
  ownSpiritGain: number, attackerHealth: number, bleeding: boolean, bleedingBonus: -1 | 0 | 1,
): number {
  const base = ownSpiritGain + (attackerHealth <= 48 ? 3 : 0);
  return hitSpiritDelta(base, bleeding, bleedingBonus);
}

export interface DamageLogSummary {
  readonly hits: number;
  readonly damage: number;
  readonly average: number;
}

/** DAMAGE-SYSTEM §5.3: 30 one-second slots advanced by the 30 Hz match clock. */
export class DamageLog {
  private readonly slots = Array.from({ length: 30 }, () => ({ hits: 0, damage: 0 }));
  private lastSecond = 0;

  advance(tick: number): void {
    if (!Number.isInteger(tick) || tick < 0) throw new RangeError("Match tick must be a nonnegative integer");
    const second = Math.floor(tick / 30);
    if (second <= this.lastSecond) return;
    if (second - this.lastSecond >= 30) {
      for (const slot of this.slots) { slot.hits = 0; slot.damage = 0; }
    } else {
      for (let s = this.lastSecond + 1; s <= second; s++) {
        const slot = this.slots[s % 30];
        slot.hits = 0;
        slot.damage = 0;
      }
    }
    this.lastSecond = second;
  }

  record(tick: number, damage: number): void {
    if (!Number.isFinite(damage) || damage < 0) throw new RangeError("Logged damage must be nonnegative");
    this.advance(tick);
    const slot = this.slots[this.lastSecond % 30];
    slot.hits++;
    slot.damage += damage;
  }

  summary(tick: number): DamageLogSummary {
    this.advance(tick);
    let hits = 0, damage = 0;
    for (const slot of this.slots) {
      hits += slot.hits;
      damage += slot.damage;
    }
    return Object.freeze({ hits, damage, average: hits === 0 ? 0 : damage / hits });
  }

  reset(): void {
    for (const slot of this.slots) { slot.hits = 0; slot.damage = 0; }
    this.lastSecond = 0;
  }
}
