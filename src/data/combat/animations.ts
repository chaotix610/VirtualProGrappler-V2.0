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
import { DEGREES } from "@/game/combat/geometry";
import type { Vec3 } from "@/game/combat/geometry";
import { numericClip } from "./clips";
import { csvNumber, researchCsv } from "./researchCsv";
import { moveRecords } from "./records";
import { animationTimings } from "./timing";
import type { AnimationTiming } from "./types";
import { jointNames } from "./skeleton";
export { jointParents } from "./skeleton";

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
// UNVERIFIED: HFSM-BLUEPRINT §5.2: source timing rows are absent. Spec clocks and the
// approved missed-grab -> 48 stand-in; end code 1 encodes that fallback, with no added end turn.
const grabFallbacks:ReadonlyMap<number,{length:number;endCode:number}>=new Map([
  [11892,{length:22,endCode:1}],[11893,{length:34,endCode:1}],
  // UNVERIFIED: apron-lockup-m9-packet §8.4, authored half-frame clocks.
  [11902,{length:26,endCode:1}],[11903,{length:34,endCode:1}],
]);
// UNVERIFIED: HFSM-BLUEPRINT §5.3: approved front lock-up and release clocks.
const lockupFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn?:number}>=new Map([
  [11905,{length:30,endCode:0}],[11906,{length:30,endCode:0}],
  [11907,{length:26,endCode:1}],[11908,{length:26,endCode:1}],
  // UNVERIFIED: back-corner-counter-packet §7.1–2, 7–9. Authored half-frame clocks and engine release turns.
  [11909,{length:30,endCode:0}],[11910,{length:30,endCode:0}],
  [11911,{length:38,endCode:1}],[11912,{length:38,endCode:1,endTurn:180}],
  [11913,{length:30,endCode:0}],[11914,{length:30,endCode:0}],
  [11917,{length:24,endCode:0}],[11918,{length:24,endCode:0}],
  [11919,{length:42,endCode:1}],[11920,{length:42,endCode:1,endTurn:180}],
  // UNVERIFIED: apron-lockup-m9-packet §8.1–2, authored half-frame clocks and release turns.
  [11921,{length:30,endCode:0}],[11922,{length:30,endCode:0}],
  [11923,{length:16,endCode:1,endTurn:0}],[11924,{length:33,endCode:1,endTurn:0}],
  [11925,{length:30,endCode:0}],[11926,{length:30,endCode:0}],
  [11927,{length:40,endCode:1,endTurn:0}],[11928,{length:34,endCode:1,endTurn:0}],
  // VPG design: LOCKUP-SPINS-SPEC SP-D1. Played half-frame clocks and measured engine end turns.
  [11929,{length:20,endCode:0,endTurn:109.5}],[11930,{length:20,endCode:0,endTurn:-70.5}],
  [11937,{length:20,endCode:0,endTurn:-70.0}],[11938,{length:20,endCode:0,endTurn:104.0}],
  [11933,{length:30,endCode:0,endTurn:-0.3}],[11934,{length:30,endCode:0,endTurn:-178.6}],
  [11935,{length:26,endCode:0,endTurn:0.5}],[11936,{length:26,endCode:0,endTurn:-179.9}],
  // VPG design: TEST-OF-STRENGTH-SPEC TS-D1–D3. Baked half-frame clocks.
  [11945,{length:48,endCode:0}],[11946,{length:48,endCode:0}],
  [11947,{length:50,endCode:0}],[11948,{length:50,endCode:0}],
  [11949,{length:194,endCode:0}],[11950,{length:194,endCode:0}],
]);
// UNVERIFIED: HFSM-BLUEPRINT §7.2: recovery-source-packet clocks and endings.
// The authored turn stand-ins are already expressed in engine yaw.
const recoveryFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
  [12202,{length:42,endCode:44,endTurn:0}],[12227,{length:42,endCode:45,endTurn:0}],
  [12520,{length:30,endCode:46,endTurn:0}],[12521,{length:30,endCode:47,endTurn:0}],
  [12220,{length:30,endCode:2,endTurn:-110}],[12245,{length:24,endCode:2,endTurn:0}],
  // UNVERIFIED: ROLLAWAY-153-SPEC RA-D8.
  [12141,{length:44,endCode:20,endTurn:0}],[12142,{length:44,endCode:20,endTurn:0}],
]);
// UNVERIFIED: elevated-corner-whip-packet §6 PK-D1/D2/D8/D9, baked half-frame
// clocks for the paired climbs, corner whip start and approved block outcome.
const packageKFallbacks = new Map<number, {length:number;endCode:number}>([
  [11991,{length:34,endCode:0}],[11992,{length:34,endCode:0}],
  [11993,{length:98,endCode:1}],[11994,{length:98,endCode:1}],
  [12099,{length:80,endCode:0}],[12100,{length:80,endCode:0}],
  [12101,{length:112,endCode:0}],[12102,{length:112,endCode:0}],
]);
export const packageKFiles:readonly number[]=Object.freeze([...packageKFallbacks.keys()]);
// UNVERIFIED: Package H inc 2. GLB played half-frames, with kind 5's endings
// from its sample-identical records 717/718. Turns below use engine yaw.
const ringPositionFallbacks = new Map<number, {length:number;endCode:number;endTurn?:number}>([
  [11890,{length:38,endCode:1}],[11891,{length:44,endCode:3}],
  [13072,{length:54,endCode:1}],[13073,{length:54,endCode:22}],
  // UNVERIFIED: APRON-AND-POST22-DECISIONS AG-D2
  [13074,{length:26,endCode:1}],[13075,{length:26,endCode:23}],
  [12912,{length:47,endCode:1,endTurn:60.1}],[12913,{length:47,endCode:22,endTurn:0.7}],
  [11981,{length:28,endCode:0}],[11982,{length:28,endCode:0}],
  [11983,{length:25,endCode:1,endTurn:180}],[11984,{length:17,endCode:12}],
  // UNVERIFIED: rope-throw-roll-in-packet RT-D1/D3. Baked half-frame clocks and fitted engine yaw.
  [11995,{length:46,endCode:1,endTurn:180}],[11996,{length:60,endCode:46,endTurn:-100}],
  [11997,{length:48,endCode:1,endTurn:180}],[11998,{length:54,endCode:46,endTurn:-71}],
  [12074,{length:64,endCode:1}],[12075,{length:64,endCode:10}],
  [12076,{length:44,endCode:10}],[12081,{length:28,endCode:21,endTurn:-155}],
  ...packageKFallbacks,
]);
// UNVERIFIED: HANDLING-STATES-SPEC HS-D10. The six carry arrival finishes have no timing row:
// length = samples - 1, end codes from the nearest end-code clip (handling-states-packet §3.5), no end turn.
const carryFinishFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
  [13479,{length:46,endCode:0,endTurn:0}],[13480,{length:60,endCode:24,endTurn:0}],
  [13469,{length:42,endCode:0,endTurn:0}],[13470,{length:42,endCode:46,endTurn:0}],
  [13489,{length:54,endCode:0,endTurn:0}],[13490,{length:40,endCode:3,endTurn:0}],
]);
// UNVERIFIED: Package H inc 1 inferred surface transition.
const engineLocationCodes: ReadonlyMap<number, number> = new Map([
  [12110, 3], [12120, 3], [12111, 2], [12128, 2], [12121, 1], [12122, 1], [11853, 1],
  [12109, 0], [12119, 0],
  // UNVERIFIED: Package H inc 2 D3 receiver surfaces.
  [11891, 2], [13073, 2], [12913, 2],
  // UNVERIFIED: apron-lockup-m9-packet §8.10, both selected falls land on the floor.
  [12143, 2], [12144, 2],
  // UNVERIFIED: rope-throw-roll-in-packet RT-D3. Receiver lands on the destination surface.
  [11996, 2], [11998, 1],
  // UNVERIFIED: ROLLAWAY-153-SPEC RA-D8.
  [12141, 2], [12142, 2],
]);
type MatFallback={length:number;endCode:number;endTurn?:number};
// UNVERIFIED: Package G baked half-frames (no nm-engine-animations.csv row)
const packageGMatFallbacks:ReadonlyMap<number,MatFallback>=new Map([
  [12358,{length:32,endCode:2}],[12359,{length:32,endCode:46,endTurn:Math.PI}],
  [12360,{length:24,endCode:2}],[12361,{length:24,endCode:46,endTurn:Math.PI}],
  [12362,{length:32,endCode:2}],[12363,{length:32,endCode:46,endTurn:Math.PI}],
  [12364,{length:24,endCode:2}],[12365,{length:24,endCode:46,endTurn:Math.PI}],
  [12366,{length:32,endCode:2}],[12367,{length:32,endCode:47,endTurn:Math.PI}],
  [12368,{length:24,endCode:2}],[12369,{length:24,endCode:47,endTurn:Math.PI}],
  [12370,{length:32,endCode:2}],[12371,{length:32,endCode:47,endTurn:Math.PI}],
  [12372,{length:24,endCode:2}],[12373,{length:24,endCode:47,endTurn:Math.PI}],
  [12256,{length:16,endCode:0}],[12257,{length:16,endCode:0}],
  [12258,{length:30,endCode:0}],[12259,{length:30,endCode:0}],
  [12260,{length:30,endCode:46,endTurn:Math.PI}],[12261,{length:38,endCode:46}],
  [12262,{length:36,endCode:2}],[12263,{length:13,endCode:46}],
  [12266,{length:14,endCode:0}],[12267,{length:14,endCode:0}],
  [12268,{length:30,endCode:0}],[12269,{length:30,endCode:0}],
  // UNVERIFIED: docs/animations/pin-kickout-turn-packet.md (D9-D3, audited engine yaw).
  [12270,{length:30,endCode:46,endTurn:139.92188*DEGREES}],[12271,{length:30,endCode:46}],
  [12272,{length:58,endCode:2}],[12273,{length:58,endCode:46}],
  [12276,{length:18,endCode:0}],[12277,{length:18,endCode:0}],
  [12278,{length:30,endCode:0}],[12279,{length:30,endCode:0}],
  // UNVERIFIED: docs/animations/pin-kickout-turn-packet.md (D9-D3, audited engine yaw).
  [12280,{length:30,endCode:47,endTurn:-20.39025*DEGREES}],[12281,{length:30,endCode:46}],
  [12282,{length:45,endCode:2,endTurn:-Math.PI/2}],[12283,{length:26,endCode:46}],
  [12286,{length:20,endCode:0}],[12287,{length:20,endCode:0}],
  [12288,{length:30,endCode:0}],[12289,{length:30,endCode:0}],
  // UNVERIFIED: docs/animations/pin-kickout-turn-packet.md (D9-D3, audited engine yaw).
  [12290,{length:27,endCode:46,endTurn:-137.64157*DEGREES}],[12291,{length:27,endCode:46}],
  [12292,{length:58,endCode:2}],[12293,{length:36,endCode:46}],
]);
// UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D1 (identified by motion). Ground drag
// entry/loop/let-go pairs by (faceDown, atHead): face up head 12326, face up feet 12334,
// face down head 12342, face down feet 12350; loop = entry + 2, let-go = entry + 4, receiver = actor + 1.
// The short variants 12332/12333, 12340/12341, 12348/12349 and 12356/12357 stay unused.
// UNVERIFIED: continuity-and-mat-gaps-packet MATREC-D3. Baked half-frame clocks (no
// nm-engine-animations.csv / nm-move-timing.csv row): entry 22, loop 26, let-go 10; end turn 0;
// let-go actor end code 2, let-go receiver 20 (face up) / 21 (face down).
const groundDragFallbacks:ReadonlyMap<number,MatFallback>=new Map([
  [12326,{length:22,endCode:0}],[12327,{length:22,endCode:0}],
  [12328,{length:26,endCode:0}],[12329,{length:26,endCode:0}],
  [12330,{length:10,endCode:2}],[12331,{length:10,endCode:20}],
  [12334,{length:22,endCode:0}],[12335,{length:22,endCode:0}],
  [12336,{length:26,endCode:0}],[12337,{length:26,endCode:0}],
  [12338,{length:10,endCode:2}],[12339,{length:10,endCode:20}],
  [12342,{length:22,endCode:0}],[12343,{length:22,endCode:0}],
  [12344,{length:26,endCode:0}],[12345,{length:26,endCode:0}],
  [12346,{length:10,endCode:2}],[12347,{length:10,endCode:21}],
  [12350,{length:22,endCode:0}],[12351,{length:22,endCode:0}],
  [12352,{length:26,endCode:0}],[12353,{length:26,endCode:0}],
  [12354,{length:10,endCode:2}],[12355,{length:10,endCode:21}],
]);
const matFallbacks:ReadonlyMap<number,MatFallback>=new Map([...packageGMatFallbacks,...groundDragFallbacks]);
/** The 48 Package G rollover and pin files. Ground drag files are listed separately. */
export const sharedMatFiles:readonly number[]=Object.freeze([...packageGMatFallbacks.keys()]);
/** The 24 ground drag entry, loop and let-go files, ascending. */
export const groundDragFiles:readonly number[]=Object.freeze([...groundDragFallbacks.keys()].sort((a,b)=>a-b));
export const locomotionFiles:readonly number[]=Object.freeze([
  ...Array.from({length:7},(_,i)=>11737+i),...Array.from({length:42},(_,i)=>11752+i),
  11795,11796,11835,11836,11839,11840,11841,11842,11846,11847,11860,11953,11954,11955,11956,11958,12055,12519,
  11745,11850,11851,11853,12109,12110,12111,12119,12120,12121,12122,12128,
  12147,12148,12149,12150,12050,12052,12056,12057,12058,12059,12060,
  12084,12085,12086,12087,12089,12090,12092,12093,12094,12095,12096,12097,12098,
  11909,11910,11911,11912,11913,11914,11917,11918,11919,11920,
  11902,11903,11921,11922,11923,11924,11925,11926,11927,11928,12559,
  12003,12004,12005,12143,12144,12625,
]);

