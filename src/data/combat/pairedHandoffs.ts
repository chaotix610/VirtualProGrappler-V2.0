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
