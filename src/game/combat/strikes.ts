/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/strikes.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ActiveMoveIdentity, AnimationTiming } from "../../data/combat/types";
import { availableAttack, standingStrikeChoice } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { bearing, distance, rotate } from "./geometry";
import type { Engagement } from "./Engagement";
import type { Guard } from "./guard";
import { guardAnswer } from "./guardRules";
import type { GuardAnswer, GuardDefender } from "./guardRules";
import type { Match } from "./Match";
import { BUTTON } from "./input/buttons";
import { HIT, endState } from "./reactionRules";
import type { Reactions } from "./reactions";
import type { StateRegistry } from "./stateRegistry";
import { STATE } from "./types";
import { hitFromBehind, inHitWindow, jointStrikeConnects, runningAt, strikeCandidates, strikeDirection } from "./strikeGeometry";
import type { Wrestler } from "./Wrestler";

const strikeStates = [[34,"weak strike"],[35,"strong strike"],[36,"strike at a runner"],[37,"recovering attack"],[7,"running strike"],
  [26,"whip corner counter attack"],[31,"apron strike to ring"],[32,"apron strike to floor"]] as const;
type SoloStrikeState=7|26|31|32|34|35|36|37;

/** The kneel-to-stand clip that ends every state-79 get-up. */
const KNEEL_RISE_FILE=12157;
// UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D2. The 12157 sample at which each slot-217 actor file starts.
export const RECOVERING_ATTACK_ENTRY:ReadonlyMap<number,number>=new Map([
  [15726,9],[15727,0],[15728,0],[15729,10],[15730,0],[15731,9],[15732,10],[15733,0],[15734,1],[15735,1],[15736,0],
]);

export interface StrikeInstance {
  readonly owner:Wrestler;
  readonly target:Wrestler|null;
  readonly counterFollowUp:boolean;
  readonly readyTick:number;
  readonly move:AttackMove;
  readonly timing:AnimationTiming;
  readonly flags:number;
  connected:boolean;
}
export interface StrikeOptions {
  readonly states:StateRegistry;
  readonly clips:ClipLibrary;
  readonly catalog:AttackCatalog;
  readonly timings:ReadonlyMap<number,AnimationTiming>;
  readonly reactions:Reactions;
  readonly guard:Guard;
  readonly radii:(w:Wrestler)=>readonly number[];
  readonly guardStatus:(w:Wrestler)=>Omit<GuardDefender,"age">;
  readonly counter:(attacker:Wrestler,defender:Wrestler,answer:Exclude<GuardAnswer,{kind:"hit"}|{kind:"block"}>,match:Match)=>void;
  readonly apronCounter?:(defender:Wrestler,attacker:Wrestler,match:Match)=>boolean;
  readonly dazedStrike?:(attacker:Wrestler,target:Wrestler,behind:boolean,match:Match)=>boolean;
  readonly tauntSpirit?:(target:Wrestler,amount:-10,match:Match)=>void;
  /** CS-D9: enter state 48 through the kneel-to-stand clip 12157. */
  readonly kneelRise?:(w:Wrestler)=>void;
  /** MISSING-1V1-PART1-SPEC M1-D3: a recovering attack ended lying; seed the attacker's get-up context. */
  readonly selfFall?:(w:Wrestler,connected:boolean)=>void;
  readonly afterUpdate:(w:Wrestler,match:Match)=>void;
}

/** Solo strike execution. State-1 input selection and paired counters have separate owners. */
export class Strikes {
  private readonly active=new WeakMap<Wrestler,StrikeInstance>();
  private readonly pending=new WeakMap<Wrestler,{range:number;running:boolean}>();
  /** M1-D1: a latched R + B in state 79, keyed to that state entry's revision. */
  private readonly recovering=new WeakMap<Wrestler,number>();
  constructor(private readonly options:StrikeOptions) {
    for(const [id,name] of strikeStates) {
      options.states.define({id,name,parent:"Attacking.Strikes",enter:w=>{if(!this.pending.has(w))this.play(w);},exit:w=>{if(id===34)this.pending.delete(w);},update:(w,m)=>{
        this.update(w,m);options.afterUpdate(w,m);
      }});
    }
  }

