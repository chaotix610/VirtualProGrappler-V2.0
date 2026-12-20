/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/grapples.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import type { CarryPlan } from "./carries";
import { bothOnFloor, grabContacts } from "./frontLockup";
import type { Engagement } from "./Engagement";
import { heading, rotate } from "./geometry";
import type { Vec2 } from "./geometry";
import { grabTiming, inGrabWindow, lockupPickDuration } from "./grappleRules";
import type { LockupMoveChoice, LockupPick } from "./grappleRules";
export type { LockupPick } from "./grappleRules";
import { BUTTON, DPAD } from "./input/buttons";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { isDownedMatContact } from "./matSelectors";
import type { PairedMoves } from "./pairedMoves";
import { dazedButton } from "./reversalRules";
import type { StateRegistry } from "./stateRegistry";
import { standingPairEntry, sweptGrabContact } from "./standingCounters";
import type { PerchApproach, StandingCounters, StandingCounterTarget, WhipCatchAttempt } from "./standingCounters";
import { humanRunningGrappleOnly, isRunningGrappleTarget, runningGrappleContact, runningGrappleRecoveryFiles, runningGrappleSelection, runningGrappleSlot } from "./runningGrapples";
import type { RunningGrappleAttempt, RunningGrappleOptions } from "./runningGrapples";
import { inHitWindow } from "./strikeGeometry";
import { inTransition } from "./transitions";
import type { Wrestler } from "./Wrestler";
import type { MotionUpdate } from "./Engagement";
import { STATE } from "./types";

export type HoldBits = Engagement["hold"];
export type ContactHold = Pick<HoldBits, "back" | "turnbuckle" | "defenderOnApron" | "attackerOnApron">;
export interface GrabContact { readonly target: Wrestler; readonly hold: ContactHold }
export interface LockupPlayback { readonly file: number; readonly loop: boolean; readonly rootMotion: boolean }
interface ReleasePlayback extends LockupPlayback { readonly followThrough?: number }
export interface LockupSetup {
  readonly actor: LockupPlayback;
  readonly receiver: LockupPlayback;
  /** Each member is positioned in his own turn; progress is 1..6 during positioning. */
  readonly position: (member: Wrestler, pair: Engagement, progress: number, match: Match) => void;
  readonly onEnter?: () => void;
  /** Captured ring corner c0..c3 when anchored in a true corner lock-up. */
  readonly corner?: number | null;
  /** Rope side at the receiver's back when a front rope-lean hold begins. */
  readonly ropeLeanSide?: number | null;
}
export interface LockupClimb {
  readonly actor: LockupPlayback;
  readonly receiver: LockupPlayback;
}
export type LockupOptionAction = () => "loading" | "missing" | void;
export type LockupRelease =
  | {
    readonly immediate?: false;
    readonly actor: ReleasePlayback;
    readonly receiver: ReleasePlayback;
    readonly rebaseStance?: boolean;
  }
  | {
    readonly immediate: true;
    readonly actorState: number;
    readonly receiverState: number;
    readonly rebaseStance?: boolean;
  };
/**
 * CPU-SPEC M10-03: the public lock-up phase and visible pair variation. It
 * deliberately omits the pick timer, pending move and reversal flags.
 */
export interface LockupPhaseSnapshot {
  readonly phase: "positioning" | "picking" | "setup" | "releasing";
  /** Completed positioning updates (1..6), 6 once picking. */
  readonly positionAge: number;
  readonly corner?: number | null;
  readonly variant: {
    readonly strong: boolean;
    readonly back: boolean;
    readonly turnbuckle: boolean;
    readonly defenderOnApron: boolean;
    readonly attackerOnApron: boolean;
  };
}
export type GrappleGap = "grab contact" | "grab response" | "lock-up setup" | "lock-up release" |
  "lock-up option" | "lock-up walking" | "outside substitution" | "lock-up move" | "lock-up reversal" |
  "lock-up continuation" | "lock-up spin re-entry" | "lock-up carry playback" | "pin playback" | "ground grapple";

