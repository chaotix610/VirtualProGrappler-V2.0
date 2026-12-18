/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/strikeClips.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadStrikeClips, strikeClipFiles, strikeCounterSlots, tauntSlots, evasionSlots } from "../../src/data/combat/strikeClips";
import { SINGLES_ROSTER_SUMMARY, singlesRosterRecord } from "../../src/data/combat/singlesRoster";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { GIANT_WEIGHT_CLASS } from "../../src/game/combat/reversalRules";
import { stunDuration } from "../../src/game/combat/timerRules";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { Match } from "../../src/game/combat/Match";
import { angleDifference, distance, rotate } from "../../src/game/combat/geometry";
import { clipDefinition, clipLoader } from "../../src/data/combat/animations";
import { groundSetupPlayback } from "../../src/data/combat/matPlayback";
import { groundGrappleClips } from "../../src/data/combat/groundGrappleClips";
import { PICK_UP_FILES } from "../../src/data/combat/pickUp";
import { RUN_HURDLE_FILE, STEP_OVER_FILE } from "../../src/data/combat/stepOver";
import { matApproach } from "../../src/game/combat/matSelectors";
import { VirtualPad } from "../../src/game/VirtualController";
import animationCatalog from "../../data/animations/animations.json";
import type { AnimationClip } from "../../src/game/combat/animation";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";