export interface ClipDefinition {
  readonly file:number;
  readonly id:string;
  readonly path:string;
  readonly actorPath:string|null;
  readonly playedHalfFrames:number;
  readonly length:number;
  readonly endCode:number;
  readonly endTurn:number;
  readonly locationCode:number|null;
  readonly timingSource:"move-csv"|"engine-csv"|"grab-fallback"|"lockup-fallback"|"recovery-fallback"|"mat-fallback"|"ring-position-fallback"|"carry-fallback"|"kick-catch-fallback"|"dive-outcome-fallback"|"ground-reaction-fallback"|"pick-up-fallback";
  readonly events:AnimationTiming|null;
  readonly placement:{ readonly translation:Vec3; readonly yaw:number; readonly status:string }|null;
}

// UNVERIFIED: KICK-CATCH-SPEC KC-D1. No timing row exists: GLB played half-frames, stay (end code 0), no end turn.
const kickCatchFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
  [11888,{length:14,endCode:0,endTurn:0}],[11889,{length:14,endCode:0,endTurn:0}],
]);

// UNVERIFIED: DIVES-AND-PINS-SPEC DV-D12. No timing row: GLB played half-frames; 21/20 lying face down/up, 2 hands and knees.
const diveOutcomeFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
  [16585,{length:26,endCode:21,endTurn:0}],[16586,{length:34,endCode:2,endTurn:0}],[16595,{length:26,endCode:21,endTurn:0}],
  [16596,{length:34,endCode:2,endTurn:0}],[16605,{length:22,endCode:21,endTurn:0}],[16606,{length:36,endCode:2,endTurn:0}],
  [16610,{length:22,endCode:21,endTurn:0}],[16611,{length:36,endCode:2,endTurn:0}],[16615,{length:26,endCode:21,endTurn:0}],
  [16616,{length:34,endCode:2,endTurn:0}],[16620,{length:22,endCode:21,endTurn:0}],[16621,{length:30,endCode:2,endTurn:0}],
  [16625,{length:22,endCode:21,endTurn:0}],[16626,{length:34,endCode:2,endTurn:0}],[16634,{length:21,endCode:21,endTurn:0}],
  [16638,{length:24,endCode:20,endTurn:0}],[16642,{length:24,endCode:20,endTurn:0}],[16646,{length:28,endCode:20,endTurn:0}],
  [16650,{length:22,endCode:20,endTurn:0}],[16654,{length:40,endCode:21,endTurn:0}],[16658,{length:22,endCode:21,endTurn:0}],
  [16662,{length:48,endCode:21,endTurn:0}],[16666,{length:20,endCode:21,endTurn:0}],[16667,{length:32,endCode:2,endTurn:0}],
  [16671,{length:26,endCode:20,endTurn:0}],[16675,{length:24,endCode:20,endTurn:0}],[16679,{length:26,endCode:20,endTurn:0}],
]);