export interface GrappleOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly moves: PairedMoves;
  readonly standingCounters?: StandingCounters;
  readonly running?: RunningGrappleOptions;
  readonly special: (w: Wrestler) => boolean;
  /** Null = missing geometry; [] = verified search with no contact. Array order is supplied, not invented. */
  readonly contacts: (grabber: Wrestler, match: Match) => readonly GrabContact[] | null;
  readonly lockup: (actor: Wrestler, receiver: Wrestler, hold: Readonly<HoldBits>, match: Match) => LockupSetup | null;
  readonly release: (pair: Engagement, match: Match) => LockupRelease | null;
  readonly pick: (pair: Engagement, match: Match) => LockupPick;
  /** Milestone 7 owns counter rolls and exceptional/role-swapped grab connections. */
  readonly grabResponse: (grabber: Wrestler, contact: GrabContact, match: Match, running?: boolean) => (() => void) | false | null;
  readonly checkReversal: (defender: Wrestler, pair: Engagement, match: Match) => void;
  readonly reversedMove: (pair: Engagement, choice: LockupMoveChoice, match: Match) => (() => void) | false | null;
  /**
   * A loading pick stays latched, with its reversal roll and pick timer held. A carry plan adds its loop
   * and finish pairs to the lift (HANDLING-STATES-SPEC HS-D4).
   */
  readonly moveResources?: (pair: Engagement, choice: LockupMoveChoice, attack: AttackMove, carry?: CarryPlan) => "loading" | GrappleGap | null;
  /** Optional committed setup/climb phase inside 81/82 before launching 85/86 (Package K). */
  readonly moveSetup?: (pair: Engagement, choice: LockupMoveChoice, attack: AttackMove) => LockupClimb | null;
  readonly option: (pair: Engagement, pick: Extract<LockupPick, {kind:"option"}>, match: Match) => LockupOptionAction | null;
  readonly updateOption?: (w: Wrestler, match: Match) => void;
  /** MOVEMENT §3.7 stand-in: a shared translation at the attacker's walking speed. */
  readonly walkDelta: (pair: Engagement, match: Match) => Vec2 | null;
  readonly outsideSlot: (pair: Engagement, move: AttackMove, match: Match) => number | null;
  /**
   * HANDLING-STATES-SPEC §3: null for a record without 0x1800; "missing" for one without a CARRIES entry or
   * an owner continuation slot; otherwise the loop and finish that follow the lift.
   */
  readonly carry?: (pair: Engagement, attack: AttackMove, owner: Wrestler) => CarryPlan | "missing" | null;
  readonly divertToStrike: (w: Wrestler, match: Match) => void;
  readonly groundGrapple?: (actor: Wrestler, target: Wrestler, match: Match) => boolean;
  /** True commits a traced ringside pair, false continues ordinary contact, and "miss" skips the contact. */
  readonly ringsideGrab?: (actor: Wrestler, contact: GrabContact, match: Match) => boolean | "miss";
  readonly missing: (w: Wrestler, gap: GrappleGap, match: Match) => void;
  readonly afterUpdate?: MotionUpdate;
}

interface Grab {
  readonly specialAtGrab: boolean;
  strong: boolean | null;
  windowAt: number | null;
  contactPending: boolean;
  target?: StandingCounterTarget | null;
  catch?: WhipCatchAttempt;
  running?: RunningGrappleAttempt;
  approach?: PerchApproach;
}
interface Lockup {
  readonly setup: LockupSetup;
  readonly createdAt: number;
  positionAge: number;
  phase: "positioning" | "picking" | "setup" | "releasing";
  pendingChoice: LockupMoveChoice | null;
  pendingOption: LockupOptionAction | null;
  setupStartedAt: number;
  setupDone: [boolean, boolean];
  setupAction: (() => void) | null;
  immediateRelease: { readonly actorState: number; readonly receiverState: number; readonly rebaseStance: boolean } | null;
  releaseDone: [boolean, boolean];
  releaseFollowThrough: [number | undefined, number | undefined];
  rebaseStance: boolean;
  walk: Vec2;
  walkTick: number;
}

interface RunningGrappleRequest {
  readonly revision: number;
  readonly attempt: RunningGrappleAttempt;
  status: "loading" | "ready" | "missing";
}

function freshHold(): HoldBits {
  return {strong:false,back:false,turnbuckle:false,defenderOnApron:false,attackerOnApron:false,
    specialAtGrab:false,specialRequested:false,swapped:false,whipMode:false};
}

/** Blueprint §§5.2–5.4: ordinary grab -> lock-up -> numeric move, with explicit later-owner hooks. */
export class Grapples {
  private readonly grabs = new WeakMap<Wrestler, Grab>();
  private runningRequests = new WeakMap<Wrestler, RunningGrappleRequest>();
  private readonly locks = new WeakMap<Engagement, Lockup>();
  private readonly prepared = new WeakMap<Wrestler, {setup: LockupSetup; actor: Wrestler}>();
  private readonly processedAt = new WeakMap<Wrestler, number>();
  private readonly gaps = new WeakMap<Wrestler, GrappleGap>();

  constructor(private readonly options: GrappleOptions) {
    options.states.define({id:80,name:"grapple attempt",parent:"Engaged.Grab",enter:(w,m)=>{
      this.assertReady(w);
      this.grabs.set(w,{specialAtGrab:options.special(w),strong:null,windowAt:null,contactPending:false});
      m.setState(w,80,1);
    },update:(w,m)=>{
      this.grab(w,m);
      if(!this.grabs.get(w)?.approach)options.afterUpdate?.(w,m,w.engagement ? "sides" : undefined);
    },exit:w=>{w.runningGrappleAttempt=false;this.grabs.delete(w);this.gaps.delete(w);}});
    for(const [id,name] of [[81,"lock-up attacker"],[82,"lock-up defender"]] as const) {
      options.states.define({id,name,parent:"Engaged.LockUp",paired:true,enter:w=>{
        const prepared=this.prepared.get(w);
        if(!prepared)throw new Error("Enter lock-ups through Grapples.prepareLockup");
        this.play(w,w===prepared.actor?prepared.setup.actor:prepared.setup.receiver);
        this.prepared.delete(w);
      },update:(w,m)=>this.locked(w,m),exit:w=>{this.gaps.delete(w);}});
    }
    for(const [id,name] of [[85,"performing a move"],[86,"receiving a move"],
      [STATE.WHIP_CATCH_ACTOR,"performing a whip catch"],[STATE.WHIP_CATCH_RECEIVER,"receiving a whip catch"],
      [STATE.PERCH_GRAB_ACTOR,"performing a perch grab"],[STATE.PERCH_GRAB_RECEIVER,"receiving a perch grab"]] as const) {
      options.states.define({id,name,parent:"Engaged.Move",paired:true,enter:w=>options.moves.enter(w),update:(w,m)=>{
        if(!this.once(w,m))return;
        options.moves.update(w,m);
      },exit:w=>{this.gaps.delete(w);}});
    }
  }

