/**
 * Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules.
 * File: src/ui/combat/strikePreview.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ClipLibrary } from "@/game/combat/animation";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackMove } from "@/game/combat/attackSelection";
import { chainSide } from "@/game/combat/chainedGrapples";
import { BODY_RADIUS } from "@/game/combat/collision";
import { CombatCondition, type ConfirmedHitEvent } from "@/game/combat/condition";
import { CombatTimers } from "@/game/combat/combatTimers";
import type { Engagement } from "@/game/combat/Engagement";
import { apronHold, apronLockupPosition, bothOnFloor, clampLockupTravel, cornerAnchor, cornerLockupPosition, frontLockupPosition, grabContacts, inRingHold } from "@/game/combat/frontLockup";
import { angleDifference, bearing, distance, heading } from "@/game/combat/geometry";
import type { RingGeometry } from "@/game/combat/geometry";
import { Grapples } from "@/game/combat/grapples";
import type { HoldBits } from "@/game/combat/grapples";
import { lockupPick } from "@/game/combat/grappleRules";
import type { LockupMoveChoice } from "@/game/combat/grappleRules";
import type { RegionHooks } from "@/game/combat/hooks";
import { BUTTON } from "@/game/combat/input/buttons";
import { Locomotion } from "@/game/combat/locomotion";
import { PositionPairs } from "@/game/combat/positionPairs";
import type { Match } from "@/game/combat/Match";
import { Mat, type MatOptions } from "@/game/combat/mat";
import { selectMatRoll } from "@/game/combat/matRoll";
import { GROUND_GRAPPLE_RANGE } from "@/game/combat/matRules";
import type { RefereeCount } from "@/game/combat/matRules";
import { attackEnding } from "@/game/combat/moveEndings";
import type { PairedMoveOptions } from "@/game/combat/pairedMoves";
import { PickUp } from "@/game/combat/pickUp";
import { Recovery } from "@/game/combat/recovery";
import { lyingPoseFile } from "@/game/combat/reactionRules";
import { GIANT_WEIGHT_CLASS, PICK_UP_ROLL_MAX_HEALTH, pickUpReversalChance } from "@/game/combat/reversalRules";
import { Reversals } from "@/game/combat/reversals";
import { runningGrappleFiles } from "@/game/combat/runningGrapples";
import type { RunningGrappleAllowed, RunningGrappleSelection } from "@/game/combat/runningGrapples";
import { CombatSpirit } from "@/game/combat/spirit";
import { StandingCounters } from "@/game/combat/standingCounters";
import { StepOver } from "@/game/combat/stepOver";
import { StrikeCombat } from "@/game/combat/strikeCombat";
import { runningAt } from "@/game/combat/strikeGeometry";
import { Taunts } from "@/game/combat/taunts";
import { TestOfStrength } from "@/game/combat/testOfStrength";
import { LockupSpins } from "@/game/combat/lockupSpins";
import { Carries } from "@/game/combat/carries";
import type { CarryPlan } from "@/game/combat/carries";
import { Turnbuckle } from "@/game/combat/turnbuckle";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { combatCatalog } from "@/data/combat/catalog";
import { clipDefinition, clipGap } from "@/data/combat/animations";
import {
  elevatedCornerActorLocationOverrides, elevatedCornerDefenderRootRebaseFiles,
  elevatedCornerStart, elevatedCornerStarts,
} from "@/data/combat/cornerRoutes";
import { frontGrappleClips } from "@/data/combat/frontGrappleClips";
import type { FrontClipGap } from "@/data/combat/frontGrappleClips";
import { groundGrappleClips } from "@/data/combat/groundGrappleClips";
import { canonicalLyingCandidates, directedMatReleasePlayback, divePinPlayback, groundDragPlayback, groundSetupPlayback, matReleasePlayback, pinCoverPlayback, rolloverPlayback } from "@/data/combat/matPlayback";
import { DIVE_REACTION, lyingDiveReaction } from "@/data/combat/diveOutcomes";
import type { MatRollPlan } from "@/data/combat/matRoll";
import type { ActiveMoveIdentity } from "@/data/combat/types";
import { movementData, ringGeometry } from "@/data/combat/movement";
import { fittedContinuationParents, giantReversalActorRootRebaseFiles } from "@/data/combat/pairedHandoffs";
import { strengthFinishes } from "@/data/combat/testOfStrength";
import { CARRIES, CARRY_TIMEOUT_UPDATES } from "@/data/combat/carries";

// UNVERIFIED: HFSM-BLUEPRINT §5.3 and back-corner-counter-packet §7.1–2, 7–9.
// Each hold selects its reviewed shared loop and optional paired release.
const FRONT_LOCKUP = { loop: [11905,11906], release: [11907,11908] } as const;
const BACK_LOCKUP = { loop: [11909,11910], release: [11911,11912] } as const;
const CORNER_FRONT_LOCKUP = { loop: [11913,11914], release: null } as const;
const CORNER_BACK_LOCKUP = { loop: [11917,11918], release: [11919,11920] } as const;
// UNVERIFIED: apron-lockup-m9-packet §8.1–3, surface-specific shared pairs.
const RING_TO_APRON_LOCKUP = { loop: [11921,11922], release: [11923,11924], followThrough: undefined } as const;
const APRON_TO_RING_LOCKUP = { loop: [11925,11926], release: [11927,11928], followThrough: 12559 } as const;
function lockupFiles(hold: Readonly<HoldBits>) {
  if (hold.defenderOnApron) return RING_TO_APRON_LOCKUP;
  if (hold.attackerOnApron) return APRON_TO_RING_LOCKUP;
  if (hold.turnbuckle) return hold.back ? CORNER_BACK_LOCKUP : CORNER_FRONT_LOCKUP;
  return hold.back ? BACK_LOCKUP : FRONT_LOCKUP;
}

type HitKind = "strike" | "paired" | "dive" | "wrench";
export type CombatEffect =
  | (ConfirmedHitEvent & { readonly kind: HitKind })
  | { readonly kind: "block"; readonly tick: number; readonly target: number };

export interface StrikePreviewHooks {
  readonly onEffect?: (effect: CombatEffect) => void;
  readonly refereeCount?: MatOptions["refereeCount"];
  readonly onDefeat?: MatOptions["onDefeat"];
  readonly pinAllowed?: MatOptions["pinAllowed"];
  readonly submissionAllowed?: MatOptions["submissionAllowed"];
  readonly ropeBreakEnabled?: MatOptions["ropeBreakEnabled"];
  readonly releasePlayback?: MatOptions["releasePlayback"];
  /** DIR-D1: use directedMatReleasePlayback when releasePlayback is omitted. */
  readonly directed?: boolean;
  readonly matRoll?: boolean; // VPG design: ROLLAWAY-153-SPEC RA-D11.
  readonly pickUp?: boolean; // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14.
  readonly stepOver?: boolean; // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14.
  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1. Per-wrestler opt-in gates (default human-only).
  readonly groundStrikeAllowed?: (w: Wrestler) => boolean;
  readonly pickUpAllowed?: (w: Wrestler) => boolean;
  readonly stepOverAllowed?: (w: Wrestler) => boolean;
  readonly hurdleAllowed?: (w: Wrestler) => boolean;
  readonly matRollAllowed?: (w: Wrestler) => boolean;
  readonly runningGrappleAllowed?: RunningGrappleAllowed;
  readonly groundDrag?: MatOptions["groundDrag"];
  readonly submissionCrawl?: MatOptions["submissionCrawl"];
  readonly onGap?: (gap: CombatGap) => void;
}

