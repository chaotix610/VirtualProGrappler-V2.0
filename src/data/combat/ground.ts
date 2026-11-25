/**
 * Data adapter module. Teaching focus: how source data becomes typed, validated and stable before game rules consume it.
 * File: src/data/combat/ground.ts
 *
 * UNVERIFIED: HFSM-BLUEPRINT §6.4: user-approved 2026-11-24 stand-ins from the ground placement review
 * (docs/animations/ground-placement-review.md, decision log §32). Every file is an embedded-GLB-verified identity;
 * timing lives in animations.ts (12168 has an engine-CSV row; the rollover and drag pairs use the mat fallback). The
 * placements are mesh-review fits, not recovered source values.
 */
import type { GroundClipConfig, GroundDragConfig, GroundPlacement, PickUpConfig } from "@/game/combat/matSelection";

/** Receiver (the opponent) relative to the attacker, in cm and degrees. */
const at=(x:number,z:number,yaw:number):GroundPlacement=>Object.freeze({translation:Object.freeze({x,y:0,z}),yaw});
const pair=(actor:number)=>Object.freeze({actor,receiver:actor+1});
const dragApproach=(first:number,placement:GroundPlacement):GroundDragConfig=>Object.freeze({
  entry:pair(first),loop:pair(first+2),letGo:pair(first+4),placement,
});

export const groundClipConfig:GroundClipConfig=Object.freeze({
  /**
   * One placement per slot category: 70 picks the move after the pair is placed, so it can only know the end and the
   * posture. The attacker starts 0.3–0.8 m outside the end he works on, facing along the opponent's body. The same
   * placements are on the preview's ground-move receivers in the catalog (the reversals 237…251 carry the inverse).
   */
  placements:Object.freeze({
    faceUpHead:at(0,100,0),faceDownHead:at(0,130,180),faceUpFeet:at(0,150,180),faceDownFeet:at(0,140,0),
    sittingHead:at(0,90,0),sittingFeet:at(20,60,180),kneelingHead:at(-20,120,180),kneelingFeet:at(0,100,0),
  }),
  /** Standing to the bent ground-grapple pose (3.5 cm mean from the moves' first frames), no root travel. */
  setup:12168,
  /**
   * Rollover pairs by the opponent's posture before the roll, approaches 1–4 in order. Approach 3 lifts the legs from
   * the feet; 1, 2 and 4 roll him from the head. The actor clips are shared by both directions.
   */
  rollover:Object.freeze({
    faceDown:Object.freeze([12358,12360,12362,12364].map(actor=>Object.freeze({actor,receiver:actor+1}))),
    faceUp:Object.freeze([12366,12368,12370,12372].map(actor=>Object.freeze({actor,receiver:actor+1}))),
    feet:Object.freeze([3]),
    head:Object.freeze([1,2,4]),
  }),
  /**
   * UNVERIFIED: HFSM-BLUEPRINT §6.4: user-approved 2026-11-25 drag stand-ins (docs/animations/drag-source-packet.md).
   * Approaches 1–4 (12326, 12334, 12342, 12350): steps 1 entry, 2 loop, 3 let-go, actor file even, receiver +1. The
   * loop grips one limb on all 27 samples; the placement is the 70 start spot where the mesh region contains it, and
   * 1.3 m for face up at the head (at the 1.0 m spot the attacker's legs sink into the opponent's shoulders).
   */
  drag:Object.freeze({
    faceUpHead:dragApproach(12326,at(0,130,0)),
    faceUpFeet:dragApproach(12334,at(0,150,180)),
    faceDownHead:dragApproach(12342,at(0,130,180)),
    faceDownFeet:dragApproach(12350,at(0,140,0)),
  }),
});

/**
 * Recorded for milestone 9 (decision 6), not wired: the four generic pin covers. Each approach's steps 1 cover,
 * 2 loop, 3 kick-out (the pinner is thrown) and 4 stand-up (follows step 2) share one clip frame and placement.
 * Which approach a dive's cover uses is left to milestone 9.
 */
export const pinCoverPlacements=Object.freeze({
  1:Object.freeze({steps:Object.freeze([12256,12258,12260,12262]),placement:at(0,25,180)}),
  2:Object.freeze({steps:Object.freeze([12266,12268,12270,12272]),placement:at(0,70,180)}),
  3:Object.freeze({steps:Object.freeze([12276,12278,12280,12282]),placement:at(-13,160,180)}),
  4:Object.freeze({steps:Object.freeze([12286,12288,12290,12292]),placement:at(12,65,180)}),
});

/**
 * UNVERIFIED: HFSM-BLUEPRINT §6.1: user-approved 2026-11-25 pick-up stand-ins (docs/animations/pick-up-source-packet.md,
 * decision log §38). Long steps 1 lift, 2 pull, 3 stand-up, 4 counter (face up: he hits back; face down: into the back
 * hold), 5 half (left sitting or kneeling); short form 1 lift, 2 stand-up, 3 counter for a sitting or kneeling opponent.
 * The long placements are the ground placement review's step-1 fits (decision 7); the face-up short form shares them,
 * the face-down short form is a mesh fit (kneeling up moves the opponent's root 29 cm).
 */
export const pickUpConfig:PickUpConfig=Object.freeze({
  approaches:Object.freeze({
    1:Object.freeze({long:Object.freeze([12248,12174,12178,12182,12198] as const),short:Object.freeze([12206,12210,12214] as const),placement:at(6,76,90),shortPlacement:at(6,76,90)}),
    2:Object.freeze({long:Object.freeze([12250,12176,12180,12184,12200] as const),short:Object.freeze([12208,12212,12216] as const),placement:at(-6,76,270),shortPlacement:at(-6,76,270)}),
    3:Object.freeze({long:Object.freeze([12254,12188,12192,12196,12225] as const),short:Object.freeze([12233,12237,12241] as const),placement:at(-23,75,90),shortPlacement:at(-31,99,90)}),
    4:Object.freeze({long:Object.freeze([12252,12186,12190,12194,12223] as const),short:Object.freeze([12231,12235,12239] as const),placement:at(22,76,270),shortPlacement:at(31,99,270)}),
  }),
});

export const groundFiles:readonly number[]=Object.freeze([
  groundClipConfig.setup,
  ...[...groundClipConfig.rollover.faceDown,...groundClipConfig.rollover.faceUp].flatMap(pair=>[pair.actor,pair.receiver]),
  ...Object.values(groundClipConfig.drag).flatMap(drag=>[drag!.entry,drag!.loop,drag!.letGo]).flatMap(pair=>[pair.actor,pair.receiver]),
  ...Object.values(pickUpConfig.approaches).flatMap(approach=>[...approach.long,...approach.short]).flatMap(actor=>[actor,actor+1]),
].sort((a,b)=>a-b));
