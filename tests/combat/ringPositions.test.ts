import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition, clipGap } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { loadModelHitRadii } from "../../src/data/combat/hitRadii";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { singlesRosterRecord } from "../../src/data/combat/singlesRoster";
import { COMBAT_MODEL_ROOT_SCALE } from "../../src/data/combat/skeleton";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import { AnimationPlayer } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { buildCapabilityCertificate, legalActions } from "../../src/game/combat/cpu/actions";
import { CpuController } from "../../src/game/combat/cpu/controller";
import { PerceptionAdapter } from "../../src/game/combat/cpu/perception";
import { MatchDirector } from "../../src/game/combat/director/MatchDirector";
import * as frontLockup from "../../src/game/combat/frontLockup";
import { angleDifference, bearing, distance, heading, rotate } from "../../src/game/combat/geometry";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Match } from "../../src/game/combat/Match";
import { strikeCandidates } from "../../src/game/combat/strikeGeometry";
import { inTransition } from "../../src/game/combat/transitions";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad } from "../../src/game/VirtualController";
import { createRuntimePerceptionPorts } from "../../src/ui/combat/matchBootstrap";
import { StrikePreview } from "../../src/ui/combat/strikePreview";

const roster = combatCatalog.wrestlers.slice(0, 2);
const bytes = async (path: string) => {
  const data = await readFile(new URL(`../../${path}`, import.meta.url));
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};
const normalized = { rootScale: COMBAT_MODEL_ROOT_SCALE };
let clips: StrikeClipLibrary;
let austinRadii: readonly number[];
let akiRadii: readonly number[];
let chynaRadii: readonly number[];
let cactusRadii: readonly number[];
let legacyRadii: readonly number[];
beforeAll(async () => {
  [clips, austinRadii, akiRadii, chynaRadii, cactusRadii, legacyRadii] = await Promise.all([
    loadStrikeClips(roster.map(w => w.moveset), combatCatalog, bytes),
    loadModelHitRadii("assets/characters/models/steve_austin.glb", normalized, bytes),
    loadModelHitRadii("assets/characters/models/aki_man.glb", normalized, bytes),
    loadModelHitRadii("assets/characters/models/chyna.glb", normalized, bytes),
    loadModelHitRadii("assets/characters/models/cactus_jack.glb", normalized, bytes),
    loadModelHitRadii("assets/characters/models/legacy/aki_man_2x.glb", bytes),
  ]);
});

function setup(style = 0, reverseRoster = false, radius: number | ((w: Wrestler) => readonly number[]) = 0, directed = false, actorId?: string) {
  const load = vi.fn(clips.load);
  const fixed = typeof radius === "number" ? Array(19).fill(radius) : null;
  const radii = fixed ? () => fixed : radius as (w: Wrestler) => readonly number[];
  let preview: StrikePreview;
  const director = directed ? new MatchDirector({ ports: { ko: () => false, namedGap: () => preview.namedGap() } }) : null;
  preview = new StrikePreview(clips, radii, file => clipDefinition(file).placement!, load, director ? {
    directed: true, pinAllowed: director.pinAllowed, refereeCount: director.refereeCount,
  } : {});
  const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion, director: director?.hooks });
  const pads = [new VirtualPad(), new VirtualPad()];
  const entries = actorId ? [combatCatalog.wrestlers.find(entry => entry.profile.id === actorId) ?? singlesRosterRecord(actorId), roster[1]]
    : reverseRoster ? [...roster].reverse() : roster;
  const [actor, receiver] = entries.map((entry, i) => match.addWrestler({
    ...entry, source: pads[i], regions: preview.regions, state: directed ? 0 : 1,
    body: { position: { x: 0, y: MAT_HEIGHT, z: i * 74 }, yaw: i * 180, speed: 2, movementStyle: style },
  }));
  director?.launch(match);
  preview.motion.initializeFocus(match);
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      match.update();
      director?.commit();
    }
  };
  const wait = async () => {
    for (let i = 0; i < 100 && preview.loadingMove; i++) {
      await new Promise(resolve => setTimeout(resolve, 2));
    }
    expect(preview.loadingMove).toBe(false);
  };
  const draw = vi.spyOn(match.rng, "draw").mockReturnValue(999);
  return { load, match, preview, actor, receiver, pads, tick, wait, director, draw };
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

describe("TP transition target matrix", () => {
  const protectedPhases = [
    ["get-up rise", 79, 0], ["get-up finish", 79, 1], ["mat roll", 153], ["stance return", 48],
    ["tree of woe", 52], ["leave ring", 110], ["enter ring", 111], ["slide in", 155], ["rope fall", 112],
    ["climb start", 10, 0], ["climb down", 10, 4], ["perch taunt", 10, 5],
    ["dazed recovery", 50, 1], ["doubled-over recovery", 51, 1],
    ["rope entry", 23, 0, 12147], ["rope exit", 23, 0, 12149],
    ["corner entry", 24, 0, 12052], ["alternate corner entry", 24, 0, 12057],
    ["corner exit", 24, 0, 12058], ["alternate corner exit", 24, 0, 12059],
  ] as const;
  const openPhases = [
    ["standing", 1], ["perch", 10, 3, 12092, true],
    ["rope loop", 23, 0, 12148, true], ["corner loop", 24, 0, 12056, true],
    ["alternate corner loop", 24, 0, 12057, true], ["rope re-hit", 23, 0, 12150],
    ["corner re-hit", 24, 0, 12050], ["dazed wait", 50, 0], ["doubled-over wait", 51, 0],
    ["hit reaction", 45], ["stagger", 53], ["lying", 49], ["grab counter ready", 107],
  ] as const;
  type Phase = readonly [label: string, state: number, step?: number, clip?: number, loop?: boolean];
  const certificate = buildCapabilityCertificate({
    key: "transition-targets", capabilities: new Set([1, 145, 149, 172, 192, 166]), slotCertified: () => true,
    strikes: [{ strength: "weak", direction: "none", branches: [172] }], runningStrike: true,
    grabs: { front: true, corner: true, apron: true }, lockupRelease: { front: true, corner: true, apron: true },
    groundOpeners: [false, true].map(atHead => ({ atHead, faceDown: false, sitting: false, slot: 166 })),
    rollover: true, mash: { submissionCrawlSupported: false },
  });
  const offensive = new Set(["strike", "runningStrike", "grapple", "ground", "rollover", "run"]);
  function pose(w: Wrestler, clip: number, loop: boolean) {
    const joints = Array.from({ length: 19 }, (_, index) => ({ x: 0, y: 80, z: index === 8 || index === 16 ? 20 : 0 }));
    w.body!.animation = new AnimationPlayer({ file: clip, id: String(clip), length: 1, playedHalfFrames: 1,
      frames: [joints, joints], endCode: 1, endTurn: 0 }, loop, false);
    w.body!.commitPose(true);
  }
  function stage(s: Fixture, [, state, step = 0, clip = 11737, loop = false]: Phase, code = 1, x = 0, z = 32, yaw = 180) {
    s.receiver.commitState(state, step);
    s.receiver.setEndPosture(state === 49 ? 20 : 1);
    surface(s.receiver, code, x, z, yaw);
    pose(s.receiver, clip, loop);
  }
  async function diveAt(phase: Phase, { afterLaunch = false, apron = false } = {}) {
    const s = setup(0, false, 150);
    const { actor, receiver, match, preview } = s;
    const ray = heading(225);
    const start = apron ? { x: 0, z: 265 } : { x: 190, z: 190 };
    const target = apron ? { x: 0, z: 395 } : { x: start.x + ray.x * 235, z: start.z + ray.z * 235 };
    const targetSurface = apron ? 2 : 1, targetYaw = apron ? 180 : 45;
    stage(s, afterLaunch ? ["standing", 1] : phase, targetSurface, target.x, target.z, targetYaw);
    const slot = apron ? 271 : receiver.posture.lying ? 261 : 256;
    const move = availableAttack(actor.moveset!, slot, combatCatalog)!;
    await clips.load([move.master.actorFile]);
    if (apron) s.pads[0].setInput("up", true);
    else preview.turnbuckle.adoptPerch(actor, match, 0, start);
    surface(actor, apron ? 3 : 4, start.x, start.z, apron ? 180 : 225);
    const miss = vi.spyOn(preview.spirit, "change");
    s.pads[0].setInput("a", true);
    actor.sampleInput();
    const launch = () => apron ? preview.turnbuckle.apron(actor, match) : match.states.update(actor, match);
    launch();
    await s.wait();
    launch();
    expect(preview.turnbuckle.activeMove(actor)?.slot).toBe(slot);
    if (afterLaunch) stage(s, phase, targetSurface, target.x, target.z, targetYaw);
    const flight = actor.state;
    for (let i = 0; i < 100 && actor.state === flight; i++) match.states.update(actor, match);
    expect(actor.state).not.toBe(flight);
    // DIVES-AND-PINS-SPEC DV-D1/DV-D4: the target takes the dive's damage at its reaction's step 0.
    if ([45, 53, 99].includes(receiver.state)) match.states.update(receiver, match);
    return { hits: preview.strikeEffects,
      misses: miss.mock.calls.filter(([w, amount]) => w === actor && amount === move.record.diveMissSpirit).length };
  }

  const rows = [
    ...protectedPhases.map(phase => ({ phase, protected: true, label: phase[0] })),
    ...openPhases.map(phase => ({ phase, protected: false, label: phase[0] })),
  ];
  it.each(rows)("$label has the approved strike, grab, ground, dive and CPU eligibility", async ({ phase, protected: blocked }) => {
    const s = setup();
    const { actor, receiver, match, preview } = s;
    stage(s, phase);
    pose(actor, 11737, true);
    expect(inTransition(receiver)).toBe(blocked);
    const state = receiver.state;
    const standingStrike = !blocked && ![10, 49, 50, 51, 107].includes(state);
    expect(strikeCandidates(actor, match.wrestlers).includes(receiver)).toBe(standingStrike);
    expect(strikeCandidates(actor, match.wrestlers, receiver).includes(receiver)).toBe(standingStrike || !blocked && [50, 51].includes(state));
    const grab = !blocked && ![10, 49].includes(state);
    for (const [actorCode, targetCode, actorZ, targetZ] of [
      [1, 1, 0, 32], [2, 2, 390, 422], [1, 3, 220, 252], [3, 1, 211, 224], [2, 3, 220, 252],
    ] as const) {
      surface(actor, actorCode, 0, actorZ, 0);
      stage(s, phase, targetCode, 0, targetZ);
      expect(frontLockup.grabContacts(actor, match.wrestlers, ringGeometry)?.some(c => c.target === receiver),
        `grab on surfaces ${actorCode}/${targetCode}`).toBe(grab);
    }
    surface(actor, 1, 0, 0, 0);
    stage(s, phase);
    const adapter = new PerceptionAdapter(), ports = createRuntimePerceptionPorts(preview, null);
    const facts = adapter.snapshotFacts(actor, match, ports);
    expect(facts.focus?.attackable).toBe(!blocked);
    const actions = legalActions(facts, certificate);
    expect(actions.some(a => offensive.has(a.cls))).toBe(!blocked && state !== 10);
    expect(legalActions({ ...facts, self: { ...facts.self, leaf: 3, visible: { ...facts.self.visible, running: "voluntary" } } }, certificate)
      .some(a => a.cls === "runningStrike")).toBe(!blocked && ![10, 49].includes(state));
    expect(legalActions({ ...facts, self: { ...facts.self, surface: "apron" } }, certificate)
      .some(a => a.id === "grab:apron:weak")).toBe(!blocked && ![10, 49].includes(state));
    surface(actor, 3, 0, 265, 180);
    stage(s, phase, 2, 0, 335);
    s.pads[0].setInput("b", true);
    actor.sampleInput();
    expect(preview.turnbuckle.apron(actor, match)).toBe(!blocked);
    if (actor.state !== 1) match.setState(actor, 1);
    surface(actor, 1, 0, 0, 0);
    stage(s, phase);
    expect(preview.canStartSandboxPin(actor)).toBe(state === 49);
    expect(preview.mat.requestGroundGrapple(actor, receiver, match)).toBe(state === 49);
    if (state === 49) match.release(actor.engagement!, 1, 49);
    expect(preview.mat.requestRollover(actor, match)).toBe(state === 49);
    if (state === 49) match.release(actor.engagement!, 1, 49);
    expect(Boolean(preview.mat.startPin(actor, receiver, match))).toBe(state === 49);
    expect(await diveAt(phase)).toEqual({ hits: blocked ? 0 : 1, misses: blocked ? 1 : 0 });
    expect(await diveAt(phase, { apron: true })).toEqual({ hits: blocked ? 0 : 1, misses: blocked ? 1 : 0 });
  });

  it("takes the dive miss path if a target enters get-up after launch", async () => {
    expect(await diveAt(["get-up", 79, 0], { afterLaunch: true })).toEqual({ hits: 0, misses: 1 });
  });

  it.each([["corner impact", 12052, false, 192], ["dazed loop", 12056, true, 200], ["corner exit", 12058, false, 192]] as const)(
    "selects the running B slot for %s", (label, clip, loop, slot) => {
      const s = setup();
      stage(s, [label, 24, 0, clip, loop]);
      s.actor.body!.run.direction = heading(0);
      s.match.setState(s.actor, 3);
      s.pads[0].setInput("b", true);
      s.actor.sampleInput();
      s.match.states.update(s.actor, s.match);
      expect(s.preview.activeMove(s.actor)?.slot).toBe(slot);
    },
  );

  it("preserves body push against a protected target", () => {
    const s = setup();
    stage(s, ["get-up", 79], 1, 0, 20);
    pose(s.actor, 11737, true);
    s.preview.motion.physics(s.actor, s.match);
    expect(s.actor.body!.position.z).toBeLessThan(0);
    expect(s.receiver.state).toBe(79);
    expect(s.preview.strikeEffects).toBe(0);
  });
});

