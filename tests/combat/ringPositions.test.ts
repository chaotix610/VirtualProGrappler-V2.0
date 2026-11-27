import { readFile } from "node:fs/promises";
import { beforeAll, expect, it, vi } from "vitest";
import { clipDefinition, clipGap } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import { angleDifference, distance, heading, rotate } from "../../src/game/combat/geometry";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad } from "../../src/game/VirtualController";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 2);
let clips: StrikeClipLibrary;
beforeAll(async () => {
  clips = await loadStrikeClips(roster.map(w => w.moveset), combatCatalog, async path => {
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  });
});

function setup(style = 0, reverseRoster = false, radius = 0) {
  const load = vi.fn(clips.load);
  const preview = new StrikePreview(clips, Array(19).fill(radius), file => clipDefinition(file).placement!, load);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const [actor, receiver] = (reverseRoster ? [...roster].reverse() : roster).map((entry, i) => match.addWrestler({
    ...entry, source: pads[i], regions: preview.regions, state: 1,
    body: { position: { x: 0, y: MAT_HEIGHT, z: i * 74 }, yaw: i * 180, speed: 2, movementStyle: style },
  }));
  preview.motion.initializeFocus(match);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) match.update(); };
  const wait = async () => {
    for (let i = 0; i < 100 && preview.loadingMove; i++) {
      await new Promise(resolve => setTimeout(resolve, 2));
    }
    expect(preview.loadingMove).toBe(false);
  };
  vi.spyOn(match.rng, "draw").mockReturnValue(999);
  return { load, match, preview, actor, receiver, pads, tick, wait };
}
type Fixture = ReturnType<typeof setup>;
const file = (w: Wrestler) => w.body!.animation!.clip.file;
const hold = { strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
  specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false };
function lock(s: Fixture) {
  const pair = s.preview.grapples.prepareLockup(s.actor, s.receiver, hold, s.match)!();
  s.tick(6);
  return pair;
}
function press(s: Fixture, input: Parameters<VirtualPad["setInput"]>[0], index = 0) {
  s.pads[index].setInput(input, true);
  s.pads[index].setInput(input, false);
  s.tick();
}
function surface(w: Wrestler, code: number, x: number, z: number, yaw: number) {
  Object.assign(w.body!.position, { x, z });
  w.body!.loc.applyCode(code, w.body!.position);
  w.body!.yaw = yaw;
  w.body!.loc.updateSides(w.body!.position, w.body!.pelvis);
}

it.each([0, 90, 180, 275])("re-bases both whip releases and hands 12 directly into 3 at yaw %i", yaw => {
  const s = setup(), { actor, receiver } = s;
  const direction = heading(yaw);
  surface(actor, 1, 0, 0, yaw);
  surface(receiver, 1, direction.x * 74, direction.z * 74, yaw + 180);
  lock(s);
  press(s, "cDown");
  expect([actor.state, receiver.state, file(actor), file(receiver)]).toEqual([11, 12, 11981, 11982]);
  const origins = [actor, receiver].map(w => ({ ...w.body!.position }));
  s.tick(28);
  for (const [index, w] of [actor, receiver].entries()) {
    const b = w.body!, next = b.animation!, expected = rotate(next.clip.frames[0][0], b.yaw);
    expect(next.clip.file).toBe(11983 + index);
    expect(distance(b.pelvis, { x: origins[index].x + expected.x, z: origins[index].z + expected.z })).toBeLessThan(0.001);
  }
  const runYaw = receiver.body!.yaw;
  s.tick(17);
  expect([receiver.state, file(receiver), receiver.frame, receiver.body!.yaw]).toEqual([3, 11839, 0, runYaw]);
  expect([actor.state, file(actor), actor.frame]).toEqual([48, 11983, 17]);
  const before = { ...receiver.body!.position };
  s.tick();
  expect(distance(before, receiver.body!.position)).toBeCloseTo(movementData.run[2]);
  s.tick(7);
  expect([file(actor), actor.lastEndCode]).toEqual([12519, 1]);
  expect(angleDifference(actor.body!.yaw, yaw + 180)).toBeCloseTo(0);
});

it("swaps a won Irish-whip reversal after the original receiver's first sample", () => {
  const s = setup(), pair = lock(s);
  pair.reversal.reversed = true;
  press(s, "cDown");
  expect([s.actor.state, s.receiver.state]).toEqual([11, 12]);
  s.tick();
  expect([s.actor.state, s.receiver.state, pair.reversal.swapDone, pair.hold.swapped]).toEqual([12, 11, true, true]);
  s.tick(45);
  expect([s.actor.state, file(s.actor)]).toEqual([3, 11839]);
});

