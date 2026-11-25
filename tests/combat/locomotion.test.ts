/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/locomotion.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it } from "vitest";
import { VirtualPad } from "../../src/game/VirtualController";
import { Match } from "../../src/game/combat/Match";
import { Locomotion, speedLevel, walkingSpeed } from "../../src/game/combat/locomotion";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { heading } from "../../src/game/combat/geometry";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { FixedTick } from "../../src/game/combat/fixedTick";
import { CombatTimers } from "../../src/game/combat/combatTimers";

// Constant numeric pose isolates code motion from the separately tested real GLB decoder.
const clips: ClipLibrary = { get(file): AnimationClip {
  const length = file === 11795 || file === 11796 ? 47 : file === 11860 ? 45 : file === 11953 ? 5 : file === 11954 ? 13 : file === 12519 ? 1 : 18;
  return { file, id: String(file), length, playedHalfFrames: length, endCode: 1,
    endTurn: file === 11795 ? 90 : file === 11796 ? -90 : 0, // engine yaw (CSV −90/+90 converted by engineYaw)
    frames: Array.from({ length: length+1 }, () => Array.from({ length: 19 }, () => ({ x: 0, y: 88, z: 0 }))) };
} };

function setup(positions = [{ x: 0, z: 0 }, { x: 150, z: 0 }], speed: 1|2|3 = 2) {
  const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips });
  const match = new Match({ seed: 42n, states: motion.states });
  const pads = positions.map(() => new VirtualPad());
  const players = positions.map((position, index) => match.addWrestler({ state: 1, source: pads[index], body: { position: { ...position, y: 90 }, yaw: 0, speed, movementStyle: 0 } }));
  motion.initializeFocus(match);
  return { motion, match, pads, players };
}
function body(w: Wrestler) { return w.body!; }

describe("locomotion tables (MOVEMENT §§3–4)", () => {
  it("loads all four speed levels without metric conversion or acceleration", () => {
    expect(movementData.toward).toEqual([4.5,5.25,6,6.75]);
    expect(movementData.away).toEqual([3.4,3.7,4,4.3]);
    expect(movementData.run).toEqual([9,10.5,12,13.5]);
    expect([movementData.reboundIn,movementData.reboundOut,movementData.ropeStartTurn,movementData.runnerCollisionDistance]).toEqual([5,13,6,120]);
  });

  it("uses the leg thresholds 10/30 and treats Special! as leg 50", () => {
    for (const [speed, expected] of [[1,[0,1,1,1]], [2,[0,1,1,2]], [3,[1,2,2,3]]] as const) {
      expect([9,10,29,30].map(leg => speedLevel(speed,leg,false))).toEqual(expected);
      expect(speedLevel(speed,0,true)).toBe(speed);
    }
  });

  it("uses away speed for a zero-gap axis and direction² weighting", () => {
    expect(walkingSpeed({ x: 1, z: 0 }, { x: 0, z: 100 },6.75,4.3)).toBe(4.3);
    expect(walkingSpeed({ x: .6, z: .8 }, { x: 100, z: -100 },6,4)).toBeCloseTo(.36*6+.64*4);
  });
});