const ropeSides = ["up", "right", "down", "left"] as const;

function placeFloorGrab(s: Fixture, side: number, { back = false, radial = 400, along = -33, direction = 90, separation = 66 } = {}) {
  const outward = side * 90, yaw = outward + direction;
  const position = rotate({ x: along, z: radial, y: 0 }, outward);
  const aim = heading(yaw);
  surface(s.actor, 2, position.x, position.z, yaw);
  surface(s.receiver, 2, position.x + aim.x * separation, position.z + aim.z * separation, yaw + (back ? 0 : 180));
  if (back) {
    // A dazed defender keeps his facing until contact.
    s.preview.condition.set(s.receiver, { health: 128 });
    s.preview.timers.startStun(s.receiver, { type: 2 });
    s.match.setState(s.receiver, 50);
  }
  for (const w of [s.actor, s.receiver]) w.body!.commitPose(true);
}

function grab(s: Fixture, strong = false) {
  if (strong) {
    s.pads[0].setInput("a", true);
    s.tick(9);
    s.pads[0].setInput("a", false);
  } else press(s, "a");
  for (let i = 0; i < 24 && s.actor.state === 80; i++) s.tick();
  expect([s.actor.state, s.receiver.state], s.preview.handoffReason ?? "grab did not connect").toEqual([81, 82]);
  return s.actor.engagement!;
}

function expectSurface(s: Fixture, surface: number, height: number) {
  for (const w of [s.actor, s.receiver]) expect([w.body!.loc.bits, w.body!.position.y]).toEqual([surface, height]);
}

describe.each([false, true])("FL floor lock-up back=%s", back => {
  it.each([0, 1, 2, 3])("uses the ordinary grab and release clocks in aisle %i", side => {
    const s = setup(0, false, () => austinRadii);
    placeFloorGrab(s, side, { back });
    const pair = grab(s);
    expect(s.match.tick).toBe(13);
    expect(pair.hold).toMatchObject({ back, turnbuckle: false, attackerOnApron: false, defenderOnApron: false });
    expect([file(s.actor), file(s.receiver)]).toEqual(back ? [11909, 11910] : [11905, 11906]);
    expect(s.preview.grapples.lockupPhase(pair)?.phase).toBe("positioning");
    s.tick(6);
    expect(s.preview.grapples.lockupPhase(pair)?.phase).toBe("picking");
    expect(pair.pickTimer).toBe(150);
    expectSurface(s, LOCATION.FLOOR, 0);
    expect(distance(s.actor.body!.position, s.receiver.body!.position)).toBeCloseTo(back ? 70 : 74);
    expect(angleDifference(s.receiver.body!.yaw, s.actor.body!.yaw + (back ? 0 : 180))).toBeCloseTo(0);
    if (side % 2 === 0) press(s, "r");
    else {
      pair.pickTimer = 1;
      s.tick();
    }
    expect([file(s.actor), file(s.receiver)]).toEqual(back ? [11911, 11912] : [11907, 11908]);
    s.tick(back ? 38 : 26);
    expect([s.actor.state, s.receiver.state]).toEqual([48, 48]);
    expectSurface(s, LOCATION.FLOOR, 0);
    expect(s.preview.namedGap()).toBeNull();
  });

  it("ignores unsupported option inputs and lets A win with L held", async () => {
    const s = setup();
    placeFloorGrab(s, 0, { back });
    const pair = grab(s);
    s.tick(6);
    const ignored = back ? ["l", "cUp", "cRight", "cDown"] as const : ["l", "cUp"] as const;
    for (const button of ignored) {
      press(s, button);
      expect(s.actor.engagement).toBe(pair);
      expect(pair.kind).toBe("lockup");
    }
    expect(pair.pickTimer).toBe(150 - ignored.length);
    s.pads[0].setInput("l", true);
    press(s, "a");
    s.pads[0].setInput("l", false);
    await s.wait();
    s.tick();
    expect(pair.move?.move.slot).toBe(back ? 73 : 1);
    for (let i = 0; i < 180 && s.actor.engagement; i++) s.tick();
    expect([s.actor.state, s.receiver.state]).toEqual([48, 49]);
    expectSurface(s, LOCATION.FLOOR, 0);
    expect(s.preview.namedGap()).toBeNull();
  });
});

