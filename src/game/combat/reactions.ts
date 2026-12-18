/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/reactions.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { MoveRecord } from "../../data/combat/types";
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { rotate } from "./geometry";
import { BUTTON } from "./input/buttons";
import type { Match } from "./Match";
import { HIT, REACTION_RESULT, chooseReaction, endState, ordinaryReactionFile, quickRecoveryChance } from "./reactionRules";
import type { ReactionSize } from "./reactionRules";
import type { StateRegistry } from "./stateRegistry";
import { CORNER_STAGGER_STEP, STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export interface StrikeReaction {
  readonly attacker: Wrestler;
  readonly slot?: number | null;
  readonly flags: number;
  readonly resultFlags: number;
  readonly record: MoveRecord;
  readonly size: ReactionSize;
  readonly file: number;
  /** VPG design: GROUND-STRIKES-SPEC GS-D7. The get-up clock left when a ground strike hit; dives leave it unset. */
  readonly keepGetUp?: number;
  damagePending: boolean;
  quickRecoveryRolled: boolean;
  freshCut: boolean;
}
export interface ReactionCondition {
  readonly health: number;
  readonly spirit: number;
  readonly special: boolean;
}
export interface ReactionOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly condition: (wrestler: Wrestler) => ReactionCondition;
  /** Milestone 6 owns the hit routine. Called in the receiver's step 0, never on connect. */
  readonly damage: (target: Wrestler, hit: StrikeReaction, match: Match) => 46 | 47 | void;
  readonly freshCut: (target: Wrestler, match: Match) => void;
  /** Milestone 5 starts type-2 stun at move end, after damage and before entering the destination. */
  readonly receiverEnd?: (target: Wrestler, next: number, match: Match) => void;
  readonly gettingUpTaunt?: (target: Wrestler, match: Match) => boolean;
  readonly afterUpdate?: (target:Wrestler,match:Match)=>void;
  readonly positionalHit?: (target: Wrestler, stagger: boolean, applyDamage: () => boolean) => boolean;
  /** VPG design: GROUND-STRIKES-SPEC GS-D7. Called after a ground strike's 99 re-enters 49 with the clock left at the hit. */
  readonly keepGetUp?: (target: Wrestler, updates: number) => void;
}

/** Reactions only: damage/condition and the later 49/51 timers retain their own owners. */
export class Reactions {
  constructor(private readonly options: ReactionOptions) {
    for (const [id, name] of [[45,"hit by a strike"],[53,"staggering"]] as const) {
      options.states.define({id,name,parent:"Reacting",
        enter:w=>this.play(w,id===STATE.STAGGERING && w.step===CORNER_STAGGER_STEP ? 12060 : this.hit(w).file),
        update:(w,m)=>{
          if(id===STATE.STAGGERING && w.step===CORNER_STAGGER_STEP) {
            if(this.advance(w))this.finish(w,m);
          } else this.react(w,m);
          options.afterUpdate?.(w,m);
        }});
    }
    for (const [id, name] of [[46,"knocked flat"],[47,"knocked flat with a fresh cut"]] as const) {
      options.states.define({id,name,parent:"Reacting", enter:(w,m)=>{
        const hit=this.hit(w);
        hit.quickRecoveryRolled=false;
        if (id===47) { hit.freshCut=true; options.freshCut(w,m); }
        // UNVERIFIED: MOVE-SYSTEM §10.2: approved shared KO/cut fallback, 45 updates.
        this.play(w,12603);
      },update:(w,m)=>{this.knockedFlat(w,m);options.afterUpdate?.(w,m);}});
    }
    // VPG design: DIVES-AND-PINS-SPEC DV-D4. A dive that lands on a lying target; damage once at step 0, then back to 49.
    options.states.define({id:99,name:"hit while lying",parent:"Reacting",
      enter:w=>this.play(w,this.hit(w).file),
      update:(w,m)=>{this.lyingHit(w,m);options.afterUpdate?.(w,m);}});
    options.states.define({id:78,name:"quick recovery",parent:"Down",
      // UNVERIFIED: REVERSALS §8: approved provisional success animation, 33 updates.
      enter:w=>this.play(w,12153),update:(w,m)=>{if(!options.gettingUpTaunt?.(w,m) && this.advance(w))this.finish(w,m);options.afterUpdate?.(w,m);}});
  }

