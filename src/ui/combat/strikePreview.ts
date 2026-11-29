/**
 * Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules.
 * File: src/ui/combat/strikePreview.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ClipLibrary } from "@/game/combat/animation";
import { CombatCondition } from "@/game/combat/condition";
import { CombatTimers } from "@/game/combat/combatTimers";
import { FrontLockup } from "@/game/combat/frontLockup";
import { Grapples } from "@/game/combat/grapples";
import { lockupPick } from "@/game/combat/grappleRules";
import type { RegionHooks } from "@/game/combat/hooks";
import { Locomotion } from "@/game/combat/locomotion";
import type { Match } from "@/game/combat/Match";
import { Mat } from "@/game/combat/mat";
import { PickUp } from "@/game/combat/pickUp";
import { groundDragPlan, groundSetupPlan, immediateMatRelease, lyingEntryCode, pickUpPlan, rolloverPlan, ropeCrawl, sandboxRefereeCount } from "@/game/combat/matSelection";
import { PICK_UP_ROLL_MAX_HEALTH, pickUpReversalChance } from "@/game/combat/reversalRules";
import type { PairedMoveOptions } from "@/game/combat/pairedMoves";
import { Recovery } from "@/game/combat/recovery";
import { RecoverySelection } from "@/game/combat/recoverySelection";
import { Reversals } from "@/game/combat/reversals";
import { CombatSpirit } from "@/game/combat/spirit";
import { StrikeCombat } from "@/game/combat/strikeCombat";
import { Taunts } from "@/game/combat/taunts";
import type { Wrestler } from "@/game/combat/Wrestler";
import { combatCatalog } from "@/data/combat/catalog";
import type { ClipBytes } from "@/data/combat/animations";
import { loadModelHitRadii } from "@/data/combat/hitRadii";
import { groundClipConfig, pickUpConfig } from "@/data/combat/ground";
import { frontLockupConfig } from "@/data/combat/lockup";
import { recoveryClipConfig } from "@/data/combat/recovery";
import { movementData, ringGeometry } from "@/data/combat/movement";

export type WrestlerHitRadii = (wrestler:Wrestler)=>readonly number[];

/** Model assignments for the sandbox's reference roster. */
export async function loadSandboxHitRadii(bytes?:ClipBytes):Promise<WrestlerHitRadii> {
  const [austin,akiMan]=await Promise.all([
    loadModelHitRadii("assets/characters/models/steve_austin.glb",bytes),
    loadModelHitRadii("assets/characters/models/aki_man.glb",bytes),
  ]);
  // The sandbox already uses AKI Man as a stand-in for wrestlers with no bundled model.
  const byId=new Map([
    ["steve-austin",austin],["the-rock",akiMan],["undertaker",akiMan],["kane",akiMan],
  ]);
  return wrestler=>{
    const id=wrestler.profile?.id;
    const radii=id && byId.get(id);
    if(!radii)throw new Error(`No sandbox hit model for ${id ?? "unidentified wrestler"}`);
    return radii;
  };
}

/** Development probe: wires live condition, Spirit, taunts, the front and back lock-up slices, recovery, the approved hold release/crawl stand-ins and the ground grapple/rollover slice; pauses at missing mat/position choices and at a fall. */
export class StrikePreview {
  readonly spirit:CombatSpirit;
  readonly condition:CombatCondition;
  readonly timers:CombatTimers;
  readonly regions:RegionHooks;
  readonly motion:Locomotion;
  readonly taunts:Taunts;
  readonly combat:StrikeCombat;
  readonly recovery:Recovery;
  readonly recoverySelection:RecoverySelection;
  readonly reversals:Reversals;
  readonly grapples:Grapples;
  readonly lockup:FrontLockup;
  readonly mat:Mat;
  readonly pickUp:PickUp;
  handoff:number|null=null;
  handoffState:number|null=null;
  nextSlot:number|null=null;
  handoffReason:string|null=null;
  strikeEffects=0;
  pairedEffects=0;
  wrenchEffects=0;
  blockEffects=0;
  freshCuts=0;

