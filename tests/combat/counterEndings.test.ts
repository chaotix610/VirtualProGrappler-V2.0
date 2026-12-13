/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/counterEndings.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import type { ResolvedMoveset } from "../../src/data/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { Match } from "../../src/game/combat/Match";
import { moveEnding } from "../../src/game/combat/moveEndings";
import { inTransition } from "../../src/game/combat/transitions";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

function setup(movesets:readonly ResolvedMoveset[]=combatCatalog.wrestlers.slice(0,2).map(w=>w.moveset)) {
  const lengths=new Map([[15346,4],[15347,6],[15020,4],[15021,4],[15031,4],[15032,6]]);
  const clips:ClipLibrary={get(file):AnimationClip {
    const definition=combatCatalog.clip(file),length=lengths.get(file)??definition.length;
    return {file,id:definition.id,length,playedHalfFrames:length,endCode:definition.endCode,endTurn:definition.endTurn,locationCode:definition.locationCode,
      frames:Array.from({length:length+1},()=>Array.from({length:19},()=>({x:0,y:88,z:0})))};
  }};
  // Explicit fixture alignment isolates the transition logic. Production still rejects missing placement.
  const radii=Array(19).fill(40);
  const preview=new StrikePreview(clips,()=>radii,()=>({translation:{x:0,y:0,z:20},yaw:180}));
  const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion}),pads=[new VirtualPad(),new VirtualPad()];
  const players=pads.map((source,index)=>match.addWrestler({source,state:1,moveset:movesets[index],profile:combatCatalog.wrestlers[index].profile,
    regions:preview.regions,body:{position:{x:0,y:90,z:index*100},yaw:0,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  return {preview,match,players,pads};
}

describe("recorded counter follow-ups",()=>{
  it("parries into the countering wrestler's own slot 188 automatically, then uses ordinary strike reactions",()=>{
    const {preview,match,players}=setup(),[rock,austin]=players;
    preview.combat.counters.counter(rock,austin,{kind:"counter",slot:180,owner:"defender",actorState:100,receiverState:101},match);
    const old=austin.engagement!.move!;
    expect(old.move.record.flags).toBe(0x2000);expect(old.move.record.linkSlot).toBe(188);
    expect(moveEnding(old,combatCatalog)).toEqual({kind:"strike",state:35,slot:188,receiverState:51});
    for(let i=0;i<4;i++)match.update();expect(austin.state).toBe(100);
    austin.rerun=true;match.update();
    expect([austin.state,rock.state]).toEqual([35,51]);expect(match.engagements).toHaveLength(0);
    expect(austin.frame).toBe(0);expect(preview.handoff).toBeNull();
    const strike=preview.combat.strikes.instance(austin);
    expect(strike.owner).toBe(austin);expect(strike.move.slot).toBe(188);expect(strike.move.master.actorFile).toBe(15198);
    expect(strike.target).toBe(rock);expect(austin.body!.focus).toBe(rock);
    expect(preview.pairedEffects).toBe(1);expect(preview.strikeEffects).toBe(0);
    expect(players.map(w=>w.input.sampleCount)).toEqual([5,5]);
    vi.spyOn(match.rng,"draw").mockReturnValue(999); // Heavy result is selected by the normal table, not forced by the link.
    match.update();expect(austin.frame).toBe(1);
    for(let i=0;i<150 && rock.state!==49;i++)match.update();
    expect(preview.strikeEffects).toBe(1);expect(preview.handoff).toBeNull();expect(rock.state).toBe(49);
    for(let i=0;i<700 && players.some(w=>w.state!==1);i++)match.update();
    expect(players.map(w=>w.state)).toEqual([1,1]);expect(preview.handoff).toBeNull();
    expect(preview.pairedEffects).toBe(1);expect(players.every(w=>w.input.history.every(p=>p.down===0))).toBe(true);
  });

  it("keeps the incoming moveset owner across linked counter phases and prevents same-tick double playback",()=>{
    const {preview,match,players}=setup(),[rock,austin]=players;
    preview.combat.counters.counter(rock,austin,{kind:"counter",slot:189,owner:"attacker",actorState:100,receiverState:101},match);
    const pair=austin.engagement!,old=pair.move!;
    expect(old.move.record.linkSlot).toBe(180);
    for(let i=0;i<4;i++)match.update();austin.rerun=true;rock.rerun=true;match.update();
    expect(austin.engagement).toBe(pair);expect(pair.move).not.toBe(old);
    expect(pair.move!.owner).toBe(rock);expect(pair.move!.move.slot).toBe(180);
    expect([austin.frame,rock.frame]).toEqual([0,0]);expect(preview.pairedEffects).toBe(1);
    expect(players.map(w=>w.input.sampleCount)).toEqual([5,5]);
    match.update();expect([austin.frame,rock.frame]).toEqual([1,1]);
    for(let i=0;i<4;i++)match.update();
    expect(austin.state).toBe(35);expect(preview.combat.strikes.instance(austin).owner).toBe(rock);
    expect(preview.combat.strikes.instance(austin).move.master.actorFile).toBe(15192);
    expect(preview.pairedEffects).toBe(2);
  });

  it("releases a missed counter link at the end of its window and protects against a different attacker",()=>{
    const rockMoveset=combatCatalog.wrestlers[0].moveset;
    const {preview,match,players}=setup();
    const [rock,austin]=players,strikes=preview.combat.strikes;
    const third=match.addWrestler({state:1,moveset:rockMoveset,profile:rock.profile!,regions:preview.regions,
      body:{position:{x:190,y:90,z:-180},yaw:0,speed:2,movementStyle:0}});
    preview.combat.counters.counter(rock,austin,{kind:"counter",slot:180,owner:"defender",actorState:100,receiverState:101},match);
    for(let i=0;i<12 && austin.state!==35;i++)match.update();
    expect([austin.state,rock.state,rock.step]).toEqual([35,51,0]);
    Object.assign(austin.body!.position,{x:-190,z:120});
    Object.assign(rock.body!.position,{x:100,z:0});
    for(const w of [rock,austin])w.body!.commitPose(true);
    for(let i=0;i<13 && austin.frame<12;i++)match.update();
    expect([austin.frame,rock.step]).toEqual([12,0]);
    Object.assign(third.body!.position,{x:100,z:-50});
    third.body!.focus=rock;
    third.body!.yaw=0;
    third.body!.commitPose(true);
    expect(strikes.start(third,match,34,172)).toBe(true);
    const end=strikes.instance(austin).timing.windowEnd;
    for(let i=0;i<end && austin.frame<end-1;i++)match.update();
    expect([rock.state,rock.step]).toEqual([51,0]);
    expect(preview.timers.snapshot(rock).stun).toBe(0);
    for(let i=0;i<3 && rock.step===0;i++)match.update();
    expect([rock.state,rock.step,inTransition(rock)]).toEqual([51,1,true]);
    expect(austin.frame).toBeGreaterThanOrEqual(end);
    expect(austin.frame).toBeLessThanOrEqual(end+1);
    const thirdWindowEnd=strikes.instance(third).timing.windowEnd;
    for(let i=0;i<thirdWindowEnd && third.frame<thirdWindowEnd;i++)match.update();
    expect(third.frame).toBe(thirdWindowEnd);
    expect([rock.state,rock.step,inTransition(rock)]).toEqual([51,1,true]);
    expect(strikes.instance(third).connected).toBe(false);
    expect(preview.strikeEffects).toBe(0);
    expect(preview.handoff).toBeNull();
  });

  it("hands the clothesline counter atomically to submission 72/73 with its allocated continuation",()=>{
    const {preview,match,players}=setup(),[rock,austin]=players;
    preview.combat.counters.counter(rock,austin,{kind:"counter",slot:191,owner:"attacker",actorState:100,receiverState:101},match);
    const pair=austin.engagement!,move=pair.move!,end=moveEnding(move,combatCatalog);
    expect(end).toMatchObject({kind:"hold",actorState:72,receiverState:73,continuation:{slot:312,record:{id:887},master:{actorFile:15022,receiverFile:15023}}});
    match.update();match.update();expect([austin.state,rock.state]).toEqual([100,101]);
    match.update();expect([austin.state,rock.state]).toEqual([72,73]);
    expect(austin.engagement).toBe(pair);expect(rock.engagement).toBe(pair);expect(pair.kind).toBe("submission");
    expect(pair.move).toBeNull();expect(move.finished).toBe(true);
    expect(preview.nextSlot).toBe(312);expect(preview.handoff).toBeNull();
    expect(preview.pairedEffects).toBe(1);expect(preview.strikeEffects).toBe(0);
    expect([austin.body!.animation!.clip.file,rock.body!.animation!.clip.file]).toEqual([15022,15023]);
    match.update();expect([austin.frame,rock.frame]).toEqual([1,1]);
    expect(preview.pairedEffects).toBe(1);expect(preview.wrenchEffects).toBe(0);
  });

  it("rejects an unavailable linked attack before applying effects or partially releasing the pair",()=>{
    const original=combatCatalog.wrestlers[1].moveset,slots=new Map(original.slots);slots.set(188,null);
    const {preview,match,players}=setup([combatCatalog.wrestlers[0].moveset,{...original,slots}]);
    const [rock,austin]=players;
    preview.combat.counters.counter(rock,austin,{kind:"counter",slot:180,owner:"defender",actorState:100,receiverState:101},match);
    const pair=austin.engagement!;for(let i=0;i<4;i++)match.update();
    expect(()=>match.update()).toThrow("Linked strike slot 188 is unavailable");
    expect(preview.pairedEffects).toBe(0);expect([austin.state,rock.state]).toEqual([100,101]);
    expect(austin.engagement).toBe(pair);expect(rock.engagement).toBe(pair);expect(pair.move!.finished).toBe(false);
  });

  it("does not admit unrelated stunned or lying wrestlers through the linked target exception",async()=>{
    const {strikeCandidates}=await import("../../src/game/combat/strikeGeometry");
    const {preview,match,players}=setup(),[rock,austin]=players;
    match.setState(rock,51);
    expect(strikeCandidates(austin,players)).not.toContain(rock);
    expect(strikeCandidates(austin,players,rock)).toContain(rock);
    rock.posture={lying:true,faceDown:false,sitting:false};
    expect(strikeCandidates(austin,players,rock)).not.toContain(rock);
    preview.reset();
  });
});
