/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/strikeCounters.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { VirtualPad } from "../../src/game/VirtualController";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { Match } from "../../src/game/combat/Match";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import { StrikeCounters } from "../../src/game/combat/strikeCounters";
import { endState } from "../../src/game/combat/reactionRules";

function setup(specialPlayers:number[]=[]) {
  const states=new StateRegistry(),pads=[new VirtualPad(),new VirtualPad()],events:string[]=[];
  const lengths=new Map<number,number>();
  const endings=new Map<number,number>();
  const clips:ClipLibrary={get(file):AnimationClip {
    const length=lengths.get(file)??8;
    return {file,id:String(file),length,playedHalfFrames:length,endCode:endings.get(file)??2,endTurn:0,locationCode:1,
      frames:Array.from({length:length+1},(_,i)=>Array.from({length:19},()=>({x:0,y:88,z:i})))};
  }};
  states.define({id:1,name:"test standing",parent:"Control",enter:w=>{w.body!.animation=new AnimationPlayer(clips.get(11737),true,false);},update:()=>{}});
  for(const id of [48,49,51])states.define({id,name:`test destination ${id}`,parent:"Control",update:()=>{}});
  const damage=vi.fn(),receiverEnd=vi.fn(),physics=vi.fn();
  // This fixture probes paired clocks/ownership; linked execution has integration tests of its own.
  const prepareEnd=vi.fn((move:import("../../src/game/combat/pairedMoves").PairedMove)=>()=>match.release(move.actor.engagement!,48,endState(move.receiverClip.endCode)));
  const counters=new StrikeCounters({states,clips,catalog:combatCatalog,placement:()=>({translation:{x:0,y:0,z:20},yaw:180}),
    damage,receiverEnd,prepareEnd,afterUpdate:physics,special:w=>specialPlayers.includes(w.index)});
  const match=new Match({seed:42n,states});
  const players=pads.map((pad,index)=>match.addWrestler({state:1,profile:combatCatalog.wrestlers[index].profile,moveset:combatCatalog.wrestlers[index].moveset,
    control:{kind:"cpu",writePad:w=>events.push(`cpu${w.index}`)},source:{sample:()=>{events.push(`pad${index}`);return pad.sample();}},
    regions:{spirit:w=>events.push(`spirit${w.index}`),condition:w=>events.push(`condition${w.index}`),timers:w=>events.push(`timer${w.index}`)},
    body:{position:{x:0,y:90,z:index*100},yaw:0,speed:2,movementStyle:0}}));
  return {states,match,players,pads,counters,damage,receiverEnd,prepareEnd,physics,events,lengths,endings};
}
describe("paired strike counters",()=>{
  it("uses the defender's 180, advances each member once after its own input and completes both states atomically",()=>{
    const s=setup(),[attacker,defender]=s.players;
    s.counters.counter(attacker,defender,{kind:"counter",actorState:100,receiverState:101,slot:180,owner:"defender"},s.match);
    const pair=defender.engagement!,move=pair.move!;
    expect(pair.actor).toBe(defender);expect(move.owner).toBe(defender);expect(move.move.slot).toBe(180);
    s.lengths.set(move.actorClip.file,6);s.lengths.set(move.receiverClip.file,10);
    // Start again with the chosen fixture lengths; reusing a pair keeps both roles atomic.
    s.counters.moves.start(defender,180,defender,attacker,s.match,100,101,pair);
    const playback=pair.move!,observed:number[][]=[];
    s.physics.mockImplementation(w=>observed.push([w.index,defender.frame,attacker.frame]));
    s.match.update();
    expect(observed).toEqual([[1,1,0],[0,1,1]]);
    expect(s.events).toEqual(["cpu1","pad1","spirit1","condition1","timer1","cpu0","pad0","spirit0","condition0","timer0"]);
    for(let i=0;i<7;i++)s.match.update();
    expect(playback.complete).toEqual([true,false]);expect(defender.body!.animation!.elapsed).toBe(5);
    expect(defender.state).toBe(100);expect(attacker.state).toBe(101);expect(s.damage).not.toHaveBeenCalled();
    s.match.update();expect([defender.state,attacker.state]).toEqual([48,48]);
    expect(s.match.engagements).toHaveLength(0);expect(s.damage).toHaveBeenCalledTimes(1);expect(s.receiverEnd).toHaveBeenCalledTimes(1);
    expect(playback.finished).toBe(true);expect(playback.frame).toBe(5);
  });
  it("uses the incoming attacker's derived counter slot while the defender becomes actor",()=>{
    const s=setup(),[a,d]=s.players;
    s.counters.counter(a,d,{kind:"counter",actorState:100,receiverState:101,slot:187,owner:"attacker"},s.match);
    expect(d.engagement!.move!.owner).toBe(a);expect(d.engagement!.actor).toBe(d);
    expect(d.engagement!.move!.move.master.id).toBe(a.moveset!.slots.get(187)!.master);
  });
  it("applies receiver posture/end-code handoff and does not advance either clip on a same-tick rerun",()=>{
    const s=setup(),[a,d]=s.players;
    const master=combatCatalog.masters.get(d.moveset!.slots.get(180)!.master)!;
    s.endings.set(master.receiverFile,21);
    s.counters.counter(a,d,{kind:"counter",actorState:100,receiverState:101,slot:180,owner:"defender"},s.match);
    d.rerun=true;a.rerun=true;s.match.update();
    expect([d.frame,a.frame]).toEqual([1,1]);expect(s.players.map(w=>w.input.sampleCount)).toEqual([1,1]);
    for(let i=0;i<6;i++)s.match.update();expect([d.state,a.state]).toEqual([48,49]);
    expect(a.posture).toEqual({lying:true,faceDown:true,sitting:false});expect(s.damage).toHaveBeenCalledTimes(1);
  });
});

