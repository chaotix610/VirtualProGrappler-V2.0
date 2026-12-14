/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/grappleRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Engagement } from "./Engagement";
import { bothOnFloor } from "./frontLockup";
import { BUTTON } from "./input/buttons";
import type { InputWords } from "./input/inputWords";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

/** Semantic categories from REVERSALS §4.2, supplied after reading virtual-pad words. */
export const GRAPPLE_DIRECTION = { NONE: 0, LEFT_RIGHT: 1, UP: 2, DOWN: 3 } as const;
export type GrappleDirection = typeof GRAPPLE_DIRECTION[keyof typeof GRAPPLE_DIRECTION];
export type GrappleButton = typeof BUTTON.A | typeof BUTTON.B | null;
export const DIRECT_CHAIN_SLOTS: ReadonlySet<number> = new Set([45, 50, 55, 60, 70, 81, 85]);
export type LockupHold = Pick<Engagement["hold"], "strong" | "back" | "turnbuckle" |
  "defenderOnApron" | "attackerOnApron" | "specialAtGrab" | "specialRequested">;

interface LockupOptionContext {
  readonly hasCornerAnchor: boolean;
  readonly hasRopeAnchor?: boolean;
  readonly ropeThrowAvailable?: boolean;
  readonly floor?: boolean;
  readonly spinFits?: boolean;
}

/** BH-D2: only lock-up options with an implemented route can be picked. */
export function lockupOptionAvailable(hold: LockupHold, button: number, context: LockupOptionContext): boolean {
  // VPG design: LOCKUP-SPINS-SPEC SP-D2/SP-D3/SP-D6.
  if (button === BUTTON.C_LEFT) return !hold.turnbuckle && !hold.attackerOnApron && !hold.defenderOnApron
    && context.spinFits !== false;
  if (hold.back || hold.attackerOnApron || hold.defenderOnApron) return false;
  if (hold.turnbuckle) return button === BUTTON.C_DOWN && !context.floor && Boolean(context.hasCornerAnchor || context.hasRopeAnchor);
  if (button === BUTTON.C_UP) return Boolean(context.ropeThrowAvailable);
  // VPG design: TEST-OF-STRENGTH-SPEC TS-D1.
  return button === BUTTON.C_DOWN || button === BUTTON.C_RIGHT || (button === BUTTON.L && !context.floor);
}

/** VPG decision: vertical directions win on diagonals; the virtual pad resolves opposing directions. */
export function grappleDirection(pad: InputWords): GrappleDirection {
  return grappleDirectionOf(pad.down);
}

/** The same mapping for a raw down word (pure projections and CPU certificates). */
export function grappleDirectionOf(down: number): GrappleDirection {
  if (down & BUTTON.UP) return GRAPPLE_DIRECTION.UP;
  if (down & BUTTON.DOWN) return GRAPPLE_DIRECTION.DOWN;
  if (down & (BUTTON.LEFT | BUTTON.RIGHT)) return GRAPPLE_DIRECTION.LEFT_RIGHT;
  return GRAPPLE_DIRECTION.NONE;
}

export interface LockupMoveChoice { readonly owner: Wrestler; readonly slot: number; readonly stolen: boolean }
export type LockupPick = { readonly kind: "none" } | { readonly kind: "release" } |
  { readonly kind: "move"; readonly choice: LockupMoveChoice } |
  { readonly kind: "option"; readonly button: number; readonly actorState: number | null; readonly receiverState: number | null };

/** Blueprint §5.3: strength/Special! are captured at grab start; the move reads current input words. */
export function lockupMoveChoice(pair: Engagement, pad: InputWords, defenderCompanion: boolean): LockupMoveChoice | null {
  const move = projectLockupMove(pair.hold, pad.recent, pad.down, defenderCompanion, pair.actor.moveset?.capabilities ?? null);
  return move && {owner:move.owner === "receiver" ? pair.receiver : pair.actor,slot:move.slot,stolen:move.stolen};
}

