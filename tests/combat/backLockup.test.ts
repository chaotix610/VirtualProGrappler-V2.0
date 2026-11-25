/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/backLockup.test.ts
 *
 * The in-ring back hold and its chained links, on the user-approved 2026-11-24 stand-ins from the back-grapple
 * source packet (docs/animations/back-grapple-source-packet.md), with real clips through the virtual pad.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { frontLockupConfig } from "../../src/data/combat/lockup";
import { loadStrikeClips, strikeClipFiles } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import type { ClipLibrary } from "../../src/game/combat/animation";
import { angleDifference, rotate } from "../../src/game/combat/geometry";
import type { Vec3 } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { VirtualPad } from "../../src/game/VirtualController";

const roster=combatCatalog.wrestlers.slice(0,4),movesets=roster.map(w=>w.moveset);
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

/** Rock at the origin facing +Z; Austin 66 ahead, facing away (back) or toward Rock (front). */
function previewMatch(facingAway=true) {
  const preview=new StrikePreview(clips,radii,catalogPlacement);
  const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion});
  const spots=[{x:0,z:0,yaw:0},{x:0,z:66,yaw:facingAway?0:180}],pads=spots.map(()=>new VirtualPad());
  const players=pads.map((source,index)=>match.addWrestler({source,...roster[index],state:1,regions:preview.regions,
    body:{position:{x:spots[index].x,y:90,z:spots[index].z},yaw:spots[index].yaw,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  return {preview,match,pads,players,facingAway};
}
type Setup=ReturnType<typeof previewMatch>;
const relative=(actor:Wrestler,receiver:Wrestler)=>{
  const a=actor.body!,r=receiver.body!,local=rotate({x:r.position.x-a.position.x,y:0,z:r.position.z-a.position.z},-a.yaw);
  return {x:local.x,z:local.z,yaw:angleDifference(r.yaw-a.yaw,0)};
};
/** Root travel of a member's clip from frame 0 to its current frame, in the clip's own frame. */
const travel=(w:Wrestler,frame=w.frame)=>{
  const f=w.body!.animation!.clip.frames;
  return {x:f[frame][0].x-f[0][0].x,z:f[frame][0].z-f[0][0].z};
};
/** Expect `receiver` placed at (x, z) / yaw 0 from `actor` when the pair started, plus both members' root travel since. */
const expectPlacedAt=(actor:Wrestler,receiver:Wrestler,x:number,z:number)=>{
  const rel=relative(actor,receiver),ta=travel(actor),tr=travel(receiver);
  expect(rel.yaw).toBeCloseTo(0,9);
  expect(rel.x).toBeCloseTo(x+tr.x-ta.x,4);expect(rel.z).toBeCloseTo(z+tr.z-ta.z,4);
};
/** A member's world pose at `frame` of his current clip, rewinding the root travel since then. */
const framePose=(w:Wrestler,frame:number):readonly Vec3[]=>{
  const b=w.body!,t=travel(w),back=rotate({x:t.x,y:0,z:t.z},b.yaw),r=travel(w,frame),fwd=rotate({x:r.x,y:0,z:r.z},b.yaw);
  const base={x:b.position.x-back.x+fwd.x,y:b.position.y,z:b.position.z-back.z+fwd.z},f=b.animation!.clip.frames;
  return f[frame].map(j=>{const v=rotate({x:j.x-f[frame][0].x+f[0][0].x,y:j.y,z:j.z-f[frame][0].z+f[0][0].z},b.yaw);return {x:base.x+v.x,y:base.y+v.y,z:base.z+v.z};});
};
const largestJump=(a:readonly Vec3[],b:readonly Vec3[])=>Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-b[i].y,p.z-b[i].z)));
/** Tap A and update until the lock-up forms. A target facing away is held facing away (standing focus turns him). */
function grab(s:Setup) {
  s.pads[0].setInput("a",true);s.match.update();s.pads[0].setInput("a",false);
  for(let i=0;i<40 && s.preview.handoff===null && s.players[0].state===80;i++) {
    if(s.facingAway)s.players[1].body!.yaw=0;
    s.match.update();
  }
}
const position=(s:Setup)=>{for(let i=0;i<6;i++)s.match.update();};
const press=(s:Setup,button:"a"|"b"|"r",hold:("left")[]=[])=>{
  for(const h of hold)s.pads[0].setInput(h,true);
  s.pads[0].setInput(button,true);s.match.update();s.pads[0].setInput(button,false);
  for(const h of hold)s.pads[0].setInput(h,false);
};