it("FL-D5 skips floor-to-ring contact with a dazed receiver and finishes through the ordinary miss", () => {
  const s = setup();
  surface(s.actor, 2, 0, 318, 180);
  surface(s.receiver, 1, 0, 218, 0);
  s.preview.timers.startStun(s.receiver, { type: 4 });
  s.match.setState(s.receiver, 50);
  // Supply a cross-surface contact to reach the routing decision even when the skirt blocks the lunge.
  const contacts = vi.spyOn(frontLockup, "grabContacts").mockReturnValue([{ target: s.receiver, hold }]);
  press(s, "a");
  expect([s.actor.state, file(s.actor)]).toEqual([80, 11892]);
  s.tick(21);
  expect(contacts).toHaveBeenCalledTimes(2);
  expect([s.actor.state, s.receiver.state, file(s.actor)]).toEqual([48, 50, 12519]);
  expect(s.match.engagements).toHaveLength(0);
  expect(s.preview.namedGap()).toBeNull();
});

it("FL-D1 walks the locked pair along the floor and keeps the directed count-out running", () => {
  const s = setup(0, false, 0, true);
  placeFloorGrab(s, 0);
  const pair = grab(s);
  s.tick(6);
  const start = [s.actor, s.receiver].map(w => ({ ...w.body!.position }));
  const before = s.director!.snapshot().countOut.sequenceTicks;
  s.pads[0].setInput("right", true);
  s.tick(10);
  expect(s.actor.body!.position.x).toBeGreaterThan(start[0].x);
  expect(s.actor.body!.position.x - start[0].x).toBeCloseTo(s.receiver.body!.position.x - start[1].x);
  expect(s.actor.body!.position.z).toBeCloseTo(start[0].z);
  expectSurface(s, LOCATION.FLOOR, 0);
  expect(pair.pickTimer).toBe(140);
  expect(s.director!.snapshot().countOut).toMatchObject({ outside: [true, true], sequenceTicks: before + 10 });
  expect(s.preview.namedGap()).toBeNull();
});

it.each([false, true])("FL-D2 whips toward a floor wall with diagonal=%s", diagonal => {
  const s = setup();
  placeFloorGrab(s, 1, { direction: 180 });
  const pair = grab(s);
  s.tick(6);
  const defaultYaw = s.receiver.body!.yaw;
  if (diagonal) {
    s.pads[0].setInput("up", true);
    s.pads[0].setInput("right", true);
  }
  press(s, "cDown");
  s.pads[0].setInput("up", false);
  s.pads[0].setInput("right", false);
  expect([s.actor.state, s.receiver.state, file(s.actor), file(s.receiver)]).toEqual([11, 12, 11981, 11982]);
  s.tick(45);
  const body = s.receiver.body!;
  expect([pair.kind, s.receiver.state, file(s.receiver), body.run.corner]).toEqual(["whip", 3, 11839, null]);
  expect(angleDifference(bearing(body.run.direction), diagonal ? 45 : defaultYaw)).toBeCloseTo(0);
  expectSurface(s, LOCATION.FLOOR, 0);
  for (let i = 0; i < 70 && s.receiver.state === 3; i++) s.tick();
  expect([s.receiver.state, file(s.receiver), inTransition(s.receiver)]).toEqual([23, 12147, true]);
  expectSurface(s, LOCATION.FLOOR, 0);
  expect(s.preview.namedGap()).toBeNull();
});

it("FL-D2 rolls in a normal floor grab using the existing C-Up gate", async () => {
  const s = setup();
  placeFloorGrab(s, 0, { direction: 0, radial: 313, along: 0, separation: 100 });
  const pair = grab(s);
  s.tick(6);
  expect([s.actor.state, file(s.actor), pair.hold.back]).toEqual([81, 11905, false]);
  expectSurface(s, LOCATION.FLOOR, 0);
  pressRopeOption(s, true, 0);
  expect(s.preview.loadingMove, JSON.stringify(s.actor.body!.pelvis)).toBe(true);
  await s.wait();
  s.tick();
  expect([pair.kind, file(s.actor), file(s.receiver)]).toEqual(["option", 11997, 11998]);
  s.tick(54);
  expect([s.actor.state, s.receiver.state, file(s.actor), file(s.receiver)]).toEqual([48, 49, 12519, 12520]);
  expect([s.actor.body!.loc.bits, s.receiver.body!.loc.bits]).toEqual([LOCATION.FLOOR, LOCATION.RING]);
  expect([s.actor.body!.position.y, s.receiver.body!.position.y]).toEqual([0, MAT_HEIGHT]);
  expect(s.preview.namedGap()).toBeNull();
});

it.each([false, true])("FL-D3 plays the owner's 287 substitution and its reversal (reversed=%s)", async reversed => {
  const s = setup(0, false, 0, false, "undertaker");
  placeFloorGrab(s, 0, { separation: 118 });
  const pair = grab(s, true);
  s.tick(6);
  expect(pair.pickTimer).toBe(210);
  pair.reversal.reversed = reversed;
  expect(availableAttack(s.actor.moveset!, 35, combatCatalog)!.record.flags & 0x1800).not.toBe(0);
  const substitute = availableAttack(s.actor.moveset!, 287, combatCatalog)!;
  s.pads[0].setInput("up", true);
  press(s, "a");
  s.pads[0].setInput("up", false);
  await s.wait();
  s.tick();
  expect(pair.move?.move.slot).toBe(287);
  expect(pair.move?.owner).toBe(s.actor);
  expect(file(s.actor)).toBe(substitute.master.actorFile);
  if (reversed) {
    for (let i = 0; i < 60 && pair.move?.move.slot === 287; i++) s.tick();
    expect(pair.move?.move.slot).toBe(288);
    expect(pair.move?.owner).toBe(s.actor);
    expect(pair.actor).toBe(s.receiver);
  }
  expectSurface(s, LOCATION.FLOOR, 0);
  expect(s.preview.namedGap()).toBeNull();
});

it("FL-D3 preserves the in-ring 89/90 route for a ropes/corner record", async () => {
  const s = setup(0, false, 0, false, "undertaker");
  const pair = lock(s);
  pair.hold.strong = true;
  s.pads[0].setInput("up", true);
  press(s, "a");
  s.pads[0].setInput("up", false);
  // HANDLING-STATES-SPEC HS-D4: the lift, loop and finish pairs are staged before the lift starts.
  for (const file of [13475, 13476, 13477, 13478, 13479, 13480]) expect(s.load).toHaveBeenCalledWith([file]);
  await s.wait();
  s.tick();
  expect([s.actor.state, s.receiver.state, pair.kind, pair.move?.move.slot]).toEqual([85, 86, "move", 35]);
  for (let i = 0; i < 60 && s.actor.state === 85; i++) s.tick();
  expect([s.actor.state, s.receiver.state, pair.kind]).toEqual([89, 90, "carry"]);
  expect(s.preview.carries.snapshot(s.actor)?.record).toBe(188);
});

it("FL-D6 lets a CPU defend the floor lock-up with its ordinary certified roll", async () => {
  const s = setup();
  placeFloorGrab(s, 0);
  const adapter = new PerceptionAdapter(), ports = createRuntimePerceptionPorts(s.preview, null);
  const certificate = buildCapabilityCertificate({ key: "floor-test", capabilities: new Set(), slotCertified: () => false,
    grabs: { front: true, back: true }, lockupRelease: { front: true, back: true }, defense: { lockupRoll: true },
    mash: { submissionCrawlSupported: false } });
  const facts = () => adapter.snapshotFacts(s.receiver, s.match, ports);
  expect(legalActions(facts(), certificate).some(action => action.cls === "grapple")).toBe(false);
  const pair = grab(s);
  const cpu = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "hard" });
  const geometry = s.preview.motion.navigationGeometry();
  expect(legalActions(facts(), certificate).some(action => action.id === "counter:lockup")).toBe(true);
  s.draw.mockReturnValueOnce(0);
  for (let i = 0; i < 40 && !pair.reversal.rolled; i++) {
    s.pads[1].setInput("l", Boolean(cpu.step(facts(), certificate, geometry).down & BUTTON.L));
    s.tick();
  }
  expect(pair.reversal.rolled).toBe(true);
  expect(pair.reversal.reversed).toBe(true);
  expect(s.draw).toHaveBeenCalledTimes(1);
  s.pads[1].setInput("l", false);
  if (s.preview.grapples.lockupPhase(pair)?.phase === "positioning") s.tick(6);
  press(s, "b");
  await s.wait();
  s.tick();
  expect(pair.move?.move.slot).toBe(5);
  for (let i = 0; i < 60 && !pair.reversal.swapDone; i++) s.tick();
  expect(pair.reversal.swapDone).toBe(true);
  expect(pair.actor).toBe(s.receiver);
  expectSurface(s, LOCATION.FLOOR, 0);
  expect(s.preview.namedGap()).toBeNull();
});

