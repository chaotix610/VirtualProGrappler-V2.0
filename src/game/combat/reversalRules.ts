/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/reversalRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ReversalVariantRow } from "../../data/combat/types";
import type { Engagement } from "./Engagement";
import { BUTTON } from "./input/buttons";
import type { InputWords } from "./input/inputWords";

export const GIANT_WEIGHT_CLASS = 0x1000;
/** move-slots.json slot 208: ring/floor/table/box surfaces (+0x82 & 0x3C5), excluding apron/turnbuckle/cage. */
export const RING_AREA_EVADE_MASK = 0x3c5;
export const REVERSAL_BUTTON_MASK = BUTTON.A | BUTTON.B | BUTTON.L | BUTTON.R;
export const GRAPPLE_BLOCK_WINDOW_MAX_AGE = 4;

// UNVERIFIED: DAZED-COUNTER-SPEC DC-D3.
export const DAZED_COUNTER_CHANCE = { 50: 700, 51: 600, 53: 500 } as const;

export function dazedCounterChance(state: 50 | 51 | 53): number {
  return DAZED_COUNTER_CHANCE[state];
}

/** REVERSALS §7.2: the recently pressed counter button must still be held at contact. */
export function dazedButton(pad: InputWords, button: number): boolean {
  return pad.pressAge(button) < 3 && (pad.down & button) !== 0;
}

/** VPG design: special-requested grapple choices do not reverse even when both wrestlers are in Special!. */
export const SPECIAL_GRAPPLE_SLOTS: ReadonlySet<number> = new Set([70, 81, 128, 138, 147, 151]);

export interface LockupReversalInput {
  readonly attackerSpirit: number;
  readonly defenderSpirit: number;
  readonly attackerSpecial: boolean;
  readonly defenderSpecial: boolean;
  readonly attackerWeightFactor: number;
  readonly defenderWeightFactor: number;
  readonly defenderWeightClass: number;
  readonly defenderHealth: number;
  readonly defenderMaxHealth: number;
  readonly strongGrab: boolean;
}

export type LockupReversalResolution =
  | { readonly kind: "immediate"; readonly owner: "defender"; readonly slot: number }
  | { readonly kind: "frontSwap"; readonly owner: "choice"; readonly slot: number; readonly swapFrame: number };

/** REVERSALS §2.2 & §8 check type 0: base Spirit band (out of 1000). */
export function spiritReversalChance(spirit: number): number {
  if (spirit >= 100) return 500;
  if (spirit >= 81) return 333;
  if (spirit >= 61) return 250;
  if (spirit >= 31) return 125;
  if (spirit >= 11) return 62;
  return 31;
}

/** Check type 11 is rolled only when the wrestler being picked up has at most this much health (`nm-player-states.csv` 57). */
export const PICK_UP_ROLL_MAX_HEALTH = 128;

/**
 * REVERSALS §8 check type 11 (being picked up), out of 1000. Only the ends are recorded (Spirit 100 -> 600, 0 -> 100);
 * the six usual Spirit bands are filled evenly between them.
 * UNVERIFIED: PICKUP-AND-STEPOVER-SPEC PS-D4.
 */
export function pickUpReversalChance(spirit: number): number {
  if (spirit >= 100) return 600;
  if (spirit >= 81) return 500;
  if (spirit >= 61) return 400;
  if (spirit >= 31) return 300;
  if (spirit >= 11) return 200;
  return 100;
}

/** REVERSALS §7.3 & §8 check type 3: whip counter table (out of 1000). */
export function whipCounterChance(spirit: number): number {
  if (spirit >= 100) return 1000;
  if (spirit >= 81) return 500;
  if (spirit >= 61) return 333;
  if (spirit >= 31) return 250;
  if (spirit >= 11) return 200;
  return 125;
}

/** REVERSALS §2.6 & §8 check type 8: giant Spirit-gap formula, clamped to 0..1000. */
export function giantReversalChance(attackerSpirit: number, defenderSpirit: number): number {
  const raw = 500 - 10 * Math.max(0, attackerSpirit - defenderSpirit);
  return Math.max(0, Math.min(1000, raw));
}

/** REVERSALS §2.5: integer division by 3 on setup weight factors; W > 0 doubles P. */
export function weightReversalMultiplier(defenderWeightFactor: number, attackerWeightFactor: number): 1 | 2 {
  const w = Math.floor(defenderWeightFactor / 3) - Math.floor(attackerWeightFactor / 3);
  return w > 0 ? 2 : 1;
}

