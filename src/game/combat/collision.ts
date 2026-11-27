/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/collision.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Vec2, Vec3, Wall } from "./geometry";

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

/** Push a sphere out of one vertical wall, including its finite endpoints. */
export function wallPush(sphere: WallSphere, wall: Wall): Vec2 | null {
  const { center: c, radius: r } = sphere;
  if (c.y + r < wall.yMin || c.y - r > wall.yMax) return null;
  const sx = wall.b.x - wall.a.x, sz = wall.b.z - wall.a.z;
  const size2 = sx * sx + sz * sz;
  if (!size2) throw new Error("A wall must have a nonzero horizontal span");
  const t = ((c.x - wall.a.x) * sx + (c.z - wall.a.z) * sz) / size2;
  const signed = (c.x - wall.a.x) * wall.normal.x + (c.z - wall.a.z) * wall.normal.z;
  if (t >= 0 && t <= 1) {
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
  const c = sphere.center, n = wall.normal;
  const signed = (c.x - wall.a.x) * n.x + (c.z - wall.a.z) * n.z;
  if (signed < 0 && signed < motion.x * n.x + motion.z * n.z) return null;
  return wallPush(sphere, wall);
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