describe.each([
  { actor: "edge", name: "DDT 03", wall: "skirt", radial: 326, direction: 90, strong: true, back: false, down: false, slot: 45 },
  { actor: "buh-buh-ray-dudley", name: "Bulldog", wall: "barricade", radial: 484, direction: 270, strong: false, back: true, down: false, slot: 75 },
  { actor: "d-lo-brown", name: "Running Powerbomb Pin", wall: "barricade", radial: 475, direction: 90, strong: true, back: false, down: true, slot: 60 },
] as const)("FL-D4 $name near the $wall", ({ actor, name, wall, radial, direction, strong, back, down, slot }) => {
  it("preserves pair placement and applies the shared floor wall correction", async () => {
    const s = setup(0, false, () => austinRadii, true, actor);
    placeFloorGrab(s, 1, { radial, direction, back });
    const pair = s.preview.grapples.prepareLockup(s.actor, s.receiver, { ...hold, strong, back }, s.match)!();
    s.tick(6);
    if (down) s.pads[0].setInput("down", true);
    press(s, "b");
    s.pads[0].setInput("down", false);
    await s.wait();
    s.tick();
    const move = pair.move!;
    expect(move?.move.slot, s.preview.handoffReason ?? undefined).toBe(slot);
    expect(move.move.record.name).toBe(name);
    let updates = 0, peak = 0, total = 0, residual = 0;
    const bodies = [s.actor.body!, s.receiver.body!];
    const walls = new Set<number>();
    while (pair.kind === "move" && s.actor.engagement === pair && updates < 180) {
      const before = bodies.map(body => ({ ...body.position }));
      s.tick();
      updates++;
      if (pair.kind !== "move" || !s.actor.engagement) break;
      expectSurface(s, LOCATION.FLOOR, 0);
      const pushes = bodies.map((body, i) => ({ x: body.previousPosition.x - before[i].x, z: body.previousPosition.z - before[i].z }));
      expect(distance(pushes[0], pushes[1])).toBeLessThan(1e-8);
      const correction = Math.hypot(pushes[0].x, pushes[0].z);
      if (correction > 1e-6) for (const body of bodies) for (const id of body.loc.touched) walls.add(id);
      peak = Math.max(peak, correction);
      total += correction;
      residual = Math.max(residual, pair.boundaryResidual);
    }
    console.info(`FL ${name} near ${wall}: peak=${peak.toFixed(3)} cm total=${total.toFixed(3)} cm residual=${residual.toFixed(3)} cm walls=${[...walls]}`);
    expect(peak).toBeGreaterThan(0.01);
    expect(updates).toBeLessThan(180);
    if (down) {
      expect([s.actor.state, s.receiver.state]).toEqual([68, 69]);
      for (let i = 0; i < 90 && s.actor.engagement; i++) s.tick();
      expect(s.match.engagements).toHaveLength(0);
      expect(s.director!.snapshot().referee.count).toBe(0);
      expect(s.director!.snapshot().countOut.outside).toEqual([true, true]);
    }
    expectSurface(s, LOCATION.FLOOR, 0);
    expect(s.preview.namedGap()).toBeNull();
  });
});

function stageRopeHold(s: Fixture, floor: boolean, side: number, clearance: number, lateral = 0, yawOffset = 0) {
  const pair = lock(s);
  const outward = side * 90, yaw = outward + (floor ? 0 : 180) + yawOffset;
  const actorPoint = rotate({ x: lateral, z: floor ? 280 + clearance : 230 - clearance, y: 0 }, outward);
  const offset = rotate({ x: 0, y: 0, z: 74 }, yaw);
  surface(s.actor, floor ? 2 : 1, actorPoint.x, actorPoint.z, yaw);
  s.actor.body!.rebasePelvis(actorPoint);
  surface(s.receiver, floor ? 2 : 1, actorPoint.x + offset.x, actorPoint.z + offset.z, yaw + 180);
  for (const w of [s.actor, s.receiver]) w.body!.commitPose(true);
  return pair;
}

function pressRopeOption(s: Fixture, floor: boolean, side: number, direction: "toward" | "away" | "none" = "toward") {
  const key = ropeSides[(side + (floor === (direction === "toward") ? 2 : 0)) % 4];
  if (direction !== "none") s.pads[0].setInput(key, true);
  press(s, "cUp");
  if (direction !== "none") s.pads[0].setInput(key, false);
}

describe.each([
  { route: "throw-out", floor: false, min: 30, max: 60, anchor: 50, files: [11995, 11996], clocks: [46, 60], turn: -100 },
  { route: "roll-in", floor: true, min: 40, max: 90, anchor: 65, files: [11997, 11998], clocks: [48, 54], turn: -71 },
] as const)("RT $route", ({ route, floor, min, max, anchor, files, clocks, turn }) => {
  const ignored: readonly {
    label: string; distance?: "below" | "above"; yaw?: number; direction?: "away" | "none";
    lateral?: number; mixed?: boolean; back?: boolean; turnbuckle?: boolean; apron?: boolean;
  }[] = [
    { label: "below the distance band", distance: "below" },
    { label: "above the distance band", distance: "above" },
    { label: "boundary in front", yaw: 180 },
    { label: "boundary to the side", yaw: 90 },
    { label: "D-pad away", direction: "away" },
    { label: "neutral D-pad", direction: "none" },
    { label: "lateral clearance beyond 200 cm", lateral: 201 },
    { label: "mixed surfaces", mixed: true },
    { label: "back hold", back: true },
    { label: "rope or corner hold", turnbuckle: true },
    { label: "apron hold", apron: true },
  ];
  it.each(ignored)("ignores C-Up with $label", ({ distance: band, yaw, direction, lateral, mixed, back, turnbuckle, apron }) => {
    const s = setup();
    const pair = stageRopeHold(s, floor, 0, band === "below" ? min - 1 : band === "above" ? max + 1 : anchor, lateral, yaw);
    Object.assign(pair.hold, { back: back ?? false, turnbuckle: turnbuckle ?? false, defenderOnApron: apron ?? false });
    if (mixed) s.receiver.body!.loc.applyCode(floor ? 1 : 2, s.receiver.body!.position);
    pressRopeOption(s, floor, 0, direction);
    expect(pair.kind).toBe("lockup");
    expect(pair.pickTimer).toBe(149);
    expect([s.actor.state, s.receiver.state, file(s.actor), file(s.receiver)]).toEqual([81, 82, 11905, 11906]);
    expect(s.load).not.toHaveBeenCalled();
    expect(s.preview.namedGap()).toBeNull();
  });

  it.each([0, 1, 2, 3])("anchors, plays both halves and rebases at side %i", async side => {
    const s = setup(0, false, () => austinRadii), { actor, receiver } = s;
    const pair = stageRopeHold(s, floor, side, side % 2 === 0 ? min : max, side % 2 === 0 ? 200 : -37, 45);
    s.preview.condition.set(receiver, { health: 100 });
    const oldPelvis = actor.body!.pelvis, locals = rotate(oldPelvis, -side * 90);
    const position = { ...actor.body!.position };
    pressRopeOption(s, floor, side);
    expect(s.preview.loadingMove).toBe(true);
    expect(actor.body!.position).toEqual(position);
    expect(file(actor)).toBe(11905);
    expect(pair.pickTimer).toBe(150);
    await s.wait();
    const draws = s.draw.mock.calls.length;
    s.tick();
    expect(s.load.mock.calls.flatMap(call => call[0])).toEqual(files);
    expect([pair.kind, actor.state, receiver.state, actor.step, receiver.step]).toEqual(["option", 81, 82, 4, 4]);
    expect([file(actor), file(receiver)]).toEqual(files);
    const a = actor.body!, b = receiver.body!, yaw = side * 90 + (floor ? 0 : 180);
    const expectedPelvis = rotate({ ...locals, z: floor ? 280 + anchor : 230 - anchor }, side * 90);
    const offset = rotate({ x: 0, z: 74, y: 0 }, yaw);
    expect(distance(a.pelvis, expectedPelvis)).toBeLessThan(1e-8);
    expect(distance(b.position, { x: a.position.x + offset.x, z: a.position.z + offset.z })).toBeLessThan(1e-8);
    expect(angleDifference(a.yaw, yaw)).toBeCloseTo(0, 8);
    expect(angleDifference(b.yaw, yaw + 180)).toBeCloseTo(0, 8);

    const facts = new PerceptionAdapter().snapshotFacts(actor, s.match, createRuntimePerceptionPorts(s.preview, null));
    const cert = buildCapabilityCertificate({ key: "rope-throw", capabilities: new Set(), slotCertified: () => false,
      frontWhip: true, lockupRelease: { front: true }, mash: { submissionCrawlSupported: false } });
    expect(facts.engagement?.phase).toBe("other");
    expect(legalActions(facts, cert)).toEqual([]);
    press(s, "l", 1);
    s.tick(clocks[0] - 1);
    expect(actor.frame).toBe(clocks[0]);
    const lastActor = a.pose[0];
    s.tick(clocks[1] - clocks[0] - 1);
    expect(actor.frame).toBe(clocks[0]);
    expect(a.pose[0]).toEqual(lastActor);
    expect([a.loc.bits, b.loc.bits]).toEqual(Array(2).fill(floor ? LOCATION.FLOOR : LOCATION.RING));
    expect(receiver.frame).toBe(clocks[1] - 1);
    expect(pair.pickTimer).toBe(150);
    expect(s.draw).toHaveBeenCalledTimes(draws);
    const endpoints = [a.pose[0], b.pose[0]];
    s.tick();
    expect(s.draw).toHaveBeenCalledTimes(draws + 1);
    expect(s.match.engagements).toHaveLength(0);
    expect([actor.state, receiver.state, file(actor), file(receiver)]).toEqual([48, 49, 12519, 12520]);
    expect(receiver.posture).toMatchObject({ lying: true, faceDown: false });
    expect([a.loc.bits, b.loc.bits]).toEqual(floor ? [LOCATION.FLOOR, LOCATION.RING] : [LOCATION.RING, LOCATION.FLOOR]);
    expect([a.position.y, b.position.y]).toEqual(floor ? [0, MAT_HEIGHT] : [MAT_HEIGHT, 0]);
    expect(angleDifference(a.yaw, yaw + 180)).toBeCloseTo(0, 8);
    expect(angleDifference(b.yaw, yaw + 180 + turn)).toBeCloseTo(0, 8);
    const seam = [a, b].map((body, index) => distance(body.pose[0], endpoints[index]));
    for (const cm of seam) expect(cm).toBeLessThanOrEqual(0.5);
    s.tick();
    const nextTravel = [a, b].map((body, index) => distance(body.pose[0], endpoints[index]));
    console.info(`RT ${route} side ${side} (cm), handoff ${seam.map(cm => cm.toFixed(6))}, next update ${nextTravel.map(cm => cm.toFixed(6))}`);
    for (const cm of nextTravel) expect(cm).toBeLessThanOrEqual(4.000001);
    expect(s.preview.namedGap()).toBeNull();
  });
});

