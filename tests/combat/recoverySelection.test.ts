/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/recoverySelection.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { recoveryClipConfig, recoveryFiles } from "../../src/data/combat/recovery";
import { loadStrikeClips, strikeClipFiles } from "../../src/data/combat/strikeClips";
import { AnimationPlayer } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import type { ClipLibrary } from "../../src/game/combat/animation";
import type { Vec3 } from "../../src/game/combat/geometry";
import { Match } from "../../src/game/combat/Match";
import { endPosture } from "../../src/game/combat/reactionRules";
import { RecoverySelection } from "../../src/game/combat/recoverySelection";
import { getUpDuration } from "../../src/game/combat/timerRules";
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
  if(!placement)throw new Error(`Paired file ${file} lacks placement`);
  return placement;
};
let clips:ClipLibrary,radii:readonly number[];
beforeAll(async()=>{
  [clips,radii]=await Promise.all([loadStrikeClips(movesets,combatCatalog,bytes),loadModelHitRadii("assets/characters/models/aki_man.glb",bytes)]);
});

const START=[{x:0,z:0,yaw:0},{x:0,z:66,yaw:180}] as const;
/** Rock at the origin facing +Z, Austin 66 ahead facing him: the front lock-up tests' arrangement. */
function previewMatch() {
  const preview=new StrikePreview(clips,radii,catalogPlacement);
  const match=new Match({seed:42n,states:preview.motion.states,animation:preview.motion});
  const pads=START.map(()=>new VirtualPad());
  const players=pads.map((source,index)=>match.addWrestler({source,...roster[index],state:1,regions:preview.regions,
    body:{position:{x:START[index].x,y:90,z:START[index].z},yaw:START[index].yaw,speed:2,movementStyle:0}}));
  preview.motion.initializeFocus(match);
  return {preview,match,pads,players};
}
type Scene=ReturnType<typeof previewMatch>;
const tap=(s:Scene,player:number,button:"a"|"b"|"r")=>{s.pads[player].setInput(button,true);s.match.update();s.pads[player].setInput(button,false);};
const jump=(a:readonly Vec3[],b:readonly Vec3[])=>Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-b[i].y,p.z-b[i].z)));
/** Put a wrestler in 49 as if `entryFile` had just finished: its end code sets the posture and picks the pose. */
function knockDown(s:Scene,w:Wrestler,entryFile:number) {
  const clip=clips.get(entryFile),player=new AnimationPlayer(clip,false,true);
  player.elapsed=clip.length;w.body!.animation=player;w.posture=Object.freeze(endPosture(clip.endCode));
  s.match.setState(w,49);
}
/** Update until `w` leaves `state` (or a bound), recording each displayed clip and the largest joint move per update. */
function follow(s:Scene,w:Wrestler,until:(w:Wrestler)=>boolean,limit=400) {
  const files:number[]=[w.body!.animation!.clip.file],steps:{file:number;state:number;step:number;move:number}[]=[];
  let previous=w.body!.joints;
  for(let i=0;i<limit && !until(w) && s.preview.handoff===null;i++) {
    s.match.update();
    const joints=w.body!.joints,file=w.body!.animation!.clip.file;
    steps.push({file,state:w.state,step:w.step,move:jump(previous,joints)});previous=joints;
    if(files.at(-1)!==file)files.push(file);
  }
  return {files,steps};
}

