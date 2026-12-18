import { MAT_ROLL_OUT_BANDS, MAT_ROLL_OUT_PLANS, MAT_ROLL_PLANS, type MatRollPlan } from "../../data/combat/matRoll";
import { BODY_RADIUS, floorWallPush, wallPush } from "./collision";
import { distance, rotate, unit, type RingGeometry, type Vec2, type Wall } from "./geometry";
import { LOCATION } from "./location";
import { dpadDirection } from "./locomotion";
import type { Match } from "./Match";
import type { RecoverySequence } from "./recovery";
import type { Wrestler } from "./Wrestler";

const BOUNDARY_EPS = 1e-6;
// VPG design: ROLLAWAY-153-SPEC RA-D8. Roll-out must travel outward under the obstructing rope rather than parallel to it.
const MIN_ROLL_OUT_ALIGNMENT = Math.cos(30 * Math.PI / 180);
// Unit tangent along each ring side oriented toward its stepped corner (c0 for sides 0/1, c2 for sides 2/3).
const STEPPED_TANGENT: readonly Vec2[] = Object.freeze([
  Object.freeze({ x: 1, z: 0 }),
  Object.freeze({ x: 0, z: 1 }),
  Object.freeze({ x: -1, z: 0 }),
  Object.freeze({ x: 0, z: -1 }),
]);

function dot(a: Vec2, b: Vec2): number { return a.x * b.x + a.z * b.z; }

function corridorDistance(start: Vec2, travel: Vec2, point: Vec2): number {
  const travelSquared = dot(travel, travel);
  const offset = { x: point.x - start.x, z: point.z - start.z };
  const t = travelSquared ? Math.max(0, Math.min(1, dot(offset, travel) / travelSquared)) : 0;
  return distance(offset, { x: t * travel.x, z: t * travel.z });
}

interface InSurfaceAssessment {
  readonly valid: boolean;
  readonly obstructingWalls: readonly Wall[];
  readonly postBlocked: boolean;
  readonly opponentBlocked: boolean;
}

function assessInSurfaceFit(w: Wrestler, match: Match, plan: MatRollPlan, geometry: RingGeometry): InSurfaceAssessment {
  const body = w.body;
  if (!body || (body.loc.bits !== LOCATION.RING && body.loc.bits !== LOCATION.FLOOR)) {
    return { valid: false, obstructingWalls: [], postBlocked: false, opponentBlocked: false };
  }
  const onFloor = body.loc.bits === LOCATION.FLOOR;
  const walls = onFloor ? geometry.ringside?.walls ?? [] : geometry.walls.filter(wall => wall.location & body.loc.bits);
  const start = body.pelvis;
  const travel = rotate({ x: plan.travel.x, y: 0, z: plan.travel.z }, body.yaw);
  const end = { x: start.x + travel.x, y: 20, z: start.z + travel.z };
  const obstructingWalls = walls.filter(wall => dot(travel, wall.normal) < 0 && wallPush({ center: end, radius: plan.lead }, wall));
  const postBlocked = onFloor && Boolean(geometry.ringside?.posts.some(post => corridorDistance(start, travel, post) < plan.lead));
  const opponentBlocked = match.wrestlers.some(other => other !== w && other.body?.available
    && other.body.loc.bits === body.loc.bits && corridorDistance(start, travel, other.body.pelvis) < 2 * BODY_RADIUS);
  return { valid: true, obstructingWalls, postBlocked, opponentBlocked };
}

function isSkirtWall(wall: Wall): boolean {
  return wall.side >= 0 && wall.type === 0x10;
}

