/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/strikeCounters.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { ringGeometry } from "../../src/data/combat/movement";
import { loadStrikeClips, type StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import { VirtualPad } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { bytes } from "./matchDevHarness";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { BODY_RADIUS } from "../../src/game/combat/collision";
import { angleDifference, distance, rotate } from "../../src/game/combat/geometry";
import type { RingGeometry } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import { StrikeCounters } from "../../src/game/combat/strikeCounters";
import { endState } from "../../src/game/combat/reactionRules";

const catchPlacement={translation:{x:-3,y:0,z:108},yaw:191};
const escapePlacement={translation:{x:-24,y:0,z:105},yaw:169};

function setup(specialPlayers:number[]=[],geometry?:RingGeometry) {
  const states=new StateRegistry(),pads=[new VirtualPad(),new VirtualPad()],events:string[]=[];
  const lengths=new Map<number,number>([[11888,14],[11889,14]]);
  const endings=new Map<number,number>();
  const clips:ClipLibrary={get(file):AnimationClip {
    const length=lengths.get(file)??8;
    return {file,id:String(file),length,playedHalfFrames:length,endCode:endings.get(file)??2,endTurn:0,locationCode:1,
      frames:Array.from({length:length+1},(_,i)=>Array.from({length:19},()=>({x:0,y:88,z:file>=15405 && file<=15455 ? 0 : i})))};
  }};
  states.define({id:1,name:"test standing",parent:"Control",enter:w=>{w.body!.animation=new AnimationPlayer(clips.get(11737),true,false);},update:()=>{}});
  for(const id of [48,49,51,76])states.define({id,name:`test destination ${id}`,parent:"Control",update:()=>{}});
  const damage=vi.fn(),receiverEnd=vi.fn(),physics=vi.fn();
  // This fixture probes paired clocks/ownership; linked execution has integration tests of its own.
  const prepareEnd=vi.fn((move:import("../../src/game/combat/pairedMoves").PairedMove)=>()=>match.release(move.actor.engagement!,48,endState(move.receiverClip.endCode)));
  const counters=new StrikeCounters({states,clips,catalog:combatCatalog,geometry,
    placement:file=>file===15455 ? escapePlacement : file===11889 || (file>=15405 && file<=15453) ? catchPlacement : {translation:{x:0,y:0,z:20},yaw:180},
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
    s.match.setState(defender,76);
    s.counters.counter(attacker,defender,{kind:"counter",actorState:100,receiverState:101,slot:180,owner:"defender"},s.match);
    const pair=defender.engagement!,move=pair.move!;
    expect(pair.actor).toBe(defender);expect(move.owner).toBe(defender);expect(move.move.slot).toBe(180);
    expect(move.blendEntry).toBe(false);
    s.lengths.set(move.actorClip.file,6);s.lengths.set(move.receiverClip.file,10);
    // Start again with the chosen fixture lengths; reusing a pair keeps both roles atomic.
    s.counters.moves.start(defender,180,defender,attacker,s.match,100,101,pair);
    const playback=pair.move!,observed:number[][]=[];
    expect(playback.blendEntry).toBe(false);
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

describe("kick-catch clips and follow-ups",()=>{
  const catchAnswer={kind:"catch",actorState:105,receiverState:106,immediateSlot:null} as const;

  it("anchors the catcher, snaps the kicker and loops both clips without translating their roots",()=>{
    const s=setup(),[kicker,catcher]=s.players;
    catcher.body!.yaw=37;
    const anchor={...catcher.body!.position};
    const commits=s.players.map(w=>vi.spyOn(w.body!,"commitPose"));
    s.counters.counter(kicker,catcher,catchAnswer,s.match);
    const pair=catcher.engagement!;
    expect([catcher,kicker].map(w=>[w.state,w.frame,w.body!.animation!.clip.file])).toEqual([[105,0,11888],[106,0,11889]]);
    for(const {body} of s.players) {
      expect(body!.animation).toMatchObject({loop:true,rootMotion:false});
      expect(body!.previousPosition).toEqual(body!.position);
      expect(body!.previousYaw).toBe(body!.yaw);
    }
    expect(commits[0]).toHaveBeenCalledExactlyOnceWith(true);
    expect(commits[1]).not.toHaveBeenCalled();
    expect(catcher.body!.position).toEqual(anchor);
    expect(catcher.body!.yaw).toBe(37);
    const offset=rotate(catchPlacement.translation,37);
    expect(kicker.body!.position).toEqual({x:anchor.x+offset.x,y:anchor.y,z:anchor.z+offset.z});
    expect(angleDifference(kicker.body!.yaw,228)).toBe(0);
    const roots=s.players.map(w=>({...w.body!.position}));
    for(let update=1;update<=14;update++) {
      s.match.update();
      expect(s.players.map(w=>w.frame)).toEqual([update%14,update%14]);
      expect(s.counters.catchAge(pair)).toBe(update);
    }
    expect(s.players.map(w=>w.body!.position)).toEqual(roots);
    expect(s.physics).toHaveBeenCalledTimes(28);
    expect(s.physics.mock.calls.every(call=>call[2]==="shared")).toBe(true);
    catcher.rerun=true;s.match.update();
    expect(s.counters.catchAge(pair)).toBe(15);
  });

  it.each([[false,90],[true,30]] as const)("escapes into the kicker's move for Special! status %s after %i updates",(special,limit)=>{
    const s=setup(special?[0]:[]),[kicker,catcher]=s.players;
    s.counters.counter(kicker,catcher,catchAnswer,s.match);const pair=catcher.engagement!;
    for(let i=0;i<limit-1;i++)s.match.update();
    expect([catcher.state,kicker.state]).toEqual([105,106]);expect(s.counters.catchAge(pair)).toBe(limit-1);
    const [kickerRoot,catcherRoot]=s.players.map(w=>({...w.body!.position}));
    s.match.update();expect(pair.actor).toBe(kicker);expect(pair.move!.owner).toBe(kicker);expect(pair.move!.move.slot).toBe(182);
    expect([kicker.state,catcher.state]).toEqual([100,101]);expect(s.damage).not.toHaveBeenCalled();
    expect(pair.move!.blendEntry).toBe(true);
    expect(kicker.body!.position).toEqual(kickerRoot);
    expect(distance(catcher.body!.position,catcherRoot)).toBeLessThanOrEqual(1.5);
  });

  it.each([[["a"],183],[["b"],184],[["a","b"],183]] as const)("accepts latched %j edges and chooses slot %i",(buttons,slot)=>{
    const s=setup(),[kicker,catcher]=s.players;s.counters.counter(kicker,catcher,catchAnswer,s.match);
    const [kickerRoot,catcherRoot]=s.players.map(w=>({...w.body!.position}));
    for(const button of buttons){s.pads[1].setInput(button,true);s.pads[1].setInput(button,false);}
    s.match.update();expect(catcher.engagement!.move!.move.slot).toBe(slot);expect(catcher.engagement!.move!.owner).toBe(catcher);
    expect(catcher.engagement!.move!.blendEntry).toBe(true);
    expect(catcher.body!.position).toEqual(catcherRoot);
    expect(distance(kicker.body!.position,kickerRoot)).toBeLessThanOrEqual(0.5);
    expect(s.match.engagements).toHaveLength(1);expect(s.damage).not.toHaveBeenCalled();
  });

  it("uses 185 immediately for a Special! catcher at the catch placement",()=>{
    const s=setup([1]),[kicker,catcher]=s.players;
    const anchor={...catcher.body!.position};
    const offset=rotate(catchPlacement.translation,catcher.body!.yaw);
    s.counters.counter(kicker,catcher,{...catchAnswer,immediateSlot:185},s.match);
    expect([catcher.state,kicker.state]).toEqual([100,101]);
    expect(catcher.engagement!.move).toMatchObject({move:{slot:185},blendEntry:true});
    expect(catcher.body!.position).toEqual(anchor);
    expect(distance(kicker.body!.position,{x:anchor.x+offset.x,z:anchor.z+offset.z})).toBeLessThanOrEqual(0.5);
    expect(kicker.body!.yaw).toBe(catcher.body!.yaw+191);
  });

  it("shifts both roots clear of the rope before the kicker's snap",()=>{
    const s=setup([],ringGeometry),[kicker,catcher]=s.players;
    const maxZ=Math.max(...ringGeometry.corners.map(corner=>corner.z));
    catcher.body!.position.z=maxZ-20;
    s.counters.counter(kicker,catcher,catchAnswer,s.match);
    const offset=rotate(catchPlacement.translation,catcher.body!.yaw);
    for(const w of s.players) {
      const {position,previousPosition}=w.body!;
      for(const axis of ["x","z"] as const) {
        const corners=ringGeometry.corners.map(corner=>corner[axis]);
        expect(position[axis]).toBeGreaterThanOrEqual(Math.min(...corners)+BODY_RADIUS);
        expect(position[axis]).toBeLessThanOrEqual(Math.max(...corners)-BODY_RADIUS);
      }
      expect(previousPosition).toEqual(position);
    }
    expect(catcher.body!.position.z).toBeLessThan(maxZ-20);
    expect(kicker.body!.position.x-catcher.body!.position.x).toBeCloseTo(offset.x,2);
    expect(kicker.body!.position.z-catcher.body!.position.z).toBeCloseTo(offset.z,2);
  });
});

describe("slot 183 handoff placement", () => {
  const cast = combatCatalog.wrestlers.slice(0, 2);
  let clips: StrikeClipLibrary;
  beforeAll(async () => {
    clips = await loadStrikeClips(cast.map(wrestler => wrestler.moveset), combatCatalog, bytes);
    await clips.load([13331, 13332]);
  });

  function matchSetup() {
    const pads = [new VirtualPad(), new VirtualPad()];
    const preview = new StrikePreview(clips, () => Array(19).fill(30), file => clipDefinition(file).placement!, clips.load);
    const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
    const [rock, austin] = cast.map((wrestler, index) => match.addWrestler({
      ...wrestler, state: 1, source: pads[index], regions: preview.regions,
      body: { position: { x: 0, y: 90, z: index * 100 }, yaw: 35, speed: 2, movementStyle: 0 },
    }));
    preview.motion.initializeFocus(match);
    return { preview, match, rock, austin, austinPad: pads[1] };
  }

  function expectReceiverPlacement(austin: Wrestler, rock: Wrestler,
    translation: { x: number; y: number; z: number }, yaw: number) {
    const actor = austin.body!, receiver = rock.body!;
    const offset = rotate(translation, actor.yaw);
    expect(receiver.position.x - actor.position.x).toBeCloseTo(offset.x, 2);
    expect(receiver.position.y - actor.position.y).toBeCloseTo(offset.y, 2);
    expect(receiver.position.z - actor.position.z).toBeCloseTo(offset.z, 2);
    expect(angleDifference(receiver.yaw, actor.yaw + yaw)).toBeCloseTo(0, 2);
    expect([actor.animation!.clip.file, receiver.animation!.clip.file]).toEqual([15416, 15417]);
  }

  it("links Austin's 2061 to 183 after turning the actor by the source end turn", () => {
    const { preview, match, rock, austin } = matchSetup();
    const yaw = austin.body!.yaw;
    const pair = preview.combat.counters.moves.start(austin, 46, austin, rock, match, 85, 86, undefined, "move");
    const source = pair.move!;
    expect(source.move.record.id).toBe(2061);
    expect([source.actorClip.file, source.receiverClip.file]).toEqual([13331, 13332]);
    for (let update = 0; update < 40 && pair.move === source; update++) match.update();
    expect(pair.move?.move.slot).toBe(183);
    expect(austin.body!.yaw - yaw).toBeCloseTo(-20.7, 1);
    expectReceiverPlacement(austin, rock, { x: 24, y: 0, z: 74 }, -159.5);
  });

  it("uses the catalog placement when the kick-catch loop goes into 183", () => {
    const { preview, match, rock, austin, austinPad } = matchSetup();
    preview.combat.counters.counter(rock, austin, { kind: "catch", actorState: 105, receiverState: 106, immediateSlot: null }, match);
    expect([austin.state, rock.state]).toEqual([105, 106]);
    austinPad.setInput("a", true);
    austinPad.setInput("a", false);
    match.update();
    expect(austin.engagement?.move?.move.slot).toBe(183);
    expectReceiverPlacement(austin, rock, { x: -3, y: 0, z: 108 }, 191);
  });
});
