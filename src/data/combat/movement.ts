/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/movement.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import movementText from "#data/reference/no-mercy/nm-movement.csv?raw";
import geometryText from "#data/reference/no-mercy/nm-ring-geometry.csv?raw";
import { unit } from "@/game/combat/geometry";
import type { PostCollision, RingGeometry, SolidCollision, Vec2, Wall } from "@/game/combat/geometry";
import type { MovementData } from "@/game/combat/locomotion";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { csvNumber, researchCsv } from "./researchCsv";

const rows = researchCsv(movementText);
function value(category: string, item: string, condition?: string): number {
  const matches = rows.filter(row => row.category === category && row.item === item && (condition === undefined || row.condition === condition));
  if (matches.length !== 1) throw new Error(`Expected one movement row for ${category}/${item}/${condition ?? "*"}`);
  return csvNumber(matches[0], "value_units");
}

export const movementData: MovementData = Object.freeze({
  toward: Object.freeze([0, 1, 2, 3].map(level => value("walk", "walk toward opponent", `level ${level}`))),
  away: Object.freeze([0, 1, 2, 3].map(level => value("walk", "walk away from opponent", `level ${level}`))),
  run: Object.freeze([0, 1, 2, 3].map(level => value("run", "run speed", `level ${level}`))),
  turnLimit: value("facing", "auto-face in state 1"),
  reboundIn: value("run", "rebound in"), reboundOut: value("run", "rebound out"),
  reboundAngle: value("run", "rope rebound angle window"),
  ropeStartTurn: value("run", "turn round at the ropes"),
  runnerCollisionDistance: value("run", "runner collision distance"),
  apronWalk: value("walk", "apron walk"),
  // The spec uses these rounded game-unit thresholds (MOVEMENT §2.4).
  cornerRadii: Object.freeze([43.8, 56.6, 73.5, 127.3]),
});

const geometry = researchCsv(geometryText);
function feature(name: string) {
  const row = geometry.find(row => row.feature.startsWith(name));
  if (!row) throw new Error(`Missing ring geometry for ${name}`);
  return row;
}
const normals = [{ x: 0, z: -1 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 1, z: 0 }];
const walls: Wall[] = normals.map((normal, side) => {
  const row = geometry.find(row => row.feature.startsWith(`ropes, side ${side} `));
  if (!row) throw new Error(`Missing rope geometry for side ${side}`);
  const type = /^0x[\da-f]+/i.exec(row['wall_type_+38']);
  if (!type) throw new Error(`Missing rope type for side ${side}`);
  return Object.freeze({
    id: side, side, location: LOCATION.RING, collision: "ropes",
    a: Object.freeze({ x: csvNumber(row, "x_min"), z: csvNumber(row, "z_min") }),
    b: Object.freeze({ x: csvNumber(row, "x_max"), z: csvNumber(row, "z_max") }),
    normal: Object.freeze(normal), yMin: csvNumber(row, "y_min"), yMax: csvNumber(row, "y_max"),
    type: Number(type[0]), flags: csvNumber(row, "flags_+40"),
  });
});

type WallPiece = "skirt" | "steps" | "barricade" | "announceTable";
export type ArenaCollisionOverrides = Readonly<Partial<Record<WallPiece, SolidCollision>> & { posts?: PostCollision }>;
const floorWalls: Wall[] = [];
const wallPieces: WallPiece[] = [];
function floorWall(piece: WallPiece, a: Vec2, b: Vec2, normal: Vec2, band: readonly [number, number],
  type: number, flags: number, side = -1): void {
  wallPieces.push(piece);
  floorWalls.push(Object.freeze({
    id: walls.length + floorWalls.length, side, location: LOCATION.FLOOR, collision: "fixture", a: Object.freeze(a), b: Object.freeze(b),
    normal: Object.freeze(normal), yMin: band[0], yMax: band[1], type, flags,
  }));
}
function bounds(name: string) {
  const row = feature(name);
  return { xMin: csvNumber(row, "x_min"), xMax: csvNumber(row, "x_max"),
    zMin: csvNumber(row, "z_min"), zMax: csvNumber(row, "z_max"),
    band: [csvNumber(row, "y_min"), csvNumber(row, "y_max")] as const };
}
const skirtRow = feature("ring skirt, middle");
const skirt = bounds("ring skirt, middle");
const skirtFlags = csvNumber(skirtRow, "flags_+40");
const skirtRadius = skirt.zMax, skirtSpan = skirt.xMax;
// The CSV gives no coordinates for the skirt's separate corner pieces.
normals.forEach((inward, side) => {
  const outward = { x: -inward.x, z: -inward.z };
  const end = (along: number) => ({
    x: outward.x * skirtRadius + outward.z * along,
    z: outward.z * skirtRadius - outward.x * along,
  });
  floorWall("skirt", end(-skirtSpan), end(skirtSpan), outward, skirt.band, 0x10, skirtFlags, side);
});
const post = feature("ring posts");
const posts = [1, -1].flatMap(x => [1, -1].map(z =>
  Object.freeze({ x: x * csvNumber(post, "x_max"), z: z * csvNumber(post, "z_max"), collision: "post" as const })));

