/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/carries.ts
 *
 * HANDLING-STATES-SPEC HS-D2..HS-D12: a `0x1800` lift (an ordinary 85/86 move) hands its pair to the carry loop
 * and the arrival finish in 89/90. The actor drives both bodies to the ropes or a corner, then the finish plays
 * once and the lift's main record applies its effects exactly once.
 */
import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import type { AttackMove } from "./attackSelection";
import type { Engagement, MotionUpdate } from "./Engagement";
import { angleDifference, bearing, distance, heading, rotate, turnToward } from "./geometry";
import type { RingGeometry, Vec2, Vec3 } from "./geometry";
import { speedLevel } from "./locomotion";
import type { MovementData } from "./locomotion";
import type { Match } from "./Match";
import type { PairedMove, PairedMoves } from "./pairedMoves";
import type { StateRegistry } from "./stateRegistry";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

/** One playable carry family, keyed by its main (lift) record. */
export interface CarryDefinition {
  /** Main (lift) record: 188 | 190 | 206. */
  readonly record: number;
  /** Master + 1, `repeat_flag = 1`: 189 | 191 | 207. */
  readonly continuationRecord: number;
  /** Record flag 0x0800 (`to_the_ropes`) or 0x1000 (`to_a_corner`). */
  readonly destination: "ropes" | "corner";
  /** [actor, receiver] files. */
  readonly loop: readonly [number, number];
  readonly finish: readonly [number, number];
  /** Receiver placement from the actor for the loop and the finish (cm, degrees). */
  readonly placement: { readonly translation: Vec3; readonly yaw: number };
  /** HS-D7: ray distance to the wall, or distance to the corner. */
  readonly triggerCm: number;
  /** HS-D6: `runs_there` (flag 0x00010000) → "run". */
  readonly speed: "walk" | "run";
  readonly endCodes: { readonly actor: number; readonly receiver: number };
  /** HS-D6: the actor's facing in the loop's clip frame (degrees); the travel and trigger direction. */
  readonly facing: number;
}

/** HANDLING-STATES-SPEC §3: the definition plus the owner's resolved continuation record. */
export interface CarryPlan {
  readonly definition: CarryDefinition;
  readonly continuation: AttackMove;
}

/** Read-only carry progress for tests and the dev tool, like `StrengthSnapshot`. */
export interface CarrySnapshot {
  readonly record: number;
  readonly phase: "loop" | "finish";
  /** Loop updates the actor has driven. */
  readonly updates: number;
  /** The last tested HS-D7 distance (cm). */
  readonly triggerDistanceCm: number;
  /** HS-D7: the chosen ring corner for a corner carry. */
  readonly corner: number | null;
}

export interface CarryOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly geometry: RingGeometry;
  readonly movement: Pick<MovementData, "toward" | "run" | "turnLimit">;
  readonly moves: PairedMoves;
  /** HS-D8 safety net, in updates after the loop starts. */
  readonly timeoutUpdates: number;
  readonly missing: (w: Wrestler, gap: string) => void;
  readonly afterUpdate: MotionUpdate;
}

interface Carry {
  readonly move: PairedMove;
  readonly plan: CarryPlan;
  readonly lastTick: [number, number];
  readonly complete: [boolean, boolean];
  phase: "loop" | "finish";
  phaseStartedAt: number;
  updates: number;
  corner: number | null;
  triggerDistanceCm: number;
}

export class Carries {
  private readonly active = new WeakMap<Engagement, Carry>();

  constructor(private readonly options: CarryOptions) {
    // VPG design: HANDLING-STATES-SPEC HS-D12. Committed for the loop and the finish; pads are not read.
    for (const [id, name] of [[STATE.CARRYING, "carrying"], [STATE.CARRIED, "carried"]] as const) {
      options.states.define({ id, name, paired: true, parent: "Engaged.Handling", update: (w, match) => this.update(w, match) });
    }
  }

  snapshot(w: Wrestler): CarrySnapshot | null {
    const carry = w.engagement && this.active.get(w.engagement);
    if (!carry) return null;
    return Object.freeze({
      record: carry.plan.definition.record, phase: carry.phase, updates: carry.updates,
      triggerDistanceCm: carry.triggerDistanceCm, corner: carry.corner,
    });
  }

  /** The retained lift whose record applies at the finish. */
  move(w: Wrestler): PairedMove | null {
    return (w.engagement && this.active.get(w.engagement)?.move) ?? null;
  }

