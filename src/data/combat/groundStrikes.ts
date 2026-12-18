/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/groundStrikes.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */

// VPG design: GROUND-STRIKES-SPEC GS-D1/D2. nm-slot-map.csv 209-216: range in cm, facing limit in 4096ths of a turn.
export const GROUND_STRIKE_WINDOW = Object.freeze({
  97: Object.freeze({ range: 120, facing: 341 }),
  98: Object.freeze({ range: 130, facing: 512 }),
});
export const groundStrikeSlots: readonly number[] = Object.freeze([209, 210, 211, 212, 213, 214, 215, 216]);

/** Slot 209/210/213/214 (97) or 211/212/215/216 (98) for a face up / face down / sitting / all-fours target. */
export function groundStrikeSlot(state: 97 | 98, posture: { readonly sitting: boolean; readonly faceDown: boolean }): number {
  return (state === 97 ? (posture.sitting ? 213 : 209) : (posture.sitting ? 215 : 211)) + (posture.faceDown ? 1 : 0);
}

// VPG design: GROUND-STRIKES-SPEC GS-D5. Kind 1/2/3 by file; nm-engine-animations.csv "hit while lying ... by a ground attack".
export const LYING_GROUND_REACTION = Object.freeze({
  faceUp: Object.freeze([12901, 12902, 12903] as const),
  faceDown: Object.freeze([12904, 12905, 12906] as const),
});
// VPG design: GROUND-STRIKES-SPEC GS-D6. [flat, flinch] x [front, behind].
export const SITTING_GROUND_REACTION = Object.freeze({
  sitting: Object.freeze({ flat: Object.freeze([12204, 12205] as const), flinch: Object.freeze([12218, 12219] as const) }),
  allFours: Object.freeze({ flat: Object.freeze([12229, 12230] as const), flinch: Object.freeze([12243, 12244] as const) }),
});
// VPG design: GROUND-STRIKES-SPEC GS-D6. A record with this base damage or more knocks a sitting target flat.
export const SITTING_FLAT_DAMAGE = 4;
// VPG design: GROUND-STRIKES-SPEC GS-D5 health tiers for kinds 2 and 3.
const KIND_2_HEALTH = 64, KIND_3_HEALTH = 32;
export const groundReactionFiles: readonly number[] = Object.freeze([12204, 12205, 12218, 12219, 12229, 12230, 12243, 12244,
  12901, 12902, 12903, 12904, 12905, 12906]);

/**
 * GS-D5 / GS-D6: the state-99 reaction file for a ground strike. `attackerStaysUp` is true when the attacker's clip
 * ends on its feet (end code 1 or 13); `health` is the target's health when the hit lands.
 */
export function groundReactionFile(target: { readonly sitting: boolean; readonly faceDown: boolean }, attackerStaysUp: boolean,
  behind: boolean, baseDamage: number, health: number): number {
  const side = behind ? 1 : 0;
  if (target.sitting) {
    const table = target.faceDown ? SITTING_GROUND_REACTION.allFours : SITTING_GROUND_REACTION.sitting;
    return (baseDamage >= SITTING_FLAT_DAMAGE ? table.flat : table.flinch)[side];
  }
  const kind = !attackerStaysUp || health >= KIND_2_HEALTH ? 0 : health >= KIND_3_HEALTH ? 1 : 2;
  return (target.faceDown ? LYING_GROUND_REACTION.faceDown : LYING_GROUND_REACTION.faceUp)[kind];
}

// VPG design: GROUND-STRIKES-SPEC GS-D8. Kneeling (2) and lying (20+) endings rise through 79; 1 / 13 return through 48.
export function groundStrikeNextState(endCode: number): 48 | 79 {
  return endCode === 2 || endCode >= 20 ? 79 : 48;
}