interface ClipFailure {
  readonly file: number;
  readonly path: string | null;
  readonly dependency: string;
  readonly error: string;
}

export interface CombatGap {
  readonly reason: string;
  readonly participant: number | null;
  readonly state: number | null;
  readonly frame: number | null;
  readonly move: ActiveMoveIdentity | null;
  readonly clip: number | null;
  readonly path: string | null;
  readonly dependency: string | null;
  readonly error: string | null;
}

function clipPath(file: number): string | null {
  return clipGap(file) ? null : clipDefinition(file).path;
}

function atHead(actor: Wrestler, target: Wrestler): boolean {
  const actorPelvis = actor.body!.pelvis;
  const joints = target.body!.joints;
  const head = joints[4];
  const feet = { x: (joints[7].x + joints[14].x) / 2, z: (joints[7].z + joints[14].z) / 2 };
  const dHead = distance(actorPelvis, head);
  const dFeet = distance(actorPelvis, feet);
  if (Math.abs(dHead - dFeet) > 1e-6) return dHead < dFeet;
  const forward = heading(target.body!.yaw);
  const targetPelvis = target.body!.pelvis;
  return (actorPelvis.x - targetPelvis.x) * forward.x + (actorPelvis.z - targetPelvis.z) * forward.z >= 0;
}

/** Development probe for live combat; pauses at missing move and state selectors. */
export class StrikePreview {
  readonly spirit:CombatSpirit;
  readonly condition:CombatCondition;
  readonly timers:CombatTimers;
  readonly regions:RegionHooks;
  readonly motion:Locomotion;
  readonly taunts:Taunts;
  readonly combat:StrikeCombat;
  readonly recovery:Recovery;
  readonly reversals:Reversals;
  readonly grapples:Grapples;
  readonly mat:Mat;
  readonly positionPairs: PositionPairs;
  readonly testOfStrength: TestOfStrength;
  readonly lockupSpins: LockupSpins;
  readonly carries: Carries;
  readonly turnbuckle: Turnbuckle;
  readonly pickUp: PickUp;
  readonly stepOver: StepOver;
  readonly directed: boolean;
  handoff:number|null=null;
  handoffState:number|null=null;
  nextSlot:number|null=null;
  handoffReason:string|null=null;
  strikeEffects=0;
  pairedEffects=0;
  wrenchEffects=0;
  blockEffects=0;
  freshCuts=0;
  sandboxRefereeCount:RefereeCount|null=null;
  private readonly onGap?: (gap: CombatGap) => void;
  private hitKind: HitKind = "wrench";
  private gap: CombatGap | null = null;
  runningGrappleGap: (CombatGap & { readonly tick: number }) | null = null;
  private readonly clipFailures = new WeakMap<object, ClipFailure>();
  private readonly selectedMoves = new WeakMap<Engagement, ActiveMoveIdentity>();
  private readonly loadingMoves=new Set<object>();
  private readonly runningLoads = new WeakMap<Wrestler, object>();
  private readonly moveLoads=new WeakMap<Engagement,{slot:number;result:"loading"|FrontClipGap|"lock-up carry playback"|null}>();
  private readonly groundLoads=new WeakMap<Engagement,{slot:number;result:"loading"|"missing"|null}>();
  private readonly positionalLoads = new Map<number, { status: "loading" | "ready" | "missing" }>();
  private readonly optionLoads = new WeakMap<Engagement, "loading" | "missing" | null>();
  private readonly apronTaunts = new WeakMap<Wrestler, number>();
  private readonly treeStrength = new WeakMap<Wrestler, boolean>();
  private readonly matRolls = new WeakMap<Wrestler, MatRollPlan>();