  /** HS-D6: the actor's own MOVEMENT level; a walking carry uses walk-toward, a running carry the run speed. */
  speed(actor: Wrestler, definition: CarryDefinition): number {
    const body = actor.body!, level = speedLevel(body.speed, body.leg, body.special);
    return definition.speed === "run" ? this.options.movement.run[level] : this.options.movement.toward[level];
  }

  /** PairedMoves `continueCarry`: the lift has completed un-reversed in 85/86. */
  start(move: PairedMove, match: Match): void {
    const plan = move.continuation, pair = move.actor.engagement;
    if (!plan || !pair || pair !== move.receiver.engagement || pair.move !== move) throw new Error("A carry starts from its finished lift");
    const { definition } = plan;
    const endpoint = move.actor.body!.pelvis;
    const clips = this.pairClips(definition.loop);
    match.pair("carry", move.actor, STATE.CARRYING, move.receiver, STATE.CARRIED, pair);
    pair.move = null;
    const carry: Carry = {
      move, plan, lastTick: [-1, -1], complete: [false, false], phase: "loop",
      phaseStartedAt: match.tick, updates: 0, corner: null, triggerDistanceCm: Infinity,
    };
    this.active.set(pair, carry);
    this.play(carry, clips, true, endpoint, match);
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D7. Aim at the corner closest to the actor's facing.
    if (definition.destination === "corner") carry.corner = this.nearestCorner(carry);
    carry.triggerDistanceCm = this.triggerDistance(carry);
    // VPG design: HANDLING-STATES-SPEC HS-D8. A lift that ends inside the trigger skips the loop.
    if (carry.triggerDistanceCm <= definition.triggerCm) this.beginFinish(carry, match);
  }

  private update(w: Wrestler, match: Match): void {
    const pair = w.engagement!, carry = this.active.get(pair);
    if (!carry) {
      this.options.missing(w, "lock-up carry playback");
      return;
    }
    const index = w === carry.move.actor ? 0 : 1;
    if (carry.lastTick[index] === match.tick) return;
    carry.lastTick[index] = match.tick;
    if (carry.phase === "loop") this.loop(w, index, carry, match);
    else this.finish(w, index, pair, carry, match);
  }

  private loop(w: Wrestler, index: 0 | 1, carry: Carry, match: Match): void {
    const fresh = carry.phaseStartedAt !== match.tick;
    if (fresh && index === 0) this.drive(carry);
    else if (fresh) {
      const player = w.body!.animation!;
      player.advance();
      w.frame = player.frame;
    }
    // VPG design: HANDLING-STATES-SPEC HS-D12. The shared wall solver while travelling.
    this.options.afterUpdate(w, match, "shared");
    if (!fresh || index !== 0) return;
    const { triggerCm } = carry.plan.definition;
    carry.triggerDistanceCm = this.triggerDistance(carry);
    // VPG design: HANDLING-STATES-SPEC HS-D8. Finish where the pair is after the safety cap.
    if (carry.triggerDistanceCm <= triggerCm || carry.updates >= this.options.timeoutUpdates) this.beginFinish(carry, match);
  }

  /** VPG design: HANDLING-STATES-SPEC HS-D6. The actor drives; the receiver is re-placed, never moving on its own. */
  private drive(carry: Carry): void {
    const { definition } = carry.plan, { actor, receiver } = carry.move;
    const a = actor.body!, b = receiver.body!;
    for (const body of [a, b]) {
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
    }
    a.animation!.advance();
    actor.frame = a.animation!.frame;
    if (carry.corner !== null) {
      // UNVERIFIED: HANDLING-STATES-SPEC HS-D7. Turn toward the corner by at most the MOVEMENT limit, about the pelvis.
      const pelvis = a.pelvis, corner = this.options.geometry.corners[carry.corner];
      const facing = a.yaw + definition.facing;
      a.yaw += turnToward(facing, bearing({ x: corner.x - pelvis.x, z: corner.z - pelvis.z }), this.options.movement.turnLimit) - facing;
      a.rebasePelvis(pelvis);
    }
    const along = heading(a.yaw + definition.facing), speed = this.speed(actor, definition);
    a.position.x += along.x * speed;
    a.position.z += along.z * speed;
    this.place(carry);
    carry.updates++;
  }

