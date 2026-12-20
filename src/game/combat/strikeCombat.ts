/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/strikeCombat.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { counterLinkPlacements } from "../../data/combat/pairedHandoffs";
import type { AnimationTiming } from "../../data/combat/types";
import type { AttackCatalog } from "./attackSelection";
import type { ClipLibrary } from "./animation";
import type { RingGeometry } from "./geometry";
import { Guard } from "./guard";
import type { GuardOptions } from "./guard";
import { GroundStrikes } from "./groundStrikes";
import type { GroundStrikeOptions } from "./groundStrikes";
import type { Locomotion } from "./locomotion";
import type { PairedMoveOptions } from "./pairedMoves";
import { Reactions } from "./reactions";
import type { ReactionOptions } from "./reactions";
import type { RunningGrappleAllowed } from "./runningGrapples";
import { StrikeCounters } from "./strikeCounters";
import { StrikeInput } from "./strikeInput";
import type { RopeApronDiveActions } from "./strikeInput";
import type { DefenseActions, HandlingInputActions, MatInputActions, StandingTauntActions, StepOverInputActions } from "./strikeInput";
import { Strikes } from "./strikes";
import type { StrikeOptions } from "./strikes";
import type { Wrestler } from "./Wrestler";
import type { PairedMove } from "./pairedMoves";
import type { MoveEnding } from "./moveEndings";
import type { Match } from "./Match";
import { STATE } from "./types";

export type HoldEnding=Extract<MoveEnding,{kind:"hold"|"pin"}>;
export type DeferredEnding=Extract<MoveEnding,{kind:"lockup"|"link"}>;
export type ReleaseEnding=Extract<MoveEnding,{kind:"release"}>;

export interface StrikeCombatOptions {
  readonly motion:Locomotion;
  readonly geometry?:RingGeometry;
  readonly clips:ClipLibrary;
  readonly catalog:AttackCatalog;
  readonly timings:ReadonlyMap<number,AnimationTiming>;
  readonly placement:PairedMoveOptions["placement"];
  readonly radii:(w:Wrestler)=>readonly number[];
  readonly condition:ReactionOptions["condition"];
  readonly injury:GuardOptions["injury"];
  readonly companion:(w:Wrestler)=>boolean;
  readonly strikeDamage:ReactionOptions["damage"];
  readonly pairedDamage:PairedMoveOptions["damage"];
  readonly receiverEnd:PairedMoveOptions["receiverEnd"];
  readonly reactionEnd?:ReactionOptions["receiverEnd"];
  readonly freshCut:ReactionOptions["freshCut"];
  readonly blockSpirit:GuardOptions["blockSpirit"];
  readonly tauntSpirit?:StrikeOptions["tauntSpirit"];
  readonly apronCounter?:StrikeOptions["apronCounter"];
  readonly dazedStrike?:StrikeOptions["dazedStrike"];
  readonly grab?:(w:Wrestler,match:Match)=>boolean;
  readonly specialCatch?:(w:Wrestler,match:Match)=>boolean;
  readonly runningGrab?:(w:Wrestler,match:Match,held:boolean)=>boolean;
  readonly runningGrappleAllowed?: RunningGrappleAllowed;
  /** MISSING-1V1-PART1-SPEC M1-D9: the corner A second-rope dive, checked before grab. */
  readonly secondRope?:(w:Wrestler,match:Match)=>boolean;
  readonly ropeApronDives?: RopeApronDiveActions;
  /** MISSING-1V1-PART1-SPEC M1-D3: a recovering attack ended lying. */
  readonly selfFall?:StrikeOptions["selfFall"];
  readonly taunt?:StandingTauntActions;
  readonly defense?:DefenseActions;
  readonly mat?:MatInputActions;
  readonly handling?:HandlingInputActions;
  readonly stepOver?:StepOverInputActions;
  readonly gettingUpTaunt?:ReactionOptions["gettingUpTaunt"];
  /** Milestone 8 owns hold playback, pin/wrench/escape timers and submission resolution. */
  readonly prepareHold:(move:PairedMove,end:HoldEnding,match:Match)=>(()=>void)|null;
  /** Milestones 5/9 own lock-ups and positional links outside strike counters. */
  readonly prepareOtherLink:(move:PairedMove,end:DeferredEnding,match:Match)=>(()=>void)|null;
  /** Package K: adopt a live top-rope perch when an elevated move finishes with endCode 9 / loc 4. */
  readonly preparePerchRelease?:(move:PairedMove,end:ReleaseEnding,match:Match)=>(()=>void)|null;
  readonly locationCode?:PairedMoveOptions["locationCode"];
  readonly rebaseActorRoot?:PairedMoveOptions["rebaseActorRoot"];
  /** HANDLING-STATES-SPEC §4: carry handoff for a finished, un-reversed lift. */
  readonly continueCarry?:PairedMoveOptions["continueCarry"];
  /** GROUND-STRIKES-SPEC GS-D7. Floor a ground strike target's re-entered get-up clock. */
  readonly keepGetUp?:ReactionOptions["keepGetUp"];
  /** GROUND-STRIKES-SPEC GS-D5/D7/D10/D12 hooks. Without them, nobody may start 97 / 98. */
  readonly groundStrike?:Pick<GroundStrikeOptions,"allowed"|"health"|"getUpRemaining"|"missSpirit">;
}

