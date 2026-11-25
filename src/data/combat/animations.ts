/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/animations.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import catalog from "#data/animations/animations.json";
import fileMap from "#data/animations/animation-file-map.json";
import engineText from "#data/reference/no-mercy/nm-engine-animations.csv?raw";
import { requireAsset } from "../assets";
import type { AnimationClip, ClipLibrary } from "@/game/combat/animation";
import type { Vec3 } from "@/game/combat/geometry";
import { numericClip } from "./clips";
import { csvNumber, researchCsv } from "./researchCsv";
import { moveRecords } from "./records";
import { animationTimings } from "./timing";
import type { AnimationTiming } from "./types";

const byId=new Map(catalog.animations.map(clip=>[clip.id,clip]));
const identities=new Map<number,string>();
function identify(file:number,id:string):void {
  const previous=identities.get(file);
  if (previous && previous!==id) throw new Error(`Ambiguous animation file ${file}: ${previous}/${id}`);
  if (!byId.has(id)) throw new Error(`Animation file ${file} refers to missing catalog id ${id}`);
  identities.set(file,id);
}
for (const entry of fileMap.animations) {
  if (identities.has(entry.file)) throw new Error(`Duplicate explicit animation file ${entry.file}`);
  identify(entry.file,entry.clipId);
}
let linkedMoveFiles=0;
for (const clip of catalog.animations) for (const use of clip.moves ?? []) {
  const record=moveRecords.get(use.record);
  if (!record) throw new Error(`Clip ${clip.id} refers to missing record ${use.record}`);
  const file=use.role==="actor" ? record.actorFile : record.receiverFile;
  if (file===null) throw new Error(`No ${use.role} file for record ${use.record}`);
  if (!identities.has(file)) linkedMoveFiles++;
  identify(file,clip.id);
}
export const moveFileMappingCount=linkedMoveFiles;
export const animationFileIds:ReadonlyMap<number,string>=identities;
const engineTiming=new Map(researchCsv(engineText).map(row=>[csvNumber(row,"anim_id"),row]));
type FallbackSource="grab-fallback"|"lockup-fallback"|"recovery-fallback"|"mat-fallback";
interface FallbackTiming { readonly length:number; readonly endCode:number; readonly endTurn:number; readonly source:FallbackSource }
const fallback=(source:FallbackSource,length:number,endCode=1,endTurn=0):FallbackTiming=>Object.freeze({length,endCode,endTurn,source});
const fallbackTimings:ReadonlyMap<number,FallbackTiming>=new Map([
  // UNVERIFIED: HFSM-BLUEPRINT §5.2: source timing rows are absent. Spec clocks and the
  // approved missed-grab -> 48 stand-in; end code 1 encodes that fallback, with no added end turn.
  [11892,fallback("grab-fallback",22)],[11893,fallback("grab-fallback",34)],
  // UNVERIFIED: HFSM-BLUEPRINT §5.3: user-approved 2026-11-23 stand-ins (docs/animations/grapple-source-packet.md).
  // No source timing rows: lock-up 11905/11906 loops on its 30 baked half-frames; release 11907/11908 plays its 26,
  // ending standing (end code 1) with no added turn.
  [11905,fallback("lockup-fallback",30)],[11906,fallback("lockup-fallback",30)],
  [11907,fallback("lockup-fallback",26)],[11908,fallback("lockup-fallback",26)],
  // UNVERIFIED: HFSM-BLUEPRINT §5.3: user-approved 2026-11-24 back-hold stand-ins (docs/animations/back-grapple-source-packet.md).
  // No source timing rows: back hold 11909/11910 loops on its 30 baked half-frames; release 11911/11912 plays its 38,
  // ending standing (end code 1). End turns are fitted to the standing stance and stated in the CSV convention
  // (engineYaw gives actor -9°, receiver +167°: the receiver ends facing the grabber).
  [11909,fallback("lockup-fallback",30)],[11910,fallback("lockup-fallback",30)],
  [11911,fallback("lockup-fallback",38,1,9)],[11912,fallback("lockup-fallback",38,1,-167)],
  // UNVERIFIED: HFSM-BLUEPRINT §7.2: user-approved 2026-11-23 stand-ins (docs/animations/recovery-source-packet.md).
  // No source timing rows. Lying poses 25–28 loop on their baked half-frames and carry their own lying code as
  // end code, as poses 1–24 do in the engine CSV. Sitting get-ups 12220/12245 play their baked half-frames to the
  // kneel and end like every CSV get-up (end code 2). 12220's +110° end turn is the GLB fit to the kneel pose,
  // stated in the research CSVs' sign convention like every other value here (converted by engineYaw below).
  [12202,fallback("recovery-fallback",42,44)],[12227,fallback("recovery-fallback",42,45)],
  [12520,fallback("recovery-fallback",30,46)],[12521,fallback("recovery-fallback",30,47)],
  [12220,fallback("recovery-fallback",30,2,110)],[12245,fallback("recovery-fallback",24,2)],
  // UNVERIFIED: HFSM-BLUEPRINT §6.1: user-approved 2026-11-24 rollover stand-ins (docs/animations/ground-placement-review.md).
  // No source timing rows: each pair plays its baked half-frames (approaches 1 and 3: 32, 2 and 4: 24). The actor ends
  // standing (code 1); the opponent ends lying face up (code 20) after "rolling the target over", face down (21) after
  // "the other way", in the opposite lying pose turned 180° (fitted to within 0.5–2.9 cm).
  ...[12358,12360,12362,12364,12366,12368,12370,12372].flatMap((actor,i)=>{
    const length=i%2 ? 24 : 32,code=i<4 ? 20 : 21;
    return [[actor,fallback("mat-fallback",length)],[actor+1,fallback("mat-fallback",length,code,180)]] as const;
  }),
  // UNVERIFIED: HFSM-BLUEPRINT §6.4: user-approved 2026-11-25 drag stand-ins (docs/animations/drag-source-packet.md).
  // No source timing rows: approaches 1–4 (face up head, face up feet, face down head, face down feet) play their baked
  // half-frames: step 1 entry 22, step 2 loop 26 (one cycle), step 3 let-go 10. The actor's let-go ends standing (code
  // 1); every receiver clip keeps his lying code (20 face up, 21 face down) with no end turn.
  // UNVERIFIED: HFSM-BLUEPRINT §6.1: user-approved 2026-11-25 pick-up stand-ins (docs/animations/pick-up-source-packet.md).
  // No source timing rows: every step plays its baked half-frames. Endings carry the next state's end code (1 → 48, 3 →
  // 51 doubled over, 44/45 sitting/kneeling) and the end turn fitted to that state's first pose, in the CSV convention.
  // [file, length, end code, end turn]
  ...([
    [12174,26,1,0],[12175,26,1,0],[12176,26,1,0],[12177,26,1,0],[12178,22,1,-86],[12179,22,1,156],[12180,22,1,89],[12181,22,1,155],
    [12182,26,3,-75],[12183,20,1,-163],[12184,26,3,80],[12185,20,1,173],[12186,26,1,0],[12187,26,1,0],[12188,26,1,0],[12189,26,1,0],
    [12190,20,1,84],[12191,20,1,-20],[12192,18,1,-81],[12193,18,1,-21],[12194,18,1,90],[12195,18,1,1],[12196,18,1,-89],[12197,18,1,1],
    [12198,22,1,-3],[12199,22,44,0],[12200,22,1,0],[12201,22,44,0],[12206,28,1,0],[12207,28,1,0],[12208,28,1,0],[12209,28,1,0],
    [12210,22,1,-86],[12211,22,1,156],[12212,22,1,89],[12213,22,1,155],[12214,26,3,-75],[12215,20,1,-163],[12216,26,3,80],[12217,20,1,173],
    [12223,28,1,0],[12224,26,45,2],[12225,26,1,-3],[12226,26,45,2],[12231,24,1,0],[12232,24,1,0],[12233,24,1,0],[12234,24,1,0],
    [12235,22,1,85],[12236,22,1,-23],[12237,22,1,-83],[12238,22,1,-23],[12239,14,1,90],[12240,14,1,3],[12241,14,1,-89],[12242,14,1,3],
    [12248,18,1,0],[12249,18,1,0],[12250,16,1,0],[12251,16,1,0],[12252,16,1,0],[12253,16,1,0],[12254,16,1,0],[12255,16,1,0],
  ] as const).map(([file,length,code,turn])=>[file,fallback("mat-fallback",length,code,turn)] as const),
  ...[12326,12334,12342,12350].flatMap((base,i)=>{
    const code=i<2 ? 20 : 21;
    return [[0,22],[2,26],[4,10]].flatMap(([offset,length])=>[
      [base+offset,fallback("mat-fallback",length)],[base+offset+1,fallback("mat-fallback",length,code)],
    ] as const);
  }),
]);
/**
 * The research CSVs measure end turns in the opposite rotational sense to the exported GLBs and the engine's
 * yaw (a positive yaw turns +Z toward +X about +Y). Every clip end applies `yaw += endTurn`, so convert once
 * here. User-approved 2026-11-23 from the recovery source packet's continuity evidence (decision log §27).
 * Written so that 0 stays +0.
 */
