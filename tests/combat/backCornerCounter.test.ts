import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { ringGeometry } from "../../src/data/combat/movement";
import { COMBAT_MODEL_ROOT_SCALE } from "../../src/data/combat/skeleton";
import { chainedLinkPlacement } from "../../src/data/combat/pairedHandoffs";
import { loadStrikeClips, type StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import { AnimationPlayer } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { BODY_RADIUS } from "../../src/game/combat/collision";
import { grabContacts } from "../../src/game/combat/frontLockup";
import { angleDifference, bearing, distance, rotate } from "../../src/game/combat/geometry";
import type { Vec3 } from "../../src/game/combat/geometry";
import type { ContactHold, HoldBits } from "../../src/game/combat/grapples";
import { LOCATION } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { GIANT_WEIGHT_CLASS } from "../../src/game/combat/reversalRules";
import { stunDuration } from "../../src/game/combat/timerRules";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad, type VirtualInput } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 4);
const origin = { x: 0, y: 90, z: 0 };
const headings = [0, 90, 180, 275];
const contact: ContactHold = { back: false, turnbuckle: false, attackerOnApron: false, defenderOnApron: false };
const hold: HoldBits = { ...contact, strong: false, specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false };
const bytes = async (path: string) => {
  const data = await readFile(new URL(`../../${path}`, import.meta.url));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};

let clips: StrikeClipLibrary;
let radii: readonly number[];
beforeAll(async () => {
  [clips, radii] = await Promise.all([
    loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: COMBAT_MODEL_ROOT_SCALE }, bytes),
  ]);
});

