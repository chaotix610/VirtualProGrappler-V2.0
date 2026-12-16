import { describe, expect, it } from "vitest";
import {
  assignHudColors,
  controllerBadge,
  CRITICAL_HEALTH_THRESHOLD,
  HUD_COLORS,
  hudCornerForIndex,
  nameFontSizeFor,
  resolveSpiritHudLevel,
  SPIRIT_HUD_LEVELS,
  SPIRIT_HUD_SVG,
  spiritBarAreaBackground,
  spiritHudLevelByNumber,
} from "../../src/ui/combat/spiritMeterHud";

describe("Spirit Meter HUD rules (docs/ui/spirit-meter-hud.md)", () => {
  it("defines the exact 29-level table (-10..-1 and 1..19) with spec colors and bounds", () => {
    expect(SPIRIT_HUD_LEVELS).toHaveLength(29);
    expect(SPIRIT_HUD_LEVELS.map((l) => l.level)).toEqual([
      -10, -9, -8, -7, -6, -5, -4, -3, -2, -1,
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    ]);

    const start = spiritHudLevelByNumber(1);
    expect(start).toEqual({
      kind: "bar",
      level: 1,
      colorName: "Green (start)",
      hex: "#67E504",
      topPercent: 50.0,
      bottomPercent: 44.8,
    });

    expect(spiritHudLevelByNumber(-8)).toMatchObject({
      kind: "bar", hex: "#0029f0", topPercent: 14.1, bottomPercent: 7.6,
    });
    expect(spiritHudLevelByNumber(-1)).toMatchObject({
      kind: "bar", hex: "#68e803", topPercent: 50.0, bottomPercent: 46.1,
    });
    expect(spiritHudLevelByNumber(18)).toMatchObject({
      kind: "bar", hex: "#F91F00", topPercent: 86.1, bottomPercent: 79.6,
    });
    expect(spiritHudLevelByNumber(19)).toMatchObject({
      kind: "flash", theme: "finisher", text: "FINISHER",
    });
    expect(spiritHudLevelByNumber(-9)).toMatchObject({
      kind: "flash", theme: "danger", text: "DANGER",
    });
    expect(spiritHudLevelByNumber(-10)).toMatchObject({
      kind: "flash", theme: "losing-it", text: "LOSING IT",
    });

    for (const entry of SPIRIT_HUD_LEVELS) {
      if (entry.kind === "bar") {
        expect(entry.bottomPercent).toBeLessThan(entry.topPercent);
        expect(entry.hex).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    }
  });

  it("maps engine Spirit, SpiritMode, and Health onto the 29 HUD levels", () => {
    // Match start (50 normal) -> Level 1 (#67E504, 44.8%..50.0%)
    expect(resolveSpiritHudLevel(50, "normal", 255).level).toBe(1);

    // Special! -> Level 19 FINISHER; Full -> Level 18 Deep Red
    expect(resolveSpiritHudLevel(100, "special", 255)).toMatchObject({ level: 19, kind: "flash", text: "FINISHER" });
    expect(resolveSpiritHudLevel(100, "full", 255)).toMatchObject({ level: 18, kind: "bar", hex: "#F91F00" });

    // Empty -> DANGER when health > 48 (or unknown), LOSING IT when health <= 48
    expect(resolveSpiritHudLevel(0, "empty")).toMatchObject({ level: -9, kind: "flash", text: "DANGER" });
    expect(resolveSpiritHudLevel(0, "empty", CRITICAL_HEALTH_THRESHOLD + 1)).toMatchObject({ level: -9, text: "DANGER" });
    expect(resolveSpiritHudLevel(0, "empty", CRITICAL_HEALTH_THRESHOLD)).toMatchObject({ level: -10, text: "LOSING IT" });
    expect(resolveSpiritHudLevel(0, "empty", 0)).toMatchObject({ level: -10, text: "LOSING IT" });

    // Above 50 (51..99) hits every level 2..18 monotonically
    const above = new Set<number>();
    let prevAbove = 1;
    for (let s = 51; s <= 99; s++) {
      const lvl = resolveSpiritHudLevel(s, "normal", 255).level;
      expect(lvl).toBeGreaterThanOrEqual(prevAbove);
      expect(lvl).toBeGreaterThanOrEqual(2);
      expect(lvl).toBeLessThanOrEqual(18);
      above.add(lvl);
      prevAbove = lvl;
    }
    expect(above.size).toBe(17);

    // Below 50 (49..1) hits every level -1..-8 monotonically
    const below = new Set<number>();
    let prevBelow = -1;
    for (let s = 49; s >= 1; s--) {
      const lvl = resolveSpiritHudLevel(s, "normal", 255).level;
      expect(lvl).toBeLessThanOrEqual(prevBelow);
      expect(lvl).toBeLessThanOrEqual(-1);
      expect(lvl).toBeGreaterThanOrEqual(-8);
      below.add(lvl);
      prevBelow = lvl;
    }
    expect(below.size).toBe(8);
  });

  it("assigns the five HUD colors randomly without repeating until all five are exhausted", () => {
    expect(HUD_COLORS.map((c) => c.fill)).toEqual([
      "hsla(0, 0%, 100%, 1)",
      "hsla(180, 100%, 50%, 1)",
      "hsla(300, 100%, 50%, 1)",
      "hsla(33, 100%, 50%, 1)",
      "hsla(148, 100%, 50%, 1)",
    ]);
    for (const color of HUD_COLORS) {
      expect(color.barBg).toBe(color.fill.replace(", 1)", ", 0.45)"));
    }

    let seed = 0x12345678;
    const rng = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    const five = assignHudColors(5, rng);
    expect(new Set(five.map((c) => c.id)).size).toBe(5);

    const ten = assignHudColors(10, rng);
    expect(new Set(ten.slice(0, 5).map((c) => c.id)).size).toBe(5);
    expect(new Set(ten.slice(5, 10).map((c) => c.id)).size).toBe(5);

    expect(assignHudColors(0, rng)).toEqual([]);
  });

  it("maps controller badges (1..4 or C for CPU) and 4-corner placement", () => {
    expect(controllerBadge({ index: 0, writer: "human", controllerSlot: 0 })).toBe("1");
    expect(controllerBadge({ index: 1, writer: "human", controllerSlot: 1 })).toBe("2");
    expect(controllerBadge({ index: 2, writer: "human", controllerSlot: 2 })).toBe("3");
    expect(controllerBadge({ index: 3, writer: "human", controllerSlot: 3 })).toBe("4");
    expect(controllerBadge({ index: 0, writer: "cpu" })).toBe("C");
    expect(controllerBadge({ index: 1, writer: "cpu" })).toBe("C");

    expect(hudCornerForIndex(0)).toBe("bottom-left");
    expect(hudCornerForIndex(1)).toBe("bottom-right");
    expect(hudCornerForIndex(2)).toBe("top-left");
    expect(hudCornerForIndex(3)).toBe("top-right");
  });

  it("keeps standard display names at base SVG font size and scales long names to fit", () => {
    expect(nameFontSizeFor("AUSTIN")).toBe(SPIRIT_HUD_SVG.namePosition.baseFontSize);
    expect(nameFontSizeFor("UNDERTAKER")).toBe(SPIRIT_HUD_SVG.namePosition.baseFontSize);
    const longSize = nameFontSizeFor("IRON CYCLONE");
    expect(longSize).toBeLessThan(SPIRIT_HUD_SVG.namePosition.baseFontSize);
    expect(longSize * "IRON CYCLONE".length).toBeLessThanOrEqual(SPIRIT_HUD_SVG.namePosition.maxWidth + 0.001);
  });

  it("uses red background for Finisher, blue for Danger and Losing It, and 45% HUD color for bar levels", () => {
    const teal = HUD_COLORS[1];
    expect(spiritBarAreaBackground(spiritHudLevelByNumber(1), teal)).toEqual({
      fill: teal.fill,
      opacity: 0.45,
    });
    expect(spiritBarAreaBackground(spiritHudLevelByNumber(19), teal)).toEqual({
      fill: "#e61900",
      opacity: 0.95,
    });
    expect(spiritBarAreaBackground(spiritHudLevelByNumber(-9), teal)).toEqual({
      fill: "#0029f0",
      opacity: 0.95,
    });
    expect(spiritBarAreaBackground(spiritHudLevelByNumber(-10), teal)).toEqual({
      fill: "#0029f0",
      opacity: 0.95,
    });
  });
});
