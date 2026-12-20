/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/mat.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { fittedContinuationParents, sameTakeContinuationParents } from "../../data/combat/pairedHandoffs";
import type { ActiveMoveIdentity, MoveRecord } from "../../data/combat/types";
import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { floorWallPush, wallPush, wallSphere } from "./collision";
import type { CombatCondition } from "./condition";
import type { Engagement, EngagementKind, MotionUpdate } from "./Engagement";
import { angleDifference, distance, heading, rotate } from "./geometry";
import type { Vec2, Vec3, Wall } from "./geometry";
import { BUTTON } from "./input/buttons";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import { isDownedMatContact } from "./matSelectors";
import {
  canRopeBreakPin,
  canRopeBreakSubmission,
  chooseGroundGrapple,
  groundClassPlacement,
  HOLD_WRENCH_INTERVAL,
  initialPinTimer,
  initialSubmissionEscapeTimer,
  stepPinTimer,
  stepSubmissionTimer,
  shouldTapOut,
} from "./matRules";
import type { PinTimerState, RefereeCount, SubmissionTimerState } from "./matRules";
import { pairedClipComplete, pairedReceiverTransform } from "./pairedMoves";
import type { PairedMove, PairedMoves, PairPlacement } from "./pairedMoves";
import { endState } from "./reactionRules";
import type { EndPosture } from "./reactionRules";
import { REVERSAL_BUTTON_MASK, spiritReversalChance } from "./reversalRules";
import type { CombatSpirit } from "./spirit";
import type { StateRegistry } from "./stateRegistry";
import type { HoldEnding } from "./strikeCombat";
import { inTransition } from "./transitions";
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
  /**
   * DIVES-AND-PINS-SPEC DV-D7: the receiver in the actor's entry frame. When set, the commit does not align the
   * pair; the actor glides to this placement (receiver anchored) and `placement` re-aligns the pair at the hold.
   */
  readonly entryPlacement?: PairPlacement;
  /** DV-D7: entry updates over which the actor glides from its commit transform to `entryPlacement`. */
  readonly entryGlide?: number;
}

export interface GroundGrappleSetup {
  readonly actor: MatPlayback;
  readonly receiver: MatPlayback;
  readonly placement?: PairPlacement;
}

/**
 * MATREC-D1–D5: one ground-drag group (entry, loop, let-go) for states 70/71.
 * Clips play one-shot with root motion; each loop cycle is chained with
 * `AnimationPlayer.continueWith` so its travel carries. Distances are game
 * units, the same as `Body.position`, and measured from the actor's pelvis
 * along the loop's authored travel direction.
 */
export interface GroundDragPlan {
  readonly entry: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
  readonly loop: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
  readonly letGo: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
  /** Receiver root in the actor frame, as for rollover and pins. */
  readonly placement: PairPlacement;
  /** Keep the lying receiver in place and re-place the actor. */
  readonly anchorReceiver: boolean;
  /** Free distance behind the actor needed for entry plus let-go. */
  readonly entryClearance: number;
  /** Free distance behind the actor needed for one more cycle plus let-go. */
  readonly lookAheadClearance: number;
  /** Half-width of the corridor the pair sweeps. */
  readonly lateralHalfWidth: number;
}

/** CPU-SPEC M10-03: public ground-grapple phase for perception and tests. */
export interface GroundSnapshot {
  readonly role: "actor" | "receiver";
  /** `decision`: setup complete, waiting for A/B, steal or C-Left. */
  readonly phase: "setup" | "decision" | "dragging" | "executing";
  readonly atHead: boolean;
  /** The receiver's posture when the ground grapple began. */
  readonly posture: EndPosture;
  readonly drag: { readonly phase: "entry" | "loop" | "letGo"; readonly cycles: number } | null;
}

export interface RolloverPlan {
  readonly actor: MatPlayback;
  readonly receiver: MatPlayback;
  readonly placement?: PairPlacement;
  readonly anchorReceiver?: boolean;
  readonly entry?: { readonly actor: MatPlayback; readonly receiver: MatPlayback };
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
  readonly floorWalls?: readonly Wall[];
  readonly ropeBreakEnabled?: () => boolean;
  /** Called only after an eligible receiver hold update passes the rope-break check. */
  readonly refereeCount: (actor: Wrestler, receiver: Wrestler, match: Match, holdOrdinal?: number) => RefereeCount | null;
  readonly pinPlayback?: (actor: Wrestler, receiver: Wrestler, match: Match, manual: boolean) => PinCoverPlan | null;
  readonly releasePlayback: (pair: Engagement, reason: MatReleaseReason, match: Match) => MatReleasePlan | null;
  readonly submissionCrawl?: (pair: Engagement, match: Match) => Vec2 | false | null;
  readonly groundSetup: (actor: Wrestler, receiver: Wrestler, atHead: boolean, match: Match) => GroundGrappleSetup | null;
  readonly groundMoveAvailable?: (owner: Wrestler, attack: AttackMove) => boolean;
  readonly groundMoveResources?: (pair: Engagement, owner: Wrestler, attack: AttackMove) => "loading" | "missing" | null;
  /**
   * Called on the actor's 70 update while C-Left is held. A function keeps the
   * legacy immediate hand-off; a plan runs the MATREC-D3–D5 drag in 70/71;
   * null reports the "ground drag" gap.
   */
  readonly groundDrag?: (pair: Engagement, match: Match) => GroundDragPlan | (() => void) | null;
  /**
   * DIR-D1: directed eligibility. False releases a cover or pin-type hold
   * (reason "release") on the first otherwise eligible receiver hold update.
   * Omitted = every fall is eligible (undirected default).
   */
  readonly pinAllowed?: (actor: Wrestler, receiver: Wrestler, match: Match) => boolean;
  /**
   * DIR-D1: directed eligibility. False keeps wrench damage and escape, but a
   * wrench that would tap out requests release (reason "release") instead.
   */
  readonly submissionAllowed?: (actor: Wrestler, receiver: Wrestler, match: Match) => boolean;
  readonly rollover?: (actor: Wrestler, receiver: Wrestler, match: Match) => RolloverPlan | null;
  readonly atHead?: (actor: Wrestler, receiver: Wrestler) => boolean;
  readonly onHoldDamage?: (attacker: Wrestler, receiver: Wrestler, record: MoveRecord, match: Match) => void;
  readonly onNextSlot?: (slot: number | null) => void;
  readonly onDefeat?: (outcome: MatDefeat, match: Match) => void;
  readonly missing?: (w: Wrestler, gap: MatGap, match: Match) => void;
  readonly afterUpdate?: MotionUpdate;
  readonly synthesizeLying?: (w: Wrestler) => boolean;
}