/** ROLLAWAY-153-SPEC RA-D8. Validate Stage B roll-out depth, stepped-corner band, and floor landing clearance. */
function rollOutFitsWall(w: Wrestler, match: Match, plan: MatRollPlan, ropeWall: Wall, geometry: RingGeometry): boolean {
  const body = w.body;
  if (!body || body.loc.bits !== LOCATION.RING || ropeWall.collision !== "ropes") return false;
  if (plan.posture !== "faceDown" && plan.posture !== "faceUp") return false;
  const tangent = STEPPED_TANGENT[ropeWall.side];
  if (!tangent) return false;

  const start = body.pelvis;
  const travel = rotate({ x: plan.travel.x, y: 0, z: plan.travel.z }, body.yaw);
  const outward = { x: -ropeWall.normal.x, z: -ropeWall.normal.z };
  if (dot(unit(travel), outward) < MIN_ROLL_OUT_ALIGNMENT) return false;

  const band = MAT_ROLL_OUT_BANDS[plan.posture];
  const depth = dot({ x: start.x - ropeWall.a.x, z: start.z - ropeWall.a.z }, ropeWall.normal);
  if (depth < band.depthMin - BOUNDARY_EPS || depth > band.depthMax + BOUNDARY_EPS) return false;

  const mid = { x: (ropeWall.a.x + ropeWall.b.x) / 2, z: (ropeWall.a.z + ropeWall.b.z) / 2 };
  const along = dot({ x: start.x - mid.x, z: start.z - mid.z }, tangent);
  if (along < band.alongMin - BOUNDARY_EPS || along > band.alongMax + BOUNDARY_EPS) return false;

  const landing = { x: start.x + travel.x, y: 20, z: start.z + travel.z };
  const dropPoint = { x: start.x + travel.x * 0.75, y: 20, z: start.z + travel.z * 0.75 };
  const floorWalls = geometry.ringside?.walls ?? [];
  for (const wall of floorWalls) {
    if (isSkirtWall(wall)) {
      if (wall.side === ropeWall.side && dot({ x: landing.x - wall.a.x, z: landing.z - wall.a.z }, wall.normal) <= 0) {
        return false;
      }
      continue;
    }
    if (floorWallPush({ center: landing, radius: plan.lead }, wall, travel)
      || floorWallPush({ center: dropPoint, radius: plan.lead }, wall, travel)) {
      return false;
    }
  }
  if (geometry.ringside?.posts.some(post => corridorDistance(start, travel, post) < plan.lead)) return false;

  const transitSurfaces = LOCATION.RING | LOCATION.APRON | LOCATION.FLOOR;
  return !match.wrestlers.some(other => other !== w && other.body?.available
    && (other.body.loc.bits & transitSurfaces) !== 0
    && corridorDistance(start, travel, other.body.pelvis) < 2 * BODY_RADIUS);
}

function withIgnoredWall(plan: MatRollPlan, wallId: number): MatRollPlan {
  const [entry, rollOut, ...rest] = plan.phases;
  const phases: RecoverySequence = Object.freeze([
    Object.freeze({ ...entry, ignoreWallId: wallId }),
    Object.freeze({ ...rollOut, ignoreWallId: wallId }),
    ...rest,
  ]);
  return Object.freeze({ ...plan, phases });
}

/** ROLLAWAY-153-SPEC RA-D3. Along-body input rolls away from the opponent. */
export function matRollSide(w: Wrestler, match: Match): -1 | 1 | 0 {
  const body = w.body;
  const direction = dpadDirection(w.pad.down);
  if (!body || (!direction.x && !direction.z)) return 0;
  const lateral = rotate({ x: 1, y: 0, z: 0 }, body.yaw);
  const projection = dot(unit(direction), lateral);
  if (projection <= -0.5) return -1;
  if (projection >= 0.5) return 1;

  const pelvis = body.pelvis;
  const focus = body.focus;
  const opponent = focus !== w && focus?.body?.available ? focus : match.wrestlers
    .filter(other => other !== w && other.body?.available && other.body.loc.bits === body.loc.bits)
    .sort((a, b) => distance(a.body!.pelvis, pelvis) - distance(b.body!.pelvis, pelvis) || a.index - b.index)[0];
  if (!opponent?.body) return 0;
  const target = opponent.body.pelvis;
  const offset = dot({ x: target.x - pelvis.x, z: target.z - pelvis.z }, lateral);
  if (Math.abs(offset) < 1e-9) return 0;
  return offset > 0 ? -1 : 1;
}