/** VPG priority: finisher steal, then Run/L/C-Up/C-Right/C-Left/A/B; R alone breaks off. */
export function lockupPick(pair: Engagement, pad: InputWords, defenderCompanion: boolean, ropeThrowAvailable = false,
  spinFits?: boolean): LockupPick {
  const projection = projectLockupPick({
    hold: pair.hold, hasCornerAnchor: pair.corner !== null, recent: pad.recent, down: pad.down, tilted: pad.stick.tilted,
    hasRopeAnchor: pair.ropeLeanSide !== null,
    defenderCompanion, ropeThrowAvailable, spinFits, floor: bothOnFloor(pair.actor, pair.receiver),
    actorCapabilities: pair.actor.moveset?.capabilities ?? null,
  });
  // The live pick latches the Special! request; the projection itself never mutates.
  if (projection.specialRequested && !pair.hold.specialRequested) pair.hold.specialRequested = true;
  if (projection.kind === "move") {
    return {kind:"move",choice:{owner:projection.owner === "receiver" ? pair.receiver : pair.actor,slot:projection.slot,stolen:projection.stolen}};
  }
  if (projection.kind === "option") {
    return {kind:"option",button:projection.button,actorState:projection.actorState,receiverState:projection.receiverState};
  }
  return {kind:projection.kind};
}

/** A move resolved by the lock-up table, with its owner named by role. */
export interface LockupMoveProjection {
  readonly owner: "actor" | "receiver";
  readonly slot: number;
  readonly stolen: boolean;
}

/** Plain inputs of a lock-up pick: no engagement, wrestler or input-history reference. */
export interface LockupPickInput extends LockupOptionContext {
  readonly hold: LockupHold;
  readonly recent: number;
  readonly down: number;
  readonly tilted: boolean;
  readonly defenderCompanion: boolean;
  /** The actor's assigned capability slots (147/151 apron Special! fallback). */
  readonly actorCapabilities: ReadonlySet<number> | null;
}

/**
 * CPU-SPEC M10-03: the result `lockupPick` would produce, without latching the
 * Special! request. `specialRequested` reports the request the live pick
 * would hold after this word, so certificates can follow the same branch.
 */
export type LockupPickProjection =
  & ({ readonly kind: "none" } | { readonly kind: "release" }
    | ({ readonly kind: "move" } & LockupMoveProjection)
    | { readonly kind: "option"; readonly button: number; readonly actorState: number | null; readonly receiverState: number | null })
  & { readonly specialRequested: boolean };

/** Pure lock-up move table resolution shared by the live chooser and projections. */
export function projectLockupMove(hold: LockupHold, recent: number, down: number, defenderCompanion: boolean,
  actorCapabilities: ReadonlySet<number> | null): LockupMoveProjection | null {
  const buttons = recent & (BUTTON.A | BUTTON.B);
  if (buttons === (BUTTON.A | BUTTON.B) && hold.strong && hold.specialAtGrab && !defenderCompanion &&
      !hold.attackerOnApron && !hold.defenderOnApron) {
    return {owner:"receiver",slot:hold.back ? 81 : 70,stolen:true};
  }
  const button = buttons & BUTTON.A ? BUTTON.A : buttons & BUTTON.B ? BUTTON.B : null;
  let slot = lockupMoveSlot(hold, button, grappleDirectionOf(down));
  if ((slot === 147 || slot === 151) && !actorCapabilities?.has(slot)) slot--;
  return slot === null ? null : {owner:"actor",slot,stolen:false};
}

