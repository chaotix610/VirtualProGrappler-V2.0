/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/matRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { MoveRecord, Part } from "../../data/combat/types";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog } from "./attackSelection";
import { partIndex } from "./damageRules";
import { BUTTON } from "./input/buttons";
import type { PairPlacement } from "./pairedMoves";
import type { EndPosture } from "./reactionRules";
import type { Wrestler } from "./Wrestler";

export const HOLD_WRENCH_INTERVAL = 31;
export const GROUND_GRAPPLE_RANGE = 100;
export const MAT_MASH_BUTTONS = BUTTON.A | BUTTON.B | BUTTON.L | BUTTON.R;
export const MAT_MASH_INTERVAL = 3;

/** GG-D8: class priors from the ground grapples packet, in game units. */
export function groundClassPlacement(atHead: boolean, posture: EndPosture): PairPlacement {
  const { sitting, faceDown } = posture;
  const yaw = atHead === faceDown ? 180 : 0;
  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D7.
  // UNVERIFIED: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D7.
  const z = sitting
    ? (atHead ? (faceDown ? 110 : 80) : (faceDown ? 100 : 130))
    : atHead ? (faceDown ? 110 : 100) : 140;
  return { translation: { x: 0, y: 0, z }, yaw };
}

/** One mash press per eligible update. Simultaneous buttons are read in A, B, L, R order. */
export function acceptedMashButton(pressed: number, tick: number, lastPress: number): number {
  if (!(pressed & MAT_MASH_BUTTONS) || tick - lastPress < MAT_MASH_INTERVAL) return 0;
  return [BUTTON.A, BUTTON.B, BUTTON.L, BUTTON.R].find(button => Boolean(pressed & button))!;
}

export type RefereeCount = 0 | 1 | 2 | 3;

export interface PinTimerInput {
  readonly pinnerSpirit: number;
  readonly lastDamage: number;
  readonly timesPinnedBefore: number;
  readonly spirit: number;
  readonly health: number;
  readonly avgDamage30s: number;
}

export interface PinTimerState {
  readonly remaining: number;
  readonly lastTick: number;
  readonly lastPress: number;
  readonly acceptedPresses: number;
  readonly updatesAtTwo: number;
}

export interface PinStepInput {
  readonly tick: number;
  readonly pressed: number;
  readonly stickTilted: boolean;
  readonly refereeCount: 0 | 1 | 2;
}

export interface PinStepResult {
  readonly state: PinTimerState;
  readonly kickedOut: boolean;
}

export interface SubmissionTimerInput {
  readonly attackerSpirit: number;
  readonly spirit: number;
  readonly health: number;
  readonly special: boolean;
}

export interface SubmissionTimerState {
  readonly remaining: number;
  readonly lastTick: number;
  readonly lastPress: number;
  readonly acceptedPresses: number;
}

export interface SubmissionStepInput {
  readonly tick: number;
  readonly pressed: number;
}

export interface SubmissionStepResult {
  readonly state: SubmissionTimerState;
  readonly escaped: boolean;
}

export interface TapOutInput {
  readonly recordSubmission: boolean;
  readonly defenderSpirit: number;
  readonly joints: readonly number[];
  readonly partHit: Part;
}

export interface GroundGrappleChoice {
  readonly owner: Wrestler;
  readonly slot: number;
  readonly baseSlot: number;
  readonly reversalSlot: number;
  readonly stolen: boolean;
}

/** MOVE-SYSTEM §9.1: last-hit damage bucket T_last. */
export function pinLastDamageTerm(lastDamage: number): 10 | 15 | 20 | 25 {
  if (!Number.isFinite(lastDamage) || lastDamage < 0) throw new RangeError("Last damage must be nonnegative");
  if (lastDamage <= 15) return 10;
  if (lastDamage <= 30) return 15;
  if (lastDamage <= 45) return 20;
  return 25;
}