it("fails a missing rope throw asset before anchoring or leaving the lock-up", async () => {
  const s = setup();
  const pair = stageRopeHold(s, false, 0, 42, 36, -20);
  const before = [s.actor, s.receiver].map(w => ({ ...w.body!.position }));
  s.load.mockRejectedValueOnce(new Error("Failed to fetch the actor asset"));
  pressRopeOption(s, false, 0);
  await s.wait();
  s.tick();
  expect(s.preview.namedGap()).toMatchObject({ reason: "Missing lock-up rope throw animation", clip: 11995, error: "Failed to fetch the actor asset" });
  expect(pair.kind).toBe("lockup");
  expect(pair.pickTimer).toBe(150);
  expect([s.actor, s.receiver].map(w => w.body!.position)).toEqual(before);
});

it("starts the directed count-out on the throw-out landing update", async () => {
  const s = setup(0, false, 0, true);
  stageRopeHold(s, false, 0, 50);
  pressRopeOption(s, false, 0);
  await s.wait();
  s.tick(60);
  expect(s.director!.snapshot().countOut).toMatchObject({ outside: [false, false], sequenceTicks: 0 });
  expect(s.actor.engagement?.kind).toBe("option");
  s.tick();
  expect(s.receiver.state).toBe(49);
  expect(s.director!.snapshot().countOut).toMatchObject({ outside: [false, true], sequenceTicks: 1 });
  s.tick(29);
  expect(s.director!.snapshot().countOut).toMatchObject({ count: 1, outside: [false, true], outsideTicks: [0, 30] });
});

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

