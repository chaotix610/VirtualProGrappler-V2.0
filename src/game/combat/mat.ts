/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/mat.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { ActiveMoveIdentity, MoveRecord } from "../../data/combat/types";
import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { wallPush, wallSphere } from "./collision";
import type { CombatCondition } from "./condition";
import type { Engagement, EngagementKind } from "./Engagement";
import { distance, heading, rotate } from "./geometry";
import type { Vec2, Wall } from "./geometry";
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
  stepPinTimer,
  stepSubmissionTimer,
  shouldTapOut,
} from "./matRules";
import type { PinTimerState, RefereeCount, SubmissionTimerState } from "./matRules";
import type { PairedMove, PairedMoves, PairPlacement } from "./pairedMoves";
import { endState } from "./reactionRules";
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
  readonly entry?: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
  readonly anchorReceiver?: boolean;
}

export interface GroundGrappleSetup {
  readonly actor: MatPlayback;
  readonly receiver: MatPlayback;
  readonly placement?: PairPlacement;
}

export interface RolloverPlan {
  readonly actor: MatPlayback;
  readonly receiver: MatPlayback;
  readonly placement?: PairPlacement;
  readonly anchorReceiver?: boolean;
}

export type MatReleaseReason = "kickOut" | "escape" | "ropeBreak" | "release";

export type MatReleasePlan =
  | {
    readonly kind: "clips";
    readonly actor: MatPlayback;
    readonly receiver: MatPlayback;
    readonly actorState?: number;
    readonly receiverState?: number;
    readonly placement?: PairPlacement;
    readonly anchorReceiver?: boolean;
  }
  | {
    readonly kind: "immediate";
    readonly actorState: number;
    readonly receiverState: number;
  };

export type MatGap =
  | "hold continuation"
  | "pin playback"
  | "referee count"
  | "pin kick-out"
  | "pin release"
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

export interface MatReleaseSnapshot {
  readonly actorFile: number;
  readonly receiverFile: number;
  readonly actorFrame: number;
  readonly receiverFrame: number;
  readonly actorComplete: boolean;
  readonly receiverComplete: boolean;
}

export interface PinSnapshot {
  readonly phase: "entry" | "hold" | "release" | "defeat";
  readonly remaining: number;
  readonly acceptedPresses: number;
  readonly updatesAtTwo: number;
  readonly lastRefereeCount: RefereeCount | null;
  readonly holdOrdinal: number;
  readonly pinHold: boolean;
  readonly releaseReason: MatReleaseReason | null;
  readonly release: MatReleaseSnapshot | null;
  readonly wrenchAge: number;
  readonly wrenches: number;
  readonly defeated: boolean;
}