  /**
   * `radii(w)` returns each participant's fixed model hit radii for the
   * current update (CHAR-D2); single strikes and dives read both actors.
   */
  constructor(clips:ClipLibrary,radii:(w:Wrestler)=>readonly number[],placement:PairedMoveOptions["placement"],
    private readonly loadMoveClips: (files:readonly number[])=>Promise<void> = async files=>{
      for(const file of files)clips.get(file);
    },
    hooks: StrikePreviewHooks = {},
    private readonly geometry: RingGeometry = ringGeometry,
  ) {
    this.directed = Boolean(hooks.directed);
    this.onGap = hooks.onGap;
    this.spirit=new CombatSpirit();
    this.condition=new CombatCondition({
      spirit:this.spirit,
      isSpecialSlot:slot=>Boolean(combatCatalog.slots.get(slot)?.special),
      onDamage: hooks.onEffect && (event => hooks.onEffect?.(Object.freeze({ ...event, kind: this.hitKind }))),
    });
    const timerCondition=(w:Wrestler)=>this.condition.timerCondition(w);
    this.timers=new CombatTimers(timerCondition);
    this.regions=Object.freeze({
      spirit:this.spirit.region,
      condition:this.condition.region,
      timers:this.timers.region,
    });
    this.motion=new Locomotion({
      data:movementData,geometry,clips,
      injury:w=>this.condition.injury(w),
      standingUpdate:w=>this.timers.standingUpdate(w),
      startPositionalStun:(w,minimum)=>this.timers.startStun(w,{type:2},minimum),
      startWallCrashStun:w=>this.timers.startStun(w,{type:4}),
      healthRatio:w=>this.condition.healthRatio(w),
      positionalStunRemaining:w=>this.timers.snapshot(w).stun,
      missingPosition:(w,gap)=>this.stop(w,`Missing ${gap}`),
      // VPG design: GROUND-STRIKES-SPEC GS-D9.
      // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D2.
      pushExempt:(w,other)=>this.grapples?.catchTarget(w)===other || this.grapples?.catchTarget(other)===w ||
        this.grapples?.runningContactTarget(w)===other || this.grapples?.runningContactTarget(other)===w ||
        Boolean(this.combat?.groundStrikes.pushExempt(w,other)),
      // VPG design: ROLLAWAY-153-SPEC RA-D8.
      ignoredWall:w=>this.recovery?.ignoredWallId(w) ?? null,
    });
    this.taunts=new Taunts({
      states:this.motion.states,clips,catalog:combatCatalog,
      spirit:this.spirit,condition:this.condition,
      inCorner:w=>this.motion.inCorner(w),
      afterUpdate:(w,m)=>this.motion.physics(w,m),
    });
    this.recovery=new Recovery({states:this.motion.states,clips,timers:this.timers,condition:timerCondition,
      stunPlayback:w=>{
        // UNVERIFIED: HFSM-BLUEPRINT §7.1: style A for dazed; one-shot hold for doubled over.
        if(w.state===50)return {
          waiting:{file:12556,loop:true,rootMotion:false},recovering:{file:12557,loop:false,rootMotion:true},
        };
        if(w.state===51)return {
          waiting:{file:12562,loop:false,rootMotion:false},recovering:{file:12563,loop:false,rootMotion:false},
        };
        return { waiting:{file:12076,loop:true,rootMotion:false},recovering:{file:12081,loop:false,rootMotion:true} };
      },
      lyingPlayback:w=>{
        // UNVERIFIED: HFSM-BLUEPRINT §7.2: pose loop; posture fallback for synthetic entries.
        const code=w.lastEndCode ?? -1;
        const fallback=w.posture.sitting ? (w.posture.faceDown ? 12227 : 12202) : (w.posture.faceDown ? 12521 : 12520);
        const file=lyingPoseFile(code) ?? fallback;
        return {file,loop:true,rootMotion:false};
      },
      syntheticLyingCandidates:()=>canonicalLyingCandidates,
      recoveryPlayback:(w,state)=>{
        // VPG design: ROLLAWAY-153-SPEC RA-D2..D9.
        if (state === 153) {
          const plan = this.matRolls.get(w);
          this.matRolls.delete(w);
          return plan?.phases ?? null;
        }
        // VPG design: GROUND-STRIKES-SPEC GS-D8. A ground strike that ends kneeling rises from the kneel only.
        if (state === 79 && !w.posture.lying) return {file:12157,loop:false,rootMotion:true};
        // UNVERIFIED: HFSM-BLUEPRINT §7.2: posture-to-kneel clip, then kneel-to-stand.
        const file=w.posture.sitting ? (w.posture.faceDown ? 12245 : 12220) : (w.posture.faceDown ? 12158 : 12153);
        return [{file,loop:false,rootMotion:true},{file:12157,loop:false,rootMotion:true}];
      },
      lyingContext:w=>this.condition.lyingContext(w),treeOfWoeStrong:w=>this.treeStrength.get(w)??null,
      selectGetUp: (w, m) => {
        const allowRoll = hooks.matRollAllowed ? hooks.matRollAllowed(w) : w.control.kind === "human";
        if (!hooks.matRoll || !allowRoll) return 79;
        const plan = selectMatRoll(w, m, this.geometry);
        if (!plan) return 79;
        this.matRolls.set(w, plan);
        return 153;
      },
      // UNVERIFIED: HFSM-BLUEPRINT §7.2: the force-15 flag and the type-7 success action are untraced.
      forceFifteen:()=>false,
      prepareLyingEntrySuccess:(w,m)=>()=>m.setState(w,78),
      // UNVERIFIED: HFSM-BLUEPRINT §7.2: narrow world predicates for the get-up blockers.
      blockers:(w,m)=>{
        const others=m.wrestlers.filter(other=>other!==w && other.body?.available);
        return {
          obstructed:others.some(other=>distance(other.body!.pelvis,w.body!.pelvis)<=BODY_RADIUS),
          opponentTaunting:others.some(other=>(other.state===27 || other.state===28) && other.body!.focus===w),
          opponentRunningAtYou:others.some(other=>runningAt(other,w)),
        };
      },
      // VPG design: MISSING-1V1-PART1-SPEC M1-D1. A latched recovering attack wins over the getting-up taunt.
      recoveringAttack:(w,m)=>this.combat.strikes.requestRecovering(w,m),
      gettingUpTaunt:(w,m)=>!this.combat.strikes.recoveringLatched(w) && this.taunts.requestGettingUp(w,m),
      awaitsCounterContact:(w,m)=>this.combat.strikes.awaitsCounterContact(w,m),
      missing:(w,gap,m)=>this.matGap(w,m,gap),
      afterUpdate:(w,m)=>{
        const gap=this.recovery.pending(w);
        if(gap)this.matGap(w,m,gap);else this.motion.physics(w,m);
      }});
    const reviewedMovePlacement: PairedMoveOptions["placement"] = file => {
      const clip=combatCatalog.clip(file);
      if(clip.path.startsWith("assets/animations/moves/ground/") && clip.placement?.status!=="likely") {
        throw new Error(`Ground animation file ${file} placement status ${clip.placement?.status ?? "missing"} is not reviewed`);
      }
      if (clip.path.startsWith("assets/animations/moves/running/running-grapple/") && clip.placement?.status !== "likely") {
        throw new Error(`Running grapple animation file ${file} placement status ${clip.placement?.status ?? "missing"} is not reviewed`);
      }
      return placement(file);
    };
    this.combat=new StrikeCombat({motion:this.motion,geometry,clips,catalog:combatCatalog,timings:combatCatalog.timings,placement:reviewedMovePlacement,
      radii,
      condition:timerCondition,injury:w=>this.condition.injury(w),companion:()=>false,
      dazedStrike:(a,t,behind,m)=>this.reversals.dazedStrike(a,t,behind,m),
      grab:(w,m)=>this.grapples.request(w,m),
      runningGrab:(w,m,held)=>this.grapples.requestRunning(w,m,held),
      specialCatch:(w,m)=>this.grapples.requestSpecialCatch(w,m),
      // VPG design: MISSING-1V1-PART1-SPEC M1-D9.
      secondRope:(w,m)=>this.turnbuckle.secondRope(w,m),
      ropeApronDives:{running:(w,m)=>this.turnbuckle.runningDive(w,m),standing:(w,m)=>this.turnbuckle.ropeDive(w,m)},
      // UNVERIFIED: MISSING-1V1-PART1-SPEC M1-D3. Contact rises at once; a whiff waits as a missed dive does.
      selfFall:(w,connected)=>this.condition.set(w,{lastDamage:connected?0:25}),
      taunt:{corner:(w,m)=>this.taunts.requestCorner(w,m),standing:(w,m)=>this.taunts.requestStanding(w,m)},
      defense:{
        grappleBlock:(w,m)=>this.reversals.requestGrappleBlock(w,m),
        runningEvadeR:(w,m)=>this.reversals.requestRunningEvadeR(w,m),
        runningEvadeL:(w,m)=>this.reversals.requestRunningEvadeL(w,m),
      },
      mat:{rollover:(w,m)=>this.mat.requestRollover(w,m)},
      handling:{
        dazedSpin:(w,m)=>this.lockupSpins.startDazed(w,m),
        // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14.
        ...(hooks.pickUp ? { pickUp:(w,m)=>(hooks.pickUpAllowed ? hooks.pickUpAllowed(w) : w.control.kind==="human") && this.pickUp.request(w,m) } : {}),
      },
      stepOver:{
        crossing:w=>this.stepOver.crossing(w),
        // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / PS-D14.
        ...(hooks.stepOver ? {
          stepOver:(w,m)=>(hooks.stepOverAllowed ? hooks.stepOverAllowed(w) : w.control.kind==="human") && this.stepOver.stepOver(w,m),
          hurdle:(w,body,m)=>(hooks.hurdleAllowed ? hooks.hurdleAllowed(w) : w.control.kind==="human") && this.stepOver.hurdle(w,body,m),
        } : {}),
      },
      gettingUpTaunt:(w,m)=>this.taunts.requestGettingUp(w,m),
      // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1 / GS-D12.
      groundStrike:{
        allowed:w=>hooks.groundStrikeAllowed ? hooks.groundStrikeAllowed(w) : w.control.kind==="human",
        health:w=>this.condition.snapshot(w).health,
        getUpRemaining:w=>this.timers.snapshot(w).getUp,
        missSpirit:(w,amount)=>this.spirit.change(w,amount),
      },
      keepGetUp:(w,kept)=>{
        const now=this.timers.snapshot(w).getUp;
        if(kept>now)this.timers.extendGetUp(w,kept-now);
      },
      strikeDamage:(target,hit,match)=>{this.strikeEffects++;return this.hit("strike", () => this.condition.applyStrikeHit(target,hit,match));},
      pairedDamage:(move,match)=>{this.pairedEffects++;this.hit("paired", () => this.condition.applyPairedHit(move,match));},
      receiverEnd:move=>this.timers.startStun(move.receiver,{type:2}),reactionEnd:w=>this.timers.startStun(w,{type:2}),
      // HANDLING-STATES-SPEC HS-D4: a finished 0x1800 lift hands its pair to the carry loop.
      continueCarry:(move,m)=>this.carries.start(move,m),
      freshCut:w=>{this.freshCuts++;this.condition.markBleeding(w);},
      blockSpirit:(w,_amount,match)=>{
        this.blockEffects++;this.condition.blockSpirit(w);
        hooks.onEffect?.(Object.freeze({ kind:"block", tick:match.tick, target:w.index }));
      },
      tauntSpirit:target=>{this.condition.tauntInterrupted(target);},
      apronCounter:(defender,attacker,match)=>this.positionPairs.sharedApron(1,defender,attacker,match),
      prepareHold:(move,end,match)=>this.mat.prepareHold(move,end,match),
      prepareOtherLink:(move,end,match)=>{
        if(end.kind==="lockup") {
          const pair=move.actor.engagement!;
          return this.grapples.prepareLockup(move.actor,move.receiver,this.returnHold(pair),match,pair);
        }
        const chained=this.reversals.prepareChainedLink(move,end.slot,match);
        if(chained)return chained;
        return ()=>{this.nextSlot=end.slot;this.stop(move.actor);move.actor.engagement!.move=null;};
      },
      preparePerchRelease:(move,end,match)=>{
        const pair=move.actor.engagement!;
        const corner=pair.corner;
        if(corner===null)return null;
        try { clips.get(12092); } catch { return null; }
        return ()=>{
          const endpoint=move.actor.body!.pelvis;
          match.release(pair,STATE.TURNBUCKLE_CLIMB,end.receiverState);
          this.turnbuckle.adoptPerch(move.actor,match,corner,endpoint);
        };
      },
      // UNVERIFIED: elevated-corner-whip-packet.md §6 PK-D7. 15602/15616 end standing at mat height (y = 0.85 m).
      locationCode:clip=>elevatedCornerActorLocationOverrides.get(clip.file) ?? clip.locationCode ?? 0,
      // VPG design: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D2/GP-D3.
      rebaseActorRoot:actorFile=>elevatedCornerDefenderRootRebaseFiles.has(actorFile)
        || giantReversalActorRootRebaseFiles.has(actorFile)});
    this.mat=new Mat({
      states:this.motion.states,
      clips,
      catalog:combatCatalog,
      moves:this.combat.counters.moves,
      placement:reviewedMovePlacement,
      spirit:this.spirit,
      condition:this.condition,
      walls:geometry.walls,
      floorWalls:geometry.ringside?.walls,
      refereeCount:hooks.refereeCount ?? (()=>this.sandboxRefereeCount),
      onDefeat:hooks.onDefeat,
      pinAllowed:hooks.pinAllowed,
      submissionAllowed:hooks.submissionAllowed,
      ropeBreakEnabled:hooks.ropeBreakEnabled,
      pinPlayback:(actor,receiver,_match,manual)=>pinCoverPlayback(actor,receiver,manual),
      releasePlayback:hooks.releasePlayback ?? (hooks.directed ? directedMatReleasePlayback : matReleasePlayback),
      synthesizeLying:w=>this.recovery.prepareSyntheticLying(w),
      // UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D7
      submissionCrawl:hooks.submissionCrawl ?? (()=>false),
      groundSetup:(_actor,receiver)=>groundSetupPlayback(receiver),
      groundMoveAvailable:(owner,attack)=>Boolean(groundGrappleClips(owner.moveset!,attack,combatCatalog)),
      groundMoveResources:(pair,owner,attack)=>this.preflightGroundMove(pair,owner,attack),
      // UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D1
      groundDrag:hooks.groundDrag ?? (pair=>groundDragPlayback(
        pair.actor,pair.receiver,this.mat.groundSnapshot(pair.actor)?.atHead ?? atHead(pair.actor,pair.receiver),
      )),
      rollover:rolloverPlayback,
      onHoldDamage:()=>{this.wrenchEffects++;},
      onNextSlot:slot=>{this.nextSlot=slot;},
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      afterUpdate:(w,m,boundary)=>{if(!this.mat.pending(w))this.motion.physics(w,m,boundary);},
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
      // Both source variants share the same samples. Use the first CSV pair.
      grabCounter:(grabber,contact,_match,running)=>{
        if(!inRingHold(grabber,contact.target,contact.hold) && !(running && bothOnFloor(grabber,contact.target)))return null;
        const placement=combatCatalog.clip(11859).placement;
        return placement && {actorFile:11858,receiverFile:11859,placement,geometry};
      },
      grabCounterEnd:(_actor,receiver,receiverNext)=>{
        if(receiverNext===50 || receiverNext===51)this.timers.startStun(receiver,{type:2});
      },
      dazedCounterStart:w=>this.timers.clearStun(w),
      evadeComplete:(w,record)=>this.condition.completeEvade(w,record),
      runningEvadeL:(w,m)=>this.motion.prepareRunningDuck(w,m),
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      afterUpdate:(w,m,boundary)=>{if(!this.reversals.pending(w))this.motion.physics(w,m,boundary);},
    });
    this.testOfStrength = new TestOfStrength({
      states: this.motion.states, clips, placement, moves: this.combat.counters.moves,
      finishes: strengthFinishes, healthRatio: w => this.condition.healthRatio(w),
    });
    this.carries = new Carries({
      states: this.motion.states, clips, geometry, movement: movementData, moves: this.combat.counters.moves,
      timeoutUpdates: CARRY_TIMEOUT_UPDATES,
      missing: (w, gap) => this.stop(w, `Missing ${gap}`),
      afterUpdate: (w, m, boundary) => this.motion.physics(w, m, boundary),
    });
    this.grapples=new Grapples({states:this.motion.states,clips,catalog:combatCatalog,moves:this.combat.counters.moves,
      running: {
        geometry, timings: combatCatalog.timings,
        reviewedPlacement: file => {
          if (clipGap(file) || clipDefinition(file).placement?.status !== "likely") return null;
          return reviewedMovePlacement(file);
        },
        stage: (w, selection, tick, complete) => this.stageRunningGrapple(w, selection, tick, complete),
        clearRun: w => this.motion.clearCaughtRun(w),
        runStep: w => this.motion.runStep(w),
        allowed: hooks.runningGrappleAllowed,
        endingReady: files => {
          try {
            for (const file of files) clips.get(file);
            return true;
          } catch { return false; }
        },
      },
      standingCounters:new StandingCounters({
        catalog:combatCatalog,clips,timings:combatCatalog.timings,geometry,moves:this.combat.counters.moves,placement,
        ready:(actor,receiver,move)=>{
          if(!actor.moveset || !receiver.moveset)return false;
          const plan=frontGrappleClips(actor.moveset,move,combatCatalog,"lock-up move",{
            actor:chainSide(actor.moveset,actor.profile),receiver:chainSide(receiver.moveset,receiver.profile),
          });
          if("gap" in plan) {
            this.standingCounterGap(actor,move.master.receiverFile,plan.gap);
            return false;
          }
          const actorCode=clipDefinition(move.master.actorFile).endCode;
          const receiverCode=clipDefinition(move.master.receiverFile).endCode;
          const end=attackEnding(actor.moveset,move,actorCode,receiverCode,combatCatalog);
          const files=[...plan.files.keys()];
          if(end.kind==="release") {
            for(const [state,code] of [[end.actorState,actorCode],[end.receiverState,receiverCode]]) {
              const file=state===STATE.LYING ? lyingPoseFile(code) : state===STATE.BACK_TO_STANCE ? (code===2?12157:12519) : undefined;
              if(file===undefined)return false;
              files.push(file);
            }
          } else if(end.kind==="hold" || end.kind==="pin") {
            // VPG design: WHIP-PERCH-POLISH-SPEC WP-D3. A hold or pin ending is ready only through a reviewed
            // parent edge whose continuation pair loads and whose receiver placement (the edge's override, else
            // the catalog row, as Mat.tryContinuationPlacement resolves it) is finite.
            const next=end.continuation;
            const edge=next ? fittedContinuationParents.get(next.master.actorFile) : undefined;
            if(!next || !edge?.has(move.master.actorFile))return false;
            let continuationPlacement: ReturnType<typeof reviewedMovePlacement>;
            try { continuationPlacement=edge.get(move.master.actorFile) ?? reviewedMovePlacement(next.master.receiverFile); }
            catch { return false; }
            const {translation,yaw}=continuationPlacement;
            if(![translation.x,translation.y,translation.z,yaw].every(Number.isFinite))return false;
            files.push(next.master.actorFile,next.master.receiverFile);
          } else if(end.kind!=="link" || end.slot!==70)return false;
          for(const file of files) {
            try { clips.get(file); }
            catch(error) { this.standingCounterGap(actor,file,error); return false; }
          }
          return true;
        },
        stablePerch:w=>this.turnbuckle.stablePerch(w),
        clearRun:w=>this.motion.clearCaughtRun(w),
        missing:(w,file,error)=>this.standingCounterGap(w,file,error),
      }),
      special:w=>this.spirit.snapshot(w).special,
      contacts:(w,m)=>grabContacts(w,m.wrestlers,geometry),
      lockup:(actor,receiver,hold)=>{
        const apron=apronHold(hold);
        const floor=bothOnFloor(actor,receiver) && !hold.turnbuckle;
        if(!apron && !floor && !inRingHold(actor,receiver,hold))return null;
        const files=lockupFiles(hold),[actorFile,receiverFile]=files.loop;
        const placement=combatCatalog.clip(receiverFile).placement;
        if(!placement)return null;
        if(files.release) {
          const release=combatCatalog.clip(files.release[1]).placement;
          if(!release || release.yaw!==placement.yaw ||
            (["x","y","z"] as const).some(axis=>release.translation[axis]!==placement.translation[axis]))return null;
        }
        const preflight: number[] = [...files.loop,...(files.release??[])];
        if ("followThrough" in files && files.followThrough !== undefined) preflight.push(files.followThrough);
        try { for(const file of preflight)clips.get(file); }
        catch { return null; }
        let spinPosition: ReturnType<typeof frontLockupPosition> | undefined;
        // VPG design: LOCKUP-SPINS-SPEC SP-D4. Capture the interpolation origins after the new loop is rebased.
        const reenteringSpin = actor.state === STATE.LOCKUP_SPIN_ACTOR || actor.state === STATE.LOCKUP_SPIN_RECEIVER;
        const position= reenteringSpin ? (w: Wrestler, pair: Engagement, progress: number, match: Match) => {
          spinPosition ??= frontLockupPosition(actor,receiver,placement,geometry);
          spinPosition(w,pair,progress,match);
        } : apron ? apronLockupPosition(actor,receiver,hold,placement,geometry)
          : (hold.turnbuckle?cornerLockupPosition:frontLockupPosition)(actor,receiver,placement,geometry);
        if (!position) return null;
        const wasStunned=receiver.state===STATE.CORNER_STUCK || receiver.state===STATE.ROPE_LEAN;
        const corner=hold.turnbuckle ? cornerAnchor(receiver.body!,hold.back,geometry,movementData.cornerRadii[2]) : null;
        const ropeLeanSide=hold.turnbuckle && !hold.back && corner===null &&
          receiver.state===STATE.ROPE_LEAN && inRingHold(actor,receiver,hold)
          ? geometry.walls.find(wall=>wall.collision==="ropes" &&
            Math.abs(angleDifference(bearing(wall.normal),receiver.body!.yaw))<1e-6)?.side ?? null
          : null;
        return {
          actor:{file:actorFile,loop:true,rootMotion:false},receiver:{file:receiverFile,loop:true,rootMotion:false},
          position,
          corner, ropeLeanSide,
          onEnter:wasStunned?()=>this.timers.clearStun(receiver):undefined,
        };
      },
      release:pair=>{
        if(pair.hold.turnbuckle && !pair.hold.back && inRingHold(pair.actor,pair.receiver,pair.hold)) {
          // UNVERIFIED: PACKAGE-K-CONTRACT-AUDIT.md §3 PK-C5. Immediate 48/48 front-corner break-off.
          return { immediate:true, actorState:48, receiverState:48, rebaseStance:true };
        }
        const plan=lockupFiles(pair.hold), files=plan.release;
        const apron=apronHold(pair.hold);
        if(!files || !apron && !bothOnFloor(pair.actor,pair.receiver) && !inRingHold(pair.actor,pair.receiver,pair.hold))return null;
        return {
          actor:{file:files[0],loop:false,rootMotion:true,followThrough:"followThrough" in plan?plan.followThrough:undefined},
          receiver:{file:files[1],loop:false,rootMotion:true},
          rebaseStance:apron || pair.hold.back,
        };
      },
      pick:pair=>{
        const { pad } = pair.actor;
        const ropeThrow = Boolean(pad.recent & BUTTON.C_UP) && this.positionPairs.ropeThrowAvailable(pair);
        const spinFits = pad.recent & BUTTON.C_LEFT && !pair.hold.turnbuckle && bothOnFloor(pair.actor,pair.receiver)
          ? this.lockupSpins.fits(pair) : undefined;
        return lockupPick(pair,pad,this.spirit.isCompanion(pair.receiver),ropeThrow,spinFits);
      },
      grabResponse:(w,contact,m,running)=>this.reversals.grabResponse(w,contact,m,running),
      checkReversal:(defender,pair,m)=>this.reversals.checkLockupReversal(defender,pair,m),
      reversedMove:(pair,choice,m)=>this.reversals.reversedMove(pair,choice,m),
      moveResources:(pair,choice,attack,carry)=>this.preflightMove(pair,choice,attack,carry),
      moveSetup:(pair,_choice,attack)=>{
        const route=elevatedCornerStart(attack.master.actorFile,attack.record.flags);
        if(!route || !pair.hold.turnbuckle || pair.corner===null || route.side!==(pair.hold.back?"back":"front"))return null;
        const [actorFile,receiverFile]=route.climbFiles;
        return {
          actor:{file:actorFile,loop:false,rootMotion:route.climbRootMotion},
          receiver:{file:receiverFile,loop:false,rootMotion:route.climbRootMotion},
        };
      },
      option:(pair,pick,match)=>pick.button===BUTTON.C_RIGHT
        ? ()=>this.preflightOption(pair,this.testOfStrength.files,"Test of Strength animation") ?? this.testOfStrength.start(pair,match)
        : pick.button===BUTTON.C_LEFT
          ? ()=>this.preflightOption(pair,this.lockupSpins.files,"spin animation") ?? this.lockupSpins.start(pair,match)
          : this.positionPairs.lockupOption(pair,pick.button,match),
      // MOVE-SYSTEM §4.4 / FL-D3: Keep normal floor picks and substitute slot 287 for ropes/corner records.
      outsideSlot:(pair,move)=>bothOnFloor(pair.actor,pair.receiver) ? (move.record.flags&0x1800 ? 287 : move.slot) : null,
      updateOption:(w,m)=>this.positionPairs.update(w,m),
      // HANDLING-STATES-SPEC HS-D4: the owner's continuation slot names the carry loop record.
      carry:(_pair,move,owner)=>{
        if(!(move.record.flags&0x1800))return null;
        const definition=CARRIES.get(move.record.id),moveset=owner.moveset;
        const slot=moveset?.slots.get(move.slot)?.continuationSlot;
        const continuation=definition && moveset && slot!=null ? availableAttack(moveset,slot,combatCatalog) : null;
        if(!definition || !continuation || continuation.record.id!==definition.continuationRecord
          || continuation.master.actorFile!==definition.loop[0] || continuation.master.receiverFile!==definition.loop[1]) {
          return "missing";
        }
        return {definition,continuation};
      },
      ringsideGrab:(actor,contact,match)=>this.positionPairs.ringsideGrab(actor,contact,match),
      // UNVERIFIED: back-corner-counter-packet §7.7. Preserve the corner anchor while picking.
      walkDelta:pair=>{
        if(pair.hold.turnbuckle || apronHold(pair.hold))return {x:0,z:0};
        const travel=this.motion.lockupWalkDelta(pair.actor,pair.receiver);
        return bothOnFloor(pair.actor,pair.receiver) ? travel
          : clampLockupTravel(geometry,pair.actor.body!.position,pair.receiver.body!.position,travel);
      },
      divertToStrike:(w,m)=>{m.setState(w,1);this.combat.strikes.requestStanding(w,m);},
      groundGrapple:(actor,target,m)=>this.mat.requestGroundGrapple(actor,target,m),
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      afterUpdate:(w,m,boundary)=>{if(!this.grapples.pending(w))this.motion.physics(w,m,boundary);}});
    this.lockupSpins = new LockupSpins({ states: this.motion.states, clips, placement, geometry, grapples: this.grapples });
    this.positionPairs = new PositionPairs({ motion:this.motion, geometry, clips, catalog:combatCatalog, placement,
      missing:(w,gap)=>this.stop(w,`Missing ${gap}`),
      ropeThrowResources:(pair,files)=>this.preflightOption(pair,files,"rope throw animation"),
      treeOfWoe:(w,strong)=>this.treeStrength.set(w,strong),
      finishApron:(pair,move,match)=>{
        if (move) {
          this.pairedEffects++;
          this.hit("paired", () => this.condition.applyRecordHit(pair.actor,pair.actor,pair.receiver,move.record,move.slot,match));
        }
        if (pair.receiver.lastEndCode === 3) this.timers.startStun(pair.receiver,{type:2});
      },
    });
    this.turnbuckle = new Turnbuckle({ states:this.motion.states, clips, catalog:combatCatalog,
      timings:combatCatalog.timings, geometry, radii,
      focus:(w,m,cycle)=>this.motion.selectFocus(w,m,cycle),
      extendGetUp:(w,length)=>this.timers.extendGetUp(w,length),
      synthesizeLying:w=>this.recovery.prepareSyntheticLying(w),
      resource:(w,file)=>this.positionalResource(w,file),
      startSpecial:w=>{ if(this.spirit.snapshot(w).mode==="full")this.spirit.startSpecial(w); },
      completeTaunt:(w,move)=>this.condition.completeTaunt(w,w.body!.focus,move.record),
      apronTaunt:(w,m)=>{
        if(!this.apronTaunts.has(w)) {
          if(!w.pad.stick.tilted || !w.moveset)return false;
          const move=availableAttack(w.moveset,234,combatCatalog);
          if(!move)return false;
          this.apronTaunts.set(w,move.master.actorFile);
        }
        if(!this.positionalResource(w,this.apronTaunts.get(w)!))return true;
        this.apronTaunts.delete(w);
        return this.taunts.requestApron(w,m);
      },
      apronStrike:(w,m,state,slot)=>this.combat.strikes.start(w,m,state,slot),
      // VPG design: MISSING-1V1-PART1-SPEC M1-D9/M1-D12.
      inCorner:w=>this.motion.inCorner(w),
      contactWalls:w=>this.motion.contactWalls(w.body!),
      prepareKneelRise:w=>this.motion.prepareKneelRise(w),
      diveHit:(w,target,move,behind,m)=>{
        // VPG design: DIVES-AND-PINS-SPEC DV-D2. A guard facing a blockable dive ducks it.
        if((target.state===76 || target.state===77) && !behind && !(move.record.flags&0x100000)) {
          this.combat.guard.dodgeDive(target,m);
          return "dodged";
        }
        // VPG design: DIVES-AND-PINS-SPEC DV-D3. A dazed target can roll away.
        if((target.state===50 || target.state===51 || target.state===53) && this.reversals.dazedStrike(w,target,behind,m))return "dodged";
        // VPG design: DIVES-AND-PINS-SPEC DV-D1. A forced heavy 45; damage waits for the reaction's step 0.
        this.combat.reactions.receive(w,target,0,move.record,behind,m,0,move.slot,
          {size:"heavy",file:behind?DIVE_REACTION.behind:DIVE_REACTION.front});
        return "hit";
      },
      // VPG design: DIVES-AND-PINS-SPEC DV-D4. 99 on the lying reaction; damage waits for its step 0.
      diveLyingHit:(w,target,move,m)=>this.combat.reactions.receiveLying(
        w,target,move.record,move.slot,lyingDiveReaction(target.posture.faceDown,move.record.flags),m),
      divePin:(w,target,move,outcome,m)=>{
        // VPG design: DIVES-AND-PINS-SPEC DV-D7. The record's damage, then the cover pin.
        const plan=outcome.cover && divePinPlayback(outcome.hit,outcome.cover);
        if(!plan || !this.mat.canStartDivePin(w,target,m))return false;
        this.strikeEffects++;
        this.hit("dive",()=>this.condition.applyRecordHit(w,w,target,move.record,move.slot,m));
        return this.mat.startDivePin(w,target,plan,move.record,m)!==null;
      },
      diveMiss:(w,move,lying)=>{
        this.spirit.change(w,move.record.diveMissSpirit);
        if(lying)this.condition.set(w,{lastDamage:25});
      },
    });
    this.pickUp = new PickUp({
      states: this.motion.states,
      clips,
      // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D4.
      roll: (actor, receiver, match) => {
        const health = this.condition.snapshot(receiver).health;
        const actorSpecial = this.spirit.snapshot(actor).special;
        const receiverSpirit = this.spirit.snapshot(receiver);
        if (health > PICK_UP_ROLL_MAX_HEALTH || (actorSpecial && !receiverSpirit.special)) return null;
        return match.rng.roll(pickUpReversalChance(receiverSpirit.spirit));
      },
      // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D7.
      backHold: (actor, receiver, match, existing) => this.grapples.prepareLockup(actor, receiver, {
        strong: false, back: true, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
        specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
      }, match, existing),
      startStun: w => this.timers.startStun(w, { type: 2 }),
      // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D8.
      saveGetUp: w => this.timers.snapshot(w),
      restoreGetUp: (w, saved) => this.timers.restoreGetUp(w, saved),
      // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D3. Nonfatal diagnostic without stopping the match.
      missing: (w, gap, file) => this.onGap?.(Object.freeze({
        reason: `Missing ${gap}`,
        participant: w.index,
        state: w.state,
        frame: w.frame,
        move: this.activeMove(w),
        clip: file,
        path: clipPath(file),
        dependency: gap,
        error: `Animation file ${file} is not loaded`,
      })),
      afterUpdate: (w, m, boundary) => this.motion.physics(w, m, boundary),
    });
    this.stepOver = new StepOver({
      states: this.motion.states,
      clips,
      geometry,
      minimumWallRadius: this.motion.minimumWallRadius,
      getUpRemaining: w => this.timers.snapshot(w).getUp,
      resumeRun: (w, m) => this.motion.resumeRun(w, m),
      afterUpdate: (w, m) => this.motion.physics(w, m),
    });
    this.motion.setPositionalActions({
      climb:(w,m,corner,side)=>this.turnbuckle.climb(w,m,corner,side),
      apron:(w,m)=>this.turnbuckle.apron(w,m),
      stagingDive:w=>this.turnbuckle.stagingDive(w),
      whipSpirit:w=>this.spirit.snapshot(w).spirit,
      whipCornerAttack:(w,m)=>this.combat.strikes.start(w,m,26,207),
    });
  }

