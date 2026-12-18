/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/strikeClips.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { clipLoader, groundDragFiles, locomotionFiles, packageKFiles, sharedMatFiles } from "./animations";
import type { ClipBytes } from "./animations";
import type { AnimationClip, ClipLibrary } from "@/game/combat/animation";
import type { AttackCatalog, AttackMove } from "@/game/combat/attackSelection";
import { availableAttack } from "@/game/combat/attackSelection";
import { DIRECT_CHAIN_SLOTS } from "@/game/combat/grappleRules";
import { groundStrikeSlots } from "./groundStrikes";
import { PICK_UP_FILES } from "./pickUp";
import { RUN_HURDLE_FILE, STEP_OVER_FILE } from "./stepOver";
import type { ResolvedMoveset } from "./types";
import { perchGrabSlots, whipCatchSlots } from "./whipCatches";

export const soloStrikeSlots:readonly number[]=Object.freeze([172,173,174,175,186,188,190,192,194,196,198,200,202,204,205,217]);
export const strikeCounterSlots:readonly number[]=Object.freeze([180,181,182,183,184,185,187,189,191,193,195,197,199,201,203]);
export const tauntSlots:readonly number[]=Object.freeze([227,228,229,230,231,232,235]);
export const evasionSlots:readonly number[]=Object.freeze([208]);
const recoveryFiles=[
  12556,12557,12562,12563, // Standing stuns, 50/51.
  ...Array.from({length:24},(_,i)=>12877+i),12202,12227,12520,12521, // Lying poses, 49.
  12153,12158,12220,12245,12157, // Get-up phases, 79 (12153 is also used by 78).
  12135,12136,12137,12139,12140,12204,12229, // Mat roll-away, 153 (ROLLAWAY-153-SPEC RA-D14).
  12141,12142, // VPG design: ROLLAWAY-153-SPEC RA-D8.
  12076,12081, // Tree of woe loop and drop, 52.
];
const sharedFiles=[...locomotionFiles,...packageKFiles,11858,11859,11877,11878,11879,11880,11881,11882,11887,11892,11893,11905,11906,11907,11908,
  11888,11889, // VPG design: KICK-CATCH-SPEC KC-D1.
  12105,12106,12107,12108,12626,12627, // VPG design: DIVES-AND-PINS-SPEC DV-D12.
  // VPG design: GROUND-STRIKES-SPEC GS-D11. State-99 ground-strike reactions (12204 / 12229 are listed for RA-D14).
  12205,12218,12219,12230,12243,12244,12901,12902,12903,12904,12905,12906,
  // VPG design: LOCKUP-SPINS-SPEC SP-D5/SP-D6. Standing spins and the floor fit need samples at pick time.
  11929,11930,11933,11934,11935,11936,11937,11938,
  11981,11982,11983,11984,12074,12075,11890,11891,13072,13073,13074,13075,12912,12913,16870,16871,
  11746,11747,11748,11749,...Array.from({length:24},(_,i)=>11797+i),
  ...Array.from({length:6},(_,i)=>11863+i),...Array.from({length:6},(_,i)=>11870+i),
  ...Array.from({length:10},(_,i)=>12531+i),12575,12576,12543,12544,
  ...Array.from({length:10},(_,i)=>12565+i),...Array.from({length:10},(_,i)=>12579+i),12603,12168,...recoveryFiles,...sharedMatFiles,...groundDragFiles,
  // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D15. Preload the 64 pick-up files and 11979/11980.
  ...PICK_UP_FILES,STEP_OVER_FILE,RUN_HURDLE_FILE];

export function strikeClipFiles(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog):readonly number[] {
  const files=new Set(sharedFiles);
  for(const moveset of movesets) {
    const addPair=(move:AttackMove)=>{
      files.add(move.master.actorFile);files.add(move.master.receiverFile);
      if(move.record.flags&0x600 || move.record.endsInPin) {
        const continuationSlot=moveset.slots.get(move.slot)?.continuationSlot;
        const continuation=continuationSlot?availableAttack(moveset,continuationSlot,catalog):null;
        if(continuation){files.add(continuation.master.actorFile);files.add(continuation.master.receiverFile);}
      }
    };
    // VPG design: GROUND-STRIKES-SPEC GS-D11. Ground strikes 209-216 are solo actor clips too.
    for(const slot of [...soloStrikeSlots,...groundStrikeSlots,...tauntSlots,...evasionSlots,207,219]) {
      const move=availableAttack(moveset,slot,catalog);
      // MOVE-SYSTEM §§8.4, 10: solo strikes and taunts use only the actor file.
      if(move)files.add(move.master.actorFile);
    }
    const addDirectLink=(move:AttackMove)=>{
      // ITEM3-BATCH2-CONTRACT-AUDIT Slice 3: prepareChainedLink starts a direct link synchronously, so preload it
      // (Special Back Grapple, record 856 → slot 81) and its giant fallback.
      // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D9 / ITEM3-BATCH5-CONTRACT-AUDIT §3. As in chainedCandidates,
      // back-Special 81 falls back to 161 and the other direct links (e.g. 574/835 → 70) to 159.
      const linkSlot=move.record.linkSlot;
      if(!DIRECT_CHAIN_SLOTS.has(linkSlot))return;
      const linked=availableAttack(moveset,linkSlot,catalog);
      if(!linked)return;
      addPair(linked);
      if(!linked.record.worksOnGiant) {
        const fallback=availableAttack(moveset,linkSlot===81?161:159,catalog);
        if(fallback)addPair(fallback);
      }
    };
    for(const slot of strikeCounterSlots) {
      const move=availableAttack(moveset,slot,catalog);
      if(!move)continue;
      addPair(move);
      addDirectLink(move);
    }
    // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D9.
    for(const slot of whipCatchSlots) {
      const catcher=availableAttack(moveset,slot,catalog);
      if(catcher)files.add(catcher.master.actorFile);
      const throwing=availableAttack(moveset,slot+1,catalog);
      if(!throwing)continue;
      addPair(throwing);
      addDirectLink(throwing);
    }
    for(const slot of perchGrabSlots) {
      const move=availableAttack(moveset,slot,catalog);
      if(move)addPair(move);
    }
  }
  return Object.freeze([...files].sort((a,b)=>a-b));
}
export interface StrikeClipLibrary extends ClipLibrary {
  load(files:readonly number[]):Promise<void>;
}

export async function loadStrikeClips(movesets:readonly ResolvedMoveset[],catalog:AttackCatalog,bytes?:ClipBytes):Promise<StrikeClipLibrary> {
  const decode=clipLoader(bytes),clips=new Map<number,AnimationClip>();
  const load=async(files:readonly number[])=>{
    const entries=await Promise.all(files.filter(file=>!clips.has(file)).map(async file=>[file,await decode(file)] as const));
    for(const [file,clip] of entries)clips.set(file,clip);
  };
  await load(strikeClipFiles(movesets,catalog));
  return {load,get:file=>{const clip=clips.get(file);if(!clip)throw new Error(`Animation file ${file} is not loaded for these movesets`);return clip;}};
}
