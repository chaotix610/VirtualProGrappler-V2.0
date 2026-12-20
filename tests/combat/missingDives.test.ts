import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { resolveMatchDevFixture } from "../../src/data/combat/matchDevFixture";
import { ringGeometry } from "../../src/data/combat/movement";
import { diveRequiredFiles, MODEL_A_DIVE_PARAMS, RUNNING_DIVE_CHAINS_113 } from "../../src/data/combat/ropeApronDives";
import { singlesRosterEntries, singlesRosterRecord } from "../../src/data/combat/singlesRoster";
import { COMBAT_MODEL_ROOT_SCALE } from "../../src/data/combat/skeleton";
import { loadStrikeClips, strikeClipFiles } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import type { ResolvedMoveset } from "../../src/data/combat/types";
import { PerceptionAdapter } from "../../src/game/combat/cpu/perception";
import { angleDifference, distance, heading, rotate } from "../../src/game/combat/geometry";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { inTransition } from "../../src/game/combat/transitions";
import { STATE } from "../../src/game/combat/types";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad } from "../../src/game/VirtualController";
import type { VirtualInput } from "../../src/game/VirtualController";
import { createRuntimePerceptionPorts } from "../../src/ui/combat/matchBootstrap";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import type { CombatGap } from "../../src/ui/combat/strikePreview";

const entry = (id: string) => combatCatalog.wrestlers.find(w => w.profile.id === id)!;
const file = (w: Wrestler) => w.body!.animation!.clip.file;
const bytes = async (path: string) => {
  const data = await readFile(new URL(`../../${path}`, import.meta.url));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};

let clips: StrikeClipLibrary;
let austinRadii: readonly number[], akiRadii: readonly number[];
beforeAll(async () => {
  const owners = ["steve-austin", "chris-benoit", "chris-jericho", "edge", "essa-rios"];
  [clips, austinRadii, akiRadii] = await Promise.all([
    loadStrikeClips(owners.map(id => entry(id).moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", { rootScale: COMBAT_MODEL_ROOT_SCALE }, bytes),
    loadModelHitRadii("assets/characters/models/aki_man.glb", { rootScale: COMBAT_MODEL_ROOT_SCALE }, bytes),
  ]);
  await clips.load([16786, 16787, 16788, 16789]);
});

function overrideSlot(moveset: ResolvedMoveset, slot: number, actorFile: number | null): ResolvedMoveset {
  const slots = new Map(moveset.slots);
  if (actorFile === null) slots.delete(slot);
  else {
    const master = [...combatCatalog.masters.values()].find(row => row.actorFile === actorFile && !row.noAnimation)!;
    slots.set(slot, { slot, master: master.id, record: master.record, filledBy: "stored", continuationSlot: null, parentSlot: null });
  }
  return { ...moveset, slots };
}

function rig(id = "steve-austin", { cpu = false, override }: { cpu?: boolean; override?: readonly [number, number | null] } = {}) {
  const load = vi.fn(clips.load), gaps: CombatGap[] = [];
  const preview = new StrikePreview(clips, w => w.index === 0 ? austinRadii : akiRadii, f => clipDefinition(f).placement!,
    load, { onGap: gap => gaps.push(gap) }, ringGeometry);
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
  const pads = [new VirtualPad(), new VirtualPad()], owner = entry(id);
  const body = { position: { x: 0, y: MAT_HEIGHT, z: 0 }, yaw: 0, speed: 2 as const, movementStyle: 0 };
  const actor = match.addWrestler({ ...owner, moveset: override ? overrideSlot(owner.moveset, ...override) : owner.moveset,
    state: 1, source: pads[0], regions: preview.regions, body, control: { kind: cpu ? "cpu" : "human" } });
  const target = match.addWrestler({ ...entry("steve-austin"), state: 1, source: pads[1], regions: preview.regions, body });
  vi.spyOn(match.rng, "draw").mockReturnValue(999);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) match.update(); };
  const press = (input: VirtualInput) => {
    pads[0].setInput(input, true);
    pads[0].setInput(input, false);
  };
  const wait = async () => {
    for (let i = 0; i < 400 && preview.loadingMove; i++) await new Promise(resolve => setTimeout(resolve, 2));
    expect(preview.loadingMove).toBe(false);
    expect(gaps).toEqual([]);
  };
  return { actor, target, b: actor.body!, pads, preview, match, tick, press, wait, load, gaps };
}
type Rig = ReturnType<typeof rig>;