  get loadingMove():boolean { return this.loadingMoves.size>0; }

  discardLoads(): void {
    this.loadingMoves.clear();
    this.grapples.discardRunningRequests();
  }

  namedGap(): CombatGap | null { return this.gap; }

  activeMove(w: Wrestler): ActiveMoveIdentity | null {
    const pair = w.engagement;
    const paired = pair?.move ?? this.carries.move(w);
    return paired ? this.moveIdentity(paired.owner, paired.move)
      : this.runningMove(w) ?? this.mat.activeMove(w) ?? this.combat.strikes.activeMove(w) ?? this.combat.groundStrikes.activeMove(w)
        ?? this.turnbuckle.activeMove(w) ?? this.taunts.activeMove(w)
        ?? (pair && (pair.kind === "ground" || pair.kind === "lockup") ? this.selectedMoves.get(pair) : null) ?? null;
  }

  private runningMove(w: Wrestler): ActiveMoveIdentity | null {
    const move = this.grapples.runningMove(w);
    return move && this.moveIdentity(w, move);
  }

  private stageRunningGrapple(w: Wrestler, selection: RunningGrappleSelection, tick: number, complete: (ready: boolean) => void): void {
    const request = {};
    this.runningLoads.set(w, request);
    const dependency = "running grapple playback";
    this.runningGrappleGap = null;
    // RG-D10 stages only the start and the selected -1A pair.
    this.stageClips(request, new Map(runningGrappleFiles(selection).map(file => [file, dependency])), gap => {
      this.runningLoads.delete(w);
      complete(gap === null);
      const failure = this.clipFailures.get(request);
      if (!failure) return;
      this.runningGrappleGap = Object.freeze({
        tick, reason: "Missing " + dependency, participant: w.index, state: w.state, frame: w.frame,
        move: this.moveIdentity(w, selection.start), clip: failure.file, path: failure.path, dependency, error: failure.error,
      });
      this.onGap?.(this.runningGrappleGap);
    });
  }