export function engineYaw(csvEndTurn:number):number { return csvEndTurn===0 ? 0 : -csvEndTurn; }
const jointNames=catalog.skeleton.map(joint=>joint.node);
export const jointParents:readonly number[]=Object.freeze(catalog.skeleton.map(joint=>joint.parent===null ? -1 : jointNames.indexOf(joint.parent)));
export const locomotionFiles:readonly number[]=Object.freeze([
  ...Array.from({length:7},(_,i)=>11737+i),...Array.from({length:42},(_,i)=>11752+i),
  11795,11796,11835,11836,11839,11840,11841,11842,11846,11847,11860,11953,11954,12519,
]);

export interface ClipDefinition {
  readonly file:number;
  readonly id:string;
  readonly path:string;
  readonly playedHalfFrames:number;
  readonly length:number;
  readonly endCode:number;
  readonly endTurn:number;
  readonly locationCode:number|null;
  readonly timingSource:"move-csv"|"engine-csv"|FallbackSource;
  readonly events:AnimationTiming|null;
  readonly placement:{ readonly translation:Vec3; readonly yaw:number; readonly status:string }|null;
}

/** The reason clipDefinition would reject a file, without throwing. */
export function clipGap(file:number):"identity"|"timing"|null {
  if (!identities.has(file)) return "identity";
  return animationTimings.has(file) || engineTiming.has(file) || fallbackTimings.has(file) ? null : "timing";
}