  /**
   * The hit test supplies situation overrides before calling this ordinary-reaction path.
   * `forced` (DIVES-AND-PINS-SPEC DV-D1) replaces the reaction choice and file; the rest is unchanged.
   */
  receive(attacker: Wrestler, target: Wrestler, flags: number, record: MoveRecord, behind: boolean, match: Match, resultFlags=0, slot: number | null = null,
    forced?: { readonly size: ReactionSize; readonly file: number }): void {
    this.assertMembers(attacker,target,match);
    if(resultFlags & ~REACTION_RESULT.NO_DAMAGE)throw new Error("Ordinary reactions require situation overrides to be resolved separately");
    const count=flags & HIT.NO_COUNT ? target.strikeHitCount : Math.min(4,target.strikeHitCount+1);
    let size: ReactionSize, file: number;
    if(forced) ({size,file}=forced);
    else {
      const condition=this.options.condition(target);
      size=chooseReaction({health:condition.health,hitCount:Math.max(1,count),state:target.state,flags},match.rng);
      file=ordinaryReactionFile(size,record.reactionClass,condition.health,behind);
    }
    const hit=this.reaction(attacker,slot,flags,resultFlags,record,size,file);
    if(this.options.positionalHit?.(target,size==="stagger",()=>{
      target.strikeReaction=hit;
      return this.applyDamage(target,hit,match);
    })) {
      target.strikeHitCount=count;
      return;
    }
    this.options.clips.get(file); // Validate resources before committing a reaction.
    const sameState=target.state===(size==="stagger" ? 53 : 45);
    match.reactToStrike(target,hit);
    target.strikeHitCount=count;
    // Same-leaf transitions change step, not enter hooks; a fresh hit still restarts the clip.
    if(sameState)this.play(target,file);
  }

  /**
   * VPG design: DIVES-AND-PINS-SPEC DV-D4. A dive's deferred lying hit: state 99 on `file`, a heavy
   * reaction whose damage waits for the target's step 0 like every strike reaction.
   * VPG design: GROUND-STRIKES-SPEC GS-D7. `keepGetUp` (ground strikes only) floors the re-entered 49 clock.
   */
  receiveLying(attacker: Wrestler, target: Wrestler, record: MoveRecord, slot: number | null, file: number, match: Match,
    options: { readonly keepGetUp?: number } = {}): void {
    this.assertMembers(attacker,target,match);
    const hit=this.reaction(attacker,slot,0,0,record,"heavy",file);
    const lying:StrikeReaction=options.keepGetUp===undefined ? hit : {...hit,keepGetUp:options.keepGetUp};
    this.options.clips.get(file); // Validate resources before committing a reaction.
    const sameState=target.state===99;
    match.reactToStrike(target,lying,99);
    if(sameState)this.play(target,file);
  }

  private assertMembers(attacker: Wrestler, target: Wrestler, match: Match): void {
    if(attacker===target || match.wrestlers[attacker.index]!==attacker || match.wrestlers[target.index]!==target || target.engagement || !target.body)throw new Error("Initial reactions require distinct match members and an unpaired target with a body");
  }

  private reaction(attacker: Wrestler, slot: number | null, flags: number, resultFlags: number, record: MoveRecord, size: ReactionSize, file: number): StrikeReaction {
    return {attacker,slot,flags,resultFlags,
      record:Object.freeze({...record,jointDamage:Object.freeze([...record.jointDamage]),strikePoints:Object.freeze([...record.strikePoints])}),
      size,file,damagePending:true,quickRecoveryRolled:false,freshCut:false};
  }