it("carries a strong lock-up into the whipped run", () => {
  const s = setup();
  lock(s).hold.strong = true;
  press(s, "cDown");
  s.tick(45);
  expect(s.receiver.body!.run.strongWhip).toBe(true);
});

it.each(["ordinary", "a", "b", "l", "r"] as const)("plays the first rope's %s branch", input => {
  const s = setup(), w = s.receiver, b = w.body!;
  surface(s.actor, 1, -120, 0, 0);
  surface(w, 1, 0, 195, 0);
  s.preview.spirit.set(w, { spirit: 100 });
  s.preview.motion.prepareWhippedRun(w, s.actor, s.match, null);
  s.match.setState(w, 3);
  for (let i = 0; i < 5 && w.state !== 4; i++) s.tick();
  expect([w.state, file(w), w.frame]).toEqual([4, 11953, 0]);
  if (input === "ordinary") s.tick();
  else press(s, input, 1);
  const counter = input !== "ordinary" && input !== "a";
  expect(file(w)).toBe(counter ? 11955 : 11953);
  s.tick(4);
  expect([w.state, file(w), w.frame, b.run.ropes]).toEqual([4, counter ? 11956 : 11954, 0, 1]);
  expect(angleDifference(b.yaw, 180)).toBeCloseTo(0);
  expect(b.run.bits & 0x20).toBe(0);
  expect(b.run.whipAMark).toBe(input === "a");
  s.tick(counter ? 34 : 13);
  expect([w.state, file(w)]).toEqual(counter ? [48, 12519] : [3, 11839]);
});

it.each([["b", 25, 12055], ["a", 26, 15341]] as const)("plays corner counter %s in state %i", (input, state, clip) => {
  const s = setup(), w = s.receiver;
  surface(w, 1, 145, 145, 45);
  s.preview.spirit.set(w, { spirit: 100 });
  s.preview.motion.prepareWhippedRun(w, s.actor, s.match, 0);
  s.match.setState(w, 3);
  press(s, input, 1);
  expect([w.state, file(w), w.frame]).toEqual([state, clip, 0]);
  s.tick(clipDefinition(clip).length);
  expect([w.state, file(w)]).toEqual([48, 12519]);
  if (input === "b") expect(angleDifference(w.body!.yaw, 225)).toBeCloseTo(0);
});

it("plays 11958 for a run that starts toward an adjacent rope", () => {
  const s = setup();
  surface(s.actor, 1, 0, 200, 90);
  s.pads[0].setInput("up", true);
  press(s, "cDown");
  expect([s.actor.state, s.actor.step, file(s.actor)]).toEqual([4, 5, 11958]);
  s.tick(5);
  expect([s.actor.state, s.actor.step, file(s.actor)]).toEqual([4, 0, 11953]);
});

it.each([[0, true], [1, true], [0, false], [1, false]] as const)(
  "climbs from the d0 anchor and returns to 12519 (style %i, facing in %s)", (style, facesIn) => {
  const s = setup(style, !facesIn), w = s.actor;
  if (!facesIn) {
    s.receiver.setEndPosture(20);
    s.match.setState(s.receiver, 49);
  }
  surface(w, 1, 185, 185, 45);
  s.pads[0].setInput("up", true);
  s.pads[0].setInput("right", true);
  s.pads[0].setInput("cDown", true);
  s.tick();
  expect(w.state).toBe(10);
  expect(distance(w.body!.position, ringGeometry.corners[0])).toBeCloseTo(56.6);
  const climbFile = file(w);
  expect(climbFile).toBe((facesIn ? 12086 : 12084) + style);
  s.tick(clipDefinition(climbFile).length);
  expect([w.state, file(w), w.body!.animation!.rootMotion, w.body!.loc.bits]).toEqual([10, 12092, false, LOCATION.TURNBUCKLE]);
  s.tick(30);
  expect(w.frame).toBe(0);
  press(s, "r");
  expect(file(w)).toBe(facesIn ? 12089 : 12090);
  s.tick(clipDefinition(file(w)).length);
  expect([w.state, file(w), w.body!.loc.bits]).toEqual([48, 12519, LOCATION.RING]);
});