/** MOVE-SYSTEM §9.1: retain intermediate fractions, floor once, apply Spirit>=90 cap 87, then floor at 15. */
export function initialPinTimer(input: PinTimerInput): number {
  for (const spirit of [input.pinnerSpirit, input.spirit]) {
    if (!Number.isFinite(spirit) || spirit < 0 || spirit > 100) throw new RangeError("Spirit must be 0..100");
  }
  if (!Number.isFinite(input.health) || input.health < 0 || input.health > 255) {
    throw new RangeError("Health must be 0..255");
  }
  if (!Number.isInteger(input.timesPinnedBefore) || input.timesPinnedBefore < 0) {
    throw new RangeError("timesPinnedBefore must be a nonnegative integer");
  }
  if (!Number.isFinite(input.avgDamage30s) || input.avgDamage30s < 0) {
    throw new RangeError("avgDamage30s must be nonnegative");
  }
  const raw =
    input.pinnerSpirit / 5
    + pinLastDamageTerm(input.lastDamage)
    + 95
    + 2 * input.timesPinnedBefore
    - (input.spirit / 3 + input.health / 2)
    + Math.max(0, input.avgDamage30s - 15);
  let r = Math.floor(raw);
  if (r >= 90 && input.spirit >= 90) r = 87;
  return Math.max(15, r);
}

/** MOVE-SYSTEM §9.2: extra pin timer reduction per accepted mash press by referee count. */
export function pinMashBonus(refereeCount: 0 | 1 | 2, acceptedPresses: number, updatesAtTwo: number): number {
  if (!Number.isInteger(acceptedPresses) || acceptedPresses < 1) {
    throw new RangeError("acceptedPresses must be a positive integer");
  }
  if (!Number.isInteger(updatesAtTwo) || updatesAtTwo < 0) {
    throw new RangeError("updatesAtTwo must be a nonnegative integer");
  }
  if (refereeCount === 0) return acceptedPresses % 2 === 0 ? 1 : 0;
  if (refereeCount === 1) return 1;
  return updatesAtTwo < 16 ? 2 : 3;
}

/** MOVE-SYSTEM §9.2: kicks out strictly below 0 (< 0); tilted stick holds countdown at 0. */
export function stepPinTimer(state: PinTimerState, input: PinStepInput): PinStepResult {
  if (!Number.isInteger(input.tick) || input.tick < 0 || input.tick < state.lastTick) {
    throw new RangeError("Pin timer ticks must be nondecreasing integers");
  }
  if (input.tick === state.lastTick) return { state, kickedOut: false };
  const atTwoBefore = input.refereeCount === 2 ? state.updatesAtTwo : 0;
  let lastPress = state.lastPress;
  let acceptedPresses = state.acceptedPresses;
  let extra = 0;
  if (acceptedMashButton(input.pressed,input.tick,lastPress)) {
    lastPress = input.tick;
    acceptedPresses++;
    extra = pinMashBonus(input.refereeCount, acceptedPresses, atTwoBefore);
  }
  const updatesAtTwo = input.refereeCount === 2 ? atTwoBefore + 1 : 0;
  let next = state.remaining - 1 - extra;
  if (input.stickTilted) next = Math.max(0, next);
  const kickedOut = next < 0;
  return {
    state: Object.freeze({
      remaining: kickedOut ? -1 : next,
      lastTick: input.tick,
      lastPress,
      acceptedPresses,
      updatesAtTwo,
    }),
    kickedOut,
  };
}

/** DAMAGE-SYSTEM §7 & HFSM-BLUEPRINT §7.1 type 3: retain intermediate fractions, floor once, clamp >= 0 (60 in Special!). */
export function initialSubmissionEscapeTimer(input: SubmissionTimerInput): number {
  for (const spirit of [input.attackerSpirit, input.spirit]) {
    if (!Number.isFinite(spirit) || spirit < 0 || spirit > 100) throw new RangeError("Spirit must be 0..100");
  }
  if (!Number.isFinite(input.health) || input.health < 0 || input.health > 255) {
    throw new RangeError("Health must be 0..255");
  }
  if (input.special) return 60;
  const raw = (300 + input.attackerSpirit / 2 - input.spirit / 4 - input.health) / 2;
  return Math.max(0, Math.floor(raw));
}

