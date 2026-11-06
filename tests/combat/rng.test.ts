/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/rng.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { SeededRng } from "../../src/game/combat/rng";

describe("match PCG32 (MOVE-SYSTEM §2)", () => {
  it("matches the published PCG32 seed 42 / stream 54 reference sequence", () => {
    const rng = new SeededRng(42n);
    expect(Array.from({ length: 6 }, () => rng.nextUint32())).toEqual([
      0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e,
    ]);
  });

  it("rejects the incomplete bucket rather than biasing bounded draws", () => {
    const rng = new SeededRng(0n);
    const raw = vi.spyOn(rng, "nextUint32")
      .mockReturnValueOnce(0).mockReturnValueOnce(295).mockReturnValueOnce(296)
      .mockReturnValueOnce(2999);
    expect(rng.draw()).toBe(296);
    expect(raw).toHaveBeenCalledTimes(3);
    expect(rng.draw()).toBe(999);
  });

  it("maps a complete accepted bucket onto every integer 0..999 exactly once", () => {
    const rng = new SeededRng(0n);
    let next = 1000;
    vi.spyOn(rng, "nextUint32").mockImplementation(() => next++);
    expect(Array.from({ length: 1000 }, () => rng.draw())).toEqual(Array.from({ length: 1000 }, (_, i) => i));
  });

  it("repeats a seed exactly and keeps zero and maximum seeds valid", () => {
    for (const seed of [0n, 42n, (1n << 64n) - 1n]) {
      const a = new SeededRng(seed), b = new SeededRng(seed);
      const draws = Array.from({ length: 1000 }, () => a.draw());
      expect(draws).toEqual(Array.from({ length: 1000 }, () => b.draw()));
      expect(draws.every(draw => Number.isInteger(draw) && draw >= 0 && draw <= 999)).toBe(true);
    }
    expect(new SeededRng(42n).nextUint32()).not.toBe(new SeededRng(43n).nextUint32());
  });

  it("uses R <= P, skips a zero gate, and still consumes the positive guaranteed roll", () => {
    const rng = new SeededRng(42n);
    const draw = vi.spyOn(rng, "draw");
    expect(rng.roll(0)).toBe(false);
    expect(rng.roll(-100)).toBe(false);
    expect(draw).not.toHaveBeenCalled();
    draw.mockReturnValueOnce(500).mockReturnValueOnce(501).mockReturnValueOnce(999);
    expect(rng.roll(500)).toBe(true);
    expect(rng.roll(500)).toBe(false);
    expect(rng.roll(2000)).toBe(true);
    expect(draw).toHaveBeenCalledTimes(3);
  });

  it("rejects invalid seeds and nonfinite probabilities", () => {
    expect(() => new SeededRng(-1n)).toThrow(RangeError);
    expect(() => new SeededRng(1n << 64n)).toThrow(RangeError);
    expect(() => new SeededRng(42n).roll(NaN)).toThrow(RangeError);
  });
});
