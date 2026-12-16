/**
 * Pure presentation rules for the in-match Spirit Meter HUD (`docs/ui/spirit-meter-hud.md`).
 * Maps deterministic combat snapshots (Spirit 0..100, SpiritMode, Health 0..255)
 * to the 29-tier level table (-10..19), 5-color non-repeating player palette,
 * controller badges (1..4 or C), and 4-corner screen placements.
 */
import type { SpiritMode } from "@/game/combat/spirit";

export type HudColorId = "white" | "teal-blue" | "magenta" | "orange" | "green";

export interface HudColor {
  readonly id: HudColorId;
  readonly fill: string;
  readonly barBg: string;
}

/** The five HUD palette colors; all five are dealt before any repeats. */
export const HUD_COLORS: readonly HudColor[] = Object.freeze([
  Object.freeze({ id: "white", fill: "hsla(0, 0%, 100%, 1)", barBg: "hsla(0, 0%, 100%, 0.45)" }),
  Object.freeze({ id: "teal-blue", fill: "hsla(180, 100%, 50%, 1)", barBg: "hsla(180, 100%, 50%, 0.45)" }),
  Object.freeze({ id: "magenta", fill: "hsla(300, 100%, 50%, 1)", barBg: "hsla(300, 100%, 50%, 0.45)" }),
  Object.freeze({ id: "orange", fill: "hsla(33, 100%, 50%, 1)", barBg: "hsla(33, 100%, 50%, 0.45)" }),
  Object.freeze({ id: "green", fill: "hsla(148, 100%, 50%, 1)", barBg: "hsla(148, 100%, 50%, 0.45)" }),
]);

export type SpiritFlashTheme = "finisher" | "danger" | "losing-it";

export interface SpiritBarLevel {
  readonly kind: "bar";
  readonly level: number;
  readonly colorName: string;
  readonly hex: string;
  readonly topPercent: number;
  readonly bottomPercent: number;
}

export interface SpiritFlashLevel {
  readonly kind: "flash";
  readonly level: -10 | -9 | 19;
  readonly colorName: string;
  readonly theme: SpiritFlashTheme;
  readonly text: "LOSING IT" | "DANGER" | "FINISHER";
}

export type SpiritHudLevel = SpiritBarLevel | SpiritFlashLevel;

/** Critical health threshold (matches CombatCondition's <= 48 low-health threshold). */
export const CRITICAL_HEALTH_THRESHOLD = 48;

