/**
 * Deterministic combat rule module. Teaching focus: how a branching shared animation chain becomes a paired state with
 * explicit, user-approved decision points instead of guessed selectors.
 * File: src/game/combat/pickUp.ts
 *
 * Picking up a downed opponent (56/57; pick-up source packet, decision log §38). Every rule here is an approved
 * `UNVERIFIED` stand-in: the source names the entry (R near a lying opponent) and an automatic type-11 roll, not the
 * branch selectors.
 */
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import type { Engagement } from "./Engagement";
import { angleDifference, distance, rotate } from "./geometry";
import type { Vec3 } from "./geometry";
import { BUTTON } from "./input/buttons";
import type { Match } from "./Match";
import { GROUND_GRAPPLE_RANGE, isGroundGrappleTarget } from "./matRules";
import type { PairPlacement } from "./pairedMoves";
import type { EndPosture } from "./reactionRules";
import type { StateRegistry } from "./stateRegistry";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

/** Actor and receiver files of one pick-up step. */
export interface PickUpStep {
  readonly actor: number;
  readonly receiver: number;
}

/**
 * One approach. Every step shares one clip frame, so one placement serves the whole chain. The long form (a lying
 * opponent) lifts, then pulls him up or (R released) sits him up; the short form (sitting or kneeling) has no pull or
 * half step.
 */
export interface PickUpPlan {
  readonly placement: PairPlacement;
  readonly faceDown: boolean;
  readonly lift: PickUpStep;
  readonly pull: PickUpStep | null;
  readonly half: PickUpStep | null;
  /** Stands him up: both go to 48. */
  readonly standUp: PickUpStep;
  /** Face up: he hits back (the attacker ends doubled over). Face down: into the back hold. */
  readonly counter: PickUpStep;
}

export type PickUpGap = "pick-up" | "pick-up back hold";

export interface PickUpOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly plan: (actor: Wrestler, receiver: Wrestler, match: Match) => PickUpPlan | null;
  /** The receiver's automatic roll after the pull-up (true = success); null when no roll is made. */
  readonly roll: (receiver: Wrestler, match: Match) => boolean | null;
  /** Face down: forms the back hold (81/82) from the pick-up's engagement; null reports a gap. */
  readonly backHold: (actor: Wrestler, receiver: Wrestler, match: Match, existing: Engagement) => (() => void) | null;
  /** The back-hold loop files, for re-anchoring both members onto their first frames before the hold forms. */
  readonly backHoldLoop: PickUpStep;
  /** Starts the doubled-over attacker's stun before he enters 51. */
  readonly stun: (w: Wrestler, match: Match) => void;
  readonly missing?: (w: Wrestler, gap: PickUpGap, match: Match) => void;
  readonly afterUpdate?: (w: Wrestler, match: Match) => void;
}

type Phase = "lift" | "pull" | "half" | "standUp" | "counter";

interface Approach {
  readonly from: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly to: { readonly x: number; readonly z: number; readonly yaw: number };
}

interface ActivePickUp {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly plan: PickUpPlan;
  readonly approach: Approach | null;
  readonly posture: EndPosture;
  phase: Phase;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  finished: boolean;
}

export class PickUp {
  private readonly active = new WeakMap<Wrestler, ActivePickUp>();
  private readonly gaps = new WeakMap<Wrestler, PickUpGap>();

  constructor(private readonly options: PickUpOptions) {
    for (const [id, name] of [
      [STATE.PICK_UP_ACTOR, "picking up a downed opponent"],
      [STATE.PICK_UP_RECEIVER, "being picked up"],
    ] as const) {
      options.states.define({
        id,
        name,
        parent: "Engaged.Handling",
        paired: true,
        enter: w => { if (!this.active.get(w)) throw new Error("Enter states 56/57 through PickUp.request"); },
        update: (w, m) => this.update(w, m),
        exit: w => { this.active.delete(w); this.gaps.delete(w); },
      });
    }
  }

  pending(w: Wrestler): PickUpGap | null {
    return this.gaps.get(w) ?? null;
  }

  /** The phase a member is in (tests and the sandbox read it). */
  phase(w: Wrestler): Phase | null {
    return this.active.get(w)?.phase ?? null;
  }

