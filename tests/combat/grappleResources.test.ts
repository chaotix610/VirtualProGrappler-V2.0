/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/grappleResources.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipLoader, clipGap, locomotionFiles } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import {
  backCounterSlots, backLockupSlots, frontLockupSlots, frontReversalSlots, giantFallbackSlots,
  grappleClipFiles, grappleResourceAudit, lockupFinisherSlots,
} from "../../src/data/combat/grappleResources";
import type { GrappleResource } from "../../src/data/combat/grappleResources";
import { strikeClipFiles } from "../../src/data/combat/strikeClips";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE } from "../../src/data/combat/skeleton";
import { Match } from "../../src/game/combat/Match";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { attackEnding, ContinuationResolutionError, moveEnding } from "../../src/game/combat/moveEndings";
import type { MoveEnding } from "../../src/game/combat/moveEndings";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";

const roster=combatCatalog.wrestlers.slice(0,4),movesets=roster.map(w=>w.moveset);
const audit=grappleResourceAudit(movesets,combatCatalog);
const bytes=async(path:string)=>{
  const buffer=await readFile(new URL(`../../${path}`,import.meta.url));
  return buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength) as ArrayBuffer;
};
// Same strict lookup as CombatSandbox: catalog placement only, no fallback.
const catalogPlacement=(file:number)=>{
  const placement=combatCatalog.clip(file).placement;
  if(!placement)throw new Error(`Counter file ${file} lacks paired placement`);
  return placement;
};
const rows=(predicate:(row:GrappleResource)=>boolean)=>audit.filter(predicate);
const key=(row:GrappleResource)=>`${roster[row.moveset].profile.id}:${row.slot}`;

