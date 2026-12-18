/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/reactions.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipLoader } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { VirtualPad } from "../../src/game/VirtualController";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { Match } from "../../src/game/combat/Match";
import { CombatTimers } from "../../src/game/combat/combatTimers";
import { HIT, REACTION_RESULT } from "../../src/game/combat/reactionRules";
import { Reactions } from "../../src/game/combat/reactions";
import type { ReactionCondition, StrikeReaction } from "../../src/game/combat/reactions";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import { runningAt, strikeCandidates } from "../../src/game/combat/strikeGeometry";
import type { Wrestler } from "../../src/game/combat/Wrestler";

const record=combatCatalog.records.get(737)!;
const fakeClips:ClipLibrary={get(file):AnimationClip {
  const length=file===12603?45:file===12153?33:18;
  return {file,id:String(file),length,playedHalfFrames:length,endCode:file===12603?46:file===12543?3:2,endTurn:0,
    frames:Array.from({length:length+1},(_,frame)=>Array.from({length:19},()=>({x:0,y:88,z:frame})))};
}};
function setup(options:{condition?:ReactionCondition;outcome?:46|47;clips?:ClipLibrary;lyingEntry?:(w:Wrestler)=>void}={}) {
  const clips=options.clips??fakeClips,states=new StateRegistry();
  let act:(w:Wrestler,m:Match)=>void=()=>{};
  states.define({id:1,name:"test standing",parent:"Control",enter:w=>{w.body!.animation=new AnimationPlayer(fakeClips.get(11737),true,false);},update:(w,m)=>act(w,m)});
  // Timer behavior belongs to milestone 5. These fixture destinations only observe handoff.
  for(const id of [48,49,51])states.define({id,name:`test destination ${id}`,parent:id===49?"Down":"Control",
    enter:id===49?w=>options.lyingEntry?.(w):undefined,update:()=>{}});
  const damage=vi.fn((_target:Wrestler,_hit:StrikeReaction,_match:Match)=>options.outcome);
  const cut=vi.fn();
  const end=vi.fn();
  const reactions=new Reactions({states,clips,damage,freshCut:cut,receiverEnd:end,condition:()=>options.condition??{health:255,spirit:50,special:false}});
  const match=new Match({seed:42n,states});
  const pads=[new VirtualPad(),new VirtualPad()];
  const players=pads.map((source,i)=>match.addWrestler({state:1,source,body:{position:{x:i*150,y:90,z:0},yaw:0,speed:2,movementStyle:0}}));
  return {match,players,pads,reactions,damage,cut,end,act:(update:typeof act)=>{act=update;}};
}

