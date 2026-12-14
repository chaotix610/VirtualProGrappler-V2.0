import { AnimationPlayer } from "./animation";
import type { AnimationClip, ClipLibrary } from "./animation";
import { BODY_RADIUS } from "./collision";
import type { Engagement } from "./Engagement";
import { clampLockupTravel } from "./frontLockup";
import { angleDifference, bearing, distance, rotate } from "./geometry";
import type { RingGeometry, Vec2, Wall } from "./geometry";
import { lockupPickDuration } from "./grappleRules";
import type { Grapples } from "./grapples";
import { LOCATION } from "./location";
import type { Match } from "./Match";
import type { PairPlacement } from "./pairedMoves";
import type { StateRegistry } from "./stateRegistry";
import { inTransition } from "./transitions";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

const FRONT = [11929, 11930] as const;
const FRONT_REVERSED = [11937, 11938] as const;
const BACK = [11933, 11934] as const;
const BACK_REVERSED = [11935, 11936] as const;
const LOCKUP_STATES = [STATE.LOCKUP_SPIN_ACTOR, STATE.LOCKUP_SPIN_RECEIVER] as const;
const DAZED_STATES = [STATE.DAZED_SPIN_ACTOR, STATE.DAZED_SPIN_RECEIVER] as const;

interface SpinMember {
  readonly clip: AnimationClip;
  readonly origin: Vec2;
  readonly yaw: number;
}

interface SpinPlayback {
  readonly startedAt: number;
  readonly lastTick: [number, number];
  readonly swap: boolean;
}

interface SpinOptions {
  readonly states: StateRegistry;
  readonly clips: ClipLibrary;
  readonly placement: (file: number) => PairPlacement;
  readonly geometry: RingGeometry;
  readonly grapples: Grapples;
}

// VPG design: LOCKUP-SPINS-SPEC SP-D2/SP-D3.
function filesFor(pair: Engagement): readonly [number, number] {
  if (pair.hold.back) return pair.reversal.reversed ? BACK_REVERSED : BACK;
  return pair.reversal.reversed ? FRONT_REVERSED : FRONT;
}

function jointWithinWallRadius(joint: Vec2, wall: Wall): boolean {
  const dx = wall.b.x - wall.a.x, dz = wall.b.z - wall.a.z;
  const fraction = ((joint.x - wall.a.x) * dx + (joint.z - wall.a.z) * dz) / (dx * dx + dz * dz);
  const t = Math.max(0, Math.min(1, fraction));
  return distance(joint, { x: wall.a.x + t * dx, z: wall.a.z + t * dz }) < BODY_RADIUS;
}

export class LockupSpins {
  readonly files = [...FRONT, ...FRONT_REVERSED, ...BACK, ...BACK_REVERSED];
  private readonly active = new WeakMap<Engagement, SpinPlayback>();

  constructor(private readonly options: SpinOptions) {
    // VPG design: LOCKUP-SPINS-SPEC SP-D7.
    for (const [name, states, parent] of [
      ["lock-up spin", LOCKUP_STATES, "Engaged.LockUpOptions"],
      ["dazed spin", DAZED_STATES, "Engaged.Handling"],
    ] as const) {
      states.forEach((id, i) => options.states.define({
        id, name: `${name} ${i === 0 ? "actor" : "receiver"}`, parent, paired: true,
        update: (w, match) => this.update(w, match),
      }));
    }
  }

  fits(pair: Engagement): boolean {
    return this.fit(pair.actor, pair.receiver, filesFor(pair), true) !== null;
  }

  start(pair: Engagement, match: Match): void {
    const layout = this.fit(pair.actor, pair.receiver, filesFor(pair), true);
    if (!layout) return;
    const swap = pair.reversal.reversed;
    this.play(pair.actor, pair.receiver, layout, match, pair, swap);
    if (swap) {
      pair.reversal.reversed = false;
      pair.reversal.swapDone = true;
    }
  }

  startDazed(actor: Wrestler, match: Match): boolean {
    // VPG design: LOCKUP-SPINS-SPEC SP-D5.
    const a = actor.body, target = a?.focus, b = target?.body;
    if (!a?.available || !target || !b?.available || actor.state !== STATE.STANDING || actor.engagement
      || target.state !== STATE.DAZED || target.engagement || inTransition(target)
      || a.loc.bits !== b.loc.bits || (a.loc.bits !== LOCATION.RING && a.loc.bits !== LOCATION.FLOOR)) return false;
    const from = a.pelvis, to = b.pelvis;
    const facing = bearing({ x: from.x - to.x, z: from.z - to.z });
    if (distance(from, to) > 85 || Math.abs(angleDifference(b.yaw, facing)) > 90) return false;
    // UNVERIFIED: LOCKUP-SPINS-SPEC SP-D5. Kind 5 supplies the untraced 151/152 playback.
    const layout = this.fit(actor, target, FRONT, false);
    if (!layout) return false;
    this.play(actor, target, layout, match);
    return true;
  }