const animationById=new Map(animationCatalog.animations.map(clip=>[clip.id,clip]));
const roster=combatCatalog.wrestlers.slice(0,4),movesets=roster.map(w=>w.moveset);
const bytes=async(path:string)=>{
  const buffer=await readFile(new URL(`../../${path}`,import.meta.url));
  return buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength) as ArrayBuffer;
};
const normalized={rootScale:0.01};
let clips:StrikeClipLibrary,radii:readonly number[],akiRadii:readonly number[],legacyRadii:readonly number[];
beforeAll(async()=>{
  // CHAR-D2/D3: the preview fixtures use normalized Austin; legacy stays a raw control.
  [clips,radii,akiRadii,legacyRadii]=await Promise.all([loadStrikeClips(movesets,combatCatalog,bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb",normalized,bytes),
    loadModelHitRadii("assets/characters/models/aki_man.glb",normalized,bytes),
    loadModelHitRadii("assets/characters/models/legacy/aki_man_2x.glb",bytes)]);
});

// Same strict lookup as CombatSandbox: catalog placement only, no fallback.
const catalogPlacement=(file:number)=>{
  const placement=combatCatalog.clip(file).placement;
  if(!placement)throw new Error(`Counter file ${file} lacks paired placement`);
  return placement;
};

function previewMatch(
  placement:ConstructorParameters<typeof StrikePreview>[2]=()=>{throw new Error("Missing source placement");},
  separation=66,
  load:ConstructorParameters<typeof StrikePreview>[3]=clips.load,
  seed=42n,
  competitors:readonly (typeof roster)[number][]=roster.slice(0,2),
  library=clips,
) {
  const preview=new StrikePreview(library,()=>radii,placement,load);
  const match=new Match({seed,states:preview.motion.states,animation:preview.motion}),pads=[new VirtualPad(),new VirtualPad()];
  const players=pads.map((source,index)=>match.addWrestler({source,...competitors[index],state:1,
    regions:preview.regions,
    body:{position:{x:0,y:90,z:index*separation},yaw:index*180,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  return {preview,match,pads,players};
}

type PreviewMatch = ReturnType<typeof previewMatch>;
const animationFile = (w:PreviewMatch["players"][number]) => w.body!.animation!.clip.file;
const leaves = (h:PreviewMatch) => h.players.map(w=>w.state);
const files = (h:PreviewMatch) => h.players.map(animationFile);
function putOnMat(h:PreviewMatch, code:number, offset:{x:number;z:number}, yaw=0):void {
  const [actor,receiver]=h.players;
  const world=rotate({...offset,y:0},yaw);
  Object.assign(actor.body!.position,world,{y:90});
  Object.assign(receiver.body!.position,{x:0,y:90,z:0});
  receiver.body!.yaw=yaw;
  receiver.setEndPosture(code);
  h.match.setState(receiver,49);
  h.preview.timers.extendGetUp(receiver,120);
}
function updates(h:PreviewMatch,count:number):void {
  for(let update=0;update<count;update++)h.match.update();
}
function updateUntil(h:PreviewMatch,ready:()=>boolean,limit=130):void {
  for(let update=0;update<limit && !ready();update++)h.match.update();
  expect(ready()).toBe(true);
}

describe("reviewed mat playback",()=>{
  const approaches=[{x:0,z:-85},{x:85,z:0},{x:0,z:85},{x:-85,z:0}] as const;
  it.each([0,90,180,275])("preserves rollover head/feet at world heading %i on all four approaches in both directions",yaw=>{
    for(const faceDown of [false,true])for(const [index,approach] of approaches.entries()){
      const offset=faceDown ? {x:-approach.x,z:-approach.z} : approach;
      const h=previewMatch(catalogPlacement);
      putOnMat(h,faceDown ? 47 : 46,offset,yaw);
      const [actor,target]=h.players;
      expect(matApproach(actor.body!.position,target.body!.position,yaw,faceDown)).toBe(index+1);
      const headBefore=target.body!.joints[4];
      expect(h.preview.mat.requestRollover(actor,h.match)).toBe(true);
      const base=(faceDown ? 12358 : 12366)+index*2;
      expect(leaves(h)).toEqual([54,55]);
      expect(files(h)).toEqual([base,base+1]);
      expect(target.body!.yaw).toBe(yaw);
      const clip=clipDefinition(base+1);
      expect(clip).toMatchObject({timingSource:"mat-fallback",endTurn:180,endCode:faceDown ? 46 : 47});
      expect(clip.length).toBe(clip.playedHalfFrames);
      updates(h,clip.length-1);
      expect(leaves(h)).toEqual([54,55]);
      const headBeforeHandoff=target.body!.joints[4];
      updates(h,1);
      expect(leaves(h)).toEqual([48,49]);
      expect(files(h)).toEqual([12519,faceDown ? 12520 : 12521]);
      expect(target.lastEndCode).toBe(faceDown ? 46 : 47);
      expect(target.posture.faceDown).toBe(!faceDown);
      expect(Math.abs(angleDifference(target.body!.yaw,yaw))).toBe(180);
      const headAfter=target.body!.joints[4];
      expect(Math.hypot(headAfter.x-headBeforeHandoff.x,headAfter.z-headBeforeHandoff.z)).toBeLessThan(16);
      expect(Math.hypot(headAfter.x-headBefore.x,headAfter.z-headBefore.z)).toBeLessThan(22);
    }
  });

  const pins=[
    {entry:12256,kickOutTurn:180,releaseTurn:0},
    {entry:12266,kickOutTurn:139.92188,releaseTurn:0},
    {entry:12276,kickOutTurn:-20.39025,releaseTurn:-90},
    {entry:12286,kickOutTurn:-137.64157,releaseTurn:0},
  ];
  const coverCases=pins.flatMap((pin,index)=>[0,90,180,275].map(yaw=>({...pin,yaw,approach:approaches[index]})));
  it.each(coverCases)("plays cover $entry through entry, hold, kick-out and rope break at heading $yaw",({entry,yaw,approach,kickOutTurn,releaseTurn})=>{
    for(const kickOut of [true,false]){
      const h=previewMatch(catalogPlacement);
      const [actor,target]=h.players;
      putOnMat(h,46,approach,yaw);
      h.preview.sandboxRefereeCount=0;
      expect(h.preview.mat.startPin(actor,target,h.match)).not.toBeNull();
      expect(leaves(h)).toEqual([68,69]);
      expect(files(h)).toEqual([entry,entry+1]);
      expect(h.preview.mat.pinSnapshot(target)).toMatchObject({phase:"entry",lastRefereeCount:null});
      const initial=h.preview.mat.pinSnapshot(target)!.remaining;
      updates(h,clipDefinition(entry).length-1);
      expect(files(h)).toEqual([entry,entry+1]);
      expect(h.preview.mat.pinSnapshot(target)?.remaining).toBe(initial);
      updates(h,1);
      expect(files(h)).toEqual([entry+2,entry+3]);
      expect(h.players.map(w=>w.frame)).toEqual([0,0]);
      expect(h.players.every(w=>w.body!.animation!.loop)).toBe(true);
      expect(h.preview.mat.pinSnapshot(target)?.phase).toBe("hold");
      updates(h,1);
      expect(h.preview.mat.pinSnapshot(target)?.remaining).toBe(initial-1);
      const release=entry+(kickOut ? 4 : 6);
      if(kickOut){
        updates(h,initial-1);
        expect(h.preview.mat.pinSnapshot(target)?.remaining).toBe(0);
      }else{
        // Wall history from entry or another phase cannot break the cover.
        target.body!.loc.touch(1);
        updates(h,1);
        expect(h.preview.mat.pinSnapshot(target)?.phase).toBe("hold");
        const shift = 240 - target.body!.position.x;
        actor.body!.position.x += shift;
        target.body!.position.x += shift;
      }
      updates(h,1);
      expect(h.preview.mat.pinSnapshot(target)?.phase).toBe("release");
      expect(files(h)).toEqual([release,release+1]);
      const actorYaw=actor.body!.yaw;
      const releaseLength=Math.max(clipDefinition(release).length,clipDefinition(release+1).length);
      updates(h,releaseLength-1);
      expect(leaves(h)).toEqual([68,69]);
      const [actorPose,targetPose]=h.players.map(w=>w.body!.pose);
      updates(h,1);
      expect(leaves(h)).toEqual([kickOut ? 49 : 48,49]);
      expect(target.lastEndCode).toBe(46);
      expect(animationFile(target)).toBe(12520);
      if(kickOut)expect(actor.lastEndCode).toBe(entry===12276 ? 47 : 46);
      expect(animationFile(actor)).toBe(kickOut ? (entry===12276 ? 12521 : 12520) : 12519);
      expect(actor.body!.yaw-actorYaw).toBeCloseTo(kickOut ? kickOutTurn : releaseTurn);
      expect(distance(actor.body!.pose[0],actorPose[0])).toBeLessThanOrEqual(0.5);
      expect(distance(target.body!.pose[0],targetPose[0])).toBeLessThanOrEqual(0.5);
      const maxJointStep=Math.max(...actor.body!.pose.map(({x,y,z},index)=>{
        const previous=actorPose[index];
        return Math.hypot(x-previous.x,y-previous.y,z-previous.z);
      }));
      expect(maxJointStep).toBeLessThanOrEqual(release===12280 ? 12 : 15);
    }
  });

  it.each([[44,12202],[45,12227],[46,12520],[47,12521]])("holds the current mat pose %i while kneeling", (code,file)=>{
    const h=previewMatch(catalogPlacement);
    putOnMat(h,code,{x:0,z:60});
    const setup=groundSetupPlayback(h.players[1]);
    expect(setup.actor.file).toBe(12168);
    expect(setup.receiver.file).toBe(file);
    expect(clipDefinition(12168)).toMatchObject({length:10,timingSource:"engine-csv"});
  });

  it.each([
    {slot:236,owner:1,code:46,z:-75,pair:[15909,15910],continuation:[15911,15912]},
    {slot:238,owner:0,code:47,z:75,pair:[15975,15976],continuation:[15977,15978]},
    {slot:240,owner:0,code:46,z:75,pair:[16422,16423],continuation:[]},
    {slot:246,owner:0,code:45,z:75,pair:[16133,16134],continuation:[16135,16136]},
  ])("runs ground setup into reviewed slot $slot with on-demand clips",async ({slot,owner,code,z,pair,continuation})=>{
    const load=vi.fn(clips.load);
    const h=previewMatch(catalogPlacement,66,load,42n,[roster[owner],roster[1-owner]]);
    putOnMat(h,code,{x:0,z});
    const [actor,target]=h.players;
    const targetPose=animationFile(target);
    expect(h.preview.mat.requestGroundGrapple(actor,target,h.match)).toBe(true);
    expect(leaves(h)).toEqual([70,71]);
    expect(files(h)).toEqual([12168,targetPose]);
    updates(h,9);
    expect(load).not.toHaveBeenCalled();
    updates(h,1);
    expect(h.preview.loadingMove,h.preview.handoffReason ?? undefined).toBe(true);
    expect(leaves(h)).toEqual([70,71]);
    await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
    expect(load.mock.calls.flat(2)).toEqual([...pair,...continuation]);
    updates(h,1);
    expect(leaves(h)).toEqual([85,86]);
    expect(files(h)).toEqual(pair);
    expect(actor.engagement?.move?.move.slot).toBe(slot);
    if(slot===240){
      updateUntil(h,()=>actor.state===48);
      expect(leaves(h)).toEqual([48,49]);
      return;
    }
    updateUntil(h,()=>actor.state===72 || actor.state===68);
    expect(files(h)).toEqual(continuation);
    expect(h.preview.nextSlot).toBe(actor.moveset!.continuations.get(slot));
    if(slot===236)expect(leaves(h)).toEqual([72,73]);
    if(slot!==238)return;
    expect(leaves(h)).toEqual([72,73]);
    updates(h,h.preview.mat.submissionSnapshot(target)!.remaining);
    expect(leaves(h)).toEqual([72,73]);
    expect(h.preview.mat.submissionSnapshot(target)?.remaining).toBe(0);
    updates(h,1);
    expect(leaves(h)).toEqual([48,49]);
    expect(h.preview.handoff).toBeNull();
  });

  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D8.
  it("fetches Chyna's Boston Crab on demand and plays it into its hold",async ()=>{
    const load=vi.fn(clips.load);
    const chyna=combatCatalog.wrestlers.find(w=>w.profile.id==="chyna")!;
    const h=previewMatch(catalogPlacement,66,load,42n,[chyna,roster[1]]);
    putOnMat(h,47,{x:0,z:-75});
    const [actor,target]=h.players;
    expect(h.preview.mat.requestGroundGrapple(actor,target,h.match)).toBe(true);
    updates(h,10);
    await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
    updateUntil(h,()=>leaves(h)[0]===72,200);
    expect(leaves(h)).toEqual([72,73]);
    expect(files(h)).toEqual([16452,16453]);
    expect(h.preview.handoffReason).toBeNull();
    expect(load.mock.calls.flat(2)).toEqual([16450,16451,16452,16453]);
  });

  it("reports the hold gap when Eye Gouge's hypothesis continuation is already resident",async ()=>{
    const bradshaw=combatCatalog.wrestlers.find(w=>w.profile.id==="bradshaw")!;
    await clips.load([15901,15902]);
    const load=vi.fn(clips.load);
    const h=previewMatch(catalogPlacement,66,load,42n,[bradshaw,roster[1]]);
    putOnMat(h,46,{x:0,z:-75});
    const [actor,target]=h.players;
    expect(h.preview.mat.requestGroundGrapple(actor,target,h.match)).toBe(true);
    updates(h,10);
    await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
    updateUntil(h,()=>h.preview.mat.pending(actor)==="hold continuation");
    expect(leaves(h)).toEqual([85,86]);
    expect(load.mock.calls.flat(2)).toEqual([15899,15900]);
  });

  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D5/CS-D6/CS-D9.
  it("fetches a human ground reversal on demand and rises from it",async ()=>{
    const load=vi.fn(clips.load);
    const placement=vi.fn(catalogPlacement);
    const h=previewMatch(placement,66,load,42n,[roster[1],roster[0]]);
    putOnMat(h,46,{x:0,z:-75});
    const [actor,target]=h.players;
    vi.spyOn(h.match.rng,"roll").mockReturnValue(true);
    expect(h.preview.mat.requestGroundGrapple(actor,target,h.match)).toBe(true);
    updates(h,9);
    expect(load).not.toHaveBeenCalled();
    h.pads[1].setInput("l",true);
    h.pads[1].setInput("l",false);
    updates(h,1);
    expect(actor.engagement?.reversal.reversed).toBe(true);
    expect(h.preview.loadingMove).toBe(true);
    expect(leaves(h)).toEqual([70,71]);
    await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
    updateUntil(h,()=>leaves(h)[1]===85);
    expect([leaves(h),files(h)]).toEqual([[86,85],[16038,16037]]);
    expect(placement).toHaveBeenCalledWith(16038);
    expect(load.mock.calls.flat(2)).toEqual([16037,16038]);
    updateUntil(h,()=>leaves(h)[1]===48);
    expect([files(h)[1],actor.lastEndCode]).toEqual([12157,20]);
    expect(h.preview.handoffReason).toBeNull();
  });

  // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC §11 Q3.
  it.each([{ yaw:180, inward:true }, { yaw:0, inward:false }])(
    "checks the slot 241 fit at z = 150 with an inward setup of $inward",async ({yaw,inward})=>{
      await clips.load([16514,16515]);
      let releaseOpener!:()=>void;
      const openerReady=new Promise<void>(resolve=>{releaseOpener=resolve;});
      const load=vi.fn(async (requested:readonly number[])=>{
        if(requested.some(file=>file===16422 || file===16423))await openerReady;
        await clips.load(requested);
      });
      const h=previewMatch(catalogPlacement,66,load);
      putOnMat(h,46,{x:0,z:70},yaw);
      const [actor,defender]=h.players;
      for(const w of h.players) {
        w.body!.position.z+=150;
        w.body!.commitPose(true);
      }
      actor.body!.yaw=yaw+180;
      const roll=vi.spyOn(h.match.rng,"roll").mockReturnValue(true);
      expect(h.preview.mat.requestGroundGrapple(actor,defender,h.match)).toBe(true);
      const setup=actor.engagement!;
      updates(h,8);
      h.pads[1].setInput("l",true);
      updates(h,2);
      h.pads[1].setInput("l",false);
      expect(setup.reversal).toMatchObject({rolled:true,reversed:true,swapDone:false});
      await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
      expect(load.mock.calls.flat(2)).toEqual([16514,16515]);
      updates(h,1);
      if (inward) {
        expect([leaves(h),files(h)]).toEqual([[86,85],[16515,16514]]);
        expect(setup.reversal.swapDone).toBe(true);
        expect(setup.move?.move.slot).toBe(241);
      } else {
        expect([leaves(h),h.preview.loadingMove]).toEqual([[70,71],true]);
        expect(h.preview.activeMove(actor)?.slot).toBe(240);
        expect(setup.reversal).toMatchObject({rolled:true,reversed:false,swapDone:false});
        updates(h,1);
        expect(leaves(h)).toEqual([70,71]);
        releaseOpener();
        await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
        expect(load.mock.calls.flat(2)).toEqual([16514,16515,16422,16423]);
        updates(h,1);
        expect([leaves(h),files(h)]).toEqual([[85,86],[16422,16423]]);
        expect(setup.move?.move.slot).toBe(240);
      }
      expect(h.preview.pairedEffects).toBe(0);
      expect(roll).toHaveBeenCalledTimes(1);
      updateUntil(h,()=>h.players.every(w=>w.engagement===null));
      updates(h,2);
      expect(h.preview.pairedEffects).toBe(1);
      expect(h.preview.namedGap()).toBeNull();
    },
  );

  it.each([16037,16038])("reports the ground reversal gap before effects if file %i fails",async rejected=>{
    const load=vi.fn(async (requested:readonly number[])=>{
      if(requested.includes(rejected))throw new Error(`Rejected ${rejected}`);
      await clips.load(requested);
    });
    const h=previewMatch(catalogPlacement,66,load);
    putOnMat(h,46,{x:0,z:-75});
    const [actor,defender]=h.players;
    const health=h.players.map(w=>h.preview.condition.snapshot(w).health);
    const roll=vi.spyOn(h.match.rng,"roll").mockReturnValue(true);
    expect(h.preview.mat.requestGroundGrapple(actor,defender,h.match)).toBe(true);
    updates(h,9);
    h.pads[1].setInput("l",true);
    updates(h,1);
    await vi.waitFor(()=>expect(h.preview.loadingMove).toBe(false));
    updates(h,1);
    expect(h.preview.namedGap()).toMatchObject({reason:"Missing ground reversal",dependency:"ground reversal",
      participant:1,clip:rejected,error:`Rejected ${rejected}`});
    expect(leaves(h)).toEqual([70,71]);
    expect(load.mock.calls.flat(2)).toEqual([16037,16038]);
    expect(roll).toHaveBeenCalledTimes(1);
    expect(h.preview.pairedEffects).toBe(0);
    expect(h.players.map(w=>h.preview.condition.snapshot(w).health)).toEqual(health);
  });

  it("keeps the fixed ground reversals on demand (out of startup files) while admitting them for CPU certificates (CPU-D4)",()=>{
    const allMovesets=[...combatCatalog.wrestlers.map(w=>w.moveset),
      ...SINGLES_ROSTER_SUMMARY.map(({id})=>singlesRosterRecord(id).moveset)];
    const startup=strikeClipFiles(allMovesets,combatCatalog);
    for(const moveset of allMovesets)for(let slot=237;slot<=251;slot+=2){
      const reversal=availableAttack(moveset,slot,combatCatalog)!;
      const pair=[reversal.master.actorFile,reversal.master.receiverFile];
      for(const file of pair)expect(startup,String(file)).not.toContain(file);
      expect(groundGrappleClips(moveset,reversal,combatCatalog),String(slot)).toEqual(pair);
      expect(groundGrappleClips(moveset,reversal,combatCatalog,{cpu:true}),String(slot)).toEqual(pair);
    }
  });
});

describe("strike preview data boundary",()=>{
  it("preloads Austin's ground-strike actor files and the twelve new ground reactions (GROUND-STRIKES-SPEC GS-D11)",()=>{
    const austin=combatCatalog.wrestlers.find(w=>w.profile.id==="steve-austin")!.moveset;
    const shared=new Set(strikeClipFiles([],combatCatalog)),files=new Set(strikeClipFiles([austin],combatCatalog));
    const reactions=[12205,12218,12219,12230,12243,12244,12901,12902,12903,12904,12905,12906];
    for(const file of reactions){expect(shared.has(file),String(file)).toBe(true);}
    // 12204 / 12229 were already preloaded for RA-D14.
    for(const file of [12204,12229])expect(shared.has(file),String(file)).toBe(true);
    // Packet facts.records[*].actor_file for Austin's slots 209-216: records 1118, 1149, 1150, 1186, 1217, 1163.
    const actors=[16545,16523,16561,16171,16214,16554];
    expect([209,210,211,212,213,214,215,216].map(slot=>availableAttack(austin,slot,combatCatalog)!.record.id).sort((a,b)=>a-b))
      .toEqual(expect.arrayContaining([1118,1149,1150,1163,1186,1217]));
    for(const file of actors){expect(files.has(file),String(file)).toBe(true);expect(shared.has(file),String(file)).toBe(false);}
    for(const file of [...PICK_UP_FILES,STEP_OVER_FILE,RUN_HURDLE_FILE,12141,12142])expect(shared.has(file),String(file)).toBe(true);
    // +2 step-over/hurdle (PS-D15) + 2 Stage B roll-out files 12141/12142 (RA-D8).
    expect(shared.size).toBe(379+reactions.length+PICK_UP_FILES.length+4);
    // CT-D9 adds Austin's 23 catch, throw and perch files.
    expect(files.size).toBe(428+reactions.length+actors.length+PICK_UP_FILES.length+4+23);
  });
  it("loads numeric actor clips, taunt clips and both counter halves for the first four roster profiles",async()=>{
    const files=strikeClipFiles(movesets,combatCatalog);
    expect(files).not.toContain(15257);expect(files).not.toContain(15295);
    expect(files).toContain(12544);expect(files).toContain(12168);expect(files).toContain(11878);expect(files).toContain(11858);expect(files).toContain(11859);
    expect(strikeClipFiles([],combatCatalog)).toEqual(expect.arrayContaining([11887,11888,11889]));
    // VPG design: DIVES-AND-PINS-SPEC DV-D12. The dive reactions are shared: the target needs them on the hit update.
    for(const roster of [[],movesets])expect(strikeClipFiles(roster,combatCatalog)).toEqual(expect.arrayContaining([12105,12106,12107,12108,12626,12627]));
    for(const file of [12105,12106,12107,12108,12626,12627])expect(clips.get(file).frames.length).toBe(clipDefinition(file).playedHalfFrames+1);
    expect(clips.get(11887)).toMatchObject({id:"roll-away-dodge-11887",length:28});
    expect(files).toContain(15022);expect(files).toContain(15023);
    for(const file of [11905,11906,11907,11908,11909,11910,11911,11912,11913,11914,11917,11918,11919,11920])expect(files).toContain(file);
    for(const file of [11902,11903,11921,11922,11923,11924,11925,11926,11927,11928,12003,12004,12005,12076,12081,12143,12144,12559])expect(files).toContain(file);
    for(const file of [11915,11916,11939,11940,13201,13202,12172,12558,16566,16643,17144,17147,17153])expect(files).not.toContain(file);
    for(const moveset of movesets)for(const slot of [...tauntSlots,...evasionSlots]) {
      const move=availableAttack(moveset,slot,combatCatalog);
      if(move)expect(clips.get(move.master.actorFile).file).toBe(move.master.actorFile);
    }
    for(const file of files) {
      const clip=clips.get(file);
      expect(clip.length).toBeGreaterThan(0);expect(clip.frames).toHaveLength(clip.playedHalfFrames+1);
      expect(clip.frames.every(frame=>frame.length===19 && frame.every(j=>[j.x,j.y,j.z].every(Number.isFinite)))).toBe(true);
    }
    const missing:number[]=[],placed:number[]=[];
    for(const moveset of movesets)for(const slot of strikeCounterSlots) {
      const move=availableAttack(moveset,slot,combatCatalog);if(!move)continue;
      expect(clips.get(move.master.actorFile).file).toBe(move.master.actorFile);
      expect(clips.get(move.master.receiverFile).file).toBe(move.master.receiverFile);
      const placement=combatCatalog.clip(move.master.receiverFile).placement;
      (placement ? placed : missing).push(move.master.receiverFile);
    }
    expect(placed.length+missing.length).toBe(60);
    // UNVERIFIED: MOVE-SYSTEM §6.2: 15021's reviewed overlap compromise and derived 15023
    // were explicitly approved on 2026-10-26. All 60 assignments now have placement; none is raw source data.
    expect(missing).toEqual([]);
    expect(placed).toHaveLength(60);
    expect(new Set(placed).size).toBe(20);
    for(const file of new Set([...placed,15023])) {
      const definition=combatCatalog.clip(file),entry=animationById.get(definition.id)!.placement!;
      const [x,y,z]=entry.translation_m,[qx,qy,qz,qw]=entry.rotation_xyzw;
      expect([x,y,z,entry.yaw_degrees,qx,qy,qz,qw].every(Number.isFinite)).toBe(true);
      expect(["likely","hypothesis"]).toContain(entry.status);
      expect(entry).not.toHaveProperty("raw"); // Visually inferred, not recovered source values.
      expect(Math.hypot(qx,qy,qz,qw)).toBeCloseTo(1,6);
      expect(qx).toBe(0);expect(qz).toBe(0);
      // Same rotation about +Y: q = (0, sin(yaw/2), 0, cos(yaw/2)), up to quaternion sign.
      const half=entry.yaw_degrees*Math.PI/360;
      expect(Math.abs(qy*Math.sin(half)+qw*Math.cos(half))).toBeCloseTo(1,6);
      expect(y).toBe(0);expect(Math.hypot(x,z)).toBeGreaterThan(0.5);expect(Math.hypot(x,z)).toBeLessThan(1.6);
      expect(definition.placement).toEqual({translation:{x:x*100,y:y*100,z:z*100},yaw:entry.yaw_degrees,status:entry.status});
    }

    const {preview,match,pads,players}=previewMatch();
    vi.spyOn(match.rng,"draw").mockReturnValue(999); // Force the first weak hit's documented stagger branch.
    pads[0].setInput("b",true);pads[0].setInput("b",false);
    for(let i=0;i<120 && players[1].state!==51;i++)match.update();
    expect(preview.strikeEffects).toBe(1);
    const defenderCondition=preview.condition.snapshot(players[1]);
    expect(defenderCondition.health).toBeLessThan(255);
    expect(defenderCondition.maxHealth).toBeLessThan(255);
    expect(players[1].state).toBe(51);expect(preview.handoff).toBeNull();
    expect(preview.recovery.pending(players[1])).toBeNull();
    expect(players[1].body!.animation!.clip.file).toBe(12562);
    expect(preview.timers.snapshot(players[1]).stun).toBe(stunDuration({type:2},preview.condition.timerCondition(players[1]))-1);
    for(let i=0;i<80 && players[1].state!==1;i++)match.update();
    expect(players[1].state).toBe(1);expect(preview.handoff).toBeNull();
    expect(players[0].input.sampleCount).toBe(match.tick);
    preview.reset();expect(preview.handoff).toBeNull();expect(preview.strikeEffects).toBe(0);
    expect(preview.condition.snapshot(players[1]).health).toBe(255);
  });

  it("uses each numeric lying pose and falls back by posture when no lying code is available",()=>{
    const {match,players}=previewMatch(catalogPlacement,150),w=players[1];
    vi.spyOn(match.rng,"draw").mockReturnValue(999);
    const files=[...Array.from({length:24},(_,i)=>12877+i),12202,12227,12520,12521];
    for(const [index,file] of files.entries()) {
      match.setState(w,1);
      w.setEndPosture(index+20);
      match.setState(w,49);
      expect(w.lastEndCode).toBe(index+20);
      expect(w.body!.animation).toMatchObject({clip:{file},loop:true,rootMotion:false});
    }
    for(const [sitting,faceDown,file] of [
      [true,false,12202],[true,true,12227],[false,false,12520],[false,true,12521],
    ] as const) {
      match.setState(w,1);
      w.posture={lying:true,sitting,faceDown};
      match.setState(w,49);
      expect(w.lastEndCode).toBeNull();
      expect(w.body!.animation!.clip.file).toBe(file);
    }
    match.setState(w,1);
    w.setEndPosture(2);
    match.setState(w,49);
    expect(w.body!.animation!.clip.file).toBe(12520);
  });

  it.each([[20,12153],[21,12158],[44,12220],[45,12245]] as const)("plays both real get-up phases after end code %i",(code,file)=>{
    const {preview,match,players}=previewMatch(catalogPlacement,150),w=players[1],b=w.body!;
    vi.spyOn(match.rng,"draw").mockReturnValue(999);
    w.setEndPosture(code);
    match.setState(w,49);
    match.update();
    expect([w.state,b.animation!.clip.file,w.frame]).toEqual([79,file,0]);
    const initialYaw=b.yaw,first=b.animation!.clip;
    for(let i=0;i<first.length;i++)match.update();
    expect([w.state,b.animation!.clip.file,w.frame,w.lastEndCode]).toEqual([79,12157,0,2]);
    expect(b.yaw).toBeCloseTo(initialYaw+first.endTurn);
    const standing=b.animation!;
    for(let i=0;i<standing.clip.length;i++)match.update();
    expect([w.state,b.animation!.clip.file,w.lastEndCode]).toEqual([48,12519,1]);
    const maxJointGap=Math.max(...standing.localJoints().map((joint,index)=>{
      const next=b.animation!.localJoints()[index];
      return Math.hypot(joint.x-next.x,joint.y-next.y,joint.z-next.z);
    }));
    expect(maxJointGap).toBeCloseTo(3.4,1);
    match.update();
    expect(w.state).toBe(1);expect(preview.handoff).toBeNull();
  });

  it("takes a successful lying-entry roll through the approved quick-recovery path",()=>{
    const {preview,match,players}=previewMatch(catalogPlacement,150),w=players[1];
    vi.spyOn(match.rng,"draw").mockReturnValue(0);
    w.setEndPosture(46);
    match.setState(w,49);
    expect([w.state,w.body!.animation!.clip.file,w.frame]).toEqual([78,12153,0]);
    for(let i=0;i<33;i++)match.update();
    expect(w.state).toBe(48);
    match.update();
    expect(w.state).toBe(1);expect(preview.handoff).toBeNull();
  });

  it.each([[52,"tree-of-woe strength"],[153,"recovery animation"]] as const)("reports the real preview gap for state %i",(leaf,gap)=>{
    const {preview,match,players}=previewMatch(),w=players[1];
    const previous=w.body!.animation;
    match.setState(w,leaf);
    expect(w.body!.animation).toBe(previous);
    expect(preview.recovery.pending(w)).toBe(gap);
    expect(preview.handoffReason).toBe(`Missing ${gap}`);
  });

  it("plays Austin's reviewed parry 180 with real clips into his automatic Austin Punch",()=>{
    const {preview,match,players}=previewMatch(catalogPlacement),[rock,austin]=players;
    preview.combat.counters.counter(rock,austin,{kind:"counter",slot:180,owner:"defender",actorState:100,receiverState:101},match);
    const move=austin.engagement!.move!;
    expect([move.actorClip.file,move.receiverClip.file]).toEqual([15346,15347]);
    // Reviewed hypothesis placement: 1.1 m along the actor's facing (yaw 180 faces -z), turned to face him.
    expect(rock.body!.position.x-austin.body!.position.x).toBeCloseTo(0,6);
    expect(rock.body!.position.z-austin.body!.position.z).toBeCloseTo(-110,6);
    expect(((rock.body!.yaw-austin.body!.yaw)%360+360)%360).toBeCloseTo(180,6);
    for(let i=0;i<40 && austin.state!==35;i++)match.update();
    expect([austin.state,rock.state]).toEqual([35,51]);expect(preview.handoff).toBeNull();
    expect(preview.combat.strikes.instance(austin).move.master.actorFile).toBe(15198);
    let extendedUpdates=0;
    for(let i=0;i<40 && preview.strikeEffects===0;i++) {
      const ready=preview.timers.snapshot(rock).stun===0;
      match.update();
      if(ready && rock.state===51 && rock.step===0)extendedUpdates++;
    }
    expect(extendedUpdates).toBe(2);
    expect(austin.frame).toBe(17);
    expect(preview.strikeEffects).toBe(1);expect(preview.pairedEffects).toBe(1);
  });

  it.each([
    ["steve-austin", "al-snow", 81, 14566, 14567],
    ["andre-the-giant", "cactus-jack", 161, 17162, 17163],
  ] as const)("plays %s vs %s from a cold kick catch into linked slot %i",async(kickerId,catcherId,slot,actorFile,receiverFile)=>{
    const cast=[singlesRosterRecord(kickerId),singlesRosterRecord(catcherId)];
    const cold=await loadStrikeClips(cast.map(row=>row.moveset),combatCatalog,bytes);
    const load=vi.fn(async()=>{throw new Error("Expected the link to be resident at startup");});
    const h=previewMatch(catalogPlacement,142,load,42n,cast,cold);
    const {preview,match,players:[kicker,catcher]}=h;
    expect(cold.get(actorFile).file).toBe(actorFile);
    expect(cold.get(receiverFile).file).toBe(receiverFile);

    preview.combat.counters.counter(kicker,catcher,{kind:"catch",actorState:105,receiverState:106,immediateSlot:null},match);
    expect(leaves(h)).toEqual([106,105]);
    expect(files(h)).toEqual([11889,11888]);
    preview.spirit.startSpecial(catcher,true);
    match.update();
    expect(leaves(h)).toEqual([101,100]);
    expect(catcher.engagement!.move!.move.record.id).toBe(856);
    expect(files(h)).toEqual([15453,15452]);
    updateUntil(h,()=>catcher.state===85 || preview.handoff!==null,40);
    expect(leaves(h)).toEqual([86,85]);
    expect(catcher.engagement!.move).toMatchObject({move:{slot},blendEntry:false});
    expect(files(h)).toEqual([receiverFile,actorFile]);
    expect(preview.handoff).toBeNull();
    expect(preview.namedGap()).toBeNull();
    expect(load).not.toHaveBeenCalled();
  },30_000);

  it("plays every Singles Special Back Grapple owner's cold kick catch into slot 81, or 161 against a giant",async()=>{
    const decode=clipLoader(bytes),decoded=new Map<number,AnimationClip>();
    const owners=SINGLES_ROSTER_SUMMARY.map(row=>row.id)
      .filter(id=>availableAttack(singlesRosterRecord(id).moveset,185,combatCatalog)?.record.id===856);
    expect(owners).toHaveLength(20);
    const linkedSlots=new Set<number>();
    for(const catcherId of owners)for(const kickerId of ["al-snow","andre-the-giant"]) {
      const label=`${kickerId} kicks ${catcherId}`;
      const cast=[singlesRosterRecord(kickerId),singlesRosterRecord(catcherId)];
      const startup=new Set(strikeClipFiles(cast.map(row=>row.moveset),combatCatalog));
      await Promise.all([...startup].filter(file=>!decoded.has(file)).map(async file=>{decoded.set(file,await decode(file));}));
      // The same lookup as loadStrikeClips: only this pair's startup union is resident.
      const cold:StrikeClipLibrary={load:async()=>{throw new Error("Unexpected library load");},get:file=>{
        if(!startup.has(file))throw new Error(`Animation file ${file} is not loaded for these movesets`);
        return decoded.get(file)!;
      }};
      const load=vi.fn(async()=>{throw new Error(`${label}: expected the link to be resident at startup`);});
      const h=previewMatch(catalogPlacement,142,load,42n,cast,cold);
      const {preview,match,players:[kicker,catcher]}=h;
      preview.combat.counters.counter(kicker,catcher,{kind:"catch",actorState:105,receiverState:106,immediateSlot:null},match);
      preview.spirit.startSpecial(catcher,true);
      match.update();
      expect(catcher.engagement!.move!.move.record.id,label).toBe(856);
      updateUntil(h,()=>catcher.state===85 || preview.handoff!==null,40);
      const linked=availableAttack(catcher.moveset!,81,combatCatalog)!;
      const slot=kicker.profile!.weightClass===GIANT_WEIGHT_CLASS && !linked.record.worksOnGiant ? 161 : 81;
      const chosen=availableAttack(catcher.moveset!,slot,combatCatalog)!;
      linkedSlots.add(slot);
      expect(leaves(h),label).toEqual([86,85]);
      expect(catcher.engagement!.move!.move.slot,label).toBe(slot);
      expect(files(h),label).toEqual([chosen.master.receiverFile,chosen.master.actorFile]);
      expect(preview.handoff,label).toBeNull();
      expect(preview.namedGap(),label).toBeNull();
      expect(load,label).not.toHaveBeenCalled();
    }
    expect([...linkedSlots].sort()).toEqual([161,81]);
  },120_000);

  it.each([0,90,180,275])("plays the approved clothesline counter into its derived hold at yaw %s",yaw=>{
    const {preview,match,players}=previewMatch(catalogPlacement),[rock,austin]=players;
    austin.body!.yaw=yaw;
    const origin={...austin.body!.position},offset=rotate({x:-10,y:0,z:80},yaw);
    preview.combat.counters.counter(rock,austin,{kind:"counter",slot:191,owner:"attacker",actorState:100,receiverState:101},match);
    const pair=austin.engagement!,move=pair.move!;
    expect([move.actorClip.file,move.receiverClip.file]).toEqual([15020,15021]);
    expect(rock.body!.position.x).toBeCloseTo(origin.x+offset.x,6);
    expect(rock.body!.position.z).toBeCloseTo(origin.z+offset.z,6);
    expect(rock.body!.yaw).toBe(yaw+180);
    const holdPlacement=combatCatalog.clip(15023).placement!;
    expect(holdPlacement.status).toBe("hypothesis");expect(holdPlacement.yaw).toBe(180);
    expect(holdPlacement.translation.x).toBeCloseTo(28,6);expect(holdPlacement.translation.y).toBe(0);
    expect(holdPlacement.translation.z).toBeCloseTo(-55,6);

    // Observe both skeletons at the actual atomic handoff, after root motion and before any hold advance.
    // The source split is not pose-continuous: 15022/15023 frame 0 differs from the root-extracted
    // 15020/15021 endpoint (actor up to 7.17 cm, receiver 2.94 cm; placement review, handoff check).
    // Each joint must move by exactly that authored difference plus its body's re-placement.
    const extracted=(clip:AnimationClip,frame:number)=>{
      const first=clip.frames[0][0],root=clip.frames[frame][0];
      return clip.frames[frame].map(j=>({x:j.x-root.x+first.x,y:j.y,z:j.z-root.z+first.z}));
    };
    const halves=[{w:austin,from:move.actorClip,to:clips.get(15022),maxJump:7.17},{w:rock,from:move.receiverClip,to:clips.get(15023),maxJump:2.94}];
    const prepareHold=preview.mat.prepareHold.bind(preview.mat);
    const handoff=vi.spyOn(preview.mat,"prepareHold").mockImplementation((current,end,m)=>{
      const commit=prepareHold(current,end,m);
      expect(commit).not.toBeNull();
      return ()=>{
        const before=halves.map(({w})=>({joints:w.body!.joints,position:{...w.body!.position},yaw:w.body!.yaw,frame:w.frame}));
        commit!();
        expect(austin.body!.position).toEqual(before[0].position);
        halves.forEach(({w,from,to,maxJump},i)=>{
          const b=w.body!,{joints,position,yaw,frame}=before[i];
          // CSV length 35 completes on the last of 34 baked half-frames, when fewer than two remain.
          expect([from.length,from.playedHalfFrames,frame]).toEqual([35,34,34]);
          expect(b.yaw).toBe(yaw);
          const last=extracted(from,frame),start=to.frames[0];
          const jumps=b.joints.map((joint,j)=>({x:joint.x-joints[j].x,y:joint.y-joints[j].y,z:joint.z-joints[j].z}));
          jumps.forEach((jump,j)=>{
            const authored=rotate({x:start[j].x-last[j].x,y:start[j].y-last[j].y,z:start[j].z-last[j].z},yaw);
            expect(jump.x).toBeCloseTo(b.position.x-position.x+authored.x,6);
            expect(jump.y).toBeCloseTo(b.position.y-position.y+authored.y,6);
            expect(jump.z).toBeCloseTo(b.position.z-position.z+authored.z,6);
          });
          expect(Math.max(...jumps.map(v=>Math.hypot(v.x,v.y,v.z)))).toBeCloseTo(maxJump,2);
        });
        // The derived P2 continues the receiver's root horizontally; its 2-unit drop is authored.
        const receiverRoot={x:rock.body!.joints[0].x-before[1].joints[0].x,z:rock.body!.joints[0].z-before[1].joints[0].z};
        expect(Math.hypot(receiverRoot.x,receiverRoot.z)).toBeLessThan(0.1);
      };
    });
    for(let i=0;i<60 && austin.state===100;i++) {
      austin.rerun=true;rock.rerun=true;
      match.update();
    }
    expect(handoff).toHaveBeenCalledTimes(1);
    expect([austin.state,rock.state]).toEqual([72,73]);
    expect(austin.engagement).toBe(pair);expect(rock.engagement).toBe(pair);expect(pair.kind).toBe("submission");
    expect(pair.move).toBeNull();expect(move.finished).toBe(true);
    expect(preview.handoff).toBeNull();expect(preview.nextSlot).toBe(312);
    expect(preview.pairedEffects).toBe(1);expect(preview.wrenchEffects).toBe(0);
    expect([austin.frame,rock.frame]).toEqual([0,0]);
    expect([austin.body!.animation!.clip.file,rock.body!.animation!.clip.file]).toEqual([15022,15023]);
    match.update();expect([austin.frame,rock.frame]).toEqual([1,1]);
    for(let i=1;i<31;i++)match.update();
    expect(preview.pairedEffects).toBe(1);expect(preview.wrenchEffects).toBe(1);
    expect(preview.handoff).toBeNull();
    expect(players.map(w=>w.input.sampleCount)).toEqual([match.tick,match.tick]);
  });

  it("still rejects a missing receiver placement before creating the counter",()=>{
    const {preview,match,players}=previewMatch(()=>{throw new Error("Counter file 15021 lacks paired placement");}),[rock,austin]=players;
    expect(()=>preview.combat.counters.counter(rock,austin,{kind:"counter",slot:191,owner:"attacker",actorState:100,receiverState:101},match))
      .toThrow("Counter file 15021 lacks paired placement");
    expect(match.engagements).toHaveLength(0);
  });

  it.each([[false,13,11892,150],[true,27,11893,120]] as const)("connects the real strong=%s grab and positions for six updates",(strong,ticks,file,separation)=>{
    const {preview,match,pads,players}=previewMatch(catalogPlacement,separation);
    const [actor,target]=players;
    pads[0].setInput("a",true);if(!strong)pads[0].setInput("a",false);
    for(let i=1;i<ticks;i++)match.update();
    expect(actor.state).toBe(80);
    expect(actor.body!.animation!.clip.file).toBe(file);
    expect(actor.frame).toBe(strong?19:12);
    match.update();
    expect(players.map(w=>[w.state,w.body!.animation!.clip.file,w.frame])).toEqual([[81,11905,0],[82,11906,0]]);
    expect(actor.engagement?.pickTimer).toBe(strong?210:150);
    pads[0].setInput("a",false);
    for(let frame=1;frame<=6;frame++) {
      match.update();
      expect(players.map(w=>w.frame)).toEqual([frame,frame]);
      expect(actor.engagement?.pickTimer).toBe(strong?210:150);
    }
    expect(target.body!.position.z-actor.body!.position.z).toBeCloseTo(74,8);
    expect(target.body!.yaw).toBeCloseTo(180,8);
    expect(preview.handoff).toBeNull();
    expect(preview.pairedEffects).toBe(0);
  });

  it("holds the lock-up and reports a selected clip load failure without starting the move",async()=>{
    const load=vi.fn(async (files:readonly number[])=>{
      if(files.includes(13202))throw new Error("receiver unavailable");
    });
    const {preview,match,pads,players}=previewMatch(catalogPlacement,150,load);
    pads[0].setInput("a",true);pads[0].setInput("a",false);
    for(let i=0;i<19;i++)match.update();
    const pair=match.engagements[0];
    pads[0].setInput("a",true);pads[0].setInput("a",false);
    match.update();
    expect(preview.loadingMove).toBe(true);
    expect(load.mock.calls.map(([files])=>files).flat().sort()).toEqual([13201,13202]);
    await vi.waitFor(()=>expect(preview.loadingMove).toBe(false));
    match.update();
    expect(preview.handoffReason).toBe("Missing lock-up move");
    expect(match.engagements).toEqual([pair]);
    expect(pair.move).toBeNull();expect(pair.pickTimer).toBe(150);
    expect(players.map(w=>[w.state,w.frame])).toEqual([[81,6],[82,6]]);
    expect(preview.pairedEffects).toBe(0);
  });

  it("loads only the selected front swap and reverses the real move at t9",async()=>{
    const load=vi.fn(clips.load);
    const {preview,match,pads,players}=previewMatch(catalogPlacement,150,load,7n);
    const press=(index:number,input:"a"|"b"|"r")=>{pads[index].setInput(input,true);pads[index].setInput(input,false);};
    press(0,"a");
    for(let i=0;i<18;i++)match.update();
    press(1,"r");
    match.update();
    const pair=match.engagements[0];
    expect(pair.reversal).toMatchObject({rolled:true,reversed:true});
    press(0,"b");
    match.update();
    expect(players.map(w=>[w.state,w.frame])).toEqual([[81,6],[82,6]]);
    await vi.waitFor(()=>expect(preview.loadingMove).toBe(false));
    match.update();
    expect(players.map(w=>[w.state,w.body!.animation!.clip.file])).toEqual([[85,13397],[86,13398]]);
    expect(pair.reversal.frontPending).toBe(true);
    const variant=availableAttack(movesets[0],9,combatCatalog)!;
    expect(load.mock.calls.map(([files])=>files).flat().sort()).toEqual(
      [13397,13398,variant.master.actorFile,variant.master.receiverFile].sort());
    for(let frame=1;frame<47;frame++)match.update();
    expect(pair.actor).toBe(players[0]);
    expect(pair.actor.frame).toBe(46);
    match.update();
    expect(players.map(w=>[w.state,w.body!.animation!.clip.file])).toEqual([[86,variant.master.receiverFile],[85,variant.master.actorFile]]);
    expect(pair.actor).toBe(players[1]);
    expect(pair.reversal).toMatchObject({frontPending:false,swapDone:true});
    expect(preview.pairedEffects).toBe(0);
  });

  it("routes A+B through the actual standing-strike pipeline",()=>{
    const {preview,match,pads,players}=previewMatch();
    pads[0].setInput("a",true);pads[0].setInput("b",true);match.update();
    expect(players[0].state).toBe(34);expect(preview.handoff).toBeNull();
    pads[0].setInput("b",false);match.update();
    expect(players[0].state).toBe(34);expect(preview.combat.strikes.isPending(players[0])).toBe(false);
    expect(players[0].body!.animation!.clip.file).toBe(preview.combat.strikes.instance(players[0]).move.master.actorFile);
    expect(players[0].frame).toBe(1);
    expect(players[0].input.sampleCount).toBe(2);
  });
});

describe("normalized per-model strike reach (CHAR-D6)",()=>{
  type Vectors=readonly [attacker:readonly number[],receiver:readonly number[]];
  interface Approach {
    /** Fixed slot started directly in its strike state, or a real input sequence. */
    readonly forced?:{state:34|35;slot:number};
    readonly input?:"weak tap"|"diagonal run";
    /** Roster indices for P1 (attacker) and P2. */
    readonly cast?:readonly [number,number];
  }
  /**
   * P1 at (0, 90, -206) facing +Z and P2 `d` cm ahead facing back, or the
   * northeast running diagonal; seed 42 with the stagger draw pinned to 999.
   */
  function reach(d:number,[attacker,receiver]:Vectors,{forced,input="weak tap",cast=[0,1]}:Approach) {
    const vectors=[attacker,receiver];
    const radiiFor=vi.fn((w:{index:number})=>vectors[w.index]);
    const preview=new StrikePreview(clips,radiiFor,catalogPlacement,clips.load);
    const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion}),pads=[new VirtualPad(),new VirtualPad()];
    const diagonal=!forced && input==="diagonal run";
    const players=pads.map((source,index)=>match.addWrestler({source,...roster[cast[index]],state:1,regions:preview.regions,
      body:diagonal
        ? {position:{x:-190+index*d*Math.SQRT1_2,y:90,z:-190+index*d*Math.SQRT1_2},yaw:index?225:45,speed:2,movementStyle:0}
        : {position:{x:0,y:90,z:-206+index*d},yaw:index*180,speed:2,movementStyle:0}}));
    preview.motion.initializeFocus(match);
    vi.spyOn(match.rng,"draw").mockReturnValue(999);
    const [actor,target]=players,strikes=preview.combat.strikes;
    if(forced)expect(strikes.start(actor,match,forced.state,forced.slot)).toBe(true);
    else if(input==="weak tap"){pads[0].setInput("b",true);pads[0].setInput("b",false);}
    else {
      pads[0].setInput("up",true);pads[0].setInput("right",true);pads[0].setInput("cDown",true);match.update();
      pads[0].setInput("cDown",false);
      updates({match} as PreviewMatch,8);
      pads[0].setInput("b",true);match.update();
      pads[0].setInput("b",false);pads[0].setInput("up",false);pads[0].setInput("right",false);
    }
    let contactFrame:number|null=null,slot:number|null=null,clip:number|null=null;
    for(let update=0;update<80;update++){
      match.update();
      const active=strikes.activeMove(actor);
      if(active){slot=active.slot;clip=actor.body!.animation!.clip.file;}
      if(contactFrame===null && active && strikes.instance(actor).connected)contactFrame=actor.frame;
    }
    return {contactFrame,slot,clip,dispatches:preview.strikeEffects,health:preview.condition.snapshot(target).health,
      callers:new Set(radiiFor.mock.calls.map(([w])=>w.index))};
  }
  const austin=()=>[radii,radii] as const,legacy=()=>[legacyRadii,legacyRadii] as const;

  it("lands Rock's weak-tap Front Kick at 142 cm and misses at 148 cm with normalized Austin",()=>{
    const near=reach(142,austin(),{}),far=reach(148,austin(),{});
    expect(near).toMatchObject({slot:174,clip:13116,contactFrame:9,dispatches:1,health:252});
    expect(near.callers).toEqual(new Set([0,1]));
    expect(far).toMatchObject({slot:174,clip:13116,contactFrame:null,dispatches:0,health:255});
    // The legacy 2x vector still reaches the farther receiver.
    expect(reach(148,legacy(),{})).toMatchObject({slot:174,contactFrame:9,dispatches:1});
    expect(reach(147,austin(),{forced:{state:34,slot:174}}).contactFrame).toBe(9);
    expect(reach(148,austin(),{forced:{state:34,slot:174}}).contactFrame).toBeNull();
  });

  it("limits Rock's real running Clothesline 196 to 354 cm on the diagonal",()=>{
    expect(reach(354,austin(),{input:"diagonal run"})).toMatchObject({slot:196,clip:15306,contactFrame:12,dispatches:1});
    expect(reach(355,austin(),{input:"diagonal run"})).toMatchObject({slot:196,contactFrame:null,dispatches:0,health:255});
    expect(reach(355,legacy(),{input:"diagonal run"})).toMatchObject({slot:196,dispatches:1});
  });

  it("calibrates forced Standing Clothesline 190 at 204/205 cm, asymmetric between Austin and AKI Man",()=>{
    const forced={state:35,slot:190} as const;
    expect(reach(204,austin(),{forced})).toMatchObject({clip:15030,contactFrame:18,dispatches:1});
    expect(reach(205,austin(),{forced})).toMatchObject({contactFrame:null,dispatches:0});
    expect(reach(205,legacy(),{forced}).dispatches).toBe(1);
    // Austin attacking hits at 204 cm; AKI Man's attacker vector misses the same Austin receiver.
    expect(reach(204,[radii,akiRadii],{forced}).dispatches).toBe(1);
    expect(reach(204,[akiRadii,radii],{forced})).toMatchObject({contactFrame:null,dispatches:0});
  });

  it("calibrates Austin's forced Austin Punch 188 at 167/168 cm",()=>{
    const forced={state:35,slot:188} as const,cast=[1,0] as const;
    expect(reach(167,austin(),{forced,cast})).toMatchObject({clip:15198,contactFrame:17,dispatches:1});
    expect(reach(168,austin(),{forced,cast})).toMatchObject({contactFrame:null,dispatches:0});
    expect(reach(167,[radii,akiRadii],{forced,cast}).dispatches).toBe(1);
    expect(reach(168,legacy(),{forced,cast}).dispatches).toBe(1);
  });
});