/** REVERSALS §2.4: strong-grab health scaling, reading maxHealth if defender is in Special!. */
export function strongGrabHealthMultiplier(
  strongGrab: boolean,
  defenderHealth: number,
  defenderMaxHealth: number,
  defenderSpecial: boolean,
): 1 | 2 | 4 {
  if (!strongGrab) return 1;
  const health = defenderSpecial ? defenderMaxHealth : defenderHealth;
  if (health >= 192) return 4;
  if (health >= 128) return 2;
  return 1;
}

/** REVERSALS §2.8: standing lock-up probability P (0..1000) after gates, multipliers or giant replacement. */
export function lockupReversalChance(input: LockupReversalInput): number {
  if (input.attackerSpecial && !input.defenderSpecial) return 0;
  if (input.defenderWeightClass === GIANT_WEIGHT_CLASS) {
    return giantReversalChance(input.attackerSpirit, input.defenderSpirit);
  }
  const base = spiritReversalChance(input.defenderSpirit);
  const weight = weightReversalMultiplier(input.defenderWeightFactor, input.attackerWeightFactor);
  const health = strongGrabHealthMultiplier(
    input.strongGrab,
    input.defenderHealth,
    input.defenderMaxHealth,
    input.defenderSpecial,
  );
  return Math.max(0, Math.min(1000, base * weight * health));
}

export function isSpecialGrappleChoice(slot: number, specialFlag: boolean): boolean {
  return specialFlag || SPECIAL_GRAPPLE_SLOTS.has(slot);
}

/** REVERSALS §3.2: variant offset n (0..3) from defender reversal style and attacker record. */
export function reversalVariantOffset(
  slot: number,
  recordId: number,
  defenderStyle: number,
  variants: ReadonlyMap<number, ReversalVariantRow>,
): number {
  if ((slot >= 130 && slot <= 136) || slot === 159 || slot === 161 || slot === 287) return 0;
  const row = variants.get(recordId);
  if (!row) return 0;
  const styleIndex = Number.isInteger(defenderStyle) && defenderStyle >= 0 && defenderStyle <= 5 ? defenderStyle : 0;
  return row.styles[styleIndex];
}

/** REVERSALS §3.3: timing byte t9; 0 (or absent) counts as frame 1. */
export function effectiveReversalFrame(reversalFrame: number | null | undefined): number {
  return reversalFrame !== null && reversalFrame !== undefined && reversalFrame > 1 ? reversalFrame : 1;
}

/** REVERSALS §3.1–3.3: maps a won lock-up roll + chosen move to an immediate counter or pending front swap. */
export function resolveLockupReversal(input: {
  readonly reversed: boolean;
  readonly hold: Readonly<Engagement["hold"]>;
  readonly slot: number;
  readonly specialChoice: boolean;
  readonly recordId: number;
  readonly reversible: boolean;
  readonly defenderStyle: number;
  readonly defenderWeightClass: number;
  readonly reversalFrame: number | null | undefined;
  readonly variants: ReadonlyMap<number, ReversalVariantRow>;
  readonly isDerivedReversalSlot?: (baseSlot: number, reversalSlot: number) => boolean;
}): LockupReversalResolution | null {
  if (!input.reversed || !input.reversible || isSpecialGrappleChoice(input.slot, input.specialChoice)) {
    return null;
  }
  const { hold } = input;
  if (hold.defenderOnApron || hold.attackerOnApron) {
    if (hold.defenderOnApron && !hold.attackerOnApron) {
      return { kind: "immediate", owner: "defender", slot: 148 };
    }
    if (hold.attackerOnApron && !hold.defenderOnApron) {
      return { kind: "immediate", owner: "defender", slot: 152 };
    }
    return null;
  }
  if (hold.back && !hold.turnbuckle) {
    const slot = input.defenderWeightClass === GIANT_WEIGHT_CLASS ? 162 : hold.strong ? 85 : 84;
    return { kind: "immediate", owner: "defender", slot };
  }
  const n = reversalVariantOffset(input.slot, input.recordId, input.defenderStyle, input.variants);
  const reversalSlot = input.slot + 1 + n;
  if (input.isDerivedReversalSlot && !input.isDerivedReversalSlot(input.slot, reversalSlot)) {
    return null;
  }
  return {
    kind: "frontSwap",
    owner: "choice",
    slot: reversalSlot,
    swapFrame: effectiveReversalFrame(input.reversalFrame),
  };
}