describe("standing, walking and focus", () => {
  it("resets consecutive knockdowns at the start of state 1 even when that input starts a run", () => {
    const timers = new CombatTimers(() => ({health:255,spirit:50,special:false}));
    const motion = new Locomotion({data:movementData,geometry:ringGeometry,clips,standingUpdate:w=>timers.standingUpdate(w)});
    const match = new Match({seed:42n,states:motion.states}),pad = new VirtualPad();
    const w = match.addWrestler({state:1,source:pad,regions:{timers:timers.region},
      body:{position:{x:0,y:90,z:0},yaw:0,speed:2,movementStyle:0}});
    timers.recordKnockdown(w);timers.recordKnockdown(w);
    pad.setInput("right",true);pad.setInput("cDown",true);match.update();
    expect(w.state).toBe(3);expect(timers.snapshot(w).knockdowns).toBe(0);
  });
  it("moves at full speed on the first input, stops on release, and turns at most 30°", () => {
    const { match, pads, players } = setup();
    pads[0].setInput("right",true); match.update();
    expect(body(players[0]).position.x).toBe(6); expect(body(players[0]).yaw).toBe(30);
    pads[0].setInput("right",false); match.update();
    expect(body(players[0]).position.x).toBe(6); expect(body(players[0]).yaw).toBe(60);
    pads[0].setInput("left",true); match.update(); expect(body(players[0]).position.x).toBe(2);
  });

  it("cycles nearest to farthest, breaks ties by index, and changes focus before moving", () => {
    const { match, pads, players } = setup([{ x:0,z:0 }, { x:100,z:0 }, { x:-100,z:0 }, { x:0,z:170 }]);
    expect(body(players[0]).focus).toBe(players[1]);
    pads[0].setInput("cRight",true); pads[0].setInput("right",true); match.update();
    expect(body(players[0]).focus).toBe(players[2]); expect(body(players[0]).position.x).toBe(4);
    expect(players[0].state).toBe(1); expect(body(players[0]).yaw).toBe(-30);
    body(players[2]).available = false; pads[0].clear(); match.update();
    expect(body(players[0]).focus).toBe(players[1]);
  });

  it("walks a straight line to the reachable corner and cannot walk through ropes", () => {
    const { match, pads, players } = setup([{ x:-100,z:0 }]);
    pads[0].setInput("up",true); pads[0].setInput("right",true);
    const direction = { x:300/Math.hypot(300,200), z:200/Math.hypot(300,200) };
    for (let i=0;i<100;i++) {
      match.update();
      expect((body(players[0]).position.x+100)*direction.z).toBeCloseTo(body(players[0]).position.z*direction.x,8);
    }
    expect(body(players[0]).position.x).toBeCloseTo(200); expect(body(players[0]).position.z).toBeCloseTo(200);
    expect(players[0].state).toBe(1);
    pads[0].setInput("right",false); for (let i=0;i<10;i++) match.update();
    expect(body(players[0]).position.z).toBeCloseTo(200); expect(body(players[0]).loc.touched).toContain(0);
  });

  it("uses explicit 47-update left/right turns and the one-update state 48 stand-in", () => {
    const { motion, match, players } = setup([{ x:0,z:0 }]);
    motion.turn(players[0],match,-1);
    for (let i=0;i<46;i++) match.update(); expect(players[0].state).toBe(2);
    match.update(); expect(players[0].state).toBe(1); expect(body(players[0]).yaw).toBe(-90);
    match.setState(players[0],48); match.update(); expect(players[0].state).toBe(1);
  });
});