describe("reaction ownership and receiver-turn damage",()=>{
  it("starts type-2 stun from post-damage condition before entering the end-code destination",()=>{
    const states=new StateRegistry();
    let condition={health:255,spirit:50,special:false};
    const timers=new CombatTimers(()=>condition),entries:number[]=[];
    states.define({id:1,name:"fixture standing",parent:"Control",update:()=>{}});
    states.define({id:51,name:"fixture doubled over",parent:"Stunned",enter:w=>{entries.push(timers.snapshot(w).stun);},update:()=>{}});
    const end=vi.fn((target:Wrestler)=>timers.startStun(target,{type:2}));
    const damage=vi.fn(()=>{condition={health:100,spirit:40,special:false};});
    const reactions=new Reactions({states,clips:fakeClips,condition:()=>condition,damage,freshCut:()=>{},receiverEnd:end});
    const match=new Match({seed:42n,states});
    const [a,t]=[0,1].map(index=>match.addWrestler({state:1,regions:{timers:timers.region},
      body:{position:{x:150*index,y:90,z:0},yaw:0,speed:2,movementStyle:0}}));
    vi.spyOn(match.rng,"draw").mockReturnValue(0);
    reactions.receive(a,t,HIT.STRONG,record,false,match);
    expect(t.state).toBe(53);
    for(let tick=0;tick<18;tick++)match.update();
    expect(t.state).toBe(51);expect(entries).toEqual([55]);
    expect(timers.snapshot(t).stun).toBe(54);expect(end).toHaveBeenCalledExactlyOnceWith(t,51,match);
    expect(damage).toHaveBeenCalledTimes(1);
  });
  it("sets reaction state on connect and applies damage exactly once in the receiver's later turn",()=>{
    const s=setup();let once=true;
    s.act((w,m)=>{if(w.index===0 && once){once=false;s.reactions.receive(w,s.players[1],HIT.WEAK,record,false,m);expect(s.players[1].state).toBe(45);expect(s.damage).not.toHaveBeenCalled();}});
    s.match.update();
    expect(s.damage).toHaveBeenCalledTimes(1);expect(s.damage.mock.calls[0][0]).toBe(s.players[1]);
    expect(s.players[1].step).toBe(1);expect(s.players[1].frame).toBe(1);
    s.match.update();expect(s.damage).toHaveBeenCalledTimes(1);
  });
  it("defers damage to the next update if the receiver has already taken their normal turn",()=>{
    const s=setup();let once=true;
    s.act((w,m)=>{if(w.index===1 && once){once=false;s.reactions.receive(w,s.players[0],HIT.WEAK,record,false,m);}});
    s.match.update();expect(s.players[0].state).toBe(45);expect(s.damage).not.toHaveBeenCalled();
    expect(s.players[0].frame).toBe(0);s.match.update();expect(s.damage).toHaveBeenCalledTimes(1);
    expect(s.match.lastTurnOrder).toEqual([1,0]);
  });
  it("copies the record, restarts a repeated same-leaf reaction and caps the unreset hit count at 4",()=>{
    const s=setup(),[a,t]=s.players;
    vi.spyOn(s.match.rng,"draw").mockReturnValue(0);
    const mutable={...record,jointDamage:[...record.jointDamage],strikePoints:[...record.strikePoints]};
    s.reactions.receive(a,t,HIT.WEAK,mutable,false,s.match);
    mutable.jointDamage[0]=99;expect(t.strikeReaction!.record.jointDamage[0]).not.toBe(99);
    s.match.update();expect(t.frame).toBe(1);
    s.reactions.receive(a,t,HIT.WEAK,record,false,s.match);expect(t.frame).toBe(0);
    expect(t.step).toBe(0);s.match.update();expect(s.damage).toHaveBeenCalledTimes(2);
    for(let i=0;i<6;i++)s.reactions.receive(a,t,HIT.WEAK,record,false,s.match);
    expect(t.strikeHitCount).toBe(4);
    s.reactions.receive(a,t,HIT.NO_COUNT,record,false,s.match);expect(t.strikeHitCount).toBe(4);
  });
  it("skips damage for result 0x80000 and rejects unresolved overrides or foreign targets",()=>{
    const s=setup();s.reactions.receive(s.players[0],s.players[1],HIT.WEAK,record,false,s.match,REACTION_RESULT.NO_DAMAGE);
    s.match.update();expect(s.damage).not.toHaveBeenCalled();
    expect(()=>s.reactions.receive(s.players[0],s.players[1],HIT.WEAK,record,false,s.match,REACTION_RESULT.SPECIAL_A)).toThrow("overrides");
    expect(()=>s.match.reactToStrike(s.players[1],{...s.players[1].strikeReaction!,attacker:setup().players[0]})).toThrow("another match");
  });
});

