/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/pairedMoves.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { AnimationPlayer } from "./animation";
import type { MoveRecord } from "../../data/combat/types";
import type { AnimationClip, ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import type { CarryPlan } from "./carries";
import type { Engagement, EngagementKind, MotionUpdate } from "./Engagement";
import { rotate } from "./geometry";
import type { Vec3 } from "./geometry";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { attackEnding, moveEnding } from "./moveEndings";
import type { MoveEnding } from "./moveEndings";
import type { Wrestler } from "./Wrestler";

export interface PairPlacement { readonly translation:Vec3; readonly yaw:number }
export interface StandingPairEntry {
  readonly position: Vec3;
  readonly yaw: number;
  readonly anchored: boolean;
}

export function pairedReceiverTransform(position:Vec3,yaw:number,placement:PairPlacement):{position:Vec3;yaw:number} {
  const offset=rotate(placement.translation,yaw);
  return {
    position:{x:position.x+offset.x,y:position.y+offset.y,z:position.z+offset.z},
    yaw:yaw+placement.yaw,
  };
}

/** Ordinary moves finish on the penultimate update. Cross-rope moves use the terminal sample. */
export function pairedClipComplete(player:AnimationPlayer,crossRope=false):boolean {
  return crossRope ? player.done : player.clip.length-player.frame<2;
}

export interface PendingMoveSwap {
  readonly swapFrame:number;
  readonly activate:()=>Engagement;
}
export interface PairedMove {
  readonly owner:Wrestler;
  readonly move:AttackMove;
  readonly actor:Wrestler;
  readonly receiver:Wrestler;
  readonly actorClip:AnimationClip;
  readonly receiverClip:AnimationClip;
  readonly swap:PendingMoveSwap|null;
  readonly crossRope?:boolean;
  readonly anchored?:boolean;
  readonly blendEntry?:boolean;
  readonly effectRecord?:MoveRecord;
  /** HANDLING-STATES-SPEC §4: the carry loop and finish that follow an un-reversed lift. */
  readonly continuation?:CarryPlan;
  readonly lastTick:[number,number];
  readonly complete:[boolean,boolean];
  frame:number;
  finished:boolean;
  endingBlocked?:boolean;
  /** HANDLING-STATES-SPEC HS-D11: set once the carried move's effects are applied. */
  effectsApplied?:boolean;
}
export interface PairedMoveOptions {
  readonly catalog:AttackCatalog;
  readonly clips:ClipLibrary;
  readonly placement:(receiverFile:number)=>PairPlacement;
  /** Called once at move completion, unlike the strike's receiver-turn damage hook. */
  readonly damage:(move:PairedMove,match:Match)=>void;
  readonly receiverEnd:(move:PairedMove,next:number,match:Match)=>void;
  /** Validate destination/resources before effects; the returned operation owns the atomic handoff. */
  readonly prepareEnd:(move:PairedMove,end:MoveEnding,match:Match)=>(()=>void)|null;
  /** Route-local location-code override (e.g. PK-D7 mat-standing 15602/15616). */
  readonly locationCode?:(clip:AnimationClip)=>number;
  /** Horizontally re-base the reversing actor's world pelvis before placing receiver (PK-D5 User A4). */
  readonly rebaseActorRoot?:(actorFile:number)=>boolean;
  /** HANDLING-STATES-SPEC §4: hands a finished lift to the carry; required for a move with a continuation. */
  readonly continueCarry?:(move:PairedMove,match:Match)=>void;
  readonly afterUpdate:MotionUpdate;
}

/** Blueprint §§2,5.4: each half advances in its own turn; completion is atomic. */
export class PairedMoves {
  private readonly active=new WeakMap<Wrestler,PairedMove>();
  private readonly processedAt=new WeakMap<Wrestler,number>();
  constructor(private readonly options:PairedMoveOptions) {}

  hasUpdated(w:Wrestler,tick:number):boolean {return this.processedAt.get(w)===tick;}

  start(owner:Wrestler,slot:number,actor:Wrestler,receiver:Wrestler,match:Match,actorState:number,receiverState:number,existing?:Engagement,kind:EngagementKind="counter"):Engagement {
    return this.prepare(owner,slot,actor,receiver,match,actorState,receiverState,existing,kind)();
  }

  prepare(
    owner:Wrestler,
    selection:number|AttackMove,
    actor:Wrestler,
    receiver:Wrestler,
    match:Match,
    actorState:number,
    receiverState:number,
    existing?:Engagement,
    kind:EngagementKind="counter",
    swap:PendingMoveSwap|null=null,
    continuation?:CarryPlan,
    placementOverride?:PairPlacement,
    entry?:StandingPairEntry,
    effectRecord?:MoveRecord,
  ):()=>Engagement {
    if(!owner.moveset || !actor.body || !receiver.body)throw new Error("Paired moves require a moveset and two bodies");
    for(const w of [owner,actor,receiver])if(match.wrestlers[w.index]!==w)throw new Error("Move members belong to another match");
    if(actor===receiver || !match.states.get(actorState).paired || !match.states.get(receiverState).paired)throw new Error("Paired moves require distinct members and paired states");
    if(existing && (!match.engagements.includes(existing) || ![existing.a,existing.b].includes(actor) || ![existing.a,existing.b].includes(receiver)))throw new Error("Cannot reuse another engagement");
    if((actor.engagement && actor.engagement!==existing) || (receiver.engagement && receiver.engagement!==existing))throw new Error("Release the previous engagement first");
    if(swap && (!Number.isInteger(swap.swapFrame) || swap.swapFrame<1))throw new RangeError("Reversal swap frame must be >= 1");
    if(continuation && (swap || !this.options.continueCarry))throw new Error("A carry continuation needs an un-reversed move and a carry hook");
    const move=typeof selection==="number"?availableAttack(owner.moveset,selection,this.options.catalog):selection;
    if(!move)throw new Error(`Counter slot ${selection} is unavailable`);
    const {slot}=move;
    const actorClip=this.options.clips.get(move.master.actorFile),receiverClip=this.options.clips.get(move.master.receiverFile);
    // VPG design: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D7.
    const placement=placementOverride ?? this.options.placement(move.master.receiverFile);
    if(![placement.translation.x,placement.translation.y,placement.translation.z,placement.yaw].every(Number.isFinite))throw new Error("Invalid paired placement");
    let started=false;
    return ()=>{
      if(started)throw new Error("A prepared paired move can only start once");
      started=true;
      const crossRope=slot>=145 && slot<=152 && (actor.body!.loc.bits|receiver.body!.loc.bits)===(LOCATION.RING|LOCATION.APRON);
      const anchored=Boolean(entry?.anchored || existing?.hold.turnbuckle || existing?.hold.attackerOnApron || existing?.hold.defenderOnApron);
      // VPG design: TEST-OF-STRENGTH-SPEC TS-D4; KICK-CATCH-SPEC KC-D10 (follow-ups out of 105/106).
      const blendEntry=Boolean(entry) || existing?.kind==="testOfStrength"
        || (existing?.kind==="counter" && (actor.state===105 || actor.state===106));
      const instance:PairedMove={owner,move,actor,receiver,actorClip,receiverClip,swap,crossRope,anchored,blendEntry,
        ...(continuation ? {continuation} : {}),...(effectRecord ? {effectRecord} : {}),
        lastTick:[-1,-1],complete:[false,false],frame:0,finished:false};
      instance.lastTick[0]=this.processedAt.get(actor)??-1;
      instance.lastTick[1]=this.processedAt.get(receiver)??-1;
      // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D2.
      const ease = entry && [actor, receiver].map(member => member.body!.preparePoseStepLimit(20));
      if(entry) {
        instance.lastTick.fill(match.tick);
        Object.assign(actor.body!.position, entry.position);
        actor.body!.yaw=entry.yaw;
      }
      // PK-D5 (User A4): horizontally re-base reversing defender pelvis before placing attacker.
      if(existing && actor.body!.animation && this.options.rebaseActorRoot?.(actorClip.file)) {
        const preSwapPelvis=actor.body!.pelvis;
        const incomingFirst=rotate(actorClip.frames[0][0],actor.body!.yaw);
        actor.body!.position.x=preSwapPelvis.x-incomingFirst.x;
        actor.body!.position.z=preSwapPelvis.z-incomingFirst.z;
        actor.body!.previousPosition={...actor.body!.position};
      }
      const placed=pairedReceiverTransform(actor.body!.position,actor.body!.yaw,placement);
      const actorWasSame=actor.state===actorState,receiverWasSame=receiver.state===receiverState;
      this.active.set(actor,instance);this.active.set(receiver,instance);
      receiver.body!.position.x=placed.position.x;
      if(!crossRope)receiver.body!.position.y=placed.position.y;
      receiver.body!.position.z=placed.position.z;
      receiver.body!.yaw=placed.yaw;
      const pair=match.pair(kind,actor,actorState,receiver,receiverState,existing);
      pair.move=instance;
      if(actorWasSame)this.enter(actor);if(receiverWasSame)this.enter(receiver);
      if(ease) {
        for(const member of [actor, receiver]) {
          member.body!.previousPosition={...member.body!.position};
          member.body!.previousYaw=member.body!.yaw;
        }
        for(const apply of ease)apply();
      }
      return pair;
    };
  }

  enter(w:Wrestler):void {
    const move=this.instance(w),clip=w===move.actor?move.actorClip:move.receiverClip;
    w.body!.animation=new AnimationPlayer(clip,false,true);w.frame=0;
    if(!move.blendEntry)w.body!.commitPose(true);
  }

  update(w:Wrestler,match:Match):void {
    const move=this.instance(w),index=w===move.actor?0:1;
    if(move.finished || move.lastTick[index]===match.tick)return;
    move.lastTick[index]=match.tick;
    this.processedAt.set(w,match.tick);
    const b=w.body!;
    b.previousPosition={...b.position};b.previousYaw=b.yaw;
    if(!move.complete[index]) {
      const animation=b.animation!;
      const delta=rotate(animation.advance(),b.yaw);
      b.position.x+=delta.x;b.position.z+=delta.z;w.frame=animation.frame;
      if(index===0 && move.swap && w.frame>=move.swap.swapFrame) {
        const pair=w.engagement;
        if(!pair || pair!==move.receiver.engagement || pair.move!==move)throw new Error("Paired move ownership changed during playback");
        move.finished=true;
        const swapped=move.swap.activate();
        swapped.reversal.frontPending=false;
        swapped.reversal.swapDone=true;
        swapped.hold.swapped=!swapped.hold.swapped;
        this.options.afterUpdate(w,match,"sides");
        return;
      }
      if(pairedClipComplete(animation,move.crossRope)) {
        move.complete[index]=true;
      }
    }
    move.frame=Math.min(move.actor.frame,move.receiver.frame);
    this.options.afterUpdate(w,match,move.crossRope || move.anchored || move.endingBlocked ? "sides" : "shared");
    if(move.complete[0] && move.complete[1] && move.lastTick.every(tick=>tick===match.tick)
      && (!move.crossRope || index===1))this.finish(move,match);
  }

  instance(w:Wrestler):PairedMove {
    const move=this.active.get(w);if(!move)throw new Error("No active paired move");return move;
  }

  /**
   * HANDLING-STATES-SPEC §5, HS-D10/HS-D11: end a carried move once, after its arrival finish, through the
   * ordinary paired-move route with the finish clips' turns and the carry's end codes.
   * Returns false when the destination is not ready; nothing has changed then.
   */
  completeCarry(move:PairedMove,clips:readonly [AnimationClip,AnimationClip],endCodes:{readonly actor:number;readonly receiver:number},match:Match):boolean {
    const pair=move.actor.engagement;
    if(!move.continuation || !move.finished)throw new Error("Only a handed-over carry can complete");
    if(move.effectsApplied)throw new Error("Carry effects were already applied");
    if(!pair || pair!==move.receiver.engagement || pair.move)throw new Error("Carry ownership changed during playback");
    const end=attackEnding(move.owner.moveset!,move.move,endCodes.actor,endCodes.receiver,this.options.catalog);
    const transition=this.options.prepareEnd(move,end,match);
    if(!transition)return false;
    move.effectsApplied=true;
    this.applyEnding(move.actor,clips[0],endCodes.actor);
    this.applyEnding(move.receiver,clips[1],endCodes.receiver);
    this.options.damage(move,match);
    if(end.kind==="release" || end.kind==="strike")this.options.receiverEnd(move,end.receiverState,match);
    if(move.actor.engagement!==pair || move.receiver.engagement!==pair)throw new Error("Move effect hooks must preserve engagement ownership");
    transition();
    if(move.actor.engagement===pair)throw new Error("Carry completion must release the pair");
    return true;
  }

  private finish(move:PairedMove,match:Match):void {
    const pair=move.actor.engagement;
    if(!pair || pair!==move.receiver.engagement || pair.move!==move)throw new Error("Paired move ownership changed during playback");
    if(move.continuation) {
      // HANDLING-STATES-SPEC §4: the lift applies no ending or effects; the carry keeps this instance.
      move.finished=true;
      this.options.continueCarry!(move,match);
      if(move.actor.engagement===pair && pair.move===move)throw new Error("Carry handoff must replace the finished move");
      return;
    }
    const end=moveEnding(move,this.options.catalog),transition=this.options.prepareEnd(move,end,match);
    if(!transition) {
      move.endingBlocked=true;
      return;
    }
    // Both authored endpoints still use their original frames of reference.
    // Consume the endings once, before effects and the incoming players.
    move.finished=true;
    this.applyEnding(move.actor,move.actorClip);
    this.applyEnding(move.receiver,move.receiverClip);
    this.options.damage(move,match);
    if(end.kind==="release" || end.kind==="strike")this.options.receiverEnd(move,end.receiverState,match);
    if(move.actor.engagement!==pair || move.receiver.engagement!==pair)throw new Error("Move effect hooks must preserve engagement ownership");
    transition();
    if(move.actor.engagement===pair && pair.move===move)throw new Error("Move completion must release or replace the finished move");
  }

  private applyEnding(w: Wrestler, clip: AnimationClip, endCode = clip.endCode): void {
    const body=w.body!;
    body.yaw+=clip.endTurn;
    body.loc.applyCode(this.options.locationCode?.(clip) ?? clip.locationCode ?? 0,body.position);
    w.setEndPosture(endCode);
  }
}