describe("approved back-hold data (back-grapple source packet, 2026-11-24)",()=>{
  it("loads the back loop and release with their UNVERIFIED stand-in clocks and end turns",()=>{
    for(const [file,length,endTurn] of [[11909,30,0],[11910,30,0],[11911,38,-9],[11912,38,167]] as const) {
      expect(clipDefinition(file)).toMatchObject({length,playedHalfFrames:length,timingSource:"lockup-fallback",endCode:1,endTurn,locationCode:null});
      expect(clips.get(file).frames).toHaveLength(length+1);
    }
    expect(frontLockupConfig.back).toEqual({lockup:{actor:11909,receiver:11910},release:{actor:11911,receiver:11912},placement:{distance:47,yaw:0}});
  });

  it("preloads the back table and counters, every back move at the recovered 16/0 placement",()=>{
    const files=new Set(strikeClipFiles(movesets,combatCatalog));
    let moves=0;
    for(const moveset of movesets)for(const slot of [73,74,75,76,77,78,79,80,81]) {
      const move=availableAttack(moveset,slot,combatCatalog)!;
      expect(files.has(move.master.actorFile) && files.has(move.master.receiverFile)).toBe(true);
      expect(catalogPlacement(move.master.receiverFile)).toMatchObject({translation:{x:0,y:0,z:16},yaw:0});
      moves++;
    }
    expect(moves).toBe(36);
  });

  it("places the defender's back counters behind him at their fitted, UNVERIFIED placements",()=>{
    const fitted:Record<number,{x:number;z:number}>={14764:{x:0,z:-61},14768:{x:0,z:-55},14762:{x:1,z:-63},14770:{x:0,z:-62},
      14752:{x:0,z:-49},14766:{x:0,z:-61},14772:{x:0,z:-53},14774:{x:0,z:-53}};
    for(const [file,{x,z}] of Object.entries(fitted)) {
      const p=catalogPlacement(Number(file));
      expect(p.translation.x).toBeCloseTo(x,9);expect(p.translation.z).toBeCloseTo(z,9);expect(p.yaw).toBe(0);expect(p.status).toBe("hypothesis");
    }
    const files=new Set(strikeClipFiles(movesets,combatCatalog));
    for(const moveset of movesets)for(const slot of [84,85]) {
      const move=availableAttack(moveset,slot,combatCatalog)!;
      expect(fitted[move.master.receiverFile]).toBeDefined();
      expect(files.has(move.master.actorFile) && files.has(move.master.receiverFile)).toBe(true);
    }
  });
});

