/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/frontLockup.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { frontLockupSlots, frontReversalSlots } from "../../src/data/combat/grappleResources";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { frontLockupConfig, frontLockupFiles, frontLockupPreloadSlots } from "../../src/data/combat/lockup";
import { loadStrikeClips, strikeClipFiles } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import type { ClipLibrary } from "../../src/game/combat/animation";
import { angleDifference, rotate } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import { continuesInLoop } from "../../src/game/combat/pairedMoves";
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

/** Rock at the origin facing +Z; the others stand where `at` puts them (default: 66 ahead, facing him). */
function previewMatch(at:readonly {x:number;z:number;yaw:number}[]=[{x:0,z:66,yaw:180}]) {
  const preview=new StrikePreview(clips,radii,catalogPlacement);
  const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion});
  const spots=[{x:0,z:0,yaw:0},...at],pads=spots.map(()=>new VirtualPad());
  const players=pads.map((source,index)=>match.addWrestler({source,...roster[index],state:1,regions:preview.regions,
    body:{position:{x:spots[index].x,y:90,z:spots[index].z},yaw:spots[index].yaw,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  return {preview,match,pads,players};
}
const relative=(actor:Wrestler,receiver:Wrestler)=>{
  const a=actor.body!,r=receiver.body!,local=rotate({x:r.position.x-a.position.x,y:0,z:r.position.z-a.position.z},-a.yaw);
  return {x:local.x,z:local.z,yaw:angleDifference(r.yaw-a.yaw,0)};
};
/** Tap A, then update until Rock forms a lock-up or the preview pauses. */
function grab(s:ReturnType<typeof previewMatch>,strong=false) {
  s.pads[0].setInput("a",true);
  if(strong)for(let i=0;i<8;i++)s.match.update();
  else s.match.update();
  s.pads[0].setInput("a",false);
  for(let i=0;i<40 && s.preview.handoff===null && s.players[0].state===80;i++)s.match.update();
}
const position=(s:ReturnType<typeof previewMatch>)=>{for(let i=0;i<6;i++)s.match.update();};

describe("approved front lock-up data (grapple source packet, 2026-11-23)",()=>{
  it("loads the lock-up loop and release with their UNVERIFIED stand-in clocks",async()=>{
    for(const [file,length] of [[11905,30],[11906,30],[11907,26],[11908,26]] as const) {
      expect(clipDefinition(file)).toMatchObject({length,playedHalfFrames:length,timingSource:"lockup-fallback",endCode:1,endTurn:0,locationCode:null});
      expect(clips.get(file).frames).toHaveLength(length+1);
    }
    // The back hold's loop and release (back-grapple source packet) share the same preload list.
    expect(frontLockupFiles).toEqual([11905,11906,11907,11908,11909,11910,11911,11912]);
    for(const file of frontLockupFiles)expect(strikeClipFiles(movesets,combatCatalog)).toContain(file);
  });

  it("preloads exactly the audited front table, its reversal variants, the front finisher steal and the back table",()=>{
    const back=[73,74,75,76,77,78,79,80,81,84,85];
    expect([...frontLockupPreloadSlots].sort((a,b)=>a-b)).toEqual([...frontLockupSlots,...frontReversalSlots,70,...back].sort((a,b)=>a-b));
    const files=new Set(strikeClipFiles(movesets,combatCatalog));
    for(const moveset of movesets)for(const slot of frontLockupPreloadSlots) {
      const move=availableAttack(moveset,slot,combatCatalog);if(!move)continue;
      expect(files.has(move.master.actorFile) && files.has(move.master.receiverFile)).toBe(true);
    }
  });

  it("places the lock-up exactly where every preloaded front-slice move places its receiver",()=>{
    let checked=0;
    for(const moveset of movesets)for(const slot of [...frontLockupSlots,...frontReversalSlots,70]) {
      const move=availableAttack(moveset,slot,combatCatalog);if(!move)continue;
      expect(catalogPlacement(move.master.receiverFile)).toMatchObject({translation:{x:0,y:0,z:frontLockupConfig.placement.distance},yaw:frontLockupConfig.placement.yaw});
      checked++;
    }
    expect(checked).toBe(159);
  });
});

describe("approved grab contact band",()=>{
  it.each([[55.9,0,false],[56,0,true],[94,0,true],[94.1,0,false],[75,30,true],[75,-30,true],[75,30.1,false]] as const)(
    "a standing target %s ahead and %s across connects: %s",(ahead,across,connects)=>{
      const {preview,match,players}=previewMatch([{x:-across,z:ahead,yaw:180}]);
      const contacts=preview.lockup.contacts(players[0],match);
      expect(contacts.map(c=>c.target)).toEqual(connects?[players[1]]:[]);
      if(connects)expect(contacts[0].hold).toEqual({back:false,turnbuckle:false,defenderOnApron:false,attackerOnApron:false});
    });

  it("orders candidates by player index and skips lying or other-area targets",()=>{
    const s=previewMatch([{x:10,z:80,yaw:180},{x:-10,z:70,yaw:180}]),[rock,austin,taker]=s.players;
    expect(s.preview.lockup.contacts(rock,s.match).map(c=>c.target)).toEqual([austin,taker]);
    austin.posture={...austin.posture,lying:true};
    taker.body!.loc.bits=4;
    expect(s.preview.lockup.contacts(rock,s.match)).toEqual([]);
  });

  it("marks back and corner holds (the back hold has its own setup; tests/combat/backLockup.test.ts)",()=>{
    const back=previewMatch([{x:0,z:66,yaw:0}]);
    expect(back.preview.lockup.contacts(back.players[0],back.match)[0].hold).toMatchObject({back:true,turnbuckle:false});
    const [corner]=frontLockupConfig.corners;
    const s=previewMatch([{x:corner.x,z:corner.z,yaw:180}]);
    s.players[0].body!.position.x=corner.x;s.players[0].body!.position.z=corner.z-70;
    expect(s.preview.lockup.contacts(s.players[0],s.match)[0].hold).toMatchObject({back:false,turnbuckle:true});
  });
});

describe("real front lock-up flow through the virtual pad",()=>{
  it.each([[false,13,150],[true,20,210]] as const)("strong=%s grab connects at window frame %s and positions into the approved placement",(strong,frame,pick)=>{
    const s=previewMatch(),[rock,austin]=s.players;
    s.pads[0].setInput("a",true);
    for(let i=0;i<60 && rock.state!==81;i++) {
      if(!strong && i===1)s.pads[0].setInput("a",false);
      if(rock.state===80 && rock.frame===frame-1)expect(rock.body!.animation!.clip.file).toBe(strong?11893:11892);
      s.match.update();
    }
    s.pads[0].setInput("a",false);
    expect(s.preview.handoff).toBeNull();
    expect([rock.state,austin.state]).toEqual([81,82]);
    const pair=rock.engagement!;
    expect(pair.kind).toBe("lockup");expect(pair.hold.strong).toBe(strong);expect(pair.pickTimer).toBe(pick);
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([11905,11906]);
    expect([rock.body!.animation!.loop,austin.body!.animation!.loop]).toEqual([true,true]);
    position(s);
    const rel=relative(rock,austin);
    expect(rel.x).toBeCloseTo(0,9);expect(rel.z).toBeCloseTo(63,9);expect(Math.abs(rel.yaw)).toBeCloseTo(180,9);
    expect(pair.pickTimer).toBe(pick);
  });

  it("turns the grabber toward an off-axis receiver while the receiver slides linearly into place",()=>{
    const s=previewMatch([{x:-25,z:60,yaw:200}]),[rock,austin]=s.players;
    const hold={strong:false,back:false,turnbuckle:false,defenderOnApron:false,attackerOnApron:false,
      specialAtGrab:false,specialRequested:false,swapped:false,whipMode:false};
    // The plan never reads its pair argument; no engagement exists before Grapples creates one.
    const setup=s.preview.lockup.setup(rock,austin,hold)!,pair=undefined as never;
    expect(setup.actor).toEqual({file:11905,loop:true,rootMotion:false});
    expect(setup.receiver).toEqual({file:11906,loop:true,rootMotion:false});
    const face=Math.atan2(-25,60)*180/Math.PI;
    for(let progress=1;progress<=6;progress++) {
      setup.position(rock,pair,progress,s.match);setup.position(austin,pair,progress,s.match);
      expect(rock.body!.yaw).toBeCloseTo(face*progress/6,9);
    }
    expect(rock.body!.position).toMatchObject({x:0,z:0});
    const rel=relative(rock,austin);
    expect(rel.x).toBeCloseTo(0,9);expect(rel.z).toBeCloseTo(63,9);expect(Math.abs(rel.yaw)).toBeCloseTo(180,9);
    expect(()=>setup.position(rock,pair,7,s.match)).toThrow("1..6");
    expect(s.preview.lockup.setup(rock,austin,{...hold,turnbuckle:true})).toBeNull();
    expect(s.preview.lockup.setup(rock,austin,{...hold,back:true,turnbuckle:true})).toBeNull();
    expect(s.preview.lockup.release({hold:{...hold,turnbuckle:true}} as never)).toBeNull();
  });

  it("picks the actor's A slot 1 and starts it with no receiver re-placement",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    const before={...austin.body!.position},yaw=austin.body!.yaw;
    s.pads[0].setInput("a",true);s.match.update();s.pads[0].setInput("a",false);
    expect([rock.state,austin.state]).toEqual([85,86]);
    const move=availableAttack(rock.moveset!,1,combatCatalog)!;
    expect(rock.engagement!.move!.move.slot).toBe(1);
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([move.master.actorFile,move.master.receiverFile]);
    expect(austin.body!.position.x).toBeCloseTo(before.x,9);expect(austin.body!.position.z).toBeCloseTo(before.z,9);
    expect(austin.body!.yaw).toBeCloseTo(yaw,9);
    for(let i=0;i<200 && rock.state===85;i++)s.match.update();
    expect(rock.state).toBe(48);expect(rock.engagement).toBeNull();expect(s.preview.pairedEffects).toBe(1);
  });

  it("breaks off on R into the approved 11907/11908 release, then both return to 48",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    s.match.update();
    s.pads[0].setInput("r",true);s.match.update();s.pads[0].setInput("r",false);
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([11907,11908]);
    expect(rock.engagement!.pickTimer).toBe(0);
    // The receiver advanced on the R tick; the actor needs 26 more updates for its 26-update clip.
    for(let i=0;i<26;i++){expect([rock.state,austin.state]).toEqual([81,82]);s.match.update();}
    // Both are released to 48 on the actor's turn; 48 lasts one update, so the receiver may already be standing.
    expect(rock.state).toBe(48);expect([48,1]).toContain(austin.state);
    expect(rock.engagement).toBeNull();expect(s.match.engagements).toHaveLength(0);expect(s.preview.handoff).toBeNull();
    const apart=Math.hypot(austin.body!.position.x-rock.body!.position.x,austin.body!.position.z-rock.body!.position.z);
    // GLB samples are float32; 63 placement + 49 and 58 authored backward steps.
    expect(apart).toBeCloseTo(63+49+58,4);
  });

  it("releases when the weak pick clock runs out without input",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    grab(s);position(s);
    for(let i=0;i<149;i++)s.match.update();
    expect(rock.body!.animation!.clip.file).toBe(11905);expect(rock.engagement!.pickTimer).toBe(1);
    s.match.update();
    expect([rock.body!.animation!.clip.file,austin.body!.animation!.clip.file]).toEqual([11907,11908]);
    for(let i=0;i<26;i++)s.match.update();
    expect(rock.state).toBe(48);expect([48,1]).toContain(austin.state);
    expect(s.match.engagements).toHaveLength(0);expect(s.preview.handoff).toBeNull();
  });

  it("keeps lock-up options as an explicit gap",()=>{
    const s=previewMatch(),[rock]=s.players;
    grab(s);position(s);
    s.pads[0].setInput("cDown",true);s.match.update();
    expect(s.preview.handoffReason).toBe("Missing lock-up option");expect(rock.state).toBe(81);
  });
});