it.each([[0, false], [1, false], [0, true], [1, true]] as const)(
  "climbs from an apron anchor and cancels back to side %i (outward %s)", (side, facesOut) => {
  const s = setup(0, facesOut), w = s.actor, b = w.body!;
  if (facesOut) {
    s.receiver.setEndPosture(20);
    s.match.setState(s.receiver, 49);
  }
  const start = rotate({ x: side ? -176 : 176, y: 90, z: 265 }, side * 90);
  surface(w, 3, start.x, start.z, side * 90 + 180);
  s.pads[0].setInput(side ? "up" : "right", true);
  s.pads[0].setInput("cDown", true);
  s.tick();
  expect(w.state).toBe(10);
  const local = rotate(b.position, -side * 90);
  expect(local.x).toBeCloseTo(side ? -178 : 178);
  expect(local.z).toBeCloseTo(265);
  const climbFile = file(w);
  expect(climbFile).toBe(facesOut ? (side ? 12095 : 12096) : (side ? 12094 : 12093));
  s.tick(clipDefinition(climbFile).length);
  const yaw = b.yaw;
  press(s, "r");
  expect(angleDifference(b.yaw, yaw + (facesOut ? 180 : 0))).toBeCloseTo(0);
  expect(file(w)).toBe(side ? 12097 : 12098);
  s.tick(42);
  expect([w.state, file(w), b.loc.bits, b.loc.baseSide]).toEqual([1, 11745, LOCATION.APRON, side]);
});

it("loads slot 233 from the perch, stays perched on code 4 and then dives with 16566", async () => {
  const s = setup(), w = s.actor;
  s.pads[0].setInput("cDown", true);
  s.preview.turnbuckle.climb(w, s.match, 0);
  s.tick(clipDefinition(file(w)).length);
  s.pads[0].setStick(0, 1);
  s.tick();
  expect(s.load).toHaveBeenCalledWith([17144]);
  s.pads[0].setStick(0, 0);
  await s.wait();
  s.tick();
  expect([w.state, file(w)]).toEqual([10, 17144]);
  s.tick(119);
  expect([w.state, file(w), w.body!.loc.bits]).toEqual([10, 12092, LOCATION.TURNBUCKLE]);
  s.pads[0].setInput("cDown", false);
  s.tick();
  expect(s.load).toHaveBeenCalledWith([16566]);
  await s.wait();
  s.tick();
  expect([w.state, file(w)]).toEqual([121, 16566]);
  s.tick(26);
  expect(w.body!.loc.bits).toBe(LOCATION.RING);
  s.tick(16);
  expect([w.state, file(w)]).toEqual([48, 12519]);
});

it.each([[16643, false, 123], [16602, true, 122]] as const)(
  "holds open-ended dive %i at its final sample and lands into 49 (outside %s)", async (clip, outside, state) => {
  const s = setup(0, outside), w = s.actor, b = w.body!;
  if (outside) surface(s.receiver, 2, 0, 395, 180);
  s.receiver.setEndPosture(20);
  s.match.setState(s.receiver, 49);
  s.pads[0].setInput("cDown", true);
  s.preview.turnbuckle.climb(w, s.match, 0);
  s.tick(clipDefinition(file(w)).length);
  s.pads[0].setInput("cDown", false);
  s.tick();
  await s.wait();
  s.tick();
  expect([w.state, file(w)]).toEqual([state, clip]);
  const timing = clipDefinition(clip).events!;
  expect(timing.rawBytes[12]).toBe(255);
  s.tick(timing.length);
  expect([w.state, w.frame]).toEqual([state, timing.length]);
  const height = b.pelvis.y;
  s.tick();
  expect([w.state, w.frame]).toEqual([state, timing.length]);
  expect(b.pelvis.y).toBeLessThan(height);
  for (let i = 0; i < 25 && w.state !== 49; i++) s.tick();
  expect([w.state, b.position.y, b.loc.bits]).toEqual([49, outside ? 0 : MAT_HEIGHT, outside ? LOCATION.FLOOR : LOCATION.RING]);
});

it("loads apron taunt 234 and apron dive 271 on demand and finishes the dive on the floor", async () => {
  const s = setup(), w = s.actor, b = w.body!;
  surface(w, 3, 0, 265, 180);
  surface(s.receiver, 2, 0, 395, 180);
  s.pads[0].setStick(0, 1);
  s.tick();
  expect(s.load).toHaveBeenCalledWith([17153]);
  await s.wait();
  s.pads[0].setStick(0, 0);
  s.tick();
  expect([w.state, file(w)]).toEqual([27, 17153]);
  s.tick(48);
  expect([w.state, file(w)]).toEqual([1, 11745]);
  s.pads[0].setInput("up", true);
  press(s, "a");
  expect(s.load).toHaveBeenCalledWith([16820]);
  await s.wait();
  s.tick();
  expect([w.state, file(w)]).toEqual([117, 16820]);
  s.tick(39);
  expect([w.state, b.position.y, b.loc.bits]).toEqual([49, 0, LOCATION.FLOOR]);
});