describe("real back hold through the virtual pad",()=>{
  it("forms the back hold from behind and positions into 0.47 m / 0°",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);
    expect(s.preview.handoff).toBeNull();
    expect([rock.state,austin.state]).toEqual([81,82]);
    const pair=rock.engagement!;
    expect(pair.hold.back).toBe(true);expect(pair.pickTimer).toBe(150);
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([11909,11910]);
    expect([rock.body!.animation!.loop,austin.body!.animation!.loop]).toEqual([true,true]);
    position(s);
    const rel=relative(rock,austin);
    expect(rel.x).toBeCloseTo(0,9);expect(rel.z).toBeCloseTo(47,9);expect(rel.yaw).toBeCloseTo(0,9);
  });

  it("picks back slot 73 on A and starts it at the recovered 16/0 placement",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    press(s,"a");
    expect([rock.state,austin.state]).toEqual([85,86]);
    const move=availableAttack(rock.moveset!,73,combatCatalog)!;
    expect(rock.engagement!.move!.move.slot).toBe(73);
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([move.master.actorFile,move.master.receiverFile]);
    expectPlacedAt(rock,austin,0,16);
    for(let i=0;i<200 && rock.state===85;i++)s.match.update();
    expect(rock.state).toBe(48);expect(s.preview.handoff).toBeNull();
  });

  it("continues the hold pose into a back move that starts from it (Rock's 75 on B)",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    const before=[rock.body!.joints,austin.body!.joints];
    press(s,"b");
    expect(rock.engagement!.move!.move.slot).toBe(75);
    expect(austin.body!.animation!.clip.file).toBe(availableAttack(rock.moveset!,75,combatCatalog)!.master.receiverFile);
    // The receiver's base moves 31 units forward, yet his first pose sits within a few cm of the hold's:
    // the 0.47 m hold placement absorbs the lock-up clips' export offset (raw 16/0 would move him 33 cm).
    expect(largestJump(before[1],framePose(austin,0))).toBeLessThan(8);
    expect(largestJump(before[0],framePose(rock,0))).toBeLessThan(8);
  });

  it("breaks off on R into the approved 11911/11912 release; the receiver ends facing the grabber",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    s.match.update();
    press(s,"r");
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([11911,11912]);
    for(let i=0;i<38 && rock.state===81;i++)s.match.update();
    expect(rock.state).toBe(48);expect([48,1]).toContain(austin.state);
    expect(s.match.engagements).toHaveLength(0);expect(s.preview.handoff).toBeNull();
    // End turns -9° and +167°: they finish 176° apart, facing each other.
    expect(Math.abs(angleDifference(austin.body!.yaw,rock.body!.yaw))).toBeCloseTo(176,9);
    // Bases: the 47-unit placement plus the clips' authored root travel (receiver about 72 forward, grabber about
    // 52-55 back, depending on which member the completing update last advanced): roughly 1.7 m apart.
    const apart=Math.hypot(austin.body!.position.x-rock.body!.position.x,austin.body!.position.z-rock.body!.position.z);
    expect(apart).toBeGreaterThan(168);expect(apart).toBeLessThan(180);
  });

  it("releases when the weak pick clock runs out without input",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    for(let i=0;i<150;i++)s.match.update();
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([11911,11912]);
    for(let i=0;i<38;i++)s.match.update();
    expect(rock.state).toBe(48);expect(s.match.engagements).toHaveLength(0);expect(s.preview.handoff).toBeNull();
  });

  it("plays the defender's own 84 behind him when he has won the roll on a weak back hold",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    const before=[rock.body!.joints,austin.body!.joints];
    rock.engagement!.reversal.reversed=true;
    press(s,"a");
    expect([austin.state,rock.state]).toEqual([85,86]);
    const counter=availableAttack(austin.moveset!,84,combatCatalog)!;
    expect(austin.engagement!.move!.owner).toBe(austin);expect(austin.engagement!.move!.move.slot).toBe(84);
    expect([austin.body!.animation!.clip.file,rock.body!.animation!.clip.file]).toEqual([counter.master.actorFile,counter.master.receiverFile]);
    expectPlacedAt(austin,rock,0,-61);
    expect(largestJump(before[0],rock.body!.joints)).toBeLessThan(15);
    expect(largestJump(before[1],austin.body!.joints)).toBeLessThan(15);
    for(let i=0;i<200 && austin.state===85;i++)s.match.update();
    expect(s.preview.handoff).toBeNull();
  });
});

describe("chained back grapple after a front reversal",()=>{
  it("plays a random 77–80 from the owner's moveset in 95/96, performed by the defender who reversed",()=>{
    const s=previewMatch(false),[rock,austin]=s.players;
    grab(s);position(s);
    expect(rock.engagement!.hold.back).toBe(false);
    rock.engagement!.reversal.reversed=true;
    // Weak B with Left: Rock's slot 10; Austin (reversal style 0) reverses it into Rock's derived slot 11,
    // whose record (2044) links to 77.
    press(s,"b",["left"]);
    const reversal=availableAttack(rock.moveset!,11,combatCatalog)!;
    expect(reversal.record.linkSlot).toBe(77);
    for(let i=0;i<120 && s.preview.handoff===null && ![95,96].includes(austin.state);i++)s.match.update();
    expect(s.preview.handoff).toBeNull();
    expect([austin.state,rock.state]).toEqual([95,96]);
    const move=austin.engagement!.move!;
    expect(move.owner).toBe(rock);expect(move.actor).toBe(austin);expect(move.receiver).toBe(rock);
    expect([77,78,79,80]).toContain(move.move.slot);
    const chosen=availableAttack(rock.moveset!,move.move.slot,combatCatalog)!;
    expect([austin.body!.animation!.clip.file,rock.body!.animation!.clip.file]).toEqual([chosen.master.actorFile,chosen.master.receiverFile]);
    const rel=relative(austin,rock);
    expect(rel.x).toBeCloseTo(0,9);expect(rel.z).toBeCloseTo(16,9);expect(rel.yaw).toBeCloseTo(0,9);
    for(let i=0;i<300 && austin.state===95;i++)s.match.update();
    expect(austin.state).not.toBe(95);expect(s.preview.handoff).toBeNull();
  });
});