  pending(w: Wrestler): GrappleGap | null { return this.gaps.get(w) ?? null; }

  catchTarget(w: Wrestler): Wrestler | null {
    return this.grabs.get(w)?.catch?.target.target ?? null;
  }

  runningMove(w: Wrestler): AttackMove | null {
    const request = this.runningRequests.get(w);
    return this.grabs.get(w)?.running?.start ??
      (request?.revision === w.stateRevision && request.status === "loading" ? request.attempt.start : null);
  }

  discardRunningRequests(w?: Wrestler): void {
    if (w) this.runningRequests.delete(w);
    else this.runningRequests = new WeakMap();
  }

  runningContactTarget(w: Wrestler): Wrestler | null {
    const request = this.runningRequests.get(w);
    return request?.revision === w.stateRevision && request.attempt.atContact && request.status !== "missing"
      ? request.attempt.target : null;
  }

  requestRunning(w: Wrestler, match: Match, held: boolean): boolean {
    const { running, catalog } = this.options, body = w.body;
    if (!running || !w.moveset || w.state !== STATE.RUNNING || w.engagement || !body?.animation ||
      body.run.bits & 0x20 || w.hasWeapon) return false;
    const allowed = running.allowed ?? humanRunningGrappleOnly;
    const staged = this.runningRequests.get(w);
    if (staged?.revision === w.stateRevision) {
      if (!allowed(w, staged.attempt.slot)) {
        this.runningRequests.delete(w);
        return false;
      }
      if (staged.status === "loading") return true;
      if (staged.status === "missing" && held) return false;
      this.runningRequests.delete(w);
      const { attempt } = staged;
      if (staged.status === "missing" || !isRunningGrappleTarget(w, attempt.target)) return false;
      if (attempt.atContact && !runningGrappleContact(w, attempt.target, running.runStep(w), running.geometry)) return false;
      const contactPelvis = attempt.atContact ? body.pelvis : null;
      const player = this.player({ file: attempt.timing.file, loop: false, rootMotion: true });
      // Enter the authored contact portion when the run already supplied the approach travel.
      if (attempt.atContact) player.elapsed = attempt.timing.windowBegin - 1;
      match.setState(w, STATE.GRAPPLE_ATTEMPT);
      this.grabs.get(w)!.running = attempt;
      w.runningGrappleAttempt = true;
      body.animation = player;
      w.frame = player.frame;
      if (contactPelvis) body.rebasePelvis(contactPelvis);
      running.clearRun(w);
      match.setState(w, STATE.GRAPPLE_ATTEMPT, 3);
      return true;
    }
    const target = body.focus;
    const fresh = w.control.kind === "human" && match.tick > body.run.startedAt && Boolean(w.pad.pressed & BUTTON.A);
    if ((!held && !fresh) || !target || !isRunningGrappleTarget(w, target)) return false;
    const atContact = fresh && runningGrappleContact(w, target, running.runStep(w), running.geometry);
    if (!held && !atContact) return false;
    const slot = runningGrappleSlot(w, target);
    if (!allowed(w, slot)) return false;
    const selection = runningGrappleSelection(w.moveset, slot, catalog);
    if (!selection || !running.reviewedPlacement(selection.move.master.receiverFile)) return false;
    const timing = running.timings.get(selection.start.master.actorFile);
    const actorTiming = running.timings.get(selection.move.master.actorFile);
    if (!timing || !actorTiming) return false;
    const attempt = { ...selection, target, timing, atContact, previous: null, contacted: false };
    const request: RunningGrappleRequest = { revision: w.stateRevision, attempt, status: "loading" };
    this.runningRequests.set(w, request);
    running.stage(w, selection, match.tick, ready => { request.status = ready ? "ready" : "missing"; });
    return true;
  }

  grabAttempt(w: Wrestler): { readonly strong: boolean | null; readonly specialAtGrab: boolean; readonly windowAt: number | null } | null {
    const grab = this.grabs.get(w);
    return grab ? { strong: grab.strong, specialAtGrab: grab.specialAtGrab, windowAt: grab.windowAt } : null;
  }