  /**
   * `nm-player-states.csv` row 56: R from standing within 100 units of an opponent lying in 49, in the same area.
   * Returns true when R was used (a pick-up or a reported gap); false lets R guard.
   */
  request(actor: Wrestler, match: Match): boolean {
    if (actor.state !== STATE.STANDING || actor.engagement || !actor.body) return false;
    const target = actor.body.focus;
    if (!target?.body?.available || target.engagement || !isGroundGrappleTarget(target)) return false;
    if (!(actor.body.loc.bits & target.body.loc.bits) || distance(actor.body.pelvis, target.body.pelvis) >= GROUND_GRAPPLE_RANGE) return false;
    const plan = this.options.plan(actor, target, match);
    const steps = plan ? [plan.lift, plan.pull, plan.half, plan.standUp, plan.counter].filter((s): s is PickUpStep => s !== null) : [];
    if (!plan || !steps.every(s => this.canPlay(s)) || !this.canPlay(this.options.backHoldLoop)) {
      this.report(actor, "pick-up", match);
      return true;
    }
    this.gaps.delete(actor);
    this.gaps.delete(target);
    const active: ActivePickUp = {
      actor,
      receiver: target,
      plan,
      approach: this.approachTo(actor, target, plan.placement),
      posture: Object.freeze({ ...target.posture }),
      phase: "lift",
      // Both start on the next update, so the pair stays in step.
      lastTick: [match.tick, match.tick],
      complete: [false, false],
      finished: false,
    };
    this.active.set(actor, active);
    this.active.set(target, active);
    match.pair("handling", actor, STATE.PICK_UP_ACTOR, target, STATE.PICK_UP_RECEIVER).move = null;
    // The lift is played without root motion: the walk to the start spot is code motion over it, as in 70's setup.
    this.play(actor, plan.lift.actor, false);
    this.play(target, plan.lift.receiver, false);
    return true;
  }

  private update(w: Wrestler, match: Match): void {
    const active = this.active.get(w);
    if (!active) throw new Error("Missing pick-up");
    const pair = w.engagement;
    if (!pair || active.finished) return;
    const index = w === active.actor ? 0 : 1;
    if (active.lastTick[index] === match.tick) return;
    active.lastTick[index] = match.tick;

    if (!active.complete[index]) {
      const b = w.body!, player = b.animation!;
      b.previousPosition = { ...b.position };
      b.previousYaw = b.yaw;
      const delta = rotate(player.advance(), b.yaw);
      b.position.x += delta.x;
      b.position.z += delta.z;
      w.frame = player.frame;
      if (player.done) active.complete[index] = true;
      if (index === 0 && active.phase === "lift" && active.approach) {
        const t = Math.min(1, player.elapsed / player.clip.length), { from, to } = active.approach;
        b.position.x = from.x + (to.x - from.x) * t;
        b.position.z = from.z + (to.z - from.z) * t;
        b.yaw = from.yaw + (to.yaw - from.yaw) * t;
      }
    }
    this.options.afterUpdate?.(w, match);
    if (!(active.complete[0] && active.complete[1])) return;

    const { plan } = active;
    switch (active.phase) {
      case "lift":
        // Decision 2: R still held at the end of the lift picks him up fully; released, the half pick-up.
        if (plan.pull && plan.half) this.step(active, active.actor.pad.down & BUTTON.R ? "pull" : "half", match);
        else this.branch(active, match);
        return;
      case "pull":
        this.branch(active, match);
        return;
      default:
        this.finish(pair, active, match);
    }
  }

  /**
   * Decision 3: after the pull-up the opponent's automatic type-11 roll picks the ending. Face up, success: he hits
   * back; face down, success: he gets free. Failure: stood up (face up) or into the back hold (face down).
   */
  private branch(active: ActivePickUp, match: Match): void {
    const success = this.options.roll(active.receiver, match) === true;
    const counter = active.plan.faceDown ? !success : success;
    this.step(active, counter ? "counter" : "standUp", match);
  }

  /**
   * Starts the next step for both members: the attacker is re-anchored on his pelvis and the receiver placed by the
   * approach's placement (all steps share one clip frame; decision log §33's continuation rule).
   */
  private step(active: ActivePickUp, phase: Exclude<Phase, "lift">, match: Match): void {
    const s = phase === "pull" ? active.plan.pull! : phase === "half" ? active.plan.half! : phase === "standUp" ? active.plan.standUp : active.plan.counter;
    const a = active.actor.body!, pelvis = a.pelvis, first = rotate(this.options.clips.get(s.actor).frames[0][0], a.yaw);
    const dx = pelvis.x - first.x - a.position.x, dz = pelvis.z - first.z - a.position.z;
    a.position.x += dx; a.position.z += dz;
    a.previousPosition = { x: a.previousPosition.x + dx, y: a.previousPosition.y, z: a.previousPosition.z + dz };
    const offset = rotate(active.plan.placement.translation, a.yaw), r = active.receiver.body!;
    r.position.x = a.position.x + offset.x;
    r.position.z = a.position.z + offset.z;
    r.yaw = a.yaw + active.plan.placement.yaw;
    this.play(active.actor, s.actor, true);
    this.play(active.receiver, s.receiver, true);
    active.phase = phase;
    active.complete[0] = active.complete[1] = false;
    active.lastTick[0] = active.lastTick[1] = match.tick;
  }

