import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import type { PairedMove } from "./pairedMoves";
import { endState } from "./reactionRules";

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
  const {record,slot}=move.move,link=record.linkSlot;
  // UNVERIFIED: MOVE-SYSTEM §6.4: the runtime end flag is absent from the exports.
  // Nonzero links follow Blueprint §8 and the supplied automatic-counter recordings.
  if(link) {
    const receiverState=endState(move.receiverClip.endCode);
    if([186,188,190].includes(link))return {kind:"strike",state:35,slot:link,receiverState};
    if([192,194,196,198].includes(link))return {kind:"strike",state:7,slot:link,receiverState};
    if(link>=180 && link<=203)return {kind:"counter",slot:link};
    return {kind:"link",slot:link};
  }
  if(record.flags&0x400) {
    const continuationSlot=move.owner.moveset?.slots.get(slot)?.continuationSlot;
    if(!continuationSlot)throw new Error(`Hold at slot ${slot} has no allocated continuation`);
    const continuation=availableAttack(move.owner.moveset!,continuationSlot,catalog);
    if(!continuation)throw new Error(`Hold continuation ${continuationSlot} is unavailable`);
    return record.flags&0x200
      ? {kind:"hold",actorState:74,receiverState:75,continuation}
      : {kind:"hold",actorState:72,receiverState:73,continuation};
  }
  if(record.endsInPin || Boolean(record.flags&0x200)) {
    const continuationSlot=move.owner.moveset?.slots.get(slot)?.continuationSlot ?? null;
    if(continuationSlot===null || move.owner.moveset?.slots.get(continuationSlot)===null) {
      return {kind:"pin",actorState:68,receiverState:69,continuation:null};
    }
    const continuation=availableAttack(move.owner.moveset!,continuationSlot,catalog);
    if(!continuation)throw new Error(`Pin continuation ${continuationSlot} is unavailable`);
    return {kind:"pin",actorState:68,receiverState:69,continuation};
  }
  if(move.receiverClip.endCode===6)return {kind:"lockup",actorState:81,receiverState:82};
  return {kind:"release",actorState:record.noReturnToStance?endState(move.actorClip.endCode):48,receiverState:endState(move.receiverClip.endCode)};
}
