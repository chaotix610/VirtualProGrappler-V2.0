import { BODY_RADIUS } from "./collision";
import { angleDifference, bearing, distance, rotate, sideOf } from "./geometry";
import type { RingGeometry, Vec2, Wall } from "./geometry";
import type { ContactHold, GrabContact, LockupSetup } from "./grapples";
import { LOCATION } from "./location";
import type { PairPlacement } from "./pairedMoves";
import { inTransition } from "./transitions";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

const TARGET_STATES: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, STATE.ROPE_LEAN, STATE.CORNER_STUCK,
  34, 35, 36, 37, 45, 50, 51, 53, 76, 77, 80, 107]);
// Zero-based catalog skeleton indices: left/right hand and pelvis, upper-body, head.
export const GRAB_HANDS = [8, 16] as const;
export const GRAB_BODY_JOINTS = [0, 2, 4] as const;
export const GRAB_PELVIS_CAP = 96;

export function grabHandRadius(pelvis: Vec2, hand: Vec2): number {
  return BODY_RADIUS * 0.8 + distance(pelvis, hand) / 2;
}

export function isGrabTarget(target: Wrestler): boolean {
  return Boolean(target.body?.available && !target.engagement && !target.posture.lying &&
    isGrabTargetState(target.state) && !target.runningGrappleAttempt && !inTransition(target));
}

export function isGrabTargetState(state: number): boolean { return TARGET_STATES.has(state); }

function crossesRope(from: Vec2, to: Vec2, wall: Wall): boolean {
  const { a, b, normal } = wall;
  const start = (from.x - a.x) * normal.x + (from.z - a.z) * normal.z;
  const end = (to.x - a.x) * normal.x + (to.z - a.z) * normal.z;
  if (start * end > 0 || start === end) return false;
  const t = start / (start - end);
  const x = from.x + (to.x - from.x) * t - a.x, z = from.z + (to.z - from.z) * t - a.z;
  const sx = b.x - a.x, sz = b.z - a.z;
  const along = x * sx + z * sz;
  return along >= 0 && along <= sx * sx + sz * sz;
}

// UNVERIFIED: HFSM-BLUEPRINT §5.2: use animated horizontal pelvis-to-hand reach and
// cap pelvis separation at the source packet's outer contact distance (96 u).
export function grabContacts(grabber: Wrestler, wrestlers: readonly Wrestler[], geometry?: RingGeometry): readonly GrabContact[] | null {
  const body = grabber.body;
  if (!body?.animation) return null;
  const floor = body.loc.bits === LOCATION.FLOOR;
  const apron = body.loc.bits === LOCATION.APRON;
  if (!floor && !apron && body.loc.bits !== LOCATION.RING) return [];
  const targets = LOCATION.RING | (apron ? 0 : LOCATION.APRON) | (floor ? LOCATION.FLOOR : 0);
  const joints = body.joints, pelvis = joints[0];
  const hands = GRAB_HANDS.map(index => ({ point: joints[index], radius: grabHandRadius(pelvis, joints[index]) }));
  const contacts: GrabContact[] = [];
  for (const target of [...wrestlers].sort((a, b) => a.index - b.index)) {
    const other = target.body;
    if (target === grabber || !other || !(other.loc.bits & targets) || !isGrabTarget(target)) continue;
    // UNVERIFIED: apron-lockup-m9-packet §8.4. Both sides of a cross-rope
    // grab must be on the same rope sector, excluding reach around a corner.
    const targetOnApron = other.loc.bits === LOCATION.APRON;
    const crossRope = !floor && (apron || targetOnApron);
    const side = sideOf(body.position);
    if (crossRope && side !== sideOf(other.position)) continue;
    const rope = crossRope ? geometry?.walls.find(wall => wall.side === side) : undefined;
    if (!other.animation) return null;
    const targetJoints = other.joints, targetPelvis = targetJoints[0];
    if (distance(pelvis, targetPelvis) > GRAB_PELVIS_CAP) continue;
    const aim = bearing({ x: targetPelvis.x - pelvis.x, z: targetPelvis.z - pelvis.z });
    if (Math.abs(angleDifference(aim, body.yaw)) > 80) continue;
    // UNVERIFIED: Package H inc 2. Reuse horizontal grab reach across the
    // skirt; the two starting heights come from the wrestlers' own surfaces.
    if (!hands.some(hand => GRAB_BODY_JOINTS.some(index => {
      const joint = targetJoints[index];
      return distance(hand.point, joint) <= hand.radius &&
        (!rope || crossesRope(hand.point, joint, rope) || crossesRope(pelvis, hand.point, rope));
    }))) continue;
    // UNVERIFIED: back-corner-counter-packet §7.7–8. Mat-side stun selects
    // the corner hold during the dazed loop and re-hit poses.
    const turnbuckle = body.loc.bits === LOCATION.RING && other.loc.bits === LOCATION.RING &&
      (target.state === STATE.ROPE_LEAN || target.state === STATE.CORNER_STUCK);
    contacts.push({
      target,
      hold: {
        back: crossRope ? false : turnbuckle
          ? target.state === STATE.CORNER_STUCK && target.lastEndCode === 8
          : Math.abs(angleDifference(aim + 180, other.yaw)) > 90,
        turnbuckle,
        defenderOnApron: Boolean(other.loc.bits & LOCATION.APRON),
        attackerOnApron: Boolean(body.loc.bits & LOCATION.APRON),
      },
    });
  }
  return contacts;
}