  private finish(pair: Engagement, active: ActivePickUp, match: Match): void {
    const { actor, receiver, plan } = active;
    // The pelvises the player last saw: the next clips continue them after the end turns below.
    const pelvises = [actor, receiver].map(w => w.body!.pelvis);
    // Every ending turns each member onto the facing of the next clip, authored facing +Z (MOVE-SYSTEM §6.2).
    for (const w of [actor, receiver]) {
      const b = w.body!, clip = b.animation!.clip;
      b.yaw += clip.endTurn;
      b.loc.applyCode(clip.locationCode ?? 0, b.position);
    }
    if (active.phase === "counter" && plan.faceDown) {
      this.intoBackHold(pair, active, pelvises, match);
      return;
    }
    active.finished = true;
    const standing = Object.freeze({ lying: false, faceDown: false, sitting: false });
    actor.posture = standing;
    let actorState: number = STATE.BACK_TO_STANCE, receiverState: number = STATE.BACK_TO_STANCE;
    if (active.phase === "half") {
      // He is left sitting up (face up) or on all fours (face down); his clip's end code 44/45 picks the pose.
      receiver.posture = Object.freeze({ lying: true, faceDown: active.posture.faceDown, sitting: true });
      receiverState = STATE.LYING;
    } else {
      receiver.posture = standing;
      if (active.phase === "counter") {
        actorState = STATE.DOUBLED_OVER;
        this.options.stun(actor, match);
      }
    }
    match.release(pair, actorState, receiverState);
    // Keep both pelvises where the last step left them (the free states' clips are authored at the origin).
    [actor, receiver].forEach((w, i) => this.keepPelvis(w, pelvises[i]));
  }

  /**
   * Decision 4: the face-down counter ends in the back-hold loop's poses. Both members are re-anchored onto the loop's
   * first frames, then the back hold forms; its six positioning updates slide the opponent the remaining 12–15 cm.
   */
  private intoBackHold(pair: Engagement, active: ActivePickUp, pelvises: readonly Vec3[], match: Match): void {
    const { actor, receiver } = active, loop = this.options.backHoldLoop;
    // The hold's setup reads the bases when it is prepared, so re-anchor first (and restore them if it cannot form).
    const saved = [actor, receiver].map(w => ({ ...w.body!.position }));
    for (const [i, w, file] of [[0, actor, loop.actor], [1, receiver, loop.receiver]] as const) {
      const b = w.body!, first = rotate(this.options.clips.get(file).frames[0][0], b.yaw);
      b.position.x = pelvises[i].x - first.x;
      b.position.z = pelvises[i].z - first.z;
    }
    const start = this.options.backHold(actor, receiver, match, pair);
    if (!start) {
      [actor, receiver].forEach((w, i) => { Object.assign(w.body!.position, saved[i]); });
      this.report(actor, "pick-up back hold", match);
      return;
    }
    active.finished = true;
    actor.posture = receiver.posture = Object.freeze({ lying: false, faceDown: false, sitting: false });
    start();
  }

  private keepPelvis(w: Wrestler, pelvis: { readonly x: number; readonly z: number }): void {
    const b = w.body!;
    if (!b.animation) return;
    const p = b.pelvis, dx = pelvis.x - p.x, dz = pelvis.z - p.z;
    b.position.x += dx; b.position.z += dz;
    b.previousPosition = { x: b.previousPosition.x + dx, y: b.previousPosition.y, z: b.previousPosition.z + dz };
  }

  /** Where the actor must stand for the receiver to sit at `placement` from him (null when he already does). */
  private approachTo(actor: Wrestler, receiver: Wrestler, placement: PairPlacement): Approach | null {
    const a = actor.body!, r = receiver.body!, yaw = r.yaw - placement.yaw;
    const offset = rotate(placement.translation, yaw);
    const to = { x: r.position.x - offset.x, z: r.position.z - offset.z, yaw: a.yaw + angleDifference(yaw, a.yaw) };
    if (Math.hypot(to.x - a.position.x, to.z - a.position.z) < 1e-6 && Math.abs(to.yaw - a.yaw) < 1e-6) return null;
    return { from: { x: a.position.x, z: a.position.z, yaw: a.yaw }, to };
  }

  private play(w: Wrestler, file: number, rootMotion: boolean): void {
    w.body!.animation = new AnimationPlayer(this.options.clips.get(file), false, rootMotion);
    w.frame = 0;
  }

  private canPlay(s: PickUpStep): boolean {
    try {
      this.options.clips.get(s.actor);
      this.options.clips.get(s.receiver);
      return true;
    } catch {
      return false;
    }
  }

  private report(w: Wrestler, gap: PickUpGap, match: Match): void {
    if (this.gaps.get(w) !== gap) {
      this.gaps.set(w, gap);
      this.options.missing?.(w, gap, match);
    }
  }
}