describe("approved recovery data (recovery source packet, 2026-11-23)",()=>{
  it("loads every lying, get-up and stun clip with its source clock or UNVERIFIED stand-in",()=>{
    // Poses 1–24 carry their own lying code as end code in the engine CSV; 25–28 follow the same pattern.
    recoveryClipConfig.lyingPoses.forEach((file,i)=>{
      expect(clipDefinition(file)).toMatchObject({endCode:20+i,timingSource:i<24?"engine-csv":"recovery-fallback"});
    });
    for(const [file,length,endCode,endTurn] of [[12202,42,44,0],[12227,42,45,0],[12520,30,46,0],[12521,30,47,0],[12220,30,2,-110],[12245,24,2,0]]) {
      expect(clipDefinition(file)).toMatchObject({length,playedHalfFrames:length,endCode,endTurn,locationCode:null,timingSource:"recovery-fallback"});
    }
    for(const file of [12153,12158])expect(clipDefinition(file)).toMatchObject({timingSource:"engine-csv",endCode:2,endTurn:0});
    for(const [file,length,endCode] of [[12157,10,1],[12558,22,4],[12559,13,1],[12562,19,0],[12563,7,1]]) {
      expect(clipDefinition(file)).toMatchObject({timingSource:"engine-csv",length,endCode});
    }
    const preload=new Set(strikeClipFiles(movesets,combatCatalog));
    expect(recoveryFiles).toHaveLength(37);
    for(const file of recoveryFiles){expect(preload.has(file)).toBe(true);expect(clips.get(file).file).toBe(file);}
  });

  it("selects the lying loop by entry code and leaves codes outside 20–47 as gaps",()=>{
    const select=new RecoverySelection(recoveryClipConfig);
    expect(select.lying(20)).toEqual({file:12877,loop:true,rootMotion:false});
    expect([43,44,45,46,47].map(code=>select.lying(code)!.file)).toEqual([12900,12202,12227,12520,12521]);
    for(const code of [null,0,1,4,19,48,20.5])expect(select.lying(code)).toBeNull();
  });

  it("chooses the get-up kind from the posture flags, then kneel → standing; 52 and 153 stay gaps",()=>{
    const select=new RecoverySelection(recoveryClipConfig),s=previewMatch(),austin=s.players[1];
    for(const [code,file] of [[20,12153],[38,12153],[46,12153],[21,12158],[39,12158],[47,12158],[44,12220],[45,12245]] as const) {
      austin.posture=Object.freeze(endPosture(code));
      expect(select.getUp(austin,79)).toEqual([{file,loop:false,rootMotion:true},{file:12157,loop:false,rootMotion:true}]);
      expect(select.getUp(austin,153)).toBeNull();
    }
    austin.posture=Object.freeze(endPosture(1));expect(select.getUp(austin,79)).toBeNull();
    expect(select.stun({state:50} as Wrestler)).toBe(recoveryClipConfig.dazed);
    expect(select.stun({state:51} as Wrestler)).toBe(recoveryClipConfig.doubledOver);
    expect(select.stun({state:52} as Wrestler)).toBeNull();
    expect(select.selectGetUp()).toBe(79);expect(select.forceFifteen()).toBe(false);
  });
});

describe("real-clip recovery through the strike preview",()=>{
  it.each([
    [12565,20,12877,12153,0],  // heavy reaction, face up
    [12566,21,12878,12158,0],  // heavy reaction, face down
    [12579,44,12202,12220,-110],// heavy reaction below 100 health, sitting (engine yaw)
    [12580,45,12227,12245,0],  // sitting face down
    [12603,46,12520,12153,0],  // knocked flat
  ])("entry clip %i (code %i) loops pose %i, gets up with %i and 12157, then stands",(entry,code,pose,getUp,turn)=>{
    const s=previewMatch(),austin=s.players[1];
    knockDown(s,austin,entry);s.preview.timers.extendGetUp(austin,40);
    expect(austin.body!.animation!.clip.file).toBe(pose);expect(austin.body!.animation!.loop).toBe(true);
    expect(austin.posture).toEqual(endPosture(code));
    const lying=follow(s,austin,w=>w.state!==49);
    expect(lying.files).toEqual([pose,getUp]);expect(s.preview.handoff).toBeNull();
    const yaw=austin.body!.yaw,length=clips.get(getUp).length;
    const up=follow(s,austin,w=>w.state===1);
    expect(s.preview.handoff).toBeNull();expect(austin.state).toBe(1);
    expect(up.files.slice(0,3)).toEqual([getUp,12157,12519]);
    const phase2=up.steps.findIndex(step=>step.step===1);
    expect(phase2).toBe(length-1);expect(up.steps.filter(step=>step.file===12157)).toHaveLength(10);
    expect(austin.body!.yaw).toBeCloseTo(yaw+turn,9);expect(austin.posture.lying).toBe(false);
    // World-space joint moves across each handoff, measured 2026-11-23: lying → get-up 1.6–10.4 cm, kneel → stand
    // 12.4–15.3 cm against 14.5–17.8 cm for the largest single update inside the get-up clip, stand → 48 6.5 cm.
    // With the CSV's end-turn sign the sitting get-up's kneel handoff was 139 cm.
    const inClip=Math.max(...up.steps.slice(0,phase2).map(step=>step.move));
    expect(lying.steps.at(-1)!.move).toBeLessThan(11);
    expect(up.steps[phase2].move).toBeLessThan(16);expect(up.steps[phase2].move).toBeLessThan(inClip*1.1);
    expect(up.steps.find(step=>step.file===12519)!.move).toBeLessThan(7);
  });
});