  /** Read-only lock-up phase for perception; null when the pair is not a live lock-up. */
  lockupPhase(pair: Engagement): LockupPhaseSnapshot | null {
    const lock = this.locks.get(pair);
    if (!lock || pair.kind !== "lockup" || pair.actor.state !== 81 || pair.receiver.state !== 82) return null;
    const {strong,back,turnbuckle,defenderOnApron,attackerOnApron} = pair.hold;
    return Object.freeze({
      phase: lock.phase,
      positionAge: lock.positionAge,
      corner: pair.corner,
      variant: Object.freeze({strong,back,turnbuckle,defenderOnApron,attackerOnApron}),
    });
  }

  request(w: Wrestler, match: Match): boolean {
    if(w.state!==1 || w.engagement)return false;
    const target=w.body?.focus;
    if(target && isDownedMatContact(w,target)) {
      if(this.options.groundGrapple)return this.options.groundGrapple(w,target,match);
      this.missing(w,"ground grapple",match);return true; // Milestone 8 owns 70/71.
    }
    const captured=this.options.standingCounters?.capture(w,false);
    match.setState(w,80);
    this.grabs.get(w)!.target=captured;
    this.grab(w,match);
    return true;
  }

  requestSpecialCatch(w: Wrestler, match: Match): boolean {
    const counters=this.options.standingCounters;
    if(!counters || !this.options.special(w))return false;
    const target=counters.capture(w,true);
    if(target?.kind!=="runner")return false;
    const attempt=counters.catchAttempt(w,target,false,true);
    if(!attempt)return false;
    match.setState(w,80);
    const grab=this.grabs.get(w)!;
    grab.strong=false;
    this.playCatch(w,grab,attempt,match);
    this.grab(w,match);
    return true;
  }

  prepareLockup(actor: Wrestler, receiver: Wrestler, hold: Readonly<HoldBits>, match: Match, existing?: Engagement,
    setupGap: "lock-up setup" | "lock-up spin re-entry" = "lock-up setup"): (() => Engagement) | null {
    this.assertReady(actor);this.assertReady(receiver);
    for(const w of [actor,receiver])if(match.wrestlers[w.index]!==w)throw new Error("Lock-up members belong to another match");
    if(actor===receiver || (actor.engagement && actor.engagement!==existing) || (receiver.engagement && receiver.engagement!==existing))throw new Error("Lock-up requires two available members");
    const setup=this.options.lockup(actor,receiver,hold,match);
    if(!setup){this.missing(actor,setupGap,match);return null;}
    this.player(setup.actor);this.player(setup.receiver);
    return ()=>{
      this.prepared.set(actor,{setup,actor});this.prepared.set(receiver,{setup,actor});
      const pair=match.pair("lockup",actor,81,receiver,82,existing);
      Object.assign(pair.hold,hold);
      Object.assign(pair.reversal,{rolled:false,reversed:false,frontPending:false,swapDone:false});
      pair.corner=setup.corner??null;
      pair.ropeLeanSide=setup.ropeLeanSide??null;
      pair.move=null;pair.pickTimer=lockupPickDuration(hold.strong,this.options.special(receiver));
      const alreadyUpdated=[actor,receiver].some(w=>this.processedAt.get(w)===match.tick || this.options.moves.hasUpdated(w,match.tick));
      this.locks.set(pair,{setup,createdAt:alreadyUpdated?match.tick:-1,positionAge:0,phase:"positioning",pendingChoice:null,pendingOption:null,
        setupStartedAt:-1,setupDone:[false,false],setupAction:null,immediateRelease:null,
        releaseDone:[false,false],releaseFollowThrough:[undefined,undefined],rebaseStance:false,walk:{x:0,z:0},walkTick:-1});
      setup.onEnter?.();
      actor.body!.commitPose(true);
      receiver.body!.commitPose(true);
      this.gaps.delete(actor);this.gaps.delete(receiver);
      return pair;
    };
  }

