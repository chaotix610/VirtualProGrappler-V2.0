import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition, clipLoader, loadLocomotionClips } from "../../src/data/combat/animations";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { moveRecords } from "../../src/data/combat/records";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { ClipLibrary } from "../../src/game/combat/animation";
import { wallSphere } from "../../src/game/combat/collision";
import { angleDifference, cornerApproach, distance, rotate, unit } from "../../src/game/combat/geometry";
import type { Vec3 } from "../../src/game/combat/geometry";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { Reactions } from "../../src/game/combat/reactions";
import { HIT } from "../../src/game/combat/reactionRules";
import { strikeCandidates } from "../../src/game/combat/strikeGeometry";
import { inTransition } from "../../src/game/combat/transitions";
import { CORNER_STAGGER_STEP } from "../../src/game/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";

let clips: ClipLibrary;
beforeAll(async () => {
  const readClip = async (path: string) => {
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  };
  const movement = await loadLocomotionClips(readClip);
  const load = clipLoader(readClip);
  const [backward, forward] = await Promise.all([load(12543), load(12544)]);
  clips = { get: file => file === 12543 ? backward : file === 12544 ? forward : movement.get(file) };
});

const sides = [
  { yaw: 0, out: "up", into: "down", along: "right" },
  { yaw: 90, out: "right", into: "left", along: "down" },
  { yaw: 180, out: "down", into: "up", along: "left" },
  { yaw: 270, out: "left", into: "right", along: "up" },
] as const;

function poseGap(a: readonly Vec3[], b: readonly Vec3[]): number {
  return Math.max(...a.map((j, i) => Math.hypot(j.x - b[i].x, j.y - b[i].y, j.z - b[i].z)));
}

function setup(code = 1, point = { x: 0, y: MAT_HEIGHT, z: 0 }, yaw = 0) {
  const gaps: string[] = [];
  let stun = 100;
  const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips,
    positionalStunRemaining: () => stun, missingPosition: (_w, gap) => gaps.push(gap) });
  motion.setActions({ running: (w, m) => {
    if (!(w.pad.pressed & BUTTON.L)) return false;
    const duck = motion.prepareRunningDuck(w, m);
    duck?.();
    return Boolean(duck);
  } });
  const damage = vi.fn();
  const reactions = new Reactions({ states: motion.states, clips, condition: () => ({ health: 255, spirit: 50, special: false }),
    damage, freshCut: () => {}, afterUpdate: (w, m) => motion.physics(w, m),
    positionalHit: (w, stagger, applyDamage) => motion.queuePositionalHit(w, stagger, applyDamage) });
  motion.states.define({ id: 51, name: "doubled over", parent: "Stunned", update() {} });
  const match = new Match({ seed: 42n, states: motion.states, animation: { samplePose: w => motion.samplePose(w) } });
  const pad = new VirtualPad();
  const w = match.addWrestler({ state: 0, source: pad, body: { position: point, yaw, speed: 2, movementStyle: 0 } });
  const b = w.body!;
  b.loc.applyCode(code, b.position);
  match.setState(w, 1);
  motion.initializeFocus(match);
  const step = (count = 1) => { for (let i = 0; i < count; i++) match.update(); };
  return { match, motion, pad, w, b, step, gaps, reactions, damage, expire: () => { stun = 0; },
    file: () => b.animation!.clip.file };
}

const routes = [
  { name: "ring to apron", from: 1, to: LOCATION.APRON, radial: 170, inward: false, hold: 7, state: 110, files: [12109, 12110] },
  { name: "ring to floor", from: 1, to: LOCATION.FLOOR, radial: 170, inward: false, hold: 8, state: 110, files: [12109, 12111] },
  { name: "apron to floor", from: 3, to: LOCATION.FLOOR, radial: 265, inward: false, hold: 0, state: 110, files: [12128] },
  { name: "apron to ring", from: 3, to: LOCATION.RING, radial: 265, inward: true, hold: 0, state: 111, files: [12122] },
  { name: "floor to apron", from: 2, to: LOCATION.APRON, radial: 354, inward: true, hold: 0, state: 111, files: [12119, 12120] },
  { name: "floor to ring", from: 2, to: LOCATION.RING, radial: 354, inward: true, hold: 8, state: 111, files: [12119, 12121] },
] as const;

