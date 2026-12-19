import { isApprovedPerchGrab, isApprovedWhipThrow } from "../../data/combat/whipCatches";
import type { AnimationTiming } from "../../data/combat/types";
import type { AnimationClip, ClipLibrary } from "./animation";
import { availableAttack } from "./attackSelection";
import type { AttackCatalog, AttackMove } from "./attackSelection";
import { GRAB_BODY_JOINTS, GRAB_HANDS, GRAB_PELVIS_CAP, grabHandRadius } from "./frontLockup";
import { angleDifference, bearing, distance, rotate } from "./geometry";
import type { RingGeometry, Vec2, Vec3, Wall } from "./geometry";
import { LOCATION } from "./location";
import { RUN_DUCK_STEP } from "./locomotion";
import type { Match } from "./Match";
import { pairedReceiverTransform } from "./pairedMoves";
import type { PairPlacement, PairedMoveOptions, PairedMoves, StandingPairEntry } from "./pairedMoves";
import { inHitWindow } from "./strikeGeometry";
import { STATE } from "./types";
import type { Wrestler } from "./Wrestler";

type RunKind = "voluntary" | "normal" | "strong";
export type StandingCounterTarget =
  | { readonly kind: "runner"; readonly target: Wrestler; readonly run: RunKind }
  | { readonly kind: "perch"; readonly target: Wrestler; readonly corner: number };
type RunnerTarget = Extract<StandingCounterTarget, { kind: "runner" }>;
type PerchTarget = Extract<StandingCounterTarget, { kind: "perch" }>;

export interface WhipCatchAttempt {
  readonly target: RunnerTarget;
  readonly file: number;
  readonly timing: AnimationTiming;
  readonly move: AttackMove;
  previous: ContactSample | null;
}

export interface PerchApproach {
  readonly target: PerchTarget;
  readonly move: AttackMove;
  readonly position: Vec3;
  updates: number;
}

export interface ContactSample { actor: readonly Vec3[]; runner: readonly Vec3[] }
interface Options {
  readonly catalog: AttackCatalog;
  readonly clips: ClipLibrary;
  readonly timings: ReadonlyMap<number, AnimationTiming>;
  readonly geometry: RingGeometry;
  readonly moves: PairedMoves;
  readonly placement: PairedMoveOptions["placement"];
  readonly ready: (actor: Wrestler, receiver: Wrestler, move: AttackMove) => boolean;
  readonly stablePerch: (w: Wrestler) => number | null;
  readonly clearRun: (w: Wrestler) => void;
  readonly missing: (w: Wrestler, file: number, error: unknown) => void;
}

const RUN_YAW_MIN = 1821 * 360 / 4096;
const PERCH_MAX_UPDATES = 10;
const PERCH_STEP = 6;
const POST_CLEARANCE = 30;
// VPG design: WHIP-PERCH-POLISH-SPEC WP-D8. The torso joints (pelvis, lower abdomen, upper body, neck, head)
// and the RAW is WAR B2 post mesh top in world cm (the mat is at 90 cm).
const PERCH_TORSO_JOINTS = [0, 1, 2, 3, 4] as const;
const PERCH_POST_TOP = 231.3;

function delta(to: Vec2, from: Vec2): Vec2 { return { x: to.x - from.x, z: to.z - from.z }; }
function dot(a: Vec2, b: Vec2): number { return a.x * b.x + a.z * b.z; }
function signedDistance(point: Vec2, wall: Wall): number { return dot(delta(point, wall.a), wall.normal); }
function worldPoint(point: Vec3, root: Vec3, yaw: number): Vec3 {
  const local = rotate(point, yaw);
  return { x: root.x + local.x, y: root.y + local.y, z: root.z + local.z };
}

function runKind(target: Wrestler): RunKind | null {
  const b = target.body;
  if (!b?.available || b.loc.bits !== LOCATION.RING || target.engagement || target.state !== STATE.RUNNING || target.step === RUN_DUCK_STEP) return null;
  return b.run.bits & 0x20 ? b.run.strongWhip ? "strong" : "normal" : "voluntary";
}

export function whipCatchSlot(run: RunKind, strong: boolean, special: boolean): number {
  return special ? 94 : (run === "strong" ? 90 : 86) + (strong ? 2 : 0);
}

export function perchGrabSlot(yaw: number, inward: number): number {
  return Math.abs(angleDifference(yaw, inward)) < 90 ? 141 : 142;
}

function runnerYawAllowed(kind: RunKind, actorYaw: number, runnerYaw: number): boolean {
  return kind !== "voluntary" || Math.abs(angleDifference(actorYaw, runnerYaw)) >= RUN_YAW_MIN - 1e-9;
}

