/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/collision.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Vec2, Vec3, Wall } from "./geometry";
import { unit } from "./geometry";

export interface WallSphere { center: Vec3; radius: number }
export const BODY_RADIUS = 33;

/** MOVEMENT §5.1: joint-bounds sphere; height is always base y + 10. */
export function wallSphere(base: Vec3, joints: readonly Vec3[], minimumRadius: number): WallSphere {
  if (!joints.length) throw new Error("Wall collision requires sampled joints");
  const xs = joints.map(j => j.x), zs = joints.map(j => j.z);
  const xMin = Math.min(...xs), xMax = Math.max(...xs), zMin = Math.min(...zs), zMax = Math.max(...zs);
  return {
    center: { x: (xMin + xMax) / 2, y: base.y + 10, z: (zMin + zMax) / 2 },
    radius: Math.max(minimumRadius, (xMax - xMin) / 2, (zMax - zMin) / 2),
  };
}

/** Push a sphere out of a vertical wall. Closed rings can use each face as a plane. */
export function wallPush(sphere: WallSphere, wall: Wall, span: "segment" | "plane" = "segment"): Vec2 | null {
  const { center: c, radius: r } = sphere;
  if (c.y + r < wall.yMin || c.y - r > wall.yMax) return null;
  const sx = wall.b.x - wall.a.x, sz = wall.b.z - wall.a.z;
  const size2 = sx * sx + sz * sz;
  if (!size2) throw new Error("A wall must have a nonzero horizontal span");
  const t = ((c.x - wall.a.x) * sx + (c.z - wall.a.z) * sz) / size2;
  const signed = (c.x - wall.a.x) * wall.normal.x + (c.z - wall.a.z) * wall.normal.z;
  if (span === "plane" || (t >= 0 && t <= 1)) {
    if (signed > r) return null;
    return { x: wall.normal.x * Math.max(0, r - signed), z: wall.normal.z * Math.max(0, r - signed) };
  }
  const end = t < 0 ? wall.a : wall.b;
  const dx = c.x - end.x, dz = c.z - end.z, d = Math.hypot(dx, dz);
  if (d > r) return null;
  const normal = d ? { x: dx / d, z: dz / d } : wall.normal;
  return { x: normal.x * (r - d), z: normal.z * (r - d) };
}

/** Floor walls are local faces. The back of the skirt or aisle must not push from across the arena. */
export function floorWallPush(sphere: WallSphere, wall: Wall, motion: Vec2): Vec2 | null {
  return approachesFloorFace(sphere, wall, motion) ? wallPush(sphere, wall) : null;
}

function approachesFloorFace(sphere: WallSphere, wall: Wall, motion: Vec2): boolean {
  const c = sphere.center, n = wall.normal;
  const signed = (c.x - wall.a.x) * n.x + (c.z - wall.a.z) * n.z;
  return signed >= 0 || signed >= motion.x * n.x + motion.z * n.z;
}

export interface PairBoundaryBody {
  readonly sphere: WallSphere;
  readonly motion: Vec2;
  readonly postRadius: number;
}

/** The two samples are in stable wrestler index order. The wall list is in ID order. */
export function solvePairBoundary(
  bodies: readonly [PairBoundaryBody, PairBoundaryBody], walls: readonly Wall[], floor: boolean, posts: readonly Vec2[], passes: 0 | 4 = 4,
): { delta: Vec2; remaining: number; contacts: readonly [Set<number>, Set<number>] } {
  const tolerance = 1e-8;
  const contacts = [new Set<number>(), new Set<number>()] as const;
  const wallFaces = floor ? walls.map(wall => bodies.map(body => approachesFloorFace(body.sphere, wall, body.motion))) : null;
  let delta = { x: 0, z: 0 };
  let best = delta, shortest = 0;

  function correction(index: number, member: 0 | 1, record: boolean): Vec2 | null {
    const { sphere, postRadius } = bodies[member];
    const center = { x: sphere.center.x + delta.x, y: sphere.center.y, z: sphere.center.z + delta.z };
    if (index < walls.length) {
      if (wallFaces && !wallFaces[index][member]) return null;
      const wall = walls[index], push = wallPush({ center, radius: sphere.radius }, wall);
      if (push && record) contacts[member].add(wall.id);
      return push;
    }
    const post = posts[index - walls.length], radius = Math.max(sphere.radius, postRadius);
    const offset = { x: center.x - post.x, z: center.z - post.z }, gap = Math.hypot(offset.x, offset.z);
    if (gap >= radius) return null;
    const away = unit(gap ? offset : post.x || post.z ? post : { x: 1, z: 0 });
    return { x: away.x * (radius - gap), z: away.z * (radius - gap) };
  }

  const count = walls.length + posts.length;
  const magnitude = (push: Vec2 | null) => push ? Math.hypot(push.x, push.z) : 0;
  function remainingPenetration(record = false): number {
    let remaining = 0;
    for (let i = 0; i < count; i++) {
      remaining += magnitude(correction(i, 0, record)) + magnitude(correction(i, 1, record));
    }
    return remaining;
  }

  let remaining = remainingPenetration(true);
  for (let pass = 0; pass < passes && remaining > tolerance; pass++) {
    let moved = false;
    for (let i = 0; i < count && remaining > tolerance; i++) {
      const first = correction(i, 0, true), second = correction(i, 1, true);
      const firstDepth = magnitude(first), secondDepth = magnitude(second);
      if (Math.max(firstDepth, secondDepth) <= tolerance) continue;
      const push = firstDepth >= secondDepth ? first! : second!;
      delta = { x: delta.x + push.x, z: delta.z + push.z };
      moved = true;
      const score = remainingPenetration(), travel = Math.hypot(delta.x, delta.z);
      if (score < remaining - tolerance || (Math.abs(score - remaining) <= tolerance && travel < shortest - tolerance)) {
        best = delta;
        shortest = travel;
        remaining = score;
      }
    }
    if (!moved) break;
  }

  delta = best;
  if (shortest > 0) remainingPenetration(true);
  return { delta, remaining: remaining <= tolerance ? 0 : remaining, contacts };
}

/** MOVEMENT §5.2: each player's turn applies its own share of body push-out. */
export function bodyPush(center: Vec2, others: readonly { center: Vec2; radius: number; tieDirection: -1 | 1 }[], divisor: number): Vec2 {
  let x = 0, z = 0;
  for (const other of others) {
    const dx = center.x - other.center.x, dz = center.z - other.center.z;
    const d = Math.hypot(dx, dz), overlap = BODY_RADIUS + other.radius - d;
    if (overlap <= 0) continue;
    // UNVERIFIED: MOVEMENT §5.2: exact-coincidence direction is untraced.
    // Approved VPG stand-in: lower player index moves west; higher moves east.
    x += (d ? dx / d : other.tieDirection) * overlap / divisor;
    z += (d ? dz / d : 0) * overlap / divisor;
  }
  const total = Math.hypot(x, z);
  if (total >= 15) { x *= 7.5 / total; z *= 7.5 / total; }
  return { x, z };
}