  private grab(w: Wrestler, match: Match): void {
    if(!this.once(w,match))return;
    const grab=this.grabs.get(w);if(!grab)throw new Error("Missing grapple attempt");
    if (grab.running) {
      this.advanceRunning(w, grab.running, match);
      return;
    }
    const apron=w.body!.loc.bits===LOCATION.APRON;
    const counters=this.options.standingCounters;
    if(grab.approach) {
      if(counters!.advancePerch(w,grab.approach,match)==="miss")this.miss(w,match);
      return;
    }
    if(grab.strong===null) {
      if((w.pad.down|w.pad.pressed)&BUTTON.B){this.options.divertToStrike(w,match);return;}
      const decision=w.pad.tapHold(BUTTON.A);
      if(decision==="pending")return;
      grab.strong=decision==="hold";
      const attempt=grab.target?.kind==="runner" && counters?.catchAttempt(w,grab.target,grab.strong,false);
      if(attempt)this.playCatch(w,grab,attempt,match);
      else {
        const file=apron?(grab.strong?11903:11902):(grab.strong?11893:11892);
        const clip=this.options.clips.get(file);
        if(clip.length!==grabTiming(grab.strong,apron).length)throw new Error("Grab animation clock contradicts its contact window");
        // UNVERIFIED: apron-lockup-m9-packet §8.4. Play apron attempts on their track without a lunge.
        this.play(w,{file,loop:false,rootMotion:!apron});match.setState(w,80,3);
      }
    }
    if(grab.catch) {
      this.advance(w);
      const {windowBegin,windowEnd,length}=grab.catch.timing;
      match.setState(w,80,inHitWindow(w.frame,windowBegin,windowEnd,length)?4:3);
      if(counters!.connectCatch(w,grab.catch,match))return;
      if(w.body!.animation!.done)this.miss(w,match);
      return;
    }
    if(!grab.contactPending)this.advance(w);
    if(inGrabWindow(grab.strong,w.frame,apron)) {
      if(grab.windowAt===null)grab.windowAt=match.tick;
      match.setState(w,80,4);
      if(grab.target?.kind==="perch") {
        const approach=counters!.perchApproach(w,grab.target);
        if(approach) {
          grab.approach=approach;
          if(counters!.advancePerch(w,approach,match)==="miss")this.miss(w,match);
        }
        return;
      }
      grab.contactPending=true;
      const contacts=this.options.contacts(w,match);
      if(contacts===null){this.missing(w,"grab contact",match);return;}
      this.gaps.delete(w);
      for(const contact of contacts) {
        const target=contact.target;
        if(target===w || match.wrestlers[target.index]!==target || target.engagement || !target.body?.available ||
          target.runningGrappleAttempt || inTransition(target))continue;
        const ringside=this.options.ringsideGrab?.(w,contact,match);
        if(ringside==="miss")continue;
        if(ringside)return;
        const other=this.grabs.get(target);
        const exceptional=target.state===107 || [50,51,53].includes(target.state) &&
          (dazedButton(target.pad,BUTTON.L) || dazedButton(target.pad,BUTTON.A)) ||
          target.state===80 && target.step===4 && other?.windowAt!==null && other?.windowAt!==undefined && match.tick-other.windowAt<3;
        if(exceptional) {
          const response=this.options.grabResponse(w,contact,match);
          if(response===null){if(!this.pending(w) && !this.pending(target))this.missing(w,"grab response",match);return;}
          if(response){response();return;}
        }
        const hold={...freshHold(),...contact.hold,strong:grab.strong,specialAtGrab:grab.specialAtGrab};
        const start=this.prepareLockup(w,target,hold,match);
        if(!start)return;
        start();return;
      }
      grab.contactPending=false;
    }
    else if(w.step===4)match.setState(w,80,3);
    if(w.body!.animation!.done)this.miss(w,match);
  }

  private advanceRunning(w: Wrestler, attempt: RunningGrappleAttempt, match: Match): void {
    if (attempt.atContact && w.frame === attempt.timing.windowBegin - 1 &&
      this.connectRunning(w, attempt, match, true)) return;
    this.advance(w);
    const { windowBegin, windowEnd, length } = attempt.timing;
    const inWindow = inHitWindow(w.frame, windowBegin, windowEnd, length);
    match.setState(w, STATE.GRAPPLE_ATTEMPT, inWindow ? 4 : 3);
    if (inWindow && !attempt.contacted && this.connectRunning(w, attempt, match)) return;
    if (w.body!.animation!.done) this.miss(w, match);
  }

  private connectRunning(actor: Wrestler, attempt: RunningGrappleAttempt, match: Match, atContact = false): boolean {
    const { target, move, start } = attempt;
    const { geometry, timings, reviewedPlacement, endingReady, clearRun, runStep } = this.options.running!;
    if (!isRunningGrappleTarget(actor, target)) {
      attempt.previous = null;
      return false;
    }
    const body = actor.body!;
    if (atContact) {
      if (!runningGrappleContact(actor, target, runStep(actor), geometry)) return false;
    } else {
      const current = { actor: body.joints, runner: target.body!.joints };
      const previous = attempt.previous;
      attempt.previous = current;
      const contact = grabContacts(actor, [target], geometry)?.[0];
      // The sweep sees the target moving opposite the attempt heading in the actor's frame.
      if (!contact && !(previous && sweptGrabContact(previous, current, body.yaw, heading(body.yaw + 180)))) return false;
    }
    attempt.contacted = true;

    // UNVERIFIED: RUNNING-GRAPPLE-SPEC RG-D8
    if (target.state === STATE.GRAPPLE_BLOCK && move.slot === 104) {
      const response = this.options.grabResponse(actor, {
        target, hold: { back: false, turnbuckle: false, attackerOnApron: false, defenderOnApron: false },
      }, match, true);
      if (response) { response(); return true; }
      if (response === null) return false;
    }

    const { actorFile, receiverFile } = move.master;
    const actorTiming = timings.get(actorFile), receiverTiming = timings.get(receiverFile);
    const placement = reviewedPlacement(receiverFile);
    if (!actorTiming || !receiverTiming || !placement) return false;
    const recoveryFiles = runningGrappleRecoveryFiles(actor.moveset!, move, actorTiming.endCode, receiverTiming.endCode, this.options.catalog);
    if (!recoveryFiles || !endingReady(recoveryFiles)) return false;
    const actorClip = this.options.clips.get(actorFile), receiverClip = this.options.clips.get(receiverFile);
    if (actorClip.length !== actorTiming.length || actorClip.endCode !== actorTiming.endCode ||
      receiverClip.length !== receiverTiming.length || receiverClip.endCode !== receiverTiming.endCode) return false;
    // VPG design: RUNNING-GRAPPLE-SPEC RG-D4 (approved 50 cm bound).
    const entry = standingPairEntry(actor, target, actorClip, receiverClip, placement, geometry, 50);
    if (!entry) return false;
    this.options.moves.prepare(actor, move, actor, target, match, STATE.MOVE_ACTOR, STATE.MOVE_RECEIVER,
      undefined, "running", null, undefined, placement, entry, start.record)();
    clearRun(target);
    return true;
  }