/** Time interval in which a moving relative XZ vector lies in a disc at the origin. */
function discInterval(start: Vec2, end: Vec2, radius: number): readonly [number, number] | null {
  const travel = delta(end, start), a = dot(travel, travel), b = dot(start, travel);
  const c = dot(start, start) - radius * radius;
  if (a === 0) return c <= 0 ? [0, 1] : null;
  const discriminant = b * b - a * c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  const first = Math.max(0, (-b - root) / a), last = Math.min(1, (-b + root) / a);
  return first <= last ? [first, last] : null;
}

function clearPosts(geometry: RingGeometry, points: readonly Vec2[]): boolean {
  return !geometry.ringside?.posts.some(post => points.some(point => distance(point, post) < POST_CLEARANCE));
}

function legalSnap(geometry: RingGeometry, walls: readonly Wall[], from: Vec2, to: Vec2): boolean {
  return walls.every(wall => (signedDistance(from, wall) >= 0) === (signedDistance(to, wall) >= 0)) &&
    !geometry.ringside?.posts.some(post => discInterval(delta(from, post), delta(to, post), POST_CLEARANCE));
}

// VPG design: CHAINED-COUNTERS-TB-SPEC CT-D2.
export function standingPairEntry(
  actor: Wrestler, receiver: Wrestler, actorClip: AnimationClip, receiverClip: AnimationClip,
  placement: PairPlacement, geometry: RingGeometry, horizontalLimit: number,
): StandingPairEntry | null {
  const body = actor.body!, other = receiver.body!, pelvis = body.pelvis;
  const firstActor = rotate(actorClip.frames[0][0], body.yaw);
  const position = { x: pelvis.x - firstActor.x, y: body.position.y, z: pelvis.z - firstActor.z };
  const placed = pairedReceiverTransform(position, body.yaw, placement);
  const firstReceiver = worldPoint(receiverClip.frames[0][0], placed.position, placed.yaw);
  const ropes = geometry.walls.filter(wall => wall.collision === "ropes" && (wall.location & LOCATION.RING));
  if (distance(firstReceiver, other.pelvis) > horizontalLimit || Math.abs(firstReceiver.y - other.pelvis.y) > 15 ||
    !legalSnap(geometry, ropes, body.position, position) || !legalSnap(geometry, ropes, other.position, placed.position) ||
    !clearPosts(geometry, [pelvis, firstReceiver])) return null;
  return { position, yaw: body.yaw, anchored: false };
}

// VPG design: CHAINED-COUNTERS-TB-SPEC CT-D2.
export function sweptGrabContact(previous: ContactSample, current: ContactSample, actorYaw: number, runDirection: Vec2): boolean {
  const pelvisStart = delta(previous.runner[0], previous.actor[0]), pelvisEnd = delta(current.runner[0], current.actor[0]);
  const reach = discInterval(pelvisStart, pelvisEnd, GRAB_PELVIS_CAP);
  if (!reach) return false;
  return GRAB_HANDS.some(hand => {
    const radius = grabHandRadius(current.actor[0], current.actor[hand]);
    return GRAB_BODY_JOINTS.some(joint => {
      const fromHand = delta(previous.runner[joint], previous.actor[hand]);
      const toHand = delta(current.runner[joint], current.actor[hand]);
      const contact = discInterval(fromHand, toHand, radius);
      if (!contact) return false;
      const first = Math.max(reach[0], contact[0]);
      if (first > Math.min(reach[1], contact[1])) return false;
      const offset = { x: pelvisStart.x + (pelvisEnd.x - pelvisStart.x) * first,
        z: pelvisStart.z + (pelvisEnd.z - pelvisStart.z) * first };
      const handOffset = { x: fromHand.x + (toHand.x - fromHand.x) * first, z: fromHand.z + (toHand.z - fromHand.z) * first };
      return (dot(offset, runDirection) < 0 || dot(handOffset, runDirection) < 0) &&
        Math.abs(angleDifference(bearing(offset), actorYaw)) <= 80;
    });
  });
}

export class StandingCounters {
  private readonly ropes: readonly Wall[];

  constructor(private readonly options: Options) {
    this.ropes = options.geometry.walls.filter(wall => wall.collision === "ropes" && (wall.location & LOCATION.RING));
  }

  // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D1.
  capture(actor: Wrestler, special: boolean): StandingCounterTarget | null {
    const b = actor.body, target = b?.focus, other = target?.body;
    if (actor.control.kind !== "human" || actor.state !== STATE.STANDING || actor.engagement ||
      !b?.available || b.loc.bits !== LOCATION.RING || !b.animation || !target || target === actor ||
      !other?.available || !other.animation || target.engagement) return null;
    const offset = delta(other.pelvis, b.pelvis);
    if (Math.abs(angleDifference(bearing(offset), b.yaw)) > 80) return null;
    const run = runKind(target);
    if (run && (!special || run !== "voluntary") && distance(b.pelvis, other.pelvis) <= 150 &&
      dot(offset, other.run.direction) < 0 && runnerYawAllowed(run, b.yaw, other.yaw)) return { kind: "runner", target, run };
    const corner = special ? null : this.options.stablePerch(target);
    return corner !== null && distance(b.pelvis, other.pelvis) <= 110 ? { kind: "perch", target, corner } : null;
  }

  catchAttempt(actor: Wrestler, target: RunnerTarget, held: boolean, special: boolean): WhipCatchAttempt | null {
    const slot = whipCatchSlot(target.run, held, special);
    const catcher = this.attack(actor, slot), move = this.attack(actor, slot + 1);
    if (!catcher || !move || move.master.id !== catcher.master.id + 2 || !isApprovedWhipThrow(move)) return null;
    const file = catcher.master.actorFile;
    const timing = this.options.timings.get(file);
    if (!timing || !this.clip(actor, file) || !this.options.ready(actor, target.target, move)) return null;
    return { file, timing, move, target, previous: null };
  }

  connectCatch(actor: Wrestler, attempt: WhipCatchAttempt, match: Match): boolean {
    const { target, run } = attempt.target, b = actor.body!, other = target.body!;
    if (!other.animation || runKind(target) !== run || b.loc.bits !== LOCATION.RING ||
      !runnerYawAllowed(run, b.yaw, other.yaw)) {
      attempt.previous = null;
      return false;
    }
    const current = { actor: b.joints, runner: other.joints };
    const previous = attempt.previous ?? current;
    attempt.previous = current;
    const timing = attempt.timing;
    if (!inHitWindow(actor.frame, timing.windowBegin, timing.windowEnd, timing.length) ||
      !sweptGrabContact(previous, current, b.yaw, other.run.direction)) return false;
    const { actorFile, receiverFile } = attempt.move.master;
    const actorClip = this.clip(actor, actorFile), receiverClip = this.clip(actor, receiverFile);
    if (!actorClip || !receiverClip) return false;
    const placement = this.options.placement(receiverFile);
    const entry = standingPairEntry(actor, target, actorClip, receiverClip, placement, this.options.geometry, 45);
    if (!entry) return false;
    const start = this.options.moves.prepare(actor, attempt.move, actor, target, match,
      STATE.WHIP_CATCH_ACTOR, STATE.WHIP_CATCH_RECEIVER, undefined, "whipCatch", null, undefined, placement, entry);
    start();
    this.options.clearRun(target);
    return true;
  }

  // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D4.
  perchApproach(actor: Wrestler, target: PerchTarget): PerchApproach | null {
    const b = actor.body!, other = target.target.body!;
    if (!this.livePerch(actor, target) || distance(b.pelvis, other.pelvis) > 110 ||
      Math.abs(angleDifference(bearing(delta(other.pelvis, b.pelvis)), b.yaw)) > 80) return null;
    const corner = this.options.geometry.corners[target.corner];
    const move = this.attack(actor, perchGrabSlot(other.yaw, bearing(corner) + 180));
    if (!move || !isApprovedPerchGrab(move) || !this.options.ready(actor, target.target, move)) return null;
    const entry = this.perchEntry(actor, target, move);
    if (!entry || distance(b.position, entry.position) > PERCH_STEP * PERCH_MAX_UPDATES ||
      !this.legalSnap(b.position, entry.position)) return null;
    return { target, move, position: entry.position, updates: 0 };
  }