  /** Caller supplies the state's numeric slot after its input chooser has resolved tap/hold. */
  start(w:Wrestler,match:Match,state:SoloStrikeState,slot:number,runningFlag?:0x8|0x10):boolean {
    if(match.wrestlers[w.index]!==w || !w.body || w.engagement)throw new Error("A solo strike requires an unpaired match member with a body");
    const instance=this.select(w,state,slot,runningFlag);
    if(!instance)return false;
    this.pending.delete(w);
    this.active.set(w,instance);
    const same=w.state===state;match.setState(w,state);if(same)this.play(w);
    return true;
  }

  /** Blueprint §8 queueLink: keep the selected moveset owner and aim at the former receiver. */
  prepareLinked(w:Wrestler,owner:Wrestler,target:Wrestler,pair:Engagement,match:Match,state:35|7,slot:number,receiverState:number):()=>void {
    if(!w.body || !target.body || w===target || w.engagement!==pair || target.engagement!==pair || pair.actor!==w || pair.receiver!==target)throw new Error("Linked strikes require the active move's actor and receiver");
    if(match.wrestlers[owner.index]!==owner)throw new Error("Linked moveset owner belongs to another match");
    if(match.states.get(state).paired || match.states.get(receiverState).paired)throw new Error("Linked strikes release to unpaired leaves");
    const selected=this.select(owner,state,slot);
    if(!selected)throw new Error(`Linked strike slot ${slot} is unavailable`);
    const instance:StrikeInstance={...selected,target,counterFollowUp:pair.kind==="counter",readyTick:match.tick+1};
    return ()=>{
      this.pending.delete(w);this.active.set(w,instance);
      const from=w.body!.pelvis,to=target.body!.pelvis;
      if(distance(from,to)>0)w.body!.yaw=bearing({x:to.x-from.x,z:to.z-from.z});
      match.release(pair,state,receiverState);
    };
  }

  isLinkedTarget(target:Wrestler,match:Match):boolean {
    return match.wrestlers.some(w=>{
      const instance=this.active.get(w);
      return [7,35].includes(w.state) && instance?.target===target && !instance.connected;
    });
  }

  /** A committed counter's recipient stays in the existing stun wait until its contact resolves. */
  awaitsCounterContact(target:Wrestler,match:Match):boolean {
    return match.wrestlers.some(w=>{
      const instance=this.active.get(w), player=w.body?.animation;
      return [7,35].includes(w.state) && player && instance?.counterFollowUp && instance.target===target && !instance.connected
        && inHitWindow(w.frame+1,1,instance.timing.windowEnd,player.clip.length);
    });
  }

  private select(owner:Wrestler,state:SoloStrikeState,slot:number,runningFlag?:0x8|0x10):StrikeInstance|null {
    if(!owner.moveset)throw new Error("A strike requires a resolved moveset");
    const move=availableAttack(owner.moveset,slot,this.options.catalog);
    if(!move)return null;
    const timing=this.options.timings.get(move.master.actorFile);
    if(!timing)throw new Error(`No strike timing for file ${move.master.actorFile}`);
    this.options.clips.get(move.master.actorFile);
    // UNVERIFIED: MOVE-SYSTEM §10.1: approved ordinary-running default until the per-slot selector is traced.
    const flags=state===34?HIT.WEAK:state===35||state===31||state===32?HIT.STRONG:state===26?0x8000:state===36?HIT.AT_RUNNER:state===37?HIT.RECOVERING:runningFlag??HIT.RUNNING;
    return {owner,target:null,counterFollowUp:false,readyTick:-1,move,timing,flags,connected:false};
  }