/** One real-input round: Rock grabs, positions and picks A slot 1; Austin's recovery runs until both are in control. */
function round(s:Scene) {
  const [rock,austin]=s.players,trace:string[]=[],segments:{state:number;step:number;file:number;updates:number}[]=[];
  const clocks:{value:number;expected:number}[]=[];
  const start=s.preview.timers.startGetUp.bind(s.preview.timers);
  s.preview.timers.startGetUp=(w,setup)=>{
    start(w,setup);
    if(w===austin)clocks.push({value:s.preview.timers.snapshot(w).getUp,expected:getUpDuration({...s.preview.condition.timerCondition(w),...setup})});
  };
  const record=()=>{
    const b=austin.body!,file=b.animation!.clip.file,last=segments.at(-1);
    trace.push([s.match.tick,rock.state,austin.state,austin.step,file,Math.round(b.position.x*1e3),Math.round(b.position.z*1e3),Math.round(b.yaw*1e3)].join(","));
    if(last && last.state===austin.state && last.step===austin.step && last.file===file)last.updates++;
    else segments.push({state:austin.state,step:austin.step,file,updates:1});
  };
  tap(s,0,"a");
  for(let i=0;i<40 && rock.state===80;i++)s.match.update();
  expect([rock.state,austin.state]).toEqual([81,82]);
  for(let i=0;i<6;i++)s.match.update();
  tap(s,0,"a");expect([rock.state,austin.state]).toEqual([85,86]);
  const receiver=austin.body!.animation!.clip;
  for(let i=0;i<800 && !(segments.length>1 && austin.state===1 && rock.state===1) && s.preview.handoff===null;i++){s.match.update();record();}
  expect(s.preview.handoff).toBeNull();expect([rock.state,austin.state]).toEqual([1,1]);
  s.preview.timers.startGetUp=start;
  return {trace,segments,clocks,receiver};
}
function replace(s:Scene) {
  s.players.forEach((w,i)=>{const b=w.body!;b.position.x=START[i].x;b.position.z=START[i].z;b.yaw=START[i].yaw;b.previousPosition={...b.position};b.previousYaw=b.yaw;});
}

describe("package-E gate: repeated grapple → lying → recovery → control",()=>{
  const summary=(r:ReturnType<typeof round>)=>r.segments.map(x=>[x.state,x.step,x.file,x.updates]);
  it("runs repeated real-input rounds deterministically and leaves the recovered wrestler able to act",()=>{
    const play=()=>{
      const s=previewMatch(),austin=s.players[1],first=round(s);replace(s);const second=round(s);replace(s);
      // Worn down through the condition owner, so the real get-up formula gives a nonzero clock.
      s.preview.condition.set(austin,{health:60});
      const third=round(s);return {s,rounds:[first,second,third]};
    };
    const a=play(),b=play();
    for(let i=0;i<3;i++)expect(b.rounds[i].trace).toEqual(a.rounds[i].trace);
    for(const r of a.rounds) {
      // Rock's slot 1 (headlock and punch) leaves Austin sitting face down: code 45 → pose 26 → get-up kind 7.
      expect([r.receiver.file,r.receiver.endCode]).toEqual([13202,45]);
      expect(r.clocks).toHaveLength(1);expect(r.clocks[0].value).toBe(r.clocks[0].expected);
    }
    // Lightly hurt, the get-up clock is 0, so he rises on his first update in 49 and the pose never displays.
    for(const r of a.rounds.slice(0,2)) {
      expect(r.clocks[0].value).toBe(0);
      expect(summary(r)).toEqual([[86,0,13202,53],[79,0,12245,24],[79,1,12157,10],[48,0,12519,1],[1,0,11737,1]]);
    }
    const worn=a.rounds[2],clock=worn.clocks[0].value;
    expect(clock).toBeGreaterThan(30);
    expect(summary(worn)).toEqual([[86,0,13202,53],[49,0,12227,clock],[79,0,12245,24],[79,1,12157,10],[48,0,12519,1],[1,0,11737,1]]);
    const austin=a.s.players[1];tap(a.s,1,"b");expect(austin.state).toBe(34);
  });
});