describe("approved states 46/47 and recovery 78",()=>{
  it.each([46,47] as const)("plays file 12603 for exactly 45 target updates in state %i, then hands off face-up to 49",outcome=>{
    const s=setup({outcome}),[a,t]=s.players;
    s.reactions.receive(a,t,HIT.WEAK,record,false,s.match);
    const rng=s.match.rng.stateHex;
    s.match.update();expect(t.state).toBe(outcome);expect(t.body!.animation!.clip.file).toBe(12603);
    expect(t.frame).toBe(1);expect(s.match.rng.stateHex).toBe(rng);
    for(let i=0;i<43;i++)s.match.update();expect(t.state).toBe(outcome);expect(t.frame).toBe(44);
    s.match.update();expect(t.state).toBe(49);
    expect(t.posture).toEqual({lying:true,faceDown:false,sitting:false});
    expect(s.cut).toHaveBeenCalledTimes(outcome===47?1:0);
    expect(t.strikeReaction!.freshCut).toBe(outcome===47);
    expect(s.damage).toHaveBeenCalledTimes(1);
    expect(s.end).toHaveBeenCalledExactlyOnceWith(t,49,s.match);
  });
  it("on a successful new press skips the lying destination and plays 12153 for 33 updates",()=>{
    const s=setup({outcome:46}),[a,t]=s.players;
    s.reactions.receive(a,t,HIT.WEAK,record,false,s.match);s.match.update();
    const draw=vi.spyOn(s.match.rng,"draw").mockReturnValue(0);
    s.pads[1].setInput("b",true);s.match.update();
    expect(t.state).toBe(78);expect(t.frame).toBe(0);expect(t.body!.animation!.clip.file).toBe(12153);
    expect(draw).toHaveBeenCalledTimes(1);
    for(let i=0;i<32;i++)s.match.update();expect(t.state).toBe(78);expect(t.frame).toBe(32);
    s.match.update();expect(t.state).toBe(48);expect(t.posture.lying).toBe(false);
    expect(s.damage).toHaveBeenCalledTimes(1);
    expect(s.end).not.toHaveBeenCalled(); // Recovery itself is not another received move.
  });
  it("permits only one recovery attempt per knockdown and none for state 47",()=>{
    for(const outcome of [46,47] as const) {
      const s=setup({outcome});s.reactions.receive(s.players[0],s.players[1],HIT.WEAK,record,false,s.match);s.match.update();
      const draw=vi.spyOn(s.match.rng,"draw").mockReturnValue(999);
      s.pads[1].setInput("a",true);s.match.update();
      s.pads[1].setInput("a",false);s.match.update();
      s.pads[1].setInput("r",true);s.match.update();
      expect(draw).toHaveBeenCalledTimes(outcome===46?1:0);expect(s.players[1].state).toBe(outcome);
    }
  });
  it("consumes no recovery RNG when Special! makes its probability zero",()=>{
    const s=setup({outcome:46,condition:{health:20,spirit:100,special:true}});
    s.reactions.receive(s.players[0],s.players[1],HIT.WEAK,record,false,s.match);s.match.update();
    const rng=s.match.rng.stateHex;s.pads[1].setInput("l",true);s.match.update();
    expect(s.match.rng.stateHex).toBe(rng);expect(s.players[1].strikeReaction!.quickRecoveryRolled).toBe(true);
  });
  it("applies the completed clip's end turn, posture and traced location code together",()=>{
    const clips:ClipLibrary={get:file=>({...fakeClips.get(file),...(file===12603?{endTurn:90,locationCode:2}:{})})};
    const s=setup({outcome:47,clips}),[a,t]=s.players;
    s.reactions.receive(a,t,HIT.WEAK,record,false,s.match);
    for(let i=0;i<45;i++)s.match.update();
    expect(t.state).toBe(49);expect(t.body!.yaw).toBe(90);
    expect(t.body!.loc.bits).toBe(4);expect(t.body!.position.y).toBe(0);
    expect(t.posture).toEqual({lying:true,faceDown:false,sitting:false});
  });
});

describe("initial type-1 candidate boundary",()=>{
  it("uses the approved strict approaching half-plane, with no approach at exactly 90 degrees",()=>{
    const s=setup(),[runner,target]=s.players;
    s.match.states.define({id:3,name:"test running",parent:"Moving.Running",update:()=>{}});
    s.match.setState(runner,3);runner.body!.run.direction={x:1,z:0};
    expect(runningAt(runner,target)).toBe(true);
    runner.body!.run.direction={x:0,z:1};expect(runningAt(runner,target)).toBe(false);
    runner.body!.run.direction={x:-1,z:0};expect(runningAt(runner,target)).toBe(false);
    s.match.setState(runner,1);expect(runningAt(runner,target)).toBe(false);
  });
  it("checks ascending player index, range 460 inclusive, location and explicit state/posture gates",()=>{
    const s=setup(),[a,t]=s.players;
    const third=s.match.addWrestler({state:1,body:{position:{x:10,y:90,z:0},yaw:0,speed:2,movementStyle:0}});
    t.body!.position.x=460;
    expect(strikeCandidates(a,[third,t,a]).map(w=>w.index)).toEqual([1,2]);
    t.body!.position.x=460.001;expect(strikeCandidates(a,[t])).toEqual([]);
    t.body!.position.x=100;t.body!.loc.bits=4;expect(strikeCandidates(a,[t])).toEqual([]);
    t.body!.loc.bits=1;t.posture={lying:true,faceDown:false,sitting:false};expect(strikeCandidates(a,[t])).toEqual([]);
    s.match.states.define({id:9,name:"test guaranteed posture",parent:"Control",update:()=>{}});
    s.match.setState(t,9);expect(strikeCandidates(a,[t])).toEqual([t]);
    s.match.states.define({id:10,name:"test unsupported posture",parent:"Moving.Turnbuckle",update:()=>{}});
    s.match.setState(t,10);expect(strikeCandidates(a,[t])).toEqual([]);
    third.body!.available=false;expect(strikeCandidates(a,[third])).toEqual([]);
  });
});

