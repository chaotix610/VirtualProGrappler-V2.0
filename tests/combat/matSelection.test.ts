/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/matSelection.test.ts
 *
 * The mat stand-ins approved on 2026-11-24 from the mat source packet (docs/animations/mat-source-packet.md):
 * immediate release, the rope crawl and the sandbox-only referee count, as pure functions and through the real
 * combat preview with real clips and the virtual pad.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { ringGeometry } from "../../src/data/combat/movement";
import { animationFileIds } from "../../src/data/combat/animations";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import type { ClipLibrary } from "../../src/game/combat/animation";
import type { Engagement } from "../../src/game/combat/Engagement";
import { LOCATION } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { immediateMatRelease, lyingEntryCode, MAT_CRAWL_STEP, postureLyingCode, releasePosture, ropeCrawl, sandboxRefereeCount } from "../../src/game/combat/matSelection";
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

const fileOf=(id:string)=>[...animationFileIds].find(([,clip])=>clip===id)![0];
/** Last frame of a hold loop's receiver clip: heights above his base, as `animation.joints` gives them. */
const loopPose=(id:string)=>{const frames=clips.get(fileOf(id)).frames;return frames[frames.length-1];};
/** A minimal engagement whose receiver shows `joints`, with his pelvis at `pelvis` in `bits`. */
function pairWith(joints:readonly {x:number;y:number;z:number}[]|null,pelvis={x:0,y:20,z:0},bits:number=LOCATION.RING):Engagement {
  const receiver={posture:{lying:false,faceDown:false,sitting:false},body:{loc:{bits},pelvis,animation:joints ? {joints} : null}};
  return {receiver} as unknown as Engagement;
}

describe("mat stand-ins (mat source packet decisions 2–4)",()=>{
  it("reads the released wrestler's posture from his pose, since hold loops end on code 0",()=>{
    const choke=fileOf("choke-hold-part-2-target");
    expect(clips.get(choke).endCode).toBe(0);
    expect(releasePosture(loopPose("choke-hold-part-2-target"))).toEqual({lying:true,faceDown:false,sitting:false});
    expect(releasePosture(loopPose("school-boy-part-2-target"))).toEqual({lying:true,faceDown:false,sitting:false});
    expect(releasePosture(loopPose("camel-clutch-upper-body-kneeling-part-2-target"))).toEqual({lying:true,faceDown:true,sitting:true});
    expect(releasePosture(loopPose("sleeper-hold-back-weak-part-2-target"))).toEqual({lying:false,faceDown:false,sitting:false});
  });

  it("releases at once: attacker to 48, receiver to 49 with his pose's posture when he is down",()=>{
    expect(immediateMatRelease(pairWith(loopPose("choke-hold-part-2-target"))))
      .toEqual({kind:"immediate",actorState:48,receiverState:49,receiverPosture:{lying:true,faceDown:false,sitting:false}});
    expect(immediateMatRelease(pairWith(loopPose("sleeper-hold-back-weak-part-2-target"))))
      .toEqual({kind:"immediate",actorState:48,receiverState:48,receiverPosture:{lying:false,faceDown:false,sitting:false}});
  });

  it("enters 49 on the lying pose for the posture when the entering clip has no lying code",()=>{
    const up={lying:true,faceDown:false,sitting:false},down={lying:true,faceDown:true,sitting:false};
    expect([up,down,{...up,sitting:true},{...down,sitting:true}].map(postureLyingCode)).toEqual([20,21,44,45]);
    expect(postureLyingCode({lying:false,faceDown:false,sitting:false})).toBeNull();
    // The entering clip's own lying code wins; a non-lying code falls back to the posture's pose.
    expect(lyingEntryCode(33,up)).toBe(33);
    expect(lyingEntryCode(0,down)).toBe(21);
    expect(lyingEntryCode(null,up)).toBe(20);
    expect(lyingEntryCode(0,{lying:false,faceDown:false,sitting:false})).toBe(0);
  });

  it("crawls 4 units straight toward the in-ring rope nearest the held wrestler",()=>{
    const crawl=ropeCrawl(ringGeometry.walls);
    expect(MAT_CRAWL_STEP).toBe(4);
    expect(crawl(pairWith(null,{x:10,y:20,z:150}))).toEqual({x:0,z:4});
    expect(crawl(pairWith(null,{x:10,y:20,z:-150}))).toEqual({x:0,z:-4});
    expect(crawl(pairWith(null,{x:160,y:20,z:-50}))).toEqual({x:4,z:0});
    expect(crawl(pairWith(null,{x:-160,y:20,z:50}))).toEqual({x:-4,z:0});
    // A tie goes to the first rope side (side 0, inward normal (0, -1)); outside the ring there is nothing to crawl to.
    expect(ringGeometry.walls[0].normal).toEqual({x:0,z:-1});
    expect(crawl(pairWith(null,{x:0,y:20,z:0}))).toEqual({x:0,z:4});
    expect(crawl(pairWith(null,{x:0,y:20,z:260},LOCATION.APRON))).toBe(false);
  });

  it("counts 1, 2 and 3 after 30, 60 and 90 updates of the pin",()=>{
    const at=(updates:number)=>sandboxRefereeCount({updates});
    expect([1,29,30,59,60,89,90,500].map(at)).toEqual([0,0,1,1,2,2,3,3]);
  });
});

