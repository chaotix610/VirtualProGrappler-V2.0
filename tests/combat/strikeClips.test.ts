import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadStrikeClips, strikeClipFiles, strikeCounterSlots, tauntSlots, evasionSlots } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { stunDuration } from "../../src/game/combat/timerRules";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { Match } from "../../src/game/combat/Match";
import { VirtualPad } from "../../src/game/VirtualController";
import animationCatalog from "../../data/animations/animations.json";
import type { ClipLibrary } from "../../src/game/combat/animation";

const animationById=new Map(animationCatalog.animations.map(clip=>[clip.id,clip]));
const roster=combatCatalog.wrestlers.slice(0,4),movesets=roster.map(w=>w.moveset);
const bytes=async(path:string)=>{
  const buffer=await readFile(new URL(`../../${path}`,import.meta.url));
  return buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength) as ArrayBuffer;
};
let clips:ClipLibrary,radii:readonly number[];
beforeAll(async()=>{
  [clips,radii]=await Promise.all([loadStrikeClips(movesets,combatCatalog,bytes),loadModelHitRadii("assets/characters/models/aki_man.glb",bytes)]);
});

// Same strict lookup as CombatSandbox: catalog placement only, no fallback.
const catalogPlacement=(file:number)=>{
  const placement=combatCatalog.clip(file).placement;
  if(!placement)throw new Error(`Counter file ${file} lacks paired placement`);
  return placement;
};

function previewMatch(placement:ConstructorParameters<typeof StrikePreview>[2]=()=>{throw new Error("Missing source placement");}) {
  const preview=new StrikePreview(clips,radii,placement);
  const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion}),pads=[new VirtualPad(),new VirtualPad()];
  const players=pads.map((source,index)=>match.addWrestler({source,...roster[index],state:1,
    regions:preview.regions,
    body:{position:{x:0,y:90,z:index*66},yaw:index*180,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  return {preview,match,pads,players};
}

describe("strike preview data boundary",()=>{
  it("loads numeric actor clips, taunt clips and both counter halves for the first four roster profiles",async()=>{
    const files=strikeClipFiles(movesets,combatCatalog);
    expect(files).not.toContain(15257);expect(files).not.toContain(15295);
    expect(files).toContain(12544);expect(files).toContain(12168);expect(files).toContain(11878);expect(files).toContain(11858);expect(files).toContain(11859);
    expect(files).toContain(15022);expect(files).toContain(15023);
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
    // Strike-counter placement review: 19 receivers placed from Blender mesh-contact review (no source values);
    // 15347 was added by the footage-informed second pass. 15021 stays unresolved: no static transform fits it.
    expect([...new Set(missing)]).toEqual([15021]);
    expect(missing).toHaveLength(17);
    expect(new Set(placed).size).toBe(19);
    for(const file of new Set(placed)) {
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
    for(let i=0;i<120 && preview.handoff===null;i++)match.update();
    expect(preview.strikeEffects).toBe(1);
    const defenderCondition=preview.condition.snapshot(players[1]);
    expect(defenderCondition.health).toBeLessThan(255);
    expect(defenderCondition.maxHealth).toBeLessThan(255);
    expect(preview.handoff).toBe(1);expect([49,51]).toContain(players[1].state);
    expect(preview.handoffReason).toMatch(/^Missing /);
    expect(preview.recovery.pending(players[1])).not.toBeNull();
    expect(preview.timers.snapshot(players[1]).stun).toBe(stunDuration({type:2},preview.condition.timerCondition(players[1]))-1);
    expect(players[0].input.sampleCount).toBe(match.tick);
    preview.reset();expect(preview.handoff).toBeNull();expect(preview.strikeEffects).toBe(0);
    expect(preview.condition.snapshot(players[1]).health).toBe(255);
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
    for(let i=0;i<40 && preview.strikeEffects===0;i++)match.update();
    expect(preview.strikeEffects).toBe(1);expect(preview.pairedEffects).toBe(1);
  });

  it("still rejects the clothesline counter whose receiver 15021 lacks placement",()=>{
    const {preview,match,players}=previewMatch(catalogPlacement),[rock,austin]=players;
    expect(()=>preview.combat.counters.counter(rock,austin,{kind:"counter",slot:191,owner:"attacker",actorState:100,receiverState:101},match))
      .toThrow("Counter file 15021 lacks paired placement");
    expect(match.engagements).toHaveLength(0);
  });

  it.each([[false,13,11892],[true,27,11893]] as const)("plays the real strong=%s grab, then pauses at its first missing contact query",(strong,ticks,file)=>{
    const {preview,match,pads,players}=previewMatch();
    pads[0].setInput("a",true);if(!strong)pads[0].setInput("a",false);
    for(let i=0;i<ticks && preview.handoff===null;i++)match.update();
    expect(match.tick).toBe(ticks);expect(players[0].state).toBe(80);
    expect(players[0].body!.animation!.clip.file).toBe(file);expect(players[0].frame).toBe(strong?20:13);
    expect(preview.handoffReason).toBe("Missing grab contact");expect(preview.handoff).toBe(0);
    expect(match.engagements).toHaveLength(0);expect(preview.pairedEffects).toBe(0);
    expect(players[0].input.sampleCount).toBe(ticks);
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