  private playCatch(w: Wrestler, grab: Grab, attempt: WhipCatchAttempt, match: Match): void {
    grab.catch=attempt;
    this.play(w,{file:attempt.file,loop:false,rootMotion:true});
    match.setState(w,80,3);
  }

  private miss(w: Wrestler, match: Match): void {
    // UNVERIFIED: HFSM-BLUEPRINT §5.2: approved missed-grab fallback through state 48.
    const body=w.body!,clip=body.animation!.clip;
    body.yaw+=clip.endTurn;
    body.loc.applyCode(clip.locationCode??0,body.position);
    w.setEndPosture(clip.endCode);
    match.setState(w,48);
  }

  private locked(w: Wrestler, match: Match): void {
    if(!this.once(w,match))return;
    const pair=w.engagement!,lock=this.locks.get(pair);
    if(pair.kind==="option") {
      if(!this.options.updateOption){this.missing(w,"lock-up option",match);return;}
      this.options.updateOption(w,match);
      return;
    }
    if(!lock)throw new Error("Missing lock-up clock");
    const actor=w===pair.actor,index=actor?0:1;
    const lockBoundary=bothOnFloor(pair.actor,pair.receiver) ? "shared" : "sides";
    if(lock.phase==="releasing") {
      const body=w.body!;
      if(lock.immediateRelease) {
        body.previousPosition={...body.position};body.previousYaw=body.yaw;
        if(!actor)this.finishImmediateRelease(pair,lock,match);
        return;
      }
      if(lock.releaseDone[index]) {
        body.previousPosition={...body.position};body.previousYaw=body.yaw;
      }
      const ended=!lock.releaseDone[index] && this.advance(w);
      const anchored=pair.hold.turnbuckle || pair.hold.attackerOnApron || pair.hold.defenderOnApron;
      this.options.afterUpdate?.(w,match,anchored ? "sides" : "shared");
      if(ended) {
        const clip=body.animation!.clip;
        const continuation=lock.releaseFollowThrough[index];
        if(continuation!==undefined) {
          lock.releaseFollowThrough[index]=undefined;
          const endpoint=body.pelvis;
          body.yaw+=clip.endTurn;
          body.animation=body.animation!.continueWith(this.options.clips.get(continuation));
          body.rebasePelvis(endpoint);
          w.frame=0;
        } else {
          lock.releaseDone[index]=true;
        }
      }
      // Finish on the receiver's turn so both members enter 48 before either advances it.
      if(!actor && lock.releaseDone[0] && lock.releaseDone[1])this.finishRelease(pair,lock,match);
      return;
    }
    if(lock.phase==="setup") {
      const body=w.body!;
      if(match.tick===lock.setupStartedAt || lock.setupDone[index]) {
        body.previousPosition={...body.position};body.previousYaw=body.yaw;
      } else if(this.advance(w)) {
        lock.setupDone[index]=true;
      }
      this.options.afterUpdate?.(w,match,"sides");
      if(!actor && lock.setupDone[0] && lock.setupDone[1]) {
        const start=lock.setupAction!;
        lock.setupAction=null;
        start();
      }
      return;
    }
    if(!actor) {
      if(lock.pendingChoice || lock.pendingOption || this.pending(pair.actor))return;
      this.options.checkReversal(w,pair,match);
    }
    if(lock.phase==="positioning") {
      if(match.tick===lock.createdAt)return;
      if(actor)lock.positionAge++;
      this.advance(w);
      lock.setup.position(w,pair,lock.positionAge,match);
      this.options.afterUpdate?.(w,match,lockBoundary);
      if(!actor && lock.positionAge===6)lock.phase="picking";
      return;
    }
    if(actor) {
      this.gaps.delete(w);
      if(lock.pendingOption) {
        this.applyOption(w,lock,lock.pendingOption,match);
        return;
      }
      const revision=w.stateRevision;
      if(pair.pickTimer===0){this.beginRelease(pair,lock,match);return;}
      const pick=lock.pendingChoice ? {kind:"move",choice:lock.pendingChoice} as const : this.options.pick(pair,match);
      if(pick.kind==="release"){pair.pickTimer=0;this.beginRelease(pair,lock,match);return;}
      if(pick.kind==="option") {
        const action=this.options.option(pair,pick,match);
        if(!action){this.missing(w,"lock-up option",match);return;}
        this.applyOption(w,lock,action,match);
        return;
      }
      if(pick.kind==="move") {
        const action=this.prepareMove(pair,lock,pick.choice,match);
        if(action==="loading"){lock.pendingChoice=pick.choice;return;}
        lock.pendingChoice=null;
        if(action){action();return;}
        if(this.pending(w))return;
      }
      if(w.stateRevision!==revision)return;
      // UNVERIFIED: MOVEMENT §3.7: approved pair-walking stand-in; shared delta, no guessed speed.
      if((w.pad.down&DPAD) && [BUTTON.UP,BUTTON.DOWN,BUTTON.LEFT,BUTTON.RIGHT].some(bit=>Boolean(w.pad.down&bit) && w.pad.heldUpdates(bit)>=7)) {
        const delta=this.options.walkDelta(pair,match);
        if(!delta){this.missing(w,"lock-up walking",match);return;}
        lock.walk=delta;lock.walkTick=match.tick;
      }
      pair.pickTimer--;
      if(pair.pickTimer===0){this.beginRelease(pair,lock,match);return;}
    }
    this.advance(w);
    if(lock.walkTick===match.tick){w.body!.position.x+=lock.walk.x;w.body!.position.z+=lock.walk.z;}
    this.options.afterUpdate?.(w,match,lockBoundary);
  }

