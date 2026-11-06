/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/strikeInput.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { StrikeCombat } from "../../src/game/combat/strikeCombat";

function setup(positions=[{x:0,z:0},{x:0,z:80}]) {
  const clips:ClipLibrary={get(file):AnimationClip {
    const length=file>=11870 && file<=11875?4:60;
    return {file,id:String(file),length,playedHalfFrames:length,endCode:2,endTurn:0,
      frames:Array.from({length:length+1},()=>Array.from({length:19},()=>({x:0,y:88,z:0})))};
  }};
  const motion=new Locomotion({data:movementData,geometry:ringGeometry,clips});
  // Explicit test handoffs, not invented lying/get-up handlers.
  for(const id of [49,51])motion.states.define({id,name:"test mat handoff",parent:"Down",update:()=>{}});
  const damage=vi.fn(),spirit=vi.fn(),pairDamage=vi.fn();
  const combat=new StrikeCombat({motion,clips,catalog:combatCatalog,timings:combatCatalog.timings,
    placement:()=>({translation:{x:0,y:0,z:20},yaw:180}),radii:()=>Array(19).fill(0),
    condition:()=>({health:255,spirit:50,special:false}),injury:()=>({limb:null,stamina:50}),companion:()=>false,
    strikeDamage:damage,pairedDamage:pairDamage,receiverEnd:()=>{},freshCut:()=>{},blockSpirit:spirit,
    prepareHold:()=>{throw new Error("Hold outside this input fixture");},prepareOtherLink:()=>{throw new Error("Link outside this input fixture");}});
  const match=new Match({seed:42n,states:motion.states,animation:motion});
  const pads=positions.map(()=>new VirtualPad());
  const players=positions.map((p,i)=>{
    const data=combatCatalog.wrestlers[i];
    return match.addWrestler({state:1,source:pads[i],...data,body:{position:{...p,y:90},yaw:0,speed:2,movementStyle:0}});
  });
  motion.initializeFocus(match);
  return {match,motion,combat,pads,players,damage,spirit,pairDamage};
}

describe("milestone 4 virtual-pad integration",()=>{
  it("waits seven B samples and resolves the eighth as a strong strike using current A",()=>{
    const s=setup();s.pads[0].setInput("b",true);
    for(let i=0;i<7;i++){s.match.update();expect(s.players[0].state).toBe(34);expect(s.combat.strikes.isPending(s.players[0])).toBe(true);}
    s.pads[0].setInput("a",true);s.match.update();
    expect(s.players[0].state).toBe(35);expect(s.combat.strikes.instance(s.players[0]).move.slot).toBe(190);
    expect(s.players[0].frame).toBe(1);expect(s.players[0].input.sampleCount).toBe(8);
  });

  it("retains initial range during the decision but reads the current D-pad on release",()=>{
    const s=setup([{x:0,z:0},{x:0,z:150}]);s.pads[0].setInput("b",true);s.match.update();
    s.players[1].body!.position.z=80;
    s.pads[0].setInput("b",false);s.pads[0].setInput("right",true);s.match.update();
    expect(s.players[0].state).toBe(34);expect(s.combat.strikes.isPending(s.players[0])).toBe(false);
    expect(s.combat.strikes.instance(s.players[0]).move.slot).toBe(175);
  });

  it("keeps the initial approaching-runner situation even after that opponent stops",()=>{
    const s=setup([{x:0,z:0},{x:0,z:180}]);
    s.motion.startRun(s.players[1],s.match);s.pads[0].setInput("b",true);s.match.update();
    s.match.setState(s.players[1],1);s.pads[0].setInput("b",false);s.match.update();
    expect(s.players[0].state).toBe(36);expect(s.combat.strikes.instance(s.players[0]).move.slot).toBe(205);
  });

  it("selects focus before capturing attack context and latches an entirely between-sample B tap",()=>{
    const s=setup([{x:0,z:0},{x:0,z:80},{x:180,z:0}]);
    s.pads[0].setInput("cRight",true);s.pads[0].setInput("b",true);s.pads[0].setInput("b",false);s.match.update();
    expect(s.players[0].body!.focus).toBe(s.players[2]);
    expect(s.combat.strikes.instance(s.players[0]).move.slot).toBe(174);
    expect(s.players[0].frame).toBe(1);
  });

  it("gives standing R priority over B and Run priority over standing R",()=>{
    const s=setup();s.pads[0].setInput("r",true);s.pads[0].setInput("b",true);s.match.update();
    expect(s.players[0].state).toBe(76);expect(s.combat.guard.age(s.players[0])).toBe(0);
    const r=setup([{x:0,z:0},{x:180,z:180}]);
    r.pads[0].setInput("r",true);r.pads[0].setInput("right",true);r.pads[0].setInput("cDown",true);r.match.update();
    expect(r.players[0].state).toBe(3);
  });

  it.each([[false,false,192],[false,true,194],[true,false,196],[true,true,198]] as const)("selects running slots (D-pad %s, A %s → %i) with provisional flag 0x8",(dpad,a,slot)=>{
    const s=setup([{x:0,z:0},{x:0,z:180}]);
    if(dpad)s.pads[0].setInput("up",true);
    s.pads[0].setInput("cDown",true);s.match.update();
    s.pads[0].setInput("b",true);if(a)s.pads[0].setInput("a",true);s.match.update();
    expect(s.players[0].state).toBe(7);expect(s.combat.strikes.instance(s.players[0])).toMatchObject({flags:0x8,move:{slot}});
    expect(s.players[0].frame).toBe(1);
  });

  it("does not allow the ordinary running-strike chooser to override a forced run",()=>{
    const s=setup([{x:0,z:0},{x:0,z:180}]);s.motion.startRun(s.players[0],s.match);s.players[0].body!.run.bits|=0x20;
    s.pads[0].setInput("b",true);s.match.update();expect(s.players[0].state).toBe(3);
  });

  it("restarts a blocking guard on runner collision and awards Spirit only after the new four-update block",()=>{
    const s=setup([{x:0,z:0},{x:0,z:80}]),[runner,guard]=s.players;
    s.pads[1].setInput("r",true);s.combat.guard.start(guard,s.match);s.combat.guard.block(guard,s.match);
    s.match.update();s.match.update();expect(guard.frame).toBe(2);
    runner.body!.position.z=2;s.motion.startRun(runner,s.match);s.match.update();
    expect([runner.state,guard.state]).toEqual([5,77]);expect(guard.frame).toBe(1);expect(s.spirit).not.toHaveBeenCalled();
    for(let i=0;i<3;i++)s.match.update();expect(guard.state).toBe(76);expect(s.spirit).toHaveBeenCalledExactlyOnceWith(guard,1,s.match);
  });

  it("applies a single divisor-2 body push on the first pending attack update",()=>{
    const s=setup([{x:0,z:0},{x:0,z:60}]);s.pads[0].setInput("b",true);s.match.update();
    expect(s.players[0].body!.position.z).toBe(-3);
    expect(s.players[0].input.sampleCount).toBe(1);expect(s.combat.strikes.isPending(s.players[0])).toBe(true);
  });
});
