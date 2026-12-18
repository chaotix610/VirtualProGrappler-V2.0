/**
 * Deterministic combat rule module. Teaching focus: how a branching shared animation chain becomes a paired state with
 * explicit, user-approved decision points instead of guessed selectors.
 * File: src/game/combat/pickUp.ts
 *
 * Picking up a downed opponent (56/57; PICKUP-AND-STEPOVER-SPEC PS-D1..PS-D9, PS-D14..PS-D15).
 */
import {
  PICK_UP_BACK_HOLD_LOOP,
  PICK_UP_GLIDE_CM_PER_UPDATE,
  PICK_UP_GLIDE_UPDATES_MAX,
  PICK_UP_GLIDE_UPDATES_MIN,
  PICK_UP_MAX_FACING_DEG,
  PICK_UP_POSE_EASE_CM,
  PICK_UP_RANGE_CM,
  pickUpChain,
} from "../../data/combat/pickUp";
import type { PickUpChain } from "../../data/combat/pickUp";
import { AnimationPlayer } from "./animation";
import type { ClipLibrary } from "./animation";
import type { TimerSnapshot } from "./combatTimers";
import type { Engagement, MotionUpdate } from "./Engagement";
import { angleDifference, bearing, distance, rotate } from "./geometry";
import { BUTTON } from "./input/buttons";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import type { StateRegistry } from "./stateRegistry";
import { inTransition } from "./transitions";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

export type PickUpGap = "pick-up";
export type PickUpPhase = "lift" | "pull" | "half" | "standUp" | "counter";

export interface PickUpOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  /** Type-11 roll (true = success, false = failure, null = no roll eligible). */
  readonly roll: (actor: Wrestler, receiver: Wrestler, match: Match) => boolean | null;
  /** Face-down counter: hands the existing engagement to the back hold (81/82); null falls back to 48/48. */
  readonly backHold: (actor: Wrestler, receiver: Wrestler, match: Match, existing: Engagement) => (() => void) | null;
  /** Starts type-2 stun on 50 (stand-up receiver) or 51 (face-up counter actor). */
  readonly startStun: (w: Wrestler, match: Match) => void;
  /** PS-D8: reads the receiver's get-up countdown and knockdown count at 57 entry. */
  readonly saveGetUp: (w: Wrestler) => Pick<TimerSnapshot, "getUp" | "knockdowns">;
  /** PS-D8: restores the receiver's get-up countdown and knockdown count after a half pick-up enters 49. */
  readonly restoreGetUp: (w: Wrestler, saved: Pick<TimerSnapshot, "getUp" | "knockdowns">) => void;
  /** Nonfatal diagnostic when a required pick-up clip is missing; never stops the match. */
  readonly missing?: (w: Wrestler, gap: PickUpGap, file: number, match: Match) => void;
  readonly afterUpdate?: MotionUpdate;
}

interface RelativePose {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

interface ActivePickUp {
  readonly actor: Wrestler;
  readonly receiver: Wrestler;
  readonly chain: PickUpChain;
  readonly from: RelativePose;
  readonly to: RelativePose;
  readonly glide: number;
  readonly savedTimer: Pick<TimerSnapshot, "getUp" | "knockdowns">;
  age: number;
  phase: PickUpPhase;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  finished: boolean;
}

const STANDING_POSTURE = Object.freeze({ lying: false, faceDown: false, sitting: false });

export class PickUp {
  private readonly active = new WeakMap<Wrestler, ActivePickUp>();
  private readonly gaps = new WeakMap<Wrestler, { readonly gap: PickUpGap; readonly file: number }>();

  constructor(private readonly options: PickUpOptions) {
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D15.
    for (const [id, name] of [
      [STATE.PICK_UP_ACTOR, "picking up a downed opponent"],
      [STATE.PICK_UP_RECEIVER, "being picked up"],
    ] as const) {
      options.states.define({
        id,
        name,
        parent: "Engaged.Handling",
        paired: true,
        enter: w => {
          if (!this.active.get(w)) throw new Error("Enter states 56/57 through PickUp.request");
        },
        update: (w, m) => this.update(w, m),
        exit: w => {
          this.active.delete(w);
        },
      });
    }
  }

  pending(w: Wrestler): PickUpGap | null {
    return this.gaps.get(w)?.gap ?? null;
  }

  missingFile(w: Wrestler): number | null {
    return this.gaps.get(w)?.file ?? null;
  }

  phase(w: Wrestler): PickUpPhase | null {
    return this.active.get(w)?.phase ?? null;
  }

