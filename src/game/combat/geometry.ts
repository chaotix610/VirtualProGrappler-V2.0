/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/geometry.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
/** Game units and world axes: +y up, +z north; yaw 0 faces north. */
export interface Vec2 { x: number; z: number }
export interface Vec3 extends Vec2 { y: number }
export type SurfaceCollision = "ropes" | "turnbuckle" | "fixture" | "brick" | "post";
export type SolidCollision = Extract<SurfaceCollision, "fixture" | "brick">;
// UNVERIFIED: APRON-AND-POST22-DECISIONS PC-D5. VPG collision value for ring posts only.
export type PostCollision = SolidCollision | "post";
export interface RingCorner extends Vec3 { readonly collision: "turnbuckle" }
export interface RingPost extends Vec2 { readonly collision: PostCollision }
export interface Wall {
  readonly id: number;
  readonly side: number;
  readonly a: Vec2;
  readonly b: Vec2;
  /** Unit normal pointing into the walkable area. */
  readonly normal: Vec2;
  readonly yMin: number;
  readonly yMax: number;
  readonly location: number;
  readonly type: number;
  readonly flags: number;
  readonly collision: Exclude<SurfaceCollision, "turnbuckle" | "post">;
}
export interface RingGeometry {
  readonly corners: readonly RingCorner[];
  readonly walls: readonly Wall[];
  readonly matHeight: number;
  readonly ringside?: RingsideGeometry;
}
export interface RingsideGeometry {
  readonly walls: readonly Wall[];
  readonly posts: readonly RingPost[];
  readonly apron: {
    readonly radial: number;
    readonly limit: number;
    readonly stepTrigger: number;
  };
}

export const DEGREES = Math.PI / 180;
export function length(v: Vec2): number { return Math.hypot(v.x, v.z); }
export function distance(a: Vec2, b: Vec2): number { return Math.hypot(a.x - b.x, a.z - b.z); }
export function unit(v: Vec2): Vec2 {
  const size = length(v);
  return size ? { x: v.x / size, z: v.z / size } : { x: 0, z: 0 };
}
export function bearing(v: Vec2): number { return Math.atan2(v.x, v.z) / DEGREES; }
export function heading(yaw: number): Vec2 { return { x: Math.sin(yaw * DEGREES), z: Math.cos(yaw * DEGREES) }; }
export function angleDifference(target: number, current: number): number {
  return ((target - current + 180) % 360 + 360) % 360 - 180;
}
export function turnToward(current: number, target: number, limit: number): number {
  return current + Math.max(-limit, Math.min(limit, angleDifference(target, current)));
}
export function rotate(v: Vec3, yaw: number): Vec3 {
  const h = heading(yaw);
  return { x: v.x * h.z + v.z * h.x, y: v.y, z: v.z * h.z - v.x * h.x };
}

/** MOVEMENT §2.3: sector numbers north/east/south/west. Centre ties use north. */
export function sideOf(point: Vec2): number {
  if (Math.abs(point.z) >= Math.abs(point.x)) return point.z >= 0 ? 0 : 2;
  return point.x >= 0 ? 1 : 3;
}

/** Reachable approach point; physical corner coordinates remain unchanged. */
export function cornerApproach(corner: Vec2, clearance: number): Vec2 {
  return { x: corner.x - Math.sign(corner.x) * clearance, z: corner.z - Math.sign(corner.z) * clearance };
}