/** DAMAGE-SYSTEM §7: -1 per update, -1 on every 4th accepted press (>=3 updates apart); escapes strictly below 0 (< 0). */
export function stepSubmissionTimer(state: SubmissionTimerState, input: SubmissionStepInput): SubmissionStepResult {
  if (!Number.isInteger(input.tick) || input.tick < 0 || input.tick < state.lastTick) {
    throw new RangeError("Submission timer ticks must be nondecreasing integers");
  }
  if (input.tick === state.lastTick) return { state, escaped: false };
  let lastPress = state.lastPress;
  let acceptedPresses = state.acceptedPresses;
  let extra = 0;
  if (acceptedMashButton(input.pressed,input.tick,lastPress)) {
    lastPress = input.tick;
    acceptedPresses++;
    if (acceptedPresses % 4 === 0) extra = 1;
  }
  const next = state.remaining - 1 - extra;
  const escaped = next < 0;
  return {
    state: Object.freeze({
      remaining: escaped ? -1 : next,
      lastTick: input.tick,
      lastPress,
      acceptedPresses,
    }),
    escaped,
  };
}

/** DAMAGE-SYSTEM §7: at a 31-update wrench, submission-flagged records tap out at Spirit <= 90 and targeted joint === 0. */
export function shouldTapOut(input: TapOutInput): boolean {
  if (input.joints.length !== 5) throw new RangeError("Expected five joint pools");
  if (!Number.isFinite(input.defenderSpirit) || input.defenderSpirit < 0 || input.defenderSpirit > 100) {
    throw new RangeError("Spirit must be 0..100");
  }
  if (!input.recordSubmission || input.defenderSpirit > 90) return false;
  return input.joints[partIndex(input.partHit)] <= 0;
}

/** MOVE-SYSTEM §9.2: pins break on ring-rope contact when the rule is on, unless flagged ignores_the_ropes. */
export function canRopeBreakPin(record: Pick<MoveRecord, "ignoresTheRopes"> | null): boolean {
  return !record?.ignoresTheRopes;
}

/** DAMAGE-SYSTEM §7: submissions break on ring-rope contact when rope_break_applies and not ignores_the_ropes. */
export function canRopeBreakSubmission(record: Pick<MoveRecord, "ropeBreakApplies" | "ignoresTheRopes">): boolean {
  return record.ropeBreakApplies && !record.ignoresTheRopes;
}

/** REVERSALS §7.1: 236..250 (even) by posture (lying vs sitting, face up vs face down) and end (head vs feet). */
export function groundGrappleBaseSlot(atHead: boolean, sitting: boolean, faceDown: boolean): number {
  return 236 + (sitting ? 8 : 0) + (atHead ? 0 : 4) + (faceDown ? 2 : 0);
}

/** HFSM-BLUEPRINT §6.4: 155..158 replace 236..242 in Special! when the opponent is not sitting. */
export function groundGrappleSpecialSlot(atHead: boolean, faceDown: boolean): number {
  return 155 + (atHead ? 0 : 2) + (faceDown ? 1 : 0);
}

/**
 * HFSM-BLUEPRINT §6.4 & REVERSALS §7.1:
 * Resolves regular ground slot (236..250), own Special! replacement (155..158), or A+B opponent Special! steal.
 * A won ground reversal always plays the posture's regular fixed reversal (baseSlot + 1) from the defender's moveset.
 */
export function chooseGroundGrapple(input: {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly atHead: boolean;
  readonly sitting: boolean;
  readonly faceDown: boolean;
  readonly actorSpecial: boolean;
  readonly stealRequested: boolean;
  readonly receiverCompanion: boolean;
  readonly catalog: AttackCatalog;
}): GroundGrappleChoice {
  const baseSlot = groundGrappleBaseSlot(input.atHead, input.sitting, input.faceDown);
  const reversalSlot = baseSlot + 1;
  if (!input.sitting && input.actorSpecial) {
    const specialSlot = groundGrappleSpecialSlot(input.atHead, input.faceDown);
    if (input.stealRequested) {
      if (
        !input.receiverCompanion
        && input.receiver.moveset?.capabilities.has(specialSlot)
        && availableAttack(input.receiver.moveset, specialSlot, input.catalog)
      ) {
        return { owner: input.receiver, slot: specialSlot, baseSlot, reversalSlot, stolen: true };
      }
      return { owner: input.actor, slot: baseSlot, baseSlot, reversalSlot, stolen: false };
    }
    if (
      input.actor.moveset?.capabilities.has(specialSlot)
      && availableAttack(input.actor.moveset, specialSlot, input.catalog)
    ) {
      return { owner: input.actor, slot: specialSlot, baseSlot, reversalSlot, stolen: false };
    }
  }
  return { owner: input.actor, slot: baseSlot, baseSlot, reversalSlot, stolen: false };
}

