/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/mat.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { MoveRecord } from "../../data/combat/types";
import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { wallPush, wallSphere } from "./collision";
import type { CombatCondition } from "./condition";
import type { Engagement, EngagementKind } from "./Engagement";
import { angleDifference, distance, heading, rotate } from "./geometry";
import type { Vec2, Vec3, Wall } from "./geometry";
import { BUTTON } from "./input/buttons";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import {
  canRopeBreakPin,
  canRopeBreakSubmission,
  chooseGroundGrapple,
  GROUND_GRAPPLE_RANGE,
  HOLD_WRENCH_INTERVAL,
  initialPinTimer,
  initialSubmissionEscapeTimer,
  isGroundGrappleTarget,
  MAT_MASH_BUTTONS,
  stepPinTimer,
  stepSubmissionTimer,
  shouldTapOut,
} from "./matRules";
import type { PinTimerState, RefereeCount, SubmissionTimerState } from "./matRules";
import type { PairedMove, PairedMoves, PairPlacement } from "./pairedMoves";
import { endPosture, endState } from "./reactionRules";
import type { EndPosture } from "./reactionRules";
import { REVERSAL_BUTTON_MASK, spiritReversalChance } from "./reversalRules";
import type { CombatSpirit } from "./spirit";
import type { StateRegistry } from "./stateRegistry";
import type { HoldEnding } from "./strikeCombat";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export interface MatPlayback {
  readonly file: number;
  readonly loop: boolean;
  readonly rootMotion: boolean;
}

export interface PinCoverPlan {
  readonly actor: MatPlayback;
  readonly receiver: MatPlayback;
  readonly placement?: PairPlacement;
}

export interface GroundGrappleSetup {
  readonly actor: MatPlayback;
  /** Omitted: the opponent keeps his current (lying) animation, and his side of the setup is complete at once. */
  readonly receiver?: MatPlayback;
  /** Aligns the receiver to the actor at once (the receiver moves). */
  readonly placement?: PairPlacement;
  /**
   * Moves the actor instead, over his setup clip, to where the receiver would sit at this placement relative to
   * him; the receiver stays put. (Ground placement review, decision 3.)
   */
  readonly approach?: PairPlacement;
}

export interface RolloverPlan {
  readonly actor: MatPlayback;
  readonly receiver: MatPlayback;
  readonly placement?: PairPlacement;
}

/** Actor and receiver files of one drag step. */
export interface GroundDragClips {
  readonly actor: number;
  readonly receiver: number;
}

/**
 * The drag from 70 (C-Left still held when the setup completes): entry, one travelling loop cycle repeated while C-Left
 * stays held, then the let-go. All three share one clip frame, so one placement serves every step.
 */
export interface GroundDragPlan {
  readonly entry: GroundDragClips;
  readonly loop: GroundDragClips;
  readonly letGo: GroundDragClips;
  /** Receiver relative to the attacker. The attacker walks to it over the entry; the receiver does not move. */
  readonly placement: PairPlacement;
}

export type MatReleaseReason = "kickOut" | "escape" | "ropeBreak";

export type MatReleasePlan =
  | {
    readonly kind: "clips";
    readonly actor: MatPlayback;
    readonly receiver: MatPlayback;
    readonly actorState?: number;
    readonly receiverState?: number;
  }
  | {
    readonly kind: "immediate";
    readonly actorState: number;
    readonly receiverState: number;
    /** Posture the receiver keeps when released (hold clips carry no lying end code). */
    readonly receiverPosture?: EndPosture;
  };

export type MatGap =
  | "hold continuation"
  | "pin playback"
  | "referee count"
  | "pin kick-out"
  | "submission escape"
  | "submission crawl"
  | "rope break"
  | "ground setup"
  | "ground drag"
  | "ground move"
  | "ground reversal"
  | "rollover";

export interface MatDefeat {
  readonly kind: "pinfall" | "submission";
  readonly winner: Wrestler;
  readonly loser: Wrestler;
  readonly engagement: Engagement;
  readonly tick: number;
}

export interface PinSnapshot {
  readonly remaining: number;
  readonly acceptedPresses: number;
  readonly updatesAtTwo: number;
  readonly lastRefereeCount: RefereeCount | null;
  readonly wrenchAge: number;
  readonly wrenches: number;
  readonly defeated: boolean;
}

export interface SubmissionSnapshot {
  readonly remaining: number;
  readonly acceptedPresses: number;
  readonly wrenchAge: number;
  readonly wrenches: number;
  readonly defeated: boolean;
}

export interface MatOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly catalog: AttackCatalog;
  readonly moves: PairedMoves;
  readonly placement: (receiverFile: number) => PairPlacement;
  readonly spirit: CombatSpirit;
  readonly condition: CombatCondition;
  readonly walls?: readonly Wall[];
  readonly ropeBreakEnabled?: () => boolean;
  /** `pin.updates` counts the pinned wrestler's updates in this pin, including the current one. */
  readonly refereeCount: (pair: Engagement, match: Match, pin: { readonly updates: number }) => RefereeCount | null;
  readonly pinPlayback?: (actor: Wrestler, receiver: Wrestler, match: Match) => PinCoverPlan | null;
  readonly releasePlayback: (pair: Engagement, reason: MatReleaseReason, match: Match) => MatReleasePlan | null;
  readonly submissionCrawl?: (pair: Engagement, match: Match) => Vec2 | false | null;
  readonly groundSetup: (actor: Wrestler, receiver: Wrestler, atHead: boolean, match: Match) => GroundGrappleSetup | null;
  /** Called when C-Left is still held at the end of 70's setup; null reports the `ground drag` gap. */
  readonly groundDrag?: (actor: Wrestler, receiver: Wrestler, atHead: boolean, match: Match) => GroundDragPlan | null;
  /** Called when C-Left asks for a rollover, before 70's setup; the plan plays once the setup completes. */
  readonly rollover?: (actor: Wrestler, receiver: Wrestler, match: Match, atHead: boolean) => RolloverPlan | null;
  readonly atHead?: (actor: Wrestler, receiver: Wrestler) => boolean;
  readonly onHoldDamage?: (attacker: Wrestler, receiver: Wrestler, record: MoveRecord, match: Match) => void;
  readonly onNextSlot?: (slot: number | null) => void;
  readonly onDefeat?: (outcome: MatDefeat, match: Match) => void;
  readonly missing?: (w: Wrestler, gap: MatGap, match: Match) => void;
  readonly afterUpdate?: (w: Wrestler, match: Match) => void;
}

interface ActiveRelease {
  readonly plan: Extract<MatReleasePlan, { kind: "clips" }>;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
}

interface ActivePin {
  readonly owner: Wrestler;
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly actorPlayback: MatPlayback;
  readonly receiverPlayback: MatPlayback;
  readonly record: MoveRecord | null;
  readonly parentRecord: MoveRecord | null;
  readonly pinHold: boolean;
  readonly createdAt: number;
  readonly lastTick: [number, number];
  timer: PinTimerState;
  lastRefereeCount: RefereeCount | null;
  refereeUpdates: number;
  wrenchAge: number;
  wrenches: number;
  pendingRelease: MatReleaseReason | null;
  releasing: ActiveRelease | null;
  defeated: boolean;
  finished: boolean;
}

interface ActiveSubmission {
  readonly owner: Wrestler;
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly continuation: AttackMove;
  readonly createdAt: number;
  readonly lastTick: [number, number];
  timer: SubmissionTimerState;
  wrenchAge: number;
  wrenches: number;
  pendingRelease: MatReleaseReason | null;
  releasing: ActiveRelease | null;
  defeated: boolean;
  finished: boolean;
}

interface GroundApproach {
  readonly from: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly to: { readonly x: number; readonly z: number; readonly yaw: number };
}