describe("real KO/cut and recovery animation data",()=>{
  let clips:ClipLibrary;
  beforeAll(async()=>{
    const load=clipLoader(async path=>{
      const b=await readFile(new URL(`../../${path}`,import.meta.url));
      return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
    });
    const pairs=await Promise.all([12603,12153,12531,12543].map(async file=>[file,await load(file)] as const));
    const byFile=new Map(pairs);clips={get:file=>{const c=byFile.get(file);if(!c)throw new Error(`Unloaded fixture clip ${file}`);return c;}};
  });
  it("uses CSV lengths and the actual 12603 GLB root trajectory without rescaling",()=>{
    const s=setup({outcome:47,clips}),[a,t]=s.players;
    vi.spyOn(s.match.rng,"draw").mockReturnValue(0);
    const initial={...t.body!.position},clip=clips.get(12603),first=clip.frames[0][0],last=clip.frames.at(-1)![0];
    s.reactions.receive(a,t,HIT.WEAK,record,false,s.match);
    for(let i=0;i<45;i++)s.match.update();
    expect(clip.length).toBe(45);expect(clip.endCode).toBe(46);expect(t.state).toBe(49);
    expect(t.body!.position.x-initial.x).toBeCloseTo(last.x-first.x);
    expect(t.body!.position.z-initial.z).toBeCloseTo(last.z-first.z);
    expect(t.body!.position.y).toBe(initial.y);
    expect(clips.get(12153).length).toBe(33);
  });
});

describe("dive reactions (DIVES-AND-PINS-SPEC DV-D1 / DV-D4)",()=>{
  let clips:ClipLibrary;
  beforeAll(async()=>{
    const load=clipLoader(async path=>{
      const b=await readFile(new URL(`../../${path}`,import.meta.url));
      return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
    });
    const pairs=await Promise.all([12603,12626,12627,12106,12107,12108].map(async file=>[file,await load(file)] as const));
    const byFile=new Map(pairs);clips={get:file=>{const c=byFile.get(file);if(!c)throw new Error(`Unloaded fixture clip ${file}`);return c;}};
  });
  const dive=combatCatalog.records.get(1617)!;

  it("forces the heavy 45 on 12626 with root motion, without the reaction RNG, and damages once at step 0",()=>{
    // Health 255 and a weak hit would otherwise pick a light reaction.
    const s=setup({clips}),[a,t]=s.players;
    const draw=vi.spyOn(s.match.rng,"draw").mockReturnValue(0);
    s.reactions.receive(a,t,HIT.WEAK,dive,false,s.match,0,256,{size:"heavy",file:12626});
    expect(draw).not.toHaveBeenCalled();
    expect([t.state,t.step,t.body!.animation!.clip.file,t.body!.animation!.rootMotion]).toEqual([45,0,12626,true]);
    expect([t.strikeReaction!.size,t.strikeReaction!.slot,t.strikeHitCount]).toEqual(["heavy",256,1]);
    expect(s.damage).not.toHaveBeenCalled();
    const start={...t.body!.position};
    s.match.update();
    expect(s.damage).toHaveBeenCalledTimes(1);expect([t.state,t.step]).toEqual([45,1]);
    for(let i=0;i<34;i++)s.match.update();
    expect(s.damage).toHaveBeenCalledTimes(1);expect(t.state).toBe(45);
    s.match.update();
    // End code 39 → 49 face down after the 2.37 m knock-back.
    expect([t.state,t.posture.lying,t.posture.faceDown]).toEqual([49,true,true]);
    expect(Math.hypot(t.body!.position.x-start.x,t.body!.position.z-start.z)).toBeGreaterThan(200);
    expect(s.end).toHaveBeenCalledExactlyOnceWith(t,49,s.match);
  });
  it.each([46,47] as const)("still enters %i when the forced dive reaction's damage knocks out or cuts",outcome=>{
    const s=setup({clips,outcome}),[a,t]=s.players;
    s.reactions.receive(a,t,0,dive,true,s.match,0,256,{size:"heavy",file:12627});
    expect(t.body!.animation!.clip.file).toBe(12627);
    s.match.update();
    expect([t.state,t.body!.animation!.clip.file]).toEqual([outcome,12603]);
    expect(s.cut).toHaveBeenCalledTimes(outcome===47?1:0);
  });
  it.each([
    [12106,false,undefined],[12107,false,47],[12108,true,46],
  ] as const)("plays 99 on %i (face down %s, damage result %s), damages once at step 0 and re-enters 49",(file,faceDown,outcome)=>{
    const lyingEntries:number[]=[];
    const s=setup({clips,outcome,lyingEntry:w=>lyingEntries.push(w.prevState)}),[a,t]=s.players;
    t.setEndPosture(faceDown?21:20);s.match.setState(t,49);
    expect(lyingEntries).toEqual([1]);
    s.reactions.receiveLying(a,t,dive,261,file,s.match);
    expect([t.state,t.step,t.body!.animation!.clip.file,t.body!.animation!.rootMotion]).toEqual([99,0,file,true]);
    expect([t.strikeReaction!.size,t.strikeReaction!.flags,t.strikeReaction!.slot]).toEqual(["heavy",0,261]);
    expect(s.damage).not.toHaveBeenCalled();
    s.match.update();
    // DV-D4: a 47 marks the fresh cut and a 46 is ignored; the target stays in 99.
    expect(s.damage).toHaveBeenCalledTimes(1);expect([t.state,t.step]).toEqual([99,1]);
    expect(s.cut).toHaveBeenCalledTimes(outcome===47?1:0);
    expect(t.strikeReaction!.freshCut).toBe(outcome===47);
    const length=clips.get(file).length;
    for(let i=2;i<length;i++)s.match.update();
    expect([t.state,t.frame]).toEqual([99,length-1]);
    s.match.update();
    expect([t.state,t.posture.lying,t.posture.faceDown]).toEqual([49,true,faceDown]);
    // A fresh 49 entry: Recovery.enter records the knockdown and restarts the get-up timer.
    expect(lyingEntries).toEqual([1,99]);
    expect(s.damage).toHaveBeenCalledTimes(1);
    expect(s.end).toHaveBeenCalledExactlyOnceWith(t,49,s.match);
  });
});

