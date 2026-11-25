/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/recovery.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { VirtualPad } from "../../src/game/VirtualController";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { CombatTimers } from "../../src/game/combat/combatTimers";
import { LOCATION } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { Recovery } from "../../src/game/combat/recovery";
import type { GetUpBlockers, LyingContext, RecoveryOptions, RecoveryPhases, RecoveryPlayback } from "../../src/game/combat/recovery";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import type { TimerCondition } from "../../src/game/combat/timerRules";

const lengths = new Map([[12556,54],[12557,25],[12562,19],[12563,7],[12877,30],[12153,33],[12204,18]]);
const clips: ClipLibrary = { get(file): AnimationClip {
  const length = lengths.get(file) ?? 10;
  return {file,id:String(file),length,playedHalfFrames:length,
    endCode:file===12877 || file===12204?20:file===12556?4:2,endTurn:0,
    frames:Array.from({length:length+1},(_,i)=>Array.from({length:19},()=>({x:0,y:88,z:i})))};
} };
const loop = (file:number): RecoveryPlayback => ({file,loop:true,rootMotion:false});
const play = (file:number): RecoveryPlayback => ({file,loop:false,rootMotion:true});

// Explicit fixture selectors isolate the state clocks; production has no approved default selectors.
function setup(condition:TimerCondition={health:100,spirit:40,special:false}, library=clips) {
  const states=new StateRegistry(),pad=new VirtualPad(),timers=new CombatTimers(()=>condition);
  for(const id of [1,48,46,47])states.define({id,name:`fixture ${id}`,parent:"Control",update:w=>{if(id===1)timers.standingUpdate(w);}});
  let context:LyingContext|null={lastDamage:7,specialMove:false,afterSubmission:false,matchOptions:0};
  let strong:boolean|null=false,force:boolean|null=false,next:79|153|null=79;
  let blockers:GetUpBlockers|null={obstructed:false,opponentTaunting:false,opponentRunningAtYou:false};
  let stunReady=true,lyingReady=true,recoveryReady=true,successReady=true;
  const missing=vi.fn(),success=vi.fn();
  let successAction:()=>void=()=>{success();};
  const choose=vi.fn(()=>next);
  const recover=vi.fn((_w:unknown,state:79|153):RecoveryPhases|null=>recoveryReady?play(state===79?12153:12204):null);
  const lying=vi.fn((_w:unknown,_m:unknown,_code:number|null)=>lyingReady?loop(12877):null);
  const options:RecoveryOptions={states,clips:library,timers,condition:()=>condition,
    stunPlayback:w=>stunReady?{waiting:loop(w.state===51?12562:12556),recovering:play(w.state===51?12563:12557)}:null,
    lyingPlayback:lying,recoveryPlayback:recover,
    lyingContext:()=>context,treeOfWoeStrong:()=>strong,selectGetUp:choose,blockers:()=>blockers,
    forceFifteen:()=>force,prepareLyingEntrySuccess:()=>successReady?successAction:null,missing};
  const recovery=new Recovery(options),match=new Match({seed:42n,states});
  const draw=vi.spyOn(match.rng,"draw").mockReturnValue(999);
  const w=match.addWrestler({state:1,source:pad,regions:{timers:timers.region},
    body:{position:{x:0,y:90,z:0},yaw:0,speed:2,movementStyle:0}});
  w.body!.animation=new AnimationPlayer(clips.get(11737),true,false);
  return {match,w,pad,timers,recovery,draw,missing,success,choose,recover,lying,
    ticks:(n:number)=>{for(let i=0;i<n;i++)match.update();},
    context:(value:LyingContext|null)=>{context=value;},strong:(value:boolean|null)=>{strong=value;},
    force:(value:boolean|null)=>{force=value;},next:(value:79|153|null)=>{next=value;},
    blockers:(value:GetUpBlockers|null)=>{blockers=value;},stunReady:(value:boolean)=>{stunReady=value;},
    lyingReady:(value:boolean)=>{lyingReady=value;},recoveryReady:(value:boolean)=>{recoveryReady=value;},
    successReady:(value:boolean)=>{successReady=value;},successAction:(value:()=>void)=>{successAction=value;}};
}