/**
 * `grabber` at `z` facing +Z; `held` 66 ahead facing away. A strong back hold, positioned. Back moves carry the
 * bodies a metre or more (Surfboard Stretch forward, School Boy back), so each test starts where its hold forms
 * clear of the ropes.
 */
function backHold(grabberIndex:number,heldIndex:number,z:number,prepare?:(preview:StrikePreview,grabber:Wrestler,held:Wrestler)=>void) {
  const preview=new StrikePreview(clips,radii,catalogPlacement);
  const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion});
  const spots=[{x:0,z},{x:0,z:z+66}],pads=spots.map(()=>new VirtualPad());
  const [grabber,held]=[grabberIndex,heldIndex].map((profile,index)=>match.addWrestler({source:pads[index],...roster[profile],state:1,
    regions:preview.regions,body:{position:{x:spots[index].x,y:90,z:spots[index].z},yaw:0,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  prepare?.(preview,grabber,held);
  pads[0].setInput("a",true);match.update();pads[0].setInput("a",false);
  for(let i=0;i<40 && preview.handoff===null && grabber.state===80;i++){held.body!.yaw=0;match.update();}
  expect([grabber.state,held.state]).toEqual([81,82]);
  grabber.engagement!.hold.strong=true;
  for(let i=0;i<6;i++)match.update();
  return {preview,match,pads,grabber,held};
}
type Setup=ReturnType<typeof backHold>;
/** Press A (strong back hold → slot 77) and play the move until the pair reaches its hold or pin, clear of the ropes. */
function intoHold(s:Setup):void {
  s.pads[0].setInput("a",true);s.match.update();s.pads[0].setInput("a",false);
  expect(s.grabber.engagement!.move!.move.slot).toBe(77);
  for(let i=0;i<300 && s.preview.handoff===null && s.grabber.state===85;i++)s.match.update();
  expect(s.preview.handoff).toBeNull();
  const rope=ringGeometry.walls.map(wall=>{const p=s.held.body!.pelvis;return (p.x-wall.a.x)*wall.normal.x+(p.z-wall.a.z)*wall.normal.z;});
  expect(Math.min(...rope)).toBeGreaterThan(100);
}
/** Update until the engagement ends (or a pause); returns the number of updates it lasted. */
function untilReleased(s:Setup,limit:number):number {
  let n=0;
  for(;n<limit && s.preview.handoff===null && s.grabber.engagement;n++)s.match.update();
  return n;
}
const HOLDS=[[72,73],[74,75],[68,69]];

describe("real holds and pins through the preview",()=>{
  it("ends Rock's back Surfboard Stretch at once when Austin escapes, then Austin gets up",()=>{
    const s=backHold(0,1,-150),{grabber:rock,held:austin}=s;
    intoHold(s);
    expect(HOLDS).toContainEqual([rock.state,austin.state]);
    // A fresh defender's escape clock runs out on its own, one count per update, ending strictly below zero.
    const clock=s.preview.mat.submissionSnapshot(austin)!.remaining;
    expect(clock).toBeGreaterThan(20);
    expect(untilReleased(s,200)).toBe(clock+1);
    expect(s.preview.handoff).toBeNull();
    expect(s.match.engagements).toHaveLength(0);
    expect(rock.state).toBe(48);
    // Austin keeps the posture his hold pose showed: 49 when down, otherwise 48.
    expect(austin.state).toBe(austin.posture.lying ? 49 : 48);
    // The recovery slice takes over: back to control without a missing selector.
    for(let i=0;i<400 && s.preview.handoff===null && ![1,48].includes(austin.state);i++)s.match.update();
    expect(s.preview.handoff).toBeNull();
    expect([1,48]).toContain(austin.state);
  });

  it("crawls the held pair 4 units toward the nearest rope on an accepted press",()=>{
    const s=backHold(0,1,-150),{grabber:rock,held:austin}=s;
    intoHold(s);
    expect([rock.state,austin.state]).toEqual([72,73]);
    const pair=rock.engagement!;
    expect(s.preview.mat.submissionSnapshot(austin)).not.toBeNull();
    const step=ropeCrawl(ringGeometry.walls)(pair) as {x:number;z:number};
    expect(Math.hypot(step.x,step.z)).toBe(4);
    const before=[rock.body!.position,austin.body!.position].map(p=>({...p}));
    s.pads[1].setInput("a",true);s.match.update();s.pads[1].setInput("a",false);
    expect(rock.engagement).toBe(pair);
    for(const [i,p] of [rock.body!.position,austin.body!.position].entries()) {
      expect(p.x-before[i].x).toBeCloseTo(step.x,9);expect(p.z-before[i].z).toBeCloseTo(step.z,9);
    }
    // A second press within 3 updates is not accepted: no crawl.
    const held=[rock.body!.position,austin.body!.position].map(p=>({...p}));
    s.pads[1].setInput("b",true);s.match.update();s.pads[1].setInput("b",false);
    expect(rock.engagement).toBe(pair);
    expect([rock.body!.position,austin.body!.position]).toEqual(held);
  });

  it("releases Austin's School Boy pin on a fresh Rock's kick-out",()=>{
    const s=backHold(1,0,60),{grabber:austin,held:rock}=s;
    intoHold(s);
    expect([austin.state,rock.state]).toEqual([68,69]);
    const clock=s.preview.mat.pinSnapshot(rock)!.remaining;
    expect(clock).toBeGreaterThanOrEqual(15);
    expect(untilReleased(s,120)).toBe(clock+1);
    expect(s.preview.handoff).toBeNull();
    expect(s.preview.mat.defeat).toBeNull();
    expect(austin.state).toBe(48);expect(rock.state).toBe(49);
    expect(rock.posture).toEqual({lying:true,faceDown:false,sitting:false});
    // He lies on face-up pose 1 (code 20), then gets up through 79 back to control.
    expect(rock.body!.animation!.clip.file).toBe(12877);
    for(let i=0;i<400 && s.preview.handoff===null && ![1,48].includes(rock.state);i++)s.match.update();
    expect(s.preview.handoff).toBeNull();
    expect([1,48]).toContain(rock.state);
  });

  it("pins a worn-down Rock on the sandbox count of three and pauses where the match would end",()=>{
    const s=backHold(1,0,60,(preview,_austin,rock)=>{
      preview.condition.set(rock,{health:10});preview.spirit.set(rock,{spirit:0});
    }),{grabber:austin,held:rock}=s;
    intoHold(s);
    expect([austin.state,rock.state]).toEqual([68,69]);
    let updates=0;
    for(;updates<120 && s.preview.handoff===null;updates++)s.match.update();
    expect(s.preview.mat.pinSnapshot(rock)?.lastRefereeCount).toBe(3);
    expect(s.preview.mat.defeat).toMatchObject({kind:"pinfall",winner:austin,loser:rock});
    expect(s.preview.handoffReason).toBe("Pinfall (match end needs the director)");
    expect(updates).toBeGreaterThanOrEqual(89);expect(updates).toBeLessThanOrEqual(91);
  });
});