describe("end turns on continued moves (decision log §36)",()=>{
  const move=(kind:string,continuation:unknown=null)=>({kind,continuation}) as never;
  it("defers the end turn only when a hold or pin loop continues the move",()=>{
    expect(continuesInLoop(move("hold",{}))).toBe(true);
    expect(continuesInLoop(move("pin",{}))).toBe(true);
    // A generic cover, links, strikes and releases start clips authored in their own frame: they keep the turn.
    for(const kind of ["pin","release","link","strike","counter","lockup"])expect(continuesInLoop(move(kind))).toBe(false);
  });

  it("plays Austin's Knee Strikes 01 into its loop without his −270.7° turn, then applies the loop's turn at the release",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    // Austin (66 ahead, facing Rock) takes a strong grab, then B with no direction: front slot 45.
    s.pads[1].setInput("a",true);for(let i=0;i<8;i++)s.match.update();s.pads[1].setInput("a",false);
    for(let i=0;i<40 && s.preview.handoff===null && austin.state===80;i++)s.match.update();
    expect([austin.state,rock.state]).toEqual([81,82]);
    position(s);
    s.pads[1].setInput("b",true);s.match.update();s.pads[1].setInput("b",false);
    expect([austin.state,rock.state]).toEqual([85,86]);
    expect(austin.engagement!.move!.move.record.name).toBe("Knee Strikes 01");
    const [part1,loop]=[13333,13335].map(file=>clipDefinition(file));
    expect([part1.endTurn,loop.endTurn]).toEqual([-270.7,-270.7]);
    const yaw=austin.body!.yaw;
    let last=austin.body!.joints;
    for(let i=0;i<200 && s.preview.handoff===null && austin.state===85;i++){last=austin.body!.joints;s.match.update();}
    expect([austin.state,rock.state]).toEqual([72,73]);
    expect(austin.body!.animation!.clip.file).toBe(13335);
    // The handoff keeps his yaw; the loop continues part 1's pose (with the turn it jumped about 36 cm mean).
    expect(austin.body!.yaw).toBeCloseTo(yaw,9);
    const jump=last.reduce((sum,p,i)=>sum+Math.hypot(p.x-austin.body!.joints[i].x,p.y-austin.body!.joints[i].y,p.z-austin.body!.joints[i].z),0)/last.length;
    expect(jump).toBeLessThan(10);
    // Rock's escape clock runs out on its own; through every loop wrap until then Austin's yaw stays put.
    let wraps=0,frame=austin.frame;
    for(let i=0;i<400 && s.preview.handoff===null && austin.state===72;i++){
      s.match.update();
      if(austin.state===72){expect(austin.body!.yaw).toBeCloseTo(yaw,9);if(austin.frame<frame)wraps++;frame=austin.frame;}
    }
    expect(s.preview.handoff).toBeNull();
    expect(wraps).toBeGreaterThan(0);
    // The release to 48 applies the loop's turn once, so stance faces the way the hold pose did.
    expect(austin.state).toBe(48);
    expect(angleDifference(austin.body!.yaw,yaw-270.7)).toBeCloseTo(0,6);
  });
});