// Steps have an XZ outline and a climbable face in the CSV. Increment 1 treats
// them as planar obstacles while their heights and the climb playback are open.
const stepOutline = [{ x: 219, z: 280 }, { x: 315, z: 378 }, { x: 378, z: 315 }, { x: 280, z: 219 }];
for (const mirror of [1, -1]) {
  const points = stepOutline.map(p => ({ x: p.x * mirror, z: p.z * mirror }));
  points.slice(0, 3).forEach((a, i) => {
    const b = points[i + 1];
    floorWall("steps", a, b, unit({ x: a.z - b.z, z: b.x - a.x }), [-Infinity, Infinity], 0, i === 1 ? 0x28 : 0x21);
  });
}

const barrier = bounds("barricade, sides"), entrance = bounds("barricade, entrance side");
const aisle = bounds("entrance aisle"), far = bounds("barricade, far side"), table = bounds("announce-table box");
const barricadeFlags = csvNumber(feature("barricade, sides"), "flags_+40");
const tableFlags = Number(feature("announce-table box")["flags_+40"].split(" ")[0]);
for (const sign of [-1, 1]) {
  const p = (x: number, z: number) => ({ x: sign * x, z });
  const sideWall = (a: Vec2, b: Vec2, normal: Vec2, band: readonly [number, number]) =>
    floorWall("barricade", a, b, normal, band, 8, barricadeFlags);
  sideWall(p(barrier.xMax, barrier.zMin), p(barrier.xMax, barrier.zMax), p(-1, 0), barrier.band);
  sideWall(p(barrier.xMax, barrier.zMax), p(entrance.xMax, entrance.zMax), p(-Math.SQRT1_2, -Math.SQRT1_2), entrance.band);
  sideWall(p(entrance.xMax, entrance.zMax), p(aisle.xMax, aisle.zMin), p(0, -1), entrance.band);
  sideWall(p(aisle.xMax, aisle.zMin), p(aisle.xMax, aisle.zMax), p(-1, 0), aisle.band);
  sideWall(p(barrier.xMax, barrier.zMin), p(far.xMax, far.zMin), p(-Math.SQRT1_2, Math.SQRT1_2), far.band);
  sideWall(p(far.xMax, far.zMin), p(table.xMax, table.zMin), p(0, 1), far.band);
  floorWall("announceTable", p(table.xMax, table.zMin), p(table.xMax, table.zMax), p(1, 0), table.band, 8, tableFlags);
}
floorWall("barricade", { x: aisle.xMin, z: aisle.zMax }, { x: aisle.xMax, z: aisle.zMax }, { x: 0, z: -1 }, aisle.band, 8, 0x200);
floorWall("announceTable", { x: table.xMin, z: table.zMax }, { x: table.xMax, z: table.zMax }, { x: 0, z: 1 }, table.band, 8, tableFlags);

const apron = bounds("apron box");
const ringside = Object.freeze({
  walls: Object.freeze(floorWalls), posts: Object.freeze(posts),
  apron: Object.freeze({ radial: (apron.zMin + apron.zMax) / 2, limit: apron.xMax - 30, stepTrigger: 175 }),
});
export const ringGeometry: RingGeometry = Object.freeze({
  matHeight: MAT_HEIGHT,
  corners: Object.freeze([0, 1, 2, 3].map(corner => {
    const row = geometry.find(row => row.feature === `corner c${corner}`);
    if (!row) throw new Error(`Missing corner c${corner}`);
    return Object.freeze({ x: csvNumber(row, "x_min"), y: csvNumber(row, "y_min"), z: csvNumber(row, "z_min"), collision: "turnbuckle" as const });
  })),
  walls: Object.freeze(walls),
  ringside,
});

/** Saved arena overrides travel through the same geometry boundary as the built-in surfaces. */
export function ringGeometryForArena(overrides?: ArenaCollisionOverrides): RingGeometry {
  if (!overrides) return ringGeometry;
  return Object.freeze({
    ...ringGeometry,
    ringside: Object.freeze({
      ...ringside,
      walls: Object.freeze(ringside.walls.map((wall, i) => Object.freeze({ ...wall, collision: overrides[wallPieces[i]] ?? wall.collision }))),
      posts: Object.freeze(ringside.posts.map(post => Object.freeze({ ...post, collision: overrides.posts ?? post.collision }))),
    }),
  });
}