  /**
   * VPG design: PICKUP-AND-STEPOVER-SPEC PS-D2, PS-D3, PS-D4, PS-D5.
   * Fresh R near an eligible lying focus starts 56/57; returns false so R guards otherwise
   * (including when a required pick-up clip is missing).
   */
  request(actor: Wrestler, match: Match): boolean {
    if (actor.state !== STATE.STANDING || actor.engagement || !actor.body) return false;
    const target = actor.body.focus;
    if (
      !target?.body?.available
      || target.engagement
      || target.state !== STATE.LYING
      || !target.posture.lying
      || inTransition(target)
    ) {
      return false;
    }

    const a = actor.body, r = target.body;
    const surface = a.loc.bits;
    if ((surface !== LOCATION.RING && surface !== LOCATION.FLOOR) || r.loc.bits !== surface) return false;

    const gap = distance(a.pelvis, r.pelvis);
    if (!(gap > 0 && gap < PICK_UP_RANGE_CM)) return false;

    const toTarget = bearing({ x: r.pelvis.x - a.pelvis.x, z: r.pelvis.z - a.pelvis.z });
    if (Math.abs(angleDifference(toTarget, a.yaw)) > PICK_UP_MAX_FACING_DEG) return false;

    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D4.
    const form = target.posture.sitting ? "short" : "long";
    const local = rotate({ x: a.pelvis.x - r.position.x, y: 0, z: a.pelvis.z - r.position.z }, -r.yaw);
    const approach = ((target.posture.faceDown ? 3 : 1) + (local.x < 0 ? 1 : 0)) as 1 | 2 | 3 | 4;
    const chain = pickUpChain(approach, form);

    const missing = this.findMissingClip(chain);
    if (missing !== null) {
      // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D3. Nonfatal diagnostic; R falls through to guard.
      this.gaps.set(actor, { gap: "pick-up", file: missing });
      this.options.missing?.(actor, "pick-up", missing, match);
      return false;
    }

    this.gaps.delete(actor);
    this.gaps.delete(target);

    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D5, PS-D8.
    const savedTimer = this.options.saveGetUp(target);
    const eases = [actor, target].map(w => w.body!.preparePoseStepLimit(PICK_UP_POSE_EASE_CM));
    const actorPelvis = a.pelvis, targetPelvis = r.pelvis;
    this.play(actor, chain.lift, false);
    this.play(target, chain.lift + 1, false);
    a.rebasePelvis(actorPelvis);
    r.rebasePelvis(targetPelvis);

    const targetYaw = r.yaw - chain.placement.yaw;
    const offset = rotate(chain.placement.translation, targetYaw);
    const from: RelativePose = { x: a.position.x - r.position.x, z: a.position.z - r.position.z, yaw: a.yaw };
    const to: RelativePose = { x: -offset.x, z: -offset.z, yaw: targetYaw };
    const move = Math.hypot(to.x - from.x, to.z - from.z);
    const glide = Math.max(
      PICK_UP_GLIDE_UPDATES_MIN,
      Math.min(PICK_UP_GLIDE_UPDATES_MAX, Math.ceil(move / PICK_UP_GLIDE_CM_PER_UPDATE)),
    );

    const active: ActivePickUp = {
      actor,
      receiver: target,
      chain,
      from,
      to,
      glide,
      savedTimer,
      age: 0,
      phase: "lift",
      // Both start advancing on the next update so the pair stays in step.
      lastTick: [match.tick, match.tick],
      complete: [false, false],
      finished: false,
    };
    this.active.set(actor, active);
    this.active.set(target, active);
    match.pair("handling", actor, STATE.PICK_UP_ACTOR, target, STATE.PICK_UP_RECEIVER).move = null;
    for (const startEase of eases) startEase();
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

    const b = w.body!;
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;

    if (!active.complete[index]) {
      const player = b.animation!;
      const delta = rotate(player.advance(), b.yaw);
      b.position.x += delta.x;
      b.position.z += delta.z;
      w.frame = player.frame;
      if (player.done) active.complete[index] = true;
    }

    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D5. Linear glide in the receiver's frame during the lift.
    if (index === 0 && active.phase === "lift" && active.age < active.glide) {
      const k = ++active.age / active.glide;
      const r = active.receiver.body!.position;
      b.position.x = r.x + active.from.x + (active.to.x - active.from.x) * k;
      b.position.z = r.z + active.from.z + (active.to.z - active.from.z) * k;
      b.yaw = active.from.yaw + angleDifference(active.to.yaw, active.from.yaw) * k;
    }

    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D9. Shared pair boundary before any step handoff.
    this.options.afterUpdate?.(w, match, "shared");

    if (!(active.complete[0] && active.complete[1] && active.lastTick[0] === match.tick && active.lastTick[1] === match.tick)) {
      return;
    }

    switch (active.phase) {
      case "lift":
        // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D4. Long form: R still held -> pull, else half.
        if (active.chain.pull !== null && active.chain.half !== null) {
          this.step(active, active.actor.pad.down & BUTTON.R ? "pull" : "half", match);
        } else {
          this.branch(active, match);
        }
        return;
      case "pull":
        this.branch(active, match);
        return;
      default:
        this.finish(pair, active, match);
    }
  }

  private branch(active: ActivePickUp, match: Match): void {
    // UNVERIFIED: PICKUP-AND-STEPOVER-SPEC PS-D4.
    const success = this.options.roll(active.actor, active.receiver, match) === true;
    const counter = active.chain.faceDown ? !success : success;
    this.step(active, counter ? "counter" : "standUp", match);
  }

