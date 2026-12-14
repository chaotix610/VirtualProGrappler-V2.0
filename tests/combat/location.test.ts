/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/location.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it } from "vitest";
import { LOCATION, Location } from "../../src/game/combat/location";
import { bearing, cornerApproach, heading, sideOf, turnToward } from "../../src/game/combat/geometry";
import { ringGeometry } from "../../src/data/combat/movement";

describe("ring geometry and location (MOVEMENT §§1–2)", () => {
  it("loads the four 230-unit ropes, 90–220 height band and numeric flags", () => {
    expect(ringGeometry.corners.map(({ x, y, z }) => ({ x, y, z }))).toEqual([
      { x: 230, y: 90, z: 230 }, { x: 230, y: 90, z: -230 }, { x: -230, y: 90, z: -230 }, { x: -230, y: 90, z: 230 },
    ]);
    expect(new Set(ringGeometry.corners.map(corner => corner.collision))).toEqual(new Set(["turnbuckle"]));
    expect(new Set(ringGeometry.walls.map(wall => wall.collision))).toEqual(new Set(["ropes"]));
    expect(new Set(ringGeometry.ringside!.walls.map(wall => wall.collision))).toEqual(new Set(["fixture"]));
    expect(new Set(ringGeometry.ringside!.posts.map(post => post.collision))).toEqual(new Set(["post"]));
    expect(ringGeometry.walls.map(wall => [wall.side, wall.type, wall.flags, wall.yMin, wall.yMax])).toEqual([
      [0, 0x802, 0x94, 90, 220], [1, 0x102, 0x94, 90, 220], [2, 0x402, 0x94, 90, 220], [3, 0x202, 0x94, 90, 220],
    ]);
    expect(cornerApproach(ringGeometry.corners[0], 30)).toEqual({ x: 200, z: 200 });
    expect(ringGeometry.corners[0].x).toBe(230);
  });

  it("preserves the source location bits, surface heights and two wall memories", () => {
    const location = new Location(), base = { x: 0, y: 90, z: 0 };
    for (const [code, bit, y] of [[2, LOCATION.FLOOR, 0], [3, LOCATION.APRON, 90], [7, LOCATION.AREA_7, 90], [1, LOCATION.RING, 90]]) {
      location.applyCode(code, base); expect([location.bits, base.y]).toEqual([bit, y]);
    }
    location.applyCode(0, base); expect(location.bits).toBe(1);
    location.applyCode(6, base); expect(location.bits).toBe(0x400);
    location.applyCode(4, base);
    expect(location.bits).toBe(LOCATION.TURNBUCKLE);
    for (const id of [0,1,0,2]) location.touch(id);
    expect(location.touched).toEqual([0,1,2]); expect(location.lastWalls).toEqual([2,0]);
  });

  it("uses north/east/south/west sectors and a 30° turn across yaw wraparound", () => {
    expect([{ x: 0, z: 100 }, { x: 100, z: 0 }, { x: 0, z: -100 }, { x: -100, z: 0 }].map(sideOf)).toEqual([0,1,2,3]);
    expect(turnToward(170, -170, 30)).toBe(190);
    expect(turnToward(0, 90, 30)).toBe(30);
    expect(bearing({ x: 1, z: 0 })).toBe(90); expect(heading(0)).toEqual({ x: 0, z: 1 });
    const location = new Location();
    location.updateSides({ x: 0, y: 90, z: 100 }, { x: 100, y: 180, z: 0 });
    expect([location.baseSide, location.pelvisSide]).toEqual([0,1]);
  });

  it("rejects unassigned location codes at runtime, including raw code 5", () => {
    const location = new Location(), base = { x: 0, y: 90, z: 0 };
    for (const code of [5, 8, 9, 10, 11, 12, 13, 14, 15]) {
      expect(() => location.applyCode(code, base)).toThrow(`Unspecified animation location code: ${code}`);
    }
  });
});