  constructor(clips:ClipLibrary,radii:WrestlerHitRadii,placement:PairedMoveOptions["placement"]) {
    this.spirit=new CombatSpirit();
    this.condition=new CombatCondition({
      spirit:this.spirit,
      isSpecialSlot:slot=>Boolean(combatCatalog.slots.get(slot)?.special),
    });
    const timerCondition=(w:Wrestler)=>this.condition.timerCondition(w);
    this.timers=new CombatTimers(timerCondition);
    this.regions=Object.freeze({
      spirit:this.spirit.region,
      condition:this.condition.region,
      timers:this.timers.region,
    });
    this.motion=new Locomotion({
      data:movementData,geometry:ringGeometry,clips,
      injury:w=>this.condition.injury(w),
      standingUpdate:w=>this.timers.standingUpdate(w),
    });
    this.taunts=new Taunts({
      states:this.motion.states,clips,catalog:combatCatalog,
      spirit:this.spirit,condition:this.condition,
      inCorner:w=>this.motion.inCorner(w),
      afterUpdate:(w,m)=>this.motion.physics(w,m),
    });
    // UNVERIFIED: HFSM-BLUEPRINT §§7.1–7.2: approved package-E selectors; tree of woe (52) and 153 keep their gaps.
    const select=this.recoverySelection=new RecoverySelection(recoveryClipConfig);
    this.recovery=new Recovery({states:this.motion.states,clips,timers:this.timers,condition:timerCondition,
      stunPlayback:w=>select.stun(w),lyingPlayback:(w,_m,code)=>select.lying(lyingEntryCode(code,w.posture)),recoveryPlayback:(w,state)=>select.getUp(w,state),
      lyingContext:w=>this.condition.lyingContext(w),treeOfWoeStrong:()=>null,selectGetUp:()=>select.selectGetUp(),
      blockers:(w,m)=>select.blockers(w,m),
      forceFifteen:()=>select.forceFifteen(),prepareLyingEntrySuccess:()=>select.lyingEntrySuccess(),
      gettingUpTaunt:(w,m)=>this.taunts.requestGettingUp(w,m),
      missing:(w,gap,m)=>this.matGap(w,m,gap),
      afterUpdate:(w,m)=>{
        const gap=this.recovery.pending(w);
        if(gap)this.matGap(w,m,gap);else this.motion.physics(w,m);
      }});
    this.combat=new StrikeCombat({motion:this.motion,clips,catalog:combatCatalog,timings:combatCatalog.timings,placement,
      radii,
      condition:timerCondition,injury:w=>this.condition.injury(w),companion:()=>false,
      grab:(w,m)=>this.grapples.request(w,m),
      taunt:{corner:(w,m)=>this.taunts.requestCorner(w,m),standing:(w,m)=>this.taunts.requestStanding(w,m)},
      defense:{
        grappleBlock:(w,m)=>this.reversals.requestGrappleBlock(w,m),
        runningEvadeR:(w,m)=>this.reversals.requestRunningEvadeR(w,m),
        runningEvadeL:(w,m)=>this.reversals.requestRunningEvadeL(w,m),
      },
      mat:{rollover:(w,m)=>this.mat.requestRollover(w,m),pickUp:(w,m)=>this.pickUp.request(w,m)},
      gettingUpTaunt:(w,m)=>this.taunts.requestGettingUp(w,m),
      strikeDamage:(target,hit,match)=>{this.strikeEffects++;return this.condition.applyStrikeHit(target,hit,match);},
      pairedDamage:(move,match)=>{this.pairedEffects++;this.condition.applyPairedHit(move,match);},
      receiverEnd:move=>this.timers.startStun(move.receiver,{type:2}),reactionEnd:w=>this.timers.startStun(w,{type:2}),
      freshCut:w=>{this.freshCuts++;this.condition.markBleeding(w);},
      blockSpirit:w=>{this.blockEffects++;this.condition.blockSpirit(w);},
      tauntSpirit:target=>{this.condition.tauntInterrupted(target);},
      prepareHold:(move,end,match)=>this.mat.prepareHold(move,end,match),
      prepareOtherLink:(move,end,match)=>{
        if(end.kind==="lockup")return this.grapples.prepareLockup(move.actor,move.receiver,{...move.actor.engagement!.hold},match,move.actor.engagement!);
        const chained=this.reversals.prepareChainedLink(move,end.slot,match);
        if(chained)return chained;
        return ()=>{this.nextSlot=end.slot;move.actor.engagement!.move=null;this.stop(move.actor);};
      }});
    this.mat=new Mat({
      states:this.motion.states,
      clips,
      catalog:combatCatalog,
      moves:this.combat.counters.moves,
      placement,
      spirit:this.spirit,
      condition:this.condition,
      walls:ringGeometry.walls,
      // UNVERIFIED: MOVE-SYSTEM §9: preview-only referee (one count per 30 updates); the director owns the real count.
      refereeCount:(_pair,_match,pin)=>sandboxRefereeCount(pin),
      pinPlayback:()=>null,
      // UNVERIFIED: HFSM-BLUEPRINT §5.5 / DAMAGE-SYSTEM §7: approved 2026-11-24 immediate release and rope crawl.
      releasePlayback:pair=>immediateMatRelease(pair),
      submissionCrawl:ropeCrawl(ringGeometry.walls),
      // UNVERIFIED: HFSM-BLUEPRINT §§6.1, 6.4: approved 2026-11-24 ground placement review: 12168 setup with the
      // attacker moved to the category start spot, and the rollover from there. The generic cover keeps its gap.
      groundSetup:groundSetupPlan(groundClipConfig),
      // UNVERIFIED: HFSM-BLUEPRINT §6.4: approved 2026-11-25 drag (drag source packet): C-Left still held at the end of
      // the setup drags by the opponent's posture and the attacker's end; sitting and kneeling opponents keep the gap.
      groundDrag:groundDragPlan(groundClipConfig),
      rollover:rolloverPlan(groundClipConfig),
      onHoldDamage:()=>{this.wrenchEffects++;},
      onNextSlot:slot=>{this.nextSlot=slot;},
      // No director yet: a fall pauses the preview where the match would end.
      onDefeat:outcome=>this.stop(outcome.loser,`${outcome.kind==="pinfall" ? "Pinfall" : "Submission"} (match end needs the director)`),
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      afterUpdate:(w,m)=>{if(!this.mat.pending(w))this.motion.physics(w,m);},
    });
    this.reversals=new Reversals({
      states:this.motion.states,
      clips,
      catalog:combatCatalog,
      timings:combatCatalog.timings,
      variants:combatCatalog.reversalVariants,
      moves:this.combat.counters.moves,
      grapples:()=>this.grapples,
      condition:w=>{
        const cond=this.condition.snapshot(w),sp=this.spirit.snapshot(w);
        return {health:cond.health,maxHealth:cond.maxHealth,spirit:sp.spirit,special:sp.special};
      },
      companion:w=>this.spirit.isCompanion(w),
      isDerivedReversalSlot:(baseSlot,reversalSlot)=>{
        const def=combatCatalog.slots.get(reversalSlot);
        return def?.fill==="derived" && def.base===baseSlot;
      },
      // UNVERIFIED: REVERSALS §4.1: provisional grapple-block clip 11878 until kind-1/2/#1/#2 selector is traced.
      blockPlayback:()=>({file:11878}),
      grabCounter:()=>null,
      grabCounterEnd:(_actor,receiver,receiverNext)=>{
        if(receiverNext===50 || receiverNext===51)this.timers.startStun(receiver,{type:2});
      },
      evadeComplete:(w,record)=>this.condition.completeEvade(w,record),
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      afterUpdate:(w,m)=>{if(!this.reversals.pending(w))this.motion.physics(w,m);},
    });
    // UNVERIFIED: HFSM-BLUEPRINT §§5.2–5.3: approved first-slice contact, setup and release; other holds report gaps.
    this.lockup=new FrontLockup(frontLockupConfig);
    this.grapples=new Grapples({states:this.motion.states,clips,catalog:combatCatalog,moves:this.combat.counters.moves,
      special:w=>this.spirit.snapshot(w).special,
      contacts:(w,m)=>this.lockup.contacts(w,m),
      lockup:(actor,receiver,hold)=>this.lockup.setup(actor,receiver,hold),
      release:pair=>this.lockup.release(pair),
      pick:pair=>lockupPick(pair,pair.actor.pad,this.spirit.isCompanion(pair.receiver)),
      grabResponse:(w,contact,m)=>this.reversals.grabResponse(w,contact,m),
      checkReversal:(defender,pair,m)=>this.reversals.checkLockupReversal(defender,pair,m),
      reversedMove:(pair,choice,m)=>this.reversals.reversedMove(pair,choice,m),
      option:()=>null,outsideSlot:()=>null,
      walkDelta:pair=>this.motion.lockupWalkDelta(pair.actor,pair.receiver),
      divertToStrike:(w,m)=>{m.setState(w,1);this.combat.strikes.requestStanding(w,m);},
      groundGrapple:(actor,target,m)=>this.mat.requestGroundGrapple(actor,target,m),
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      afterUpdate:(w,m)=>{if(!this.grapples.pending(w))this.motion.physics(w,m);}});
    // UNVERIFIED: HFSM-BLUEPRINT §6.1 / REVERSALS §8: approved 2026-11-25 pick-up (pick-up source packet): R held at
    // the end of the lift picks up fully, the opponent's type-11 roll (health ≤ 128) picks the ending, and the face-down
    // counter hands off to the back hold.
    this.pickUp=new PickUp({states:this.motion.states,clips,
      plan:pickUpPlan(pickUpConfig),
      roll:(receiver,match)=>{
        const c=this.condition.snapshot(receiver);
        return c.health>PICK_UP_ROLL_MAX_HEALTH ? null : match.rng.roll(pickUpReversalChance(c.spirit));
      },
      backHold:(actor,receiver,match,existing)=>this.grapples.prepareLockup(actor,receiver,{...existing.hold,strong:false,back:true},match,existing),
      backHoldLoop:frontLockupConfig.back!.lockup,
      stun:w=>this.timers.startStun(w,{type:2}),
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      afterUpdate:(w,m)=>{if(!this.pickUp.pending(w))this.motion.physics(w,m);}});
  }

  private stop(w:Wrestler,reason:string|null=null):void {
    if(this.handoff===null){this.handoff=w.index;this.handoffState=w.state;this.handoffReason=reason;}
  }
  private matGap(w:Wrestler,match:Match,gap:string):void {
    // Let an already-armed automatic strike resolve before pausing its target's missing selector.
    if(!this.combat?.strikes.isLinkedTarget(w,match))this.stop(w,`Missing ${gap}`);
  }
  reset():void {
    this.spirit.reset();this.condition.reset();this.mat.reset();
    this.handoff=null;this.handoffState=null;this.nextSlot=null;this.handoffReason=null;
    this.strikeEffects=0;this.pairedEffects=0;this.wrenchEffects=0;this.blockEffects=0;this.freshCuts=0;
  }
}