  private step(active: ActivePickUp, phase: Exclude<PickUpPhase, "lift">, match: Match): void {
    const actorFile =
      phase === "pull" ? active.chain.pull!
      : phase === "half" ? active.chain.half!
      : phase === "standUp" ? active.chain.stand
      : active.chain.counter;
    const fromLift = active.phase === "lift";
    if (fromLift && active.age < active.glide) {
      const a = active.actor.body!, r = active.receiver.body!.position;
      a.position.x = r.x + active.to.x;
      a.position.z = r.z + active.to.z;
      a.yaw = active.from.yaw + angleDifference(active.to.yaw, active.from.yaw);
      active.age = active.glide;
    }
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D5.
    // After the in-place lift, start root-motion players on the shared clip origin;
    // after the pull, continueWith carries the root already walked.
    for (const [offset, member] of [[0, active.actor], [1, active.receiver]] as const) {
      const clip = this.options.clips.get(actorFile + offset);
      member.body!.animation = fromLift
        ? new AnimationPlayer(clip, false, true)
        : member.body!.animation!.continueWith(clip);
      member.frame = 0;
    }
    active.phase = phase;
    active.complete[0] = active.complete[1] = false;
    active.lastTick[0] = active.lastTick[1] = match.tick;
  }

  private finish(pair: Engagement, active: ActivePickUp, match: Match): void {
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D7, PS-D8.
    const { actor, receiver, chain } = active;
    const pelvises = [actor.body!.pelvis, receiver.body!.pelvis] as const;
    const eases = [actor, receiver].map(w => w.body!.preparePoseStepLimit(PICK_UP_POSE_EASE_CM));
    const receiverEndCode = receiver.body!.animation!.clip.endCode;

    for (const w of [actor, receiver]) {
      const b = w.body!, clip = b.animation!.clip;
      b.yaw += clip.endTurn;
      b.loc.applyCode(clip.locationCode ?? 0, b.position);
    }

    if (active.phase === "counter" && chain.faceDown) {
      actor.body!.animation = new AnimationPlayer(this.options.clips.get(PICK_UP_BACK_HOLD_LOOP.actor), true, false);
      receiver.body!.animation = new AnimationPlayer(this.options.clips.get(PICK_UP_BACK_HOLD_LOOP.receiver), true, false);
      actor.body!.rebasePelvis(pelvises[0]);
      receiver.body!.rebasePelvis(pelvises[1]);
      const start = this.options.backHold(actor, receiver, match, pair);
      active.finished = true;
      actor.posture = STANDING_POSTURE;
      receiver.posture = STANDING_POSTURE;
      if (start) {
        start();
      } else {
        match.release(pair, STATE.BACK_TO_STANCE, STATE.BACK_TO_STANCE);
        actor.body!.rebasePelvis(pelvises[0]);
        receiver.body!.rebasePelvis(pelvises[1]);
      }
      for (const startEase of eases) startEase();
      this.syncPrevious(actor, receiver);
      return;
    }

    active.finished = true;
    actor.posture = STANDING_POSTURE;
    let actorState: number = STATE.BACK_TO_STANCE;
    let receiverState: number = STATE.BACK_TO_STANCE;

    if (active.phase === "standUp") {
      receiver.posture = STANDING_POSTURE;
      receiverState = STATE.DAZED;
      this.options.startStun(receiver, match);
    } else if (active.phase === "counter") {
      receiver.posture = STANDING_POSTURE;
      actorState = STATE.DOUBLED_OVER;
      this.options.startStun(actor, match);
    } else {
      // half: sitting (44) face up, all fours (45) face down.
      receiver.setEndPosture(receiverEndCode);
      receiverState = STATE.LYING;
    }

    match.release(pair, actorState, receiverState);
    if (active.phase === "half") {
      this.options.restoreGetUp(receiver, active.savedTimer);
    }
    actor.body!.rebasePelvis(pelvises[0]);
    receiver.body!.rebasePelvis(pelvises[1]);
    for (const startEase of eases) startEase();
    this.syncPrevious(actor, receiver);
  }

  private syncPrevious(actor: Wrestler, receiver: Wrestler): void {
    for (const w of [actor, receiver]) {
      w.body!.previousPosition = { ...w.body!.position };
      w.body!.previousYaw = w.body!.yaw;
    }
  }

  private play(w: Wrestler, file: number, rootMotion: boolean): void {
    w.body!.animation = new AnimationPlayer(this.options.clips.get(file), false, rootMotion);
    w.frame = 0;
  }

  private findMissingClip(chain: PickUpChain): number | null {
    const actorFiles = [chain.lift, chain.pull, chain.half, chain.stand, chain.counter]
      .filter((file): file is number => file !== null);
    const required = [
      ...actorFiles.flatMap(file => [file, file + 1]),
      PICK_UP_BACK_HOLD_LOOP.actor,
      PICK_UP_BACK_HOLD_LOOP.receiver,
    ];
    for (const file of required) {
      try {
        this.options.clips.get(file);
      } catch {
        return file;
      }
    }
    return null;
  }
}