describe("provisional kick-catch holding and follow-ups",()=>{
  const catchAnswer={kind:"catch",actorState:105,receiverState:106,immediateSlot:null} as const;
  it.each([[false,90],[true,30]] as const)("holds contact poses for %i Special! status, using a %i-update window",(special,limit)=>{
    const s=setup(special?[0]:[]),[kicker,catcher]=s.players;
    const original=s.players.map(w=>w.body!.animation!);
    original[0].advance();original[1].advance();
    const pose=s.players.map(w=>w.body!.joints);
    s.counters.counter(kicker,catcher,catchAnswer,s.match);const pair=catcher.engagement!;
    for(let i=0;i<limit-1;i++)s.match.update();
    expect([catcher.state,kicker.state]).toEqual([105,106]);expect(s.counters.catchAge(pair)).toBe(limit-1);
    expect(s.players.map(w=>w.body!.joints)).toEqual(pose);expect(original.map(p=>p.elapsed)).toEqual([1,1]);
    s.match.update();expect(pair.actor).toBe(kicker);expect(pair.move!.owner).toBe(kicker);expect(pair.move!.move.slot).toBe(182);
    expect([kicker.state,catcher.state]).toEqual([100,101]);expect(s.damage).not.toHaveBeenCalled();
  });
  it.each([[["a"],183],[["b"],184],[["a","b"],183]] as const)("accepts latched %j edges and chooses slot %i",(buttons,slot)=>{
    const s=setup(),[kicker,catcher]=s.players;s.counters.counter(kicker,catcher,catchAnswer,s.match);
    for(const button of buttons){s.pads[1].setInput(button,true);s.pads[1].setInput(button,false);}
    s.match.update();expect(catcher.engagement!.move!.move.slot).toBe(slot);expect(catcher.engagement!.move!.owner).toBe(catcher);
    expect(s.match.engagements).toHaveLength(1);expect(s.damage).not.toHaveBeenCalled();
  });
  it("uses 185 immediately for a Special! catcher, and never counts reruns as another decision update",()=>{
    const s=setup([1]),[kicker,catcher]=s.players;
    s.counters.counter(kicker,catcher,{...catchAnswer,immediateSlot:185},s.match);
    expect(catcher.state).toBe(100);expect(catcher.engagement!.move!.move.slot).toBe(185);
    const t=setup();t.counters.counter(t.players[0],t.players[1],catchAnswer,t.match);
    t.players[1].rerun=true;t.match.update();expect(t.counters.catchAge(t.players[1].engagement!)).toBe(1);
  });
});