interface ActiveGroundGrapple {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly setup: GroundGrappleSetup;
  /** A (a ground move) or C-Left (the rollover, unless C-Left is still held when the setup completes: the drag). */
  readonly rollover: RolloverPlan | null;
  readonly approach: GroundApproach | null;
  readonly atHead: boolean;
  readonly postureAtGrab: EndPosture;
  readonly specialAtGrab: boolean;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  stealRequested: boolean;
  finished: boolean;
}

type DragPhase = "entry" | "loop" | "letGo";

interface ActiveGroundDrag {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly plan: GroundDragPlan;
  /** Over the entry, the attacker walks from the setup's spot to the drag placement (null when they coincide). */
  readonly approach: GroundApproach | null;
  readonly posture: EndPosture;
  phase: DragPhase;
  cycles: number;
  /** C-Left was released: the current step finishes, then the let-go plays. */
  releaseRequested: boolean;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  finished: boolean;
}

interface ActiveRollover {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly actorClip: AnimationClip;
  readonly receiverClip: AnimationClip;
  readonly initialPosture: EndPosture;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  finished: boolean;
}

function releaseGap(reason: MatReleaseReason): MatGap {
  if (reason === "kickOut") return "pin kick-out";
  if (reason === "escape") return "submission escape";
  return "rope break";
}

function freshHold(specialAtGrab = false, specialRequested = false): Engagement["hold"] {
  return {
    strong: false,
    back: false,
    turnbuckle: false,
    defenderOnApron: false,
    attackerOnApron: false,
    specialAtGrab,
    specialRequested,
    swapped: false,
    whipMode: false,
  };
}

function normalizeUnpairedPosture(w: Wrestler, nextState: number): void {
  if (nextState === STATE.LYING) {
    if (!w.posture.lying) {
      w.posture = Object.freeze({ lying: true, faceDown: w.posture.faceDown, sitting: w.posture.sitting });
    }
  } else if (nextState === STATE.BACK_TO_STANCE || nextState === STATE.STANDING) {
    w.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
  }
}

/**
 * Milestone 8 — The Mat:
 * Ground grapples (70/71), rollover (54/55), pins (68/69), submissions (72/73), and pin-type holds (74/75).
 */
export class Mat {
  private readonly pins = new WeakMap<Wrestler, ActivePin>();
  private readonly submissions = new WeakMap<Wrestler, ActiveSubmission>();
  private readonly grounds = new WeakMap<Wrestler, ActiveGroundGrapple>();
  private readonly drags = new WeakMap<Wrestler, ActiveGroundDrag>();
  private readonly rollovers = new WeakMap<Wrestler, ActiveRollover>();
  private readonly processedAt = new WeakMap<Wrestler, number>();
  private readonly rollCheckedAt = new WeakMap<Engagement, number>();
  private readonly gaps = new WeakMap<Wrestler, MatGap>();
  defeat: MatDefeat | null = null;

  constructor(private readonly options: MatOptions) {
    for (const [id, name] of [
      [STATE.ROLLOVER_ACTOR, "rolling the opponent over"],
      [STATE.ROLLOVER_RECEIVER, "rolled over"],
    ] as const) {
      options.states.define({
        id,
        name,
        parent: "Engaged.Ground",
        paired: true,
        enter: w => this.enterRollover(w),
        update: (w, m) => this.updateRollover(w, m),
        exit: w => {
          this.rollovers.delete(w);
          this.gaps.delete(w);
        },
      });
    }

    for (const [id, name] of [
      [STATE.GROUND_GRAPPLE_ACTOR, "ground grapple, actor"],
      [STATE.GROUND_GRAPPLE_RECEIVER, "ground grapple, on the mat"],
    ] as const) {
      options.states.define({
        id,
        name,
        parent: "Engaged.Ground",
        paired: true,
        enter: w => this.enterGround(w),
        update: (w, m) => this.updateGround(w, m),
        exit: w => {
          this.grounds.delete(w);
          this.drags.delete(w);
          this.gaps.delete(w);
        },
      });
    }

    for (const [id, name] of [
      [STATE.PIN_ACTOR, "pinning"],
      [STATE.PIN_RECEIVER, "pinned"],
      [STATE.PIN_HOLD_ACTOR, "pin-type hold, actor"],
      [STATE.PIN_HOLD_RECEIVER, "pin-type hold, held"],
    ] as const) {
      options.states.define({
        id,
        name,
        parent: "Engaged.Holds",
        paired: true,
        enter: w => this.enterPin(w, id),
        update: (w, m) => this.updatePin(w, m),
        exit: w => {
          this.pins.delete(w);
          this.gaps.delete(w);
        },
      });
    }

    for (const [id, name] of [
      [STATE.SUBMISSION_ACTOR, "submission hold, actor"],
      [STATE.SUBMISSION_RECEIVER, "held in a submission"],
    ] as const) {
      options.states.define({
        id,
        name,
        parent: "Engaged.Holds",
        paired: true,
        enter: w => this.enterSubmission(w),
        update: (w, m) => this.updateSubmission(w, m),
        exit: w => {
          this.submissions.delete(w);
          this.gaps.delete(w);
        },
      });
    }
  }

  pending(w: Wrestler): MatGap | null {
    return this.gaps.get(w) ?? null;
  }

  pinSnapshot(w: Wrestler): PinSnapshot | null {
    const active = this.pins.get(w);
    if (!active) return null;
    return Object.freeze({
      remaining: active.timer.remaining,
      acceptedPresses: active.timer.acceptedPresses,
      updatesAtTwo: active.timer.updatesAtTwo,
      lastRefereeCount: active.lastRefereeCount,
      wrenchAge: active.wrenchAge,
      wrenches: active.wrenches,
      defeated: active.defeated,
    });
  }

  submissionSnapshot(w: Wrestler): SubmissionSnapshot | null {
    const active = this.submissions.get(w);
    if (!active) return null;
    return Object.freeze({
      remaining: active.timer.remaining,
      acceptedPresses: active.timer.acceptedPresses,
      wrenchAge: active.wrenchAge,
      wrenches: active.wrenches,
      defeated: active.defeated,
    });
  }

  reset(): void {
    this.defeat = null;
  }

  /** Preflights continuation clips & placement before move damage, then commits 68/69, 72/73 or 74/75 atomically. */
  prepareHold(move: PairedMove, end: HoldEnding, match: Match): (() => void) | null {
    const pair = move.actor.engagement;
    if (!pair) throw new Error("Hold transition requires an active engagement");
    if (end.kind === "pin") {
      if (end.continuation) {
        const placement = this.tryContinuationPlacement(end.continuation);
        if (!placement) {
          this.reportGap(move.actor, "hold continuation", match);
          return null;
        }
        return () => {
          this.clearPairGaps(move.actor, move.receiver);
          this.options.onNextSlot?.(end.continuation!.slot);
          this.reanchorContinuation(move, end.continuation!);
          this.commitPin(
            move.owner,
            move.actor,
            move.receiver,
            {
              actor: { file: end.continuation!.master.actorFile, loop: true, rootMotion: false },
              receiver: { file: end.continuation!.master.receiverFile, loop: true, rootMotion: false },
              placement,
            },
            end.continuation!.record,
            move.move.record,
            false,
            match,
            pair,
            true,
          );
        };
      }
      const plan = this.options.pinPlayback?.(move.actor, move.receiver, match) ?? null;
      if (!plan || !this.canPlayPair(plan.actor.file, plan.receiver.file, plan.placement)) {
        this.reportGap(move.actor, "pin playback", match);
        return null;
      }
      return () => {
        this.clearPairGaps(move.actor, move.receiver);
        this.options.onNextSlot?.(null);
        this.commitPin(move.owner, move.actor, move.receiver, plan, null, move.move.record, false, match, pair, true);
      };
    }

    const placement = this.tryContinuationPlacement(end.continuation);
    if (!placement) {
      this.reportGap(move.actor, "hold continuation", match);
      return null;
    }

    if (end.actorState === STATE.PIN_HOLD_ACTOR) {
      return () => {
        this.clearPairGaps(move.actor, move.receiver);
        this.options.onNextSlot?.(end.continuation.slot);
        this.reanchorContinuation(move, end.continuation);
        this.commitPin(
          move.owner,
          move.actor,
          move.receiver,
          {
            actor: { file: end.continuation.master.actorFile, loop: true, rootMotion: false },
            receiver: { file: end.continuation.master.receiverFile, loop: true, rootMotion: false },
            placement,
          },
          end.continuation.record,
          move.move.record,
          true,
          match,
          pair,
          true,
        );
      };
    }

    return () => {
      this.clearPairGaps(move.actor, move.receiver);
      this.options.onNextSlot?.(end.continuation.slot);
      this.reanchorContinuation(move, end.continuation);
      this.commitSubmission(move.owner, move.actor, move.receiver, end.continuation, placement, match, pair, true);
    };
  }