/** Full 29-tier Spirit Meter HUD table from `docs/ui/spirit-meter-hud.md` (-10..-1, 1..19). */
export const SPIRIT_HUD_LEVELS: readonly SpiritHudLevel[] = Object.freeze([
  Object.freeze({ kind: "flash", level: -10, colorName: "LOSING IT", theme: "losing-it", text: "LOSING IT" }),
  Object.freeze({ kind: "flash", level: -9, colorName: "DANGER", theme: "danger", text: "DANGER" }),
  Object.freeze({ kind: "bar", level: -8, colorName: "Deep Blue", hex: "#0029f0", topPercent: 14.1, bottomPercent: 7.6 }),
  Object.freeze({ kind: "bar", level: -7, colorName: "Blue", hex: "#0338f3", topPercent: 14.1, bottomPercent: 8.9 }),
  Object.freeze({ kind: "bar", level: -6, colorName: "Blue-Teal", hex: "#017fd9", topPercent: 20.3, bottomPercent: 13.9 }),
  Object.freeze({ kind: "bar", level: -5, colorName: "Cyan", hex: "#03acbc", topPercent: 26.0, bottomPercent: 19.5 }),
  Object.freeze({ kind: "bar", level: -4, colorName: "Teal", hex: "#00cd95", topPercent: 31.6, bottomPercent: 26.4 }),
  Object.freeze({ kind: "bar", level: -3, colorName: "Green-Cyan", hex: "#04eb62", topPercent: 38.4, bottomPercent: 31.9 }),
  Object.freeze({ kind: "bar", level: -2, colorName: "Bright Green", hex: "#30fb02", topPercent: 43.7, bottomPercent: 38.7 }),
  Object.freeze({ kind: "bar", level: -1, colorName: "Medium Green", hex: "#68e803", topPercent: 50.0, bottomPercent: 46.1 }),
  Object.freeze({ kind: "bar", level: 1, colorName: "Green (start)", hex: "#67E504", topPercent: 50.0, bottomPercent: 44.8 }),
  Object.freeze({ kind: "bar", level: 2, colorName: "Yellow-Green 1", hex: "#74DE01", topPercent: 53.8, bottomPercent: 46.1 }),
  Object.freeze({ kind: "bar", level: 3, colorName: "Yellow-Green 2", hex: "#7FD801", topPercent: 55.0, bottomPercent: 48.6 }),
  Object.freeze({ kind: "bar", level: 4, colorName: "Yellow-Green 3", hex: "#8ED101", topPercent: 57.5, bottomPercent: 49.8 }),
  Object.freeze({ kind: "bar", level: 5, colorName: "Yellow 1", hex: "#99C600", topPercent: 58.7, bottomPercent: 53.5 }),
  Object.freeze({ kind: "bar", level: 6, colorName: "Yellow 2", hex: "#A2C101", topPercent: 62.5, bottomPercent: 54.7 }),
  Object.freeze({ kind: "bar", level: 7, colorName: "Dark Yellow", hex: "#AABA00", topPercent: 63.7, bottomPercent: 57.2 }),
  Object.freeze({ kind: "bar", level: 8, colorName: "Gold", hex: "#B4AF00", topPercent: 64.9, bottomPercent: 58.4 }),
  Object.freeze({ kind: "bar", level: 9, colorName: "Dark Gold", hex: "#BCA500", topPercent: 67.4, bottomPercent: 63.6 }),
  Object.freeze({ kind: "bar", level: 10, colorName: "Orange-Gold", hex: "#C3A000", topPercent: 71.5, bottomPercent: 66.2 }),
  Object.freeze({ kind: "bar", level: 11, colorName: "Orange", hex: "#CE9200", topPercent: 73.0, bottomPercent: 66.6 }),
  Object.freeze({ kind: "bar", level: 12, colorName: "Deep Orange", hex: "#D48601", topPercent: 75.6, bottomPercent: 67.8 }),
  Object.freeze({ kind: "bar", level: 13, colorName: "Burnt Orange", hex: "#DC7900", topPercent: 76.8, bottomPercent: 71.7 }),
  Object.freeze({ kind: "bar", level: 14, colorName: "Red-Orange 1", hex: "#E16C01", topPercent: 78.1, bottomPercent: 73.1 }),
  Object.freeze({ kind: "bar", level: 15, colorName: "Red-Orange 2", hex: "#E95C00", topPercent: 82.2, bottomPercent: 75.8 }),
  Object.freeze({ kind: "bar", level: 16, colorName: "Vermillion", hex: "#F14800", topPercent: 84.8, bottomPercent: 75.8 }),
  Object.freeze({ kind: "bar", level: 17, colorName: "Red", hex: "#F72E00", topPercent: 86.2, bottomPercent: 79.6 }),
  Object.freeze({ kind: "bar", level: 18, colorName: "Deep Red", hex: "#F91F00", topPercent: 86.1, bottomPercent: 79.6 }),
  Object.freeze({ kind: "flash", level: 19, colorName: "FINISHER / SPECIAL", theme: "finisher", text: "FINISHER" }),
]);

const LEVELS_BY_NUMBER = new Map<number, SpiritHudLevel>(SPIRIT_HUD_LEVELS.map((entry) => [entry.level, entry]));

export function spiritHudLevelByNumber(level: number): SpiritHudLevel {
  const found = LEVELS_BY_NUMBER.get(level);
  if (!found) throw new RangeError(`Unknown Spirit HUD level: ${level}`);
  return found;
}

/**
 * Resolve a participant's Spirit Meter HUD level from live engine state:
 * - `special` -> Level 19 (FINISHER flashing)
 * - `full`    -> Level 18 (Deep Red pulsing full until taunting into Special!)
 * - `empty`   -> Level -10 (LOSING IT flashing) when health <= 48, else Level -9 (DANGER flashing)
 * - `normal`  -> Level 1 at 50, Levels 2..18 across 51..99, Levels -1..-8 across 49..1.
 */
export function resolveSpiritHudLevel(spirit: number, mode: SpiritMode, health?: number): SpiritHudLevel {
  if (mode === "special") return spiritHudLevelByNumber(19);
  if (mode === "full") return spiritHudLevelByNumber(18);
  if (mode === "empty") {
    const critical = health !== undefined && Number.isFinite(health) && health <= CRITICAL_HEALTH_THRESHOLD;
    return spiritHudLevelByNumber(critical ? -10 : -9);
  }
  const clamped = Number.isFinite(spirit) ? Math.max(0, Math.min(100, spirit)) : 50;
  if (clamped === 50) return spiritHudLevelByNumber(1);
  if (clamped > 50) {
    const step = Math.min(16, Math.floor(((clamped - 51) * 17) / 49));
    return spiritHudLevelByNumber(2 + step);
  }
  const drop = Math.min(7, Math.floor(((49 - clamped) * 8) / 49));
  return spiritHudLevelByNumber(-(1 + drop));
}

export interface SpiritBarAreaBg {
  readonly fill: string;
  readonly opacity: number;
}

/** Background fill for the Spirit Bar Area: solid arcade red for Finisher, blue for Danger/Losing It, else player HUD color at 45% opacity. */
export function spiritBarAreaBackground(level: SpiritHudLevel, color: HudColor): SpiritBarAreaBg {
  if (level.kind === "flash") {
    if (level.theme === "finisher") return Object.freeze({ fill: "#e61900", opacity: 0.95 });
    return Object.freeze({ fill: "#0029f0", opacity: 0.95 });
  }
  return Object.freeze({ fill: color.fill, opacity: 0.45 });
}

