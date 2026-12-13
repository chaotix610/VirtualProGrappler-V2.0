/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/strikeGeometry.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Vec3 } from "./geometry";
import { angleDifference, bearing, distance } from "./geometry";
import { inTransition } from "./transitions";
import type { Wrestler } from "./Wrestler";

// UNVERIFIED: MOVE-SYSTEM §10.1: approved initial subset; two source exclusions are unnamed.
export const INITIAL_STRIKE_TARGET_STATES: ReadonlySet<number>=new Set([1,2,3,4,5,7,9,23,24,27,28,34,35,36,37,45,53,76,77]);

export function strikeCandidates(attacker: Wrestler, wrestlers: readonly Wrestler[],linkedTarget:Wrestler|null=null): readonly Wrestler[] {
  if(!attacker.body)throw new Error("Strike candidates require an attacker body");
  const body=attacker.body;
  return wrestlers.filter(target=>target!==attacker && target.body?.available && !target.engagement && !inTransition(target)
    // MOVE-SYSTEM §6.4: a linked strike can hit its former paired receiver's standing stun.
    && (INITIAL_STRIKE_TARGET_STATES.has(target.state) || target===linkedTarget && [50,51].includes(target.state)) && (target.state===9 || !target.posture.lying)
    && (!(body.loc.bits&1) || Boolean(target.body.loc.bits&1))
    && distance(body.pelvis,target.body.pelvis)<=460).sort((a,b)=>a.index-b.index);
}

export function runningAt(runner:Wrestler,target:Wrestler):boolean {
  if(!runner.body || !target.body || ![3,4].includes(runner.state))return false;
  const from=runner.body.pelvis,to=target.body.pelvis,direction=runner.body.run.direction;
  // UNVERIFIED: HFSM-BLUEPRINT §6.1: approved approaching half-plane (<90°).
  return direction.x*(to.x-from.x)+direction.z*(to.z-from.z)>0;
}

/** MOVE-SYSTEM §10.1: radii come from model bone bounds, never body radius 33. */
export function jointHitRadius(joint: number, horizontalExtent: number): number {
  if (!Number.isInteger(joint) || joint < 1 || joint > 19 || !Number.isFinite(horizontalExtent) || horizontalExtent < 0) throw new RangeError("Invalid bone bounds");
  const k = joint === 1 ? 2.6 : [2,5,15].includes(joint) ? 1.5 : joint === 3 ? 1.25 : joint === 4 ? 1 : [11,16].includes(joint) ? 3 : 2;
  return 0.5 * k * horizontalExtent;
}

export function inHitWindow(frame: number, begin: number, end: number, length: number, type = 1): boolean {
  const normalized=(value:number)=>value===255?length:value===0?1:value;
  return type === 24 || frame >= normalized(begin) && frame <= normalized(end);
}

export function jointStrikeConnects(
  points: readonly number[], attacker: readonly Vec3[], attackerRadii: readonly number[],
  target: readonly Vec3[], targetRadii: readonly number[],
): boolean {
  for (const pose of [attacker, target]) if (pose.length !== 19 || pose.some(p => ![p.x,p.y,p.z].every(Number.isFinite))) throw new Error("Hit tests require nineteen finite world joints");
  for (const radii of [attackerRadii, targetRadii]) if (radii.length !== 19 || radii.some(r => !Number.isFinite(r) || r < 0)) throw new Error("Hit tests require nineteen model radii");
  const floor = Math.min(...target.map(p => p.y));
  for (const joint of points) {
    if (!Number.isInteger(joint) || joint < 1 || joint > 19) throw new RangeError("Invalid strike joint");
    const point = attacker[joint - 1];
    if (point.y < floor || point.y > floor + 180) continue;
    for (const t of [1,5]) if (distance(point, target[t - 1]) <= attackerRadii[joint - 1] + targetRadii[t - 1]) return true;
  }
  return false;
}

/** MOVE-SYSTEM §10.1: dive hit types read the first byte as a joint-list selector. */
export function diveStrikePoints(list: number): readonly number[] {
  if (list === 1) return [1, 2, 7, 14];
  if (list === 2) return [2, 1, 3];
  if (list === 3) return [3, 2, 5];
  if (list === 4 || list === 5) return [5, 3];
  if (list >= 6 && list <= 8) return [8, 6, 7];
  if (list >= 9 && list <= 12) return [9, 11, 12];
  if (list >= 13 && list <= 15) return [15, 13, 14];
  if (list >= 16 && list <= 19) return [17, 16, 19];
  if (list === 20) return [9, 11, 12, 17, 16, 19];
  if (list === 21) return [8, 6, 7, 15, 13, 14];
  return [];
}

/** MOVE-SYSTEM §10.2: circular mean, so 179° and -179° average to 180°. */
export function strikeDirection(yaw: number, attacker: Vec3, target: Vec3, reverse = false): number {
  const aim = bearing({x:target.x-attacker.x,z:target.z-attacker.z});
  return yaw + angleDifference(aim, yaw) / 2 + (reverse ? 180 : 0);
}
export function hitFromBehind(targetYaw: number, direction: number): boolean {
  return Math.abs(angleDifference(targetYaw, direction)) <= 90;
}
