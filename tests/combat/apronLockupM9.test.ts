import { readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import explicitMap from "../../data/animations/animation-file-map.json";
import { clipDefinition, clipGap, locomotionFiles } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { ringGeometry, ringGeometryForArena } from "../../src/data/combat/movement";
import { loadStrikeClips, type StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { grabContacts } from "../../src/game/combat/frontLockup";
import { angleDifference, bearing, distance, heading, rotate, unit } from "../../src/game/combat/geometry";
import type { Vec2 } from "../../src/game/combat/geometry";
import { LOCATION } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { HIT } from "../../src/game/combat/reactionRules";
import { stunDuration } from "../../src/game/combat/timerRules";
import { inTransition } from "../../src/game/combat/transitions";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad, type VirtualInput } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 4);
let clips: StrikeClipLibrary;
beforeAll(async () => {
  clips = await loadStrikeClips(roster.map(w => w.moveset), combatCatalog, async path => {
    const data = await readFile(new URL(`../../${path}`, import.meta.url));
    return Uint8Array.from(data).buffer;
  });
});

function setup(actorIndex = 0, receiverIndex = 1, counterFlag = true, geometry = ringGeometry) {
  const radii = Array(19).fill(10);
  const preview = new StrikePreview(clips, () => radii, file => clipDefinition(file).placement!, clips.load, {}, geometry);
  const match = new Match({ seed: 7n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [actor, receiver] = [actorIndex, receiverIndex].map((rosterIndex, i) => {
    const { profile, moveset } = roster[rosterIndex];
    const parameters = [...profile.parameters];
    parameters[45] = counterFlag ? parameters[45] | 0x2000 : parameters[45] & ~0x2000;
    return match.addWrestler({
      state: 1, profile: { ...profile, parameters }, moveset, regions: preview.regions, source: pads[i],
      body: { position: { x: -110 + 220 * i, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    });
  });
  const draw = vi.spyOn(match.rng, "draw").mockReturnValue(999);
  const tick = (count = 1) => { for (let i = 0; i < count; i++) match.update(); };
  const tap = (input: VirtualInput, index = 0) => {
    pads[index].setInput(input, true);
    pads[index].setInput(input, false);
    tick();
  };
  const settleMove = async () => {
    for (let i = 0; preview.loadingMove && i < 200; i++) await new Promise(resolve => setTimeout(resolve, 2));
    expect(preview.loadingMove).toBe(false);
    tick();
    expect(preview.handoffReason).toBeNull();
  };
  return { preview, match, actor, receiver, pads, draw, tick, tap, settleMove };
}
type Fixture = ReturnType<typeof setup>;
const file = (w: Wrestler) => w.body!.animation!.clip.file;
const body = (w: Wrestler) => w.body!;
const hold = { strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
  specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false };

function place(w: Wrestler, location: number, x: number, z: number, yaw: number, side = 0) {
  const b = body(w);
  Object.assign(b.position, rotate({ x, y: b.position.y, z }, side * 90));
  b.loc.applyCode(location, b.position);
  b.yaw = yaw + side * 90;
  b.previousPosition = { ...b.position };
  b.loc.updateSides(b.position, b.pelvis);
}

function stageApron(s: Fixture, apronActor: boolean, side = 0, ringDepth = 195) {
  place(s.actor, apronActor ? 3 : 1, 0, apronActor ? 265 : ringDepth, apronActor ? 180 : 0, side);
  place(s.receiver, apronActor ? 1 : 3, 0, apronActor ? ringDepth : 265, apronActor ? 0 : 180, side);
  s.preview.motion.initializeFocus(s.match);
}

function lock(s: Fixture, apronActor: boolean, strong = false, special = false) {
  stageApron(s, apronActor, 0, 176);
  const pair = s.preview.grapples.prepareLockup(s.actor, s.receiver, {
    ...hold, strong, specialAtGrab: special, attackerOnApron: apronActor, defenderOnApron: !apronActor,
  }, s.match)!();
  s.tick(6);
  return pair;
}

it.each([
  [false, false, 11892, 11921], [false, true, 11893, 11921],
  [true, false, 11902, 11925], [true, true, 11903, 11925],
] as const)("connects a real cross-rope grab (apron actor %s, strong %s)", (apronActor, strong, attempt, loop) => {
  const s = setup();
  stageApron(s, apronActor);
  const apron = body(apronActor ? s.actor : s.receiver);
  const ring = body(apronActor ? s.receiver : s.actor);
  const anchor = { ...apron.position };
  if (strong) {
    s.pads[0].setInput("a", true);
    s.tick(8);
    s.pads[0].setInput("a", false);
  } else s.tap("a");
  expect(file(s.actor)).toBe(attempt);
  for (let i = 0; i < 25 && !s.actor.engagement; i++) {
    s.tick();
    expect(apron.position).toEqual(anchor);
  }
  expect([s.actor.state, s.receiver.state, file(s.actor), file(s.receiver)]).toEqual([81, 82, loop, loop + 1]);
  expect(s.actor.engagement?.hold).toMatchObject({ strong, attackerOnApron: apronActor, defenderOnApron: !apronActor });
  const from = ring.position.z, finish = apronActor ? 180 : 192;
  for (let update = 1; update <= 6; update++) {
    s.tick();
    expect(ring.position.z).toBeCloseTo(from + (finish - from) * update / 6);
    expect(apron.position).toEqual(anchor);
  }
  const fixedRing = { ...ring.position };
  s.pads[0].setInput("right", true);
  s.tick(10);
  expect(apron.position).toEqual(anchor);
  expect(ring.position).toEqual(fixedRing);
  s.pads[0].clear();
  for (const option of ["cDown", "l", "cUp", "cRight"] as const) s.tap(option);
  expect([s.actor.state, s.receiver.state, s.preview.handoffReason]).toEqual([81, 82, null]);
});

it("rejects cross-corner and apron-apron contact and restricts standing grab counters to ring members", () => {
  const s = setup();
  stageApron(s, false);
  // The pelvis separation and cone allow this reach but the two rope sectors differ.
  place(s.actor, 1, 192, 189, 0);
  place(s.receiver, 3, 177, 265, 180);
  expect(distance(body(s.actor).pelvis, body(s.receiver).pelvis)).toBeLessThan(96);
  expect(grabContacts(s.actor, [s.receiver], ringGeometry)).toEqual([]);
  place(s.actor, 3, 120, 265, 90);
  expect(grabContacts(s.actor, [s.receiver], ringGeometry)).toEqual([]);
  for (const actorOnApron of [false, true]) {
    stageApron(s, actorOnApron);
    s.tap("l", 1);
    expect(s.receiver.state).toBe(107);
    expect(s.preview.reversals.grabResponse(s.actor, { target: s.receiver, hold: {
      ...hold, attackerOnApron: actorOnApron, defenderOnApron: !actorOnApron,
    } }, s.match)).toBe(false);
    s.match.setState(s.receiver, 1);
  }
});

it.each([false, true])("re-bases apron lock-up releases and keeps each member's surface (apron actor %s)", apronActor => {
  const s = setup();
  lock(s, apronActor);
  const apron = apronActor ? s.actor : s.receiver, ring = apronActor ? s.receiver : s.actor;
  s.tap("r");
  expect([file(s.actor), file(s.receiver)]).toEqual(apronActor ? [11927, 11928] : [11923, 11924]);
  if (apronActor) {
    s.tick(39);
    const previous = body(apron).pelvis;
    s.tick();
    expect([apron.state, file(apron), apron.frame]).toEqual([81, 12559, 0]);
    expect(distance(body(apron).pelvis, previous)).toBeLessThan(3);
    s.tick(12);
  } else s.tick(31);
  const endpoints = [apron, ring].map(w => body(w).pelvis);
  s.tick();
  expect([apron.state, ring.state, file(apron), file(ring)]).toEqual([48, 48, 11745, 12519]);
  expect([body(apron).loc.bits, body(ring).loc.bits]).toEqual([LOCATION.APRON, LOCATION.RING]);
  for (const [i, w] of [apron, ring].entries()) expect(distance(body(w).pelvis, endpoints[i])).toBeLessThan(5);
  s.tick();
  expect([apron.state, ring.state, file(apron)]).toEqual([1, 1, 11745]);
});

const apronMoves = [
  [145, 0, 1, 16827, LOCATION.RING, LOCATION.FLOOR, 48, 49],
  [146, 0, 1, 16825, LOCATION.RING, LOCATION.RING, 49, 49],
  [149, 0, 1, 16841, LOCATION.APRON, LOCATION.RING, 48, 49],
  [150, 0, 1, 16839, LOCATION.FLOOR, LOCATION.RING, 48, 49],
  [150, 1, 0, 16837, LOCATION.FLOOR, LOCATION.RING, 48, 49],
  [151, 2, 1, 16853, LOCATION.FLOOR, LOCATION.FLOOR, 48, 49],
  [148, 0, 1, 16831, LOCATION.RING, LOCATION.RING, 48, 51],
  [148, 0, 2, 16833, LOCATION.APRON, LOCATION.FLOOR, 48, 49],
  [152, 0, 1, 16859, LOCATION.RING, LOCATION.RING, 49, 49],
] as const;

it.each(apronMoves)("plays slot %i from wrestler %i against %i with clean cross-surface endings", async (slot, actor, receiver, actorFile, actorEnd, receiverEnd, actorState, receiverState) => {
  const s = setup(actor, receiver);
  const reverse = slot === 148 || slot === 152;
  const pair = lock(s, slot >= 149, [146, 150, 151].includes(slot), slot === 151);
  pair.reversal.reversed = reverse;
  if (slot === 151) {
    s.pads[0].setStick(0, 1);
    s.tick();
  } else s.tap("b");
  await s.settleMove();
  const move = pair.move!;
  expect(move?.move.slot).toBe(slot);
  expect(move.owner).toBe(reverse ? s.receiver : s.actor);
  const members = [move.actor, move.receiver] as const;
  expect(members.map(file)).toEqual([actorFile, actorFile + 1]);
  expect(members.map(w => w.state)).toEqual([85, 86]);
  const starts = members.map(w => ({ bits: body(w).loc.bits, y: body(w).position.y, yaw: body(w).yaw }));
  let endpointY: number[] = [];
  for (let i = 0; i < 150 && s.actor.engagement; i++) {
    endpointY = members.map(w => body(w).pelvis.y);
    const positions = members.map(w => ({ ...body(w).position }));
    const frames = members.map(w => w.frame);
    const complete = [...move.complete];
    s.tick();
    if (!s.actor.engagement) break;
    for (const [index, w] of members.entries()) {
      expect(body(w).loc.bits).toBe(starts[index].bits);
      expect(body(w).position.y).toBe(starts[index].y);
      expect(body(w).yaw).toBe(starts[index].yaw);
      if (complete[index]) expect(body(w).position).toEqual(positions[index]);
      else {
        const { animation, position } = body(w), root = animation!.sample(frames[index])[0], next = animation!.joints[0];
        const delta = rotate({ x: next.x - root.x, y: 0, z: next.z - root.z }, starts[index].yaw);
        expect(position.x).toBeCloseTo(positions[index].x + delta.x);
        expect(position.z).toBeCloseTo(positions[index].z + delta.z);
      }
      expect(body(w).loc.touched).toEqual([]);
    }
  }
  expect(members.map(w => w.state)).toEqual([actorState, receiverState]);
  expect(members.map(w => body(w).loc.bits)).toEqual([actorEnd, receiverEnd]);
  expect(members.map(w => body(w).position.y)).toEqual([actorEnd, receiverEnd].map(end => end === LOCATION.FLOOR ? 0 : 90));
  for (const [index, w] of members.entries()) {
    expect(angleDifference(body(w).yaw, starts[index].yaw + clipDefinition(actorFile + index).endTurn)).toBeCloseTo(0);
    if (w.state !== 51) {
      const clip = clips.get(actorFile + index);
      const authoredY = starts[index].y + clip.frames[clip.playedHalfFrames][0].y;
      expect(Math.abs(body(w).pelvis.y - authoredY), `clip endpoint ${clip.file}`).toBeLessThanOrEqual(3.001);
      expect(Math.abs(body(w).pelvis.y - endpointY[index]), `last displayed pose ${clip.file}`).toBeLessThanOrEqual(3.001);
    }
  }
  expect(s.preview.pairedEffects).toBe(1);
});

it.each([[false, 0, 146], [true, 0, 150], [true, 1, 150], [true, 3, 150]] as const)(
  "falls back from an empty Special! slot (apron actor %s, wrestler %i)", async (apronActor, wrestler, expected) => {
    const s = setup(wrestler);
    lock(s, apronActor, true, true);
    s.pads[0].setStick(0, 1);
    s.tick();
    await s.settleMove();
    expect(s.actor.engagement?.move?.move.slot).toBe(expected);
    expect(s.actor.engagement?.move?.owner).toBe(s.actor);
  },
);

it.each([false, true])("keeps A+B on the apron pick table instead of stealing a finisher (apron actor %s)", async apronActor => {
  const s = setup();
  lock(s, apronActor, true, true);
  s.pads[0].setInput("a", true);
  s.pads[0].setInput("b", true);
  s.tick();
  await s.settleMove();
  expect(s.actor.engagement?.move?.move.slot).toBe(apronActor ? 150 : 146);
  expect(s.actor.engagement?.move?.owner).toBe(s.actor);
});

it.each([0, 90, 180, 275])("rotates apron move placement without a height offset at yaw %i", async yaw => {
  const s = setup();
  const pair = lock(s, true);
  const actor = body(s.actor), receiver = body(s.receiver);
  actor.yaw = yaw;
  // Different base heights distinguish a preserved receiver height from the actor's.
  receiver.position.y = 89;
  await clips.load([16841, 16842]);
  s.preview.combat.counters.moves.start(s.actor, 149, s.actor, s.receiver, s.match, 85, 86, pair, "move");
  const offset = rotate({ x: -1, y: 0, z: 76 }, yaw);
  expect(receiver.position.x - actor.position.x).toBeCloseTo(offset.x);
  expect(receiver.position.z - actor.position.z).toBeCloseTo(offset.z);
  expect(receiver.position.y).toBe(89);
  expect(angleDifference(receiver.yaw, yaw + 178)).toBeCloseTo(0);
});

function floorWhip(s: Fixture, x: number, z: number, yaw: number) {
  place(s.receiver, 2, x, z, yaw);
  s.preview.motion.prepareWhippedRun(s.receiver, s.actor, s.match, null);
  s.match.setState(s.receiver, 3);
}

it.each([
  ["full health", 128, 0xffffffff, true],
  ["zero health", 0, 0, false],
  ["one health", 1, 0x20000000, false],
  ["just below the half-health threshold", 64, 0x7fffffff, true],
  ["at the half-health threshold", 64, 0x80000000, false],
  ["seed 7", 96, undefined, true],
] as const)("SC-D3b rolls once by health on a staged brick impact for %s", (_label, health, roll, staysUp) => {
  const s = setup(0, 1, false, ringGeometryForArena({ skirt: "brick" })), w = s.receiver, b = body(w);
  const nextUint32 = vi.spyOn(s.match.rng, "nextUint32");
  if (roll !== undefined) nextUint32.mockReturnValueOnce(roll);
  s.preview.condition.set(w, { health, maxHealth: 128 });
  s.preview.spirit.set(w, { spirit: 31 });
  s.preview.spirit.set(s.actor, { spirit: 100, mode: "special", timer: 180 });
  floorWhip(s, 0, 395, 180);
  const gap = () => b.pelvis.z - 280;
  for (let i = 0; i < 10 && gap() > 109 && w.state === 3; i++) s.tick();
  expect(w.state).toBe(3);
  for (let i = 0; i < 5 && w.state === 3; i++) s.tick();
  expect([w.state, file(w), w.frame]).toEqual([21, 12005, 0]);
  expect(b.loc.bits).toBe(LOCATION.FLOOR);
  expect(gap()).toBeCloseTo(100);
  expect(inTransition(w)).toBe(true);
  s.tick(11);
  expect([w.state, w.step, file(w), w.frame]).toEqual([21, 1, 12005, 11]);
  expect(nextUint32).not.toHaveBeenCalled();
  s.tick();
  const follow = staysUp ? 12003 : 12603, length = staysUp ? 49 : 45, exit = staysUp ? 50 : 49;
  expect([file(w), w.frame]).toEqual([follow, 0]);
  expect(inTransition(w)).toBe(true);
  expect(nextUint32).toHaveBeenCalledTimes(1);
  if (roll === undefined) {
    expect(nextUint32).toHaveReturnedWith(2757016003);
    expect(s.match.rng.stateHex).toBe("e63620b250c1f42a");
  }
  for (let i = 0; i < length; i++) {
    s.tick();
    expect(Math.min(...b.joints.map(joint => joint.z))).toBeGreaterThanOrEqual(280 - 1e-6);
  }
  expect(w.state).toBe(exit);
  expect(inTransition(w)).toBe(false);
  expect([b.loc.bits, b.position.y]).toEqual([LOCATION.FLOOR, 0]);
  expect(nextUint32).toHaveBeenCalledTimes(1);
  expect(s.draw).toHaveBeenCalledTimes(Number(exit === 49));
  if (exit === 50) {
    const duration = stunDuration({ type: 4 }, s.preview.condition.timerCondition(w));
    expect(s.preview.timers.snapshot(w).stun).toBe(duration - 1);
  } else {
    expect(w.posture).toEqual({ lying: true, faceDown: false, sitting: false });
    expect(file(w)).toBe(12520);
  }
});

it("uses 100 u for solid wall contact, preserves the distinct 55 u post condition and voluntary skirt slide", () => {
  const s = setup(), w = s.receiver, b = body(w);
  floorWhip(s, 0, 390, 180);
  b.position.z += 101 - (b.pelvis.z - 280);
  s.preview.motion.physics(w, s.match);
  expect(w.state).toBe(3);
  b.position.z -= 1.01;
  s.preview.motion.physics(w, s.match);
  expect([w.state, file(w)]).toEqual([23, 12147]);

  const post = setup();
  floorWhip(post, 247, -307, 0);
  const runner = post.receiver, runnerBody = body(runner);
  const position = { ...runnerBody.position }, yaw = runnerBody.yaw;
  const nextUint32 = vi.spyOn(post.match.rng, "nextUint32");
  post.preview.motion.physics(post.receiver, post.match);
  expect(post.preview.handoffReason).toBeNull();
  expect([runner.state, file(runner), runner.frame, runnerBody.position, runnerBody.yaw]).toEqual([22, 12625, 0, position, yaw]);
  post.pads[1].setInput("l", true);
  for (let i = 0; i < 44; i++) {
    expect(inTransition(runner)).toBe(true);
    post.tick();
  }
  expect([runner.state, runner.frame, inTransition(runner)]).toEqual([22, 44, true]);
  expect(nextUint32).not.toHaveBeenCalled();
  expect(post.draw).not.toHaveBeenCalled();
  post.tick();
  expect([runner.state, file(runner), runner.lastEndCode, runnerBody.loc.bits, runnerBody.position.y]).toEqual([49, 12520, 46, LOCATION.FLOOR, 0]);
  expect(runner.posture).toEqual({ lying: true, faceDown: false, sitting: false });
  expect(runnerBody.run.bits & 0x20).toBe(0);
  expect(inTransition(runner)).toBe(false);

  const fixturePost = setup(0, 1, false, ringGeometryForArena({ posts: "fixture" }));
  floorWhip(fixturePost, 247, -307, 0);
  const pelvis = body(fixturePost.receiver).pelvis;
  fixturePost.preview.motion.physics(fixturePost.receiver, fixturePost.match);
  const postPoint = ringGeometry.ringside!.posts.find(point => point.x > 0 && point.z < 0)!;
  expectFixtureLean(fixturePost, postPoint, unit({ x: pelvis.x - postPoint.x, z: pelvis.z - postPoint.z }));

  const brickPost = setup(0, 1, false, ringGeometryForArena({ posts: "brick" }));
  floorWhip(brickPost, 247, -357, 0);
  brickPost.preview.motion.physics(brickPost.receiver, brickPost.match);
  expect([brickPost.receiver.state, file(brickPost.receiver)]).toEqual([21, 12005]);

  const voluntary = setup();
  place(voluntary.receiver, 2, 0, 358, 180);
  voluntary.pads[1].setInput("down", true);
  voluntary.pads[1].setInput("cDown", true);
  for (let i = 0; i < 15 && voluntary.receiver.state !== 155; i++) voluntary.tick();
  expect([voluntary.receiver.state, file(voluntary.receiver)]).toEqual([155, 11853]);
});

function expectFixtureLean(s: Fixture, point: Vec2, normal: Vec2) {
  const w = s.receiver, b = body(w);
  expect([w.state, file(w), b.loc.bits, b.position.y]).toEqual([23, 12147, LOCATION.FLOOR, 0]);
  expect(angleDifference(b.yaw, bearing(normal))).toBeCloseTo(0);
  expect(inTransition(w)).toBe(true);
  const duration = stunDuration({ type: 2 }, s.preview.condition.timerCondition(w));
  expect(s.preview.timers.snapshot(w).stun).toBe(duration);
  const gap = (joint: Vec2) => (joint.x - point.x) * normal.x + (joint.z - point.z) * normal.z;
  const assertClearance = () => expect(Math.min(...b.joints.map(gap))).toBeGreaterThanOrEqual(-1e-6);
  assertClearance();
  for (let i = 0; i < clips.get(12147).length; i++) {
    s.tick();
    assertClearance();
  }
  expect([w.state, file(w), b.animation!.loop, inTransition(w)]).toEqual([23, 12148, true, false]);
  expect(Math.min(...b.joints.map(gap))).toBeCloseTo(0, 5);
  expect(gap(b.pelvis)).toBeGreaterThan(0);
  const wait = s.preview.timers.snapshot(w).stun + 1;
  for (let i = 0; i < wait; i++) { s.tick(); assertClearance(); }
  expect([w.state, file(w), inTransition(w)]).toEqual([23, 12149, true]);
  for (let i = 0; i < clips.get(12149).length - 1; i++) { s.tick(); assertClearance(); }
  expect([w.state, file(w), b.loc.bits, b.position.y]).toEqual([48, 12519, LOCATION.FLOOR, 0]);
  expect(s.draw).not.toHaveBeenCalled();
}

it.each(["skirt", "barricade", "steps", "table"] as const)("SC-D1 leans into a floor %s face from its authored clearance", feature => {
  const s = setup(), b = body(s.receiver);
  s.preview.condition.set(s.receiver, { health: 120 });
  const wall = ringGeometry.ringside!.walls.find(wall => feature === "steps" ? wall.flags === 0x28 :
    feature === "skirt" ? wall.type === 0x10 && wall.side === 0 :
      feature === "barricade" ? wall.type === 8 && wall.a.x === 530 && wall.b.x === 530 :
      wall.type === 8 && wall.flags === 0x1d9 && wall.a.z === wall.b.z)!;
  const x = (wall.a.x + wall.b.x) / 2, z = (wall.a.z + wall.b.z) / 2;
  const yaw = Math.atan2(-wall.normal.x, -wall.normal.z) * 180 / Math.PI;
  floorWhip(s, x + 99 * wall.normal.x, z + 99 * wall.normal.z, yaw);
  const pelvis = b.pelvis;
  const gap = (pelvis.x - wall.a.x) * wall.normal.x + (pelvis.z - wall.a.z) * wall.normal.z;
  b.position.x += (99 - gap) * wall.normal.x;
  b.position.z += (99 - gap) * wall.normal.z;
  s.preview.motion.physics(s.receiver, s.match);
  expect(b.loc.touched).toEqual([wall.id]);
  expectFixtureLean(s, wall.a, wall.normal);
});

function assertFall(s: Fixture, w: Wrestler, expected: number, yaw: number) {
  const b = body(w), clip = clips.get(expected);
  expect([w.state, file(w), b.loc.bits]).toEqual([112, expected, LOCATION.RING]);
  expect(angleDifference(b.yaw, yaw)).toBeCloseTo(0);
  for (let i = 0; i < clip.length - 1; i++) {
    s.tick();
    expect(b.position.y).toBe(90);
    expect(b.loc.touched).toEqual([]);
  }
  const before = b.pelvis.y;
  s.tick();
  expect([w.state, b.loc.bits, b.position.y, w.posture.faceDown]).toEqual([49, LOCATION.FLOOR, 0, expected === 12143]);
  expect(b.pelvis.z).toBeGreaterThan(370);
  expect(Math.abs(b.pelvis.y - before)).toBeLessThanOrEqual(3.001);
  expect(angleDifference(b.yaw, yaw + clip.endTurn)).toBeCloseTo(0);
}

it.each([0x80, 0x100])("turns young flagged runs (%i) into forward falls and keeps running C-Up", bits => {
  const s = setup();
  const w = s.actor;
  place(w, 1, 0, 181, 0);
  body(w).run.direction = heading(0);
  body(w).run.bits = bits;
  body(w).run.startedAt = s.match.tick;
  s.match.setState(w, 3);
  for (let i = 0; i < 5 && w.state === 3; i++) s.tick();
  assertFall(s, w, 12143, 0);

  const ordinary = setup();
  place(ordinary.actor, 1, 0, 195, 0);
  body(ordinary.actor).run.direction = heading(0);
  ordinary.match.setState(ordinary.actor, 3);
  ordinary.tap("cUp");
  expect([ordinary.actor.state, file(ordinary.actor)]).toEqual([110, 12109]);
});

it("turns an early heavy reaction backing into the ropes into the backward fall after one strike effect", () => {
  const s = setup(), w = s.receiver;
  place(w, 1, 0, 201, 180);
  const record = { ...availableAttack(s.actor.moveset!, 172, combatCatalog)!.record, reactionClass: 0 };
  s.preview.combat.reactions.receive(s.actor, w, HIT.STRONG, record, false, s.match);
  for (let i = 0; i < 5 && w.state === 45; i++) s.tick();
  assertFall(s, w, 12144, 180);
  expect(s.preview.strikeEffects).toBe(1);
});

const rightward = ["right", "down", "left", "up"] as const;
const corners = [0, 1, 2, 3].flatMap(side => ([1, -1] as const).map(sign => [side, sign] as const));
it.each(corners)("walks both L-path legs from apron side %i in direction %i", (side, sign) => {
  const s = setup(), w = s.actor, b = body(w);
  place(w, 3, sign * 178, 265, 180, side);
  const input = rightward[(side + (sign < 0 ? 2 : 0)) % 4];
  s.pads[0].setInput(input, true);
  s.tick(15);
  expect(angleDifference(b.yaw, side * 90 + 180)).toBeCloseTo(sign * 90 * 45 / 174);
  expect(file(w)).toBe(sign < 0 ? 11754 : 11757);
  s.tick(14);
  const tip = rotate({ x: sign * 265, y: 90, z: 265 }, side * 90);
  expect(distance(b.position, tip)).toBeCloseTo(0);
  const next = (side + sign + 4) % 4;
  s.tick();
  expect(b.loc.baseSide).toBe(next);
  s.tick(28);
  expect([w.state, b.loc.bits, b.loc.baseSide]).toEqual([1, LOCATION.APRON, next]);
  expect(angleDifference(b.yaw, next * 90 + 180)).toBeCloseTo(0);
  const end = { ...b.position };
  expect(Math.abs(rotate(end, -next * 90).x)).toBeCloseTo(178);
  expect(rotate(end, -next * 90).z).toBeCloseTo(265);
  s.tick(5);
  expect(distance(end, b.position)).toBeCloseTo(0);
});

it("pauses and reverses a corner leg and gives held Run priority at the endpoint", () => {
  const s = setup(), w = s.actor, b = body(w);
  place(w, 3, -178, 265, 180, 2);
  s.pads[0].setInput("right", true);
  s.tick(35);
  const middle = { ...b.position }, yaw = b.yaw;
  s.pads[0].clear();
  s.tick(3);
  expect(b.position).toEqual(middle);
  expect(b.yaw).toBe(yaw);
  s.pads[0].setInput("left", true);
  s.tick(35);
  expect(distance(b.position, { x: 178, z: -265 })).toBeCloseTo(0);
  expect(b.loc.baseSide).toBe(2);

  const climb = setup();
  place(climb.actor, 3, -176, 265, 180, 2);
  climb.pads[0].setInput("right", true);
  climb.pads[0].setInput("cDown", true);
  climb.tick();
  expect(climb.actor.state).toBe(10);
  expect([12093, 12094]).toContain(file(climb.actor));
});

it("keeps the additional handling paths and unused animation identities deferred", async () => {
  const s = setup(2);
  const leaves = Array.from({ length: 211 }, (_, i) => i).filter(id => {
    try { s.match.states.get(id); return true; } catch { return false; }
  });
  // This range excludes VPG's 1000–1007 leaves. CT-D2/D4 add four source leaves; MISSING-1V1-PART1-SPEC
  // M1-D5/M1-D9 add apron strike 31 and second-rope dive 116.
  expect(leaves).toHaveLength(96);
  expect(s.match.states.get(22)).toMatchObject({ parent: "Moving.Whipped" });
  expect(s.match.states.get(104)).toMatchObject({ parent: "Reacting" });
  expect(s.match.states.get(158)).toMatchObject({ parent: "Control.Approach" });
  expect(s.match.states.get(159)).toMatchObject({ parent: "Moving.Running" });
  for (const id of [56, 57, 58, 59, 60, 61, 89, 90]) expect(s.match.states.get(id).parent).toBe("Engaged.Handling");
  expect(s.actor.moveset!.slots.get(35)?.continuationSlot).toBe(297);
  for (const file of [12006, 12007, 12910, 16829, 16830, 16845, 16846, 16851, 16852]) {
    expect(explicitMap.animations.some(entry => entry.file === file)).toBe(false);
    expect(locomotionFiles).not.toContain(file);
  }
  for (const file of [11991, 11992, 11993, 11994, 12099, 12100, 12101, 12102, 12145, 12146, 12152, 12162, 12163, 13054, 13061]) {
    expect(locomotionFiles).not.toContain(file);
  }
  expect(clipGap(12006)).toBe("identity");
  place(s.actor, 1, 0, 0, 0);
  place(s.receiver, 1, 0, 74, 180);
  s.preview.grapples.prepareLockup(s.actor, s.receiver, { ...hold, strong: true }, s.match)!();
  s.tick(6);
  s.pads[0].setInput("up", true);
  s.tap("a");
  s.pads[0].setInput("up", false);
  // HANDLING-STATES-SPEC HS-D3/HS-D4: the carry lift is an ordinary 85/86 move after its six clips load.
  await s.settleMove();
  expect([s.actor.state, s.receiver.state, s.preview.pairedEffects]).toEqual([85, 86, 0]);
  expect(s.actor.engagement?.move?.continuation?.definition.record).toBe(188);
  for (let i = 0; i < 60 && s.actor.state === 85; i++) s.tick();
  expect([s.actor.state, s.receiver.state, s.preview.pairedEffects]).toEqual([89, 90, 0]);
  expect(s.actor.engagement?.move).toBeNull();
});