describe.each(sides)("ring transit on the $yaw° side", side => {
  it.each(routes)("$name uses $files at the 8-update threshold", route => {
    const startYaw = side.yaw + (route.inward ? 180 : 0);
    const { b, w, pad, step, file } = setup(route.from, rotate({ x: 0, y: 0, z: route.radial }, side.yaw), startYaw);
    pad.setInput(route.inward ? side.into : side.out, true);
    step(18);
    pad.setInput("cUp", true);
    if (!route.hold) pad.setInput("cUp", false);
    step();
    expect([w.state, file(), w.frame]).toEqual([route.state, route.files[0], 0]);
    const oldY = b.position.y;
    if (route.hold) step(route.hold - 1);
    pad.clear();
    const [first, second] = route.files;
    if (second) {
      const initialClip = clips.get(first);
      step(initialClip.length - w.frame - 1);
      const before = b.joints;
      step();
      expect([w.state, w.step, file(), w.frame]).toEqual([route.state, 1, second, 0]);
      const authored = poseGap(initialClip.frames[initialClip.length - 1], clips.get(second).frames[0]);
      expect(poseGap(before, b.joints)).toBeCloseTo(authored, 4);
      expect(authored).toBeGreaterThanOrEqual(3.4);
      // In the engine this comparison also spans the last update of step 1.
      expect(authored).toBeLessThanOrEqual(13.3);
      expect(b.position.y).toBe(oldY);
    }
    step(clips.get(file()).length - w.frame - 1);
    const before = b.joints;
    step();
    expect(b.loc.bits).toBe(route.to);
    const matRelativeY = b.position.y - MAT_HEIGHT;
    expect(matRelativeY).toBe(route.to === LOCATION.FLOOR ? -90 : 0);
    if (oldY !== b.position.y) {
      expect(Math.abs(oldY - b.position.y)).toBe(90);
      const verticalGap = Math.max(...before.map((point, i) => Math.abs(point.y - b.joints[i].y)));
      expect(verticalGap).toBeLessThan(12);
    }
    if (route.to === LOCATION.APRON) {
      expect(w.state).toBe(1);
      expect(file()).toBe(11745);
      expect(b.animation).toMatchObject({ loop: true, rootMotion: false });
      expect(angleDifference(b.yaw, side.yaw + 180)).toBeCloseTo(0);
      expect(rotate(b.position, -side.yaw).z).toBeCloseTo(265);
    } else {
      expect(w.state).toBe(48);
      step();
      expect(w.state).toBe(1);
    }
  });

  it("walks both directions on the straight apron track at 3 units per update", () => {
    const { b, pad, step, file } = setup(3, rotate({ x: 0, y: 0, z: 265 }, side.yaw), side.yaw);
    expect(file()).toBe(11745);
    pad.setInput(side.along, true);
    step(4);
    expect(rotate(b.position, -side.yaw).x).toBeCloseTo(12);
    expect(file()).toBe(11757);
    step(16);
    expect(rotate(b.position, -side.yaw).x).toBeCloseTo(60);
    expect(rotate(b.position, -side.yaw).z).toBeCloseTo(265);
    expect(angleDifference(b.yaw, side.yaw + 180)).toBeCloseTo(0);
    pad.clear();
    step();
    expect(file()).toBe(11745);
    const reverse = sides[(sides.indexOf(side) + 2) % 4].along;
    pad.setInput(reverse, true);
    step(40);
    expect(rotate(b.position, -side.yaw).x).toBeCloseTo(-60);
    expect(rotate(b.position, -side.yaw).z).toBeCloseTo(265);
    expect(file()).toBe(11754);
  });

  it("slides into the ring while the runner holds Run at skirt contact", () => {
    const { b, w, pad, step, file } = setup(2, rotate({ x: 0, y: 0, z: 380 }, side.yaw), side.yaw + 180);
    pad.setInput(side.into, true);
    pad.setInput("cDown", true);
    for (let i = 0; i < 12 && w.state !== 155; i++) step();
    expect([w.state, file(), b.loc.bits]).toEqual([155, 11853, LOCATION.FLOOR]);
    step(34);
    const before = b.joints;
    step();
    expect([w.state, b.loc.bits, b.position.y - MAT_HEIGHT]).toEqual([48, LOCATION.RING, 0]);
    expect(poseGap(before, b.joints)).toBeLessThan(12);
  });
});