  clocks(w: Wrestler) {
    return Object.freeze({
      ...this.timers.snapshot(w),
      lockUpPick: w.engagement?.kind === "lockup" ? w.engagement.pickTimer : null,
      pin: this.mat.pinSnapshot(w),
      submission: this.mat.submissionSnapshot(w),
    });
  }

  private hit<T>(kind: HitKind, apply: () => T): T {
    const previous = this.hitKind;
    this.hitKind = kind;
    try { return apply(); }
    finally { this.hitKind = previous; }
  }

  private moveIdentity(owner: Wrestler, move: AttackMove): ActiveMoveIdentity {
    return Object.freeze({
      slot: move.slot, master: move.master.id, record: move.record.id,
      owner: owner.index, ownerId: owner.profile?.id ?? null,
      nextSlot: owner.moveset?.continuations.get(move.slot) ?? null,
    });
  }

  private positionalResource(w: Wrestler, file: number): boolean {
    const current=this.positionalLoads.get(file);
    if(current?.status==="ready")return true;
    if(current?.status==="missing" || clipGap(file)) {
      const failure = current && this.clipFailures.get(current);
      this.stop(w,`Missing positional animation ${file}`, failure ?? {
        file, path: clipPath(file), dependency: "positional animation", error: clipGap(file) ?? "Missing animation",
      });
      return false;
    }
    if(!current) {
      const request: { status: "loading" | "ready" | "missing" } = { status: "loading" };
      this.positionalLoads.set(file,request);
      this.stageClips(request,new Map([[file,"missing" as const]]),gap=>{request.status=gap ?? "ready";});
    }
    return false;
  }