export function inRingHold(actor: Wrestler, receiver: Wrestler, hold: Readonly<ContactHold>): boolean {
  return actor.body?.loc.bits === LOCATION.RING && receiver.body?.loc.bits === LOCATION.RING &&
    !hold.defenderOnApron && !hold.attackerOnApron;
}

export function bothOnFloor(actor: Wrestler, receiver: Wrestler): boolean {
  return actor.body?.loc.bits === LOCATION.FLOOR && receiver.body?.loc.bits === LOCATION.FLOOR;
}

export function apronHold(hold: Readonly<ContactHold>): boolean {
  return hold.attackerOnApron !== hold.defenderOnApron;
}

/** Return the anchored corner index c0..c3 when the body is positioned and aligned at a ring corner. */
export function cornerAnchor(
  body: { readonly position: Vec2; readonly yaw: number },
  back: boolean,
  geometry: RingGeometry,
  radius: number,
): number | null {
  let best: number | null = null;
  let bestDist = Infinity;
  for (let index = 0; index < geometry.corners.length; index++) {
    const corner = geometry.corners[index];
    const dist = distance(corner, body.position);
    if (dist > radius || dist >= bestDist) continue;
    // True corner anchors align along the corner diagonal (0° error); side rope leans sit 45° off.
    if (Math.abs(angleDifference(body.yaw + (back ? 0 : 180), bearing(corner))) > 35) continue;
    best = index;
    bestDist = dist;
  }
  return best;
}

// UNVERIFIED: apron-lockup-m9-packet §8.4. The apron track determines
// the pairing origin and the ring member closes the gap over six updates.
export function apronLockupPosition(
  actor: Wrestler, receiver: Wrestler, hold: Readonly<ContactHold>, placement: PairPlacement, geometry: RingGeometry,
): LockupSetup["position"] | null {
  if (!apronHold(hold)) return null;
  const apron = (hold.attackerOnApron ? actor : receiver).body!;
  const ringMember = hold.attackerOnApron ? receiver : actor;
  const ring = ringMember.body!, track = geometry.ringside?.apron;
  const side = sideOf(apron.position);
  if (!track || apron.loc.bits !== LOCATION.APRON || ring.loc.bits !== LOCATION.RING || sideOf(ring.position) !== side) return null;
  const outward = side * 90;
  const local = rotate(apron.position, -outward);
  const anchor = rotate({ x: local.x, y: local.y, z: track.radial }, outward);
  const apronYaw = outward + 180;
  const actorYaw = hold.attackerOnApron ? apronYaw : apronYaw - placement.yaw;
  const offset = rotate(placement.translation, actorYaw);
  const sign = hold.attackerOnApron ? 1 : -1;
  const from = { ...ring.position };
  const fromYaw = ring.yaw;
  const turn = angleDifference(hold.attackerOnApron ? actorYaw + placement.yaw : actorYaw, fromYaw);
  return (member, _pair, progress) => {
    if (member !== ringMember) {
      apron.position.x = anchor.x;
      apron.position.z = anchor.z;
      apron.yaw = apronYaw;
      return;
    }
    const phase = progress / 6;
    ring.position.x = from.x + (anchor.x + sign * offset.x - from.x) * phase;
    ring.position.z = from.z + (anchor.z + sign * offset.z - from.z) * phase;
    ring.yaw = fromYaw + turn * phase;
  };
}