/**
 * Randomly assign HUD colors to `count` participants, exhausting all five
 * colors before any color is repeated.
 */
export function assignHudColors(count: number, random: () => number = Math.random): readonly HudColor[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError("HUD color count must be a non-negative integer");
  }
  const assigned: HudColor[] = [];
  let bag: HudColor[] = [];
  for (let i = 0; i < count; i++) {
    if (bag.length === 0) {
      bag = [...HUD_COLORS];
      for (let j = bag.length - 1; j > 0; j--) {
        const raw = random();
        const k = Math.max(0, Math.min(j, Math.floor(raw * (j + 1))));
        [bag[j], bag[k]] = [bag[k], bag[j]];
      }
    }
    assigned.push(bag.pop()!);
  }
  return Object.freeze(assigned);
}

/** Controller label shown in the HUD's left badge: "C" for CPU, otherwise "1".."4". */
export function controllerBadge(participant: {
  readonly index: number;
  readonly writer?: "human" | "cpu" | "idle";
  readonly controllerSlot?: number;
}): string {
  if (participant.writer === "cpu") return "C";
  const slot = participant.controllerSlot ?? participant.index;
  return String(slot + 1);
}

export type HudCorner = "bottom-left" | "bottom-right" | "top-left" | "top-right";

/**
 * Corner placement by participant index:
 * 0 (1P/C) -> bottom-left, 1 (2P/C) -> bottom-right,
 * 2 (3P/C) -> top-left,    3 (4P/C) -> top-right.
 */
export function hudCornerForIndex(index: number): HudCorner {
  switch (index % 4) {
    case 0: return "bottom-left";
    case 1: return "bottom-right";
    case 2: return "top-left";
    default: return "top-right";
  }
}

/** Exact SVG path geometry from `docs/ui/spirit-meter-hud.md`. */
export const SPIRIT_HUD_SVG = Object.freeze({
  /** Tight symmetric crop around `#hudbg` (x: 13.44..814.93, y: 10.91..245.64) keeping all path coordinates verbatim. */
  viewBox: "8 6 812 244",
  framePath:
    "M138.46 106.37h187.48l22.148-89.21h282.42v15.286h25.931l10.633-9.0683h118.91v-12.47h28.945v155.45h-10.988v56.277h-12.997v13.034h-32.84l-22.744-10.97h-160.08l-23.803 11.503h-367.37v9.439H43.275v-9.439h-14.12v-22.828l-15.711-4.365v-61.055h10.278v-53.499h100.38zm461.5 118.38h14.415l-9.156 11.748H590.39zm-20.021 0h14.411l-9.156 11.748h-14.825zm60.131 0h14.415l-9.156 11.748H630.5zm40.051 0h14.415l-9.156 11.748h-14.829zm40.051 0h14.414l-9.155 11.748h-14.829zm-100.18 0h14.415l-9.156 11.748h-14.77zm40.11 0h14.415l-9.156 11.748h-14.829zm40.051 0h14.415l-9.156 11.748h-14.77zM280.283 95.69h-17.897l11.401 10.656h18.43zm24.989 0h-17.957l11.402 10.656h18.488zm-74.901 0h-17.96l11.46 10.656h18.43zm-49.915 0h-17.961l11.461 10.656h18.43zm74.9 0H237.4l11.401 10.656h18.489zm-49.915 0h-17.957l11.402 10.656h18.43zm-49.916 0h-17.957l11.402 10.656h18.43zm-22.554 15.217 196.87.029h464.71v107.22h-12.997v12.975h-19.552l-22.743-10.912h-167.88l-23.808 11.444h-414.61c-.447-.185 0-120.75 0-120.75z",
  barAreaPath:
    "M133 110.91s.38464 121.19 0 120.75h414.58l23.808-11.445h167.88l22.743 10.912 19.552.00016v-12.975h12.997v-107.22z",
  barAreaBounds: Object.freeze({ x: 133, y: 110.91, width: 661.56, height: 120.75 }),
  namePosition: Object.freeze({ x: 579.22113, y: 92.70726, baseFontSize: 38.902, maxWidth: 430 }),
  controllerPosition: Object.freeze({ x: 85.389786, y: 211.50861, fontSize: 69.16 }),
});

/** Fit longer display names cleanly inside the SVG nameplate without overflowing. */
export function nameFontSizeFor(name: string): number {
  const trimmed = name.trim();
  if (trimmed.length <= 11) return SPIRIT_HUD_SVG.namePosition.baseFontSize;
  return Math.max(18, Math.min(SPIRIT_HUD_SVG.namePosition.baseFontSize, SPIRIT_HUD_SVG.namePosition.maxWidth / trimmed.length));
}
