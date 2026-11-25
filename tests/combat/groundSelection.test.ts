/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/groundSelection.test.ts
 *
 * The ground placement review's stand-ins, approved 2026-11-24 (docs/animations/ground-placement-review.md, decision log
 * §32): one placement per ground slot category, the 12168 setup that moves the attacker (not the opponent) to the
 * category's start spot, the rollover from there, and pelvis re-anchoring at every continuation start. Pure functions,
 * catalog data, then real clips through the combat preview and the virtual pad.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition, clipLoader } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { groundClipConfig, groundFiles, pickUpConfig } from "../../src/data/combat/ground";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import type { ClipLibrary } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { rotate } from "../../src/game/combat/geometry";
import type { Vec3 } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import { groundCategory, groundDragPlan, inversePlacement, rolloverPlan } from "../../src/game/combat/matSelection";
import type { GroundCategory } from "../../src/game/combat/matSelection";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { VirtualPad } from "../../src/game/VirtualController";

const roster=combatCatalog.wrestlers.slice(0,4),movesets=roster.map(w=>w.moveset);
const [ROCK,AUSTIN,TAKER]=[0,1,2];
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
let clips:ClipLibrary,radii:readonly number[];
beforeAll(async()=>{
  [clips,radii]=await Promise.all([loadStrikeClips(movesets,combatCatalog,bytes),loadModelHitRadii("assets/characters/models/aki_man.glb",bytes)]);
});

const dist=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const flat=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z);
/** Mean joint distance between two world poses (cm). */
const poseJump=(a:readonly Vec3[],b:readonly Vec3[])=>a.reduce((sum,p,i)=>sum+dist(p,b[i]),0)/a.length;

/** Slot → category and whether it is a reversal (played from 71 with the roles swapped). */
const SLOT_CATEGORY:Record<number,[GroundCategory,boolean]>={
  236:["faceUpHead",false],237:["faceUpHead",true],238:["faceDownHead",false],239:["faceDownHead",true],
  240:["faceUpFeet",false],241:["faceUpFeet",true],242:["faceDownFeet",false],243:["faceDownFeet",true],
  244:["sittingHead",false],245:["sittingHead",true],246:["kneelingHead",false],247:["kneelingHead",true],
  248:["sittingFeet",false],249:["sittingFeet",true],250:["kneelingFeet",false],251:["kneelingFeet",true],
  155:["faceUpHead",false],156:["faceDownHead",false],157:["faceUpFeet",false],158:["faceDownFeet",false],
};

