import { BODY_RADIUS } from "./collision";
import { angleDifference, bearing, distance, rotate } from "./geometry";
import type { RingGeometry, Vec2 } from "./geometry";
import type { ContactHold, GrabContact, LockupSetup } from "./grapples";
import { LOCATION } from "./location";
import type { PairPlacement } from "./pairedMoves";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

const TARGET_STATES: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, STATE.ROPE_LEAN, STATE.CORNER_STUCK,
  34, 35, 36, 37, 45, 50, 51, 53, 76, 77, 80, 107]);
// Zero-based catalog skeleton indices: left/right hand and pelvis, upper-body, head.
const HANDS = [8, 16];
const BODY_JOINTS = [0, 2, 4];

// UNVERIFIED: HFSM-BLUEPRINT §5.2: use animated horizontal pelvis-to-hand reach and
// cap pelvis separation at the source packet's outer contact distance (96 u).
export function grabContacts(grabber: Wrestler, wrestlers: readonly Wrestler[]): readonly GrabContact[] | null {
  const body = grabber.body;
  if (!body?.animation) return null;
  const floor = body.loc.bits === LOCATION.FLOOR;
  if (!(body.loc.bits & (LOCATION.RING | LOCATION.FLOOR))) return [];
  const joints = body.joints, pelvis = joints[0];
  const hands = HANDS.map(index => ({ point: joints[index], radius: BODY_RADIUS * 0.8 + distance(pelvis, joints[index]) / 2 }));
  const contacts: GrabContact[] = [];
  for (const target of [...wrestlers].sort((a, b) => a.index - b.index)) {
    const other = target.body;
    if (target === grabber || !other?.available || !(other.loc.bits & (floor ? LOCATION.RING | LOCATION.APRON | LOCATION.FLOOR : LOCATION.RING)) ||
        target.engagement || target.posture.lying || !TARGET_STATES.has(target.state)) continue;
    if (!other.animation) return null;
    const targetJoints = other.joints, targetPelvis = targetJoints[0];
    if (distance(pelvis, targetPelvis) > 96) continue;
    const aim = bearing({ x: targetPelvis.x - pelvis.x, z: targetPelvis.z - pelvis.z });
    if (Math.abs(angleDifference(aim, body.yaw)) > 80) continue;
    // UNVERIFIED: Package H inc 2. Reuse horizontal grab reach across the
    // skirt; the two starting heights come from the wrestlers' own surfaces.
    if (!hands.some(hand => BODY_JOINTS.some(index => distance(hand.point, targetJoints[index]) <= hand.radius))) continue;
    // UNVERIFIED: back-corner-counter-packet §7.7–8. Mat-side stun selects
    // the corner hold, including the code-7 entry and hit poses.
    const turnbuckle = body.loc.bits === LOCATION.RING && other.loc.bits === LOCATION.RING &&
      (target.state === STATE.ROPE_LEAN || target.state === STATE.CORNER_STUCK);
    contacts.push({
      target,
      hold: {
        back: turnbuckle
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
  const shift = clampLockupTravel(geometry, fromActor, receiverEnd, { x: 0, z: 0 });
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
