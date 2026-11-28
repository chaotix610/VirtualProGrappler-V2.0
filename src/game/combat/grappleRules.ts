/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/grappleRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Engagement } from "./Engagement";
import { BUTTON } from "./input/buttons";
import type { InputWords } from "./input/inputWords";
import type { Wrestler } from "./Wrestler";

/** Semantic categories from REVERSALS §4.2, supplied after reading virtual-pad words. */
export const GRAPPLE_DIRECTION = { NONE: 0, LEFT_RIGHT: 1, UP: 2, DOWN: 3 } as const;
export type GrappleDirection = typeof GRAPPLE_DIRECTION[keyof typeof GRAPPLE_DIRECTION];
export type GrappleButton = typeof BUTTON.A | typeof BUTTON.B | null;
export const DIRECT_CHAIN_SLOTS: ReadonlySet<number> = new Set([45, 50, 55, 60, 70, 81, 85]);
export type LockupHold = Pick<Engagement["hold"], "strong" | "back" | "turnbuckle" |
  "defenderOnApron" | "attackerOnApron" | "specialAtGrab" | "specialRequested">;

/** VPG decision: vertical directions win on diagonals; the virtual pad resolves opposing directions. */
export function grappleDirection(pad: InputWords): GrappleDirection {
  if (pad.down & BUTTON.UP) return GRAPPLE_DIRECTION.UP;
  if (pad.down & BUTTON.DOWN) return GRAPPLE_DIRECTION.DOWN;
  if (pad.down & (BUTTON.LEFT | BUTTON.RIGHT)) return GRAPPLE_DIRECTION.LEFT_RIGHT;
  return GRAPPLE_DIRECTION.NONE;
}

export interface LockupMoveChoice { readonly owner: Wrestler; readonly slot: number; readonly stolen: boolean }
export type LockupPick = { readonly kind: "none" } | { readonly kind: "release" } |
  { readonly kind: "move"; readonly choice: LockupMoveChoice } |
  { readonly kind: "option"; readonly button: number; readonly actorState: number | null; readonly receiverState: number | null };

/** Blueprint §5.3: strength/Special! are captured at grab start; the move reads current input words. */
export function lockupMoveChoice(pair: Engagement, pad: InputWords, defenderCompanion: boolean): LockupMoveChoice | null {
  const buttons = pad.recent & (BUTTON.A | BUTTON.B), hold = pair.hold;
  if (buttons === (BUTTON.A | BUTTON.B) && hold.strong && hold.specialAtGrab && !defenderCompanion &&
      !hold.attackerOnApron && !hold.defenderOnApron) {
    return {owner:pair.receiver,slot:hold.back ? 81 : 70,stolen:true};
  }
  const button = buttons & BUTTON.A ? BUTTON.A : buttons & BUTTON.B ? BUTTON.B : null;
  const direction = grappleDirection(pad);
  let slot = lockupMoveSlot(hold, button, direction);
  if ((slot === 147 || slot === 151) && !pair.actor.moveset?.capabilities.has(slot)) slot--;
  return slot === null ? null : {owner:pair.actor,slot,stolen:false};
}

/** VPG priority: finisher steal, then Run/L/C-Up/C-Right/A/B; R alone breaks off. */
export function lockupPick(pair: Engagement, pad: InputWords, defenderCompanion: boolean): LockupPick {
  if(pad.recent===BUTTON.R)return {kind:"release"};
  if(pair.hold.strong && pair.hold.specialAtGrab && pad.stick.tilted)pair.hold.specialRequested=true;
  const move=lockupMoveChoice(pair,pad,defenderCompanion);
  // UNVERIFIED: apron-lockup-m9-packet §8.4. Apron holds use only the apron pick table and release.
  if (pair.hold.attackerOnApron || pair.hold.defenderOnApron) return move ? {kind:"move",choice:move} : {kind:"none"};
  if(move?.stolen)return {kind:"move",choice:move};
  const choices:Extract<LockupPick,{kind:"option"}>[]=[];
  if(pad.recent&BUTTON.C_DOWN)choices.push({kind:"option",button:BUTTON.C_DOWN,actorState:pair.hold.back?127:11,receiverState:pair.hold.back?128:12});
  if(pad.recent&BUTTON.L && (!pair.hold.back || pair.hold.turnbuckle))choices.push({kind:"option",button:BUTTON.L,actorState:62,receiverState:63});
  if(pad.recent&BUTTON.C_UP)choices.push({kind:"option",button:BUTTON.C_UP,actorState:pair.hold.back?129:null,receiverState:pair.hold.back?130:null});
  // UNVERIFIED: HFSM-BLUEPRINT §5.3: C-Right's mapping to the 208/209 option is untraced.
  if(pad.recent&BUTTON.C_RIGHT)choices.push({kind:"option",button:BUTTON.C_RIGHT,actorState:null,receiverState:null});
  if(choices.length)return choices[0];
  if(move)return {kind:"move",choice:move};
  return {kind:"none"};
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