it.each([[12109, 12110], [12109, 12111], [12119, 12120], [12119, 12121]])(
  "keeps the %i → %i shared origin at headings 0°, 90°, 180° and 275°", (first, second) => {
    for (const yaw of [0, 90, 180, 275]) {
      const player = new AnimationPlayer(clips.get(first), false, true);
      const base = { x: 17, y: 90, z: -28 };
      const world = (p: AnimationPlayer) => p.localJoints().map(joint => {
        const rotated = rotate(joint, yaw);
        return { x: rotated.x + base.x, y: rotated.y + base.y, z: rotated.z + base.z };
      });
      const advance = () => {
        const delta = rotate(player.advance(), yaw);
        base.x += delta.x; base.z += delta.z;
      };
      for (let i = 0; i < player.clip.length - 1; i++) advance();
      const before = world(player);
      advance();
      const next = clips.get(second);
      const rebased = world(player.continueWith(next));
      const authored = poseGap(world(player), rebased);
      expect(authored).toBeCloseTo(poseGap(player.joints, next.frames[0]), 4);
      expect(authored).toBeGreaterThanOrEqual(3.4);
      expect(authored).toBeLessThanOrEqual(10.4);
      expect(poseGap(before, rebased)).toBeLessThanOrEqual(13.3);
      expect(poseGap(before, world(new AnimationPlayer(next, false, true)))).toBeGreaterThan(44);
    }
  },
);

it("locks a running C-Up exit to the apron even when C-Up is held", () => {
  const { b, w, pad, step, file } = setup(1, { x: 0, y: 90, z: 155 });
  pad.setInput("up", true);
  pad.setInput("cDown", true);
  step();
  expect(w.state).toBe(3);
  for (let i = 0; i < 8 && w.state === 3; i++) step();
  expect(w.state).toBe(4);
  pad.setInput("cUp", true);
  step();
  expect([w.state, file()]).toEqual([110, 12109]);
  step(24);
  expect(file()).toBe(12110);
  step(33);
  expect([w.state, b.loc.bits, file()]).toEqual([1, LOCATION.APRON, 11745]);
});

it.each([true, false])("resumes a diagonal slide-in toward the ring corner only when Run stays held (%s)", held => {
  const { b, w, pad, step } = setup(2, { x: 0, y: 0, z: 380 }, 135);
  pad.setInput("down", true);
  pad.setInput("right", true);
  pad.setInput("cDown", true);
  for (let i = 0; i < 12 && w.state !== 155; i++) step();
  expect(w.state).toBe(155);
  pad.setInput("cDown", held);
  step(35);
  expect(b.loc.bits).toBe(LOCATION.RING);
  expect(w.state).toBe(held ? 3 : 48);
  if (held) {
    expect(b.run.corner).toBe(1);
    const corner = cornerApproach(ringGeometry.corners[1], 30);
    expect(b.run.direction).toEqual(unit({ x: corner.x - b.position.x, z: corner.z - b.position.z }));
  }
});