export function clipDefinition(file:number):ClipDefinition {
  const gap=clipGap(file);
  if (gap==="identity") throw new Error(`Animation file ${file} has no verified GLB identity`);
  if (gap==="timing") throw new Error(`Animation file ${file} has no gameplay timing`);
  const id=identities.get(file)!,clip=byId.get(id)!;
  const moveTiming=animationTimings.get(file),engine=engineTiming.get(file);
  const stand=fallbackTimings.get(file);
  const p=clip.placement;
  return Object.freeze({
    file,id,path:`assets/animations/${clip.path}`,playedHalfFrames:clip.played_half_frames,
    length:moveTiming?.length ?? (engine ? csvNumber(engine,"length_updates") : stand!.length),
    endCode:moveTiming?.endCode ?? (engine ? csvNumber(engine,"end_code") : stand!.endCode),
    endTurn:engineYaw(moveTiming?.endTurn ?? (engine ? csvNumber(engine,"end_turn_units")*360/4096 : stand!.endTurn)),
    locationCode:moveTiming?.locationCode ?? null,
    timingSource:moveTiming ? "move-csv" : engine ? "engine-csv" : stand!.source,
    events:moveTiming ?? null,
    placement:p ? Object.freeze({translation:Object.freeze({x:p.translation_m[0]*100,y:p.translation_m[1]*100,z:p.translation_m[2]*100}),yaw:p.yaw_degrees,status:p.status}) : null,
  });
}

export type ClipBytes=(repoPath:string)=>Promise<ArrayBuffer>;
async function fetchClip(repoPath:string):Promise<ArrayBuffer> {
  const response=await fetch(requireAsset(repoPath));
  if (!response.ok) throw new Error(`Cannot load ${repoPath}: ${response.status}`);
  return response.arrayBuffer();
}

export function clipLoader(bytes:ClipBytes=fetchClip):(file:number)=>Promise<AnimationClip> {
  const cache=new Map<number,Promise<AnimationClip>>();
  return file=>{
    let pending=cache.get(file);
    if (!pending) {
      const definition=clipDefinition(file);
      pending=bytes(definition.path).then(buffer=>numericClip(buffer,definition,jointNames));
      cache.set(file,pending);
      pending.catch(()=>cache.delete(file));
    }
    return pending;
  };
}

/** Explicit file identities only; no runtime name matching or guessed aliases. */
export async function loadLocomotionClips(bytes:ClipBytes=fetchClip):Promise<ClipLibrary> {
  const load=clipLoader(bytes);
  const clips=await Promise.all(locomotionFiles.map(async file=>[file,await load(file)] as const));
  const loaded=new Map<number,AnimationClip>(clips);
  return {get(file) {
    const clip=loaded.get(file);
    if (!clip) throw new Error(`Animation file ${file} is not loaded`);
    return clip;
  }};
}