  /**
   * Continuation handoff after a move (72/73, 74/75, 68/69): the actor's base is re-anchored so his first loop
   * pelvis (x, z) lands on his last part-1 pelvis, keeping his yaw; the commit then places the receiver from him by
   * the continuation's placement, derived from part 1 so that the receiver's pelvis continues too. Most loops are
   * authored to continue part 1 in its own clip frame, while the base has already absorbed part 1's root travel;
   * re-anchoring handles both export conventions. If something displaced the receiver during part 1 (a rope push),
   * the authored pair relation wins, as at every paired start.
   * UNVERIFIED: MOVE-SYSTEM §6.4 (ground placement review, decision 2).
   */
  private reanchorContinuation(move: PairedMove, continuation: AttackMove): void {
    const b = move.actor.body!, pelvis = b.pelvis, first = rotate(this.options.clips.get(continuation.master.actorFile).frames[0][0], b.yaw);
    const dx = pelvis.x - first.x - b.position.x, dz = pelvis.z - first.z - b.position.z;
    b.position.x += dx; b.position.z += dz;
    b.previousPosition = { x: b.previousPosition.x + dx, y: b.previousPosition.y, z: b.previousPosition.z + dz };
  }

  /** Direct pin entry (68/69) for manual covers or explicit continuation tests. */
  startPin(
    actor: Wrestler,
    receiver: Wrestler,
    match: Match,
    continuation: AttackMove | null = null,
    existing?: Engagement,
  ): Engagement | null {
    if (!actor.body || !receiver.body) throw new Error("Pins require actor and receiver bodies");
    if (continuation) {
      const placement = this.tryContinuationPlacement(continuation);
      if (!placement) {
        this.reportGap(actor, "hold continuation", match);
        return null;
      }
      this.clearPairGaps(actor, receiver);
      return this.commitPin(
        actor,
        actor,
        receiver,
        {
          actor: { file: continuation.master.actorFile, loop: true, rootMotion: false },
          receiver: { file: continuation.master.receiverFile, loop: true, rootMotion: false },
          placement,
        },
        continuation.record,
        continuation.record,
        false,
        match,
        existing,
        this.hasUpdatedThisTick(actor, match) && this.hasUpdatedThisTick(receiver, match),
      );
    }
    const plan = this.options.pinPlayback?.(actor, receiver, match) ?? null;
    if (!plan || !this.canPlayPair(plan.actor.file, plan.receiver.file, plan.placement)) {
      this.reportGap(actor, "pin playback", match);
      return null;
    }
    this.clearPairGaps(actor, receiver);
    return this.commitPin(
      actor,
      actor,
      receiver,
      plan,
      null,
      null,
      false,
      match,
      existing,
      this.hasUpdatedThisTick(actor, match) && this.hasUpdatedThisTick(receiver, match),
    );
  }

  /** Direct pin-type hold entry (74/75). */
  startPinHold(
    owner: Wrestler,
    continuation: AttackMove,
    actor: Wrestler,
    receiver: Wrestler,
    match: Match,
    existing?: Engagement,
  ): Engagement | null {
    const placement = this.tryContinuationPlacement(continuation);
    if (!placement) {
      this.reportGap(actor, "hold continuation", match);
      return null;
    }
    this.clearPairGaps(actor, receiver);
    return this.commitPin(
      owner,
      actor,
      receiver,
      {
        actor: { file: continuation.master.actorFile, loop: true, rootMotion: false },
        receiver: { file: continuation.master.receiverFile, loop: true, rootMotion: false },
        placement,
      },
      continuation.record,
      continuation.record,
      true,
      match,
      existing,
      this.hasUpdatedThisTick(actor, match) && this.hasUpdatedThisTick(receiver, match),
    );
  }

  /** Direct submission hold entry (72/73). */
  startSubmission(
    owner: Wrestler,
    continuation: AttackMove,
    actor: Wrestler,
    receiver: Wrestler,
    match: Match,
    existing?: Engagement,
  ): Engagement | null {
    const placement = this.tryContinuationPlacement(continuation);
    if (!placement) {
      this.reportGap(actor, "hold continuation", match);
      return null;
    }
    this.clearPairGaps(actor, receiver);
    return this.commitSubmission(
      owner,
      actor,
      receiver,
      continuation,
      placement,
      match,
      existing,
      this.hasUpdatedThisTick(actor, match) && this.hasUpdatedThisTick(receiver, match),
    );
  }

  /** HFSM-BLUEPRINT §§6.1, 6.4: standing A within <100 of an opponent lying in 49, in the same area, enters 70/71. */
  requestGroundGrapple(actor: Wrestler, target: Wrestler, match: Match): boolean {
    if (!this.groundTargetInRange(actor, target)) return false;
    const atHead = this.resolveAtHead(actor, target);
    const setup = this.groundSetupFor(actor, target, atHead, match);
    if (!setup) return true;
    this.beginGround(actor, target, atHead, setup, null, match);
    return true;
  }

  /**
   * HFSM-BLUEPRINT §6.1 with the state table (`nm-player-states.csv` rows 54, 70): standing C-Left within <100 of an
   * opponent lying in 49, in the same area, also enters 70/71; when the setup completes, C-Left still held drags,
   * otherwise the rollover 54/55 plays. Both the setup and the rollover plan are checked before entering 70.
   */
  requestRollover(actor: Wrestler, match: Match): boolean {
    if (actor.state !== STATE.STANDING || actor.engagement || !actor.body) return false;
    const target = actor.body.focus;
    if (!target || !this.groundTargetInRange(actor, target)) return false;
    const atHead = this.resolveAtHead(actor, target);
    const plan = this.options.rollover?.(actor, target, match, atHead) ?? null;
    if (!plan || plan.actor.loop || plan.receiver.loop || !this.canPlayPair(plan.actor.file, plan.receiver.file, plan.placement)) {
      this.reportGap(actor, "rollover", match);
      return true;
    }
    const setup = this.groundSetupFor(actor, target, atHead, match);
    if (!setup) return true;
    this.beginGround(actor, target, atHead, setup, plan, match);
    return true;
  }

  private groundTargetInRange(actor: Wrestler, target: Wrestler): boolean {
    return actor.state === STATE.STANDING
      && !actor.engagement
      && Boolean(actor.body)
      && Boolean(actor.moveset)
      && Boolean(target.body?.available)
      && !target.engagement
      && isGroundGrappleTarget(target)
      && Boolean(actor.body!.loc.bits & target.body!.loc.bits)
      && distance(actor.body!.pelvis, target.body!.pelvis) < GROUND_GRAPPLE_RANGE;
  }