describe("ground placement stand-ins (review decisions 1, 3, 5)",()=>{
  it("maps posture and end to the eight slot categories",()=>{
    const p=(faceDown:boolean,sitting:boolean)=>({lying:true,faceDown,sitting});
    expect([true,false].flatMap(atHead=>[p(false,false),p(true,false),p(false,true),p(true,true)].map(x=>groundCategory(atHead,x))))
      .toEqual(["faceUpHead","faceDownHead","sittingHead","kneelingHead","faceUpFeet","faceDownFeet","sittingFeet","kneelingFeet"]);
  });

  it("holds the approved category placements and their inverses",()=>{
    const cm=(c:GroundCategory)=>{const {translation:t,yaw}=groundClipConfig.placements[c];return [t.x,t.z,yaw];};
    expect(Object.fromEntries((Object.keys(groundClipConfig.placements) as GroundCategory[]).map(c=>[c,cm(c)]))).toEqual({
      faceUpHead:[0,100,0],faceDownHead:[0,130,180],faceUpFeet:[0,150,180],faceDownFeet:[0,140,0],
      sittingHead:[0,90,0],sittingFeet:[20,60,180],kneelingHead:[-20,120,180],kneelingFeet:[0,100,0],
    });
    // A 0° placement inverts to the opposite offset; a 180° placement is its own inverse.
    expect(inversePlacement(groundClipConfig.placements.faceUpHead)).toEqual({translation:{x:0,y:0,z:-100},yaw:0});
    const kneeling=inversePlacement(groundClipConfig.placements.kneelingHead);
    expect(kneeling.yaw).toBe(180);
    expect(kneeling.translation.x).toBeCloseTo(-20,9);expect(kneeling.translation.z).toBeCloseTo(120,9);
  });

  it("puts every preview ground move's receiver at its category placement in the catalog (reversals inverted)",()=>{
    let checked=0;
    for(const moveset of movesets)for(const [slot,[category,reversal]] of Object.entries(SLOT_CATEGORY)) {
      const move=availableAttack(moveset,Number(slot),combatCatalog);
      if(!move)continue;
      const want=reversal ? inversePlacement(groundClipConfig.placements[category]) : groundClipConfig.placements[category];
      const got=combatCatalog.clip(move.master.receiverFile).placement!;
      expect(got.status).toBe("hypothesis");
      expect(got.translation.x).toBeCloseTo(want.translation.x,6);
      expect(got.translation.z).toBeCloseTo(want.translation.z,6);
      expect(((got.yaw-want.yaw)%360+360)%360).toBe(0);
      checked++;
    }
    expect(checked).toBe(4*16+4); // every 236–251 slot for all four, plus Rock's 155/157 and Taker's/Kane's 155
  });

  it("times the rollover pairs from their baked lengths and turns the opponent 180° at the end",()=>{
    const pairs=[...groundClipConfig.rollover.faceDown,...groundClipConfig.rollover.faceUp];
    pairs.forEach(({actor,receiver},i)=>{
      const a=clipDefinition(actor),r=clipDefinition(receiver);
      expect([a.timingSource,r.timingSource]).toEqual(["mat-fallback","mat-fallback"]);
      expect([a.length,r.length]).toEqual([a.playedHalfFrames,a.playedHalfFrames]);
      expect(a.length).toBe(i%2 ? 24 : 32);
      expect([a.endCode,a.endTurn]).toEqual([1,0]);
      expect(r.endCode).toBe(i<4 ? 20 : 21);
      expect(Math.abs(r.endTurn)).toBe(180);
    });
    // The preload: 12168, the 64 pick-up files and 24 drag files (2026-11-25) and the 16 rollover files.
    const drag=[12326,12334,12342,12350].flatMap(first=>Array.from({length:6},(_,i)=>first+i));
    const pickUp=Object.values(pickUpConfig.approaches).flatMap(a=>[...a.long,...a.short]).flatMap(f=>[f,f+1]);
    expect(groundFiles).toEqual([12168,...pickUp,...drag,...Array.from({length:16},(_,i)=>12358+i)].sort((a,b)=>a-b));
    // nm-engine-animations.csv: 10 updates (its 10 baked half-frames), standing to the bent pose.
    expect(clipDefinition(12168)).toMatchObject({length:10,playedHalfFrames:10,timingSource:"engine-csv"});
  });

  it("picks approach 3 at the feet and 1, 2 or 4 at the head by the match RNG; no rollover for a sitting opponent",()=>{
    const plan=rolloverPlan(groundClipConfig);
    const preview=new StrikePreview(clips,radii,catalogPlacement);
    const match=new Match({seed:7n,states:preview.motion.states,animation:preview.motion});
    const who=(faceDown:boolean,sitting=false)=>({posture:{lying:true,faceDown,sitting}}) as unknown as Wrestler;
    const me=who(false);
    expect(plan(me,who(true),match,false)).toMatchObject({actor:{file:12362,rootMotion:true},receiver:{file:12363},placement:groundClipConfig.placements.faceDownFeet});
    expect(plan(me,who(false),match,false)).toMatchObject({actor:{file:12370},receiver:{file:12371},placement:groundClipConfig.placements.faceUpFeet});
    const head=new Set(Array.from({length:30},()=>plan(me,who(true),match,true)!.actor.file));
    expect([...head].sort()).toEqual([12358,12360,12364]);
    expect(plan(me,who(false,true),match,true)).toBeNull();
  });
});