  advancePerch(actor: Wrestler, approach: PerchApproach, match: Match): "moving" | "miss" | "paired" {
    const { target, move, position } = approach, b = actor.body!;
    if (!this.livePerch(actor, target) || approach.updates >= PERCH_MAX_UPDATES) return "miss";
    const remaining = distance(b.position, position);
    if (remaining <= PERCH_STEP + 1e-6) {
      const entry = this.perchEntry(actor, target, move);
      if (!entry || distance(b.position, entry.position) > PERCH_STEP + 1e-6 ||
        !this.legalSnap(b.position, entry.position)) return "miss";
      const start = this.options.moves.prepare(actor, move, actor, target.target, match,
        STATE.PERCH_GRAB_ACTOR, STATE.PERCH_GRAB_RECEIVER, undefined, "turnbuckle", null, undefined, undefined, entry);
      start().corner = target.corner;
      return "paired";
    }
    const x = b.position.x + (position.x - b.position.x) * PERCH_STEP / remaining;
    const z = b.position.z + (position.z - b.position.z) * PERCH_STEP / remaining;
    if (!this.legalSnap(b.position, { x, z })) return "miss";
    b.previousPosition = { ...b.position };
    b.previousYaw = b.yaw;
    Object.assign(b.position, { x, z });
    b.loc.touched = [];
    b.loc.updateSides(b.position, b.pelvis);
    approach.updates++;
    return "moving";
  }

  private livePerch(actor: Wrestler, { target, corner }: PerchTarget): boolean {
    return actor.body!.loc.bits === LOCATION.RING && Boolean(target.body?.available && target.body.animation &&
      !target.engagement && this.options.stablePerch(target) === corner && this.options.geometry.corners[corner]);
  }

  private perchEntry(actor: Wrestler, { target, corner }: PerchTarget, move: AttackMove): StandingPairEntry | null {
    const other = target.body!, geometry = this.options.geometry, point = geometry.corners[corner];
    if (perchGrabSlot(other.yaw, bearing(point) + 180) !== move.slot || distance(point, other.pelvis) > 30) return null;
    const actorClip = this.clip(actor, move.master.actorFile), receiverClip = this.clip(actor, move.master.receiverFile);
    if (!actorClip || !receiverClip) return null;
    const placement = this.options.placement(move.master.receiverFile), yaw = other.yaw - placement.yaw;
    const pelvis = other.pelvis, p = rotate(receiverClip.frames[0][0], other.yaw), t = rotate(placement.translation, yaw);
    const position = { x: pelvis.x - p.x - t.x, y: pelvis.y - p.y - t.y, z: pelvis.z - p.z - t.z };
    const first = worldPoint(actorClip.frames[0][0], position, yaw);
    // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D6.
    if (Math.abs(position.y - geometry.matHeight) > 3 || distance(first, point) < 43.8 || this.ropes.length !== 4 ||
      !this.insideRing(first) || !this.clearPerchArc(actorClip, position, yaw, false)) return null;
    const receiver = pairedReceiverTransform(position, yaw, placement);
    if (!this.clearPerchArc(receiverClip, receiver.position, receiver.yaw, true)) return null;
    return { position, yaw, anchored: true };
  }

  /** Check the approved throw's authored arc against this corner's actual ropes and posts. */
  private clearPerchArc(clip: AnimationClip, root: Vec3, yaw: number, receiver: boolean): boolean {
    // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D6. Approved arena scope: the standard ring with four default
    // ring posts, as in every bundled arena. An edited arena that changes the post collision misses.
    const posts = this.options.geometry.ringside?.posts;
    if (posts?.length !== 4 || posts.some(post => post.collision !== "post")) return false;
    // VPG design: WHIP-PERCH-POLISH-SPEC WP-D8. Only the torso joints are held to the ropes and posts (limbs
    // may reach over the ropes and onto the turnbuckle), and the post only below the B2 post top.
    const tolerance = receiver ? 4 : 0;
    for (const frame of clip.frames) {
      const torso = PERCH_TORSO_JOINTS.map(index => worldPoint(frame[index], root, yaw));
      if (!this.clearPosts(torso.filter(joint => joint.y < PERCH_POST_TOP))) return false;
      if (torso.some(joint => this.ropes.some(wall => joint.y <= wall.yMax && signedDistance(joint, wall) < -tolerance))) {
        return false;
      }
    }
    return this.insideRing(worldPoint(clip.frames.at(-1)![0], root, yaw));
  }

  private insideRing(point: Vec2): boolean {
    return this.ropes.every(wall => signedDistance(point, wall) >= 0);
  }

  private clearPosts(points: readonly Vec2[]): boolean {
    return clearPosts(this.options.geometry, points);
  }

  private legalSnap(from: Vec2, to: Vec2): boolean {
    return legalSnap(this.options.geometry, this.ropes, from, to);
  }

  private attack(actor: Wrestler, slot: number): AttackMove | null {
    return actor.moveset?.capabilities.has(slot) ? availableAttack(actor.moveset, slot, this.options.catalog) : null;
  }

  private clip(actor: Wrestler, file: number): AnimationClip | null {
    try { return this.options.clips.get(file); }
    catch (error) { this.options.missing(actor, file, error); return null; }
  }
}