describe("ordinary grapple resource audit",()=>{
  it("uses an explicit in-ring lock-up scope",()=>{
    expect(frontLockupSlots).toEqual([1,2,3,4,5,10,15,20,25,30,35,40,45,50,55,60]);
    expect(frontReversalSlots).toHaveLength(48);
    expect(frontReversalSlots.slice(0,8)).toEqual([6,7,8,9,11,12,13,14]);
    expect(frontReversalSlots.at(-1)).toBe(64);
    for(const slot of frontReversalSlots)expect(combatCatalog.slots.get(slot)!.fill).toBe("derived");
    expect(backLockupSlots).toEqual([73,74,75,76,77,78,79,80]);
    expect(lockupFinisherSlots).toEqual([70,81]);
    expect(backCounterSlots).toEqual([84,85]);
    expect(giantFallbackSlots).toEqual([159,160,161,162]);
    // Corners, apron, whips, catches and running grapples belong to milestone 9.
    const scoped=new Set(audit.map(row=>row.slot));
    for(const slot of [86,88,104,105,108,130,141,145,149,154])expect(scoped.has(slot)).toBe(false);
  });

  it("reports every gap for the first four roster profiles without guessing",()=>{
    expect(audit).toHaveLength(365);
    const count=(status:GrappleResource["status"])=>rows(row=>row.status===status).length;
    expect([count("ready"),count("blocked"),count("empty"),count("no animation")]).toEqual([255,9,79,22]);
    // No in-scope file lacks a verified GLB identity or gameplay timing.
    expect(rows(row=>row.gaps.some(gap=>gap.endsWith("identity") || gap.endsWith("timing")))).toEqual([]);
    for(const row of rows(row=>row.status==="ready" || row.status==="blocked")) {
      expect(clipGap(row.actorFile!)).toBeNull();
      if(row.receiverFile!==null)expect(clipGap(row.receiverFile)).toBeNull();
    }
    // The two front giant substitutions still lack reviewed placements.
    const unplaced=rows(row=>row.gaps.includes("receiver placement"));
    expect(new Set(unplaced.map(row=>row.slot))).toEqual(new Set([159,160]));
    expect(unplaced).toHaveLength(8);
    expect(new Set(unplaced.map(row=>row.receiverFile))).toEqual(new Set([17159,17161]));
    for(const row of unplaced)expect(row.gaps).toEqual(["receiver placement"]);
    // Undertaker's Rope Drop Clothesline is a carry: its allocated continuation never plays.
    const carry=rows(row=>row.gaps.includes("continuation rule"));
    expect(carry.map(key)).toEqual(["undertaker:35"]);
    expect([carry[0].record,carry[0].ending,carry[0].next]).toEqual([188,"release",null]);
    expect(movesets[2].slots.get(35)!.continuationSlot).toBe(297);
  });

  it("checks reversal swaps and variants against the engine's rules",()=>{
    const reversible=rows(row=>row.role==="front" && row.swapFrame!==null);
    expect(reversible).toHaveLength(48);
    for(const row of reversible) {
      const actor=combatCatalog.clip(row.actorFile!);
      expect(row.swapFrame).toBeLessThanOrEqual(actor.length-1);
      expect(row.variants).toHaveLength(6);
      for(const variant of row.variants!) {
        expect(variant-row.slot).toBeGreaterThanOrEqual(1);expect(variant-row.slot).toBeLessThanOrEqual(4);
        expect(audit.find(other=>other.moveset===row.moveset && other.slot===variant)!.status).toBe("ready");
      }
    }
    // All four profiles have reversal style 0; The Rock's 5 resolves to its slot 9, Kane's to 7.
    expect(roster.map(w=>w.profile.parameters[1])).toEqual([0,0,0,0]);
    const variant=(moveset:number,slot:number)=>audit.find(row=>row.moveset===moveset && row.slot===slot)!.variants![0];
    expect([variant(0,5),variant(3,5)]).toEqual([9,7]);
    expect(rows(row=>row.role==="front" && [1,2,3,4].includes(row.slot)).every(row=>row.swapFrame===null)).toBe(true);
  });

  it("follows links and hold continuations to the slots they reach",()=>{
    for(const row of rows(row=>row.ending==="hold"))expect(row.next).toBe(movesets[row.moveset].continuations.get(row.slot));
    const continuations=rows(row=>row.role==="continuation");
    expect(continuations).toHaveLength(44);
    expect(continuations.every(row=>row.status==="ready" && row.ending===null && row.slot>=292)).toBe(true);
    // Reversal variants that link to 77 continue in the strong back chain; Austin's 46 links to his 183.
    expect(rows(row=>row.ending==="link").map(row=>`${key(row)}>${row.next}`)).toEqual([
      "the-rock:11>77","the-rock:14>77","steve-austin:6>77","steve-austin:9>77","steve-austin:31>77",
      "steve-austin:51>77","steve-austin:56>77","undertaker:41>77","undertaker:51>77","kane:11>77","kane:14>77","kane:51>77",
    ]);
    expect(rows(row=>row.role==="link").map(row=>`${key(row)} ${row.status} ${row.receiverFile}`)).toEqual(["steve-austin:183 ready 15417"]);
    // Rock's strong back counter ends in end code 6, back into a lock-up that needs the setup hook.
    expect(rows(row=>row.ending==="lockup").map(key)).toEqual(["the-rock:85"]);
  });

  it("covers the full roster with only placement and carry gaps",()=>{
    const all=grappleResourceAudit(combatCatalog.wrestlers.map(w=>w.moveset),combatCatalog);
    const gaps=new Set(all.flatMap(row=>row.gaps));
    expect(gaps).toEqual(new Set(["receiver placement","continuation rule"]));
    expect(new Set(all.filter(row=>row.gaps.includes("continuation rule")).map(row=>row.record))).toEqual(new Set([188,190,206,335]));
  });

  it("matches runtime moveEnding across every ending kind",()=>{
    const kinds=new Map<string,{movesetIndex:number;slot:number}>();
    for(let i=0;i<combatCatalog.wrestlers.length;i++) {
      const ms=combatCatalog.wrestlers[i].moveset;
      for(const [slot,entry] of ms.slots) {
        if(!entry || slot>=292)continue;
        const move=availableAttack(ms,slot,combatCatalog);
        if(!move || clipGap(move.master.actorFile) || clipGap(move.master.receiverFile))continue;
        const aDef=combatCatalog.clip(move.master.actorFile),rDef=combatCatalog.clip(move.master.receiverFile);
        let end:MoveEnding;
        try{end=attackEnding(ms,move,aDef.endCode,rDef.endCode,combatCatalog);}catch{continue;}
        const tag=end.kind==="pin" ? (end.continuation ? "pin:filled" : "pin:empty")
          : end.kind==="hold" ? `hold:${end.actorState}` : end.kind;
        if(!kinds.has(tag))kinds.set(tag,{movesetIndex:i,slot});
      }
      if(kinds.size>=8)break;
    }
    expect([...kinds.keys()].sort()).toEqual([
      "counter","hold:72","link","lockup","pin:empty","pin:filled","release","strike",
    ]);
    for(const {movesetIndex,slot} of kinds.values()) {
      const ms=combatCatalog.wrestlers[movesetIndex].moveset;
      const move=availableAttack(ms,slot,combatCatalog)!;
      const aDef=combatCatalog.clip(move.master.actorFile),rDef=combatCatalog.clip(move.master.receiverFile);
      const stubClip=(def:typeof aDef):AnimationClip=>({
        file:def.file,id:def.id,length:def.length,playedHalfFrames:def.playedHalfFrames,
        endCode:def.endCode,endTurn:def.endTurn,locationCode:def.locationCode,frames:[],
      });
      const dataEnd=attackEnding(ms,move,aDef.endCode,rDef.endCode,combatCatalog);
      const fakeOwner={moveset:ms} as Parameters<typeof moveEnding>[0]["owner"];
      const runtimeEnd=moveEnding({
        owner:fakeOwner,move,actor:fakeOwner,receiver:fakeOwner,
        actorClip:stubClip(aDef),receiverClip:stubClip(rDef),
        swap:null,lastTick:[-1,-1],complete:[true,true],frame:0,finished:false,
      },combatCatalog);
      expect(runtimeEnd).toEqual(dataEnd);
      if(dataEnd.kind==="hold") {
        // Also confirm pin-type hold (flags 0x400|0x200 -> 74/75) parity between runtime and data-only resolvers.
        const pinHoldMove={...move,record:{...move.record,flags:move.record.flags|0x200}};
        const dataPinHold=attackEnding(ms,pinHoldMove,aDef.endCode,rDef.endCode,combatCatalog);
        const runtimePinHold=moveEnding({
          owner:fakeOwner,move:pinHoldMove,actor:fakeOwner,receiver:fakeOwner,
          actorClip:stubClip(aDef),receiverClip:stubClip(rDef),
          swap:null,lastTick:[-1,-1],complete:[true,true],frame:0,finished:false,
        },combatCatalog);
        expect(dataPinHold.kind).toBe("hold");
        expect(dataPinHold).toMatchObject({actorState:74,receiverState:75});
        expect(runtimePinHold).toEqual(dataPinHold);
      }
    }
  });

  it("classifies ContinuationResolutionError as a continuation gap and rethrows unexpected errors",()=>{
    // Find a front-grapple hold slot and remove its continuation to trigger ContinuationResolutionError.
    const holdRow=audit.find(row=>row.moveset===0 && row.ending==="hold" && row.next!==null)!;
    expect(holdRow).toBeDefined();
    const brokenSlots=new Map(movesets[0].slots);
    brokenSlots.set(holdRow.next!,null);
    const brokenMoveset={...movesets[0],slots:brokenSlots};
    const brokenAudit=grappleResourceAudit([brokenMoveset],combatCatalog);
    const auditedHold=brokenAudit.find(row=>row.slot===holdRow.slot)!;
    expect(auditedHold.status).toBe("blocked");
    expect(auditedHold.gaps).toContain("continuation");
    expect(()=>{
      const move=availableAttack(brokenMoveset,holdRow.slot,combatCatalog)!;
      const aDef=combatCatalog.clip(move.master.actorFile),rDef=combatCatalog.clip(move.master.receiverFile);
      attackEnding(brokenMoveset,move,aDef.endCode,rDef.endCode,combatCatalog);
    }).toThrow(ContinuationResolutionError);

    // An unexpected error inside ending resolution (not ContinuationResolutionError) must propagate, never become "continuation".
    const poisonedSlots=new Map(movesets[0].slots);
    const poisonedMap=Object.assign(poisonedSlots,{
      get(key:number) {
        if(key===holdRow.slot && poisonedCalls++>0)throw new TypeError("Simulated unexpected catalog error");
        return Map.prototype.get.call(this,key);
      },
    });
    let poisonedCalls=0;
    const poisonedMoveset={...movesets[0],slots:poisonedMap};
    expect(()=>grappleResourceAudit([poisonedMoveset],combatCatalog)).toThrow("Simulated unexpected catalog error");
  });
});

