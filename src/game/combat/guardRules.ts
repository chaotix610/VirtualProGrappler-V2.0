/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/guardRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { HIT } from "./reactionRules";

export interface GuardStrike {
  readonly state: number;
  readonly slot: number;
  readonly flags: number;
  readonly behind: boolean;
}
export interface GuardDefender {
  readonly age: number;
  readonly companion: boolean;
  readonly special: boolean;
  readonly spirit: number;
  readonly location: number;
}
export type GuardAnswer =
  | {readonly kind:"hit"}
  | {readonly kind:"block";readonly state:77}
  | {readonly kind:"counter";readonly actorState:100;readonly receiverState:101;readonly slot:number;readonly owner:"attacker"|"defender"}
  | {readonly kind:"catch";readonly actorState:105;readonly receiverState:106;readonly immediateSlot:185|null}
  | {readonly kind:"evade";readonly state:144};

/** REVERSALS §§5–6: ordinary standing/running strikes supported by milestone 4. */
export function guardAnswer(strike: GuardStrike, guard: GuardDefender): GuardAnswer {
  if(!Number.isInteger(guard.age) || guard.age<0)throw new RangeError("Invalid guard age");
  if(![7,34,35,36,37].includes(strike.state))throw new Error("This guard chooser requires an ordinary milestone-4 strike");
  if(strike.behind)return {kind:"hit"};
  const fresh=!guard.companion && guard.age<3 && ![36,37].includes(strike.state);
  if(fresh) {
    if(strike.flags&HIT.NO_COUNT)return {kind:"evade",state:144};
  }
  if(fresh && !(guard.location&8) && !(strike.state===7 && strike.slot===204)) {
    if(strike.slot===174 || strike.slot===175)return {kind:"catch",actorState:105,receiverState:106,immediateSlot:guard.special?185:null};
    if(strike.slot===172 || strike.slot===173)return {kind:"counter",actorState:100,receiverState:101,slot:guard.special && guard.spirit===100?181:180,owner:"defender"};
    if([186,188,190,192,194,196,198,200,202].includes(strike.slot))return {kind:"counter",actorState:100,receiverState:101,slot:strike.slot+1,owner:"attacker"};
    throw new Error(`Counter selector is not specified for ordinary strike slot ${strike.slot}`);
  }
  if(strike.flags&HIT.NO_COUNT)return {kind:"hit"};
  return {kind:"block",state:77};
}

/** The shared, identified guard/blocked clips; injured sets override style. */
export function guardFile(style: number, heldLimb: number|null, limbStamina: number, blocking: boolean): number {
  if(!Number.isInteger(style) || style<0 || style>6 || heldLimb!==null && (!Number.isInteger(heldLimb) || heldLimb<0 || heldLimb>3))throw new RangeError("Invalid guard style/held limb");
  const base=blocking?11870:11863;
  return heldLimb!==null && limbStamina<15 ? base+2+heldLimb : base+Number(style>=1 && style<=3);
}

export function guardCanRelease(age: number): boolean {return age>=5;}
export function kickCatchLimit(kickerSpecial: boolean): number {return kickerSpecial?30:90;}