  requestStanding(w:Wrestler,match:Match):boolean {
    if(w.state!==1 || !w.body?.focus?.body)return false;
    if(!w.moveset)throw new Error("A strike requires a resolved moveset");
    const target=w.body.focus;
    // VPG decision, Blueprint §6.1: retain initial range/situation during the B decision.
    this.pending.set(w,{range:distance(w.body.pelvis,target.body!.pelvis),running:runningAt(target,w)});
    match.setState(w,34);
    this.update(w,match,false);
    return true;
  }

  /**
   * VPG design: MISSING-1V1-PART1-SPEC M1-D1/M1-D2. A human's R + B while getting up (79, never 78) latches the
   * slot-217 recovering attack for this 79 entry. On the update the get-up would reach the actor file's 12157 entry
   * sample (the update the first phase hands over to 12157 sample 0, for entry 0), state 37 starts instead and its
   * sample 0 takes that sample's place. A press after 12157 passed the sample is declined. True when 37 started.
   */
  requestRecovering(w:Wrestler,match:Match):boolean {
    const player=w.body?.animation;
    if(w.state!==STATE.GETTING_UP || w.engagement || !player || !w.moveset){this.recovering.delete(w);return false;}
    const move=availableAttack(w.moveset,217,this.options.catalog);
    const entry=move ? RECOVERING_ATTACK_ENTRY.get(move.master.actorFile) : undefined;
    if(entry===undefined){this.recovering.delete(w);return false;}
    const rising=player.clip.file===KNEEL_RISE_FILE;
    const reaches=rising ? player.elapsed+1>=entry : entry===0 && player.elapsed+1>=player.clip.length;
    const latched=this.recoveringLatched(w);
    if(!latched) {
      if(w.control.kind!=="human" || !(w.pad.down&BUTTON.R) || !(w.pad.pressed&BUTTON.B))return false;
      // UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D2. A late start would pop a kneeling start back down 32–39 cm.
      if(rising && player.elapsed>entry)return false;
    }
    if(!reaches) {
      if(!latched)this.recovering.set(w,w.stateRevision);
      return false;
    }
    this.recovering.delete(w);
    const b=w.body!;b.previousPosition={...b.position};b.previousYaw=b.yaw;
    return this.start(w,match,STATE.RECOVERING_ATTACK,217);
  }

  /** M1-D1: a latched recovering attack suppresses the getting-up taunt until it starts. */
  recoveringLatched(w:Wrestler):boolean {
    const revision=this.recovering.get(w);
    if(revision===undefined)return false;
    if(w.state===STATE.GETTING_UP && revision===w.stateRevision)return true;
    this.recovering.delete(w);
    return false;
  }

  /** First update of an attack entered from a locomotion handler, sharing that handler's physics pass. */
  advanceStarted(w:Wrestler,match:Match):void {this.update(w,match,false);}