function setup({ actorId = 0, targetId = 1, heading = 0, separation = 145, giant = false, reversedIndices = false,
  load = clips.load }: { actorId?: number; targetId?: number; heading?: number; separation?: number; giant?: boolean;
    reversedIndices?: boolean; load?: StrikeClipLibrary["load"] } = {}) {
  const requests = vi.fn(load);
  const preview = new StrikePreview(clips, () => radii, file => {
    const placement = clipDefinition(file).placement;
    if (!placement) throw new Error(`Missing catalog placement ${file}`);
    return placement;
  }, requests);
  const match = new Match({ seed: 7n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const add = (index: number) => {
    const profile = roster[index === 0 ? actorId : targetId];
    return match.addWrestler({ ...profile,
      profile: index === 1 && giant ? { ...profile.profile, weightClass: GIANT_WEIGHT_CLASS } : profile.profile,
      state: 1, source: pads[index], regions: preview.regions,
      body: { position: rotate({ ...origin, z: index * separation }, heading), yaw: heading, speed: 2, movementStyle: 0 },
    });
  };
  const order = (reversedIndices ? [1,0] : [0,1]).map(add);
  const [actor, target] = reversedIndices ? [order[1],order[0]] : order;
  preview.motion.initializeFocus(match);
  const tick = (updates = 1) => { for (let i = 0; i < updates; i++) match.update(); };
  const tap = (index: number, ...keys: VirtualInput[]) => {
    for (const key of keys) {
      pads[index].setInput(key, true);
      pads[index].setInput(key, false);
    }
    tick();
  };
  const enter = (bits: Partial<HoldBits> = {}) => {
    const pair = preview.grapples.prepareLockup(actor,target,{...hold,...bits},match)!();
    tick(6);
    return pair;
  };
  return { preview, match, pads, actor, target, requests, tick, tap, enter };
}

type Harness = ReturnType<typeof setup>;
const file = (w: Wrestler) => w.body!.animation!.clip.file;
function assertPair(h: Harness, states: readonly number[], files: readonly number[]) {
  expect([h.actor.state,h.target.state]).toEqual(states);
  expect([file(h.actor),file(h.target)]).toEqual(files);
}
function assertPlacement(actor: Wrestler, target: Wrestler, x: number, z: number, yaw: number, extractTravel = false) {
  const a = actor.body!, b = target.body!;
  const offset = rotate({ x, y: 0, z },a.yaw);
  const travel = (body: typeof a) => {
    if(!extractTravel)return {x:0,z:0};
    const first=body.animation!.sample(0)[0], current=body.animation!.joints[0];
    return rotate({x:current.x-first.x,y:0,z:current.z-first.z},body.yaw);
  };
  const from = travel(a), to = travel(b);
  expect(b.position.x-a.position.x-to.x+from.x).toBeCloseTo(offset.x,6);
  expect(b.position.z-a.position.z-to.z+from.z).toBeCloseTo(offset.z,6);
  expect(angleDifference(b.yaw,a.yaw+yaw)).toBeCloseTo(0,6);
}
function until(h: Harness, ready: () => boolean, limit: number) {
  for (let i=0; i<limit && !ready(); i++) h.tick();
  expect(ready(), `tick ${h.match.tick}, states ${h.actor.state}/${h.target.state}, files ${file(h.actor)}/${file(h.target)}`).toBe(true);
}
async function pick(h: Harness, key: "a" | "b", ...options: VirtualInput[]) {
  h.tap(0,key,...options);
  expect(h.preview.loadingMove).toBe(true);
  await vi.waitFor(() => expect(h.preview.loadingMove).toBe(false));
  h.tick();
}

function assertRelease(h: Harness, backFiles: number[]) {
  const [actorBody,targetBody] = [h.actor.body!,h.target.body!];
  const beforeTurn = targetBody.yaw;
  h.tap(0,"r");
  assertPair(h,[81,82],backFiles);
  const remaining = Math.max(...[actorBody,targetBody].map(body => body.animation!.clip.length-body.animation!.frame));
  h.tick(remaining-1);
  const prior = targetBody.joints;
  const actorYaw = actorBody.yaw;
  h.tick();
  assertPair(h,[48,48],[12519,12519]);
  expect(targetBody.yaw).toBeCloseTo(beforeTurn+180,8);
  expect(actorBody.yaw).toBeCloseTo(actorYaw,8);
  const poseChange = Math.max(...targetBody.joints.map((joint,i) =>
    Math.hypot(joint.x-prior[i].x,joint.y-prior[i].y,joint.z-prior[i].z)));
  expect(poseChange).toBeLessThan(backFiles[0]===11911?3.3:4.1);
  h.tick();
  expect([h.actor.state,h.target.state]).toEqual([1,1]);
  expect(targetBody.yaw).toBeCloseTo(beforeTurn+180,8);
  expect(actorBody.yaw).toBeCloseTo(actorYaw,8);
  expect(h.match.engagements).toHaveLength(0);
}

function stageCorner(h: Harness, state: 23 | 24, code: 7 | 8, corner = 0, separation = 142) {
  const { actor, target, match } = h;
  const point = ringGeometry.corners[corner];
  Object.assign(target.body!.position,state===23?{x:point.x,y:90,z:0}:{...point,y:90});
  h.preview.condition.set(target,{health:100});
  target.setEndPosture(code);
  match.setState(target,state);
  const loop = state === 23 ? 12148 : code === 7 ? 12056 : 12057;
  until(h,()=>file(target)===loop,40);
  const yaw = target.body!.yaw - (code === 8 ? 0 : 180);
  const offset = rotate({x:0,y:0,z:separation},yaw);
  const anchor = {...target.body!.position};
  Object.assign(actor.body!.position,{x:anchor.x-offset.x,y:90,z:anchor.z-offset.z});
  actor.body!.yaw = yaw;
  actor.body!.previousPosition = {...actor.body!.position};
  return {anchor,yaw:target.body!.yaw};
}

function keepRearFacing(h: Harness) {
  const body = h.target.body!;
  const ahead = rotate({x:0,y:0,z:60},body.yaw);
  const focus = h.match.addWrestler({state:0,body:{
    position:{x:body.position.x+ahead.x,y:90,z:body.position.z+ahead.z},
    yaw:body.yaw,speed:2,movementStyle:0,
  }});
  focus.body!.loc.bits=LOCATION.TURNBUCKLE;
  focus.body!.animation=new AnimationPlayer(clips.get(11737),true,false);
  body.focus=focus;
}

describe.each([
  { label: "front", back: false, position: null, loop: [11905,11906], whip: [11981,11982], cornerHang: true },
  { label: "back", back: true, position: null, loop: [11909,11910], whip: null, cornerHang: false },
  { label: "front corner", back: false, position: [24,7], loop: [11913,11914], whip: [11991,11992], cornerHang: false },
  { label: "rope lean", back: false, position: [23,7], loop: [11913,11914], whip: [11991,11992], cornerHang: false },
  { label: "back corner", back: true, position: [24,8], loop: [11917,11918], whip: null, cornerHang: false },
] as const)("BH-D2 $label lock-up options", ({back, position, loop, whip, cornerHang}) => {
  it.each(["cDown","l","cUp","cRight"] as const)("picks %s only when its route exists", key => {
    const h = setup();
    if (position) {
      stageCorner(h,position[0],position[1]);
      h.tap(0,"a");
      until(h,()=>h.actor.state===81,13);
      h.tick(6);
    } else {
      h.enter({back});
    }
    const pair = h.actor.engagement!;
    expect(pair.hold).toMatchObject({back,turnbuckle:position!==null});
    expect(pair.corner).toBe(position?.[0]===24 ? 0 : null);
    assertPair(h,[81,82],loop);
    expect(pair.pickTimer).toBe(150);

    h.tap(0,key);

    if (key === "cDown" && whip) {
      assertPair(h,[11,12],whip);
    } else if (key === "cRight" && position === null && !back) {
      expect(h.preview.loadingMove).toBe(true);
    } else if (key === "l" && cornerHang) {
      assertPair(h,[62,63],[12074,12075]);
    } else {
      assertPair(h,[81,82],loop);
      expect(h.actor.engagement).toBe(pair);
      expect(pair.pickTimer).toBe(149);
    }
    expect(h.preview.handoff).toBeNull();
    expect(h.preview.namedGap()).toBeNull();
  });
});

it.each([
  ["front","cUp","a",1], ["back","cRight","b",75], ["back","cDown","a",73],
] as const)("BH-D2 %s lock-up skips %s and picks %s", async (hold,option,button,slot) => {
  const h = setup();
  const pair = h.enter({back:hold==="back"});
  await pick(h,button,option);
  expect([h.actor.state,h.target.state]).toEqual([85,86]);
  expect(pair.move?.move.slot).toBe(slot);
  expect(h.preview.handoff).toBeNull();
  expect(h.preview.namedGap()).toBeNull();
});

describe("Package I rear lock-up", () => {
  it.each(headings)("uses the real grab, six-update positioning and re-based release at heading %i", heading => {
    const h = setup({ heading });
    keepRearFacing(h);
    h.tap(0,"a");
    h.tick(12);
    assertPair(h,[81,82],[11909,11910]);
    expect(h.actor.engagement?.hold).toMatchObject({ back: true, turnbuckle: false });
    for (let frame=1; frame<=6; frame++) {
      h.tick();
      expect([h.actor.frame,h.target.frame]).toEqual([frame,frame]);
      expect(h.actor.engagement?.pickTimer).toBe(150);
    }
    assertPlacement(h.actor,h.target,0,70,0);
    assertRelease(h,[11911,11912]);
  });

  it.each([
    [73,false,"a",false], [74,false,"a",true], [75,false,"b",false], [76,false,"b",true],
    [77,true,"a",false], [78,true,"a",true], [79,true,"b",false], [80,true,"b",true], [81,true,"a",false],
  ] as const)("selects rear slot %i with its approved placement", async (slot,strong,key,direction) => {
    const h = setup({ heading: headings[(slot-73)%4] });
    const special = slot === 81;
    const pair = h.enter({back:true,strong,specialAtGrab:special,specialRequested:special});
    if (direction) h.pads[0].setInput("up",true);
    await pick(h,key);
    expect(pair.move?.move.slot).toBe(slot);
    assertPlacement(h.actor,h.target,0,39,0,true);
    expect(h.preview.handoff).toBeNull();
  });

  it.each([[false,1,84], [true,1,85], [true,0,85], [false,1,162]] as const)(
    "selects and preflights the defender's immediate counter (strong %s, defender %i, slot %i)", async (strong,targetId,slot) => {
      const h = setup({ actorId: targetId === 0 ? 1 : 0, targetId, giant: slot === 162 });
      const pair = h.enter({back:true,strong});
      pair.reversal.reversed = true;
      const selected = availableAttack(h.target.moveset!,slot,combatCatalog)!;
      await pick(h,"a");
      expect(h.requests.mock.calls.flatMap(call => call[0])).toEqual([selected.master.actorFile,selected.master.receiverFile]);
      assertPair(h,[86,85],[selected.master.receiverFile,selected.master.actorFile]);
      expect(pair.move).toMatchObject({ owner: h.target, actor: h.target, receiver: h.actor });
      if (strong && targetId === 0) {
        until(h,()=>h.target.state===81,40);
        expect(h.target.engagement).toBe(pair);
        expect(pair.move).toBeNull();
        expect(pair.hold.turnbuckle).toBe(false);
        expect([file(h.target),file(h.actor)]).toEqual(pair.hold.back?[11909,11910]:[11905,11906]);
        h.tick(6);
        expect(h.target.frame).toBe(6);
      }
    });

  it("substitutes giant-only 161 before starting playback", async () => {
    const h = setup({ giant: true });
    const pair = h.enter({back:true});
    pair.reversal.reversed = false;
    await pick(h,"a");
    expect(pair.move?.move.slot).toBe(161);
    assertPair(h,[85,86],[17162,17163]);
    assertPlacement(h.actor,h.target,0,39,0,true);
  });

  it("ignores rear options and L while the pick timer counts down", () => {
    for (const key of ["cDown","cUp"] as const) {
      const h = setup();
      const pair = h.enter({back:true});
      h.tap(0,"l");
      expect(pair.pickTimer).toBe(149);
      expect(h.preview.handoff).toBeNull();
      h.tap(0,key);
      expect(pair.pickTimer).toBe(148);
      expect(h.preview.handoff).toBeNull();
      expect(h.preview.namedGap()).toBeNull();
      assertPair(h,[81,82],[11909,11910]);
    }
  });
});

describe("Package I corner lock-ups", () => {
  it.each([[24,7,0], [23,7,1], [24,8,2], [24,8,3]] as const)(
    "grabs positional state %i code %i at anchor %i and cancels its timer", (state,code,corner) => {
      const h = setup();
      const {anchor,yaw} = stageCorner(h,state,code,corner);
      expect(h.preview.timers.snapshot(h.target).stun).toBeGreaterThan(0);
      h.tap(0,"a");
      until(h,()=>h.actor.state===81,13);
      const loop = code === 8 ? [11917,11918] : [11913,11914];
      assertPair(h,[81,82],loop);
      expect(h.actor.engagement?.hold).toMatchObject({ turnbuckle: true, back: code===8 });
      const pair = h.actor.engagement!;
      expect(h.preview.timers.snapshot(h.target).stun).toBe(0);
      for (let frame=1; frame<=6; frame++) {
        h.tick();
        expect(h.target.body!.position).toEqual(anchor);
        expect(h.target.body!.yaw).toBe(yaw);
        expect([h.actor.frame,h.target.frame]).toEqual([frame,frame]);
        expect(pair.pickTimer).toBe(150);
      }
      assertPlacement(h.actor,h.target,0,code===8?38:70,code===8?0:180);
      expect([h.actor.body!.loc.bits,h.target.body!.loc.bits]).toEqual([LOCATION.RING,LOCATION.RING]);
      const actorEnd={...h.actor.body!.position};
      h.pads[0].setInput("up",true);
      h.tick(10);
      h.pads[0].setInput("up",false);
      expect(pair.pickTimer).toBe(140);
      expect(h.actor.body!.position).toEqual(actorEnd);
      expect(h.target.body!.position).toEqual(anchor);
      h.tick();
      if (code===8) assertRelease(h,[11919,11920]);
      else {
        const actorYaw = h.actor.body!.yaw, targetYaw = h.target.body!.yaw;
        h.tap(0,"r");
        assertPair(h,[48,48],[12519,12519]);
        expect(h.preview.handoff).toBeNull();
        expect(h.match.engagements).toHaveLength(0);
        expect([h.actor.body!.yaw, h.target.body!.yaw]).toEqual([actorYaw, targetYaw]);
        h.tick();
        expect([h.actor.state, h.target.state]).toEqual([1, 1]);
      }
    });

  it("rejects perched targets for a lock-up", () => {
    const perched = setup({ separation: 30 });
    perched.target.body!.loc.bits = LOCATION.TURNBUCKLE;
    expect(grabContacts(perched.actor,[perched.target])).toEqual([]);
  });

  it.each(headings)("uses the same front and back corner move placement at heading %i", async heading => {
    const front = setup({ actorId:1, targetId:0, heading });
    front.target.body!.yaw += 180;
    const frontPair=front.enter({turnbuckle:true,strong:true});
    await pick(front,"b");
    assertPair(front,[85,86],[15558,15559]);
    expect(frontPair.move?.move.slot).toBe(123);
    assertPlacement(front.actor,front.target,0,70,180);
    for (const key of ["a","b"] as const) {
      const back = setup({heading});
      const backPair=back.enter({turnbuckle:true,back:true});
      await pick(back,key);
      expect(backPair.move?.move.slot).toBe(key==="a"?130:132);
      assertPair(back,[85,86],[15706,15707]);
      assertPlacement(back.actor,back.target,0,38,0);
    }
  });

  it("plays the style-0 front flurry swap on t9", async () => {
    const h = setup();
    h.target.body!.yaw = 180;
    const pair = h.enter({turnbuckle:true});
    pair.reversal.reversed = true;
    await pick(h,"a");
    assertPair(h,[85,86],[15572,15573]);
    expect(pair.reversal.frontPending).toBe(true);
    h.tick();
    assertPair(h,[86,85],[15463,15462]);
    expect(pair.move).toMatchObject({owner:h.actor,actor:h.target,receiver:h.actor,move:{slot:111}});
    expect(pair.reversal).toMatchObject({frontPending:false,swapDone:true});
    assertPlacement(h.target,h.actor,1,76,-175,true);
  });

  it.each([[0,"a",131], [1,"b",133]] as const)(
    "preflights the corner-back swap and slot 85 from roster %i", async (targetId,key,slot) => {
      const h = setup({actorId:targetId===0?1:0,targetId});
      stageCorner(h,24,8);
      const pair = h.enter({turnbuckle:true,back:true});
      pair.reversal.reversed = true;
      await pick(h,key);
      assertPair(h,[85,86],[15706,15707]);
      const chain = availableAttack(h.target.moveset!,85,combatCatalog)!;
      expect(h.requests.mock.calls.flatMap(call=>call[0])).toEqual([
        15706,15707,15700,15701,chain.master.actorFile,chain.master.receiverFile,
      ]);
      h.tick();
      assertPair(h,[86,85],[15701,15700]);
      expect(pair.move).toMatchObject({owner:h.actor,actor:h.target,move:{slot}});
      until(h,()=>pair.move?.move.slot===85,30);
      assertPair(h,[86,85],[chain.master.receiverFile,chain.master.actorFile]);
      expect(pair.move).toMatchObject({owner:h.target,actor:h.target});
      // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D5. The swapped record-708 reversal uses its fitted link-85 placement.
      expect(pair.hold.swapped).toBe(true);
      const fitted=chainedLinkPlacement(708,85,chain.master.id)!;
      expect(fitted).toBeDefined();
      assertPlacement(h.target,h.actor,fitted.translation.x,fitted.translation.z,fitted.yaw,true);
      if (targetId===0) {
        until(h,()=>h.target.state===81,40);
        expect(h.match.engagements).toEqual([pair]);
        expect(pair.hold.turnbuckle).toBe(false);
        expect(pair.move).toBeNull();
        expect(h.preview.handoff).toBeNull();
      }
    });

  it("preflights the complete swap and reports a chain clip failure before either move starts",async()=>{
    const h=setup({load:async files=>{
      if(files.includes(14768))throw new Error("Unavailable chain receiver");
      await clips.load(files);
    },actorId:1,targetId:0});
    const pair=h.enter({turnbuckle:true,back:true});
    pair.reversal.reversed=true;
    await pick(h,"a");
    expect(h.preview.handoffReason).toBe("Missing lock-up continuation");
    assertPair(h,[81,82],[11917,11918]);
    expect(pair.move).toBeNull();
    expect(h.preview.pairedEffects).toBe(0);
  });

  it.each([
    [123,false,false,"b"], [128,false,true,"a"], [134,true,false,"a"], [136,true,false,"b"], [138,true,true,"a"],
  ] as const)("requires a corner anchor for elevated slot %i", async (slot,back,special,key) => {
    const h = setup();
    h.target.body!.yaw += back?0:180;
    const pair = h.enter({turnbuckle:true,back,strong:true,specialAtGrab:special,specialRequested:special});
    h.tap(0,key);
    expect(h.preview.handoffReason).toBe("Missing lock-up move");
    expect(h.requests).not.toHaveBeenCalled();
    expect(pair.move).toBeNull();
    expect(h.preview.pairedEffects).toBe(0);

    const anchored = setup();
    stageCorner(anchored, 24, back ? 8 : 7);
    const anchoredPair = anchored.enter({turnbuckle:true,back,strong:true,specialAtGrab:special,specialRequested:special});
    await pick(anchored,key);
    until(anchored,()=>anchoredPair.move?.move.slot===slot,120);
    expect(anchored.preview.handoffReason).toBeNull();
  });
});

describe("Package I standing grab counter", () => {
  it.each(headings)("places and re-bases the turning counter at heading %i, then exits to 48/51", heading => {
    for (const separation of [55,87]) {
      const h = setup({heading,separation});
      h.target.body!.yaw += 155;
      h.tap(1,"l");
      expect(h.target.state).toBe(107);
      const from=h.target.body!.pelvis;
      const to=h.actor.body!.pelvis;
      const facing=bearing({x:to.x-from.x,z:to.z-from.z});
      const expected=Math.max(62,distance(from,to)-3);
      const start=h.preview.reversals.grabResponse(h.actor,{target:h.target,hold:contact},h.match);
      expect(start).toBeTypeOf("function");
      if (start) start();
      assertPair(h,[109,108],[11859,11858]);
      expect(h.target.body!.yaw).toBeCloseTo(facing,8);
      assertPlacement(h.target,h.actor,0,expected,180);
      for(const w of [h.actor,h.target]){
        expect(w.body!.previousPosition).toEqual(w.body!.position);
        expect(w.body!.previousYaw).toBe(w.body!.yaw);
        expect(w.body!.previousPose).toEqual(w.body!.joints);
      }
      until(h,()=>h.match.engagements.length===0,20);
      assertPair(h,[51,48],[12562,12519]);
      expect(h.actor.body!.yaw).toBeCloseTo(facing+180.3515625,8);
      expect(h.actor.lastEndCode).toBe(3);
      const duration=stunDuration({type:2},h.preview.condition.timerCondition(h.actor));
      expect([duration,duration-1]).toContain(h.preview.timers.snapshot(h.actor).stun);
    }
  });

  it("shifts both counter origins inside the rails when the contact-distance floor would cross them", () => {
    const h = setup();
    h.tap(1,"l");
    for(const [w,x,z] of [[h.target,195,192],[h.actor,220,220]] as const)
      Object.assign(w.body!.position,{x,y:90,z});
    const start=h.preview.reversals.grabResponse(h.actor,{target:h.target,hold:contact},h.match);
    expect(start).toBeTypeOf("function");
    if (start) start();
    assertPlacement(h.target,h.actor,0,62,180);
    const limit=Math.max(...ringGeometry.corners.map(c=>c.x))-BODY_RADIUS;
    for (const w of [h.actor,h.target]) {
      expect(Math.abs(w.body!.position.x)).toBeLessThanOrEqual(limit+1e-8);
      expect(Math.abs(w.body!.position.z)).toBeLessThanOrEqual(limit+1e-8);
      expect(Math.max(...w.body!.joints.map(joint=>Math.max(Math.abs(joint.x),Math.abs(joint.z))))).toBeLessThanOrEqual(limit+BODY_RADIUS+1e-8);
      expect(w.body!.previousPosition).toEqual(w.body!.position);
    }
    expect(h.target.body!.position.x).toBeLessThan(195);
  });

  it.each([
    [0,false], [0,true], [4,false], [4,true], [5,false], [5,true],
  ] as const)("interprets block age %i with reversed turn order %s", (age,reversedIndices) => {
    const h=setup({reversedIndices,separation:160});
    h.target.body!.yaw=180;
    h.tap(0,"a");
    for(let tick=1;tick<12;tick++){
      if(tick===12-age)h.tap(1,"l");
      else h.tick();
    }
    if(age===0){
      h.pads[1].setInput("l",true);
      h.pads[1].setInput("l",false);
    }
    const grab=h.actor.body!.animation!;
    const next=new AnimationPlayer(grab.clip,false,true);
    next.elapsed=grab.frame;
    const dash=next.advance();
    const block=age===0?new AnimationPlayer(clips.get(11878),false,true):h.target.body!.animation!;
    const nextBlock=new AnimationPlayer(block.clip,false,true);
    nextBlock.elapsed=block.frame;
    const retreat = reversedIndices ? nextBlock.advance().z : 0;
    // Arrange repeatable contact on the first active sample despite 107's retreat.
    h.target.body!.position.z=h.actor.body!.position.z+dash.z+65+retreat;
    h.tick();
    if(age===4 || age===0 && reversedIndices)assertPair(h,[109,108],[11859,11858]);
    else assertPair(h,[81,82],[11905,11906]);
  });

  it("lets the real rear grab through an active block", () => {
    const h=setup({separation:155});
    keepRearFacing(h);
    h.tap(0,"a");
    h.tick(9);
    h.tap(1,"l");
    expect(h.target.state).toBe(107);
    h.tick(2);
    assertPair(h,[81,82],[11909,11910]);
    expect(h.actor.engagement?.hold.back).toBe(true);
    expect(h.preview.handoff).toBeNull();
  });
});
