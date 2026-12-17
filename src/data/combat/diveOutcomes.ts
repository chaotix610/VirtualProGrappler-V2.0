/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/diveOutcomes.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { PairPlacement } from "@/game/combat/pairedMoves";

// VPG design: DIVES-AND-PINS-SPEC DV-D6. Diver landing outcomes keyed by the dive's actor file (packet §5.4).
export interface DiveOutcome {
  /** A+1: the cover (pin records) or the hit-and-rise. */
  readonly hit: number;
  /** A+3: the miss landing. */
  readonly miss: number;
  /** A+4: the hit-without-pin landing, pin records only. */
  readonly noPin: number | null;
  /** DV-D7: the target in the cover frame (cm, degrees). */
  readonly cover: PairPlacement | null;
  /** DV-D7: the target's aim joint in the cover frame (cm). */
  readonly coverAim: { readonly x: number; readonly z: number } | null;
}

// VPG design: DIVES-AND-PINS-SPEC DV-D6/DV-D7. The 19 lying-target records of dives-and-pins-packet
// analysis.json → proposed_data.outcomes (key: actor file).
export const DIVE_OUTCOMES: ReadonlyMap<number, DiveOutcome> = new Map<number, DiveOutcome>([
  // 1616 Back Elbow Drop
  [16635,{hit:16636,miss:16638,noPin:null,cover:null,coverAim:null}],
  // 1617 Body Splash
  [16602,{hit:16603,miss:16605,noPin:16606,cover:{translation:{x:35,y:0,z:82},yaw:90},coverAim:{x:12,z:82}}],
  // 1618 Diving Headbutt
  [16631,{hit:16632,miss:16634,noPin:null,cover:null,coverAim:null}],
  // 1619 Double Knee Drop
  [16647,{hit:16648,miss:16650,noPin:null,cover:null,coverAim:null}],
  // 1620 Double Stomp
  [16639,{hit:16640,miss:16642,noPin:null,cover:null,coverAim:null}],
  // 1621 Elbow Drop
  [16672,{hit:16673,miss:16675,noPin:null,cover:null,coverAim:null}],
  // 1622 Guillotine Leg Drop
  [16651,{hit:16652,miss:16654,noPin:null,cover:null,coverAim:null}],
  // 1623 Knee Drop
  [16643,{hit:16644,miss:16646,noPin:null,cover:null,coverAim:null}],
  // 1625 Senton Splash
  [16655,{hit:16656,miss:16658,noPin:null,cover:null,coverAim:null}],
  // 1626 Twisting Senton Splash
  [16659,{hit:16660,miss:16662,noPin:null,cover:null,coverAim:null}],
  // 1627 Back Flip Splash 01
  [16592,{hit:16593,miss:16595,noPin:16596,cover:{translation:{x:35,y:0,z:-16},yaw:90},coverAim:{x:12,z:-16}}],
  // 1629 Back Flip Splash 03
  [16612,{hit:16613,miss:16615,noPin:16616,cover:{translation:{x:35,y:0,z:7},yaw:90},coverAim:{x:12,z:7}}],
  // 1630 Benoit Diving Headbutt
  [16676,{hit:16677,miss:16679,noPin:null,cover:null,coverAim:null}],
  // 1632 Frog Splash
  [16607,{hit:16608,miss:16610,noPin:16611,cover:{translation:{x:35,y:0,z:82},yaw:90},coverAim:{x:12,z:82}}],
  // 1633 Phoenix Splash
  [16617,{hit:16618,miss:16620,noPin:16621,cover:{translation:{x:-35,y:0,z:-75},yaw:-89.8},coverAim:{x:-12,z:-75}}],
  // 1634 Rios Back Flip Splash
  [16663,{hit:16664,miss:16666,noPin:16667,cover:{translation:{x:35,y:0,z:-32},yaw:90.3},coverAim:{x:12,z:-32}}],
  // 1636 Swanton Bomb
  [16668,{hit:16669,miss:16671,noPin:null,cover:null,coverAim:null}],
  // 1637 Low Down
  [16582,{hit:16583,miss:16585,noPin:16586,cover:{translation:{x:35,y:0,z:32},yaw:90.3},coverAim:{x:12,z:32}}],
  // 1638 450 Splash
  [16622,{hit:16623,miss:16625,noPin:16626,cover:{translation:{x:35,y:0,z:82},yaw:90},coverAim:{x:12,z:82}}],
]);

// VPG design: DIVES-AND-PINS-SPEC DV-D1/DV-D2/DV-D4. Target reactions named by nm-engine-animations.csv.
export const DIVE_REACTION = {
  front: 12626, behind: 12627, dodge: 12105, splash: 12106, faceUp: 12107, faceDown: 12108,
} as const;

/** VPG design: DIVES-AND-PINS-SPEC DV-D4. Face down 12108; face up with the splash flag 0x10 12106; else 12107. */
export function lyingDiveReaction(faceDown: boolean, flags: number): number {
  if (faceDown) return DIVE_REACTION.faceDown;
  return flags & 0x10 ? DIVE_REACTION.splash : DIVE_REACTION.faceUp;
}

/** DV-D12: the diver's outcome files requested with the actor file at launch: [hit, miss, noPin?] or []. */
export function diveOutcomeFiles(actorFile: number): readonly number[] {
  const outcome = DIVE_OUTCOMES.get(actorFile);
  if (!outcome) return [];
  return outcome.noPin === null ? [outcome.hit, outcome.miss] : [outcome.hit, outcome.miss, outcome.noPin];
}
