import { MAT_ROLL_PLANS, type MatRollPlan } from "../../data/combat/matRoll";
import { BODY_RADIUS, wallPush } from "./collision";
import { distance, rotate, unit, type RingGeometry, type Vec2 } from "./geometry";
import { LOCATION } from "./location";
import { dpadDirection } from "./locomotion";
import type { Match } from "./Match";
import type { Wrestler } from "./Wrestler";

function dot(a: Vec2, b: Vec2): number { return a.x * b.x + a.z * b.z; }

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

/** ROLLAWAY-153-SPEC RA-D9. Check endpoint wall clearance and the pelvis travel corridor. */
export function matRollFits(w: Wrestler, match: Match, plan: MatRollPlan, geometry: RingGeometry): boolean {
  const body = w.body;
  if (!body || (body.loc.bits !== LOCATION.RING && body.loc.bits !== LOCATION.FLOOR)) return false;
  const onFloor = body.loc.bits === LOCATION.FLOOR;
  const walls = onFloor ? geometry.ringside?.walls ?? [] : geometry.walls.filter(wall => wall.location & body.loc.bits);
  const start = body.pelvis;
  const travel = rotate({ x: plan.travel.x, y: 0, z: plan.travel.z }, body.yaw);
  const end = { x: start.x + travel.x, y: 20, z: start.z + travel.z };
  if (walls.some(wall => dot(travel, wall.normal) < 0 && wallPush({ center: end, radius: plan.lead }, wall))) return false;

  const travelSquared = dot(travel, travel);
  const corridorDistance = (point: Vec2) => {
    const offset = { x: point.x - start.x, z: point.z - start.z };
    const t = Math.max(0, Math.min(1, dot(offset, travel) / travelSquared));
    return distance(offset, { x: t * travel.x, z: t * travel.z });
  };
  if (onFloor && geometry.ringside?.posts.some(post => corridorDistance(post) < plan.lead)) return false;
  return !match.wrestlers.some(other => other !== w && other.body?.available && other.body.loc.bits === body.loc.bits
    && corridorDistance(other.body.pelvis) < 2 * BODY_RADIUS);
}

/** ROLLAWAY-153-SPEC RA-D2/D4/D10/D11. Called at the existing get-up opportunity. */
export function selectMatRoll(w: Wrestler, match: Match, geometry: RingGeometry): MatRollPlan | null {
  const surface = w.body?.loc.bits;
  if (w.engagement || (surface !== LOCATION.RING && surface !== LOCATION.FLOOR)) return null;
  const side = matRollSide(w, match);
  if (!side) return null;
  const { sitting, faceDown } = w.posture;
  const posture = sitting ? (faceDown ? "allFours" : "sitting") : (faceDown ? "faceDown" : "faceUp");
  return MAT_ROLL_PLANS.find(plan => plan.posture === posture && plan.side === side && matRollFits(w, match, plan, geometry)) ?? null;
}