describe("voluntary runs, rebounds and collisions", () => {
  it("starts at constant speed, persists after release and stops on a fresh press without steering", () => {
    const { match, pads, players } = setup([{ x:0,z:0 }]);
    pads[0].setInput("right",true); pads[0].setInput("cDown",true); match.update();
    expect([players[0].state,body(players[0]).position.x,body(players[0]).yaw]).toEqual([3,12,90]);
    pads[0].clear(); match.update(); expect(body(players[0]).position.x).toBe(24);
    pads[0].setInput("up",true); match.update(); expect(players[0].state).toBe(1); expect(body(players[0]).position.x).toBe(24);
  });

  it("requires a new Run press to restart while a held direction can still walk", () => {
    const { match, pads, players } = setup([{ x:0,z:0 }]);
    pads[0].setInput("right",true); pads[0].setInput("cDown",true); match.update();
    pads[0].setInput("up",true); match.update(); expect(players[0].state).toBe(1);
    match.update(); expect(players[0].state).toBe(1);
    pads[0].setInput("cDown",false); match.update(); pads[0].setInput("cDown",true); match.update(); expect(players[0].state).toBe(3);
  });

  it("aims no-D-pad runs at the focus once and diagonal runs at the reachable corner", () => {
    const focused = setup([{ x:0,z:0 }, { x:150,z:100 }]);
    focused.pads[0].setInput("cDown",true); focused.match.update();
    expect(body(focused.players[0]).run.bits).toBe(4);
    expect(body(focused.players[0]).run.direction.x).toBeCloseTo(150/Math.hypot(150,100));
    const diagonal = setup([{ x:-100,z:0 }]);
    diagonal.pads[0].setInput("up",true); diagonal.pads[0].setInput("right",true); diagonal.pads[0].setInput("cDown",true);
    diagonal.match.update(); const b=body(diagonal.players[0]);
    expect(b.run.bits).toBe(10); expect(b.run.corner).toBe(0); expect(b.run.direction.x).toBeCloseTo(300/Math.hypot(300,200));
    for (let i=0;i<35;i++) diagonal.match.update();
    expect(diagonal.players[0].state).toBe(1); expect(b.position).toEqual({ x:200,y:90,z:200 }); expect(b.run.ropes).toBe(0);
  });

  it("uses 5 stationary in-updates, 13 full-speed out-updates and a perpendicular rebound", () => {
    const { match, pads, players } = setup([{ x:0,z:190 }]); const w=players[0], b=body(w);
    pads[0].setInput("up",true); pads[0].setInput("cDown",true); match.update();
    expect([w.state,w.step,b.position.z,b.run.ropes]).toEqual([4,0,200,1]);
    pads[0].clear(); for (let i=0;i<4;i++) match.update(); expect([w.state,w.step,b.position.z]).toEqual([4,0,200]);
    match.update(); expect([w.state,w.step,b.position.z]).toEqual([4,1,200]);
    expect(b.run.bits).toBe(3); expect(b.run.direction.z).toBeCloseTo(-1);
    for (let i=0;i<12;i++) match.update(); expect([w.state,w.step]).toEqual([4,1]);
    match.update(); expect(w.state).toBe(3); expect(b.position.z).toBeCloseTo(200-13*12); expect(b.yaw).toBeCloseTo(180);
  });

  it("turns for 6 updates when starting against a rope", () => {
    const { match, pads, players } = setup([{ x:0,z:200 }]); body(players[0]).yaw=180;
    pads[0].setInput("up",true); pads[0].setInput("cDown",true); match.update();
    expect([players[0].state,players[0].step]).toEqual([4,5]);
    for (let i=0;i<5;i++) match.update(); expect([players[0].state,players[0].step]).toEqual([4,0]);
    expect(body(players[0]).yaw).toBeCloseTo(0);
  });

  it("sets both runners to 5 atomically at the 120-unit/60° gate and recovers in 45 updates", () => {
    const { motion, match, players } = setup([{ x:-80,z:0 },{ x:80,z:0 }]);
    motion.startRun(players[0],match); motion.startRun(players[1],match);
    match.update(); expect(players.map(w=>w.state)).toEqual([3,3]);
    match.update(); expect(players.map(w=>w.state)).toEqual([5,5]); expect(match.engagements).toHaveLength(0);
    for (let i=0;i<44;i++) match.update(); expect(players.map(w=>w.state)).toEqual([5,5]);
    match.update(); expect(players.map(w=>w.state)).toEqual([1,1]);
  });

  it("includes 120 units and 60° exactly but excludes either boundary's outside value", () => {
    for (const [gap,angle,collision] of [[120,60,true],[120.001,60,false],[120,59.999,false]] as const) {
      const { match,players }=setup([{ x:0,z:-12 },{ x:0,z:gap }]);
      for (const [index,w] of players.entries()) {
        body(w).run.direction=heading(index ? angle : 0); body(w).run.startedAt=0;
        match.setState(w,3);
      }
      match.update(); expect(players.map(w=>w.state)).toEqual(collision ? [5,5] : [3,3]);
    }
  });

  it("stops a runner on a standing body, and body push never moves it through a rope", () => {
    const { match, pads, players } = setup([{ x:0,z:0 },{ x:75,z:0 }]);
    pads[0].setInput("right",true); pads[0].setInput("cDown",true); match.update();
    expect(players[0].state).toBe(1); expect(players[1].state).toBe(1);
    const overlap = setup([{ x:200,z:0 },{ x:190,z:0 }]);
    overlap.match.update(); expect(body(overlap.players[0]).position.x).toBeLessThanOrEqual(200);
  });

  it("pushes an engaged pair out of a wall as a unit, by the larger correction (UNVERIFIED, drag packet decision 4)", () => {
    const { motion, match, players } = setup([{ x:240,z:0 },{ x:100,z:0 }]);
    for (const id of [85, 86]) motion.states.define({ id, name: `paired ${id}`, parent: "Engaged.Move", paired: true, update: () => {} });
    match.pair("move", players[0], 85, players[1], 86);
    const rope = ringGeometry.walls.find(wall => wall.normal.x < 0 && Boolean(wall.location & 1))!;
    // The fixture pose is a point, so a paired member's sphere has radius 0: 10 units past the +x rope.
    motion.physics(players[0], match);
    expect([body(players[0]).position.x, body(players[1]).position.x]).toEqual([230, 90]);
    expect(body(players[0]).loc.touched).toEqual([rope.id]);
    expect(body(players[1]).loc.touched).toEqual([]);
    // Both past the rope: the deeper member's correction (20) moves both, and both record the contact.
    body(players[0]).position.x = 240; body(players[1]).position.x = 250;
    motion.physics(players[1], match);
    expect([body(players[0]).position.x, body(players[1]).position.x]).toEqual([220, 230]);
    expect(body(players[0]).loc.touched).toContain(rope.id);
    expect(body(players[1]).loc.touched).toEqual([rope.id]);
    // Released, each wrestler is pushed alone again.
    match.release(match.engagements[0], 1, 1);
    body(players[0]).position.x = 300; body(players[1]).position.x = 100;
    motion.physics(players[0], match);
    expect(body(players[0]).position.x).toBeLessThanOrEqual(230);
    expect(body(players[1]).position.x).toBe(100);
  });

  it("keeps an oblique rebound perpendicular and clears the documented run bits", () => {
    const { match, pads, players } = setup([{ x:0,z:190 },{ x:150,z:-150 }]); const b=body(players[0]);
    b.run.direction=heading(30); b.run.corner=null; b.run.bits=4|0x20|0x80; b.run.startedAt=0; b.run.reboundSide=0;
    match.setState(players[0],3); match.update(); expect(players[0].state).toBe(4);
    pads[0].clear(); for (let i=0;i<5;i++) match.update();
    expect(b.run.direction.x).toBeCloseTo(0); expect(b.run.direction.z).toBeCloseTo(-1); expect(b.run.bits).toBe(3);
  });

  it("produces identical movement and input histories at 30, 60 and 144 render FPS", () => {
    function run(fps:number) {
      const { match,pads,players }=setup([{ x:0,z:0 }]);
      const clock=new FixedTick(() => {
        pads[0].setInput("right",match.tick===0);
        pads[0].setInput("cDown",match.tick===0 || match.tick===45);
        pads[0].setInput("up",match.tick===30);
        match.update();
      });
      for (let i=0;i<fps*3;i++) clock.advance(1000/fps);
      const w=players[0],b=body(w);
      return { tick:match.tick,state:w.state,step:w.step,frame:w.frame,position:b.position,yaw:b.yaw,bits:b.run.bits,ropes:b.run.ropes,samples:w.input.sampleCount };
    }
    expect(run(30)).toEqual(run(60)); expect(run(30)).toEqual(run(144));
  });
});