describe("ordinary grapple loading boundary",()=>{
  const files=grappleClipFiles(movesets,combatCatalog);
  let clips:ClipLibrary,radii:readonly number[];
  beforeAll(async()=>{
    // Standing wrestlers also need the locomotion clips.
    const load=clipLoader(bytes),library=[...new Set([...files,...locomotionFiles])];
    const loaded=new Map<number,AnimationClip>(await Promise.all(library.map(async file=>[file,await load(file)] as const)));
    clips={get:file=>{const clip=loaded.get(file);if(!clip)throw new Error(`Animation file ${file} is not loaded`);return clip;}};
    radii=await loadModelHitRadii("assets/characters/models/steve_austin.glb",{rootScale:COMBAT_MODEL_ROOT_SCALE},bytes);
  });

  it("lists only explicit numeric files from audited slots",()=>{
    expect(files).toHaveLength(238);
    expect([...files]).toEqual([...new Set(files)].sort((a,b)=>a-b));
    const audited=new Set(audit.flatMap(row=>[row.actorFile,row.receiverFile]).filter((file):file is number=>file!==null));
    expect(new Set(files)).toEqual(audited);
    // The shared front lock-up and release are outside the move audit.
    for(const file of [11905,11906,11907,11908])expect(files).not.toContain(file);
    // The strike preload shares Austin's linked 183, direct grapple links, and the giant back fallback.
    const strike=new Set(strikeClipFiles(movesets,combatCatalog));
    expect(files.filter(file=>strike.has(file))).toEqual([
      14075,14076,14318,14319,14330,14331,14360,14361,14432,14433,14480,14481,15416,15417,17162,17163,
    ]);
  });

  it("decodes every file, and PairedMoves rejects exactly the unplaced rows",()=>{
    for(const file of files) {
      const clip=clips.get(file);
      expect(clip.frames).toHaveLength(clip.playedHalfFrames+1);
      expect(clip.frames.every(frame=>frame.length===19 && frame.every(j=>[j.x,j.y,j.z].every(Number.isFinite)))).toBe(true);
    }
    const preview=new StrikePreview(clips,()=>radii,catalogPlacement);
    const match=new Match({seed:7n,states:preview.motion.states,animation:preview.motion});
    const players=roster.map((wrestler,index)=>match.addWrestler({source:new VirtualPad(),...wrestler,state:1,regions:preview.regions,
      body:{position:{x:0,y:90,z:index*200},yaw:0,speed:2,movementStyle:0}}));
    const moves=preview.combat.counters.moves;
    for(const row of rows(row=>row.receiverFile!==null && (row.status==="ready" || row.status==="blocked"))) {
      const owner=players[row.moveset],receiver=players[(row.moveset+1)%4];
      const prepare=()=>moves.prepare(owner,row.slot,owner,receiver,match,85,86,undefined,"move");
      if(row.gaps.includes("receiver placement"))expect(prepare).toThrow(`Counter file ${row.receiverFile} lacks paired placement`);
      else expect(prepare()).toBeTypeOf("function");
    }
    // Preparing commits nothing.
    expect(match.engagements).toHaveLength(0);
    expect(players.map(w=>w.state)).toEqual([1,1,1,1]);
  });
});