/** Composes milestone 4 without implementing the later damage, Spirit or mat regions. */
export class StrikeCombat {
  readonly guard:Guard;
  readonly reactions:Reactions;
  readonly counters:StrikeCounters;
  readonly strikes:Strikes;
  readonly groundStrikes:GroundStrikes;
  readonly input:StrikeInput;
  constructor(options:StrikeCombatOptions) {
    const states=options.motion.states,afterUpdate=options.motion.physics.bind(options.motion);
    this.guard=new Guard({states,clips:options.clips,faceFocus:(w,m)=>options.motion.faceFocus(w,m),injury:options.injury,blockSpirit:options.blockSpirit,afterUpdate});
    this.reactions=new Reactions({states,clips:options.clips,condition:options.condition,damage:options.strikeDamage,freshCut:options.freshCut,receiverEnd:options.reactionEnd,gettingUpTaunt:options.gettingUpTaunt,afterUpdate,
      keepGetUp:options.keepGetUp,
      positionalHit:(w,stagger,applyDamage)=>options.motion.queuePositionalHit(w,stagger,applyDamage)});
    this.counters=new StrikeCounters({states,clips:options.clips,catalog:options.catalog,placement:options.placement,damage:options.pairedDamage,
      receiverEnd:options.receiverEnd,afterUpdate,special:w=>options.condition(w).special,geometry:options.geometry,
      locationCode:options.locationCode,rebaseActorRoot:options.rebaseActorRoot,continueCarry:options.continueCarry,
      prepareEnd:(move,end,match)=>{
        const pair=move.actor.engagement!;
        if(end.kind==="release") {
          if(end.actorState===STATE.TURNBUCKLE_CLIMB)return options.preparePerchRelease?.(move,end,match) ?? null;
          if(match.states.get(end.actorState).paired || match.states.get(end.receiverState).paired)throw new Error("Move release requires unpaired destinations");
          // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D9. A ground reversal's winner ends
          // kneeling (end code 2); rise from that kneel, and keep both drawn pelvises.
          // UNVERIFIED: CHAINED-COUNTERS-TB-SPEC CT-D3.
          if(pair.kind==="whipCatch" || pair.kind==="running" || move.actor.state===STATE.PERCH_GRAB_ACTOR ||
            move.move.slot>=237 && move.move.slot<=251 && move.move.slot%2===1) {
            const bodies=[move.actor.body!,move.receiver.body!],pelvises=bodies.map(body=>body.pelvis);
            return ()=>{
              if(end.actorState===STATE.BACK_TO_STANCE && move.actorClip.endCode===2)options.motion.prepareKneelRise(move.actor);
              match.release(pair,end.actorState,end.receiverState);
              bodies.forEach((body,index)=>body.rebasePelvis(pelvises[index]));
            };
          }
          return ()=>match.release(pair,end.actorState,end.receiverState);
        }
        if(end.kind==="strike")return this.strikes.prepareLinked(move.actor,move.owner,move.receiver,pair,match,end.state,end.slot,end.receiverState);
        if(end.kind==="counter") {
          // VPG design: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D7. Catch-pose records place the linked receiver per record.
          const link=counterLinkPlacements.get(move.move.record.id);
          return this.counters.moves.prepare(move.owner,end.slot,move.actor,move.receiver,match,100,101,pair,"counter",
            null,undefined,link?.slot===end.slot ? link.placement : undefined);
        }
        if(end.kind==="hold" || end.kind==="pin")return options.prepareHold(move,end,match);
        return options.prepareOtherLink(move,end,match);
      }});
    this.strikes=new Strikes({states,clips:options.clips,catalog:options.catalog,timings:options.timings,reactions:this.reactions,guard:this.guard,radii:options.radii,
      guardStatus:w=>({...options.condition(w),companion:options.companion(w),location:w.body!.loc.bits}),
      counter:this.counters.counter.bind(this.counters),apronCounter:options.apronCounter,dazedStrike:options.dazedStrike,
      tauntSpirit:options.tauntSpirit,kneelRise:w=>options.motion.prepareKneelRise(w),selfFall:options.selfFall,afterUpdate});
    const ground=options.groundStrike;
    this.groundStrikes=new GroundStrikes({states,clips:options.clips,catalog:options.catalog,timings:options.timings,reactions:this.reactions,afterUpdate,
      // VPG design: GROUND-STRIKES-SPEC GS-D12. No hooks, no ground strikes.
      allowed:ground?.allowed ?? (()=>false),health:ground?.health ?? (w=>options.condition(w).health),
      getUpRemaining:ground?.getUpRemaining ?? (()=>0),missSpirit:ground?.missSpirit ?? (()=>{})});
    this.input=new StrikeInput(options.motion,this.strikes,this.guard,options.grab,options.taunt,options.defense,options.mat,options.handling,
      {standing:(w,m)=>this.groundStrikes.standing(w,m),running:(w,m)=>this.groundStrikes.running(w,m)},
      options.stepOver,options.specialCatch,options.runningGrab,options.runningGrappleAllowed,options.secondRope,options.ropeApronDives);
  }
}
