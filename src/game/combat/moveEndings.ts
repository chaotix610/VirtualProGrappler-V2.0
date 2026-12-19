/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/moveEndings.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ResolvedMoveset } from "../../data/combat/types";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import type { PairedMove } from "./pairedMoves";
import { endState } from "./reactionRules";
import { STATE } from "./types";

// PK-D7: elevated corner clips whose actor finishes lying on the mat (endCode 20/47)
// or perched on the top turnbuckle (endCode 9, locationCode 4).
const ACTOR_LYING_FILES: ReadonlySet<number> = new Set([
  15598, 15600, 15678, 15606,
  // VPG design: TEST-OF-STRENGTH-SPEC TS-D4. The Salto downs both wrestlers.
  15456,
  // UNVERIFIED: CHAINED-COUNTERS-TB-SPEC CT-D3.
  14897, 14928, 15724,
  // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D6.
  16500,
  // VPG design: RUNNING-GRAPPLE-PROMOTION-SPEC RGP-D8.
  16690, 16715, 16750,
]);
const ELEVATED_ACTOR_PERCH_FILES: ReadonlySet<number> = new Set([15718, 15704]);

export class ContinuationResolutionError extends Error {
  constructor(message:string) {
    super(message);
    this.name="ContinuationResolutionError";
  }
}

export type MoveEnding =
  | {readonly kind:"release";readonly actorState:number;readonly receiverState:number}
  | {readonly kind:"strike";readonly state:35|7;readonly slot:number;readonly receiverState:number}
  | {readonly kind:"counter";readonly slot:number}
  | {readonly kind:"pin";readonly actorState:68;readonly receiverState:69;readonly continuation:AttackMove|null}
  | {readonly kind:"hold";readonly actorState:72|74;readonly receiverState:73|75;readonly continuation:AttackMove}
  | {readonly kind:"lockup";readonly actorState:81;readonly receiverState:82}
  | {readonly kind:"link";readonly slot:number};

/** MOVE-SYSTEM §6.4 / Blueprint §5.5. Record flags describe holds, not a gate on every link. */
export function moveEnding(move:PairedMove,catalog:AttackCatalog):MoveEnding {
  return attackEnding(move.owner.moveset!,move.move,move.actorClip.endCode,move.receiverClip.endCode,catalog);
}

/** The same dispatch from data alone, so loaders can preflight endings before playback. */
export function attackEnding(moveset:ResolvedMoveset,attack:AttackMove,actorEndCode:number,receiverEndCode:number,catalog:AttackCatalog):MoveEnding {
  const {record,slot}=attack,link=record.linkSlot;
  // UNVERIFIED: MOVE-SYSTEM §6.4: the runtime end flag is absent from the exports.
  // Nonzero links follow Blueprint §8 and the supplied automatic-counter recordings.
  if(link) {
    const receiverState=endState(receiverEndCode);
    if([186,188,190].includes(link))return {kind:"strike",state:35,slot:link,receiverState};
    if([192,194,196,198].includes(link))return {kind:"strike",state:7,slot:link,receiverState};
    if(link>=180 && link<=203)return {kind:"counter",slot:link};
    return {kind:"link",slot:link};
  }
  if(record.flags&0x400) {
    const continuationSlot=moveset.slots.get(slot)?.continuationSlot;
    if(!continuationSlot)throw new ContinuationResolutionError(`Hold at slot ${slot} has no allocated continuation`);
    const continuation=availableAttack(moveset,continuationSlot,catalog);
    if(!continuation)throw new ContinuationResolutionError(`Hold continuation ${continuationSlot} is unavailable`);
    return record.flags&0x200
      ? {kind:"hold",actorState:74,receiverState:75,continuation}
      : {kind:"hold",actorState:72,receiverState:73,continuation};
  }
  if(record.endsInPin || Boolean(record.flags&0x200)) {
    const continuationSlot=moveset.slots.get(slot)?.continuationSlot ?? null;
    if(continuationSlot===null || moveset.slots.get(continuationSlot)===null) {
      return {kind:"pin",actorState:68,receiverState:69,continuation:null};
    }
    const continuation=availableAttack(moveset,continuationSlot,catalog);
    if(!continuation)throw new ContinuationResolutionError(`Pin continuation ${continuationSlot} is unavailable`);
    return {kind:"pin",actorState:68,receiverState:69,continuation};
  }
  if(receiverEndCode===6)return {kind:"lockup",actorState:81,receiverState:82};
  // Apron suplexes (146/152) and audited elevated corner moves/reversals finish with
  // the actor lying on the mat or perched on the top turnbuckle.
  if (ELEVATED_ACTOR_PERCH_FILES.has(attack.master.actorFile) && actorEndCode === 9) {
    return { kind: "release", actorState: STATE.TURNBUCKLE_CLIMB, receiverState: endState(receiverEndCode) };
  }
  const actorState = endState(actorEndCode);
  const landsLying = (slot === 146 || slot === 152 || ACTOR_LYING_FILES.has(attack.master.actorFile)) && actorState === 49;
  return { kind: "release", actorState: record.noReturnToStance || landsLying ? actorState : 48, receiverState: endState(receiverEndCode) };
}