function place(s: Rig, w: Wrestler, code: number, z: number, yaw: number, x = 0): void {
  const b = w.body!;
  Object.assign(b.position, { x, z });
  b.loc.applyCode(code, b.position);
  b.loc.updateSides(b.position, b.pelvis);
  s.match.setState(w, STATE.STANDING);
  b.yaw = b.previousYaw = yaw;
  b.previousPosition = { ...b.position };
  b.commitPose(true);
}

function seat(s: Rig, actor: [number, number, number, number?], target: [number, number, number, number?]): void {
  place(s, s.actor, actor[0], actor[1], actor[2], actor[3]);
  place(s, s.target, target[0], target[1], target[2], target[3]);
  s.preview.motion.initializeFocus(s.match);
}

function layDown(s: Rig, z: number, yaw = 0): void {
  s.target.setEndPosture(20);
  s.match.setState(s.target, STATE.LYING);
  s.target.body!.rebasePelvis({ x: 0, z });
  s.target.body!.yaw = yaw;
  s.preview.timers.extendGetUp(s.target, 650);
}

function runningAt(s: Rig, bits: number, yaw = 0): void {
  // Set the run phase and geometry independently of the move input.
  Object.assign(s.b.run, { bits, direction: heading(yaw), corner: null, startedAt: s.match.tick });
  s.match.setState(s.actor, STATE.RUNNING);
  s.b.yaw = yaw;
}

async function launch(s: Rig, state: number, actorFile: number, record: number, slot: number): Promise<void> {
  s.tick();
  await s.wait();
  if (s.actor.state !== state) s.tick();
  expect([s.actor.state, file(s.actor), s.actor.frame]).toEqual([state, actorFile, 0]);
  expect(s.preview.activeMove(s.actor)).toMatchObject({ slot, record });
  expect(inTransition(s.actor)).toBe(false);
}