  private preflightOption(pair: Engagement, files: readonly number[], label: string): "loading" | "missing" | null {
    const status = this.optionLoads.get(pair);
    if (status === undefined) {
      this.optionLoads.set(pair,"loading");
      this.stageClips(pair,new Map(files.map(file=>[file,label] as const)), gap => {
        this.optionLoads.set(pair,gap ? "missing" : null);
      });
      return "loading";
    }
    if (status === "missing") this.stop(pair.actor,`Missing lock-up ${label}`);
    if (status !== "loading") this.optionLoads.delete(pair);
    return status;
  }

  selectionPending(w: Wrestler): boolean {
    return (w.state === STATE.WEAK_STRIKE && this.combat.strikes.isPending(w))
      || (w.state === STATE.GRAPPLE_ATTEMPT && !w.runningGrappleAttempt && this.grapples.grabAttempt(w)?.strong === null);
  }

  submissionNoCrawl(pair: Engagement): boolean | null {
    const move = this.mat.activeMove(pair.actor);
    return move && move.record !== null ? (combatCatalog.records.get(move.record)?.noCrawlToTheRopes ?? false) : null;
  }

  cancelPendingDecision(w: Wrestler, match: Match): void {
    this.grapples.discardRunningRequests(w);
    this.turnbuckle.discardDiveRequest(w);
    const loading = this.runningLoads.get(w);
    if (loading) this.loadingMoves.delete(loading);
    this.runningLoads.delete(w);
    if (this.selectionPending(w)) {
      match.setState(w, STATE.STANDING);
    }
  }