  private applyOption(w: Wrestler, lock: Lockup, action: LockupOptionAction, match: Match): void {
    const result=action();
    lock.pendingOption=result==="loading" ? action : null;
    if(result==="missing")this.missing(w,"lock-up option",match);
  }

  private prepareMove(pair: Engagement, lock: Lockup, choice: LockupMoveChoice, match: Match): (() => void) | "loading" | null {
    const lookup=(slot:number)=>choice.owner.moveset?.capabilities.has(slot)?availableAttack(choice.owner.moveset,slot,this.options.catalog):null;
    let move=lookup(choice.slot);if(!move)return null;
    if(pair.receiver.profile?.weightClass===0x1000 && !move.record.worksOnGiant) {
      move=lookup(pair.hold.back?161:159);if(!move)return null;
    }
    const actorLocation=pair.actor.body!.loc.bits;
    const apronTablePick=actorLocation===LOCATION.APRON && pair.receiver.body!.loc.bits===LOCATION.RING &&
      pair.hold.attackerOnApron && !pair.hold.defenderOnApron && !choice.stolen && move.slot>=149 && move.slot<=151;
    if(!(actorLocation&LOCATION.RING) && !apronTablePick) {
      const slot=this.options.outsideSlot(pair,move,match);
      if(slot===null){this.missing(pair.actor,"outside substitution",match);return null;}
      move=lookup(slot);if(!move)return null;
    }
    const selected={...choice,slot:move.slot};
    // HANDLING-STATES-SPEC HS-D3/HS-D4: the carry plan joins the preflight; the reversal still comes first.
    const plan=this.options.carry?.(pair,move,choice.owner) ?? null;
    if(plan==="missing"){this.missing(pair.actor,"lock-up carry playback",match);return null;}
    const resourceGap=this.options.moveResources?.(pair,selected,move,plan ?? undefined);
    if(resourceGap==="loading")return resourceGap;
    if(resourceGap){this.missing(pair.actor,resourceGap,match);return null;}
    let startMove: (() => void) | null = null;
    if(pair.reversal.reversed && move.record.reversible) {
      // The reversal record has no 0x1800, so a reversed lift drops the plan.
      const action=this.options.reversedMove(pair,selected,match);
      if(action===null){this.missing(pair.actor,"lock-up reversal",match);return null;}
      if(action)startMove=action;
    }
    if(!startMove) {
      const start=this.options.moves.prepare(choice.owner,move.slot,pair.actor,pair.receiver,match,85,86,pair,"move",null,plan ?? undefined);
      startMove=()=>{pair.reversal.reversed=false;start();};
    }
    const setupClimb=this.options.moveSetup?.(pair,selected,move) ?? null;
    if(setupClimb) {
      if(setupClimb.actor.loop || setupClimb.receiver.loop)throw new Error("Lock-up setup clips must finish");
      this.player(setupClimb.actor);this.player(setupClimb.receiver);
      const launch=startMove;
      return ()=>this.beginSetup(pair,lock,setupClimb,launch,match);
    }
    return startMove;
  }

  private beginSetup(pair: Engagement, lock: Lockup, climb: LockupClimb, action: () => void, match: Match): void {
    lock.phase="setup";
    lock.setupStartedAt=match.tick;
    lock.setupDone=[false,false];
    lock.setupAction=action;
    for(const [w,playback] of [[pair.actor,climb.actor],[pair.receiver,climb.receiver]] as const) {
      this.play(w,playback);
      match.setState(w,w.state,3);
      w.body!.previousPosition={...w.body!.position};
      w.body!.previousYaw=w.body!.yaw;
      w.body!.commitPose(true);
    }
    this.options.afterUpdate?.(pair.actor,match,"sides");
    this.gaps.delete(pair.actor);
  }