function finish(s: Rig): { clips: number[]; reactions: Set<number>; seam: number; vertical: number } {
  const leaf = s.actor.state, clips = [file(s.actor)], reactions = new Set<number>();
  let seam = Infinity, vertical = Infinity;
  for (let i = 0; i < 255 && s.actor.state === leaf; i++) {
    const endpoint = { ...s.b.pelvis };
    // Predict the final root-motion sample so the seam measures the clip switch, not its final stride.
    const animation = s.b.animation!;
    if (animation.rootMotion && animation.elapsed + 1 === animation.clip.length) {
      const from = animation.joints[0], to = animation.sample(animation.elapsed + 1)[0];
      const delta = rotate({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, s.b.yaw);
      endpoint.x += delta.x;
      endpoint.z += delta.z;
      endpoint.y += delta.y;
    }
    s.tick();
    reactions.add(s.target.state);
    if (s.actor.state !== leaf) {
      seam = distance(endpoint, s.b.pelvis);
      vertical = Math.abs(endpoint.y - s.b.pelvis.y);
    } else if (clips.at(-1) !== file(s.actor)) clips.push(file(s.actor));
  }
  expect(s.actor.state).not.toBe(leaf);
  expect(s.gaps).toEqual([]);
  return { clips, reactions, seam, vertical };
}

describe("running rope dives (113)", () => {
  it("stages both Baseball Slide clips, hits from step two and rises through 12157 on the mat", async () => {
    const s = rig();
    seat(s, [1, 56, 0], [2, 332, 180]);
    runningAt(s, 4);
    s.pads[0].setInput("a", true);
    s.tick();
    expect(s.actor.state).toBe(3);
    expect(s.load.mock.calls.map(([files]) => files)).toEqual([[16800], [16801]]);
    s.pads[0].setInput("a", false);
    await s.wait();
    s.tick();
    expect([s.actor.state, file(s.actor), s.actor.frame]).toEqual([113, 16800, 0]);
    expect(s.preview.activeMove(s.actor)).toMatchObject({ slot: 265, record: 1639 });
    expect(s.b.animation!.rootMotion).toBe(true);
    s.tick();
    expect([s.actor.state, s.actor.step, file(s.actor), s.preview.strikeEffects]).toEqual([113, 1, 16801, 0]);
    const result = finish(s);
    expect(result.reactions.has(45)).toBe(true);
    expect(s.preview.strikeEffects).toBe(1);
    expect([s.actor.state, file(s.actor), s.b.loc.bits, s.b.position.y]).toEqual([48, 12157, LOCATION.RING, MAT_HEIGHT]);
    expect(result.seam).toBeLessThan(2);
    expect(result.vertical).toBeLessThan(6);
  });

  it.each([[265, 4, 1644, 16784, 16785, 390], [266, 3, 1640, 16804, 16805, 370]] as const)(
    "Essa Rios slot %i plays both clips and lands on the floor with a continuous pelvis",
    async (slot, bits, record, first, second, targetZ) => {
      const s = rig("essa-rios");
      seat(s, [1, 56, 0], [2, targetZ, 180]);
      runningAt(s, bits);
      s.pads[0].setInput("a", true);
      await launch(s, 113, first, record, slot);
      const result = finish(s);
      expect(result.clips).toEqual([first, second]);
      expect(result.reactions.has(45)).toBe(true);
      expect([s.actor.state, s.b.loc.bits, s.b.position.y]).toEqual([49, LOCATION.FLOOR, 0]);
      expect(result.seam).toBeLessThan(2);
      expect(result.vertical).toBeLessThan(6);
    },
  );

  it.each([[1647, 16786], [1648, 16788]] as const)("record %i uses the 390 cm range and accepts a late press", async (record, first) => {
    const s = rig("steve-austin", { override: [265, first] });
    seat(s, [1, -171, 0], [2, 397, 180]);
    runningAt(s, 4);
    s.pads[0].setInput("a", true);
    s.tick();
    expect(s.load).not.toHaveBeenCalled();
    s.pads[0].setInput("a", false);
    s.tick();
    s.b.position.z = -143; // 373 cm: past the normal band, inside the fresh-press band.
    s.pads[0].setInput("a", true);
    await launch(s, 113, first, record, 265);
    expect(s.b.position.z).toBeCloseTo(-143);
  });

  it("a tilted stick after a rebound plays the single-clip fake and awards taunt Spirit without contact or miss", async () => {
    const s = rig("essa-rios");
    seat(s, [1, 56, 0], [2, 330, 180]);
    runningAt(s, 3);
    s.pads[0].setStick(0, 1);
    const taunts = vi.spyOn(s.preview.condition, "completeTaunt");
    const spirit = s.preview.spirit.snapshot(s.actor).spirit;
    await launch(s, 113, 16806, 1650, 267);
    expect(s.load.mock.calls.map(([files]) => files)).toEqual([[16806]]);
    const result = finish(s);
    expect(result.clips).toEqual([16806]);
    expect(s.preview.strikeEffects).toBe(0);
    expect(taunts).toHaveBeenCalledTimes(1);
    expect(s.preview.spirit.snapshot(s.actor).spirit).toBeGreaterThan(spirit);
    expect([s.b.loc.bits, s.b.position.y]).toEqual([LOCATION.RING, MAT_HEIGHT]);
  });
});

describe("rope plants and inward springboards (114, 115, 120)", () => {
  it("plants Jericho's Vaulting Body Press 111.8 cm inside the rope and corrects travel within the barricade", async () => {
    const s = rig("chris-jericho");
    seat(s, [1, 220, 0], [2, 435, 180]);
    expect(s.preview.motion.contactWalls(s.b).some(wall => wall.side === 0)).toBe(true);
    s.press("a"); // Facing the rope alone is sufficient for 268.
    await launch(s, 114, 16808, 1653, 268);
    expect(s.b.position.z).toBeCloseTo(118.2, 5);
    expect(s.b.animation!.rootMotion).toBe(true);
    const start = s.b.position.z, player = s.b.animation!;
    s.tick(29);
    const rootTravel = player.sample(29)[0].z - player.sample(0)[0].z;
    expect(s.b.position.z - start - rootTravel).toBeGreaterThan(10);
    expect(s.b.loc.bits).toBe(LOCATION.RING);
    const result = finish(s);
    expect(s.preview.strikeEffects).toBe(1);
    expect([s.actor.state, s.b.loc.bits, s.b.position.y]).toEqual([49, LOCATION.FLOOR, 0]);
    expect(s.b.pelvis.z).toBeGreaterThan(300);
    expect(Math.max(...s.b.joints.map(joint => joint.z))).toBeLessThan(530);
    expect(result.seam).toBeLessThan(2);
  });

  it("an empty Austin 268 loads nothing and falls through to a normal grab attempt", () => {
    const s = rig();
    seat(s, [1, 220, 0], [2, 405, 180]);
    s.press("a");
    s.tick();
    expect(s.actor.state).toBe(STATE.GRAPPLE_ATTEMPT);
    expect(s.preview.turnbuckle.activeMove(s.actor)).toBeNull();
    expect(s.load).not.toHaveBeenCalled();
    expect(s.gaps).toEqual([]);
  });

  it("Jericho's 269 faces out at rope contact and flies inward to a lying target", async () => {
    const s = rig("chris-jericho");
    seat(s, [1, 220, 0], [1, 120, 0]);
    layDown(s, 120);
    s.pads[0].setInput("up", true);
    s.press("a");
    await launch(s, 115, 16812, 1656, 269);
    expect([s.b.animation!.rootMotion, s.b.yaw]).toEqual([false, 0]);
    expect(s.b.position.z).toBeCloseTo(180.3, 5);
    s.pads[0].setInput("up", false);
    const result = finish(s);
    expect(result.reactions.has(99)).toBe(true);
    expect(s.preview.strikeEffects).toBe(1);
    expect(s.b.pelvis.z).toBeLessThan(120);
    expect([s.actor.state, s.b.loc.bits, s.b.position.y]).toEqual([49, LOCATION.RING, MAT_HEIGHT]);
  });

  it.each([["chris-jericho", 1678, 16880], ["edge", 1677, 16881]] as const)(
    "%s rebounds and uses 278 from the next rope to hit inward",
    async (id, record, actorFile) => {
      const s = rig(id);
      seat(s, [1, -182, 180], [1, 150, 0, 125]);
      s.pads[0].setInput("down", true);
      s.press("cDown");
      s.tick();
      s.pads[0].setInput("down", false);
      for (let i = 0; i < 45 && (s.actor.state !== 3 || s.b.run.ropes === 0); i++) s.tick();
      expect([s.actor.state, s.b.run.ropes]).toEqual([3, 1]);
      for (let i = 0; i < 45 && s.b.position.z < 110; i++) s.tick();
      expect(s.b.position.z).toBeGreaterThanOrEqual(110);
      expect([s.actor.state, s.b.run.bits & 0xA]).toEqual([3, 2]);
      // The focus is placed along the springboard ray after the run has approached the rope.
      place(s, s.target, 1, 230 - 80, 0, 0);
      s.press("a");
      await launch(s, 120, actorFile, record, 278);
      expect([s.b.animation!.rootMotion, Math.abs(angleDifference(s.b.yaw, 0))]).toEqual([false, 0]);
      expect(s.b.position.z).toBeCloseTo(180.3, 5);
      const result = finish(s);
      expect(result.reactions.has(45)).toBe(true);
      expect(s.preview.strikeEffects).toBe(1);
      expect(s.b.pelvis.z).toBeLessThan(150);
      expect([s.actor.state, s.b.loc.bits, s.b.position.y]).toEqual([49, LOCATION.RING, MAT_HEIGHT]);
    },
  );
});

describe("apron running and slingshots (118, 119)", () => {
  it.each([null, "down", "up"] as const)("refuses C-Down on the apron with %s input", direction => {
    const s = rig();
    seat(s, [3, 265, 180], [2, 410, 180]);
    if (direction) s.pads[0].setInput(direction, true);
    s.press("cDown");
    s.tick();
    expect([s.actor.state, file(s.actor), s.b.position.z]).toEqual([1, 11745, 265]);
  });

  it.each([["right", 1], ["left", -1]] as const)("runs %s at 12 cm per update and stops at the track limit", (input, sign) => {
    const s = rig();
    seat(s, [3, 265, 180], [2, 415, 180]);
    s.pads[0].setInput(input, true);
    s.press("cDown");
    s.tick();
    expect([s.actor.state, file(s.actor), s.b.yaw, s.b.position.x, s.b.position.z]).toEqual([3, 11839, sign * 90, sign * 12, 265]);
    s.pads[0].setInput(input, false);
    s.tick(13);
    expect(s.b.position.x).toBeCloseTo(sign * 168);
    s.tick();
    expect([s.actor.state, file(s.actor), s.b.yaw, s.b.position.x, s.b.position.z]).toEqual([1, 11745, 180, sign * 178, 265]);
  });

  it("climbs at the limit while Run is held, and realigns inward on a voluntary stop", () => {
    const climb = rig();
    seat(climb, [3, 265, 180, 160], [1, 110, 0]);
    climb.pads[0].setInput("right", true);
    climb.pads[0].setInput("cDown", true);
    climb.tick(2);
    expect([climb.actor.state, climb.b.position.x, climb.b.position.z]).toEqual([10, 178, 265]);
    const stop = rig();
    seat(stop, [3, 265, 180], [2, 415, 180]);
    stop.pads[0].setInput("right", true);
    stop.press("cDown");
    stop.tick();
    stop.pads[0].setInput("right", false);
    stop.press("cDown");
    stop.tick();
    expect([stop.actor.state, file(stop.actor), stop.b.yaw, stop.b.position.x]).toEqual([1, 11745, 180, 12]);
  });

  it.each([["steve-austin", 1665, 16822, 460, -15], ["chris-benoit", 1666, 16824, 465, 95]] as const)(
    "%s runs along the apron, dives outward and clears the skirt", async (id, record, actorFile, targetZ, correction) => {
      const s = rig(id);
      seat(s, [3, 265, 180], [2, targetZ, 180, 12]);
      s.pads[0].setInput("right", true);
      s.press("cDown");
      s.tick();
      s.pads[0].setInput("right", false);
      s.pads[0].setInput("a", true);
      await launch(s, 118, actorFile, record, 272);
      expect([s.b.position.x, s.b.position.z, s.b.loc.bits]).toEqual([12, 265, LOCATION.APRON]);
      expect(Math.abs(angleDifference(s.b.yaw, 0))).toBeLessThan(20);
      // Compare the full correction against authored root displacement.
      const player = s.b.animation!, stop = combatCatalog.timings.get(actorFile)!.rawBytes[12], yaw = s.b.yaw;
      s.tick(stop);
      const first = player.sample(0)[0], last = player.sample(stop)[0];
      const extracted = rotate({ x: last.x - first.x, y: 0, z: last.z - first.z }, yaw);
      const shift = rotate({ x: s.b.position.x - 12 - extracted.x, y: 0, z: s.b.position.z - 265 - extracted.z }, -yaw);
      expect(shift.z).toBeCloseTo(correction);
      const result = finish(s);
      expect(result.seam).toBeLessThan(2);
      expect(s.preview.strikeEffects).toBe(1);
      expect([s.actor.state, s.b.loc.bits, s.b.position.y]).toEqual([49, LOCATION.FLOOR, 0]);
      expect(s.b.pelvis.z).toBeGreaterThan(310);
    },
  );

  it.each([["chris-jericho", 273, 1670, 16873, 110, 45], ["chris-jericho", 274, 1675, 16877, 140, 99],
    ["essa-rios", 275, 1672, 16874, 105, 45]] as const)(
    "%s slot %i clears the ropes into the ring and rises from a kneel",
    async (id, slot, record, actorFile, targetZ, reaction) => {
      const s = rig(id);
      seat(s, [3, 265, 180], [1, targetZ, 0]);
      if (reaction === 99) layDown(s, targetZ);
      if (slot === 275) {
        s.preview.spirit.set(s.actor, { mode: "special" });
        s.b.special = true;
      }
      s.pads[0].setInput("down", true);
      s.press("a");
      await launch(s, 119, actorFile, record, slot);
      expect(s.b.position.z).toBeCloseTo(slot === 274 ? 254 : 256.8);
      expect(Math.abs(angleDifference(s.b.yaw, 180))).toBeLessThan(30);
      const result = finish(s);
      expect(result.reactions.has(reaction)).toBe(true);
      expect(s.preview.strikeEffects).toBe(1);
      expect([s.actor.state, file(s.actor), s.b.loc.bits, s.b.position.y]).toEqual([48, 12157, LOCATION.RING, MAT_HEIGHT]);
      expect(result.seam).toBeLessThan(2);
      expect(s.b.pelvis.z).toBeLessThan(190);
    },
  );
});

describe("dive input, reactions and staging", () => {
  it("a guard facing the slingshot ducks with 12105 and takes no damage", async () => {
    const s = rig("chris-jericho");
    seat(s, [3, 265, 180], [1, 110, 0]);
    s.pads[1].setInput("r", true);
    s.preview.combat.guard.start(s.target, s.match);
    s.pads[0].setInput("down", true);
    s.press("a");
    await launch(s, 119, 16873, 1670, 273);
    for (let i = 0; i < 43 && s.target.step !== 3; i++) s.tick();
    expect([s.target.state, s.target.step, file(s.target)]).toEqual([76, 3, 12105]);
    finish(s);
    expect(s.preview.strikeEffects).toBe(0);
    expect(s.preview.condition.snapshot(s.target).health).toBe(255);
  });

  it("a dazed target hit from behind rolls away in 104 after a timed A press", async () => {
    async function dazed(pressAt?: number) {
      const s = rig("chris-jericho");
      seat(s, [3, 265, 180], [1, 110, 180]);
      s.preview.condition.set(s.target, { health: 40 });
      s.preview.timers.startStun(s.target, { type: 2 });
      s.match.setState(s.target, STATE.DOUBLED_OVER);
      s.pads[0].setInput("down", true);
      s.press("a");
      await launch(s, 119, 16873, 1670, 273);
      let elapsed = 0;
      for (; elapsed < 43 && ![45, 104].includes(s.target.state); elapsed++) {
        s.target.body!.yaw = 180;
        if (pressAt === elapsed) s.pads[1].setInput("a", true);
        const roll = pressAt === elapsed ? vi.spyOn(s.match.rng, "roll").mockReturnValue(true) : null;
        s.tick();
        roll?.mockRestore();
      }
      return { s, elapsed };
    }
    const normal = await dazed();
    expect(normal.s.target.state).toBe(45);
    const reversed = await dazed(normal.elapsed - 1);
    expect(reversed.s.target.state).toBe(104);
    finish(reversed.s);
    expect(reversed.s.preview.strikeEffects).toBe(0);
    expect(reversed.s.preview.condition.snapshot(reversed.s.target).health).toBe(40);
  });

  it("a staged request is cancelled if its focused wrestler changes surface or its own state entry ends", async () => {
    const outside = rig("chris-jericho");
    seat(outside, [1, 220, 0], [2, 425, 180]);
    outside.press("a");
    outside.tick();
    expect(outside.load).toHaveBeenCalledWith([16808]);
    await outside.wait();
    place(outside, outside.target, 1, 95, 0);
    outside.tick();
    expect(outside.actor.state).toBe(1);
    expect(outside.preview.turnbuckle.activeMove(outside.actor)).toBeNull();

    const stale = rig();
    seat(stale, [1, 56, 0], [2, 332, 180]);
    runningAt(stale, 4);
    stale.pads[0].setInput("a", true);
    stale.tick();
    expect(stale.load).toHaveBeenCalledWith([16801]);
    await stale.wait();
    stale.pads[0].setInput("a", false);
    stale.match.setState(stale.actor, STATE.STANDING);
    runningAt(stale, 4);
    stale.tick();
    expect(stale.actor.state).toBe(3);
    expect(stale.preview.turnbuckle.activeMove(stale.actor)).toBeNull();
  });

  it.each([
    [113, 1, 56, 2, 330, "running"], [114, 1, 220, 2, 425, "standing"],
    [115, 1, 220, 1, 120, "lying"], [118, 3, 265, 2, 450, "running"],
    [119, 3, 265, 1, 110, "standing"], [120, 1, 119, 1, 145, "running"],
  ] as const)("state %i is perceived as an attack and stays human-only", (leaf, code, z, targetCode, targetZ, trigger) => {
    const s = rig("chris-jericho", { cpu: true });
    seat(s, [code, z, code === 3 ? 180 : 0], [targetCode, targetZ, 0]);
    if (trigger === "running") runningAt(s, leaf === 120 ? 3 : 4, code === 3 ? 90 : 0);
    if (trigger === "lying") layDown(s, targetZ);
    if (leaf === 115 || leaf === 119) s.pads[0].setInput(leaf === 115 ? "up" : "down", true);
    s.pads[0].setInput("a", true);
    s.tick();
    expect(s.actor.state).not.toBe(leaf);
    expect(s.load).not.toHaveBeenCalled();
    s.actor.commitState(leaf, 0);
    const facts = new PerceptionAdapter().snapshotFacts(s.target, s.match, createRuntimePerceptionPorts(s.preview, null));
    expect([facts.focusIndex, facts.focus?.visible.actionId, facts.focus?.visible.phase]).toEqual([s.actor.index, leaf, "attack"]);
    expect(inTransition(s.actor)).toBe(false);
  });

  it("preserves the 537 Match Dev / 914 Singles startup sets and stages the dive dependencies on demand", () => {
    const fixture = resolveMatchDevFixture().startupClipFiles;
    const singles = strikeClipFiles(singlesRosterEntries().map(({ id }) => singlesRosterRecord(id).moveset), combatCatalog);
    expect(fixture).toHaveLength(537);
    expect(singles).toHaveLength(914);
    expect(RUNNING_DIVE_CHAINS_113.size).toBe(11);
    expect(MODEL_A_DIVE_PARAMS.size).toBe(15);
    const records = new Set([...RUNNING_DIVE_CHAINS_113.keys(), ...MODEL_A_DIVE_PARAMS.keys(), 1650, 1651, 1656, 1677, 1678]);
    for (const master of combatCatalog.masters.values()) {
      if (!records.has(master.record)) continue;
      for (const required of diveRequiredFiles(master.record, master.actorFile)) {
        expect(fixture).not.toContain(required);
        expect(singles).not.toContain(required);
      }
    }
  });
});