  private groundSetupFor(actor: Wrestler, target: Wrestler, atHead: boolean, match: Match): GroundGrappleSetup | null {
    const setup = this.options.groundSetup(actor, target, atHead, match);
    const placementOk = (p?: PairPlacement) => !p || [p.translation.x, p.translation.y, p.translation.z, p.yaw].every(Number.isFinite);
    if (
      !setup
      || setup.actor.loop
      || setup.receiver?.loop
      || !this.canPlayPair(setup.actor.file, setup.receiver?.file ?? setup.actor.file, setup.placement)
      || !placementOk(setup.approach)
      || (setup.approach && setup.placement)
    ) {
      this.reportGap(actor, "ground setup", match);
      return null;
    }
    return setup;
  }

  private beginGround(
    actor: Wrestler,
    target: Wrestler,
    atHead: boolean,
    setup: GroundGrappleSetup,
    rollover: RolloverPlan | null,
    match: Match,
  ): void {
    this.clearPairGaps(actor, target);
    if (setup.placement) this.alignReceiver(actor, target, setup.placement);
    const approach = setup.approach ? this.approachTo(actor, target, setup.approach) : null;
    const specialAtGrab = this.options.condition.snapshot(actor).special;
    const stealRequested = !rollover && Boolean((actor.pad.down | actor.pad.pressed | actor.pad.recent) & BUTTON.B);
    const active: ActiveGroundGrapple = {
      actor,
      receiver: target,
      setup,
      rollover,
      approach,
      atHead,
      postureAtGrab: Object.freeze({ ...target.posture }),
      specialAtGrab,
      lastTick: [-1, target.ranThisUpdate ? match.tick : -1],
      complete: [false, !setup.receiver],
      stealRequested,
      finished: false,
    };
    this.grounds.set(actor, active);
    this.grounds.set(target, active);
    const pair = match.pair("ground", actor, STATE.GROUND_GRAPPLE_ACTOR, target, STATE.GROUND_GRAPPLE_RECEIVER);
    Object.assign(pair.hold, freshHold(specialAtGrab, stealRequested));
    Object.assign(pair.reversal, { rolled: false, reversed: false, frontPending: false, swapDone: false });
    pair.move = null;
    if (actor.ranThisUpdate) this.updateGround(actor, match);
  }

  /** 70 → 54/55 at the end of a C-Left setup. The pair stays where the setup put it unless the plan aligns it. */
  private startRollover(pair: Engagement, ground: ActiveGroundGrapple, match: Match): void {
    const plan = ground.rollover!, { actor, receiver } = ground;
    if (!this.canPlayPair(plan.actor.file, plan.receiver.file, plan.placement)) {
      this.reportGap(actor, "rollover", match);
      return;
    }
    this.clearPairGaps(actor, receiver);
    ground.finished = true;
    if (plan.placement) this.alignReceiver(actor, receiver, plan.placement);
    const active: ActiveRollover = {
      actor,
      receiver,
      actorClip: this.options.clips.get(plan.actor.file),
      receiverClip: this.options.clips.get(plan.receiver.file),
      initialPosture: Object.freeze({ ...receiver.posture }),
      // Both start on the next update, so they finish together: the receiver's 180° end turn then lands straight on
      // his lying pose instead of showing the last rolled frame turned for one update.
      lastTick: [match.tick, match.tick],
      complete: [false, false],
      finished: false,
    };
    this.rollovers.set(actor, active);
    this.rollovers.set(receiver, active);
    match.pair("ground", actor, STATE.ROLLOVER_ACTOR, receiver, STATE.ROLLOVER_RECEIVER, pair).move = null;
  }

  private commitPin(
    owner: Wrestler,
    actor: Wrestler,
    receiver: Wrestler,
    plan: PinCoverPlan,
    record: MoveRecord | null,
    parentRecord: MoveRecord | null,
    pinHold: boolean,
    match: Match,
    existing: Engagement | undefined,
    createdThisTick: boolean,
  ): Engagement {
    if (plan.placement) this.alignReceiver(actor, receiver, plan.placement);
    const pinnerCond = this.options.condition.snapshot(actor);
    const pinnedCond = this.options.condition.snapshot(receiver);
    const avgDamage30s = this.options.condition.damageLog(receiver, match.tick).average;
    const timesPinnedBefore = this.options.condition.recordPinAttempt(receiver);
    const initial = initialPinTimer({
      pinnerSpirit: pinnerCond.spirit,
      lastDamage: pinnedCond.lastDamage,
      timesPinnedBefore,
      spirit: pinnedCond.spirit,
      health: pinnedCond.health,
      avgDamage30s,
    });
    const tickGuard = createdThisTick ? match.tick : -1;
    const active: ActivePin = {
      owner,
      actor,
      receiver,
      actorPlayback: plan.actor,
      receiverPlayback: plan.receiver,
      record,
      parentRecord,
      pinHold,
      createdAt: tickGuard,
      lastTick: [tickGuard, tickGuard],
      timer: {
        remaining: initial,
        lastTick: tickGuard,
        lastPress: -Infinity,
        acceptedPresses: 0,
        updatesAtTwo: 0,
      },
      lastRefereeCount: null,
      refereeUpdates: 0,
      wrenchAge: 0,
      wrenches: 0,
      pendingRelease: null,
      releasing: null,
      defeated: false,
      finished: false,
    };
    const actorState = pinHold ? STATE.PIN_HOLD_ACTOR : STATE.PIN_ACTOR;
    const receiverState = pinHold ? STATE.PIN_HOLD_RECEIVER : STATE.PIN_RECEIVER;
    const actorWasSame = actor.state === actorState;
    const receiverWasSame = receiver.state === receiverState;
    this.pins.set(actor, active);
    this.pins.set(receiver, active);
    const pair = match.pair("pin", actor, actorState, receiver, receiverState, existing);
    pair.move = null;
    if (actorWasSame) this.enterPin(actor, actorState);
    if (receiverWasSame) this.enterPin(receiver, receiverState);
    return pair;
  }

  private commitSubmission(
    owner: Wrestler,
    actor: Wrestler,
    receiver: Wrestler,
    continuation: AttackMove,
    placement: PairPlacement,
    match: Match,
    existing: Engagement | undefined,
    createdThisTick: boolean,
  ): Engagement {
    this.alignReceiver(actor, receiver, placement);
    const attCond = this.options.condition.snapshot(actor);
    const defCond = this.options.condition.snapshot(receiver);
    const initial = initialSubmissionEscapeTimer({
      attackerSpirit: attCond.spirit,
      spirit: defCond.spirit,
      health: defCond.health,
      special: defCond.special,
    });
    const tickGuard = createdThisTick ? match.tick : -1;
    const active: ActiveSubmission = {
      owner,
      actor,
      receiver,
      continuation,
      createdAt: tickGuard,
      lastTick: [tickGuard, tickGuard],
      timer: {
        remaining: initial,
        lastTick: tickGuard,
        lastPress: -Infinity,
        acceptedPresses: 0,
      },
      wrenchAge: 0,
      wrenches: 0,
      pendingRelease: null,
      releasing: null,
      defeated: false,
      finished: false,
    };
    const actorWasSame = actor.state === STATE.SUBMISSION_ACTOR;
    const receiverWasSame = receiver.state === STATE.SUBMISSION_RECEIVER;
    this.submissions.set(actor, active);
    this.submissions.set(receiver, active);
    const pair = match.pair("submission", actor, STATE.SUBMISSION_ACTOR, receiver, STATE.SUBMISSION_RECEIVER, existing);
    pair.move = null;
    if (actorWasSame) this.enterSubmission(actor);
    if (receiverWasSame) this.enterSubmission(receiver);
    return pair;
  }