it.each([0, 1, 2, 3])("SC keeps the whipped rebound on rope side %i", side => {
  const s = setup(), w = s.receiver, yaw = side * 90;
  const point = rotate({ x: 0, y: MAT_HEIGHT, z: 195 }, yaw);
  const outsideLane = rotate({ x: -120, y: MAT_HEIGHT, z: 0 }, yaw);
  surface(s.actor, 1, outsideLane.x, outsideLane.z, yaw);
  surface(w, 1, point.x, point.z, yaw);
  s.preview.motion.prepareWhippedRun(w, s.actor, s.match, null);
  s.match.setState(w, 3);
  for (let i = 0; i < 8 && w.state === 3; i++) s.tick();
  expect([w.state, file(w), w.body!.run.reboundSide]).toEqual([4, 11953, side]);
  s.tick(5);
  expect([w.state, file(w), w.body!.loc.bits]).toEqual([4, 11954, LOCATION.RING]);
  s.tick(13);
  expect([w.state, file(w)]).toEqual([3, 11839]);
  expect(angleDifference(w.body!.yaw, yaw + 180)).toBeCloseTo(0);
  expect(s.draw).not.toHaveBeenCalled();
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

it.each([[16643, 16646, false, 123], [16602, 16605, true, 122]] as const)(
  "holds open-ended dive %i at its final sample, lands on the surface with A+3 %i and ends in 49 (outside %s)", async (clip, miss, outside, state) => {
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
  // DIVES-AND-PINS-SPEC DV-D6: the root rests on the surface; the dive lands once the clip has finished and the
  // held last sample's root reaches it. The landing update starts the outcome in step 1, root still on the surface.
  const surfaceHeight = outside ? 0 : MAT_HEIGHT;
  let held = 0;
  for (let i = 0; i < timing.length + 25 && w.step === 0; i++) {
    s.tick();
    if (w.step === 0 && w.frame === timing.length) held++;
    expect(b.position.y).toBeGreaterThanOrEqual(surfaceHeight);
  }
  expect([w.state, w.step, file(w), w.frame]).toEqual([state, 1, miss, 0]);
  expect(held).toBeGreaterThanOrEqual(0);
  expect([b.position.y, b.loc.bits]).toEqual([surfaceHeight, outside ? LOCATION.FLOOR : LOCATION.RING]);
  expect(s.preview.strikeEffects).toBe(0);
  const missLength = clipDefinition(miss).length;
  for (let i = 0; i < missLength && w.state !== 49; i++) s.tick();
  expect([w.state, b.position.y, b.loc.bits]).toEqual([49, surfaceHeight, outside ? LOCATION.FLOOR : LOCATION.RING]);
  expect(w.posture.faceDown).toBe(clipDefinition(miss).endCode === 21);
});

it("loads apron taunt 234 and apron dive 271 on demand and finishes the dive on the floor", async () => {
  const s = setup(0, false, () => austinRadii), w = s.actor, b = w.body!;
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
  // DIVES-AND-PINS-SPEC DV-D11: the body turns 180° from the outward travel heading (the clip travels -Z) and
  // the root stays on the apron while the clip carries the drop; landing code 2 applies at the clip end.
  expect(Math.abs(angleDifference(b.yaw, 180))).toBeCloseTo(0);
  let reaction: [number, number] | null = null;
  for (let i = 0; i < 38; i++) {
    s.tick();
    expect([w.state, b.position.y, b.loc.bits]).toEqual([117, MAT_HEIGHT, LOCATION.APRON]);
    if (!reaction && s.receiver.state === 45) reaction = [s.receiver.state, file(s.receiver)];
  }
  const landing = { ...b.pelvis };
  s.tick();
  expect([w.state, b.position.y, b.loc.bits]).toEqual([49, 0, LOCATION.FLOOR]);
  expect(Math.hypot(b.pelvis.x - landing.x, b.pelvis.y - landing.y, b.pelvis.z - landing.z)).toBeLessThanOrEqual(6);
  // The floor target faces the apron, so the dive hits it from the front.
  expect(reaction).toEqual([45, 12626]);
  expect(s.preview.strikeEffects).toBe(1);
});

it.each([[1, 11890, 11891, 3, 51, LOCATION.FLOOR], [3, 13072, 13073, 1, 49, LOCATION.FLOOR],
  [4, 13074, 13075, 1, 49, LOCATION.RING], [5, 12912, 12913, 1, 49, LOCATION.FLOOR]] as const)(
  "plays shared apron grapple kind %i using the receiver's starting surface", (kind, aFile, bFile, surfaceCode, next, landing) => {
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
    const height = landing === LOCATION.RING ? MAT_HEIGHT : 0;
    expect([receiver.state, receiver.body!.position.y, receiver.body!.loc.bits]).toEqual([next, height, landing]);
    expect(receiver.posture.faceDown).toBe(kind === 4);
  },
);

it.each([[0, 13072, 13073], [90, 13074, 13075], [180, 13074, 13075]] as const)(
  "selects the floor-to-ring grapple with the receiver facing %i degrees", (yaw, actorFile, receiverFile) => {
    const s = setup(), { actor, receiver } = s;
    surface(actor, 2, 0, 350, 180);
    surface(receiver, 1, 0, 210, yaw);
    expect(s.preview.positionPairs.ringsideGrab(actor, { target: receiver, hold }, s.match)).toBe(true);
    expect([actor.state, receiver.state, file(actor), file(receiver)]).toEqual([134, 135, actorFile, receiverFile]);
    expect(s.load).not.toHaveBeenCalled();
    expect(s.preview.namedGap()).toBeNull();
  },
);

it("keeps same-floor grab contact available to the ordinary lock-up", () => {
  const s = setup(), { actor, receiver } = s;
  surface(actor, 2, 0, 350, 180);
  surface(receiver, 2, 0, 420, 0);
  expect(s.preview.positionPairs.ringsideGrab(actor, { target: receiver, hold }, s.match)).toBe(false);
  expect(s.match.engagements).toHaveLength(0);
});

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
  for (const file of [13070, 13071, 12914, 12915, 11957, 11985, 11989, 11999, 12823]) {
    expect(clipGap(file)).not.toBeNull();
  }
  for (const kind of [2, 6]) {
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

describe("normalized per-model positional dive calibration (CHAR-D2/D6/D7)", () => {
  type Vectors = readonly [attacker: readonly number[], receiver: readonly number[]];
  async function dive(d: number, [attacker, receiver]: Vectors, {
    reverseRoster = false, outside = false, downed = false,
  } = {}) {
    const vectors = [attacker, receiver];
    const radiiFor = vi.fn((w: Wrestler) => vectors[w.index]);
    const s = setup(0, reverseRoster, radiiFor);
    const { actor, target } = { actor: s.actor, target: s.receiver };
    if (outside) surface(target, 2, 0, 395, 180);
    if (downed) {
      target.setEndPosture(20);
      s.match.setState(target, 49);
      s.preview.timers.extendGetUp(target, 200);
    }
    s.pads[0].setInput("cDown", true);
    expect(s.preview.turnbuckle.climb(actor, s.match, 0)).toBe(true);
    s.tick(clipDefinition(file(actor)).length);
    // Stage the dive clip so the launch tick ends with match.start === 0, matching
    // a fresh dive where diving update 1 runs actor first against target at frame 0.
    if (s.match.start === 1) s.tick();
    s.pads[0].setInput("cDown", false);
    s.tick();
    await s.wait();
    expect(s.match.start).toBe(1);
    Object.assign(actor.body!.position, { x: 193, y: MAT_HEIGHT, z: 193 });
    actor.body!.loc.applyCode(4, actor.body!.position);
    actor.body!.commitPose(true);
    const rayYaw = outside ? 45 : 225;
    const ray = heading(rayYaw);
    const seatTarget = (active: boolean) => {
      Object.assign(target.body!.position, { x: 193 + ray.x * d, y: outside ? 0 : MAT_HEIGHT, z: 193 + ray.z * d });
      target.body!.loc.applyCode(outside ? 2 : 1, target.body!.position);
      target.body!.yaw = rayYaw + 180;
      s.match.setState(target, 0);
      if (downed) target.setEndPosture(20);
      if (!active) {
        target.body!.animation = new AnimationPlayer(clips.get(downed ? 12877 : 11737), true, false);
      } else if (downed) {
        s.match.setState(target, 49);
        s.preview.timers.extendGetUp(target, 200);
      } else {
        s.match.setState(target, 1);
      }
      target.body!.commitPose(true);
    };
    seatTarget(false);
    s.tick();
    expect(s.match.start).toBe(0);
    seatTarget(true);
    const launchState = actor.state;
    const clip = file(actor);
    const launchSlot = s.preview.turnbuckle.activeMove(actor)?.slot ?? null;
    let contactFrame: number | null = null;
    let receiverStateAtContact: number | null = null;
    let receiverFileAtContact: number | null = null;
    let landPosition: { x: number; y: number; z: number } | null = null;
    // DIVES-AND-PINS-SPEC DV-D1/DV-D5: contact is the update the target enters its dive reaction (45 in
    // flight, 99 at the landing); the damage dispatch follows at the reaction's step 0. The loop runs through
    // the landing outcome (step 1).
    for (let i = 0; i < 120 && actor.state === launchState; i++) {
      s.tick();
      if (contactFrame === null && (s.preview.strikeEffects > 0 || target.state === 45 || target.state === 99)) {
        contactFrame = actor.frame;
        receiverStateAtContact = target.state;
        receiverFileAtContact = file(target);
      }
      if (landPosition === null && actor.state === launchState && actor.step === 1) landPosition = { ...actor.body!.position };
    }
    return {
      launchState, launchSlot, clip, contactFrame, receiverStateAtContact, receiverFileAtContact, landPosition,
      dispatches: s.preview.strikeEffects,
      health: s.preview.condition.snapshot(target).health,
      endState: actor.state,
      endCode: actor.lastEndCode,
      endFile: file(actor),
      endPosition: { ...actor.body!.position },
      endLoc: actor.body!.loc.bits,
      callers: new Set(radiiFor.mock.calls.map(([w]) => w.index)),
    };
  }

  it("calibrates Rock slot 256 / 16566 short overshoot, 235 cm frame delay and 370/371 cm far edge", async () => {
    const shortMiss = await dive(40, [austinRadii, austinRadii]);
    const shortLegacy = await dive(40, [legacyRadii, legacyRadii]);
    const shortHit = await dive(45, [austinRadii, austinRadii]);
    expect(shortMiss).toMatchObject({ launchState: 121, launchSlot: 256, clip: 16566, contactFrame: null, dispatches: 0, health: 255 });
    // DIVES-AND-PINS-SPEC DV-D1: a standing target takes the forced 45 on 12626 (Austin faces the dive).
    expect(shortLegacy).toMatchObject({ launchSlot: 256, dispatches: 1, receiverStateAtContact: 45, receiverFileAtContact: 12626 });
    expect(shortLegacy.health).toBeLessThan(255);
    expect(shortHit).toMatchObject({ launchSlot: 256, dispatches: 1, receiverStateAtContact: 45, receiverFileAtContact: 12626 });
    expect(shortHit.health).toBeLessThan(255);
    expect(shortHit.callers).toEqual(new Set([0, 1]));

    const midNorm = await dive(235, [austinRadii, austinRadii]);
    const midLegacy = await dive(235, [legacyRadii, legacyRadii]);
    expect(midNorm).toMatchObject({ contactFrame: 20, dispatches: 1, receiverStateAtContact: 45, endState: 48, endLoc: LOCATION.RING });
    expect(midLegacy).toMatchObject({ contactFrame: 19, dispatches: 1, endState: 48, endLoc: LOCATION.RING });
    expect(midNorm.endPosition).toEqual(midLegacy.endPosition);

    const farHit = await dive(370, [austinRadii, austinRadii]);
    const farMiss = await dive(371, [austinRadii, austinRadii]);
    const farLegacy = await dive(371, [legacyRadii, legacyRadii]);
    expect(farHit).toMatchObject({ launchSlot: 256, dispatches: 1, receiverStateAtContact: 45, endState: 48 });
    expect(farHit.health).toBeLessThan(255);
    expect(farHit.callers).toEqual(new Set([0, 1]));
    expect(farMiss).toMatchObject({ launchSlot: 256, contactFrame: null, dispatches: 0, health: 255, endState: 48 });
    expect(farLegacy).toMatchObject({ launchSlot: 256, dispatches: 1, endState: 48 });
    // Hit vs miss at the same target distance keeps the attacker's flight and landing identical.
    expect(farMiss.endPosition).toEqual(farLegacy.endPosition);
  });

  it("calibrates Rock slot 261 / 16643 at 383/384 cm and Austin slot 264 / 16602 pocket at 125/134 cm", async () => {
    const hit261 = await dive(383, [austinRadii, austinRadii], { downed: true });
    const miss261 = await dive(384, [austinRadii, austinRadii], { downed: true });
    const legacy261 = await dive(384, [legacyRadii, legacyRadii], { downed: true });
    // DIVES-AND-PINS-SPEC DV-D5/DV-D6: the lying hit is applied at the landing (99 on 12107, step 1 frame 0)
    // and the diver rises with A+1 16644 (end code 2 → 48); a miss lands with A+3 16646 (end code 20 → 49).
    // The edges did not move with DV-D6's surface root.
    expect(hit261).toMatchObject({ launchState: 123, launchSlot: 261, clip: 16643, dispatches: 1, contactFrame: 0,
      receiverStateAtContact: 99, receiverFileAtContact: 12107, endState: 48, endCode: 2, endLoc: LOCATION.RING });
    expect(hit261.landPosition!.y).toBe(MAT_HEIGHT);
    expect(hit261.endPosition.y).toBe(MAT_HEIGHT);
    expect(hit261.health).toBeLessThan(255);
    expect(hit261.callers).toEqual(new Set([0, 1]));
    expect(miss261).toMatchObject({ launchSlot: 261, contactFrame: null, dispatches: 0, health: 255, endState: 49, endCode: 20, endFile: 12877 });
    expect(legacy261).toMatchObject({ launchSlot: 261, dispatches: 1, receiverStateAtContact: 99, endState: 48 });
    expect(miss261.landPosition).toEqual(legacy261.landPosition);

    const pocketMiss = await dive(125, [austinRadii, austinRadii], { reverseRoster: true, outside: true, downed: true });
    const pocketLegacy = await dive(125, [legacyRadii, legacyRadii], { reverseRoster: true, outside: true, downed: true });
    const pocketHit = await dive(134, [austinRadii, austinRadii], { reverseRoster: true, outside: true, downed: true });
    // DV-D8/DV-D9: outside, 1617 never pins: a hit plays A+4 16606 (→ 48) with the target in 99 on the splash
    // reaction 12106; a miss plays A+3 16605 (end code 21 → 49 face down).
    expect(pocketMiss).toMatchObject({ launchState: 122, launchSlot: 264, clip: 16602, contactFrame: null, dispatches: 0, health: 255,
      endState: 49, endCode: 21, endFile: 12878, endLoc: LOCATION.FLOOR });
    expect(pocketMiss.landPosition!.y).toBe(0);
    expect(pocketMiss.endPosition.y).toBe(0);
    expect(pocketLegacy).toMatchObject({ launchSlot: 264, dispatches: 1, receiverStateAtContact: 99, receiverFileAtContact: 12106,
      endState: 48, endCode: 2, endLoc: LOCATION.FLOOR });
    expect(pocketMiss.landPosition).toEqual(pocketLegacy.landPosition);
    expect(pocketHit).toMatchObject({ launchSlot: 264, dispatches: 1, receiverStateAtContact: 99, endLoc: LOCATION.FLOOR });
    expect(pocketHit.health).toBeLessThan(255);
    expect(pocketHit.callers).toEqual(new Set([0, 1]));
  });

  it("reads distinct attacker and target model vectors at dive contact (Chyna vs Cactus Jack and Austin vs AKI Man)", async () => {
    // At 385 cm, Chyna's narrow body misses Chyna, while Cactus Jack's 66.3 cm pelvis
    // connects when he is the receiver; passing Chyna's vector for both would miss.
    const chynaOnCactus = await dive(385, [chynaRadii, cactusRadii]);
    const chynaOnChyna = await dive(385, [chynaRadii, chynaRadii]);
    expect(chynaOnCactus).toMatchObject({ launchSlot: 256, dispatches: 1, receiverStateAtContact: 45 });
    expect(chynaOnCactus.callers).toEqual(new Set([0, 1]));
    expect(chynaOnChyna).toMatchObject({ launchSlot: 256, contactFrame: null, dispatches: 0, health: 255 });

    // Attacker radius also matters independently of receiver: Austin -> AKI Man hits at 370.5 cm,
    // whereas AKI Man -> Austin misses at 370.5 cm (audit table: 370.9990 vs 369.9963 cm).
    const austinOnAki = await dive(370.5, [austinRadii, akiRadii], { reverseRoster: true });
    const akiOnAustin = await dive(370.5, [akiRadii, austinRadii], { reverseRoster: true });
    expect(austinOnAki).toMatchObject({ launchSlot: 256, dispatches: 1, receiverStateAtContact: 45 });
    expect(akiOnAustin).toMatchObject({ launchSlot: 256, contactFrame: null, dispatches: 0, health: 255 });
  });
});

describe("dive reactions, landing outcomes and auto-pins (DIVES-AND-PINS-SPEC DV-D1..DV-D11)", () => {
  interface Launch {
    readonly d?: number;
    readonly actorId?: string;
    readonly reverseRoster?: boolean;
    readonly outside?: boolean;
    readonly downed?: boolean;
    readonly lyingCode?: number;
    readonly behind?: boolean;
    readonly special?: boolean;
    readonly live?: (s: Fixture) => void;
  }
  /** The calibration launch: the diver perched at (193, 193), the target `d` cm along the dive ray. */
  async function launch({ d = 235, actorId, reverseRoster = false, outside = false, downed = false, lyingCode = 20,
    behind = false, special = false, live }: Launch = {}) {
    const s = setup(0, reverseRoster, () => austinRadii, false, actorId);
    const { actor, receiver: target } = s;
    if (special) {
      s.preview.spirit.set(actor, { mode: "special" });
      actor.body!.special = true;
    }
    if (outside) surface(target, 2, 0, 395, 180);
    if (downed) {
      target.setEndPosture(lyingCode);
      s.match.setState(target, 49);
      s.preview.timers.extendGetUp(target, 400);
    }
    s.pads[0].setInput("cDown", true);
    expect(s.preview.turnbuckle.climb(actor, s.match, 0)).toBe(true);
    s.tick(clipDefinition(file(actor)).length);
    if (s.match.start === 1) s.tick();
    s.pads[0].setInput("cDown", false);
    s.tick();
    await s.wait();
    expect(s.match.start).toBe(1);
    Object.assign(actor.body!.position, { x: 193, y: MAT_HEIGHT, z: 193 });
    actor.body!.loc.applyCode(4, actor.body!.position);
    actor.body!.commitPose(true);
    const rayYaw = outside ? 45 : 225, ray = heading(rayYaw);
    const lyingFile = lyingCode >= 44 ? [12202, 12227, 12520, 12521][lyingCode - 44] : 12877 + lyingCode - 20;
    const seat = (active: boolean) => {
      Object.assign(target.body!.position, { x: 193 + ray.x * d, y: outside ? 0 : MAT_HEIGHT, z: 193 + ray.z * d });
      target.body!.loc.applyCode(outside ? 2 : 1, target.body!.position);
      target.body!.yaw = rayYaw + (behind ? 0 : 180);
      s.match.setState(target, 0);
      if (downed) target.setEndPosture(lyingCode);
      if (!active) target.body!.animation = new AnimationPlayer(clips.get(downed ? lyingFile : 11737), true, false);
      else if (downed) {
        s.match.setState(target, 49);
        s.preview.timers.extendGetUp(target, 400);
      } else {
        s.match.setState(target, 1);
        live?.(s);
      }
      target.body!.commitPose(true);
    };
    seat(false);
    s.tick();
    const identity = s.preview.turnbuckle.activeMove(actor);
    expect(identity).not.toBeNull();
    const record = combatCatalog.records.get(identity!.record!)!;
    const aim = { ...target.body!.joints[record.diveAimJoint - 1] };
    const bodyYaw = actor.body!.yaw;
    seat(true);
    const miss = vi.spyOn(s.preview.spirit, "change");
    return { s, actor, target, record, aim, bodyYaw, launchState: actor.state, slot: identity!.slot, miss };
  }
  const missCalls = (miss: { mock: { calls: readonly (readonly unknown[])[] } }, w: Wrestler, amount: number) =>
    miss.mock.calls.filter(([who, value]) => who === w && value === amount).length;

  it.each([[false, 12626], [true, 12627]] as const)("a standing target hit from behind %s takes the forced 45 on %i, damaged at its step 0", async (behind, reaction) => {
    const { s, actor, target, launchState } = await launch({ behind });
    // A standing wrestler turns toward its focus every update; hold the target's facing for the dive.
    const facing = target.body!.yaw;
    let contact = false;
    for (let i = 0; i < 60 && !contact; i++) {
      target.body!.yaw = facing;
      s.tick();
      contact = target.state === 45;
    }
    expect([target.state, file(target), target.body!.animation!.rootMotion]).toEqual([45, reaction, true]);
    // DIVES-AND-PINS-SPEC DV-D1: the dive does not apply damage on contact; the target's step 0 does.
    const targetFirst = s.match.lastTurnOrder.indexOf(target.index) < s.match.lastTurnOrder.indexOf(actor.index);
    expect(targetFirst).toBe(true);
    expect([s.preview.strikeEffects, target.step]).toEqual([0, 0]);
    s.tick();
    expect([s.preview.strikeEffects, target.step]).toEqual([1, 1]);
    expect(s.preview.condition.snapshot(target).health).toBeLessThan(255);
    for (let i = 0; i < 60 && actor.state === launchState; i++) s.tick();
    expect(actor.state).toBe(48);
    expect(s.preview.strikeEffects).toBe(1);
  });

  it("a guard facing the dive ducks it with 12105 in 76 step 3; turned away it takes 45 on 12627", async () => {
    const guard = (s: Fixture) => {
      s.pads[1].setInput("r", true);
      s.preview.combat.guard.start(s.receiver, s.match);
    };
    const front = await launch({ live: guard });
    expect(front.target.state).toBe(76);
    let ducked = false;
    for (let i = 0; i < 60 && !ducked; i++) {
      front.s.tick();
      ducked = front.target.step === 3;
    }
    expect([front.target.state, front.target.step, file(front.target), front.target.body!.animation!.rootMotion]).toEqual([76, 3, 12105, true]);
    for (let i = 0; i < 60 && front.actor.state === front.launchState; i++) front.s.tick();
    expect(front.actor.state).toBe(48);
    expect(front.s.preview.strikeEffects).toBe(0);
    expect(front.s.preview.condition.snapshot(front.target).health).toBe(255);
    expect(missCalls(front.miss, front.actor, front.record.diveMissSpirit)).toBe(1);
    for (let i = 0; i < 30 && front.target.state === 76; i++) front.s.tick();
    expect(front.target.state).toBe(48);

    // The guard turns toward its focus every update; hold it turned away so the dive arrives from behind.
    const back = await launch({ live: guard, behind: true });
    const away = back.target.body!.yaw;
    let hit = false;
    for (let i = 0; i < 60 && !hit; i++) {
      back.target.body!.yaw = away;
      back.s.tick();
      hit = back.target.state === 45;
    }
    expect([back.target.state, file(back.target)]).toEqual([45, 12627]);
    for (let i = 0; i < 60 && back.actor.state === back.launchState; i++) back.s.tick();
    expect(back.s.preview.strikeEffects).toBe(1);
    expect(missCalls(back.miss, back.actor, back.record.diveMissSpirit)).toBe(0);
  });

  it("a dazed target hit from behind with A pressed rolls away into 104 (a miss); from the front it takes 45", async () => {
    const dazed = (s: Fixture) => {
      s.preview.condition.set(s.receiver, { health: 40 });
      s.preview.timers.startStun(s.receiver, { type: 2 });
      s.match.setState(s.receiver, 51);
    };
    const contactTick = async (behind: boolean, pressAt?: number) => {
      const run = await launch({ live: dazed, behind });
      expect(run.target.state).toBe(51);
      let ticks = 0;
      for (; ticks < 60 && ![45, 104].includes(run.target.state); ticks++) {
        if (pressAt !== undefined && ticks === pressAt - 1) run.s.pads[1].setInput("a", true);
        const roll = pressAt !== undefined && ticks === pressAt ? vi.spyOn(run.s.match.rng, "roll").mockReturnValue(true) : null;
        run.s.tick();
        roll?.mockRestore();
      }
      return { ...run, ticks };
    };
    const dry = await contactTick(true);
    expect(dry.target.state).toBe(45);
    const rolled = await contactTick(true, dry.ticks - 1);
    expect(rolled.target.state).toBe(104);
    expect(rolled.ticks).toBe(dry.ticks);
    for (let i = 0; i < 60 && rolled.actor.state === rolled.launchState; i++) rolled.s.tick();
    expect(rolled.s.preview.strikeEffects).toBe(0);
    expect(missCalls(rolled.miss, rolled.actor, rolled.record.diveMissSpirit)).toBe(1);

    const front = await contactTick(false, dry.ticks - 1);
    expect([front.target.state, file(front.target)]).toEqual([45, 12626]);
  });

  it("Austin's 261 Back Elbow Drop (1616) hits a face-up target at the landing: A+1 16636, 99 on 12107, K + 1", async () => {
    const { s, actor, target, launchState, slot, record } = await launch({ reverseRoster: true, downed: true });
    expect([slot, record.id, actor.state]).toEqual([261, 1616, 123]);
    const knockdowns = s.preview.timers.snapshot(target).knockdowns;
    for (let i = 0; i < 80 && actor.step === 0; i++) {
      s.tick();
      if (actor.step === 0) expect([target.state, s.preview.strikeEffects]).toEqual([49, 0]);
    }
    expect([actor.state, actor.step, file(actor), actor.frame]).toEqual([launchState, 1, 16636, 0]);
    expect([target.state, file(target), target.body!.animation!.rootMotion]).toEqual([99, 12107, true]);
    for (let i = 0; i < 3 && s.preview.strikeEffects === 0; i++) s.tick();
    expect(s.preview.strikeEffects).toBe(1);
    for (let i = 0; i < 40 && target.state === 99; i++) s.tick();
    // DV-D4: a fresh 49 entry records the knockdown and restarts the get-up timer.
    expect([target.state, target.posture.lying]).toEqual([49, true]);
    expect(s.preview.timers.snapshot(target).knockdowns).toBe(knockdowns + 1);
    for (let i = 0; i < 60 && actor.state === launchState; i++) s.tick();
    expect(actor.state).toBe(48);
    expect(s.preview.strikeEffects).toBe(1);
  });

  it("Dean Malenko's 261 Body Splash (1617) steers, auto-pins on 16603 / 12267, glides 6 updates and switches to the hold", async () => {
    const { s, actor, target, launchState, slot, record, aim, bodyYaw } = await launch({ actorId: "dean-malenko", downed: true });
    expect([slot, record.id, record.endsInPin, actor.state]).toEqual([261, 1617, true, 123]);
    const offset = rotate({ x: 12, y: 0, z: 82 }, bodyYaw);
    const steered = { x: aim.x - offset.x, z: aim.z - offset.z };
    const targetStart = { x: target.body!.position.x, z: target.body!.position.z, yaw: target.body!.yaw };
    for (let i = 0; i < 80 && actor.state === launchState; i++) s.tick();
    // DIVES-AND-PINS-SPEC DV-D7: the landing root is the steered end; the pair enters 68 / 69 on the cover entry.
    expect([actor.state, target.state, file(actor), file(target)]).toEqual([68, 69, 16603, 12267]);
    expect(distance(actor.body!.position, steered)).toBeLessThan(1);
    expect(s.preview.strikeEffects).toBe(1);
    expect(s.preview.mat.pinSnapshot(actor)?.phase).toBe("entry");
    const expectTargetStill = () => {
      expect(target.body!.position.x).toBeCloseTo(targetStart.x, 6);
      expect(target.body!.position.z).toBeCloseTo(targetStart.z, 6);
      expect(target.body!.yaw).toBeCloseTo(targetStart.yaw, 6);
    };
    expectTargetStill();
    const coverYaw = target.body!.yaw - 90, coverOffset = rotate({ x: 35, y: 0, z: 82 }, coverYaw);
    s.tick(6);
    expectTargetStill();
    expect(Math.abs(actor.body!.position.x - (target.body!.position.x - coverOffset.x))).toBeLessThan(0.5);
    expect(Math.abs(actor.body!.position.z - (target.body!.position.z - coverOffset.z))).toBeLessThan(0.5);
    expect(Math.abs(angleDifference(actor.body!.yaw, coverYaw))).toBeLessThan(0.5);
    for (let i = 0; i < 20 && s.preview.mat.pinSnapshot(actor)?.phase === "entry"; i++) s.tick();
    expect([file(actor), file(target), s.preview.mat.pinSnapshot(actor)?.phase]).toEqual([12268, 12269, "hold"]);
    const hold = clipDefinition(12269).placement!, holdYaw = target.body!.yaw - hold.yaw;
    const holdOffset = rotate(hold.translation, holdYaw);
    expectTargetStill();
    expect(Math.abs(angleDifference(actor.body!.yaw, holdYaw))).toBeLessThan(1e-6);
    // The hold has started; its first advance follows the switch update at most once.
    expect(distance(actor.body!.position, { x: target.body!.position.x - holdOffset.x, z: target.body!.position.z - holdOffset.z })).toBeLessThan(1e-6);
    expect(s.preview.strikeEffects).toBe(1);
  });

  it.each([
    ["a face-down target", { actorId: "dean-malenko", downed: true, lyingCode: 21 }, 16606, 12108],
    ["a face-up target outside (Austin's 264)", { reverseRoster: true, outside: true, downed: true, d: 134 }, 16606, 12106],
  ] as const)("1617 on %s never pins: A+4 %i and 99 on %i", async (_label, options, noPin, reaction) => {
    const { s, actor, target, launchState, record } = await launch(options);
    expect(record.id).toBe(1617);
    for (let i = 0; i < 80 && actor.step === 0 && actor.state === launchState; i++) s.tick();
    expect([actor.state, actor.step, file(actor)]).toEqual([launchState, 1, noPin]);
    expect([target.state, file(target)]).toEqual([99, reaction]);
    expect(s.match.engagements).toHaveLength(0);
    for (let i = 0; i < 60 && actor.state === launchState; i++) s.tick();
    expect(actor.state).toBe(48);
    expect(s.preview.strikeEffects).toBe(1);
  });

  // Packet open question 7: the replica never connected 1630 with a lying 12520. In VPG, Benoit's Special 262
  // Diving Headbutt connects with a lying 12520 Austin from 266 to 462 cm on this ray, under DV-D6's surface
  // root and under the old D11 root alike (the contact comes before the root reaches the surface).
  it.each([[265, false], [266, true], [462, true], [464, false]] as const)(
    "Benoit's Special 262 Diving Headbutt (1630) on a lying 12520 at %i cm connects: %s", async (d, connects) => {
    const { s, actor, target, launchState, slot, record } = await launch({ actorId: "chris-benoit", special: true, downed: true, lyingCode: 46, d });
    expect([slot, record.id, file(target)]).toEqual([262, 1630, 12520]);
    for (let i = 0; i < 80 && actor.step === 0 && actor.state === launchState; i++) s.tick();
    expect([actor.state, actor.step, file(actor)]).toEqual([launchState, 1, connects ? 16677 : 16679]);
    expect(target.state).toBe(connects ? 99 : 49);
    if (connects) expect(file(target)).toBe(12107);
    for (let i = 0; i < 60 && actor.state === launchState; i++) s.tick();
    expect([actor.state, s.preview.strikeEffects]).toEqual([connects ? 48 : 49, connects ? 1 : 0]);
  });

  it("1617 that misses lands on A+3 16605, then 49 face down with the miss Spirit and lastDamage 25", async () => {
    const { s, actor, target, launchState, record, miss } = await launch({ actorId: "dean-malenko", downed: true });
    Object.assign(target.body!.position, { x: -200, z: 200 });
    target.body!.commitPose(true);
    for (let i = 0; i < 80 && actor.step === 0; i++) s.tick();
    expect([actor.state, actor.step, file(actor)]).toEqual([launchState, 1, 16605]);
    for (let i = 0; i < 40 && actor.state === launchState; i++) s.tick();
    expect([actor.state, actor.posture.faceDown, actor.posture.lying]).toEqual([49, true, true]);
    expect(record.diveMissSpirit).toBe(-10);
    expect(missCalls(miss, actor, -10)).toBe(1);
    expect(s.preview.condition.snapshot(actor).lastDamage).toBe(25);
    expect(s.preview.strikeEffects).toBe(0);
  });
});
