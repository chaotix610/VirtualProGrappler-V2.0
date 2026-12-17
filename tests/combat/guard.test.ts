/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/guard.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition, clipLoader } from "../../src/data/combat/animations";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { Guard } from "../../src/game/combat/guard";
import { angleDifference, turnToward } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import { StateRegistry } from "../../src/game/combat/stateRegistry";

const clips:ClipLibrary={get(file):AnimationClip {
  const length=file>=11870 && file<=11875?4:30;
  return {file,id:String(file),length,playedHalfFrames:length,endCode:0,endTurn:0,frames:Array.from({length:length+1},()=>Array.from({length:19},()=>({x:0,y:88,z:0})))};
}};
function setup(library:ClipLibrary=clips) {
  const states=new StateRegistry().define({id:1,name:"test standing",parent:"Control",update:()=>{}})
    .define({id:48,name:"test back to stance",parent:"Control",update:()=>{}});
  const spirit=vi.fn(),focus=vi.fn(w=>{w.body.yaw=turnToward(w.body.yaw,180,30);});
  const guard=new Guard({states,clips:library,faceFocus:focus,injury:()=>({limb:null,stamina:50}),blockSpirit:spirit});
  const match=new Match({seed:42n,states}),pad=new VirtualPad();
  const w=match.addWrestler({state:1,source:pad,body:{position:{x:0,y:90,z:0},yaw:0,speed:2,movementStyle:0}});
  return {guard,match,pad,w,spirit,focus};
}
describe("guard and block state clocks",()=>{
  it("holds guard for five complete updates, then plays exactly six release updates",()=>{
    const s=setup();s.guard.start(s.w,s.match);
    expect(s.guard.age(s.w)).toBe(0);
    for(let i=0;i<5;i++)s.match.update();
    expect(s.w.state).toBe(76);expect(s.guard.age(s.w)).toBe(5);expect(s.w.frame).toBe(5);
    for(let i=0;i<5;i++)s.match.update();expect(s.w.state).toBe(76);
    expect(s.w.body!.animation!.clip.file).toBe(11737);expect(s.w.frame).toBe(5);
    s.match.update();expect(s.w.state).toBe(1);expect(s.spirit).not.toHaveBeenCalled();
  });
  it("keeps guarding and turning while R remains held",()=>{
    const s=setup();s.pad.setInput("r",true);s.guard.start(s.w,s.match);
    s.match.update();expect(s.w.body!.yaw).toBe(-30);
    for(let i=0;i<9;i++)s.match.update();
    expect(s.w.state).toBe(76);expect(s.guard.age(s.w)).toBe(10);expect(s.focus).toHaveBeenCalledTimes(10);
    expect(s.w.body!.yaw).toBe(-180);
    s.pad.setInput("r",false);for(let i=0;i<6;i++)s.match.update();expect(s.w.state).toBe(1);
  });
  it("blocks for four receiver turns, applies +1 Spirit once and suppresses a fresh counter window",()=>{
    const s=setup();s.pad.setInput("r",true);s.guard.start(s.w,s.match);s.guard.block(s.w,s.match);
    expect(s.w.state).toBe(77);expect(s.w.body!.animation!.clip.file).toBe(11870);
    for(let i=0;i<3;i++)s.match.update();expect(s.w.state).toBe(77);expect(s.spirit).not.toHaveBeenCalled();
    s.match.update();expect(s.w.state).toBe(76);expect(s.guard.age(s.w)).toBeGreaterThanOrEqual(5);
    expect(s.spirit).toHaveBeenCalledExactlyOnceWith(s.w,1,s.match);
    s.match.update();expect(s.spirit).toHaveBeenCalledTimes(1);
  });
  it("restarts a same-leaf block animation and rejects blocking a non-guard",()=>{
    const s=setup();expect(()=>s.match.blockStrike(s.w)).toThrow("guard");
    s.guard.start(s.w,s.match);s.guard.block(s.w,s.match);s.match.update();
    expect(s.w.frame).toBe(1);s.guard.block(s.w,s.match);expect(s.w.frame).toBe(0);
    for(let i=0;i<4;i++)s.match.update();expect(s.spirit).toHaveBeenCalledTimes(1);
  });
});

describe("dive crouch dodge (DIVES-AND-PINS-SPEC DV-D2)",()=>{
  let dodge:AnimationClip;
  beforeAll(async()=>{
    dodge=await clipLoader(async path=>{
      const b=await readFile(new URL(`../../${path}`,import.meta.url));
      return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
    })(12105);
  });
  it.each([76,77] as const)("ducks from %i: 76 step 3 on 12105 with root motion, no guard clock or focus turn, then 48",from=>{
    const s=setup({get:file=>file===12105?dodge:clips.get(file)});
    s.pad.setInput("r",true);s.guard.start(s.w,s.match);
    if(from===77)s.guard.block(s.w,s.match);
    s.match.update();
    expect(s.w.state).toBe(from);
    const age=s.guard.age(s.w),turns=s.focus.mock.calls.length,yaw=s.w.body!.yaw,start={...s.w.body!.position};
    s.guard.dodgeDive(s.w,s.match);
    expect([s.w.state,s.w.step,s.w.body!.animation!.clip.file,s.w.body!.animation!.rootMotion]).toEqual([76,3,12105,true]);
    const definition=clipDefinition(12105);
    expect([definition.length,definition.endCode,dodge.length]).toEqual([23,1,23]);
    for(let i=0;i<22;i++)s.match.update();
    expect([s.w.state,s.w.step,s.w.frame]).toEqual([76,3,22]);
    expect(s.guard.age(s.w)).toBe(age);expect(s.focus).toHaveBeenCalledTimes(turns);
    s.match.update();
    expect(s.w.state).toBe(48);
    // The clip's 0.45 m of travel, then its end turn.
    const travel=Math.hypot(s.w.body!.position.x-start.x,s.w.body!.position.z-start.z);
    expect(travel).toBeGreaterThan(40);expect(travel).toBeLessThan(50);
    expect(angleDifference(s.w.body!.yaw,yaw+definition.endTurn)).toBeCloseTo(0);
    expect(s.w.posture.lying).toBe(false);
    // A dodge interrupts a block before its +1 Spirit.
    expect(s.spirit).not.toHaveBeenCalled();
  });
  it("refuses a wrestler who is not guarding",()=>{
    const s=setup();
    expect(()=>s.guard.dodgeDive(s.w,s.match)).toThrow("guarding");
  });
});