describe("standing stun states 50–52",()=>{
  it.each([50,51])("state %i waits for its final timer region, then plays the supplied recovery exactly once",state=>{
    const s=setup();s.timers.startStun(s.w,{type:2});s.match.setState(s.w,state);
    expect(s.timers.snapshot(s.w).stun).toBe(55);
    s.ticks(55);expect(s.w.state).toBe(state);expect(s.w.step).toBe(0);expect(s.timers.snapshot(s.w).stun).toBe(0);
    s.match.update();expect(s.w.step).toBe(1);expect(s.w.frame).toBe(0);
    const duration=state===50?25:7;s.ticks(duration-1);expect(s.w.state).toBe(state);
    s.match.update();expect(s.w.state).toBe(48);expect(s.w.posture.lying).toBe(false);
    expect(s.w.body!.position.z).toBe(duration);
  });

  it.each([[false,45],[true,90]] as const)("state 52 starts type 7 for strong=%s at %i updates",(strong,duration)=>{
    const s=setup({health:255,spirit:50,special:false});s.strong(strong);
    s.timers.startStun(s.w,{type:2});s.match.setState(s.w,52);
    expect(s.timers.snapshot(s.w).stun).toBe(duration);
    s.match.update();expect(s.timers.snapshot(s.w).stun).toBe(duration-1);
  });

  it("does not advance the new stun-recovery phase during a same-update rerun",()=>{
    const s=setup({health:255,spirit:100,special:true});s.timers.startStun(s.w,{type:2});s.match.setState(s.w,51);
    s.w.rerun=true;s.match.update();expect(s.w.step).toBe(1);expect(s.w.frame).toBe(0);
    s.w.rerun=true;s.match.update();expect(s.w.frame).toBe(1);
  });

  it("requires the tree-of-woe strength and animation selectors without guessing",()=>{
    const s=setup();s.strong(null);const original=s.w.body!.animation;
    s.match.setState(s.w,52);s.ticks(3);
    expect(s.recovery.pending(s.w)).toBe("tree-of-woe strength");expect(s.w.body!.animation).toBe(original);
    expect(s.missing).toHaveBeenCalledTimes(1);
    s.strong(true);s.stunReady(false);s.match.update();
    expect(s.recovery.pending(s.w)).toBe("stun animation");expect(s.timers.snapshot(s.w).stun).toBe(439);
    s.stunReady(true);s.match.update();expect(s.recovery.pending(s.w)).toBeNull();
    expect(s.timers.snapshot(s.w).stun).toBe(438);
  });
});

describe("lying entry and knockdown bookkeeping",()=>{
  it("increments K once per real entry and applies a special move's −2 only to that calculation",()=>{
    const s=setup();s.match.setState(s.w,49);
    expect(s.timers.snapshot(s.w)).toMatchObject({knockdowns:1,getUp:51});expect(s.draw).toHaveBeenCalledTimes(1);
    s.match.setState(s.w,49,2);expect(s.timers.snapshot(s.w).knockdowns).toBe(1);expect(s.draw).toHaveBeenCalledTimes(1);
    s.match.setState(s.w,48);s.context({lastDamage:7,specialMove:true,afterSubmission:false,matchOptions:0});
    s.match.setState(s.w,49);expect(s.timers.snapshot(s.w)).toMatchObject({knockdowns:2,getUp:131});
    s.match.setState(s.w,48);s.context({lastDamage:7,specialMove:false,afterSubmission:false,matchOptions:0});
    s.match.setState(s.w,49);expect(s.timers.snapshot(s.w)).toMatchObject({knockdowns:3,getUp:0});
    s.match.setState(s.w,1);s.match.update();expect(s.timers.snapshot(s.w).knockdowns).toBe(0);
  });

  it.each([46,47])("uses LastDamage 180 after state %i",state=>{
    const s=setup({health:255,spirit:50,special:false});
    s.match.setState(s.w,state);s.match.setState(s.w,49);
    expect(s.timers.snapshot(s.w).getUp).toBe(487);
  });

  it("uses LastDamage 180 after a submission and applies location multipliers before flooring",()=>{
    const s=setup();s.context({lastDamage:1,specialMove:false,afterSubmission:true,matchOptions:0x2000});
    s.w.body!.loc.bits=LOCATION.FLOOR;s.match.setState(s.w,49);
    expect(s.timers.snapshot(s.w).getUp).toBe(855);
  });

  it("holds for the semantic force-15 hook, without repeating the entry roll",()=>{
    const s=setup();s.force(null);s.match.setState(s.w,49);s.ticks(10);
    expect(s.recovery.pending(s.w)).toBe("force-15 flag");expect(s.draw).toHaveBeenCalledTimes(1);
    s.force(true);s.match.update();expect(s.recovery.pending(s.w)).toBeNull();expect(s.timers.snapshot(s.w).getUp).toBe(14);
  });

  it("dispatches a successful entry roll only through the required hook, once, and never retries RNG",()=>{
    const s=setup();s.draw.mockReturnValue(62);s.successReady(false);
    s.match.setState(s.w,49);s.ticks(5);
    expect(s.recovery.pending(s.w)).toBe("lying-entry success");expect(s.success).not.toHaveBeenCalled();expect(s.draw).toHaveBeenCalledTimes(1);
    s.successReady(true);s.match.update();s.match.update();
    expect(s.success).toHaveBeenCalledTimes(1);expect(s.draw).toHaveBeenCalledTimes(1);
  });

  it("allows the supplied success action to transition without overwriting its new recovery",()=>{
    const s=setup();s.draw.mockReturnValue(0);s.successAction(()=>{s.success();s.match.setState(s.w,79);});
    s.match.setState(s.w,49);expect(s.w.state).toBe(79);expect(s.w.body!.animation!.clip.file).toBe(12153);
    expect(s.success).toHaveBeenCalledTimes(1);expect(s.timers.snapshot(s.w).knockdowns).toBe(1);
  });

  it("retains timer changes made by a supplied lying-entry success action",()=>{
    const s=setup();s.draw.mockReturnValue(0);s.successAction(()=>s.timers.extendGetUp(s.w,20));
    s.match.setState(s.w,49);expect(s.timers.snapshot(s.w).getUp).toBe(71);
    s.match.update();expect(s.timers.snapshot(s.w).getUp).toBe(70);
    expect(s.draw).toHaveBeenCalledTimes(1);
  });

  it.each([[62,true],[63,false]] as const)("uses the inclusive fractional type-7 threshold with draw %i",(draw,success)=>{
    const s=setup();s.draw.mockReturnValue(draw);s.match.setState(s.w,49);
    expect(s.success).toHaveBeenCalledTimes(success?1:0);expect(s.draw).toHaveBeenCalledTimes(1);
  });

  it("Special! forces get-up to zero and consumes no type-7 draw",()=>{
    const s=setup({health:255,spirit:100,special:true});s.force(true);s.match.setState(s.w,49);
    expect(s.timers.snapshot(s.w).getUp).toBe(0);expect(s.draw).not.toHaveBeenCalled();expect(s.success).not.toHaveBeenCalled();
  });
});