it.each([0, 90, 180, 275])("plays running L for 25 updates and reverses the %i° run line", yaw => {
  const { b, w, pad, match, step, file } = setup(1, rotate({ x: 0, y: 90, z: -70 }, yaw), yaw);
  pad.setInput("cDown", true);
  step();
  const start = { ...b.position };
  pad.setInput("l", true);
  step();
  expect([w.state, w.step, file(), w.frame]).toEqual([3, 4, 11850, 0]);
  pad.clear();
  step(9);
  expect([file(), w.frame]).toEqual([11850, 9]);
  const before = b.joints;
  step();
  expect([w.state, w.step, file(), w.frame]).toEqual([3, 4, 11851, 0]);
  expect(poseGap(clips.get(11850).frames[10], clips.get(11851).frames[0])).toBeCloseTo(7.9, 0);
  expect(poseGap(before, b.joints)).toBeLessThan(18.4);
  step(14);
  expect([file(), w.frame]).toEqual([11851, 14]);
  step();
  const travel = rotate({ x: b.position.x - start.x, y: 0, z: b.position.z - start.z }, -yaw);
  expect(travel.z).toBeCloseTo(137.5, 0);
  expect(Math.abs(travel.x)).toBeCloseTo(5.5, 0);
  expect(angleDifference(b.yaw, yaw + 180)).toBeCloseTo(0);
  expect([w.state, match.engagements.length]).toEqual([48, 0]);
  step();
  expect(w.state).toBe(1);
});

it("keeps L on the whipped runner path", () => {
  const { b, w, pad, step } = setup();
  pad.setInput("cDown", true);
  step();
  b.run.bits |= 0x20;
  pad.setInput("l", true);
  step();
  expect([w.state, w.step, b.animation!.clip.file]).toEqual([3, 0, 11835]);
});

it("contains the floor at the skirt, steps, barricades, aisle and table", () => {
  const geometry = ringGeometry.ringside!;
  expect(geometry.posts).toHaveLength(4);
  expect(geometry.walls.filter(wall => wall.type === 0x10)).toHaveLength(4);
  const wallCases = [
    { x: 0, z: 370, direction: "down", axis: "z", min: 310, max: 340 },
    { x: 440, z: 0, direction: "right", axis: "x", min: 465, max: 500 },
    { x: 210, z: 400, direction: "up", axis: "z", min: 470, max: 500 },
    { x: 0, z: 550, direction: "up", axis: "z", min: 740, max: 770 },
    { x: 0, z: 630, direction: "right", axis: "x", min: 74, max: 110 },
    { x: 350, z: -540, direction: "down", axis: "z", min: -660, max: -620 },
    { x: 0, z: -400, direction: "down", axis: "z", min: -500, max: -460 },
  ] as const;
  for (const { x, z, direction, axis, min, max } of wallCases) {
    const { b, pad, step } = setup(2, { x, y: 0, z });
    pad.setInput(direction, true);
    step(110);
    const { center } = wallSphere(b.position, b.joints, 30);
    expect(center[axis], `${x}, ${z}, ${direction}`).toBeGreaterThanOrEqual(min - .01);
    expect(center[axis], `${x}, ${z}, ${direction}`).toBeLessThanOrEqual(max + .01);
    expect(b.loc.bits).toBe(LOCATION.FLOOR);
  }
  const { b, pad, step } = setup(2, { x: 410, y: 0, z: 410 }, 225);
  pad.setInput("down", true);
  pad.setInput("left", true);
  step(25);
  const { center, radius } = wallSphere(b.position, b.joints, 30);
  expect(b.loc.touched).toContain(geometry.walls.find(wall => wall.flags === 0x28)!.id);
  expect((center.x + center.z - 693) / Math.SQRT2).toBeGreaterThanOrEqual(radius - .01);
});

it("reports a step route only past the apron trigger at a steps corner", () => {
  const { b, pad, step, gaps } = setup(3, { x: 173, y: 90, z: 265 });
  pad.setInput("right", true);
  pad.setInput("cUp", true);
  step();
  expect(gaps).toEqual([]);
  expect(b.position.x).toBe(176);
  pad.setInput("cUp", false);
  step();
  pad.setInput("cUp", true);
  step();
  expect(gaps).toEqual(["apron step transit"]);
});

it("anchors the rope lean, plays its hit, then exits through 48", () => {
  const { b, w, match, motion, step, file, expire } = setup(1, { x: 15, y: 90, z: 195 });
  match.setState(w, 23);
  expect(file()).toBe(12147);
  step(19);
  expect(file()).toBe(12148);
  expect((b.joints[8].z + b.joints[16].z) / 2).toBeCloseTo(230);
  expect(Math.abs(b.joints[8].y - ringGeometry.walls[0].yMax)).toBeLessThan(12);
  expect(motion.queuePositionalHit(w, false, () => false)).toBe(true);
  step();
  expect(file()).toBe(12150);
  step(20);
  expect(file()).toBe(12148);
  expire();
  step();
  expect(file()).toBe(12149);
  step(20);
  expect([w.state, file()]).toEqual([48, 12519]);
});

