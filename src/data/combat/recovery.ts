/**
 * Data adapter module. Teaching focus: how source data becomes typed, validated and stable before game rules consume it.
 * File: src/data/combat/recovery.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { RecoveryClipConfig } from "@/game/combat/recoverySelection";

/**
 * UNVERIFIED: HFSM-BLUEPRINT §§7.1–7.2: user-approved 2026-11-23 stand-ins from the recovery source packet
 * (docs/animations/recovery-source-packet.md). Every file is an embedded-GLB-verified identity; timing lives in
 * animations.ts (engine CSV rows, or the recovery fallback for 12202/12227/12520/12521 and 12220/12245).
 */
export const recoveryClipConfig:RecoveryClipConfig=Object.freeze({
  // Poses 1–24 (12877–12900) carry end codes 20–43 in the engine CSV; poses 25–28 matched every 44–47 ending.
  lyingPoses:Object.freeze([...Array.from({length:24},(_,i)=>12877+i),12202,12227,12520,12521]),
  getUp:Object.freeze({faceUp:12153,faceDown:12158,sitting:12220,sittingFaceDown:12245}),
  standUp:12157,
  // Dazed kind 3 is the state CSV's sample clip for 50 and a seamless loop; kind 4 starts on its first pose.
  dazed:Object.freeze({waiting:Object.freeze({file:12558,loop:true,rootMotion:false}),recovering:Object.freeze({file:12559,loop:false,rootMotion:true})}),
  // Every code-3 ending starts 12562; it does not loop, so its final pose holds until the stun timer expires.
  doubledOver:Object.freeze({waiting:Object.freeze({file:12562,loop:false,rootMotion:true}),recovering:Object.freeze({file:12563,loop:false,rootMotion:true})}),
});

export const recoveryFiles:readonly number[]=Object.freeze([
  ...recoveryClipConfig.lyingPoses,...Object.values(recoveryClipConfig.getUp),recoveryClipConfig.standUp,
  ...[recoveryClipConfig.dazed,recoveryClipConfig.doubledOver].flatMap(plan=>[plan.waiting.file,plan.recovering.file]),
].sort((a,b)=>a-b));
