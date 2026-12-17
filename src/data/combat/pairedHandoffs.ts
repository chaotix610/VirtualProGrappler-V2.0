import type { PairPlacement } from "@/game/combat/pairedMoves";

// UNVERIFIED: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D2/GP-D3. Giant reversals start on the giant's drawn pelvis.
export const giantReversalActorRootRebaseFiles: ReadonlySet<number> = new Set([17160, 17164]);

// UNVERIFIED: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D6. Each continuation actor file maps to its same-take parents.
export const sameTakeContinuationParents: ReadonlyMap<number, ReadonlySet<number>> = new Map([
  [13265, new Set([13263])],
  [13649, new Set([13647])],
  [13781, new Set([13779])],
  [13819, new Set([13817])],
  [13869, new Set([13867])],
  [13967, new Set([13965])],
  [13977, new Set([13975])],
  [14003, new Set([14001])],
  [14322, new Set([14320])],
  [14340, new Set([14338])],
  [14386, new Set([14384])],
  [14396, new Set([14394])],
  [14406, new Set([14404])],
  [14416, new Set([14414])],
  [14508, new Set([14506])],
  [14578, new Set([14576])],
  [14620, new Set([14618])],
  [14660, new Set([14658])],
  [14741, new Set([14739])],
  [15366, new Set([15364])],
  [15440, new Set([15438])],
  [15470, new Set([15466])],
  [15490, new Set([15488])],
  [15512, new Set([15510])],
  [15522, new Set([15520])],
  [15538, new Set([15536])],
  [15564, new Set([15562])],
  [15574, new Set([15572])],
  [15636, new Set([15634])],
  [15688, new Set([15686])],
]);

// UNVERIFIED: GIANT159-AND-KC-FOLLOWUP-SPEC GP-D7. Link placement in cm and degrees after the source record's end turn.
export const counterLinkPlacements: ReadonlyMap<number, {
  readonly slot: number;
  readonly placement: PairPlacement;
}> = new Map([
  [861, { slot: 183, placement: { translation: { x: -2, y: 0, z: 119 }, yaw: 175 } }],
  [2061, { slot: 183, placement: { translation: { x: 24, y: 0, z: 74 }, yaw: -159.5 } }],
  [2064, { slot: 183, placement: { translation: { x: 11, y: 0, z: 32 }, yaw: -159.5 } }],
  [2095, { slot: 183, placement: { translation: { x: 20, y: 0, z: 85 }, yaw: -163.5 } }],
]);

// UNVERIFIED: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D1.
// UNVERIFIED: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D2.
// Continuation actor file, then parent actor file. A null override uses the receiver's catalog placement.
export const fittedContinuationParents: ReadonlyMap<number, ReadonlyMap<number, PairPlacement | null>> = new Map([
  [13335, new Map([[13333, null]])],
  [13599, new Map<number, PairPlacement | null>([
    [13597, null],
    [13621, null],
    [13669, null],
    [15468, { translation: { x: 2, y: 0, z: 31 }, yaw: -176 }],
    [16835, { translation: { x: 17, y: 0, z: 24 }, yaw: -172 }],
  ])],
  [13609, new Map<number, PairPlacement | null>([
    [13585, null],
    [13683, null],
    [13737, null],
  ])],
  [13637, new Map([[13635, null]])],
  [13661, new Map<number, PairPlacement | null>([
    [13295, null],
    [13659, null],
  ])],
  [13729, new Map([[13727, null]])],
  [13769, new Map<number, PairPlacement | null>([
    [13767, null],
    [13881, null],
    [15219, null],
  ])],
  [13793, new Map([[13791, null]])],
  [13807, new Map([[13805, null]])],
  [13915, new Map([[15288, null]])],
  [14568, new Map([[14566, null]])],
  [14578, new Map([[14536, null]])],
  [15366, new Map([[13763, null]])],
  [15376, new Map([[15374, null]])],
]);