/** Pure, non-mutating projection of `lockupPick` (same priority and tables). */
export function projectLockupPick(input: LockupPickInput): LockupPickProjection {
  const { recent } = input;
  if (recent === BUTTON.R) return {kind:"release",specialRequested:input.hold.specialRequested};
  const specialRequested = input.hold.specialRequested || (input.hold.strong && input.hold.specialAtGrab && input.tilted);
  const hold: LockupHold = {...input.hold, specialRequested};
  const move = projectLockupMove(hold, recent, input.down, input.defenderCompanion, input.actorCapabilities);
  // UNVERIFIED: apron-lockup-m9-packet §8.4. Apron holds use only the apron pick table and release.
  if (hold.attackerOnApron || hold.defenderOnApron) return move ? {kind:"move",...move,specialRequested} : {kind:"none",specialRequested};
  if (move?.stolen) return {kind:"move",...move,specialRequested};
  if ((recent & BUTTON.C_DOWN) && lockupOptionAvailable(hold, BUTTON.C_DOWN, input)) {
    return {kind:"option",button:BUTTON.C_DOWN,actorState:11,receiverState:12,specialRequested};
  }
  if ((recent & BUTTON.L) && lockupOptionAvailable(hold, BUTTON.L, input)) {
    return {kind:"option",button:BUTTON.L,actorState:62,receiverState:63,specialRequested};
  }
  if ((recent & BUTTON.C_UP) && lockupOptionAvailable(hold, BUTTON.C_UP, input)) {
    return {kind:"option",button:BUTTON.C_UP,actorState:81,receiverState:82,specialRequested};
  }
  // VPG design: TEST-OF-STRENGTH-SPEC TS-D1.
  if ((recent & BUTTON.C_RIGHT) && lockupOptionAvailable(hold, BUTTON.C_RIGHT, input)) {
    return {kind:"option",button:BUTTON.C_RIGHT,actorState:STATE.STRENGTH_ENTRY_ACTOR,
      receiverState:STATE.STRENGTH_ENTRY_RECEIVER,specialRequested};
  }
  // VPG design: LOCKUP-SPINS-SPEC SP-D2/SP-D3.
  if ((recent & BUTTON.C_LEFT) && lockupOptionAvailable(hold, BUTTON.C_LEFT, input)) {
    return {kind:"option",button:BUTTON.C_LEFT,actorState:STATE.LOCKUP_SPIN_ACTOR,
      receiverState:STATE.LOCKUP_SPIN_RECEIVER,specialRequested};
  }
  if (move) return {kind:"move",...move,specialRequested};
  return {kind:"none",specialRequested};
}

const WEAK_GRAB = Object.freeze({ length: 22, begin: 13, end: 14 });
const STRONG_GRAB = Object.freeze({ length: 34, begin: 20, end: 21 });
// UNVERIFIED: apron-lockup-m9-packet §8.4, windows from maximum authored hand reach.
const WEAK_APRON_GRAB = Object.freeze({ length: 26, begin: 8, end: 10 });
const STRONG_APRON_GRAB = Object.freeze({ length: 34, begin: 17, end: 19 });

/** Blueprint §5.2 / REVERSALS §4.1: grab clocks, independent of an untraced clip selector. */
export function grabTiming(strong: boolean, apron = false): Readonly<{ length: number; begin: number; end: number }> {
  if (apron) return strong ? STRONG_APRON_GRAB : WEAK_APRON_GRAB;
  return strong ? STRONG_GRAB : WEAK_GRAB;
}

export function inGrabWindow(strong: boolean, frame: number, apron = false): boolean {
  const timing = grabTiming(strong, apron);
  return frame >= timing.begin && frame <= timing.end;
}

/** Blueprint §5.3: defender Special! takes precedence over weak/strong hold duration. */
export function lockupPickDuration(strong: boolean, defenderSpecial: boolean): number {
  return defenderSpecial ? 90 : strong ? 210 : 150;
}

/** Raw numeric table pick (REVERSALS §4.2); the caller resolves owner, availability and substitutions. */
export function lockupMoveSlot(hold: LockupHold, button: GrappleButton, direction: GrappleDirection): number | null {
  const special = hold.strong && hold.specialAtGrab && hold.specialRequested;
  if (!special && button === null) return null;
  if (hold.defenderOnApron) return special ? 147 : hold.strong ? 146 : 145;
  if (hold.attackerOnApron) return special ? 151 : hold.strong ? 150 : 149;
  const isB = button === BUTTON.B;
  if (hold.turnbuckle) {
    if (hold.back) return special ? 138 : 130 + (hold.strong ? 4 : 0) + (isB ? 2 : 0);
    return special ? 128 : 108 + (hold.strong ? 10 : 0) + (isB ? 5 : 0);
  }
  if (hold.back) return special ? 81 : (hold.strong ? 77 : 73) + (isB ? 2 : 0) + Number(direction !== 0);
  if (special) return 70;
  const base = hold.strong ? (isB ? 45 : 25) : (isB ? 5 : 1);
  return base + direction * (!hold.strong && !isB ? 1 : 5);
}