it.each([[7, 12056, 12058], [8, 12057, 12059]])("uses the code-%i corner loop and corresponding exit", (code, loop, exit) => {
  const { b, w, match, motion, step, file, expire } = setup(1, { x: 195, y: 90, z: 194 });
  w.setEndPosture(code);
  match.setState(w, 24);
  expect(distance(b.position, ringGeometry.corners[0])).toBeCloseTo(56.6);
  if (code === 7) {
    expect(file()).toBe(12052);
    expect(inTransition(w)).toBe(true);
    step(14);
  }
  expect([file(), b.animation!.rootMotion]).toEqual([loop, false]);
  expect(inTransition(w)).toBe(false);
  expect(motion.queuePositionalHit(w, false, () => false)).toBe(true);
  step();
  expect(file()).toBe(12050);
  step(5);
  expect(file()).toBe(loop);
  expire();
  step();
  expect(file()).toBe(exit);
  expect(inTransition(w)).toBe(true);
  step(clips.get(exit).length - 1);
  expect(w.state).toBe(48);
});

it("dispatches the 12060 corner stagger toward the ring center in state 53 before doubled over", () => {
  const { b, w, match, motion, step, file } = setup(1, { x: 191, y: 90, z: 191 });
  match.setState(w, 24);
  step(14);
  motion.queuePositionalHit(w, true, () => false);
  step(6);
  expect([w.state, w.step, file()]).toEqual([53, CORNER_STAGGER_STEP, 12060]);
  step(clips.get(12060).length);
  expect(w.state).toBe(51);
  expect(distance(b.position, { x: 0, z: 0 })).toBeLessThan(20);
});

it.each([
  { x: 0, z: 169, yaw: 180, behind: false, state: 23, file: 12147, loop: 12148, hit: 12150 },
  { x: 171, z: 171, yaw: 25, behind: true, state: 24, file: 12052, loop: 12056, hit: 12050 },
])("routes a strike stagger into state $state and defers the positional hit's damage", route => {
  const { w, match, reactions, damage, step, file } = setup(1, { x: route.x, y: 90, z: route.z }, route.yaw);
  const attacker = match.addWrestler({ state: 1, body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
  const rng = vi.spyOn(match.rng, "draw").mockReturnValue(100);
  const record = moveRecords.get(32)!;
  reactions.receive(attacker, w, HIT.STRONG, record, route.behind, match);
  expect(w.state).toBe(53);
  for (let i = 0; i < 20 && w.state === 53; i++) step();
  expect([w.state, file()]).toEqual([route.state, route.file]);
  expect(damage).toHaveBeenCalledTimes(1);
  expect(strikeCandidates(attacker, match.wrestlers)).not.toContain(w);
  for (let i = 0; i < 20 && file() === route.file; i++) step();
  expect(file()).toBe(route.loop);
  expect(strikeCandidates(attacker, match.wrestlers)).toContain(w);
  rng.mockReturnValue(0);
  reactions.receive(attacker, w, HIT.WEAK, record, false, match);
  expect(damage).toHaveBeenCalledTimes(1);
  step();
  expect([w.state, file()]).toEqual([route.state, route.hit]);
  expect(damage).toHaveBeenCalledTimes(2);
});

it("registers 112 among the ring transits", () => {
  const { match } = setup();
  expect(match.states.isIn(112, "Moving.RingTransit")).toBe(true);
});

it("uses the reviewed catalog identities and CSV clocks for the four additions", () => {
  expect([11745, 11850, 11851, 12052].map(file => {
    const clip = clipDefinition(file);
    return [clip.id, clip.timingSource, clip.length];
  })).toEqual([
    ["unnamed-11745", "engine-csv", 24], ["unnamed-11850", "engine-csv", 25],
    ["unnamed-11851", "engine-csv", 15], ["stuck-in-the-corner-12052", "engine-csv", 14],
  ]);
});