  private enterPin(w: Wrestler, id: number): void {
    const active = this.pins.get(w);
    if (!active || !w.body) throw new Error(`Enter state ${id} through Mat pin transitions`);
    this.play(w, w === active.actor ? active.actorPlayback : active.receiverPlayback);
  }

  private enterSubmission(w: Wrestler): void {
    const active = this.submissions.get(w);
    if (!active || !w.body) throw new Error("Enter states 72/73 through Mat submission transitions");
    const file = w === active.actor ? active.continuation.master.actorFile : active.continuation.master.receiverFile;
    this.play(w, { file, loop: true, rootMotion: false });
  }

  private enterGround(w: Wrestler): void {
    const active = this.grounds.get(w);
    if (!active || !w.body) throw new Error("Enter states 70/71 through Mat.requestGroundGrapple");
    const playback = w === active.actor ? active.setup.actor : active.setup.receiver;
    if (playback) this.play(w, playback);
    else if (!w.body.animation) throw new Error("A ground-grapple receiver without a setup clip keeps his current animation");
  }

  private enterRollover(w: Wrestler): void {
    const active = this.rollovers.get(w);
    if (!active || !w.body) throw new Error("Enter states 54/55 through Mat.requestRollover");
    const clip = w === active.actor ? active.actorClip : active.receiverClip;
    w.body.animation = new AnimationPlayer(clip, false, true);
    w.frame = 0;
  }

  private updatePin(w: Wrestler, match: Match): void {
    const active = this.pins.get(w);
    if (!active) throw new Error("Missing active pin");
    const pair = w.engagement;
    if (!pair || active.finished) return;
    const index = w === active.actor ? 0 : 1;
    if (match.tick === active.createdAt || active.lastTick[index] === match.tick) return;
    active.lastTick[index] = match.tick;
    this.processedAt.set(w, match.tick);

    // A pin is a shared clock, not two independent animations. Each member
    // advances its own playback once, while the referee, rope, and escape
    // decisions are made by the appropriate side of the pair. The per-member
    // tick guard prevents either side from running twice in one simulation
    // update when Match visits both wrestlers.

    if (active.releasing) {
      this.advanceRelease(w, index, pair, active.releasing, false, match, () => { active.finished = true; });
      return;
    }

    if (active.pendingRelease) {
      if (index === 1) this.tryBeginRelease(pair, active.pendingRelease, false, match, r => { active.releasing = r; }, () => { active.finished = true; });
      return;
    }

    if (active.defeated) {
      this.advanceLoop(w);
      this.options.afterUpdate?.(w, match);
      return;
    }

    this.advanceLoop(w);

    if (index === 0) {
      if (active.pinHold && active.record) {
        active.wrenchAge++;
        if (active.wrenchAge % HOLD_WRENCH_INTERVAL === 0) {
          active.wrenches++;
          this.options.condition.applyRecordHit(
            active.actor,
            active.owner,
            active.receiver,
            active.record,
            null,
            match,
          );
          this.options.onHoldDamage?.(active.actor, active.receiver, active.record, match);
        }
      }
      this.options.afterUpdate?.(w, match);
      return;
    }

    const ropeCheckRecord = active.record ?? active.parentRecord;
    if (this.ropeBreakAllowed() && canRopeBreakPin(ropeCheckRecord) && this.touchesRingRopes(w)) {
      active.pendingRelease = "ropeBreak";
      if (this.tryBeginRelease(pair, "ropeBreak", false, match, r => { active.releasing = r; }, () => { active.finished = true; })) {
        return;
      }
      return;
    }

    active.refereeUpdates++;
    const count = this.options.refereeCount(pair, match, { updates: active.refereeUpdates });
    if (count === null) {
      this.reportGap(w, "referee count", match);
      return;
    }
    this.gaps.delete(w);
    active.lastRefereeCount = count;

    if (count === 3) {
      this.recordDefeat("pinfall", active.actor, active.receiver, pair, match, () => { active.defeated = true; });
      this.options.afterUpdate?.(w, match);
      return;
    }

    const stepped = stepPinTimer(active.timer, {
      tick: match.tick,
      pressed: w.pad.pressed,
      stickTilted: w.pad.stick.tilted,
      refereeCount: count,
    });
    active.timer = stepped.state;
    if (stepped.kickedOut) {
      active.pendingRelease = "kickOut";
      this.tryBeginRelease(pair, "kickOut", false, match, r => { active.releasing = r; }, () => { active.finished = true; });
      return;
    }
    this.options.afterUpdate?.(w, match);
  }

  private updateSubmission(w: Wrestler, match: Match): void {
    const active = this.submissions.get(w);
    if (!active) throw new Error("Missing active submission");
    const pair = w.engagement;
    if (!pair || active.finished) return;
    const index = w === active.actor ? 0 : 1;
    if (match.tick === active.createdAt || active.lastTick[index] === match.tick) return;
    active.lastTick[index] = match.tick;
    this.processedAt.set(w, match.tick);

    // Submission escape is the mat system's other multi-update clock. It uses
    // sampled defender input instead of a referee count, but follows the same
    // paired lifecycle: play, wrench, request release, then play the release
    // clips or transition immediately when no selector is available.

    const record = active.continuation.record;
    const isSubmissionRecord = record.submission;

    if (active.releasing) {
      this.advanceRelease(w, index, pair, active.releasing, isSubmissionRecord, match, () => { active.finished = true; });
      return;
    }

    if (active.pendingRelease) {
      if (index === 1) {
        this.tryBeginRelease(
          pair,
          active.pendingRelease,
          isSubmissionRecord,
          match,
          r => { active.releasing = r; },
          () => { active.finished = true; },
        );
      }
      return;
    }

    if (active.defeated) {
      this.advanceLoop(w);
      this.options.afterUpdate?.(w, match);
      return;
    }

    this.advanceLoop(w);

    if (index === 0) {
      active.wrenchAge++;
      if (active.wrenchAge % HOLD_WRENCH_INTERVAL === 0) {
        active.wrenches++;
        this.options.condition.applyRecordHit(
          active.actor,
          active.owner,
          active.receiver,
          record,
          active.continuation.slot,
          match,
        );
        this.options.onHoldDamage?.(active.actor, active.receiver, record, match);
        const defCond = this.options.condition.snapshot(active.receiver);
        if (shouldTapOut({
          recordSubmission: record.submission,
          defenderSpirit: defCond.spirit,
          joints: defCond.joints,
          partHit: record.partHit,
        })) {
          this.recordDefeat("submission", active.actor, active.receiver, pair, match, () => { active.defeated = true; });
        }
      }
      this.options.afterUpdate?.(w, match);
      return;
    }

    // Only a press the escape clock accepts (a mash button, at most one every 3 updates) crawls.
    const accepted = Boolean(w.pad.pressed & MAT_MASH_BUTTONS) && match.tick - active.timer.lastPress >= 3;
    if (!record.noCrawlToTheRopes && accepted) {
      const crawl = this.options.submissionCrawl ? this.options.submissionCrawl(pair, match) : null;
      if (crawl === null) {
        this.reportGap(w, "submission crawl", match);
        return;
      }
      this.gaps.delete(w);
      if (crawl) {
        active.actor.body!.position.x += crawl.x;
        active.actor.body!.position.z += crawl.z;
        active.receiver.body!.position.x += crawl.x;
        active.receiver.body!.position.z += crawl.z;
      }
    }

    if (this.ropeBreakAllowed() && canRopeBreakSubmission(record) && this.touchesRingRopes(w)) {
      active.pendingRelease = "ropeBreak";
      this.tryBeginRelease(
        pair,
        "ropeBreak",
        isSubmissionRecord,
        match,
        r => { active.releasing = r; },
        () => { active.finished = true; },
      );
      return;
    }

    const stepped = stepSubmissionTimer(active.timer, {
      tick: match.tick,
      pressed: w.pad.pressed,
    });
    active.timer = stepped.state;
    if (stepped.escaped) {
      active.pendingRelease = "escape";
      this.tryBeginRelease(
        pair,
        "escape",
        isSubmissionRecord,
        match,
        r => { active.releasing = r; },
        () => { active.finished = true; },
      );
      return;
    }
    this.options.afterUpdate?.(w, match);
  }

