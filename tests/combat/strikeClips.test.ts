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
import { availableAttack } from "../../src/game/combat/attackSelection";
import { stunDuration } from "../../src/game/combat/timerRules";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { Match } from "../../src/game/combat/Match";
import { rotate } from "../../src/game/combat/geometry";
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
let clips:StrikeClipLibrary,radii:readonly number[];
beforeAll(async()=>{
  [clips,radii]=await Promise.all([loadStrikeClips(movesets,combatCatalog,bytes),loadModelHitRadii("assets/characters/models/aki_man.glb",bytes)]);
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
) {
  const preview=new StrikePreview(clips,radii,placement,load);
  const match=new Match({seed,states:preview.motion.states,animation:preview.motion}),pads=[new VirtualPad(),new VirtualPad()];
  const players=pads.map((source,index)=>match.addWrestler({source,...roster[index],state:1,
    regions:preview.regions,
    body:{position:{x:0,y:90,z:index*separation},yaw:index*180,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  return {preview,match,pads,players};
}

describe("strike preview data boundary",()=>{
  it("loads numeric actor clips, taunt clips and both counter halves for the first four roster profiles",async()=>{
    const files=strikeClipFiles(movesets,combatCatalog);
    expect(files).not.toContain(15257);expect(files).not.toContain(15295);
    expect(files).toContain(12544);expect(files).toContain(12168);expect(files).toContain(11878);expect(files).toContain(11858);expect(files).toContain(11859);
    expect(files).toContain(15022);expect(files).toContain(15023);
    for(const file of [11905,11906,11907,11908])expect(files).toContain(file);
    for(const file of [11909,11910,11911,11912,13201,13202,12076,12081,12135,12172,12558,12559])expect(files).not.toContain(file);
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
    for(let i=0;i<40 && preview.strikeEffects===0;i++)match.update();
    expect(preview.strikeEffects).toBe(1);expect(preview.pairedEffects).toBe(1);
  });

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