describe("roster-wide ground placements (spot check, decision log §35)",()=>{
  const grounds=()=>{
    const seen=new Map<number,{move:NonNullable<ReturnType<typeof availableAttack>>;slot:number;continuation:ReturnType<typeof availableAttack>}>();
    for(const {moveset} of combatCatalog.wrestlers)for(const slot of Object.keys(SLOT_CATEGORY).map(Number)) {
      const move=availableAttack(moveset,slot,combatCatalog);
      if(!move || seen.has(move.record.id))continue;
      const continuationSlot=moveset.slots.get(slot)?.continuationSlot;
      seen.set(move.record.id,{move,slot,continuation:continuationSlot ? availableAttack(moveset,continuationSlot,combatCatalog) : null});
    }
    return [...seen.values()];
  };

  it("puts every roster ground move's receiver at its category placement (reversals inverted)",()=>{
    const all=grounds();
    for(const {move,slot} of all) {
      const [category,reversal]=SLOT_CATEGORY[slot];
      const want=reversal ? inversePlacement(groundClipConfig.placements[category]) : groundClipConfig.placements[category];
      const got=combatCatalog.clip(move.master.receiverFile).placement!;
      expect(got.status,move.record.name).toBe("hypothesis");
      expect(got.translation.x).toBeCloseTo(want.translation.x,6);
      expect(got.translation.z).toBeCloseTo(want.translation.z,6);
      expect(((got.yaw-want.yaw)%360+360)%360).toBe(0);
    }
    expect(all.length).toBe(71); // 26 reviewed (all eight reversals included) + 45 from the spot check
  });

  it("places every roster hold/pin continuation receiver so that his pelvis continues under the re-anchoring rule",async()=>{
    const load=clipLoader(bytes);
    const held=grounds().filter(g=>g.continuation);
    expect(held.length).toBe(51);
    for(const {move,slot,continuation} of held) {
      const [a,r,ca,cr]=await Promise.all([move.master.actorFile,move.master.receiverFile,continuation!.master.actorFile,continuation!.master.receiverFile].map(load));
      const [category,reversal]=SLOT_CATEGORY[slot];
      expect(reversal).toBe(false);
      const p1=groundClipConfig.placements[category];
      // MOVE-SYSTEM §6.4 (decision 2): the actor is re-anchored (no part-1 end turn at the handoff, §36), then the
      // receiver is placed from him by the continuation's placement; his first loop pelvis must land on his last one.
      const an=a.frames[a.frames.length-1][0],rn=r.frames[r.frames.length-1][0],yaw=p1.yaw;
      const end={x:p1.translation.x+rotate(rn,p1.yaw).x-an.x,z:p1.translation.z+rotate(rn,p1.yaw).z-an.z};
      const first=rotate(cr.frames[0][0],yaw);
      const want={x:end.x+ca.frames[0][0].x-first.x,z:end.z+ca.frames[0][0].z-first.z};
      const got=combatCatalog.clip(continuation!.master.receiverFile).placement!;
      expect(got.status,move.record.name).toBe("hypothesis");
      expect(flat(got.translation,want),move.record.name).toBeLessThan(1); // stored to the centimetre
      expect(Math.abs(((got.yaw-yaw)%360+540)%360-180),move.record.name).toBeLessThan(0.5);
    }
  });
});