// UNVERIFIED: GROUND-STRIKES-SPEC GS-D6. No timing row: GLB played half-frames; end code from the end pose.
const groundReactionFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
  [12205,{length:26,endCode:20,endTurn:0}],[12219,{length:16,endCode:44,endTurn:0}],
  [12230,{length:18,endCode:21,endTurn:0}],[12244,{length:16,endCode:45,endTurn:0}],
]);

// UNVERIFIED: PICKUP-AND-STEPOVER-SPEC PS-D7. No timing rows: GLB samples - 1, fitted end turns (engine yaw).
const pickUpFallbacks:ReadonlyMap<number,{length:number;endCode:number;endTurn:number}>=new Map([
  [12174,{length:26,endCode:0,endTurn:0}],[12175,{length:26,endCode:0,endTurn:0}],
  [12176,{length:26,endCode:0,endTurn:0}],[12177,{length:26,endCode:0,endTurn:0}],
  [12178,{length:22,endCode:1,endTurn:86.4}],[12179,{length:22,endCode:4,endTurn:-178.9}],
  [12180,{length:22,endCode:1,endTurn:-89.1}],[12181,{length:22,endCode:4,endTurn:-177.9}],
  [12182,{length:26,endCode:3,endTurn:75.5}],[12183,{length:20,endCode:1,endTurn:162.6}],
  [12184,{length:26,endCode:3,endTurn:-79.5}],[12185,{length:20,endCode:1,endTurn:-173.4}],
  [12186,{length:26,endCode:0,endTurn:0}],[12187,{length:26,endCode:0,endTurn:0}],
  [12188,{length:26,endCode:0,endTurn:0}],[12189,{length:26,endCode:0,endTurn:0}],
  [12190,{length:20,endCode:1,endTurn:-83.5}],[12191,{length:20,endCode:4,endTurn:-0.9}],
  [12192,{length:18,endCode:1,endTurn:81.4}],[12193,{length:18,endCode:4,endTurn:-0.6}],
  [12194,{length:18,endCode:0,endTurn:-91.3}],[12195,{length:18,endCode:0,endTurn:-0.9}],
  [12196,{length:18,endCode:0,endTurn:89.4}],[12197,{length:18,endCode:0,endTurn:-0.8}],
  [12198,{length:22,endCode:1,endTurn:3.2}],[12199,{length:22,endCode:44,endTurn:-0.1}],
  [12200,{length:22,endCode:1,endTurn:-1.2}],[12201,{length:22,endCode:44,endTurn:-0.1}],
  [12206,{length:28,endCode:0,endTurn:0}],[12207,{length:28,endCode:0,endTurn:0}],
  [12208,{length:28,endCode:0,endTurn:0}],[12209,{length:28,endCode:0,endTurn:0}],
  [12210,{length:22,endCode:1,endTurn:86.4}],[12211,{length:22,endCode:4,endTurn:-178.9}],
  [12212,{length:22,endCode:1,endTurn:-89.1}],[12213,{length:22,endCode:4,endTurn:-177.9}],
  [12214,{length:26,endCode:3,endTurn:75.5}],[12215,{length:20,endCode:1,endTurn:162.6}],
  [12216,{length:26,endCode:3,endTurn:-79.5}],[12217,{length:20,endCode:1,endTurn:-173.4}],
  [12223,{length:28,endCode:1,endTurn:-0.5}],[12224,{length:26,endCode:45,endTurn:-2.5}],
  [12225,{length:26,endCode:1,endTurn:4}],[12226,{length:26,endCode:45,endTurn:-2.5}],
  [12231,{length:24,endCode:0,endTurn:0}],[12232,{length:24,endCode:0,endTurn:0}],
  [12233,{length:24,endCode:0,endTurn:0}],[12234,{length:24,endCode:0,endTurn:0}],
  [12235,{length:22,endCode:1,endTurn:-84.8}],[12236,{length:22,endCode:4,endTurn:0.5}],
  [12237,{length:22,endCode:1,endTurn:82.4}],[12238,{length:22,endCode:4,endTurn:0.4}],
  [12239,{length:14,endCode:0,endTurn:-87.7}],[12240,{length:14,endCode:0,endTurn:-2.5}],
  [12241,{length:14,endCode:0,endTurn:89.4}],[12242,{length:14,endCode:0,endTurn:-2.5}],
  [12248,{length:18,endCode:0,endTurn:0}],[12249,{length:18,endCode:0,endTurn:0}],
  [12250,{length:16,endCode:0,endTurn:0}],[12251,{length:16,endCode:0,endTurn:0}],
  [12252,{length:16,endCode:0,endTurn:0}],[12253,{length:16,endCode:0,endTurn:0}],
  [12254,{length:16,endCode:0,endTurn:0}],[12255,{length:16,endCode:0,endTurn:0}],
]);