function obstructingRollOutWall(w: Wrestler, fullFit: InSurfaceAssessment, rollOut: MatRollPlan, geometry: RingGeometry): Wall | null {
  const body = w.body;
  if (!body || body.loc.bits !== LOCATION.RING) return null;
  if (!fullFit.valid || fullFit.opponentBlocked || fullFit.obstructingWalls.length === 0) return null;
  if (!fullFit.obstructingWalls.every(wall => wall.collision === "ropes")) return null;
  const travel = rotate({ x: rollOut.travel.x, y: 0, z: rollOut.travel.z }, body.yaw);
  const end = { x: body.pelvis.x + travel.x, y: 20, z: body.pelvis.z + travel.z };
  const ringWalls = geometry.walls.filter(wall => wall.location & LOCATION.RING);
  const crossed = ringWalls.filter(wall => dot(travel, wall.normal) < 0 && wallPush({ center: end, radius: rollOut.lead }, wall));
  if (crossed.length !== 1 || crossed[0].collision !== "ropes") return null;
  return fullFit.obstructingWalls.some(wall => wall.id === crossed[0].id) ? crossed[0] : null;
}

/** ROLLAWAY-153-SPEC RA-D8/RA-D9. Check endpoint wall clearance, pelvis corridor, or Stage B roll-out fit. */
export function matRollFits(w: Wrestler, match: Match, plan: MatRollPlan, geometry: RingGeometry): boolean {
  if (plan.kind === "rollOut") {
    const full = MAT_ROLL_PLANS.find(candidate => candidate.posture === plan.posture && candidate.side === plan.side && candidate.kind === "full");
    if (!full || w.body?.loc.bits !== LOCATION.RING) return false;
    const fit = assessInSurfaceFit(w, match, full, geometry);
    const ropeWall = obstructingRollOutWall(w, fit, plan, geometry);
    return ropeWall !== null && rollOutFitsWall(w, match, plan, ropeWall, geometry);
  }
  const fit = assessInSurfaceFit(w, match, plan, geometry);
  return fit.valid && fit.obstructingWalls.length === 0 && !fit.postBlocked && !fit.opponentBlocked;
}

/** ROLLAWAY-153-SPEC RA-D2/D4/D8/D10/D11. Called at the existing get-up opportunity. */
export function selectMatRoll(w: Wrestler, match: Match, geometry: RingGeometry): MatRollPlan | null {
  const surface = w.body?.loc.bits;
  if (w.engagement || (surface !== LOCATION.RING && surface !== LOCATION.FLOOR)) return null;
  const side = matRollSide(w, match);
  if (!side) return null;
  const { sitting, faceDown } = w.posture;
  const posture = sitting ? (faceDown ? "allFours" : "sitting") : (faceDown ? "faceDown" : "faceUp");
  const candidates = MAT_ROLL_PLANS.filter(plan => plan.posture === posture && plan.side === side);
  const full = candidates.find(plan => plan.kind === "full");
  if (full) {
    const fit = assessInSurfaceFit(w, match, full, geometry);
    if (fit.valid && fit.obstructingWalls.length === 0 && !fit.postBlocked && !fit.opponentBlocked) return full;
    if (surface === LOCATION.RING) {
      const rollOut = MAT_ROLL_OUT_PLANS.find(plan => plan.posture === posture && plan.side === side);
      const ropeWall = rollOut ? obstructingRollOutWall(w, fit, rollOut, geometry) : null;
      if (rollOut && ropeWall && rollOutFitsWall(w, match, rollOut, ropeWall, geometry)) {
        return withIgnoredWall(rollOut, ropeWall.id);
      }
    }
  }
  return candidates.find(plan => plan.kind === "half" && matRollFits(w, match, plan, geometry)) ?? null;
}