  /** DV-D4: damage once at step 0 (47 marks a fresh cut and stays in 99, 46 is ignored), then play to 49. */
  private lyingHit(w: Wrestler, match: Match): void {
    const hit=this.hit(w);
    if(hit.damagePending) {
      hit.damagePending=false;
      const revision=w.stateRevision;
      const result=this.options.damage(w,hit,match);
      if(w.stateRevision!==revision)throw new Error("The damage hook returns an outcome; it must not transition the receiver");
      if(result!==undefined && result!==46 && result!==47)throw new Error("Invalid KO/cut reaction outcome");
      if(result===47) { hit.freshCut=true; this.options.freshCut(w,match); }
      match.setState(w,99,1);
    }
    if(!this.advance(w))return;
    this.finish(w,match);
    // VPG design: GROUND-STRIKES-SPEC GS-D7. The new knockdown's clock never undercuts what was left at the hit.
    if(hit.keepGetUp!==undefined && w.state===49)this.options.keepGetUp?.(w,hit.keepGetUp);
  }

  private hit(w: Wrestler): StrikeReaction {
    if(!w.strikeReaction)throw new Error(`State ${w.state} requires a strike reaction`);
    return w.strikeReaction;
  }

  private play(w: Wrestler,file:number):void {
    if(!w.body)throw new Error("Strike reactions require a body");
    w.body.animation=new AnimationPlayer(this.options.clips.get(file),false,true);
    w.frame=0;
  }

  private react(w: Wrestler,match: Match): void {
    const hit=this.hit(w);
    if(hit.damagePending) {
      if(this.applyDamage(w,hit,match)) {
        this.knockedFlat(w,match);
        return;
      }
      match.setState(w,w.state,1);
    }
    if(this.advance(w))this.finish(w,match);
  }

  private applyDamage(w: Wrestler, hit: StrikeReaction, match: Match): boolean {
    hit.damagePending=false;
    const revision=w.stateRevision;
    const result=hit.resultFlags & REACTION_RESULT.NO_DAMAGE ? undefined : this.options.damage(w,hit,match);
    if(w.stateRevision!==revision)throw new Error("The damage hook returns an outcome; it must not transition the receiver");
    if(result===undefined)return false;
    if(result!==46 && result!==47)throw new Error("Invalid KO/cut reaction outcome");
    match.setState(w,result);
    return true;
  }

  private knockedFlat(w: Wrestler,match: Match): void {
    const hit=this.hit(w);
    if(w.state===46 && !hit.quickRecoveryRolled && w.pad.pressed & (BUTTON.A|BUTTON.B|BUTTON.L|BUTTON.R)) {
      hit.quickRecoveryRolled=true;
      const c=this.options.condition(w);
      if(match.rng.roll(quickRecoveryChance(c.health,c.spirit,c.special))) {
        match.setState(w,78);
        return;
      }
    }
    if(this.advance(w))this.finish(w,match);
  }

  private advance(w: Wrestler): boolean {
    const b=w.body!,animation=b.animation!;
    b.previousPosition={...b.position}; b.previousYaw=b.yaw;
    const delta=rotate(animation.advance(),b.yaw);
    b.position.x+=delta.x; b.position.z+=delta.z;
    w.frame=animation.frame;
    return animation.done;
  }

  private finish(w: Wrestler,match: Match):void {
    const b=w.body!,clip=b.animation!.clip,next=endState(clip.endCode);
    match.states.get(next); // Future timer leaves must be registered; never fabricate a stand-up.
    b.yaw+=clip.endTurn;
    w.setEndPosture(clip.endCode);
    b.loc.applyCode(clip.locationCode ?? 0,b.position);
    if(w.state!==78)this.options.receiverEnd?.(w,next,match);
    match.setState(w,next);
  }
}