interface ActiveRelease {
  readonly plan: Extract<MatReleasePlan, { kind: "clips" }>;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
}

/** DV-D7: a linear actor glide over the first entry updates (x / z / yaw; y unchanged). */
interface EntryGlide {
  readonly from: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly to: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly updates: number;
  age: number;
}

interface ActivePin {
  readonly owner: Wrestler;
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly actorPlayback: MatPlayback;
  readonly receiverPlayback: MatPlayback;
  readonly entry: PinCoverPlan["entry"];
  readonly entryComplete: [boolean, boolean];
  /** DV-D7: re-align the pair to the hold placement at the entry → hold switch. */
  readonly holdPlacement: PairPlacement | null;
  readonly glide: EntryGlide | null;
  entering: boolean;
  readonly continuation: AttackMove | null;
  readonly parentRecord: MoveRecord | null;
  readonly pinHold: boolean;
  readonly groundOpener: boolean;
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
  readonly groundOpener: boolean;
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

interface ActiveDrag {
  readonly plan: GroundDragPlan;
  phase: "entry" | "loop" | "letGo";
  cycles: number;
  readonly complete: [boolean, boolean];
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
  kneelStart: { readonly position: Vec2; readonly yaw: number } | null;
  stealRequested: boolean;
  baseFallback: boolean;
  executing: boolean;
  finished: boolean;
  drag: ActiveDrag | null;
  /** The plan the actor's hook returned on `dragPlanTick`. */
  dragPlan: GroundDragPlan | null;
  dragPlanTick: number;
  /** VPG design: after a let-go, a new drag needs C-Left released first. */
  dragRearm: boolean;
}

interface DragTransform {
  readonly position: Vec3;
  readonly yaw: number;
}

interface ActiveRollover {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly plan: RolloverPlan;
  readonly initialPosture: EndPosture;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  readonly glide: EntryGlide | null;
  entering: boolean;
  finished: boolean;
}

/**
 * The actor transform `alignPair(actor, receiver, placement, true)` produces: the receiver stays and the actor
 * stands where `placement` puts the receiver relative to it (x / z / yaw; y is the caller's).
 */
export function anchoredActorTransform(receiver: Wrestler, placement: PairPlacement): { x: number; z: number; yaw: number } {
  const b = receiver.body!, yaw = b.yaw - placement.yaw;
  const offset = rotate(placement.translation, yaw);
  return { x: b.position.x - offset.x, z: b.position.z - offset.z, yaw };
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

const IMMEDIATE_STANCE_RELEASE: MatReleasePlan = Object.freeze({
  kind: "immediate", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING,
});

/**
 * DIR-D1 (directed matches only): extend a base release selector with the
 * approved VPG immediate release. A `74/75` pin-type hold leaves to `48/49` on
 * kick-out, rope break or rules-disabled release, and a rules-disabled
 * submission (`72/73`, reason "release") leaves through the same immediate
 * `48/49` exit. Every plan the base selector supplies is kept unchanged.
 */
export function directedReleasePlayback(base: MatOptions["releasePlayback"]): MatOptions["releasePlayback"] {
  return (pair, reason, match) => {
    const plan = base(pair, reason, match);
    if (plan) return plan;
    if (pair.actor.state === STATE.PIN_HOLD_ACTOR && reason !== "escape") return IMMEDIATE_STANCE_RELEASE;
    if (pair.actor.state === STATE.SUBMISSION_ACTOR && reason === "release") return IMMEDIATE_STANCE_RELEASE;
    return null;
  };
}

/** Horizontal distance between two players' local roots (same body frame). */
function rootGap(a: AnimationPlayer, b: AnimationPlayer): number {
  const ra = a.localJoints()[0], rb = b.localJoints()[0];
  return Math.hypot(ra.x - rb.x, ra.z - rb.z);
}

/** An unadvanced copy of a root-motion player that keeps its extracted-root offset. */
function restartedCopy(player: AnimationPlayer): AnimationPlayer {
  const first = player.clip.frames[0][0], root = player.localJoints()[0];
  return new AnimationPlayer(player.clip, false, true, { x: first.x - root.x, z: first.z - root.z });
}

/**
 * MATREC-D3: chain a drag clip with `continueWith`, choosing the authored
 * origin with the smallest root discontinuity: the current clip's end (entry →
 * loop, let-go authored at loop end), its start (each new loop cycle, let-go
 * authored at loop start), or one virtual loop cycle on (a let-go authored at
 * loop end following the entry). Ties keep the current clip's end.
 */
function dragContinuation(current: AnimationPlayer, clip: AnimationClip, loopClip: AnimationClip): AnimationPlayer {
  const fromEnd = current.continueWith(clip);
  const fromStart = restartedCopy(current).continueWith(clip);
  let best = rootGap(current, fromStart) < rootGap(current, fromEnd) ? fromStart : fromEnd;
  if (clip !== loopClip) {
    const loop = dragContinuation(current, loopClip, loopClip);
    loop.elapsed = loop.clip.length;
    const viaLoop = loop.continueWith(clip);
    if (rootGap(current, viaLoop) < rootGap(current, best)) best = viaLoop;
  }
  return best;
}

function worldJoints(player: AnimationPlayer, position: Vec3, yaw: number): Vec3[] {
  return player.localJoints().map(joint => {
    const v = rotate(joint, yaw);
    return { x: position.x + v.x, y: position.y + v.y, z: position.z + v.z };
  });
}

function finiteDistance(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/** Liang–Barsky: does segment p→q enter the axis-aligned box [u0,u1]×[v0,v1]? */
function segmentHitsBox(p: Vec2, q: Vec2, u0: number, u1: number, v0: number, v1: number): boolean {
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dz = q.z - p.z;
  for (const [denominator, numerator] of [[-dx, p.x - u0], [dx, u1 - p.x], [-dz, p.z - v0], [dz, v1 - p.z]] as const) {
    if (denominator === 0) {
      if (numerator < 0) return false;
      continue;
    }
    const t = numerator / denominator;
    if (denominator < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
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

  /** CPU-SPEC M10-03: read-only ground-grapple phase; null outside 70/71. */
  groundSnapshot(w: Wrestler): GroundSnapshot | null {
    const active = this.grounds.get(w);
    if (!active || active.finished || (w !== active.actor && w !== active.receiver)) return null;
    const drag = active.drag;
    return Object.freeze({
      role: w === active.actor ? "actor" : "receiver",
      phase: active.executing ? "executing" : drag ? "dragging" : active.complete[0] && active.complete[1] ? "decision" : "setup",
      atHead: active.atHead,
      posture: active.postureAtGrab,
      drag: drag ? Object.freeze({ phase: drag.phase, cycles: drag.cycles }) : null,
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
    const slot = move.move.slot;
    const groundOpener = (slot >= 155 && slot <= 158) || (slot >= 236 && slot <= 251);
    // PairedMoves applies the outgoing end turn before invoking the commit.
    // Sample the opener pelvis under its playback yaw.
    const rebase = groundOpener ? { ...move.actor.body!.pelvis } : undefined;
    if (end.kind === "pin") {
      const continuation = end.continuation;
      if (continuation) {
        const placement = this.tryContinuationPlacement(continuation, move.actorClip.file);
        if (!placement) {
          this.reportGap(move.actor, "hold continuation", match);
          return null;
        }
        return () => {
          this.continueSameTake(move, continuation);
          this.clearPairGaps(move.actor, move.receiver);
          this.options.onNextSlot?.(continuation.slot);
          this.commitPin(
            move.owner,
            move.actor,
            move.receiver,
            {
              actor: { file: continuation.master.actorFile, loop: true, rootMotion: false },
              receiver: { file: continuation.master.receiverFile, loop: true, rootMotion: false },
              placement,
            },
            continuation,
            move.move.record,
            false,
            match,
            pair,
            true,
            rebase,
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

    const placement = this.tryContinuationPlacement(end.continuation, move.actorClip.file);
    if (!placement) {
      this.reportGap(move.actor, "hold continuation", match);
      return null;
    }

    if (end.actorState === STATE.PIN_HOLD_ACTOR) {
      return () => {
        this.continueSameTake(move, end.continuation);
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
          rebase,
        );
      };
    }

    return () => {
      this.continueSameTake(move, end.continuation);
      this.clearPairGaps(move.actor, move.receiver);
      this.options.onNextSlot?.(end.continuation.slot);
      this.commitSubmission(move.owner, move.actor, move.receiver, end.continuation, placement, match, pair, true, rebase);
    };
  }

  // VPG design: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D6.
  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D1. Start reviewed edges on the opener's drawn pelvis.
  private continueSameTake(move: PairedMove, continuation: AttackMove): void {
    const actorFile = continuation.master.actorFile;
    const parentFile = move.actorClip.file;
    if (!sameTakeContinuationParents.get(actorFile)?.has(parentFile)
        && !fittedContinuationParents.get(actorFile)?.has(parentFile)) return;
    const body = move.actor.body!;
    // The parent's player is still installed and applyEnding has already turned the body.
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D3. Keep the opener's drawn facing through the hold.
    body.yaw -= move.actorClip.endTurn;
    const drawn = rotate(body.animation!.localJoints()[0], body.yaw);
    const first = rotate(this.options.clips.get(actorFile).frames[0][0], body.yaw);
    body.position.x += drawn.x - first.x;
    body.position.z += drawn.z - first.z;
    body.previousPosition = { ...body.position };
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
    if (receiver.state !== STATE.LYING || inTransition(receiver)) return null;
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

  /**
   * VPG design: DIVES-AND-PINS-SPEC DV-D7 / DV-D8. Whether an endsInPin dive may cover this receiver: in 49, lying
   * face up, not sitting, unpaired, not in a transition, both in the ring, and `pinAllowed` (if set) accepts.
   */
  canStartDivePin(actor: Wrestler, receiver: Wrestler, match: Match): boolean {
    const a = actor.body, b = receiver.body;
    if (!a || !b || actor === receiver || actor.engagement || receiver.engagement) return false;
    if (receiver.state !== STATE.LYING || !receiver.posture.lying || receiver.posture.faceDown || receiver.posture.sitting) return false;
    if (!b.available || inTransition(receiver)) return false;
    if (a.loc.bits !== LOCATION.RING || b.loc.bits !== LOCATION.RING) return false;
    return !this.options.pinAllowed || this.options.pinAllowed(actor, receiver, match);
  }

  /**
   * VPG design: DIVES-AND-PINS-SPEC DV-D7. Start the auto-pin of an endsInPin dive: refuse (null, no gap) unless
   * `canStartDivePin`; report "pin playback" if the plan cannot play; else commit 68/69 on the cover entry.
   */
  startDivePin(actor: Wrestler, receiver: Wrestler, plan: PinCoverPlan, record: MoveRecord, match: Match): Engagement | null {
    if (!this.canStartDivePin(actor, receiver, match)) return null;
    if (!this.canPlayCover(plan)) {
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
      record,
      false,
      match,
      undefined,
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

  /** HFSM-BLUEPRINT §§6.1, 6.4: standing A in contact with a lying opponent enters 70/71. */
  requestGroundGrapple(actor: Wrestler, target: Wrestler, match: Match): boolean {
    if (actor.state !== STATE.STANDING || actor.engagement || !actor.moveset || !isDownedMatContact(actor, target)) return false;
    const atHead = this.resolveAtHead(actor, target);
    const setup = this.options.groundSetup(actor, target, atHead, match);
    if (!setup || setup.actor.loop || !this.canPlayPair(setup.actor.file, setup.receiver.file, setup.placement)) {
      this.reportGap(actor, "ground setup", match);
      return true;
    }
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
      kneelStart: null,
      stealRequested,
      baseFallback: false,
      executing: false,
      finished: false,
      drag: null,
      dragPlan: null,
      dragPlanTick: -1,
      dragRearm: false,
    };
    if (this.options.groundMoveAvailable) {
      const choice = this.groundChoice(active);
      if (!this.groundAttack(choice.owner, choice.slot) && !this.groundAttack(actor, choice.baseSlot)) return false;
    }
    this.clearPairGaps(actor, target);
    if (setup.placement) this.alignReceiver(actor, target, setup.placement);
    this.grounds.set(actor, active);
    this.grounds.set(target, active);
    const pair = match.pair("ground", actor, STATE.GROUND_GRAPPLE_ACTOR, target, STATE.GROUND_GRAPPLE_RECEIVER);
    Object.assign(pair.hold, freshHold(specialAtGrab, stealRequested));
    Object.assign(pair.reversal, { rolled: false, reversed: false, frontPending: false, swapDone: false });
    pair.move = null;
    if (actor.ranThisUpdate) this.updateGround(actor, match);
    return true;
  }

  /** HFSM-BLUEPRINT §6.1: standing C-Left in contact with a lying opponent enters rollover 54/55. */
  requestRollover(actor: Wrestler, match: Match): boolean {
    if (actor.state !== STATE.STANDING || actor.engagement || !actor.body) return false;
    const target = actor.body.focus;
    if (!target || !isDownedMatContact(actor, target)) return false;
    const plan = this.options.rollover?.(actor, target, match) ?? null;
    const entry = plan?.entry;
    if (!plan || plan.actor.loop || plan.receiver.loop || !this.canPlayPair(plan.actor.file, plan.receiver.file, plan.placement) ||
      (entry && (entry.actor.loop || entry.receiver.loop || !this.canPlayPair(entry.actor.file, entry.receiver.file)))) {
      this.reportGap(actor, "rollover", match);
      return true;
    }
    this.clearPairGaps(actor, target);
    const receiver = target.body!, receiverPelvis = receiver.pelvis;
    const glide = entry && plan.placement && plan.anchorReceiver ? {
      from: { ...actor.body.position, yaw: actor.body.yaw },
      to: anchoredActorTransform(target, plan.placement),
      updates: this.options.clips.get(entry.actor.file).length,
      age: 0,
    } : null;
    if (!entry && plan.placement) this.alignPair(actor, target, plan.placement, plan.anchorReceiver);
    const active: ActiveRollover = {
      actor,
      receiver: target,
      plan,
      initialPosture: Object.freeze({ ...target.posture }),
      lastTick: [-1, target.ranThisUpdate ? match.tick : -1],
      complete: [false, false],
      glide,
      entering: Boolean(entry),
      finished: false,
    };
    this.rollovers.set(actor, active);
    this.rollovers.set(target, active);
    const pair = match.pair("ground", actor, STATE.ROLLOVER_ACTOR, target, STATE.ROLLOVER_RECEIVER);
    pair.move = null;
    if (entry) receiver.rebasePelvis(receiverPelvis);
    else if (plan.anchorReceiver) this.rebaseRollover(active, receiverPelvis);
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
    rebase?: Vec2,
  ): Engagement {
    if (!rebase && !plan.entryPlacement && plan.placement) this.alignPair(actor, receiver, plan.placement, plan.anchorReceiver);
    // VPG design: DIVES-AND-PINS-SPEC DV-D7. A dive cover glides into its entry placement; the hold re-aligns later.
    const glide: EntryGlide | null = plan.entryPlacement && plan.entryGlide ? {
      from: { x: actor.body!.position.x, z: actor.body!.position.z, yaw: actor.body!.yaw },
      to: anchoredActorTransform(receiver, plan.entryPlacement),
      updates: plan.entryGlide,
      age: 0,
    } : null;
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
      holdPlacement: plan.entryPlacement && plan.placement ? plan.placement : null,
      glide,
      entering: Boolean(plan.entry),
      continuation,
      parentRecord,
      pinHold,
      groundOpener: rebase !== undefined,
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
    if (rebase && plan.placement) this.alignRebasedHold(actor, receiver, plan.placement, rebase);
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
    rebase?: Vec2,
  ): Engagement {
    if (!rebase) this.alignReceiver(actor, receiver, placement);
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
      groundOpener: rebase !== undefined,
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
    if (rebase) this.alignRebasedHold(actor, receiver, placement, rebase);
    return pair;
  }

  private alignRebasedHold(actor: Wrestler, receiver: Wrestler, placement: PairPlacement, endpoint: Vec2): void {
    actor.body!.rebasePelvis(endpoint);
    this.alignReceiver(actor, receiver, placement);
    actor.body!.commitPose(true);
    receiver.body!.commitPose(true);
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
    if (w === active.actor && active.setup.actor.file === 12168) {
      active.kneelStart = { position: { ...w.body.position }, yaw: w.body.yaw };
    }
    w.body.commitPose(true);
  }

  private enterRollover(w: Wrestler): void {
    const active = this.rollovers.get(w);
    if (!active || !w.body) throw new Error("Enter states 54/55 through Mat.requestRollover");
    const playback = active.entering ? active.plan.entry! : active.plan;
    this.play(w, w === active.actor ? playback.actor : playback.receiver);
    w.body.commitPose(true);
  }

  private rebaseRollover(active: ActiveRollover, endpoint: Vec2): void {
    const { x, z } = active.receiver.body!.pelvis;
    // Preserve the receiver's world pelvis by shifting the pair's authored placement together.
    for (const w of [active.actor, active.receiver]) {
      const body = w.body!;
      body.position.x += endpoint.x - x;
      body.position.z += endpoint.z - z;
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
      body.commitPose(true);
    }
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
      else this.snapshotMotion(w);
      if (index === 0 && active.glide) this.stepGlide(w, active.glide);
      this.options.afterUpdate?.(w, match, "shared");
      if (active.entryComplete[0] && active.entryComplete[1] && active.lastTick.every(tick => tick === match.tick)) {
        active.entering = false;
        if (active.holdPlacement) {
          // VPG design: DIVES-AND-PINS-SPEC DV-D7. Switch to the hold on its own placement, receiver anchored.
          this.alignPair(active.actor, active.receiver, active.holdPlacement, true);
          const b = active.actor.body!;
          b.previousPosition = { ...b.position };
          b.previousYaw = b.yaw;
        }
        this.play(active.actor, active.actorPlayback);
        this.play(active.receiver, active.receiverPlayback);
        if (active.holdPlacement) active.actor.body!.commitPose(true);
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
      this.options.afterUpdate?.(w, match, "sides");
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
      this.options.afterUpdate?.(w, match, "shared");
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

    this.options.afterUpdate?.(w, match, "shared");
    if (this.options.pinAllowed && !this.options.pinAllowed(active.actor, active.receiver, match)) {
      active.pendingRelease = "release";
      this.tryBeginRelease(pair, "release", false, match, r => { active.releasing = r; }, () => { active.finished = true; });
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
      this.options.afterUpdate?.(w, match, "sides");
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
          if (!this.options.submissionAllowed || this.options.submissionAllowed(active.actor, active.receiver, match)) {
            this.recordDefeat("submission", active.actor, active.receiver, pair, match, () => { active.defeated = true; });
          } else {
            // DIR-D1: a disabled or outside finish releases on the receiver's turn.
            active.pendingRelease = "release";
          }
        }
      }
      this.options.afterUpdate?.(w, match, active.defeated || active.pendingRelease ? "sides" : "shared");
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

    this.options.afterUpdate?.(w, match, "shared");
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

    if (active.drag) {
      this.updateDrag(w, index, active, match);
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
        if (typeof drag === "function") {
          this.gaps.delete(w);
          active.finished = true;
          drag();
          return;
        }
        // MATREC-D3: the plan starts at the post-setup decision (below).
        active.dragPlan = drag;
        active.dragPlanTick = match.tick;
      } else {
        active.dragRearm = false;
      }
      this.gaps.delete(w);
    }

    if (index === 1 && active.setup.receiver.loop) {
      this.advanceLoop(w);
      active.complete[index] = true;
    } else if (!active.complete[index]) {
      if (this.advanceOnce(w)) active.complete[index] = true;
      if (index === 0 && active.kneelStart) this.alignKneel(active, active.kneelStart);
    } else this.snapshotMotion(w);
    this.options.afterUpdate?.(w, match, active.kneelStart ? "sides" : "shared");

    // The receiver's pose may loop, but their final reversal input still
    // belongs to the kneeling window before the move is selected.
    if (active.complete[0] && active.complete[1] && active.lastTick.every(tick => tick === match.tick)) {
      if (!(active.actor.pad.down & BUTTON.C_LEFT)) this.executeGroundGrapple(pair, active, match);
      else if (active.dragPlan && active.dragPlanTick === match.tick && !active.dragRearm) {
        this.tryBeginDrag(active, active.dragPlan, match);
      }
    }
  }

  private alignKneel(active: ActiveGroundGrapple, start: NonNullable<ActiveGroundGrapple["kneelStart"]>): void {
    const actor = active.actor.body!, receiver = active.receiver.body!;
    const placement = groundClassPlacement(active.atHead, active.postureAtGrab);
    const yaw = receiver.yaw - placement.yaw;
    const offset = rotate(placement.translation, yaw);
    const progress = actor.animation!.frame / actor.animation!.clip.length;
    actor.position.x = start.position.x + (receiver.position.x - offset.x - start.position.x) * progress;
    actor.position.z = start.position.z + (receiver.position.z - offset.z - start.position.z) * progress;
    actor.yaw = start.yaw + angleDifference(yaw, start.yaw) * progress;

    // Keep the receiver anchored while the actor moves into the kneel.
    const floor = actor.loc.bits === LOCATION.FLOOR;
    const walls = floor ? this.options.floorWalls : this.options.walls;
    for (const wall of walls ?? []) {
      if (!(wall.location & actor.loc.bits)) continue;
      const sphere = wallSphere(actor.position, actor.joints, 0);
      const travel = { x: actor.position.x - actor.previousPosition.x, z: actor.position.z - actor.previousPosition.z };
      const push = floor ? floorWallPush(sphere, wall, travel) : wallPush(sphere, wall, "plane");
      if (push) {
        actor.position.x += push.x;
        actor.position.z += push.z;
      }
    }
  }

  /**
   * MATREC-D5 entry: verify every clip, then refuse cleanly (no gap) when the
   * entry plus let-go would not fit; otherwise re-place the pair and play the
   * entry with root motion.
   */
  private tryBeginDrag(active: ActiveGroundGrapple, plan: GroundDragPlan, match: Match): boolean {
    const { actor, receiver } = active;
    if (!this.validDragPlan(plan)) {
      this.reportGap(actor, "ground drag", match);
      return false;
    }
    const start = this.dragStartTransforms(actor, receiver, plan);
    const entry = [
      new AnimationPlayer(this.options.clips.get(plan.entry.actor.file), false, true),
      new AnimationPlayer(this.options.clips.get(plan.entry.receiver.file), false, true),
    ] as const;
    if (!this.dragFits(active, plan, start, entry, plan.entryClearance)) return false;
    this.clearPairGaps(actor, receiver);
    if (plan.anchorReceiver) this.alignPair(actor, receiver, plan.placement, true);
    else this.alignReceiver(actor, receiver, plan.placement);
    [actor, receiver].forEach((w, slot) => {
      const b = w.body!;
      b.animation = entry[slot];
      w.frame = 0;
      b.previousPosition = { ...b.position };
      b.previousYaw = b.yaw;
      b.commitPose(true);
    });
    active.drag = { plan, phase: "entry", cycles: 0, complete: [false, false] };
    active.dragPlan = null;
    return true;
  }

  private updateDrag(w: Wrestler, index: 0 | 1, active: ActiveGroundGrapple, match: Match): void {
    const drag = active.drag!;
    if (!drag.complete[index]) drag.complete[index] = this.advanceOnce(w);
    else this.snapshotMotion(w);
    this.options.afterUpdate?.(w, match, "observe");
    // Phase changes happen only when both clips have ended on the same update:
    // the entry end or a loop wrap. A let-go never starts mid-cycle.
    if (!drag.complete[0] || !drag.complete[1] || !active.lastTick.every(tick => tick === match.tick)) return;
    if (drag.phase === "letGo") {
      this.finishDrag(active);
      return;
    }
    const { plan } = drag;
    const loopClips = [this.options.clips.get(plan.loop.actor.file), this.options.clips.get(plan.loop.receiver.file)] as const;
    if (active.actor.pad.down & BUTTON.C_LEFT) {
      const next = [active.actor, active.receiver].map((member, slot) =>
        dragContinuation(member.body!.animation!, loopClips[slot], loopClips[slot])) as [AnimationPlayer, AnimationPlayer];
      const here = [active.actor, active.receiver].map(member =>
        ({ position: { ...member.body!.position }, yaw: member.body!.yaw })) as [DragTransform, DragTransform];
      if (this.dragFits(active, plan, here, next, plan.lookAheadClearance)) {
        this.startDragPhase(active, "loop", next);
        drag.cycles++;
        return;
      }
    }
    const letGo = [active.actor, active.receiver].map((member, slot) => dragContinuation(
      member.body!.animation!,
      this.options.clips.get(slot === 0 ? plan.letGo.actor.file : plan.letGo.receiver.file),
      loopClips[slot],
    )) as [AnimationPlayer, AnimationPlayer];
    this.startDragPhase(active, "letGo", letGo);
  }

  private startDragPhase(active: ActiveGroundGrapple, phase: ActiveDrag["phase"], players: readonly [AnimationPlayer, AnimationPlayer]): void {
    const drag = active.drag!;
    [active.actor, active.receiver].forEach((w, slot) => {
      w.body!.animation = players[slot];
      w.frame = 0;
    });
    drag.phase = phase;
    drag.complete[0] = drag.complete[1] = false;
  }

  /** MATREC-D4: back to the 70/71 post-setup decision at the dragged spot. */
  private finishDrag(active: ActiveGroundGrapple): void {
    const endpoints = [active.actor.body!.pelvis, active.receiver.body!.pelvis] as const;
    for (const w of [active.actor, active.receiver]) {
      const b = w.body!, clip = b.animation!.clip;
      b.yaw += clip.endTurn;
      b.loc.applyCode(clip.locationCode ?? 0, b.position);
    }
    // Actor kneeling at the setup's final pose; receiver back in its lying pose.
    const kneel = new AnimationPlayer(this.options.clips.get(active.setup.actor.file), false, active.setup.actor.rootMotion);
    kneel.elapsed = kneel.clip.length;
    active.actor.body!.animation = kneel;
    active.actor.frame = kneel.frame;
    active.actor.body!.rebasePelvis(endpoints[0]);
    const lying = new AnimationPlayer(this.options.clips.get(active.setup.receiver.file), active.setup.receiver.loop,
      active.setup.receiver.rootMotion);
    if (!lying.loop) lying.elapsed = lying.clip.length;
    active.receiver.body!.animation = lying;
    active.receiver.frame = lying.frame;
    active.receiver.body!.rebasePelvis(endpoints[1]);
    active.complete[0] = active.complete[1] = true;
    active.drag = null;
    active.dragPlan = null;
    active.dragRearm = Boolean(active.actor.pad.down & BUTTON.C_LEFT);
  }

  private validDragPlan(plan: GroundDragPlan): boolean {
    const { entry, loop, letGo, placement } = plan;
    return finiteDistance(plan.entryClearance) && finiteDistance(plan.lookAheadClearance) && finiteDistance(plan.lateralHalfWidth)
      && this.canPlayPair(entry.actor.file, entry.receiver.file, placement)
      && this.canPlayPair(loop.actor.file, loop.receiver.file)
      && this.canPlayPair(letGo.actor.file, letGo.receiver.file);
  }

  /** The pair's transforms after the entry placement, without moving either body. */
  private dragStartTransforms(actor: Wrestler, receiver: Wrestler, plan: GroundDragPlan): [DragTransform, DragTransform] {
    const a = actor.body!, b = receiver.body!, { placement } = plan;
    if (plan.anchorReceiver) {
      const yaw = b.yaw - placement.yaw;
      const offset = rotate(placement.translation, yaw);
      return [
        { position: { x: b.position.x - offset.x, y: b.position.y - offset.y, z: b.position.z - offset.z }, yaw },
        { position: { ...b.position }, yaw: b.yaw },
      ];
    }
    const offset = rotate(placement.translation, a.yaw);
    return [
      { position: { ...a.position }, yaw: a.yaw },
      { position: { x: a.position.x + offset.x, y: a.position.y + offset.y, z: a.position.z + offset.z }, yaw: a.yaw + placement.yaw },
    ];
  }

  /**
   * MATREC-D5 look-ahead: the next clips plus the let-go must keep both wall
   * spheres out of the walls of each member's surface, and the plan's corridor
   * (clearance behind the actor, lateral half-width) must be free of them. No
   * walls means no limit.
   */
  private dragFits(active: ActiveGroundGrapple, plan: GroundDragPlan, start: readonly [DragTransform, DragTransform],
    first: readonly [AnimationPlayer, AnimationPlayer], clearance: number): boolean {
    const walls = this.options.walls;
    if (!walls?.length) return true;
    const members = [active.actor, active.receiver] as const;
    const loopFiles = [plan.loop.actor.file, plan.loop.receiver.file], letGoFiles = [plan.letGo.actor.file, plan.letGo.receiver.file];
    // Corridor: along the loop's authored actor travel, from the receiver to `clearance` behind the actor.
    const loopActor = this.options.clips.get(loopFiles[0]);
    const loopEnd = Math.min(loopActor.length, loopActor.playedHalfFrames);
    const authored = { x: loopActor.frames[loopEnd][0].x - loopActor.frames[0][0].x, y: 0,
      z: loopActor.frames[loopEnd][0].z - loopActor.frames[0][0].z };
    const travel = Math.hypot(authored.x, authored.z) > 1e-6 ? rotate(authored, start[0].yaw) : rotate({ x: 0, y: 0, z: -1 }, start[0].yaw);
    const length = Math.hypot(travel.x, travel.z), u = { x: travel.x / length, z: travel.z / length }, v = { x: -u.z, z: u.x };
    const actorRoot = worldJoints(first[0], start[0].position, start[0].yaw)[0];
    const receiverRoot = worldJoints(first[1], start[1].position, start[1].yaw)[0];
    const toLocal = (p: Vec2): Vec2 => ({
      x: (p.x - actorRoot.x) * u.x + (p.z - actorRoot.z) * u.z,
      z: (p.x - actorRoot.x) * v.x + (p.z - actorRoot.z) * v.z,
    });
    const front = Math.min(0, toLocal(receiverRoot).x);
    for (const wall of walls) {
      if (!(wall.location & active.actor.body!.loc.bits)) continue;
      if (segmentHitsBox(toLocal(wall.a), toLocal(wall.b), front, clearance, -plan.lateralHalfWidth, plan.lateralHalfWidth)) return false;
    }
    // Wall spheres over every sample of the next clip and the let-go chained after it.
    for (let slot = 0; slot < 2; slot++) {
      const w = members[slot], loc = w.body!.loc.bits;
      const surfaceWalls = walls.filter(wall => wall.location & loc);
      if (!surfaceWalls.length) continue;
      const position = { ...start[slot].position }, yaw = start[slot].yaw;
      const loopClip = this.options.clips.get(loopFiles[slot]);
      const touches = (player: AnimationPlayer): boolean => {
        const sphere = wallSphere(position, worldJoints(player, position, yaw), 0);
        return surfaceWalls.some(wall => {
          const push = wallPush(sphere, wall);
          return push !== null && Math.hypot(push.x, push.z) > 1e-6;
        });
      };
      const run = (player: AnimationPlayer): boolean => {
        if (touches(player)) return false;
        while (!player.done) {
          const delta = rotate(player.advance(), yaw);
          position.x += delta.x;
          position.z += delta.z;
          if (touches(player)) return false;
        }
        return true;
      };
      const next = restartedCopy(first[slot]);
      if (!run(next)) return false;
      if (!run(dragContinuation(next, this.options.clips.get(letGoFiles[slot]), loopClip))) return false;
    }
    return true;
  }

  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC §11 Q3, CPU-BATCH34-OPTIN-SPEC CPU-D4.
  // UNVERIFIED: GROUND-MOVES-REMAINING-SPEC GM-D7. Generalised from the ground reversal fit to any paired ground move.
  // Both clips play from where the move would start them, against the ring walls (or the floor walls outside).
  // `anchor` is the receiver an anchored opener keeps in place; without it the actor stays and the receiver is placed.
  private groundMoveFits(actor: Wrestler, move: AttackMove, anchor: Wrestler | null = null): boolean {
    const floor = actor.body!.loc.bits === LOCATION.FLOOR;
    const walls = (floor ? this.options.floorWalls : this.options.walls)
      ?.filter(wall => wall.location & (floor ? LOCATION.FLOOR : LOCATION.RING));
    if (!walls?.length) return true;
    const { actorFile, receiverFile } = move.master;
    const placement = this.options.placement(receiverFile);
    let start: { position: Vec3; yaw: number }, receiver: { position: Vec3; yaw: number };
    if (anchor) {
      const { x, z, yaw } = anchoredActorTransform(anchor, placement);
      start = { position: { x, y: anchor.body!.position.y - placement.translation.y, z }, yaw };
      receiver = { position: anchor.body!.position, yaw: anchor.body!.yaw };
    } else {
      start = { position: actor.body!.position, yaw: actor.body!.yaw };
      receiver = pairedReceiverTransform(start.position, start.yaw, placement);
    }
    const playback = [{ file: actorFile, ...start }, { file: receiverFile, ...receiver }];
    return playback.every(({ file, position, yaw }) => {
      const player = new AnimationPlayer(this.options.clips.get(file), false, true);
      const origin = { ...position };
      const needsCorrection = (travel: Vec2): boolean => {
        const sphere = wallSphere(origin, worldJoints(player, origin, yaw), 0);
        return walls.some(wall => {
          const push = floor ? floorWallPush(sphere, wall, travel) : wallPush(sphere, wall);
          return push !== null && (push.x !== 0 || push.z !== 0);
        });
      };
      if (needsCorrection({ x: 0, z: 0 })) return false;
      do {
        const delta = rotate(player.advance(), yaw);
        origin.x += delta.x;
        origin.z += delta.z;
        if (needsCorrection(delta)) return false;
      } while (!pairedClipComplete(player));
      return true;
    });
  }

  private groundChoice(active: ActiveGroundGrapple) {
    return chooseGroundGrapple({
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
  }

  private groundAttack(owner: Wrestler, slot: number): AttackMove | null {
    const attack = owner.moveset && availableAttack(owner.moveset, slot, this.options.catalog);
    return attack && (this.options.groundMoveAvailable?.(owner, attack) ?? true) ? attack : null;
  }

  private executeGroundGrapple(pair: Engagement, active: ActiveGroundGrapple, match: Match): void {
    active.executing = true;
    const choice = this.groundChoice(active);

    if (pair.reversal.reversed) {
      // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D6. Fetch the fixed reversal on demand.
      const { moveset } = active.receiver;
      const reversal = moveset && availableAttack(moveset, choice.reversalSlot, this.options.catalog);
      const resources = reversal && this.options.groundMoveResources?.(pair, active.receiver, reversal);
      if (resources === "loading") return;
      if (!reversal || resources === "missing") {
        this.reportGap(active.receiver, "ground reversal", match);
        return;
      }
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
      if (this.groundMoveFits(active.receiver, reversal)) {
        this.clearPairGaps(active.actor, active.receiver);
        active.finished = true;
        const updated = startReversal();
        updated.reversal.reversed = false;
        updated.reversal.frontPending = false;
        updated.reversal.swapDone = true;
        updated.hold.swapped = !updated.hold.swapped;
        return;
      }
      // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC §11 Q3. Use the opener with the roll consumed.
      pair.reversal.reversed = false;
    }

    // UNVERIFIED: GROUND-MOVES-REMAINING-SPEC GM-D7. A Special! opener (155-158) that does not fit falls back to
    // the actor's class base slot (236 / 238 / 240 / 242), as §11 Q3 does for reversals. Base slots play as before.
    const { owner, slot } = active.baseFallback ? { owner: active.actor, slot: choice.baseSlot } : choice;
    const attack = this.groundAttack(owner, slot);
    const resources = attack && this.options.groundMoveResources?.(pair, owner, attack);
    if (resources === "loading") return;
    if (resources === "missing") {
      this.reportGap(active.actor, "ground move", match);
      return;
    }
    const anchorReceiver = Boolean(this.options.groundMoveResources);
    if (slot !== choice.baseSlot &&
      ((!attack && this.options.groundMoveAvailable) ||
        attack && !this.groundMoveFits(active.actor, attack, anchorReceiver ? active.receiver : null))) {
      active.baseFallback = true;
      this.executeGroundGrapple(pair, active, match);
      return;
    }
    if (!attack && this.options.groundMoveAvailable) {
      // A Special! steal or expiration can leave the current choice unavailable after the kneel.
      active.finished = true;
      const endpoints = [active.actor.body!.pelvis, active.receiver.body!.pelvis];
      this.releaseGroundPair(pair, match, endpoints);
      return;
    }
    const startMove = this.tryPreparePairedMove(
      owner,
      slot,
      active.actor,
      active.receiver,
      match,
      STATE.MOVE_ACTOR,
      STATE.MOVE_RECEIVER,
      pair,
      "move",
      anchorReceiver,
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

    if (!active.complete[index]) active.complete[index] = this.advanceOnce(w);
    else this.snapshotMotion(w);
    if (active.entering && index === 0 && active.glide) this.stepGlide(w, active.glide);
    this.options.afterUpdate?.(w, match, "shared");
    if (active.complete[0] && active.complete[1] && active.lastTick.every(tick => tick === match.tick)) {
      if (active.entering) {
        const { actor, receiver, plan } = active, endpoint = receiver.body!.pelvis;
        if (plan.placement) this.alignPair(actor, receiver, plan.placement, plan.anchorReceiver);
        active.entering = false;
        active.complete.fill(false);
        this.enterRollover(actor);
        this.enterRollover(receiver);
        if (plan.anchorReceiver) this.rebaseRollover(active, endpoint);
        return;
      }
      active.finished = true;
      const endpoints = [active.actor.body!.pelvis, active.receiver.body!.pelvis];
      this.applyEnding(active.actor);
      this.applyEnding(active.receiver);
      normalizeUnpairedPosture(active.actor, STATE.BACK_TO_STANCE);
      const faceDown = !active.initialPosture.faceDown;
      const posture = active.receiver.posture;
      if (!posture.lying || posture.faceDown !== faceDown || posture.sitting) {
        active.receiver.posture = Object.freeze({ lying: true, faceDown, sitting: false });
      }
      this.releaseGroundPair(pair, match, endpoints);
    }
  }

  private releaseGroundPair(pair: Engagement, match: Match, endpoints: readonly Vec2[]): void {
    match.release(pair, STATE.BACK_TO_STANCE, STATE.LYING);
    this.rebaseReleasedPair(pair, endpoints);
  }

  private tryBeginRelease(
    pair: Engagement,
    reason: MatReleaseReason,
    afterSubmission: boolean,
    match: Match,
    setReleasing: (release: ActiveRelease) => void,
    markFinished: () => void,
  ): boolean {
    pair.resetBoundary();
    const plan = this.options.releasePlayback(pair, reason, match);
    if (!plan) {
      this.reportGap(pair.receiver, releaseGap(reason), match);
      return false;
    }
    const bodies = [pair.actor.body!, pair.receiver.body!] as const;
    const hold = this.pins.get(pair.actor) ?? this.submissions.get(pair.actor);
    const rebase = pair.actor.state === STATE.PIN_ACTOR || hold?.groundOpener;
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D4. Standing-origin holds leave for 48/49 on the drawn pelvises too.
    const endpoints = rebase || plan.kind === "immediate" ? bodies.map(body => body.pelvis) : null;
    if (plan.kind === "immediate") {
      // A stance clip can change the height and shape of the pose even when its
      // horizontal pelvis is continuous. Ease the drawn joints through that change.
      const easePose = hold ? bodies.map(body => body.preparePoseStepLimit(20)) : [];
      this.clearPairGaps(pair.actor, pair.receiver);
      markFinished();
      if (afterSubmission) this.options.condition.markAfterSubmission(pair.receiver);
      normalizeUnpairedPosture(pair.actor, plan.actorState);
      normalizeUnpairedPosture(pair.receiver, plan.receiverState);
      if (plan.receiverState === STATE.LYING && (pair.kind === "submission" || pair.receiver.state === STATE.PIN_HOLD_RECEIVER)) {
        this.options.synthesizeLying?.(pair.receiver);
      }
      match.release(pair, plan.actorState, plan.receiverState);
      if (endpoints) this.rebaseReleasedPair(pair, endpoints);
      easePose.forEach(start => start());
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
    if (endpoints) this.rebaseReleasedPair(pair, endpoints);
    else if (plan.placement) bodies.forEach(body => body.commitPose(true));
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
    if (!release.complete[index]) release.complete[index] = this.advanceOnce(w);
    else this.snapshotMotion(w);
    this.options.afterUpdate?.(w, match, "shared");
    // The shorter clip can finish earlier. Both wrestlers must consume their
    // paired turn before entering recovery so neither can skip state 49.
    if (release.complete[0] && release.complete[1] && release.lastTick.every(tick => tick === match.tick)) {
      markFinished();
      const hold = this.pins.get(pair.actor) ?? this.submissions.get(pair.actor);
      const rebase = pair.actor.state === STATE.PIN_ACTOR || hold?.groundOpener;
      // docs/animations/pin-kickout-turn-packet.md §5: use the last committed pose because the final advance's root motion is never drawn.
      const endpoints = rebase ? [pair.actor.body!, pair.receiver.body!].map(body => body.pose[0] ?? body.pelvis) : null;
      this.applyEnding(pair.actor);
      this.applyEnding(pair.receiver);
      const actorState = release.plan.actorState ?? endState(pair.actor.body!.animation!.clip.endCode);
      const receiverState = release.plan.receiverState ?? endState(pair.receiver.body!.animation!.clip.endCode);
      if (afterSubmission) this.options.condition.markAfterSubmission(pair.receiver);
      normalizeUnpairedPosture(pair.actor, actorState);
      normalizeUnpairedPosture(pair.receiver, receiverState);
      match.release(pair, actorState, receiverState);
      if (endpoints) this.rebaseReleasedPair(pair, endpoints);
    }
  }

  private rebaseReleasedPair(pair: Engagement, endpoints: readonly Vec2[]): void {
    [pair.actor.body!, pair.receiver.body!].forEach((body, index) => {
      body.rebasePelvis(endpoints[index]);
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
      body.commitPose(true);
    });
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
    if (!b || !walls || b.loc.bits !== LOCATION.RING) return false;
    const sphere = wallSphere(b.position, b.joints, 0);
    return walls.some(wall =>
      Boolean(wall.location & LOCATION.RING)
      && wallPush(sphere, wall) !== null,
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

  private tryContinuationPlacement(continuation: AttackMove, parentFile?: number): PairPlacement | null {
    try {
      this.options.clips.get(continuation.master.actorFile);
      this.options.clips.get(continuation.master.receiverFile);
      // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D2.
      const fitted = parentFile === undefined ? null : fittedContinuationParents.get(continuation.master.actorFile)?.get(parentFile);
      const placement = fitted ?? this.options.placement(continuation.master.receiverFile);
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
    const { x, z, yaw } = anchoredActorTransform(receiver, placement);
    a.yaw = yaw;
    a.position.x = x;
    a.position.y = b.position.y - placement.translation.y;
    a.position.z = z;
  }

  /** DV-D7: one linear glide step (`t = min(1, ++age / updates)`; yaw through `angleDifference`). */
  private stepGlide(w: Wrestler, glide: EntryGlide): void {
    if (glide.age >= glide.updates) return;
    const b = w.body!, t = Math.min(1, ++glide.age / glide.updates);
    b.position.x = glide.from.x + (glide.to.x - glide.from.x) * t;
    b.position.z = glide.from.z + (glide.to.z - glide.from.z) * t;
    b.yaw = glide.from.yaw + angleDifference(glide.to.yaw, glide.from.yaw) * t;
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

  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D3. Loop wraps keep the drawn facing.
  private advanceLoop(w: Wrestler): void {
    const b = w.body!, player = b.animation!;
    this.snapshotMotion(w);
    const delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x;
    b.position.z += delta.z;
    w.frame = player.frame;
  }

  private advanceOnce(w: Wrestler): boolean {
    const b = w.body!, player = b.animation!;
    this.snapshotMotion(w);
    const delta = rotate(player.advance(), b.yaw);
    b.position.x += delta.x;
    b.position.z += delta.z;
    w.frame = player.frame;
    return player.done;
  }

  private snapshotMotion(w: Wrestler): void {
    const b = w.body!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
  }

  private applyEnding(w: Wrestler): void {
    const b = w.body!, clip = b.animation!.clip;
    b.yaw += clip.endTurn;
    b.loc.applyCode(clip.locationCode ?? 0, b.position);
    w.setEndPosture(clip.endCode);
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