  private fit(actor: Wrestler, receiver: Wrestler, files: readonly [number, number], center: boolean): readonly [SpinMember, SpinMember] | null {
    const a = actor.body!, b = receiver.body!;
    const placement = this.options.placement(files[1]), offset = rotate(placement.translation, a.yaw);
    const actorClip = this.options.clips.get(files[0]), receiverClip = this.options.clips.get(files[1]);
    const actorOrigin = { x: a.position.x, z: a.position.z };
    const receiverOrigin = { x: actorOrigin.x + offset.x, z: actorOrigin.z + offset.z };
    const receiverYaw = a.yaw + placement.yaw;
    const toWorld = (joint: AnimationClip["frames"][number][number], origin: Vec2, yaw: number) => {
      const local = rotate(joint, yaw);
      return { x: origin.x + local.x, z: origin.z + local.z };
    };
    if (center) {
      const fromA = a.pelvis, fromB = b.pelvis;
      const toA = toWorld(actorClip.frames[0][0], actorOrigin, a.yaw);
      const toB = toWorld(receiverClip.frames[0][0], receiverOrigin, receiverYaw);
      const x = (fromA.x + fromB.x - toA.x - toB.x) / 2;
      const z = (fromA.z + fromB.z - toA.z - toB.z) / 2;
      for (const origin of [actorOrigin, receiverOrigin]) {
        origin.x += x;
        origin.z += z;
      }
    }
    // VPG design: LOCKUP-SPINS-SPEC SP-D6. Fit the entire authored path before committing the pair.
    const joints = [
      ...actorClip.frames.flatMap(frame => frame.map(joint => toWorld(joint, actorOrigin, a.yaw))),
      ...receiverClip.frames.flatMap(frame => frame.map(joint => toWorld(joint, receiverOrigin, receiverYaw))),
    ];
    const geometry = this.options.geometry;
    if (a.loc.bits === LOCATION.FLOOR) {
      const blocked = geometry.ringside?.walls.some(wall => Boolean(wall.location & LOCATION.FLOOR)
        && joints.some(joint => jointWithinWallRadius(joint, wall)));
      if (blocked) return null;
    } else {
      const shift = clampLockupTravel(geometry, actorOrigin, receiverOrigin, { x: 0, z: 0 }, joints);
      for (const origin of [actorOrigin, receiverOrigin]) {
        origin.x += shift.x;
        origin.z += shift.z;
      }
    }
    return [{ clip: actorClip, origin: actorOrigin, yaw: a.yaw }, { clip: receiverClip, origin: receiverOrigin, yaw: receiverYaw }];
  }

  private play(actor: Wrestler, receiver: Wrestler, layout: readonly [SpinMember, SpinMember], match: Match,
    existing?: Engagement, swap = false): void {
    const [actorState, receiverState] = existing ? LOCKUP_STATES : DAZED_STATES;
    const players = layout.map(({ clip }) => new AnimationPlayer(clip, false, true));
    const pair = match.pair(existing ? "option" : "handling", actor, actorState, receiver, receiverState, existing);
    pair.move = null;
    this.active.set(pair, { startedAt: match.tick, lastTick: [-1, -1], swap });
    [actor, receiver].forEach((w, i) => {
      const body = w.body!, { origin, yaw } = layout[i];
      Object.assign(body.position, origin);
      body.yaw = yaw;
      body.animation = players[i];
      w.frame = 0;
      body.loc.touched = [];
      body.loc.updateSides(body.position, body.pelvis);
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
    });
  }

  private update(w: Wrestler, match: Match): void {
    const pair = w.engagement!, spin = this.active.get(pair)!;
    const index = w === pair.actor ? 0 : 1;
    if (match.tick === spin.startedAt || match.tick === spin.lastTick[index]) return;
    spin.lastTick[index] = match.tick;
    const body = w.body!, player = body.animation!;
    body.previousPosition = { ...body.position };
    body.previousYaw = body.yaw;
    if (!player.done) {
      const delta = rotate(player.advance(), body.yaw);
      body.position.x += delta.x;
      body.position.z += delta.z;
      w.frame = player.frame;
    }
    body.loc.updateSides(body.position, body.pelvis);
    if (index === 1 && player.done && pair.actor.body!.animation!.done) this.finish(pair, spin, match);
  }

  private finish(pair: Engagement, spin: SpinPlayback, match: Match): void {
    const { actor, receiver } = pair;
    const bodies = [actor.body!, receiver.body!];
    const endpoints = bodies.map(body => body.pelvis);
    if (pair.kind === "handling") {
      for (const body of bodies) body.yaw += body.animation!.clip.endTurn;
      // VPG design: LOCKUP-SPINS-SPEC SP-D5. Release atomically and leave the stun countdown running.
      match.release(pair, STATE.BACK_TO_STANCE, STATE.DAZED);
    } else {
      // VPG design: LOCKUP-SPINS-SPEC SP-D4.
      const hold = { ...pair.hold, back: !pair.hold.back };
      if (spin.swap) Object.assign(hold, { strong: false, specialAtGrab: false, specialRequested: false });
      const [nextActor, nextReceiver] = spin.swap ? [receiver, actor] : [actor, receiver];
      const enter = this.options.grapples.prepareLockup(nextActor, nextReceiver, hold, match, pair, "lock-up spin re-entry");
      if (!enter) return;
      for (const body of bodies) body.yaw += body.animation!.clip.endTurn;
      enter();
      if (spin.swap) pair.pickTimer = lockupPickDuration(false, false);
    }
    this.active.delete(pair);
    bodies.forEach((body, i) => {
      body.rebasePelvis(endpoints[i]);
      body.previousPosition = { ...body.position };
      body.previousYaw = body.yaw;
      body.loc.updateSides(body.position, body.pelvis);
      body.commitPose(true);
    });
  }
}