describe("get-up eligibility, playback and missing choices",()=>{
  it.each(["obstructed","opponentTaunting","opponentRunningAtYou"] as const)("holds the expired timer at zero while %s",key=>{
    const s=setup({health:255,spirit:100,special:true});
    s.blockers({obstructed:false,opponentTaunting:false,opponentRunningAtYou:false,[key]:true});
    s.match.setState(s.w,49);s.ticks(20);
    expect(s.w.state).toBe(49);expect(s.timers.snapshot(s.w).getUp).toBe(0);expect(s.choose).not.toHaveBeenCalled();
    s.blockers({obstructed:false,opponentTaunting:false,opponentRunningAtYou:false});s.match.update();expect(s.w.state).toBe(79);
  });

  it("reads stick tilt from the virtual pad and waits until release",()=>{
    const s=setup({health:255,spirit:100,special:true});s.pad.setInput("stickRight",true);s.match.setState(s.w,49);s.ticks(20);
    expect(s.w.state).toBe(49);expect(s.w.pad.stick.tilted).toBe(true);expect(s.choose).not.toHaveBeenCalled();
    s.pad.setInput("stickRight",false);s.match.update();expect(s.w.state).toBe(79);
  });

  it("requires blockers, a 79/153 choice, and a clip before changing state",()=>{
    const s=setup({health:255,spirit:100,special:true});s.blockers(null);s.match.setState(s.w,49);s.match.update();
    expect(s.recovery.pending(s.w)).toBe("get-up blockers");expect(s.w.state).toBe(49);
    s.blockers({obstructed:false,opponentTaunting:false,opponentRunningAtYou:false});s.next(null);s.match.update();
    expect(s.recovery.pending(s.w)).toBe("get-up selection");expect(s.w.state).toBe(49);
    s.next(79);s.recoveryReady(false);s.match.update();
    expect(s.recovery.pending(s.w)).toBe("recovery animation");expect(s.w.state).toBe(49);
    s.recoveryReady(true);s.match.update();expect(s.w.state).toBe(79);expect(s.w.frame).toBe(0);
  });

  it("plays 79 for its supplied 33 updates and applies end turn, location and posture once",()=>{
    const library:ClipLibrary={get:file=>({...clips.get(file),...(file===12153?{endTurn:90,locationCode:2}:{})})};
    const s=setup({health:255,spirit:100,special:true},library);s.match.setState(s.w,49);s.w.rerun=true;s.match.update();
    expect(s.w.state).toBe(79);expect(s.w.frame).toBe(0);expect(s.w.input.sampleCount).toBe(1);
    s.w.rerun=true;s.match.update();expect(s.w.frame).toBe(1);
    s.ticks(31);expect(s.w.state).toBe(79);expect(s.w.frame).toBe(32);
    s.match.update();expect(s.w.state).toBe(48);expect(s.w.body!.yaw).toBe(90);expect(s.w.body!.position.z).toBe(33);
    expect(s.w.body!.position.y).toBe(0);expect(s.w.body!.loc.bits).toBe(LOCATION.FLOOR);
    expect(s.w.posture).toEqual({lying:false,faceDown:false,sitting:false});expect(s.recovery.pending(s.w)).toBeNull();
    s.match.update();expect(s.w.body!.yaw).toBe(90);
  });

  it("honors a supplied 153 choice and its lying end code, with a fresh entry counted once",()=>{
    const s=setup({health:255,spirit:100,special:true});s.next(153);s.match.setState(s.w,49);s.match.update();
    expect(s.w.state).toBe(153);expect(s.w.body!.animation!.clip.file).toBe(12204);
    s.ticks(17);expect(s.w.state).toBe(153);s.match.update();expect(s.w.state).toBe(49);
    expect(s.w.posture).toEqual({lying:true,faceDown:false,sitting:false});expect(s.timers.snapshot(s.w).knockdowns).toBe(2);
    expect(s.draw).not.toHaveBeenCalled();
  });

  it("passes the end code of the clip that put him in 49 to the lying selector, once per real entry",()=>{
    const s=setup({health:255,spirit:100,special:true});
    s.w.body!.animation=new AnimationPlayer(clips.get(12204),false,false); // fixture end code 20
    s.match.setState(s.w,49);expect(s.lying).toHaveBeenCalledTimes(1);expect(s.lying.mock.calls[0][2]).toBe(20);
    s.match.setState(s.w,49,1);expect(s.lying).toHaveBeenCalledTimes(1);
    s.match.setState(s.w,48);s.w.body!.animation=null;s.match.setState(s.w,49);expect(s.lying.mock.calls[1][2]).toBeNull();
  });

  it("plays ordered 79 phases as steps, applying each phase's end turn, location and posture once",()=>{
    const library:ClipLibrary={get:file=>({...clips.get(file),...(file===12153?{endTurn:90,locationCode:2}:{})})};
    const s=setup({health:255,spirit:100,special:true},library);
    s.recover.mockImplementation((_w,state)=>state===79?[play(12153),play(12157)]:null);
    s.match.setState(s.w,49);s.match.update();expect([s.w.state,s.w.step,s.w.frame]).toEqual([79,0,0]);
    s.ticks(32);expect([s.w.step,s.w.frame]).toEqual([0,32]);expect(s.w.body!.position.z).toBe(32);
    s.match.update();
    // Phase 1 ended: same leaf, next step, its end effects applied once; phase 2 starts at frame 0.
    expect([s.w.state,s.w.step,s.w.frame]).toEqual([79,1,0]);expect(s.w.body!.animation!.clip.file).toBe(12157);
    expect(s.w.body!.yaw).toBe(90);expect(s.w.body!.loc.bits).toBe(LOCATION.FLOOR);expect(s.w.posture.lying).toBe(false);
    expect(s.timers.snapshot(s.w).knockdowns).toBe(1);
    s.w.rerun=true;s.match.update();expect(s.w.frame).toBe(1); // A rerun does not advance the new phase twice.
    s.ticks(8);expect(s.w.state).toBe(79);s.match.update();
    expect(s.w.state).toBe(48);expect(s.w.body!.yaw).toBe(90);
    // Phase 2's root travel follows the turned body (fixture pelvis moves +1 z per frame).
    expect(s.w.body!.position.x).toBeCloseTo(10,9);expect(s.w.body!.position.z).toBeCloseTo(33,9);
  });

  it("rejects an empty or looping phase list before replacing the pose",()=>{
    for(const plan of [[],[play(12153),loop(12157)]] as RecoveryPlayback[][]) {
      const s=setup({health:255,spirit:100,special:true});s.recover.mockReturnValue(plan);s.match.setState(s.w,49);
      const prior=s.w.body!.animation;
      expect(()=>s.match.update()).toThrow(plan.length?"must finish":"at least one phase");
      expect(s.w.state).toBe(49);expect(s.w.body!.animation).toBe(prior);
    }
  });

  it("keeps the existing pose when an animation selector is missing",()=>{
    const s=setup();const prior=s.w.body!.animation!;prior.elapsed=6;s.stunReady(false);
    s.timers.startStun(s.w,{type:2});s.match.setState(s.w,51);s.ticks(3);
    expect(s.recovery.pending(s.w)).toBe("stun animation");expect(s.w.body!.animation).toBe(prior);expect(prior.elapsed).toBe(6);
    expect(s.timers.snapshot(s.w).stun).toBe(52);
  });
});