/** `attacker` standing at `attackerZ` facing +Z; `target` lying (posture given) at `targetZ`, held down for the test. */
function downed(attacker:number,target:number,attackerZ:number,faceDown:boolean,targetZ=100) {
  const preview=new StrikePreview(clips,radii,catalogPlacement);
  const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion});
  const spots=[attackerZ,targetZ],pads=spots.map(()=>new VirtualPad());
  const [a,t]=[attacker,target].map((profile,index)=>match.addWrestler({source:pads[index],...roster[profile],state:1,
    regions:preview.regions,body:{position:{x:0,y:90,z:spots[index]},yaw:0,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  t.posture={lying:true,faceDown,sitting:false};
  match.setState(t,49);
  preview.timers.extendGetUp(t,400);
  return {preview,match,pads,a,t};
}
type Downed=ReturnType<typeof downed>;
function press(s:Downed,button:"a"|"cLeft"):void {s.pads[0].setInput(button,true);s.match.update();s.pads[0].setInput(button,false);}
/** Updates until `done`; returns the per-update world joints of both wrestlers, recorded after each update. */
function run(s:Downed,done:()=>boolean,limit:number) {
  const frames:{a:readonly Vec3[];t:readonly Vec3[];states:[number,number]}[]=[];
  for(let i=0;i<limit && s.preview.handoff===null && !done();i++) {
    s.match.update();
    frames.push({a:s.a.body!.joints,t:s.t.body!.joints,states:[s.a.state,s.t.state]});
  }
  return frames;
}
/** Pose jumps at the first update in `states` (compared with the update before it). */
function jumpInto(frames:ReturnType<typeof run>,states:readonly number[][]) {
  const i=frames.findIndex(f=>states.some(([x,y])=>f.states[0]===x && f.states[1]===y));
  expect(i).toBeGreaterThan(0);
  return {at:i,actor:poseJump(frames[i-1].a,frames[i].a),receiver:poseJump(frames[i-1].t,frames[i].t)};
}

describe("real ground grapples through the preview",()=>{
  it("moves Undertaker, not Austin, to the face-up head spot during 12168, then plays the Choke Hold into its hold without a jump",()=>{
    const s=downed(TAKER,AUSTIN,20,false);
    const austinBase={...s.t.body!.position},austinPose=s.t.body!.joints;
    press(s,"a");
    expect([s.a.state,s.t.state]).toEqual([70,71]);
    expect(s.a.body!.animation!.clip.file).toBe(12168);
    const setup=run(s,()=>s.a.state!==70,20);
    // The setup lasts 12168's 10 updates (the entry update included); Austin never moves.
    expect(setup.length).toBe(9);
    expect(s.t.body!.position).toEqual(austinBase);
    expect(poseJump(austinPose,setup[0].t)).toBeLessThan(1);
    // Undertaker ends 1.0 m from Austin's root, facing along him (face-up head: [0, 0, 1.0] m / 0°), and the Choke Hold
    // starts there: PairedMoves' re-placement of Austin is a no-op.
    expect([s.a.state,s.t.state]).toEqual([85,86]);
    expect(s.a.engagement!.move!.move.record.name).toBe("Choke Hold");
    expect(flat(s.a.body!.position,austinBase)).toBeCloseTo(100,6);
    expect(s.a.body!.position.z).toBeCloseTo(0,6);
    expect(s.a.body!.yaw).toBeCloseTo(0,6);
    expect(flat(s.t.body!.position,austinBase)).toBeLessThan(1e-9);
    // The move hands off to its submission loop (72/73). Before re-anchoring the attacker jumped 105 cm here.
    const move=run(s,()=>s.a.state!==85,200);
    expect([s.a.state,s.t.state]).toEqual([72,73]);
    const hold=jumpInto(move,[[72,73]]);
    expect(hold.actor).toBeLessThan(6);
    expect(hold.receiver).toBeLessThan(5);
  });

  it("handles a re-based continuation too: Rock's Armbar 02 into its hold",()=>{
    const s=downed(ROCK,AUSTIN,20,false);
    press(s,"a");
    const frames=run(s,()=>![70,85].includes(s.a.state),260);
    expect(s.preview.handoff).toBeNull();
    expect([s.a.state,s.t.state]).toEqual([72,73]);
    // Both pelvises continue exactly; the rest is authored motion (the engine ends a move two half-frames early, so
    // the loop continues a frame the player never saw). The engine jumped the attacker 19 cm here before re-anchoring.
    const hold=jumpInto(frames,[[72,73]]);
    const before=frames[hold.at-1],after=frames[hold.at];
    expect(flat(before.a[0],after.a[0])).toBeLessThan(4);
    expect(flat(before.t[0],after.t[0])).toBeLessThan(4);
    expect(hold.actor).toBeLessThan(12);
    expect(hold.receiver).toBeLessThan(5);
  });

  it("rolls a face-down Austin from the feet (approach 3) after the C-Left setup, leaving him face up on his lying pose",()=>{
    const s=downed(ROCK,AUSTIN,30,true);
    // Worn down, so he stays in 49 after the roll instead of getting straight up (a fresh get-up clock is 0).
    s.preview.condition.set(s.t,{health:10});s.preview.spirit.set(s.t,{spirit:0});
    const austinBase={...s.t.body!.position};
    press(s,"cLeft");
    expect([s.a.state,s.t.state]).toEqual([70,71]);
    run(s,()=>s.a.state!==70,20);
    expect([s.a.state,s.t.state]).toEqual([54,55]);
    expect([s.a.body!.animation!.clip.file,s.t.body!.animation!.clip.file]).toEqual([12362,12363]);
    // Face-down feet spot: [0, 0, 1.4] m / 0°. Austin has not moved.
    expect(s.a.body!.position.z).toBeCloseTo(100-140,6);
    expect(flat(s.t.body!.position,austinBase)).toBeLessThan(1e-9);
    const roll=run(s,()=>s.a.state!==54,40);
    expect([s.a.state,s.t.state]).toEqual([48,49]);
    expect(s.t.posture).toEqual({lying:true,faceDown:false,sitting:false});
    // The 180° end turn lands him on face-up lying pose 1 where the roll left him.
    expect(s.t.body!.animation!.clip.file).toBe(12877);
    const end=jumpInto(roll,[[48,49]]);
    expect(end.receiver).toBeLessThan(5);
  });
});

describe("ground drag (drag source packet, approved 2026-11-25)",()=>{
  const DRAG:Record<string,[number,[number,number,number]]>={
    faceUpHead:[12326,[0,130,0]],faceUpFeet:[12334,[0,150,180]],faceDownHead:[12342,[0,130,180]],faceDownFeet:[12350,[0,140,0]],
  };

  it("holds the four approaches with their clocks and placements; sitting and kneeling opponents keep the gap",()=>{
    for(const [category,[first,[x,z,yaw]]] of Object.entries(DRAG)) {
      const drag=groundClipConfig.drag[category as GroundCategory]!;
      expect([drag.entry,drag.loop,drag.letGo]).toEqual([0,2,4].map(i=>({actor:first+i,receiver:first+i+1})));
      expect(drag.placement.translation).toEqual({x,y:0,z});
      expect(drag.placement.yaw).toBe(yaw);
      for(const [offset,length] of [[0,22],[2,26],[4,10]]) {
        expect([clipDefinition(first+offset),clipDefinition(first+offset+1)].map(c=>[c.length,c.timingSource])).toEqual([[length,"mat-fallback"],[length,"mat-fallback"]]);
      }
      expect(clipDefinition(first+4).endCode).toBe(1);
      expect(clipDefinition(first+5)).toMatchObject({endCode:category.startsWith("faceUp") ? 20 : 21,endTurn:0});
      for(const step of [drag.entry,drag.loop,drag.letGo]) expect(groundFiles).toEqual(expect.arrayContaining([step.actor,step.receiver]));
    }
    // Three approaches start where the 70 setup leaves the attacker; face up at the head needs 1.3 m instead of 1.0 m.
    expect(groundClipConfig.drag.faceUpFeet!.placement).toEqual(groundClipConfig.placements.faceUpFeet);
    expect(groundClipConfig.drag.faceDownHead!.placement).toEqual(groundClipConfig.placements.faceDownHead);
    expect(groundClipConfig.drag.faceDownFeet!.placement).toEqual(groundClipConfig.placements.faceDownFeet);
    expect(groundClipConfig.placements.faceUpHead.translation.z).toBe(100);
    const plan=groundDragPlan(groundClipConfig);
    const lying=(posture:{faceDown:boolean;sitting:boolean})=>({posture:{lying:true,...posture}}) as unknown as Wrestler;
    expect(plan(lying({faceDown:false,sitting:false}),lying({faceDown:false,sitting:false}),true)?.loop.actor).toBe(12328);
    for(const faceDown of [false,true]) for(const atHead of [false,true]) {
      expect(plan(lying({faceDown,sitting:true}),lying({faceDown,sitting:true}),atHead)).toBeNull();
    }
  });

  it.each([
    // [category, Austin's z, Rock's z, face down, the drag's direction along z]
    ["faceUpHead",110,30,false,-1],
    ["faceUpFeet",-110,-30,false,1],
    ["faceDownHead",-110,-30,true,1],
    ["faceDownFeet",110,30,true,-1],
  ] as const)("drags %s with real clips: continuous through every step, about 62 cm a cycle, stopping before the ropes",(category,targetZ,attackerZ,faceDown,direction)=>{
    const s=downed(ROCK,AUSTIN,attackerZ,faceDown,targetZ);
    const [first,[,spot]]=DRAG[category];
    const austinStart={...s.t.body!.pelvis};
    // Hold C-Left from the entry on: the setup, then the drag until the ropes stop it.
    s.pads[0].setInput("cLeft",true);
    s.match.update();
    expect([s.a.state,s.t.state]).toEqual([70,71]);
    const frames:{a:readonly Vec3[];t:readonly Vec3[];files:[number,number];touched:number}[]=[];
    for(let i=0;i<400 && s.preview.handoff===null && s.a.state===70;i++) {
      s.match.update();
      frames.push({a:s.a.body!.joints,t:s.t.body!.joints,files:[s.a.body!.animation!.clip.file,s.t.body!.animation!.clip.file],
        touched:s.a.body!.loc.touched.length+s.t.body!.loc.touched.length});
    }
    expect(s.preview.handoff).toBeNull();
    expect([s.a.state,s.t.state]).toEqual([48,49]);
    expect(s.t.posture).toEqual({lying:true,faceDown,sitting:false});
    const steps=frames.map(f=>f.files[0]);
    const entry=steps.indexOf(first),loop=steps.indexOf(first+2),letGo=steps.indexOf(first+4);
    expect(entry).toBeGreaterThan(0);
    // Both members play the same step on every update until the release (the last frame is after it).
    expect(frames.slice(entry,-1).every(f=>f.files[1]===f.files[0]+1)).toBe(true);
    const loopUpdates=steps.filter(file=>file===first+2).length,cycles=loopUpdates/26;
    expect(Number.isInteger(cycles)).toBe(true);
    // From mid-ring every approach fits at least one cycle; the ropes stop it before either wrestler touches them.
    expect(cycles).toBeGreaterThanOrEqual(1);
    expect(frames.every(f=>f.touched===0)).toBe(true);
    expect(steps.slice(letGo).filter(file=>file===first+4).length).toBe(10);
    // At the end of the entry Rock stands at the drag placement from Austin's root, Austin not having moved.
    const entryEnd=frames[loop-1];
    expect(flat(entryEnd.t[0],austinStart)).toBeLessThan(1e-6);
    expect(flat(entryEnd.a[0],{x:0,z:targetZ+direction*spot})).toBeLessThan(25);
    // No pelvis jumps anywhere, the release to 48/49 included: authored gait steps reach 5 cm an update and the
    // setup-to-entry pose change 6 cm (a missed re-anchoring would jump about 62 cm). Poses at each step change move
    // by their authored differences only.
    for(let i=entry;i<frames.length;i++) {
      expect(flat(frames[i-1].a[0],frames[i].a[0])).toBeLessThan(7);
      expect(flat(frames[i-1].t[0],frames[i].t[0])).toBeLessThan(7);
    }
    for(const at of [loop,letGo]) {
      expect(poseJump(frames[at-1].a,frames[at].a)).toBeLessThan(6);
      expect(poseJump(frames[at-1].t,frames[at].t)).toBeLessThan(6);
    }
    // Austin travelled with Rock, straight along the drag direction, about 62 cm per cycle.
    const moved=s.t.body!.pelvis.z-austinStart.z;
    expect(Math.sign(moved)).toBe(direction);
    expect(Math.abs(moved)/cycles).toBeGreaterThan(55);
    expect(Math.abs(moved)/cycles).toBeLessThan(70);
    expect(Math.abs(s.t.body!.pelvis.x-austinStart.x)).toBeLessThan(15);
  });

  it("lets go after the cycle in progress when C-Left is released mid-ring",()=>{
    const s=downed(ROCK,AUSTIN,30,false,110);
    s.pads[0].setInput("cLeft",true);
    s.match.update();
    const file=()=>s.a.body!.animation!.clip.file;
    run(s,()=>file()===12328,60);
    run(s,()=>false,5);
    s.pads[0].setInput("cLeft",false);
    // The cycle finishes (21 more updates) before the let-go.
    const rest=run(s,()=>file()!==12328,40);
    expect(rest.length).toBe(21);
    expect(file()).toBe(12330);
    run(s,()=>s.a.state!==70,20);
    expect([s.a.state,s.t.state]).toEqual([48,49]);
  });
});

describe("continuation re-anchoring on an integrated hold",()=>{
  it("starts Rock's back Surfboard Stretch loop without the 52 cm jump",()=>{
    const preview=new StrikePreview(clips,radii,catalogPlacement);
    const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion});
    const spots=[-150,-84],pads=spots.map(()=>new VirtualPad());
    const [rock,austin]=[ROCK,AUSTIN].map((profile,index)=>match.addWrestler({source:pads[index],...roster[profile],state:1,
      regions:preview.regions,body:{position:{x:0,y:90,z:spots[index]},yaw:0,speed:2,movementStyle:0}}));
    preview.motion.initializeFocus(match);
    pads[0].setInput("a",true);match.update();pads[0].setInput("a",false);
    for(let i=0;i<40 && preview.handoff===null && rock.state===80;i++){austin.body!.yaw=0;match.update();}
    expect([rock.state,austin.state]).toEqual([81,82]);
    rock.engagement!.hold.strong=true;
    for(let i=0;i<6;i++)match.update();
    pads[0].setInput("a",true);match.update();pads[0].setInput("a",false);
    expect(rock.engagement!.move!.move.record.name).toBe("Surfboard Stretch");
    const frames:{a:readonly Vec3[];t:readonly Vec3[];states:[number,number]}[]=[];
    for(let i=0;i<300 && preview.handoff===null && rock.state===85;i++){match.update();frames.push({a:rock.body!.joints,t:austin.body!.joints,states:[rock.state,austin.state]});}
    expect(preview.handoff).toBeNull();
    const hold=jumpInto(frames,[[72,73],[74,75]]);
    expect(hold.actor).toBeLessThan(6);
    expect(hold.receiver).toBeLessThan(5);
  });
});
