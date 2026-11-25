/**
 * Data adapter module. Teaching focus: how source data becomes typed, validated and stable before game rules consume it.
 * File: src/data/combat/lockup.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { FrontLockupConfig } from "@/game/combat/frontLockup";
import { movementData, ringGeometry } from "./movement";

const range=(from:number,to:number,step=1)=>Array.from({length:(to-from)/step+1},(_,i)=>from+i*step);

/**
 * UNVERIFIED: HFSM-BLUEPRINT §§5.2–5.3: user-approved 2026-11-23 stand-ins from the grapple source packet
 * (docs/animations/grapple-source-packet.md). Files are embedded-GLB-verified identities; timing lives in
 * animations.ts. The placement is the recovered front-grapple constant (63 units, turn 512) carried by every
 * catalog move that starts in the lock-up pose; the contact band is mesh-calibrated on 11892/11893.
 */
export const frontLockupConfig:FrontLockupConfig=Object.freeze({
  lockup:Object.freeze({actor:11905,receiver:11906}),
  release:Object.freeze({actor:11907,receiver:11908}),
  placement:Object.freeze({distance:63,yaw:180}),
  /**
   * UNVERIFIED: HFSM-BLUEPRINT §§5.2–5.3: user-approved 2026-11-24 back-hold stand-ins from the back-grapple source
   * packet (docs/animations/back-grapple-source-packet.md). 11909/11910 loop in the pose 53 source-placed back moves
   * start from; the placement is fitted to those moves' first frames (their own raw constant is 16 units, turn 0,
   * but the lock-up clips are exported from a different origin). Release 11911/11912 ends with the pair apart.
   */
  back:Object.freeze({
    lockup:Object.freeze({actor:11909,receiver:11910}),
    release:Object.freeze({actor:11911,receiver:11912}),
    placement:Object.freeze({distance:47,yaw:0}),
  }),
  contact:Object.freeze({minAhead:56,maxAhead:94,maxLateral:30}),
  corners:ringGeometry.corners,
  cornerRadius:movementData.cornerRadii[1],
});

export const frontLockupFiles:readonly number[]=Object.freeze([11905,11906,11907,11908,11909,11910,11911,11912]);

/**
 * In-ring lock-up preload: the front table (REVERSALS §4.2), the four derived reversal variants after each
 * reversible base (§3.2) and the front finisher steal, slot 70; then the back table 73–80, the back special and
 * steal 81 and the defender's own back counters 84/85 (§3.1). Links into 73–80 reach the same back table.
 * Giant substitutions (159–162), turnbuckle and apron families are excluded.
 */
export const frontLockupPreloadSlots:readonly number[]=Object.freeze([
  1,2,3,4,...range(5,60,5),...range(5,60,5).flatMap(base=>range(base+1,base+4)),70,
  ...range(73,81),84,85,
]);