/** Fit both origins and any supplied world joints with one shared translation. */
export function clampLockupTravel(
  geometry: RingGeometry, actor: Vec2, receiver: Vec2, travel: Vec2, joints: readonly Vec2[] = [],
): Vec2 {
  const limit = (axis: keyof Vec2) => {
    const edges = geometry.corners.map(corner => corner[axis]);
    const posed = joints.map(joint => joint[axis]);
    const min = Math.min(...edges) - Math.min(Math.min(actor[axis], receiver[axis]) - BODY_RADIUS, ...posed);
    const max = Math.max(...edges) - Math.max(Math.max(actor[axis], receiver[axis]) + BODY_RADIUS, ...posed);
    return Math.max(min, Math.min(max, travel[axis]));
  };
  return { x: limit("x"), z: limit("z") };
}

// UNVERIFIED: HFSM-BLUEPRINT §5.3: interpolate from the contact transforms on
// six member updates. Near the ropes, shift both endpoints to fit the actual offset.
export function frontLockupPosition(
  actor: Wrestler, receiver: Wrestler, placement: PairPlacement, geometry: RingGeometry,
): LockupSetup["position"] {
  const fromActor = { ...actor.body!.position, yaw: actor.body!.yaw };
  const fromReceiver = { ...receiver.body!.position, yaw: receiver.body!.yaw };
  const yaw = bearing({ x: fromReceiver.x - fromActor.x, z: fromReceiver.z - fromActor.z });
  const offset = rotate(placement.translation, yaw);
  const receiverEnd = { x: fromActor.x + offset.x, z: fromActor.z + offset.z };
  // FL-D4: Floor holds are fitted by the shared floor wall solver during positioning.
  const shift = bothOnFloor(actor, receiver) ? { x: 0, z: 0 }
    : clampLockupTravel(geometry, fromActor, receiverEnd, { x: 0, z: 0 });
  const actorTurn = angleDifference(yaw, fromActor.yaw);
  const receiverTurn = angleDifference(yaw + placement.yaw, fromReceiver.yaw);
  return (member, _pair, progress) => {
    const body = member.body!, phase = progress / 6;
    const from = member === actor ? fromActor : fromReceiver;
    const end = member === actor ? fromActor : receiverEnd;
    const turn = member === actor ? actorTurn : receiverTurn;
    body.position.x = from.x + (end.x + shift.x - from.x) * phase;
    body.position.z = from.z + (end.z + shift.z - from.z) * phase;
    body.yaw = from.yaw + turn * phase;
  };
}

// UNVERIFIED: back-corner-counter-packet §7.7–8. Keep the receiver's mat-side
// anchor and facing through the same six positioning updates.
export function cornerLockupPosition(
  actor: Wrestler, receiver: Wrestler, placement: PairPlacement, geometry: RingGeometry,
): LockupSetup["position"] {
  const from = { ...actor.body!.position, yaw: actor.body!.yaw };
  const anchor = receiver.body!.position;
  const yaw = receiver.body!.yaw - placement.yaw;
  const offset = rotate(placement.translation, yaw);
  const end = { x: anchor.x - offset.x, z: anchor.z - offset.z };
  const shift = clampLockupTravel(geometry, end, end, { x: 0, z: 0 });
  const turn = angleDifference(yaw, from.yaw);
  return (member, _pair, progress) => {
    if (member !== actor) return;
    const body = actor.body!, phase = progress / 6;
    body.position.x = from.x + (end.x + shift.x - from.x) * phase;
    body.position.z = from.z + (end.z + shift.z - from.z) * phase;
    body.yaw = from.yaw + turn * phase;
  };
}