  private updateGround(w: Wrestler, match: Match): void {
    const drag = this.drags.get(w);
    if (drag) {
      this.updateDrag(w, drag, match);
      return;
    }
    const active = this.grounds.get(w);
    if (!active) throw new Error("Missing ground grapple");
    const pair = w.engagement;
    if (!pair || active.finished) return;
    const index = w === active.actor ? 0 : 1;
    if (active.lastTick[index] === match.tick) return;
    active.lastTick[index] = match.tick;
    this.processedAt.set(w, match.tick);

    // Ground setup is intentionally supplied by a hook because source data
    // can identify a legal relationship without identifying every authored
    // contact/placement clip. A missing hook is reported and the sandbox
    // pauses instead of inventing a transform that would teach the wrong rule.

    if (index === 1) {
      this.checkGroundReversal(w, pair, match);
    } else {
      const recent = w.pad.down | w.pad.pressed | w.pad.recent;
      if (!active.rollover && (recent & (BUTTON.A | BUTTON.B)) === (BUTTON.A | BUTTON.B)) {
        active.stealRequested = true;
      }
    }

    if (!active.complete[index]) {
      if (this.advanceOnce(w)) active.complete[index] = true;
      if (index === 0 && active.approach) this.approachStep(w, active.approach);
    } else if (index === 1 && !active.setup.receiver) {
      this.advanceLoop(w);
    }
    this.options.afterUpdate?.(w, match);

    if (!(active.complete[0] && active.complete[1])) return;
    // The decision point is the end of the setup: C-Left still held drags; otherwise C-Left's rollover or A's move.
    if (active.actor.pad.down & BUTTON.C_LEFT) {
      const plan = this.options.groundDrag?.(active.actor, active.receiver, active.atHead, match) ?? null;
      if (!plan || ![plan.entry, plan.loop, plan.letGo].every(step => this.canPlayPair(step.actor, step.receiver, plan.placement))) {
        this.reportGap(active.actor, "ground drag", match);
        return;
      }
      this.startDrag(active, plan, match);
      return;
    }
    if (active.rollover) this.startRollover(pair, active, match);
    else this.executeGroundGrapple(pair, active, match);
  }

  /**
   * 70's drag, inside 70/71: entry, then travelling loop cycles while C-Left stays held, then the let-go. The attacker
   * walks from the setup's spot to the drag placement over the entry (the receiver stays put, as in the setup).
   * UNVERIFIED: HFSM-BLUEPRINT §6.4 (drag source packet, decisions 1–3).
   */
  private startDrag(ground: ActiveGroundGrapple, plan: GroundDragPlan, match: Match): void {
    const { actor, receiver } = ground;
    this.clearPairGaps(actor, receiver);
    ground.finished = true;
    const drag: ActiveGroundDrag = {
      actor,
      receiver,
      plan,
      approach: this.approachTo(actor, receiver, plan.placement),
      posture: Object.freeze({ ...receiver.posture }),
      phase: "entry",
      cycles: 0,
      releaseRequested: false,
      // Both start on the next update, so the pair stays in step (the receiver has not run this update yet).
      lastTick: [match.tick, match.tick],
      complete: [false, false],
      finished: false,
    };
    this.drags.set(actor, drag);
    this.drags.set(receiver, drag);
    // The entry is played without root motion: the approach is code motion over the clip, as in the setup.
    this.play(actor, { file: plan.entry.actor, loop: false, rootMotion: false });
    this.play(receiver, { file: plan.entry.receiver, loop: false, rootMotion: false });
  }

  private updateDrag(w: Wrestler, drag: ActiveGroundDrag, match: Match): void {
    const pair = w.engagement;
    if (!pair || drag.finished) return;
    const index = w === drag.actor ? 0 : 1;
    if (drag.lastTick[index] === match.tick) return;
    drag.lastTick[index] = match.tick;
    this.processedAt.set(w, match.tick);
    // A/B, the ground reversal and Special! do nothing here; only releasing C-Left matters (decision 3).
    if (index === 0 && !(w.pad.down & BUTTON.C_LEFT)) drag.releaseRequested = true;

    if (!drag.complete[index]) {
      if (this.advanceOnce(w)) drag.complete[index] = true;
      if (index === 0 && drag.phase === "entry" && drag.approach) this.approachStep(w, drag.approach);
    }
    this.options.afterUpdate?.(w, match);
    if (!(drag.complete[0] && drag.complete[1])) return;

    if (drag.phase === "letGo") {
      this.finishDrag(pair, drag, match);
      return;
    }
    if (!drag.releaseRequested && this.dragCycleFits(drag)) {
      drag.cycles++;
      this.startDragStep(drag, "loop", match);
    } else {
      this.startDragStep(drag, "letGo", match);
    }
  }

  /**
   * Starts a loop cycle or the let-go for both members. Each step re-anchors the attacker so his pelvis continues, then
   * places the receiver by the drag placement (the continuation rule, decision log §33). The loop cycle plays once with
   * root motion: its last sample is its first plus the cycle's travel, so the base carries the travel into the next
   * cycle. Feet-end let-gos are authored a cycle further on; re-anchoring absorbs that.
   */
  private startDragStep(drag: ActiveGroundDrag, phase: Exclude<DragPhase, "entry">, match: Match): void {
    const step = phase === "loop" ? drag.plan.loop : drag.plan.letGo;
    const b = drag.actor.body!, pelvis = b.pelvis, first = rotate(this.options.clips.get(step.actor).frames[0][0], b.yaw);
    const dx = pelvis.x - first.x - b.position.x, dz = pelvis.z - first.z - b.position.z;
    b.position.x += dx; b.position.z += dz;
    b.previousPosition = { x: b.previousPosition.x + dx, y: b.previousPosition.y, z: b.previousPosition.z + dz };
    this.alignReceiver(drag.actor, drag.receiver, drag.plan.placement);
    this.play(drag.actor, { file: step.actor, loop: false, rootMotion: true });
    this.play(drag.receiver, { file: step.receiver, loop: false, rootMotion: true });
    drag.phase = phase;
    drag.complete[0] = drag.complete[1] = false;
    drag.lastTick[0] = drag.lastTick[1] = match.tick;
  }

