/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/movement.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import movementText from "#data/reference/no-mercy/nm-movement.csv?raw";
import geometryText from "#data/reference/no-mercy/nm-ring-geometry.csv?raw";
import type { RingGeometry, Wall } from "@/game/combat/geometry";
import type { MovementData } from "@/game/combat/locomotion";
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
  // The spec uses these rounded game-unit thresholds (MOVEMENT §2.4).
  cornerRadii: Object.freeze([43.8, 56.6, 73.5, 127.3]),
});

const geometry = researchCsv(geometryText);
const normals = [{ x: 0, z: -1 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 1, z: 0 }];
const walls: Wall[] = normals.map((normal, side) => {
  const row = geometry.find(row => row.feature.startsWith(`ropes, side ${side} `));
  if (!row) throw new Error(`Missing rope geometry for side ${side}`);
  const type = /^0x[\da-f]+/i.exec(row['wall_type_+38']);
  if (!type) throw new Error(`Missing rope type for side ${side}`);
  return Object.freeze({
    id: side, side, location: 1,
    a: Object.freeze({ x: csvNumber(row, "x_min"), z: csvNumber(row, "z_min") }),
    b: Object.freeze({ x: csvNumber(row, "x_max"), z: csvNumber(row, "z_max") }),
    normal: Object.freeze(normal), yMin: csvNumber(row, "y_min"), yMax: csvNumber(row, "y_max"),
    type: Number(type[0]), flags: csvNumber(row, "flags_+40"),
  });
});

/** Only the complete ring quads; incomplete outside/apron geometry is milestone 9. */
export const ringGeometry: RingGeometry = Object.freeze({
  matHeight: 90,
  corners: Object.freeze([0, 1, 2, 3].map(corner => {
    const row = geometry.find(row => row.feature === `corner c${corner}`);
    if (!row) throw new Error(`Missing corner c${corner}`);
    return Object.freeze({ x: csvNumber(row, "x_min"), y: csvNumber(row, "y_min"), z: csvNumber(row, "z_min") });
  })),
  walls: Object.freeze(walls),
});
