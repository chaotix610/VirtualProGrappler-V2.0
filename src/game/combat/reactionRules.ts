/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/reactionRules.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { SeededRng } from "./rng";
import { lyingEntryChance } from "./timerRules";

export const HIT = {
  WEAK: 0x1, STRONG: 0x2, AT_RUNNER: 0x4, RUNNING: 0x8,
  RECOVERING: 0x100, WEAPON: 0x200, WEAPON_RUN: 0x400, NO_COUNT: 0x100000,
} as const;
export const REACTION_RESULT = {SPECIAL_A:0x8000,SPECIAL_B:0x80,NO_DAMAGE:0x80000} as const;
export type ReactionSize = "light" | "stagger" | "heavy";
export type ReactionWeights = readonly [light: number, stagger: number, heavy: number];
export interface ReactionSituation {
  readonly health: number;
  readonly hitCount: number;
  readonly state: number;
  readonly flags: number;
}

export function healthBand(health: number): number {
  if (!Number.isFinite(health) || health < 0 || health > 255) throw new RangeError("Health must be 0..255");
  return health >= 128 ? 0 : health >= 64 ? 1 : health >= 32 ? 2 : 3;
}

/** MOVE-SYSTEM §10.2: nominal table weights, before the shared R <= P test. */
export function reactionWeights(situation: ReactionSituation): ReactionWeights {
  const { flags, state, hitCount } = situation, band = healthBand(situation.health);
  if (!Number.isInteger(hitCount) || hitCount < 1 || hitCount > 4) throw new RangeError("Connected hit count must be 1..4");
  const weak = Boolean(flags & HIT.WEAK), strong = Boolean(flags & (HIT.STRONG | HIT.WEAPON | HIT.WEAPON_RUN));
  const runner = Boolean(flags & HIT.AT_RUNNER);
  const row = (chances: readonly number[], shifted = false): ReactionWeights => {
    const p = chances[band];
    return shifted ? [0, p, 1000 - p] : [p, 1000 - p, 0];
  };
  if (state === 50) {
    if (runner) return [0, 0, 1000];
    if (strong) return row([300, 200, 100, 50], true);
    if (weak) {
      // UNVERIFIED: MOVE-SYSTEM §10.2: approved repair of the 900-total source row.
      const rows: readonly ReactionWeights[]=[[850,150,0], [600,300,100], [500,200,300], [500,300,200]];
      return rows[band];
    }
    return row([200,200,200,200]);
  }
  if (state === 51) {
    if (runner) return [0, 0, 1000];
    if (strong) return row([400,300,200,100], true);
    return weak ? row([850,700,500,400]) : row([400,400,400,400]);
  }
  if (state === 3 || state === 4) {
    if (runner) return row([300,300,300,300], true);
    if (strong) return row([600,500,350,250], true);
    return weak ? row([700,600,500,300]) : row([200,200,200,200]);
  }
  if (flags & 0x40) return row([750,600,350,250]);
  if (runner) return row([300,300,300,300], true);
  if (strong) return row([900,700,500,350], true);
  if (weak) return row([
    [900,800,700,550], [800,700,550,450], [700,550,450,400], [550,450,400,200],
  ][hitCount - 1]);
  return row([900,900,900,900]);
}

export function chooseReaction(situation: ReactionSituation, rng: Pick<SeededRng, "draw">): ReactionSize {
  const weights = reactionWeights(situation);
  // An unconditional heavy reaction has no chance check.
  if (weights[2] === 1000) return "heavy";
  const roll = rng.draw();
  if (weights[0] > 0 && roll <= weights[0]) return "light";
  if (weights[1] > 0 && roll <= weights[0] + weights[1]) return "stagger";
  return "heavy";
}

/** MOVE-SYSTEM §10.2: ordinary reactions only; callers resolve situation overrides first. */
export function ordinaryReactionFile(size: ReactionSize, reactionClass: number, health: number, behind: boolean): number {
  if (!Number.isInteger(reactionClass) || reactionClass < 0 || reactionClass > 6) throw new RangeError("Reaction class must be 0..6");
  healthBand(health);
  if (size === "stagger") return 12543+Number(behind);
  const files = size === "light"
    ? [12531,12533,12535,12537,12575,12539,12531]
    : [12565,12567,12569,12571,12571,12569,12573];
  return files[reactionClass] + (size === "heavy" && health < 100 ? 14 : 0) + Number(behind);
}

export function quickRecoveryChance(health: number, spirit: number, special: boolean): number {
  // UNVERIFIED: REVERSALS §8: approved type-7 probability in place of missing type 6.
  return lyingEntryChance({ health, spirit, special });
}

export interface EndPosture { readonly lying: boolean; readonly faceDown: boolean; readonly sitting: boolean }
export function endPosture(code: number): EndPosture {
  if (!Number.isInteger(code) || code < 0) throw new RangeError("Invalid animation end code");
  const lying = code >= 20 && code <= 47;
  return { lying, faceDown: lying && code % 2 === 1, sitting: code === 44 || code === 45 };
}
export function endState(code: number): number {
  if (endPosture(code).lying) return 49;
  if ([0,1,2,13,49].includes(code)) return 48;
  if (code === 3) return 51;
  if (code === 4) return 50;
  if (code === 7 || code === 8) return 24;
  return code === 10 ? 52 : 1;
}

export function lyingPoseFile(code: number): number | undefined {
  return code >= 20 && code <= 43 ? 12877 + code - 20 : [12202, 12227, 12520, 12521][code - 44];
}
