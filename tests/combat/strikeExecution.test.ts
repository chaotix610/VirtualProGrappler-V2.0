/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/strikeExecution.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { VirtualPad } from "../../src/game/VirtualController";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { Guard } from "../../src/game/combat/guard";
import { Match } from "../../src/game/combat/Match";
import { Reactions } from "../../src/game/combat/reactions";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import { Strikes } from "../../src/game/combat/strikes";

const clips:ClipLibrary={get(file):AnimationClip {
  const length=file>=11870 && file<=11875?4:10;
  return {file,id:String(file),length,playedHalfFrames:length,endTurn:0,endCode:2,
    frames:Array.from({length:length+1},()=>Array.from({length:19},()=>({x:0,y:88,z:0})))};
}};
function setup() {
  const states=new StateRegistry();
  states.define({id:1,name:"test standing",parent:"Control",enter:w=>{w.body!.animation=new AnimationPlayer(clips.get(11737),true,false);},update:()=>{}});
  for(const id of [48,49,51])states.define({id,name:`test destination ${id}`,parent:"Control",update:()=>{}});
  for(const id of [100,101,105,106])states.define({id,name:`test paired destination ${id}`,parent:"Engaged.Counters",paired:true,update:()=>{}});
  const damage=vi.fn(),spirit=vi.fn();
  const reactions=new Reactions({states,clips,condition:()=>({health:255,spirit:50,special:false}),damage,freshCut:()=>{}});
  const guard=new Guard({states,clips,faceFocus:()=>{},injury:()=>({limb:null,stamina:50}),blockSpirit:spirit});
  const counter:NonNullable<ConstructorParameters<typeof Strikes>[0]["counter"]>=vi.fn((attacker,defender,answer,match)=>{
    if(answer.kind==="counter" || answer.kind==="catch")match.pair("counter",defender,answer.actorState,attacker,answer.receiverState);
  });
  const slots=[172,174,186,205];
  const moveset=combatCatalog.wrestlers[0].moveset;
  const timings=new Map(slots.map(slot=>{
    const entry=moveset.slots.get(slot)!,master=combatCatalog.masters.get(entry.master)!;
    const timing={...combatCatalog.timings.get(master.actorFile)!,length:10,windowBegin:3,windowEnd:4};
    return [master.actorFile,timing] as const;
  }));
  const physics=vi.fn();
  const strikes=new Strikes({states,clips,catalog:combatCatalog,timings,reactions,guard,radii:()=>Array(19).fill(10),
    guardStatus:()=>({special:false,spirit:50,companion:false,location:1}),counter,afterUpdate:physics});
  const match=new Match({states,seed:42n}),pads=[new VirtualPad(),new VirtualPad()];
  const players=pads.map((source,index)=>match.addWrestler({state:1,moveset,source,
    body:{position:{x:0,y:90,z:index*10},yaw:index*180,speed:2,movementStyle:0}}));
  return {states,match,players,pads,damage,spirit,reactions,guard,strikes,counter,physics};
}
describe("solo strike state execution",()=>{
  it("searches only in frames 3–4, connects once, continues its animation and finishes in 48",()=>{
    const s=setup(),[a,t]=s.players,draw=vi.spyOn(s.match.rng,"draw").mockReturnValue(0);
    s.strikes.start(a,s.match,34,172);
    s.match.update();s.match.update();expect(t.state).toBe(1);expect(s.damage).not.toHaveBeenCalled();expect(draw).not.toHaveBeenCalled();
    s.match.update();expect(t.state).toBe(45);expect(a.state).toBe(34);expect(a.step).toBe(2);expect(a.frame).toBe(3);
    expect(s.damage).toHaveBeenCalledTimes(1);expect(draw).toHaveBeenCalledTimes(1);
    for(let i=0;i<6;i++)s.match.update();expect(a.state).toBe(34);expect(a.frame).toBe(9);
    s.match.update();expect(a.state).toBe(48);expect(s.damage).toHaveBeenCalledTimes(1);
    expect(s.physics).toHaveBeenCalledTimes(10);
  });
  it("misses an out-of-reach target and does not consume a reaction draw",()=>{
    const s=setup(),[a,t]=s.players;t.body!.position.z=100;
    const before=s.match.rng.stateHex;s.strikes.start(a,s.match,34,172);
    for(let i=0;i<10;i++)s.match.update();expect(a.state).toBe(48);expect(t.state).toBe(1);
    expect(s.damage).not.toHaveBeenCalled();expect(s.match.rng.stateHex).toBe(before);
  });
  it("connects with the first eligible player index rather than the closest",()=>{
    const s=setup(),[a,t]=s.players;
    const nearer=s.match.addWrestler({state:1,body:{position:{x:0,y:90,z:5},yaw:180,speed:2,movementStyle:0}});
    s.strikes.start(a,s.match,34,172);for(let i=0;i<3;i++)s.match.update();
    expect(t.state).toBe(45);expect(nearer.state).toBe(1);expect(s.damage).toHaveBeenCalledTimes(1);
  });
  it.each([0,1])("lets the rotating first player %i interrupt the other's strike in a shared window",first=>{
    const s=setup();if(first===1)s.match.update();
    for(const w of s.players)s.strikes.start(w,s.match,34,172);
    for(let i=0;i<3;i++)s.match.update();
    expect(s.players[first].state).toBe(34);expect(s.players[1-first].state).toBe(45);
    expect(s.strikes.instance(s.players[first]).connected).toBe(true);
    expect(s.strikes.instance(s.players[1-first]).connected).toBe(false);
  });
  it("dispatches a fresh guard counter atomically and does not overwrite it with the strike's connected step",()=>{
    const s=setup(),[a,t]=s.players;s.pads[1].setInput("r",true);s.guard.start(t,s.match);
    s.strikes.start(a,s.match,34,172);for(let i=0;i<3;i++)s.match.update();
    expect(s.counter).toHaveBeenCalledTimes(1);expect(s.damage).not.toHaveBeenCalled();
    expect([t.state,a.state]).toEqual([100,101]);expect(a.engagement).toBe(t.engagement);expect(a.engagement!.actor).toBe(t);
  });
  it("blocks with an older guard, defers its +1 Spirit until block completion and deals no damage",()=>{
    const s=setup(),[a,t]=s.players;s.pads[1].setInput("r",true);s.guard.start(t,s.match);
    for(let i=0;i<3;i++)s.match.update();
    s.strikes.start(a,s.match,34,172);for(let i=0;i<3;i++)s.match.update();
    expect(t.state).toBe(77);expect(s.damage).not.toHaveBeenCalled();expect(s.counter).not.toHaveBeenCalled();
    while(t.state===77)s.match.update();expect(s.spirit).toHaveBeenCalledExactlyOnceWith(t,1,s.match);
  });
  it("a from-behind hit defeats a fresh guard, while state 36 only blocks from the front",()=>{
    for(const behind of [false,true]) {
      const s=setup(),[a,t]=s.players;t.body!.yaw=behind?0:180;s.pads[1].setInput("r",true);s.guard.start(t,s.match);
      s.strikes.start(a,s.match,36,205);for(let i=0;i<3;i++)s.match.update();
      expect(t.state).toBe(behind?45:77);expect(s.counter).not.toHaveBeenCalled();
    }
  });
  it("leaves standing unchanged for a sentinel assignment and uses the approved running flag default",()=>{
    const s=setup(),repair=combatCatalog.rosterRepairs[0];
    const w=combatCatalog.wrestlers.find(w=>w.profile.id===repair.wrestlerId)!;
    const a=s.match.addWrestler({state:1,moveset:w.moveset,body:{position:{x:100,y:90,z:0},yaw:0,speed:2,movementStyle:0}});
    const animation=a.body!.animation;
    expect(s.strikes.start(a,s.match,34,repair.slot)).toBe(false);expect(a.state).toBe(1);expect(a.body!.animation).toBe(animation);
    expect(s.strikes.start(s.players[0],s.match,7,172)).toBe(true);
    expect(s.strikes.instance(s.players[0]).flags).toBe(0x8);
  });
});