  private finish(w: Wrestler, index: 0 | 1, pair: Engagement, carry: Carry, match: Match): void {
    const body = w.body!;
    body.previousPosition = { ...body.position };
    body.previousYaw = body.yaw;
    if (carry.phaseStartedAt !== match.tick && !carry.complete[index]) {
      const player = body.animation!;
      const delta = rotate(player.advance(), body.yaw);
      body.position.x += delta.x;
      body.position.z += delta.z;
      w.frame = player.frame;
      // The ordinary move clock: complete on the penultimate update (PairedMoves).
      if (player.clip.length - player.frame < 2) carry.complete[index] = true;
    }
    // VPG design: HANDLING-STATES-SPEC HS-D12. Do not push the pair off its target rope or corner.
    this.options.afterUpdate(w, match, "sides");
    if (index === 1 && carry.complete[0] && carry.complete[1]) this.complete(pair, carry, match);
  }

  private beginFinish(carry: Carry, match: Match): void {
    const endpoint = carry.move.actor.body!.pelvis;
    carry.phase = "finish";
    this.play(carry, this.pairClips(carry.plan.definition.finish), false, endpoint, match);
  }

  private complete(pair: Engagement, carry: Carry, match: Match): void {
    const { move, plan } = carry;
    const clips = [move.actor.body!.animation!.clip, move.receiver.body!.animation!.clip] as const;
    // HANDLING-STATES-SPEC HS-D10/HS-D11: the lift's record, once, through the ordinary ending route.
    if (!this.options.moves.completeCarry(move, clips, plan.definition.endCodes, match)) {
      this.options.missing(move.actor, "lock-up carry playback");
      return;
    }
    this.active.delete(pair);
  }

  private play(carry: Carry, clips: readonly [AnimationClip, AnimationClip], loop: boolean, endpoint: Vec2, match: Match): void {
    const { actor, receiver } = carry.move;
    actor.body!.animation = new AnimationPlayer(clips[0], loop, !loop);
    receiver.body!.animation = new AnimationPlayer(clips[1], loop, !loop);
    // UNVERIFIED: HANDLING-STATES-SPEC HS-D5. The PK-D5 re-base: keep the actor's world pelvis and yaw.
    actor.body!.rebasePelvis(endpoint);
    this.place(carry);
    for (const member of [actor, receiver]) {
      const body = member.body!;
      member.frame = 0;
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
      body.loc.updateSides(body.position, body.pelvis);
    }
    carry.complete[0] = carry.complete[1] = false;
    carry.phaseStartedAt = match.tick;
  }

  /** UNVERIFIED: HANDLING-STATES-SPEC HS-D5. The fitted loop placement, shared by the finish. */
  private place(carry: Carry): void {
    const { translation, yaw } = carry.plan.definition.placement;
    const a = carry.move.actor.body!, b = carry.move.receiver.body!, offset = rotate(translation, a.yaw);
    b.position.x = a.position.x + offset.x;
    b.position.y = a.position.y + offset.y;
    b.position.z = a.position.z + offset.z;
    b.yaw = a.yaw + yaw;
  }

  /** UNVERIFIED: HANDLING-STATES-SPEC HS-D7. Distance from the actor's pelvis to the rope ahead or the corner. */
  private triggerDistance(carry: Carry): number {
    const a = carry.move.actor.body!, pelvis = a.pelvis;
    if (carry.corner !== null) return distance(pelvis, this.options.geometry.corners[carry.corner]);
    const along = heading(a.yaw + carry.plan.definition.facing);
    let nearest = Infinity;
    for (const wall of this.options.geometry.walls) {
      const approach = -(along.x * wall.normal.x + along.z * wall.normal.z);
      if (approach <= 0) continue;
      const clearance = (pelvis.x - wall.a.x) * wall.normal.x + (pelvis.z - wall.a.z) * wall.normal.z;
      nearest = Math.min(nearest, Math.max(0, clearance) / approach);
    }
    return nearest;
  }

  private nearestCorner(carry: Carry): number {
    const a = carry.move.actor.body!, pelvis = a.pelvis, facing = a.yaw + carry.plan.definition.facing;
    let best = 0, smallest = Infinity;
    this.options.geometry.corners.forEach((corner, index) => {
      const angle = Math.abs(angleDifference(bearing({ x: corner.x - pelvis.x, z: corner.z - pelvis.z }), facing));
      if (angle < smallest) {
        smallest = angle;
        best = index;
      }
    });
    return best;
  }

  private pairClips(files: readonly [number, number]): readonly [AnimationClip, AnimationClip] {
    return [this.options.clips.get(files[0]), this.options.clips.get(files[1])];
  }
}