it.each([[1, 11890, 11891, 3, 51], [3, 13072, 13073, 1, 49], [5, 12912, 12913, 1, 49]] as const)(
  "plays shared apron grapple kind %i using the receiver's starting surface", (kind, aFile, bFile, surfaceCode, next) => {
    const s = setup(), { actor, receiver } = s;
    surface(actor, 2, 20, 335, 180);
    surface(receiver, surfaceCode, 0, 200, 0);
    expect(s.preview.positionPairs.sharedApron(kind, actor, receiver, s.match)).toBe(true);
    expect([actor.state, receiver.state, file(actor), file(receiver)]).toEqual([134, 135, aFile, bFile]);
    expect([actor.body!.position.y, receiver.body!.position.y]).toEqual([0, MAT_HEIGHT]);
    const placement = clipDefinition(bFile).placement!, offset = rotate(placement.translation, actor.body!.yaw);
    expect(receiver.body!.position.x - actor.body!.position.x).toBeCloseTo(offset.x);
    expect(receiver.body!.position.z - actor.body!.position.z).toBeCloseTo(offset.z);
    expect(angleDifference(receiver.body!.yaw, actor.body!.yaw + placement.yaw)).toBeCloseTo(0);
    s.tick(clipDefinition(bFile).length + 1);
    expect([receiver.state, receiver.body!.position.y, receiver.body!.loc.bits]).toEqual([next, 0, LOCATION.FLOOR]);
  },
);

it("uses the real grab window for fixed slot 154 and lands both on the floor", () => {
  const s = setup(), { actor, receiver } = s;
  surface(actor, 2, 0, 335, 180);
  s.match.setState(receiver, 48);
  surface(receiver, 3, 0, 265, 180);
  s.match.setState(receiver, 1);
  press(s, "a");
  for (let i = 0; i < 14 && actor.state !== 156; i++) s.tick();
  expect([actor.state, receiver.state, file(actor), file(receiver)]).toEqual([156, 157, 16870, 16871]);
  expect([actor.body!.position.y, receiver.body!.position.y]).toEqual([0, MAT_HEIGHT]);
  s.tick(45);
  expect([actor.state, receiver.state, actor.body!.position.y, receiver.body!.position.y]).toEqual([48, 51, 0, 0]);
  expect(s.preview.pairedEffects).toBe(1);
});

it("a fresh floor guard counters apron slot 219 into shared kind 1", () => {
  const s = setup(0, false, 60), { actor, receiver } = s;
  surface(actor, 3, 0, 265, 180);
  surface(receiver, 2, 0, 330, 180);
  press(s, "b");
  expect([actor.state, file(actor)]).toEqual([32, 16864]);
  s.tick(9);
  s.pads[1].setInput("r", true);
  s.tick(2);
  expect([receiver.state, actor.state, file(receiver), file(actor)]).toEqual([134, 135, 11890, 11891]);
  expect([receiver.body!.position.y, actor.body!.position.y]).toEqual([0, MAT_HEIGHT]);
});

it("sets a tree of woe from front lock-up L and hands off to loop, drop and lying", () => {
  const s = setup();
  lock(s);
  press(s, "l");
  expect([s.actor.state, s.receiver.state, file(s.actor), file(s.receiver)]).toEqual([62, 63, 12074, 12075]);
  expect(Math.min(...ringGeometry.corners.map(c => distance(s.actor.body!.position, c)))).toBeCloseTo(56.6);
  s.tick(64);
  expect([s.receiver.state, file(s.receiver), s.receiver.body!.animation!.loop]).toEqual([52, 12076, true]);
  expect(s.preview.timers.snapshot(s.receiver).stun).toBeGreaterThan(0);
  for (let i = 0; i < 400 && file(s.receiver) === 12076; i++) s.tick();
  expect([s.receiver.state, file(s.receiver)]).toEqual([52, 12081]);
  s.tick(28);
  expect([s.receiver.state, s.receiver.posture.faceDown]).toEqual([49, true]);
});

it("leaves unplaced apron kinds, whip variants and rebound 11957 out of the clip map", () => {
  for (const file of [13070, 13071, 13074, 13075, 12914, 12915, 11957, 11985, 11989, 11992, 11995, 12823]) {
    expect(clipGap(file)).not.toBeNull();
  }
  for (const kind of [2, 4, 6]) {
    const s = setup();
    expect(s.preview.positionPairs.sharedApron(kind, s.actor, s.receiver, s.match)).toBe(false);
    expect(s.preview.handoffReason).toBe(`Missing shared apron grapple kind ${kind}`);
  }
});

it.each([[58, 59], [60, 61], [89, 90]] as const)("reaches %i/%i as an explicit paired hook", (a, b) => {
  const s = setup();
  s.match.pair("carry", s.actor, a, s.receiver, b);
  s.tick();
  expect(s.preview.handoffState).toBe(a);
  expect(s.preview.handoffReason).toMatch(/^Missing /);
});