  /**
   * Before each cycle: neither wrestler's wall sphere may reach a wall of his location at the end of one more cycle,
   * nor during the let-go that would follow it; otherwise the let-go plays now (decision 3). The cycle travels
   * straight, so its end is its furthest point; the let-go's poses are taken from where the cycle would leave the pelvis.
   */
  private dragCycleFits(drag: ActiveGroundDrag): boolean {
    const walls = this.options.walls;
    if (!walls) return true;
    const members = [
      [drag.actor, drag.plan.loop.actor, drag.plan.letGo.actor, drag.actor.body!.yaw],
      [drag.receiver, drag.plan.loop.receiver, drag.plan.letGo.receiver, drag.actor.body!.yaw + drag.plan.placement.yaw],
    ] as const;
    for (const [w, loopFile, letGoFile, yaw] of members) {
      const b = w.body!, loop = this.options.clips.get(loopFile).frames;
      const start = loop[0][0], end = loop[loop.length - 1][0];
      const travel = rotate({ x: end.x - start.x, y: 0, z: end.z - start.z }, yaw);
      const reaches = (joints: readonly Vec3[]) => {
        const sphere = wallSphere(b.position, joints, 0);
        return walls.some(wall => Boolean(wall.location & b.loc.bits) && wallPush(sphere, wall) !== null);
      };
      const joints = b.joints;
      if (reaches(joints.map(j => ({ x: j.x + travel.x, y: j.y, z: j.z + travel.z })))) return false;
      const pelvis = { x: joints[0].x + travel.x, z: joints[0].z + travel.z };
      for (const frame of this.options.clips.get(letGoFile).frames) {
        const origin = frame[0];
        if (reaches(frame.map(j => {
          const v = rotate({ x: j.x - origin.x, y: 0, z: j.z - origin.z }, yaw);
          return { x: pelvis.x + v.x, y: j.y, z: pelvis.z + v.z };
        }))) return false;
      }
    }
    return true;
  }

  /** After the let-go: the attacker stands (48), the opponent stays down in his posture (49), as after the rollover. */
  private finishDrag(pair: Engagement, drag: ActiveGroundDrag, match: Match): void {
    drag.finished = true;
    for (const w of [drag.actor, drag.receiver]) {
      const b = w.body!, clip = b.animation!.clip;
      b.yaw += clip.endTurn;
      b.loc.applyCode(clip.locationCode ?? 0, b.position);
    }
    drag.actor.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
    drag.receiver.posture = drag.posture;
    // Feet-end let-gos are authored a cycle from their clip origin, and root motion keeps that offset in the pose; the
    // free states' clips are authored at the origin. Keep both pelvises where the let-go left them.
    const members = [drag.actor, drag.receiver], pelvises = members.map(w => w.body!.pelvis);
    match.release(pair, STATE.BACK_TO_STANCE, STATE.LYING);
    members.forEach((w, i) => {
      const b = w.body!;
      if (!b.animation) return;
      const p = b.pelvis, dx = pelvises[i].x - p.x, dz = pelvises[i].z - p.z;
      b.position.x += dx; b.position.z += dz;
      b.previousPosition = { x: b.previousPosition.x + dx, y: b.previousPosition.y, z: b.previousPosition.z + dz };
    });
  }

  /**
   * Where the actor must stand for the receiver to sit at `placement` from him (null when he already does):
   * yaw_a = yaw_r − yaw_p and p_a = p_r − rotate(t_p, yaw_a). The receiver does not move.
   */
  private approachTo(actor: Wrestler, receiver: Wrestler, placement: PairPlacement): GroundApproach | null {
    const a = actor.body!, r = receiver.body!, yaw = r.yaw - placement.yaw;
    const offset = rotate(placement.translation, yaw);
    const to = { x: r.position.x - offset.x, z: r.position.z - offset.z, yaw: a.yaw + angleDifference(yaw, a.yaw) };
    if (Math.hypot(to.x - a.position.x, to.z - a.position.z) < 1e-6 && Math.abs(to.yaw - a.yaw) < 1e-6) return null;
    return { from: { x: a.position.x, z: a.position.z, yaw: a.yaw }, to };
  }

  /**
   * UNVERIFIED: HFSM-BLUEPRINT §6.4 (ground placement review, decision 3): code motion over the setup clip, linear in
   * position and along the shorter turn, reaching the start spot on the clip's last update.
   */
  private approachStep(w: Wrestler, approach: GroundApproach): void {
    const b = w.body!, player = b.animation!;
    const t = Math.min(1, player.elapsed / player.clip.length);
    b.position.x = approach.from.x + (approach.to.x - approach.from.x) * t;
    b.position.z = approach.from.z + (approach.to.z - approach.from.z) * t;
    b.yaw = approach.from.yaw + (approach.to.yaw - approach.from.yaw) * t;
  }

  private executeGroundGrapple(pair: Engagement, active: ActiveGroundGrapple, match: Match): void {
    const choice = chooseGroundGrapple({
      actor: active.actor,
      receiver: active.receiver,
      atHead: active.atHead,
      sitting: active.postureAtGrab.sitting,
      faceDown: active.postureAtGrab.faceDown,
      actorSpecial: active.specialAtGrab,
      stealRequested: active.stealRequested,
      receiverCompanion: this.options.spirit.isCompanion(active.receiver),
      catalog: this.options.catalog,
    });

    if (pair.reversal.reversed) {
      const startReversal = this.tryPreparePairedMove(
        active.receiver,
        choice.reversalSlot,
        active.receiver,
        active.actor,
        match,
        STATE.MOVE_ACTOR,
        STATE.MOVE_RECEIVER,
        pair,
        "move",
      );
      if (!startReversal) {
        this.reportGap(active.receiver, "ground reversal", match);
        return;
      }
      this.clearPairGaps(active.actor, active.receiver);
      active.finished = true;
      const updated = startReversal();
      updated.reversal.reversed = false;
      updated.reversal.frontPending = false;
      updated.reversal.swapDone = true;
      updated.hold.swapped = !updated.hold.swapped;
      return;
    }

    const startMove = this.tryPreparePairedMove(
      choice.owner,
      choice.slot,
      active.actor,
      active.receiver,
      match,
      STATE.MOVE_ACTOR,
      STATE.MOVE_RECEIVER,
      pair,
      "move",
    );
    if (!startMove) {
      this.reportGap(active.actor, "ground move", match);
      return;
    }
    this.clearPairGaps(active.actor, active.receiver);
    active.finished = true;
    startMove();
  }

  private checkGroundReversal(defender: Wrestler, pair: Engagement, match: Match): void {
    if (this.rollCheckedAt.get(pair) === match.tick) return;
    this.rollCheckedAt.set(pair, match.tick);
    if (pair.reversal.rolled) return;
    if (this.options.spirit.isCompanion(defender)) return;

    const attCond = this.options.condition.snapshot(pair.actor);
    const defCond = this.options.condition.snapshot(defender);
    if (attCond.special && !defCond.special) return;
    if (!(defender.pad.pressed & REVERSAL_BUTTON_MASK)) return;

    const chance = spiritReversalChance(defCond.spirit);
    const success = match.rng.roll(chance);
    pair.reversal.rolled = true;
    if (success) pair.reversal.reversed = true;
  }

  private updateRollover(w: Wrestler, match: Match): void {
    const active = this.rollovers.get(w);
    if (!active) throw new Error("Missing rollover");
    const pair = w.engagement;
    if (!pair || active.finished) return;
    const index = w === active.actor ? 0 : 1;
    if (active.lastTick[index] === match.tick) return;
    active.lastTick[index] = match.tick;
    this.processedAt.set(w, match.tick);

    if (!active.complete[index]) {
      const b = w.body!, animation = b.animation!;
      b.previousPosition = { ...b.position };
      b.previousYaw = b.yaw;
      const delta = rotate(animation.advance(), b.yaw);
      b.position.x += delta.x;
      b.position.z += delta.z;
      w.frame = animation.frame;
      if (animation.clip.length - animation.frame < 2) {
        active.complete[index] = true;
        b.yaw += animation.clip.endTurn;
        b.loc.applyCode(animation.clip.locationCode ?? 0, b.position);
      }
    }
    this.options.afterUpdate?.(w, match);
    if (active.complete[0] && active.complete[1]) {
      active.finished = true;
      active.actor.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
      active.receiver.posture = Object.freeze({
        lying: true,
        faceDown: !active.initialPosture.faceDown,
        sitting: false,
      });
      match.release(pair, STATE.BACK_TO_STANCE, STATE.LYING);
    }
  }