  canStartSandboxPin(actor:Wrestler):boolean {
    const body=actor.body,target=body?.focus;
    return Boolean(actor.state===STATE.STANDING && !actor.engagement && body && target?.body?.available
      && target.state===STATE.LYING && !target.engagement && !target.posture.sitting && !target.posture.faceDown
      && (body.loc.bits & target.body.loc.bits) && distance(body.pelvis,target.body.pelvis)<GROUND_GRAPPLE_RANGE);
  }

  startSandboxPin(actor:Wrestler,match:Match):void {
    if(this.canStartSandboxPin(actor))this.mat.startPin(actor,actor.body!.focus!,match);
  }

  private preflightGroundMove(pair:Engagement,owner:Wrestler,attack:AttackMove):"loading"|"missing"|null {
    this.selectedMoves.set(pair, this.moveIdentity(owner, attack));
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC §11 Q3.
    const current=this.groundLoads.get(pair);
    if(current?.slot===attack.slot)return current.result;
    this.clipFailures.delete(pair);
    const files=groundGrappleClips(owner.moveset!,attack,combatCatalog);
    if(!files)return "missing";
    const request:{slot:number;result:"loading"|"missing"|null}={slot:attack.slot,result:"loading"};
    this.groundLoads.set(pair,request);
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D6.
    const dependency=owner===pair.receiver && pair.reversal.reversed ? "ground reversal" : "ground move";
    this.stageClips(pair,new Map(files.map(file=>[file,dependency] as const)),gap=>{
      request.result=gap ? "missing" : null;
    },request);
    return "loading";
  }