export interface SubmissionSnapshot {
  readonly phase: "hold" | "release" | "defeat";
  readonly releaseReason: MatReleaseReason | null;
  readonly release: MatReleaseSnapshot | null;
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
  /** Called only after an eligible receiver hold update passes the rope-break check. */
  readonly refereeCount: (actor: Wrestler, receiver: Wrestler, match: Match, holdOrdinal?: number) => RefereeCount | null;
  readonly pinPlayback?: (actor: Wrestler, receiver: Wrestler, match: Match, manual: boolean) => PinCoverPlan | null;
  readonly releasePlayback: (pair: Engagement, reason: MatReleaseReason, match: Match) => MatReleasePlan | null;
  readonly submissionCrawl?: (pair: Engagement, match: Match) => Vec2 | false | null;
  readonly groundSetup: (actor: Wrestler, receiver: Wrestler, atHead: boolean, match: Match) => GroundGrappleSetup | null;
  readonly groundMoveResources?: (pair: Engagement, owner: Wrestler, attack: AttackMove) => "loading" | "missing" | null;
  readonly groundDrag?: (pair: Engagement, match: Match) => (() => void) | null;
  readonly rollover?: (actor: Wrestler, receiver: Wrestler, match: Match) => RolloverPlan | null;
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
  readonly entry: PinCoverPlan["entry"];
  readonly entryComplete: [boolean, boolean];
  entering: boolean;
  readonly continuation: AttackMove | null;
  readonly parentRecord: MoveRecord | null;
  readonly pinHold: boolean;
  readonly createdAt: number;
  readonly lastTick: [number, number];
  timer: PinTimerState;
  lastRefereeCount: RefereeCount | null;
  holdOrdinal: number;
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

interface ActiveGroundGrapple {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly setup: GroundGrappleSetup;
  readonly atHead: boolean;
  readonly postureAtGrab: EndPosture;
  readonly specialAtGrab: boolean;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  stealRequested: boolean;
  executing: boolean;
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

function releaseSnapshot({ releasing, actor, receiver }: ActivePin | ActiveSubmission): MatReleaseSnapshot | null {
  if (!releasing) return null;
  return Object.freeze({
    actorFile: releasing.plan.actor.file, receiverFile: releasing.plan.receiver.file,
    actorFrame: actor.frame, receiverFrame: receiver.frame,
    actorComplete: releasing.complete[0], receiverComplete: releasing.complete[1],
  });
}

function releaseGap(reason: MatReleaseReason): MatGap {
  if (reason === "kickOut") return "pin kick-out";
  if (reason === "escape") return "submission escape";
  if (reason === "release") return "pin release";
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
      phase: active.entering ? "entry" : active.defeated ? "defeat" : active.pendingRelease ? "release" : "hold",
      remaining: active.timer.remaining,
      acceptedPresses: active.timer.acceptedPresses,
      updatesAtTwo: active.timer.updatesAtTwo,
      lastRefereeCount: active.lastRefereeCount,
      holdOrdinal: active.holdOrdinal,
      pinHold: active.pinHold,
      releaseReason: active.pendingRelease,
      release: releaseSnapshot(active),
      wrenchAge: active.wrenchAge,
      wrenches: active.wrenches,
      defeated: active.defeated,
    });
  }

  submissionSnapshot(w: Wrestler): SubmissionSnapshot | null {
    const active = this.submissions.get(w);
    if (!active) return null;
    return Object.freeze({
      phase: active.defeated ? "defeat" : active.pendingRelease ? "release" : "hold",
      releaseReason: active.pendingRelease,
      release: releaseSnapshot(active),
      remaining: active.timer.remaining,
      acceptedPresses: active.timer.acceptedPresses,
      wrenchAge: active.wrenchAge,
      wrenches: active.wrenches,
      defeated: active.defeated,
    });
  }

  activeMove(w: Wrestler): ActiveMoveIdentity | null {
    const active = this.pins.get(w) ?? this.submissions.get(w);
    const move = active?.continuation;
    if (!active || !move || active.finished) return null;
    const { owner } = active;
    return Object.freeze({
      slot: move.slot, master: move.master.id, record: move.record.id,
      owner: owner.index, ownerId: owner.profile?.id ?? null,
      nextSlot: owner.moveset?.continuations.get(move.slot) ?? null,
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
          this.commitPin(
            move.owner,
            move.actor,
            move.receiver,
            {
              actor: { file: end.continuation!.master.actorFile, loop: true, rootMotion: false },
              receiver: { file: end.continuation!.master.receiverFile, loop: true, rootMotion: false },
              placement,
            },
            end.continuation!,
            move.move.record,
            false,
            match,
            pair,
            true,
          );
        };
      }
      const plan = this.options.pinPlayback?.(move.actor, move.receiver, match, false) ?? null;
      if (!plan || !this.canPlayCover(plan)) {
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
        this.commitPin(
          move.owner,
          move.actor,
          move.receiver,
          {
            actor: { file: end.continuation.master.actorFile, loop: true, rootMotion: false },
            receiver: { file: end.continuation.master.receiverFile, loop: true, rootMotion: false },
            placement,
          },
          end.continuation,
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
      this.commitSubmission(move.owner, move.actor, move.receiver, end.continuation, placement, match, pair, true);
    };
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
        continuation,
        continuation.record,
        false,
        match,
        existing,
        this.hasUpdatedThisTick(actor, match) && this.hasUpdatedThisTick(receiver, match),
      );
    }
    if (receiver.state !== STATE.LYING) return null;
    const plan = this.options.pinPlayback?.(actor, receiver, match, true) ?? null;
    if (!plan || !this.canPlayCover(plan)) {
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

  /** Release a completed cover at the pinner's request. */
  requestPinRelease(actor: Wrestler): boolean {
    const active = this.pins.get(actor);
    if (!active || active.actor !== actor || active.pinHold || active.entering || active.finished
        || active.defeated || active.pendingRelease) return false;
    active.pendingRelease = "release";
    return true;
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
      continuation,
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

  /** HFSM-BLUEPRINT §§6.1, 6.4: standing A within <100 of a lying opponent in the same area enters 70/71. */
  requestGroundGrapple(actor: Wrestler, target: Wrestler, match: Match): boolean {
    if (
      actor.state !== STATE.STANDING
      || actor.engagement
      || !actor.body
      || !actor.moveset
      || !target.body?.available
      || target.engagement
      || target.state !== STATE.LYING
      || !(actor.body.loc.bits & target.body.loc.bits)
      || distance(actor.body.pelvis, target.body.pelvis) >= GROUND_GRAPPLE_RANGE
    ) {
      return false;
    }
    const atHead = this.resolveAtHead(actor, target);
    const setup = this.options.groundSetup(actor, target, atHead, match);
    if (!setup || setup.actor.loop || !this.canPlayPair(setup.actor.file, setup.receiver.file, setup.placement)) {
      this.reportGap(actor, "ground setup", match);
      return true;
    }
    this.clearPairGaps(actor, target);
    if (setup.placement) this.alignReceiver(actor, target, setup.placement);
    const specialAtGrab = this.options.condition.snapshot(actor).special;
    const stealRequested = Boolean((actor.pad.down | actor.pad.pressed | actor.pad.recent) & BUTTON.B);
    const active: ActiveGroundGrapple = {
      actor,
      receiver: target,
      setup,
      atHead,
      postureAtGrab: Object.freeze({ ...target.posture }),
      specialAtGrab,
      lastTick: [-1, target.ranThisUpdate ? match.tick : -1],
      complete: [false, false],
      stealRequested,
      executing: false,
      finished: false,
    };
    this.grounds.set(actor, active);
    this.grounds.set(target, active);
    const pair = match.pair("ground", actor, STATE.GROUND_GRAPPLE_ACTOR, target, STATE.GROUND_GRAPPLE_RECEIVER);
    Object.assign(pair.hold, freshHold(specialAtGrab, stealRequested));
    Object.assign(pair.reversal, { rolled: false, reversed: false, frontPending: false, swapDone: false });
    pair.move = null;
    if (actor.ranThisUpdate) this.updateGround(actor, match);
    return true;
  }

  /** HFSM-BLUEPRINT §6.1: standing C-Left within <100 of a lying opponent in the same area enters rollover 54/55. */
  requestRollover(actor: Wrestler, match: Match): boolean {
    if (actor.state !== STATE.STANDING || actor.engagement || !actor.body) return false;
    const target = actor.body.focus;
    if (
      !target?.body?.available
      || target.engagement
      || target.state !== STATE.LYING
      || !(actor.body.loc.bits & target.body.loc.bits)
      || distance(actor.body.pelvis, target.body.pelvis) >= GROUND_GRAPPLE_RANGE
    ) {
      return false;
    }
    const plan = this.options.rollover?.(actor, target, match) ?? null;
    if (!plan || plan.actor.loop || plan.receiver.loop || !this.canPlayPair(plan.actor.file, plan.receiver.file, plan.placement)) {
      this.reportGap(actor, "rollover", match);
      return true;
    }
    this.clearPairGaps(actor, target);
    if (plan.placement) this.alignPair(actor, target, plan.placement, plan.anchorReceiver);
    const active: ActiveRollover = {
      actor,
      receiver: target,
      actorClip: this.options.clips.get(plan.actor.file),
      receiverClip: this.options.clips.get(plan.receiver.file),
      initialPosture: Object.freeze({ ...target.posture }),
      lastTick: [-1, target.ranThisUpdate ? match.tick : -1],
      complete: [false, false],
      finished: false,
    };
    this.rollovers.set(actor, active);
    this.rollovers.set(target, active);
    const pair = match.pair("ground", actor, STATE.ROLLOVER_ACTOR, target, STATE.ROLLOVER_RECEIVER);
    pair.move = null;
    if (actor.ranThisUpdate) this.updateRollover(actor, match);
    return true;
  }

  private commitPin(
    owner: Wrestler,
    actor: Wrestler,
    receiver: Wrestler,
    plan: PinCoverPlan,
    continuation: AttackMove | null,
    parentRecord: MoveRecord | null,
    pinHold: boolean,
    match: Match,
    existing: Engagement | undefined,
    createdThisTick: boolean,
  ): Engagement {
    if (plan.placement) this.alignPair(actor, receiver, plan.placement, plan.anchorReceiver);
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
      entry: plan.entry,
      entryComplete: [false, false],
      entering: Boolean(plan.entry),
      continuation,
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
      holdOrdinal: 0,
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
    const entry = active.entering ? active.entry : undefined;
    this.play(w, w === active.actor ? entry?.actor ?? active.actorPlayback : entry?.receiver ?? active.receiverPlayback);
    w.body.commitPose(true);
  }

  private enterSubmission(w: Wrestler): void {
    const active = this.submissions.get(w);
    if (!active || !w.body) throw new Error("Enter states 72/73 through Mat submission transitions");
    const file = w === active.actor ? active.continuation.master.actorFile : active.continuation.master.receiverFile;
    this.play(w, { file, loop: true, rootMotion: false });
    w.body.commitPose(true);
  }

  private enterGround(w: Wrestler): void {
    const active = this.grounds.get(w);
    if (!active || !w.body) throw new Error("Enter states 70/71 through Mat.requestGroundGrapple");
    this.play(w, w === active.actor ? active.setup.actor : active.setup.receiver);
    w.body.commitPose(true);
  }

  private enterRollover(w: Wrestler): void {
    const active = this.rollovers.get(w);
    if (!active || !w.body) throw new Error("Enter states 54/55 through Mat.requestRollover");
    const clip = w === active.actor ? active.actorClip : active.receiverClip;
    w.body.animation = new AnimationPlayer(clip, false, true);
    w.frame = 0;
    w.body.commitPose(true);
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

    if (active.entering) {
      if (!active.entryComplete[index]) active.entryComplete[index] = this.advanceOnce(w);
      this.options.afterUpdate?.(w, match);
      if (active.entryComplete[0] && active.entryComplete[1] && active.lastTick.every(tick => tick === match.tick)) {
        active.entering = false;
        this.play(active.actor, active.actorPlayback);
        this.play(active.receiver, active.receiverPlayback);
      }
      return;
    }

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
      const record = active.continuation?.record;
      if (active.pinHold && record) {
        active.wrenchAge++;
        if (active.wrenchAge % HOLD_WRENCH_INTERVAL === 0) {
          active.wrenches++;
          this.options.condition.applyRecordHit(
            active.actor,
            active.owner,
            active.receiver,
            record,
            null,
            match,
          );
          this.options.onHoldDamage?.(active.actor, active.receiver, record, match);
        }
      }
      this.options.afterUpdate?.(w, match);
      return;
    }

    const ropeCheckRecord = active.continuation?.record ?? active.parentRecord;
    if (this.ropeBreakAllowed() && canRopeBreakPin(ropeCheckRecord) && this.touchesRingRopes(w)) {
      active.pendingRelease = "ropeBreak";
      if (this.tryBeginRelease(pair, "ropeBreak", false, match, r => { active.releasing = r; }, () => { active.finished = true; })) {
        return;
      }
      return;
    }

    const count = this.options.refereeCount(active.actor, active.receiver, match, ++active.holdOrdinal);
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

    if (!record.noCrawlToTheRopes && w.pad.pressed !== 0) {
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
    const active = this.grounds.get(w);
    if (!active) throw new Error("Missing ground grapple");
    const pair = w.engagement;
    if (!pair || active.finished) return;
    const index = w === active.actor ? 0 : 1;
    if (active.lastTick[index] === match.tick) return;
    active.lastTick[index] = match.tick;
    this.processedAt.set(w, match.tick);

    if (active.executing) {
      this.executeGroundGrapple(pair, active, match);
      return;
    }

    // Ground setup is intentionally supplied by a hook because source data
    // can identify a legal relationship without identifying every authored
    // contact/placement clip. A missing hook is reported and the sandbox
    // pauses instead of inventing a transform that would teach the wrong rule.

    if (index === 1) {
      this.checkGroundReversal(w, pair, match);
    } else {
      const recent = w.pad.down | w.pad.pressed | w.pad.recent;
      if ((recent & (BUTTON.A | BUTTON.B)) === (BUTTON.A | BUTTON.B)) {
        active.stealRequested = true;
      }
      if (w.pad.down & BUTTON.C_LEFT) {
        const drag = this.options.groundDrag?.(pair, match) ?? null;
        if (!drag) {
          this.reportGap(w, "ground drag", match);
          return;
        }
        this.gaps.delete(w);
        active.finished = true;
        drag();
        return;
      }
      this.gaps.delete(w);
    }

    if (index === 1 && active.setup.receiver.loop) {
      this.advanceLoop(w);
      active.complete[index] = true;
    } else if (!active.complete[index]) {
      if (this.advanceOnce(w)) active.complete[index] = true;
    }
    this.options.afterUpdate?.(w, match);

    // The receiver's pose may loop, but their final reversal input still
    // belongs to the kneeling window before the move is selected.
    if (active.complete[0] && active.complete[1] && active.lastTick.every(tick => tick === match.tick)
        && !(active.actor.pad.down & BUTTON.C_LEFT)) {
      this.executeGroundGrapple(pair, active, match);
    }
  }

  private executeGroundGrapple(pair: Engagement, active: ActiveGroundGrapple, match: Match): void {
    active.executing = true;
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

    const attack = choice.owner.moveset && availableAttack(choice.owner.moveset, choice.slot, this.options.catalog);
    const resources = attack && this.options.groundMoveResources?.(pair, choice.owner, attack);
    if (resources === "loading") return;
    if (resources === "missing") {
      this.reportGap(active.actor, "ground move", match);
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
      Boolean(this.options.groundMoveResources),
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
      if (animation.done) {
        active.complete[index] = true;
        b.yaw += animation.clip.endTurn;
        b.loc.applyCode(animation.clip.locationCode ?? 0, b.position);
        w.setEndPosture(animation.clip.endCode);
      }
    }
    this.options.afterUpdate?.(w, match);
    if (active.complete[0] && active.complete[1]) {
      active.finished = true;
      normalizeUnpairedPosture(active.actor, STATE.BACK_TO_STANCE);
      const faceDown = !active.initialPosture.faceDown;
      const posture = active.receiver.posture;
      if (!posture.lying || posture.faceDown !== faceDown || posture.sitting) {
        active.receiver.posture = Object.freeze({ lying: true, faceDown, sitting: false });
      }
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
      markFinished();
      if (afterSubmission) this.options.condition.markAfterSubmission(pair.receiver);
      normalizeUnpairedPosture(pair.actor, plan.actorState);
      normalizeUnpairedPosture(pair.receiver, plan.receiverState);
      match.release(pair, plan.actorState, plan.receiverState);
      return true;
    }
    if (plan.actor.loop || plan.receiver.loop || !this.canPlayPair(plan.actor.file, plan.receiver.file, plan.placement)) {
      this.reportGap(pair.receiver, releaseGap(reason), match);
      return false;
    }
    this.clearPairGaps(pair.actor, pair.receiver);
    setReleasing({
      plan,
      lastTick: [match.tick, match.tick],
      complete: [false, false],
    });
    if (plan.placement) this.alignPair(pair.actor, pair.receiver, plan.placement, plan.anchorReceiver);
    this.play(pair.actor, plan.actor);
    this.play(pair.receiver, plan.receiver);
    if (plan.placement) {
      pair.actor.body!.commitPose(true);
      pair.receiver.body!.commitPose(true);
    }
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
      w.setEndPosture(clip.endCode);
    }
    this.options.afterUpdate?.(w, match);
    // The shorter clip can finish earlier. Both wrestlers must consume their
    // paired turn before entering recovery so neither can skip state 49.
    if (release.complete[0] && release.complete[1] && release.lastTick.every(tick => tick === match.tick)) {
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
    anchorReceiver = false,
  ): (() => Engagement) | null {
    try {
      const start = this.options.moves.prepare(owner, slot, actor, receiver, match, actorState, receiverState, existing, kind);
      if (!anchorReceiver) return start;
      const attack = availableAttack(owner.moveset!, slot, this.options.catalog)!;
      const placement = this.options.placement(attack.master.receiverFile);
      return () => {
        this.alignPair(actor, receiver, placement, true);
        return start();
      };
    } catch {
      return null;
    }
  }

  private canPlayCover(plan: PinCoverPlan): boolean {
    const { actor, receiver, placement, entry } = plan;
    return this.canPlayPair(actor.file, receiver.file, placement) &&
      (!entry || (!entry.actor.loop && !entry.receiver.loop && this.canPlayPair(entry.actor.file, entry.receiver.file)));
  }

  private alignPair(actor: Wrestler, receiver: Wrestler, placement: PairPlacement, anchorReceiver = false): void {
    if (!anchorReceiver) {
      this.alignReceiver(actor, receiver, placement);
      return;
    }
    const a = actor.body!, b = receiver.body!;
    a.yaw = b.yaw - placement.yaw;
    const offset = rotate(placement.translation, a.yaw);
    a.position.x = b.position.x - offset.x;
    a.position.y = b.position.y - offset.y;
    a.position.z = b.position.z - offset.z;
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
    if (player.loop && player.frame === 0) b.yaw += player.clip.endTurn;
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