  private tryBeginRelease(
    pair: Engagement,
    reason: MatReleaseReason,
    afterSubmission: boolean,
    match: Match,
    setReleasing: (release: ActiveRelease) => void,
    markFinished: () => void,
  ): boolean {
    const plan = this.options.releasePlayback(pair, reason, match);
    if (!plan) {
      this.reportGap(pair.receiver, releaseGap(reason), match);
      return false;
    }
    if (plan.kind === "immediate") {
      this.clearPairGaps(pair.actor, pair.receiver);
      this.applyLoopEndTurns(pair);
      markFinished();
      if (afterSubmission) this.options.condition.markAfterSubmission(pair.receiver);
      if (plan.receiverPosture) pair.receiver.posture = Object.freeze({ ...plan.receiverPosture });
      normalizeUnpairedPosture(pair.actor, plan.actorState);
      normalizeUnpairedPosture(pair.receiver, plan.receiverState);
      match.release(pair, plan.actorState, plan.receiverState);
      return true;
    }
    if (plan.actor.loop || plan.receiver.loop || !this.canPlayPair(plan.actor.file, plan.receiver.file)) {
      this.reportGap(pair.receiver, releaseGap(reason), match);
      return false;
    }
    this.clearPairGaps(pair.actor, pair.receiver);
    setReleasing({
      plan,
      lastTick: [match.tick, match.tick],
      complete: [false, false],
    });
    this.play(pair.actor, plan.actor);
    this.play(pair.receiver, plan.receiver);
    match.setState(pair.actor, pair.actor.state, 2);
    match.setState(pair.receiver, pair.receiver.state, 2);
    return true;
  }

  private advanceRelease(
    w: Wrestler,
    index: 0 | 1,
    pair: Engagement,
    release: ActiveRelease,
    afterSubmission: boolean,
    match: Match,
    markFinished: () => void,
  ): void {
    if (release.lastTick[index] === match.tick) return;
    release.lastTick[index] = match.tick;
    if (!release.complete[index] && this.advanceOnce(w)) {
      release.complete[index] = true;
      const clip = w.body!.animation!.clip;
      w.body!.yaw += clip.endTurn;
      w.body!.loc.applyCode(clip.locationCode ?? 0, w.body!.position);
      w.posture = Object.freeze(endPosture(clip.endCode));
    }
    this.options.afterUpdate?.(w, match);
    if (release.complete[0] && release.complete[1]) {
      markFinished();
      const actorState = release.plan.actorState ?? endState(pair.actor.body!.animation!.clip.endCode);
      const receiverState = release.plan.receiverState ?? endState(pair.receiver.body!.animation!.clip.endCode);
      if (afterSubmission) this.options.condition.markAfterSubmission(pair.receiver);
      normalizeUnpairedPosture(pair.actor, actorState);
      normalizeUnpairedPosture(pair.receiver, receiverState);
      match.release(pair, actorState, receiverState);
    }
  }

  private recordDefeat(
    kind: "pinfall" | "submission",
    winner: Wrestler,
    loser: Wrestler,
    engagement: Engagement,
    match: Match,
    mark: () => void,
  ): void {
    mark();
    const outcome: MatDefeat = Object.freeze({ kind, winner, loser, engagement, tick: match.tick });
    if (!this.defeat) this.defeat = outcome;
    this.options.onDefeat?.(outcome, match);
  }

  private hasUpdatedThisTick(w: Wrestler, match: Match): boolean {
    return this.processedAt.get(w) === match.tick || this.options.moves.hasUpdated(w, match.tick);
  }

  private ropeBreakAllowed(): boolean {
    return this.options.ropeBreakEnabled ? this.options.ropeBreakEnabled() : true;
  }

  private touchesRingRopes(w: Wrestler): boolean {
    const b = w.body, walls = this.options.walls;
    if (!b || !walls || !(b.loc.bits & LOCATION.RING)) return false;
    const sphere = wallSphere(b.position, b.joints, 0);
    return walls.some(wall =>
      Boolean(wall.location & LOCATION.RING)
      && (b.loc.touched.includes(wall.id) || wallPush(sphere, wall) !== null),
    );
  }

  private resolveAtHead(actor: Wrestler, target: Wrestler): boolean {
    if (this.options.atHead) return this.options.atHead(actor, target);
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

  private tryContinuationPlacement(continuation: AttackMove): PairPlacement | null {
    try {
      this.options.clips.get(continuation.master.actorFile);
      this.options.clips.get(continuation.master.receiverFile);
      const placement = this.options.placement(continuation.master.receiverFile);
      const { translation, yaw } = placement;
      if (![translation.x, translation.y, translation.z, yaw].every(Number.isFinite)) return null;
      return placement;
    } catch {
      return null;
    }
  }

  private canPlayPair(actorFile: number, receiverFile: number, placement?: PairPlacement): boolean {
    try {
      this.options.clips.get(actorFile);
      this.options.clips.get(receiverFile);
      if (placement) {
        const { translation, yaw } = placement;
        if (![translation.x, translation.y, translation.z, yaw].every(Number.isFinite)) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private tryPreparePairedMove(
    owner: Wrestler,
    slot: number,
    actor: Wrestler,
    receiver: Wrestler,
    match: Match,
    actorState: number,
    receiverState: number,
    existing: Engagement,
    kind: EngagementKind,
  ): (() => Engagement) | null {
    try {
      return this.options.moves.prepare(owner, slot, actor, receiver, match, actorState, receiverState, existing, kind);
    } catch {
      return null;
    }
  }

  private alignReceiver(actor: Wrestler, receiver: Wrestler, placement: PairPlacement): void {
    const offset = rotate(placement.translation, actor.body!.yaw);
    receiver.body!.position.x = actor.body!.position.x + offset.x;
    receiver.body!.position.y = actor.body!.position.y + offset.y;
    receiver.body!.position.z = actor.body!.position.z + offset.z;
    receiver.body!.yaw = actor.body!.yaw + placement.yaw;
  }

  private play(w: Wrestler, playback: MatPlayback): void {
    w.body!.animation = new AnimationPlayer(this.options.clips.get(playback.file), playback.loop, playback.rootMotion);
    w.frame = 0;
  }

  private advanceLoop(w: Wrestler): void {
    const b = w.body!, player = b.animation!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    const delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x;
    b.position.z += delta.z;
    w.frame = player.frame;
    // A loop returns to its own first frame, so a wrap applies no end turn; the loop's turn waits for the release
    // (applyLoopEndTurns). UNVERIFIED: MOVE-SYSTEM §6.4 (end turns on continued moves, decision log §36).
  }

  /**
   * Leaving a hold or pin loop for a free state: apply each member's loop end turn now, so that the free state's clips
   * (authored facing +Z) face the way the loop's pose already faces. Measured on the roster's turned loops, this cuts
   * the facing change at the release (Ultimate Punching 149° → 31°).
   * UNVERIFIED: MOVE-SYSTEM §6.4 (end turns on continued moves, decision log §36).
   */
  private applyLoopEndTurns(pair: Engagement): void {
    for (const w of [pair.actor, pair.receiver]) {
      const player = w.body?.animation;
      if (player?.loop) w.body!.yaw += player.clip.endTurn;
    }
  }

  private advanceOnce(w: Wrestler): boolean {
    const b = w.body!, player = b.animation!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    const delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x;
    b.position.z += delta.z;
    w.frame = player.frame;
    return player.done;
  }

  private clearPairGaps(a: Wrestler, b: Wrestler): void {
    this.gaps.delete(a);
    this.gaps.delete(b);
  }

  private reportGap(w: Wrestler, gap: MatGap, match: Match): void {
    if (this.gaps.get(w) !== gap) {
      this.gaps.set(w, gap);
      this.options.missing?.(w, gap, match);
    }
  }
}