/** The reason clipDefinition would reject a file, without throwing. */
export function clipGap(file:number):"identity"|"timing"|null {
  if (!identities.has(file)) return "identity";
  return animationTimings.has(file) || engineTiming.has(file) || grabFallbacks.has(file) || lockupFallbacks.has(file)
    || recoveryFallbacks.has(file) || matFallbacks.has(file) || ringPositionFallbacks.has(file) || carryFinishFallbacks.has(file)
    || kickCatchFallbacks.has(file) || diveOutcomeFallbacks.has(file) || groundReactionFallbacks.has(file)
    || pickUpFallbacks.has(file) ? null : "timing";
}

export function clipDefinition(file:number):ClipDefinition {
  const gap=clipGap(file);
  if (gap==="identity") throw new Error(`Animation file ${file} has no verified GLB identity`);
  if (gap==="timing") throw new Error(`Animation file ${file} has no gameplay timing`);
  const id=identities.get(file)!,clip=byId.get(id)!;
  const moveTiming=animationTimings.get(file),engine=engineTiming.get(file);
  const recovery=recoveryFallbacks.get(file);
  const mat=matFallbacks.get(file);
  const ringPosition=ringPositionFallbacks.get(file);
  const lockup=lockupFallbacks.get(file);
  const carry=carryFinishFallbacks.get(file);
  const kickCatch=kickCatchFallbacks.get(file);
  const diveOutcome=diveOutcomeFallbacks.get(file);
  const groundReaction=groundReactionFallbacks.get(file);
  const pickUp=pickUpFallbacks.get(file);
  const fallback=grabFallbacks.get(file) ?? lockup ?? recovery ?? mat ?? ringPosition ?? carry ?? kickCatch ?? diveOutcome ?? groundReaction ?? pickUp;
  const p=clip.placement;
  return Object.freeze({
    file,id,path:`assets/animations/${clip.path}`,playedHalfFrames:clip.played_half_frames,
    actorPath:clip.pair?.actor_path ? `assets/animations/${clip.pair.actor_path}` : null,
    length:moveTiming?.length ?? (engine ? csvNumber(engine,"length_updates") : fallback!.length),
    endCode:moveTiming?.endCode ?? (engine ? csvNumber(engine,"end_code") : fallback!.endCode),
    // Engine CSV turns use the opposite sign to glTF +Y yaw (§6, recovery source packet).
    // Convert Package G's authored radian constants to the simulation's degree yaw.
    endTurn:moveTiming?.endTurn ?? (engine ? 0-csvNumber(engine,"end_turn_units")*360/4096 : lockup?.endTurn ?? recovery?.endTurn ?? ringPosition?.endTurn ?? carry?.endTurn ?? kickCatch?.endTurn ?? diveOutcome?.endTurn ?? groundReaction?.endTurn ?? pickUp?.endTurn ?? (mat?.endTurn ?? 0)/DEGREES),
    locationCode:moveTiming?.locationCode ?? engineLocationCodes.get(file) ?? null,
    timingSource:moveTiming ? "move-csv" : engine ? "engine-csv" : ringPosition ? "ring-position-fallback" : mat ? "mat-fallback" : recovery ? "recovery-fallback" : lockup ? "lockup-fallback" : carry ? "carry-fallback" : kickCatch ? "kick-catch-fallback" : diveOutcome ? "dive-outcome-fallback" : groundReaction ? "ground-reaction-fallback" : pickUp ? "pick-up-fallback" : "grab-fallback",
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