  isPending(w:Wrestler):boolean {return this.pending.has(w);}
  activeMove(w: Wrestler): ActiveMoveIdentity | null {
    const instance = this.active.get(w);
    if (!instance || this.pending.has(w) || !strikeStates.some(([id]) => id === w.state)) return null;
    const { move, owner } = instance;
    return Object.freeze({
      slot: move.slot, master: move.master.id, record: move.record.id,
      owner: owner.index, ownerId: owner.profile?.id ?? null,
      nextSlot: owner.moveset?.continuations.get(move.slot) ?? null,
    });
  }
  instance(w:Wrestler):StrikeInstance {
    const instance=this.active.get(w);if(!instance)throw new Error(`State ${w.state} requires a selected strike`);return instance;
  }
  private play(w:Wrestler):void {
    w.body!.animation=new AnimationPlayer(this.options.clips.get(this.instance(w).move.master.actorFile),false,true);w.frame=0;
  }
  private update(w:Wrestler,match:Match,capturePrevious=true):void {
    const b=w.body!;
    if(capturePrevious){b.previousPosition={...b.position};b.previousYaw=b.yaw;}
    const pending=this.pending.get(w);
    if(pending) {
      const choice=standingStrikeChoice(w.pad,pending.range,pending.running);
      // No attack animation is selected before tap/hold resolves; retain the current pose.
      if(!choice)return;
      this.pending.delete(w);
      if(!this.start(w,match,choice.state as 34|35|36,choice.slot)){match.setState(w,1);return;}
    }
    const instance=this.instance(w),player=b.animation!,revision=w.stateRevision;
    if(match.tick<instance.readyTick)return;
    const delta=rotate(player.advance(),b.yaw);b.position.x+=delta.x;b.position.z+=delta.z;w.frame=player.frame;
    if(!instance.connected && inHitWindow(w.frame,instance.timing.windowBegin,instance.timing.windowEnd,player.clip.length)) {
      for(const target of strikeCandidates(w,match.wrestlers,instance.target)) {
        if(!jointStrikeConnects(instance.move.record.strikePoints,b.joints,this.options.radii(w),target.body!.joints,this.options.radii(target)))continue;
        instance.connected=true;
        this.contact(w,target,instance,match);
        if(w.stateRevision!==revision)return;
        match.setState(w,w.state,2);break;
      }
    }
    if(player.done) {
      const code=player.clip.endCode,recovering=w.state===STATE.RECOVERING_ATTACK;
      // VPG design: MISSING-1V1-PART1-SPEC M1-D3. A recovering attack that ends lying (code 46) lies down in 49.
      const next=instance.move.record.noReturnToStance || recovering && code===46 ? endState(code) : 48;
      match.states.get(next);
      b.yaw+=player.clip.endTurn;b.loc.applyCode(player.clip.locationCode??0,b.position);w.setEndPosture(code);
      // UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D3. Code 2 rises from the kneel (CS-D9); a code-46 landing seeds the
      // get-up timer with lastDamage 0 after contact, 25 after a whiff (as a missed dive).
      if(recovering && code===2)this.options.kneelRise?.(w);
      if(recovering && next===STATE.LYING)this.options.selfFall?.(w,instance.connected);
      match.setState(w,next);
    }
  }
  private contact(w:Wrestler,target:Wrestler,instance:StrikeInstance,match:Match):void {
    const {slot,record}=instance.move;
    const reversed=[61,269,270,271,278].includes(slot) || slot===207 && Boolean(record.flags&0x100000) || Boolean(w.body!.loc.bits&0x400);
    const yaw = slot===219 ? w.body!.yaw + 180 : w.body!.yaw;
    const direction=strikeDirection(yaw,w.body!.pelvis,target.body!.pelvis,reversed),behind=hitFromBehind(target.body!.yaw,direction);
    if(target.state===27)this.options.tauntSpirit?.(target,-10,match);
    if(target.state===76 || target.state===77) {
      const age=target.state===77?Math.max(3,this.options.guard.age(target)):this.options.guard.age(target);
      if(slot===219 && !behind && age<3 && !this.options.guardStatus(target).companion
        && this.options.apronCounter?.(target,w,match))return;
      // VPG design: MISSING-1V1-PART1-SPEC M1-D6. Apron strikes (31/32) never reach the milestone-4 guard chooser.
      if(w.state===26 || w.state===31 || w.state===32) {
        if(!behind)this.options.guard.block(target,match);
        else this.options.reactions.receive(w,target,instance.flags,record,behind,match,0,slot);
        return;
      }
      const answer=guardAnswer({state:w.state,slot,flags:instance.flags,behind},{...this.options.guardStatus(target),age});
      if(answer.kind==="block"){this.options.guard.block(target,match);return;}
      if(answer.kind!=="hit"){this.options.counter(w,target,answer,match);return;}
    }
    // UNVERIFIED: DAZED-COUNTER-SPEC DC-D5. Keep the attack connected and skip the hit effects.
    if((target.state===50 || target.state===51 || target.state===53) && this.options.dazedStrike?.(w,target,behind,match))return;
    this.options.reactions.receive(w,target,instance.flags,record,behind,match,0,slot);
  }
}