describe("standing stuns, blockers and the gaps that remain",()=>{
  it("loops dazed 12558 until the type-2 stun expires, then recovers through 12559 to control",()=>{
    const s=previewMatch(),austin=s.players[1];
    s.preview.timers.startStun(austin,{type:2});const stun=s.preview.timers.snapshot(austin).stun;
    s.match.setState(austin,50);expect(austin.body!.animation!.clip.file).toBe(12558);expect(austin.body!.animation!.loop).toBe(true);
    const run=follow(s,austin,w=>w.state===1);
    expect(s.preview.handoff).toBeNull();expect(run.files.slice(0,3)).toEqual([12558,12559,12519]);
    expect(run.steps.filter(x=>x.file===12558)).toHaveLength(stun);expect(run.steps.filter(x=>x.file===12559)).toHaveLength(13);
    // Mid-loop wait → recover handoff: at most 10.6 cm in the packet; plus one update of motion here.
    expect(run.steps.find(x=>x.file===12559)!.move).toBeLessThan(15);
  });

  it("holds an expired get-up while the opponent taunts, then gets up when the taunt ends",()=>{
    const s=previewMatch(),[rock,austin]=s.players;
    knockDown(s,austin,12565);s.preview.timers.extendGetUp(austin,3);
    s.pads[0].setInput("stickUp",true);s.match.update();s.pads[0].setInput("stickUp",false);
    expect(rock.state).toBe(27);
    for(let i=0;i<10;i++)s.match.update();
    expect(austin.state).toBe(49);expect(s.preview.timers.snapshot(austin).getUp).toBe(0);
    expect(s.preview.recoverySelection.blockers(austin,s.match)).toEqual({obstructed:false,opponentTaunting:true,opponentRunningAtYou:false});
    for(let i=0;i<400 && rock.state===27;i++){s.match.update();if(rock.state===27)expect(austin.state).toBe(49);}
    expect(rock.state).not.toBe(27);
    for(let i=0;i<2 && austin.state===49;i++)s.match.update();
    expect(austin.state).toBe(79);expect(s.preview.handoff).toBeNull();
  });

  it("reports a runner approaching through the approved half-plane, and not one running away",()=>{
    const s=previewMatch(),[rock,austin]=s.players,select=s.preview.recoverySelection;
    expect(s.preview.motion.startRun(rock,s.match)).toBe(true);expect(rock.state).toBe(3);
    expect(select.blockers(austin,s.match).opponentRunningAtYou).toBe(true);
    rock.body!.run.direction={x:0,z:-1};
    expect(select.blockers(austin,s.match).opponentRunningAtYou).toBe(false);
  });

  it("lets a getting-up wrestler start the 231 taunt from 79 with the stick",()=>{
    const s=previewMatch(),austin=s.players[1];
    knockDown(s,austin,12565);s.match.update();expect([austin.state,austin.body!.animation!.clip.file]).toEqual([79,12153]);
    s.pads[1].setInput("stickUp",true);s.match.update();s.pads[1].setInput("stickUp",false);
    const taunt=availableAttack(austin.moveset!,231,combatCatalog)!;
    expect(austin.state).toBe(27);expect(austin.body!.animation!.clip.file).toBe(taunt.master.actorFile);
    follow(s,austin,w=>w.state===1);
    expect(s.preview.handoff).toBeNull();expect(austin.state).toBe(1);
  });

  it("keeps entry without a lying end code and the tree of woe as explicit gaps",()=>{
    const s=previewMatch(),austin=s.players[1];
    knockDown(s,austin,11737);s.match.update();
    expect(s.preview.handoff).toBe(1);expect(s.preview.handoffReason).toBe("Missing lying animation");expect(austin.state).toBe(49);
    const t=previewMatch(),other=t.players[1];
    t.match.setState(other,52);t.match.update();
    expect(t.preview.handoffReason).toBe("Missing tree-of-woe strength");expect(other.state).toBe(52);
  });
});