  private preflightMove(pair:Engagement,choice:LockupMoveChoice,attack:AttackMove,carry?:CarryPlan)
    :"loading"|FrontClipGap|"lock-up carry playback"|null {
    this.selectedMoves.set(pair, this.moveIdentity(choice.owner, attack));
    const current=this.moveLoads.get(pair);
    if(current?.slot===choice.slot) {
      if(current.result!=="loading")this.moveLoads.delete(pair);
      return current.result;
    }
    if(elevatedCornerStarts.has(attack.master.actorFile)) {
      const route=elevatedCornerStart(attack.master.actorFile,attack.record.flags);
      if(!route || !pair.hold.turnbuckle || pair.corner===null || route.side!==(pair.hold.back?"back":"front")) {
        return "lock-up move";
      }
    }
    const reversal=this.reversals.lockupReversal(pair,choice,attack);
    const ending=(actor:Wrestler,receiver:Wrestler)=>({
      actor:chainSide(actor.moveset!,actor.profile), receiver:chainSide(receiver.moveset!,receiver.profile),
    });
    const files=new Map<number,FrontClipGap|"lock-up carry playback">();
    const moveset=choice.owner.moveset!;
    if(reversal?.kind!=="immediate") {
      // HANDLING-STATES-SPEC HS-D4/HS-D10: a carry ends through its finish, so only the lift pair is planned here.
      const original=frontGrappleClips(moveset,attack,combatCatalog,"lock-up move",reversal || carry?null:ending(pair.actor,pair.receiver));
      if("gap" in original)return original.gap;
      for(const [file,gap] of original.files)files.set(file,gap);
      if(carry && !reversal) {
        const {loop,finish}=carry.definition;
        for(const file of [...loop,...finish]) {
          if(clipGap(file))return "lock-up carry playback";
          files.set(file,"lock-up carry playback");
        }
      }
    }
    if(reversal) {
      const owner=reversal.kind==="immediate"?pair.receiver.moveset!:moveset;
      const variant=owner.capabilities.has(reversal.slot) && availableAttack(owner,reversal.slot,combatCatalog);
      if(!variant || reversal.kind==="frontSwap" && reversal.swapFrame>=combatCatalog.clip(attack.master.actorFile).length)return "lock-up reversal";
      const reversed=frontGrappleClips(owner,variant,combatCatalog,"lock-up reversal",ending(pair.receiver,pair.actor));
      if("gap" in reversed)return reversed.gap;
      for(const [file,gap] of reversed.files)if(!files.has(file))files.set(file,gap);
    }
    // Every selection stages for one update, including a warm cache. Match time
    // is paused between those updates while the browser fetches the selected files.
    const request:{slot:number;result:"loading"|FrontClipGap|"lock-up carry playback"|null}={slot:choice.slot,result:"loading"};
    this.clipFailures.delete(pair);
    this.moveLoads.set(pair,request);
    this.stageClips(pair,files,gap=>{request.result=gap;});
    return "loading";
  }

  private returnHold(pair:Engagement):HoldBits {
    const actor=pair.actor.body!,receiver=pair.receiver.body!;
    const towardActor=bearing({x:actor.position.x-receiver.position.x,z:actor.position.z-receiver.position.z});
    // UNVERIFIED: back-corner-counter-packet §7.12. Preserve corner context
    // only while the new receiver is still in range and aligned with the pad.
    const back=Math.abs(angleDifference(towardActor,receiver.yaw))>90;
    const turnbuckle=pair.hold.turnbuckle && this.geometry.corners.some(corner=>
      distance(corner,receiver.position)<=movementData.cornerRadii[2] &&
      Math.abs(angleDifference(receiver.yaw+(back?0:180),bearing(corner)))<=45);
    return {...pair.hold,back,turnbuckle};
  }

  private stageClips<Gap extends string>(pair:object,files:ReadonlyMap<number,Gap>,complete:(gap:Gap|null)=>void,loadingKey=pair):void {
    this.loadingMoves.add(loadingKey);
    const entries=[...files];
    void Promise.allSettled(entries.map(async ([file])=>this.loadMoveClips([file]))).then(results=>{
      if (!this.loadingMoves.has(loadingKey)) return;
      const failed=results.findIndex(result=>result.status==="rejected");
      const rejected = results[failed];
      if (rejected?.status === "rejected") {
        const [file, dependency] = entries[failed];
        this.clipFailures.set(pair, Object.freeze({
          file, path: clipPath(file), dependency,
          error: rejected.reason instanceof Error ? rejected.reason.message : String(rejected.reason),
        }));
      }
      complete(failed===-1 ? null : entries[failed][1]);
      this.loadingMoves.delete(loadingKey);
    });
  }

  private stop(w:Wrestler,reason:string|null=null, failure = w.engagement ? this.clipFailures.get(w.engagement) : undefined):void {
    if(this.handoff!==null) return;
    this.handoff=w.index;this.handoffState=w.state;this.handoffReason=reason;
    const clip = failure?.file ?? w.body?.animation?.clip.file ?? null;
    this.gap = Object.freeze({
      reason: reason ?? (this.nextSlot === null ? "Unresolved move handoff" : `Missing continuation slot ${this.nextSlot}`),
      participant: w.index, state: w.state, frame: w.frame, move: this.activeMove(w),
      clip,
      path: failure?.path ?? (clip === null ? null : clipPath(clip)),
      dependency: failure?.dependency ?? reason?.replace(/^Missing /, "") ?? null,
      error: failure?.error ?? null,
    });
    this.onGap?.(this.gap);
  }
  private matGap(w:Wrestler,match:Match,gap:string):void {
    // Let an already-armed automatic strike resolve before pausing its target's missing selector.
    if(!this.combat?.strikes.isLinkedTarget(w,match))this.stop(w,`Missing ${gap}`);
  }
  private standingCounterGap(w: Wrestler, file: number, error: unknown): void {
    const dependency="standing counter playback";
    this.onGap?.(Object.freeze({
      reason:"Missing " + dependency,participant:w.index,state:w.state,frame:w.frame,move:this.activeMove(w),
      clip:file,path:clipPath(file),dependency,error:error instanceof Error ? error.message : String(error),
    }));
  }
  reset():void {
    this.spirit.reset();this.condition.reset();this.mat.reset();
    this.discardLoads();
    for (const [file, request] of this.positionalLoads) {
      if (request.status !== "ready") this.positionalLoads.delete(file);
    }
    this.sandboxRefereeCount=null;
    this.gap=null;
    this.runningGrappleGap=null;
    this.handoff=null;this.handoffState=null;this.nextSlot=null;this.handoffReason=null;
    this.strikeEffects=0;this.pairedEffects=0;this.wrenchEffects=0;this.blockEffects=0;this.freshCuts=0;
  }
}