describe("ground strike get-up floor (GROUND-STRIKES-SPEC GS-D7)",()=>{
  const lyingClips:ClipLibrary={get(file):AnimationClip {
    const length=file===12901?16:18;
    return {file,id:String(file),length,playedHalfFrames:length,endCode:file===12901?20:2,endTurn:0,
      frames:Array.from({length:length+1},()=>Array.from({length:19},()=>({x:0,y:20,z:0})))};
  }};
  function lyingSetup(fresh:number) {
    const states=new StateRegistry(),clock={getUp:0},entries:number[]=[];
    states.define({id:1,name:"fixture standing",parent:"Control",update:()=>{}});
    // The fixture's 49 entry restarts the clock at the "fresh B4" value, like Recovery.enter.
    states.define({id:49,name:"fixture lying",parent:"Down",enter:()=>{clock.getUp=fresh;entries.push(fresh);},update:()=>{}});
    const keepGetUp=vi.fn((_w:Wrestler,kept:number)=>{if(kept>clock.getUp)clock.getUp=kept;});
    const reactions=new Reactions({states,clips:lyingClips,condition:()=>({health:255,spirit:50,special:false}),damage:()=>{},freshCut:()=>{},keepGetUp});
    const match=new Match({seed:42n,states});
    const [a,t]=[0,1].map(i=>match.addWrestler({state:1,body:{position:{x:i*90,y:90,z:0},yaw:0,speed:2,movementStyle:0}}));
    t.setEndPosture(20);match.setState(t,49);
    return {match,reactions,a,t,clock,entries,keepGetUp};
  }

  it("extends the re-entered 49 clock to what was left at the hit",()=>{
    const s=lyingSetup(0);
    s.reactions.receiveLying(s.a,s.t,record,209,12901,s.match,{keepGetUp:100});
    expect(s.t.strikeReaction!.keepGetUp).toBe(100);
    for(let i=0;i<16;i++)s.match.update();
    expect(s.t.state).toBe(49);
    expect(s.entries).toEqual([0,0]);
    expect(s.keepGetUp).toHaveBeenCalledExactlyOnceWith(s.t,100);
    expect(s.clock.getUp).toBe(100);
  });
  it("never shortens a longer fresh clock",()=>{
    const s=lyingSetup(140);
    s.reactions.receiveLying(s.a,s.t,record,209,12901,s.match,{keepGetUp:100});
    for(let i=0;i<16;i++)s.match.update();
    expect(s.keepGetUp).toHaveBeenCalledExactlyOnceWith(s.t,100);
    expect(s.clock.getUp).toBe(140);
  });
  it("leaves a dive's 99 on the fresh clock (DV-D4 unchanged)",()=>{
    const s=lyingSetup(0);
    s.reactions.receiveLying(s.a,s.t,record,261,12901,s.match);
    expect(s.t.strikeReaction!.keepGetUp).toBeUndefined();
    for(let i=0;i<16;i++)s.match.update();
    expect(s.t.state).toBe(49);
    expect(s.keepGetUp).not.toHaveBeenCalled();
    expect(s.clock.getUp).toBe(0);
  });
});
