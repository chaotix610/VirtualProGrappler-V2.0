/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/collision.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it } from "vitest";
import { bodyPush, wallPush, wallSphere } from "../../src/game/combat/collision";
import { ringGeometry } from "../../src/data/combat/movement";

describe("wall and body displacement (MOVEMENT §5)", () => {
  it("uses horizontal joint bounds and base y + 10, with a 30-unit minimum", () => {
    expect(wallSphere({ x: 0, y: 90, z: 0 }, [{ x: -10, y: 500, z: -20 }, { x: 30, y: 700, z: 20 }], 30))
      .toEqual({ center: { x: 10, y: 100, z: 0 }, radius: 30 });
    expect(wallSphere({ x: 0, y: 0, z: 0 }, [{ x: -40, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }], 30).radius).toBe(40);
  });

  it("pushes straight out of each rope and respects the vertical band", () => {
    const [north, east, south, west] = ringGeometry.walls;
    expect(wallPush({ center: { x: 0, y: 100, z: 210 }, radius: 30 }, north)).toEqual({ x: 0, z: -10 });
    expect(wallPush({ center: { x: 210, y: 100, z: 0 }, radius: 30 }, east)).toEqual({ x: -10, z: 0 });
    expect(wallPush({ center: { x: 0, y: 100, z: -210 }, radius: 30 }, south)).toEqual({ x: 0, z: 10 });
    expect(wallPush({ center: { x: -210, y: 100, z: 0 }, radius: 30 }, west)).toEqual({ x: 10, z: 0 });
    expect(wallPush({ center: { x: 0, y: 59, z: 210 }, radius: 30 }, north)).toBeNull();
    expect(wallPush({ center: { x: 0, y: 251, z: 210 }, radius: 30 }, north)).toBeNull();
    expect(wallPush({ center: { x: 0, y: 100, z: 200 }, radius: 30 }, north)).not.toBeNull();
    expect(wallPush({ center: { x: 0, y: 100, z: 199 }, radius: 30 }, north)).toBeNull();
  });

  it("uses 33-unit bodies, the walk/run divisor 4 and the strike divisor 2", () => {
    const other = [{ center: { x: 50, z: 0 }, radius: 33, tieDirection: -1 as const }];
    expect(bodyPush({ x: 0, z: 0 }, other, 4)).toEqual({ x: -4, z: 0 });
    expect(bodyPush({ x: 0, z: 0 }, other, 2)).toEqual({ x: -8, z: 0 });
    expect(bodyPush({ x: 0, z: 0 }, [{ ...other[0], center: { x: 66, z: 0 } }], 4)).toEqual({ x: 0, z: 0 });
    expect(bodyPush({ x: 0, z: 0 }, [{ ...other[0], radius: 60 }], 4).x).toBe(-10.75);
  });

  it("caps a total push of at least 15 at 7.5, and separates exact ties by index", () => {
    const other = { center: { x: 6, z: 0 }, radius: 33, tieDirection: -1 as const };
    expect(bodyPush({ x: 0, z: 0 }, [other], 4).x).toBe(-7.5);
    expect(bodyPush({ x: 0, z: 0 }, [{ ...other, center: { x: 6.04, z: 0 } }], 4).x).toBeCloseTo(-14.99);
    expect(bodyPush({ x: 0, z: 0 }, [{ ...other, center: { x: 0, z: 0 } }], 4)).toEqual({ x: -7.5, z: 0 });
    expect(bodyPush({ x: 0, z: 0 }, [{ ...other, center: { x: 0, z: 0 }, tieDirection: 1 }], 4)).toEqual({ x: 7.5, z: 0 });
  });
});