  private beginRelease(pair: Engagement, lock: Lockup, match: Match): void {
    const plan=this.options.release(pair,match);
    if(!plan){this.missing(pair.actor,"lock-up release",match);return;}
    if(plan.immediate) {
      lock.phase="releasing";
      lock.pendingChoice=null;
      lock.immediateRelease={actorState:plan.actorState,receiverState:plan.receiverState,rebaseStance:plan.rebaseStance??true};
      lock.releaseDone=[true,true];
      pair.pickTimer=0;
      Object.assign(pair.reversal,{rolled:false,reversed:false,frontPending:false,swapDone:false});
      pair.actor.body!.previousPosition={...pair.actor.body!.position};
      pair.actor.body!.previousYaw=pair.actor.body!.yaw;
      this.options.afterUpdate?.(pair.actor,match,"sides");
      this.gaps.delete(pair.actor);
      return;
    }
    if(plan.actor.loop || plan.receiver.loop)throw new Error("Lock-up release clips must finish");
    this.player(plan.actor);this.player(plan.receiver);
    lock.releaseFollowThrough=[plan.actor.followThrough,plan.receiver.followThrough];
    for(const file of lock.releaseFollowThrough)if(file!==undefined)this.options.clips.get(file);
    lock.phase="releasing";
    lock.immediateRelease=null;
    lock.rebaseStance=plan.rebaseStance??false;
    for(const [w,playback] of [[pair.actor,plan.actor],[pair.receiver,plan.receiver]] as const) {
      this.play(w,playback);match.setState(w,w.state,2);
    }
    this.gaps.delete(pair.actor);
  }

  private finishImmediateRelease(pair: Engagement, lock: Lockup, match: Match): void {
    const plan=lock.immediateRelease!;
    lock.immediateRelease=null;
    const bodies=[pair.actor.body!,pair.receiver.body!];
    const endpoints=plan.rebaseStance ? bodies.map(body=>body.pelvis) : [];
    for(const w of [pair.actor,pair.receiver]) {
      const body=w.body!;
      body.loc.applyCode(1,body.position);
      w.setEndPosture(1);
    }
    pair.pickTimer=0;
    pair.move=null;
    pair.hold.specialRequested=false;
    Object.assign(pair.reversal,{rolled:false,reversed:false,frontPending:false,swapDone:false});
    match.release(pair,plan.actorState,plan.receiverState);
    if(!plan.rebaseStance)return;
    bodies.forEach((body,index)=>{
      body.rebasePelvis(endpoints[index]);
      body.previousPosition={...body.position};
      body.previousYaw=body.yaw;
      body.commitPose(true);
    });
  }

  private finishRelease(pair: Engagement, lock: Lockup, match: Match): void {
    // UNVERIFIED: back-corner-counter-packet §7.2, 7.9. Carry the final
    // world pelvis into the new stance origin when applying the authored turn.
    const bodies=[pair.actor.body!,pair.receiver.body!];
    for(const w of [pair.actor,pair.receiver]) {
      const body=w.body!, clip=body.animation!.clip;
      body.loc.applyCode(clip.locationCode??0,body.position);
      w.setEndPosture(clip.endCode);
    }
    const endpoints=lock.rebaseStance ? bodies.map(body=>body.pelvis) : [];
    for(const body of bodies)body.yaw+=body.animation!.clip.endTurn;
    match.release(pair,48,48);
    if(!lock.rebaseStance)return;
    bodies.forEach((body,index)=>{
      body.rebasePelvis(endpoints[index]);
      body.previousPosition={...body.position};
      body.previousYaw=body.yaw;
      body.commitPose(true);
    });
  }

  private player(playback: LockupPlayback): AnimationPlayer {
    return new AnimationPlayer(this.options.clips.get(playback.file),playback.loop,playback.rootMotion);
  }
  private play(w: Wrestler, playback: LockupPlayback): void {w.body!.animation=this.player(playback);w.frame=0;}
  private advance(w: Wrestler): boolean {
    const body=w.body!,player=body.animation!;
    body.previousPosition={...body.position};body.previousYaw=body.yaw;
    const delta=rotate(player.advance(),body.yaw);body.position.x+=delta.x;body.position.z+=delta.z;
    w.frame=player.frame;return player.done;
  }
  private once(w: Wrestler, match: Match): boolean {
    if(this.processedAt.get(w)===match.tick)return false;
    this.processedAt.set(w,match.tick);return true;
  }
  private assertReady(w: Wrestler): void {
    if(!w.body || !w.moveset || !w.profile)throw new Error("Grappling requires body, profile and resolved moveset");
  }
  private missing(w: Wrestler, gap: GrappleGap, match: Match): void {
    if(this.gaps.get(w)!==gap){this.gaps.set(w,gap);this.options.missing(w,gap,match);}
  }
}
