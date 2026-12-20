import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { loadMatchResources } from "@/data/combat/matchResources";
import { ringGeometry } from "@/data/combat/movement";
import { resolveSinglesWrestler } from "@/data/combat/singlesRoster";
import { applyPlayerMappings, defaultPlayerMappings, exportPlayerMappings } from "@/data/controls";
import { InputRouter } from "@/game/InputRouter";
import { availableAttack } from "@/game/combat/attackSelection";
import { UPDATE_MS } from "@/game/combat/fixedTick";
import { angleDifference, bearing, distance, unit, type Vec2 } from "@/game/combat/geometry";
import { BUTTON } from "@/game/combat/input/buttons";
import { LOCATION } from "@/game/combat/location";
import { endPosture } from "@/game/combat/reactionRules";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import { prepareMatch, type SinglesMatchRun } from "@/ui/combat/matchBootstrap";
import {
  MatchSelectionChangedError, MatchSession, randomMatchSeed, type MatchResultCommitEvent,
  type MatchSessionAssets, type MatchSessionDiagnostic, type MatchSessionOptions, type MatchSessionPresentation,
  type SinglesWriterLayout,
} from "@/ui/combat/matchSession";
import { bytes, createController, loadFixture } from "./matchDevHarness";

let resources: Awaited<ReturnType<typeof loadFixture>>;
const releases: Array<() => void> = [];
beforeAll(async () => { resources = await loadFixture(); }, 30_000);
afterEach(() => {
  for (const release of releases.splice(0)) release();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const HUMAN = { kind: "human", slot: 0 } as const;
const CPU = { kind: "cpu", difficulty: "normal" } as const;
const TWO_HUMANS: SinglesWriterLayout = [HUMAN, { kind: "human", slot: 1 }];
const HUMAN_IDLE: SinglesWriterLayout = [HUMAN, { kind: "idle" }];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function setup(options: Partial<MatchSessionOptions> = {}, combat?: Pick<MatchSessionAssets, "prepared" | "participants">) {
  const window = new EventTarget();
  const pads: (ReturnType<typeof createController> | null)[] = [];
  let poll: FrameRequestCallback | undefined;
  const router = new InputRouter({
    window, document: new EventTarget(), hidden: () => false, gamepads: () => pads,
    requestFrame: callback => { poll = callback; return 1; }, cancelFrame: () => { poll = undefined; },
  });
  router.start();
  let time = 0;
  let run!: SinglesMatchRun;
  const audio = {
    setSfxEnabled: vi.fn(), setBgmEnabled: vi.fn(), playImpact: vi.fn(), playDirectorCue: vi.fn(),
    clearImpacts: vi.fn(), clearMatchCues: vi.fn(), release: vi.fn(),
  };
  const render = vi.fn<MatchSessionPresentation["render"]>(next => { run = next as SinglesMatchRun; });
  const setCamera = vi.fn();
  const disposeScene = vi.fn();
  const assets: MatchSessionAssets = {
    prepared: combat?.prepared ?? resources.prepared,
    participants: combat?.participants ?? [resources.fixture.participants[0], resources.fixture.participants[1]],
    arenaKey: "raw", originSaveId: "save-1", presentation: { render, dispose: disposeScene, setCamera },
  };
  const load = vi.fn(async (_signal: AbortSignal) => assets);
  const onDiagnostic = vi.fn<(diagnostic: MatchSessionDiagnostic) => void>();
  const changed = vi.fn();
  let attempts = 0;
  const seedSource = vi.fn(() => 100n + BigInt(attempts++));
  let ids = 0;
  const runIdSource = vi.fn(() => `run-${++ids}`);
  const onCommitResult = vi.fn<(event: MatchResultCommitEvent) => void>();
  const menuInput = vi.fn(() => true);
  const session = new MatchSession({ router, audio, load, changed, menuInput, onDiagnostic }, {
    writers: [HUMAN, CPU], start: { preBellUpdates: 0 }, seedSource, runIdSource, onCommitResult, ...options,
  });
  releases.push(() => { session.dispose(); router.dispose(); });
  const rawButton = (code: string, down: boolean) => window.dispatchEvent(Object.assign(
    new Event(down ? "keydown" : "keyup", { cancelable: true }), { code, key: code, repeat: false },
  ));
  const frame = (ms = 0) => { time += ms; poll?.(time); session.frame(time); };
  return {
    session, audio, load, assets, render, setCamera, disposeScene, changed, onDiagnostic, menuInput,
    seedSource, runIdSource, onCommitResult, router, pads, frame, rawButton,
    get run() { return run; },
    key(code: string) { rawButton(code, true); rawButton(code, false); },
    async launch() { await session.launch(); frame(); },
    updates(count: number) { for (let i = 0; i < count; i++) frame(UPDATE_MS); },
    connect(slot: 0 | 1) {
      const pad = pads[slot] = createController(slot);
      frame();
      expect(router.assignDevice(slot, router.devices().gamepads.find(row => row.device.index === slot)!.device).ok).toBe(true);
      frame();
      return pad;
    },
  };
}

describe("Production Singles combat inputs with bundled wrestler resources", () => {
  const participants = [resolveSinglesWrestler("steve-austin", 0), resolveSinglesWrestler("chris-benoit", 1)] as const;
  let prepared: MatchSessionAssets["prepared"];
  beforeAll(async () => {
    prepared = await prepareMatch(participants, (movesets, modelPaths) => loadMatchResources({ movesets, modelPaths, bytes }));
  }, 30_000);

  async function launch() {
    const h = setup({ writers: HUMAN_IDLE }, { participants, prepared });
    await h.launch();
    h.updates(1); // Bell rearm before the first input.
    expect(h.session.snapshot().screen).toBe("running");
    return h;
  }

  async function advanceUntil(h: Awaited<ReturnType<typeof launch>>, predicate: () => boolean, limit: number) {
    const states = new Set<string>();
    for (let update = 0; update < limit && !predicate(); update++) {
      if (h.session.snapshot().loadingMove) {
        await vi.waitFor(() => expect(h.run.runtime.loadingMove).toBe(false));
        h.frame();
      }
      h.updates(1);
      expect(h.session.snapshot().screen).toBe("running");
      states.add(h.run.match.wrestlers.map(w => `${w.state}/${file(w)}`).join(", "));
    }
    expect(predicate(), `state and clip history: ${[...states].join(" → ")}`).toBe(true);
  }

  function place(w: Wrestler, position: Vec2, yaw: number) {
    const body = w.body!;
    Object.assign(body.position, position);
    body.yaw = yaw;
    body.commitPose(true);
  }

  const file = (w: Wrestler) => w.body!.animation!.clip.file;

  it.each(["held", "tapped"])("lands an off-center Irish whip on a %s diagonal and accepts a corner move", async direction => {
    const h = await launch();
    const { match, runtime } = h.run;
    const [actor, target] = match.wrestlers;
    place(actor, { x: 125, z: -135 }, 0);
    place(target, { x: 125, z: -61 }, 180);
    const cornerIndex = 3; // Up + Right in the match camera is world -X, +Z.
    const corner = ringGeometry.corners[cornerIndex];
    h.key("KeyK");
    await advanceUntil(h, () => actor.engagement !== null && runtime.grapples.lockupPhase(actor.engagement)?.phase === "picking", 30);
    expect(actor.engagement!.hold.turnbuckle).toBe(false);

    if (direction === "tapped") {
      h.key("KeyW");
      h.key("KeyD");
      h.key("Period");
      h.updates(1);
    } else {
      h.rawButton("KeyW", true);
      h.rawButton("KeyD", true);
      h.key("Period");
      h.updates(1);
      h.rawButton("KeyW", false);
      h.rawButton("KeyD", false);
    }
    expect([actor.state, target.state, file(target)]).toEqual([11, 12, 11982]);
    await advanceUntil(h, () => target.state === STATE.RUNNING, 55);
    expect(target.body!.run.corner).toBe(cornerIndex);
    expect(target.body!.run.bits & 0x20).toBe(0x20);
    await advanceUntil(h, () => target.state === STATE.CORNER_STUCK && file(target) === 12052, 95);
    expect(target.body!.animation!.loop).toBe(false);
    await advanceUntil(h, () => file(target) === 12056, 35);
    expect(target.state).toBe(STATE.CORNER_STUCK);
    expect([file(target), target.lastEndCode, target.body!.loc.bits]).toEqual([12056, 7, LOCATION.RING]);
    expect(target.body!.animation!.loop).toBe(true);
    expect(distance(target.body!.position, corner)).toBeCloseTo(56.6);
    const outward = unit(corner);
    expect(angleDifference(target.body!.yaw, bearing(outward) + 180)).toBeCloseTo(0);

    place(actor, { x: target.body!.pelvis.x - outward.x * 72, z: target.body!.pelvis.z - outward.z * 72 }, bearing(outward));
    h.key("KeyK");
    await advanceUntil(h, () => actor.engagement !== null && runtime.grapples.lockupPhase(actor.engagement)?.phase === "picking", 30);
    expect(actor.engagement).toMatchObject({ kind: "lockup", corner: cornerIndex, hold: { turnbuckle: true, back: false } });
    expect([file(actor), file(target)]).toEqual([11913, 11914]);
    h.key("KeyK");
    await advanceUntil(h, () => actor.state === STATE.MOVE_ACTOR && target.state === STATE.MOVE_RECEIVER, 30);
    expect(runtime.activeMove(actor)?.slot).toBe(108);
  });

  it.each([
    { approach: "front", targetYaw: 180, slot: 104, tap: true },
    { approach: "rear", targetYaw: 0, slot: 105, tap: false },
  ])("connects a fresh running A from the $approach after staging the assigned three clips", async ({ targetYaw, slot, tap }) => {
    const h = await launch();
    const { match, runtime } = h.run;
    const [actor, target] = match.wrestlers;
    place(actor, { x: 0, z: -82 }, 0);
    place(target, { x: 0, z: 0 }, targetYaw);
    const start = availableAttack(actor.moveset!, slot, combatCatalog)!;
    const move = combatCatalog.masters.get(start.master.id + 2)!;
    const files = [start.master.actorFile, move.actorFile, move.receiverFile];
    for (const file of files) expect(() => prepared.clips.get(file)).toThrow(/not loaded/);
    const stage = vi.spyOn(prepared.clips, "load");
    h.key("Period");
    h.updates(1);
    expect(actor.state).toBe(STATE.RUNNING);
    expect(actor.body!.position.z).toBeGreaterThan(-82);
    expect(distance(actor.body!.pelvis, target.body!.pelvis)).toBeLessThan(78);
    expect(target.state).toBe(STATE.STANDING);

    h.rawButton("KeyK", true);
    if (tap) h.rawButton("KeyK", false);
    h.updates(1);
    if (!tap) h.rawButton("KeyK", false);
    expect(actor.pad.pressed & BUTTON.A).toBe(BUTTON.A);
    expect(actor.pad.down & BUTTON.A).toBe(tap ? 0 : BUTTON.A);
    expect(h.session.snapshot().loadingMove).toBe(true);
    expect(actor.engagement).toBeNull();
    const approachPoint = { ...actor.body!.pelvis };
    const receiverPoint = { ...target.body!.pelvis };
    await advanceUntil(h, () => actor.state === STATE.GRAPPLE_ATTEMPT, 6);
    expect(stage.mock.calls.flatMap(([group]) => group)).toEqual(files);
    expect([actor.pad.down & BUTTON.A, file(actor)]).toEqual([0, start.master.actorFile]);
    expect(distance(approachPoint, actor.body!.pelvis)).toBeLessThan(20);
    await advanceUntil(h, () => actor.state === STATE.MOVE_ACTOR && target.state === STATE.MOVE_RECEIVER, 12);
    expect(actor.engagement).toBe(target.engagement);
    expect(actor.engagement?.kind).toBe("running");
    expect([file(actor), file(target)]).toEqual([move.actorFile, move.receiverFile]);
    expect(distance(receiverPoint, target.body!.pelvis)).toBeLessThanOrEqual(50);
    const before = runtime.condition.snapshot(target).health;
    await advanceUntil(h, () => target.state === STATE.LYING, 150);
    expect(runtime.condition.snapshot(target).health).toBeLessThan(before);
    expect(runtime.pairedEffects).toBe(1);
    expect(match.engagements).toHaveLength(0);
  });

  it("keeps the existing running strike priority when A and B are tapped together", async () => {
    const h = await launch();
    const [actor, target] = h.run.match.wrestlers;
    place(actor, { x: 0, z: -87 }, 0);
    place(target, { x: 0, z: 0 }, 180);
    const stage = vi.spyOn(prepared.clips, "load");
    h.key("Period");
    h.updates(1);
    expect(actor.state).toBe(STATE.RUNNING);
    h.key("KeyK");
    h.key("KeyL");
    h.updates(1);
    expect(actor.pad.pressed & (BUTTON.A | BUTTON.B)).toBe(BUTTON.A | BUTTON.B);
    expect(actor.state).toBe(STATE.RUNNING_STRIKE);
    expect(stage).not.toHaveBeenCalled();
  });

  it("ignores a fresh running A while moving away from the nearby standing target", async () => {
    const h = await launch();
    const [actor, target] = h.run.match.wrestlers;
    place(actor, { x: 0, z: -54 }, 0);
    place(target, { x: 0, z: 0 }, 180);
    h.rawButton("KeyS", true);
    h.key("Period");
    h.updates(1);
    h.rawButton("KeyS", false);
    expect(actor.state).toBe(STATE.RUNNING);
    expect(distance(actor.body!.pelvis, target.body!.pelvis)).toBeLessThan(78);
    const stage = vi.spyOn(prepared.clips, "load");
    const before = actor.body!.position.z;
    h.key("KeyK");
    h.updates(1);
    expect(actor.pad.pressed & BUTTON.A).toBe(BUTTON.A);
    expect(actor.state).toBe(STATE.RUNNING);
    expect(actor.body!.position.z).toBeLessThan(before);
    expect(stage).not.toHaveBeenCalled();
    expect(h.run.match.engagements).toHaveLength(0);
  });

  it.each(["pause", "blur"])("discards a staged running grapple across a genuine %s", async interruption => {
    const h = await launch();
    const [actor, target] = h.run.match.wrestlers;
    place(actor, { x: 0, z: -82 }, 0);
    place(target, { x: 0, z: 0 }, 180);
    const gate = deferred<void>();
    const load = prepared.clips.load;
    const stage = vi.spyOn(prepared.clips, "load").mockImplementation(async files => {
      await gate.promise;
      return load(files);
    });
    h.key("Period");
    h.updates(1);
    h.key("KeyK");
    h.updates(1);
    expect(h.session.snapshot().loadingMove).toBe(true);
    if (interruption === "pause") {
      h.key("Enter");
      expect(h.session.snapshot().screen).toBe("paused");
    } else {
      h.session.setForeground(false);
    }
    gate.resolve();
    await vi.waitFor(() => expect(h.run.runtime.loadingMove).toBe(false));
    if (interruption === "pause") h.key("Enter");
    else h.session.setForeground(true);
    h.frame();
    for (let update = 0; update < 6; update++) {
      h.updates(1);
      expect(actor.runningGrappleAttempt).toBe(false);
      expect(actor.engagement).toBeNull();
    }
    expect(stage).toHaveBeenCalledTimes(3);
    expect(h.session.snapshot()).toMatchObject({ screen: "running", loadingMove: false });
  });

  const postures = [
    { name: "face-up", code: 46, setupFile: 12520, z: -70, atHead: true, slot: 236, rollCode: 47, rollFile: 12521 },
    { name: "face-down", code: 47, setupFile: 12521, z: -70, atHead: false, slot: 242, rollCode: 46, rollFile: 12520 },
    { name: "sitting-up", code: 44, setupFile: 12202, z: -70, atHead: true, slot: 244, rollCode: 47, rollFile: 12521 },
    { name: "all-fours", code: 45, setupFile: 12227, z: 70, atHead: true, slot: 246, rollCode: 46, rollFile: 12520 },
  ];

  function downed(h: Awaited<ReturnType<typeof launch>>, code: number, z: number) {
    const { match, runtime } = h.run;
    const [actor, target] = match.wrestlers;
    place(actor, { x: 0, z }, z < 0 ? 0 : 180);
    place(target, { x: 0, z: 0 }, 0);
    target.setEndPosture(code);
    match.setState(target, STATE.LYING);
    runtime.timers.extendGetUp(target, 200);
    expect(distance(actor.body!.pelvis, target.body!.pelvis)).toBeLessThan(100);
    return { actor, target };
  }

  it.each(postures)("plays the $name ground slot after a single standing A tap", async ({ code, setupFile, z, atHead, slot }) => {
    const h = await launch();
    const { actor, target } = downed(h, code, z);
    const { runtime } = h.run;
    expect(file(target)).toBe(setupFile);
    h.key("KeyK");
    h.updates(1);
    expect([actor.state, target.state, file(actor), file(target)]).toEqual([70, 71, 12168, setupFile]);
    expect(runtime.mat.groundSnapshot(actor)).toMatchObject({ atHead, posture: endPosture(code) });
    const move = availableAttack(actor.moveset!, slot, combatCatalog)!;
    await advanceUntil(h, () => actor.state === STATE.MOVE_ACTOR && target.state === STATE.MOVE_RECEIVER, 35);
    expect(runtime.activeMove(actor)?.slot).toBe(slot);
    expect([file(actor), file(target)]).toEqual([move.master.actorFile, move.master.receiverFile]);
  });

  it.each([
    { input: "A", key: "KeyK", states: [70, 71] },
    { input: "C-Left", key: "Comma", states: [54, 55] },
  ])("accepts standing $input at the downed target's head outside pelvis range", async ({ key, states }) => {
    const h = await launch();
    const { actor, target } = downed(h, 20, -70);
    expect(file(target)).toBe(12877);
    const head = target.body!.joints[4], pelvis = target.body!.pelvis;
    const outward = unit({ x: head.x - pelvis.x, z: head.z - pelvis.z });
    place(actor, { x: head.x + outward.x * 50, z: head.z + outward.z * 50 }, bearing(outward) + 180);
    expect(distance(actor.body!.pelvis, pelvis)).toBeGreaterThan(100);
    expect(distance(actor.body!.pelvis, head)).toBeLessThan(66);
    h.key(key);
    h.updates(1);
    expect([actor.state, target.state]).toEqual(states);
    if (key === "KeyK") {
      expect(file(target)).toBe(12877);
      expect(h.run.runtime.mat.groundSnapshot(actor)?.atHead).toBe(true);
    } else {
      expect(distance(pelvis, target.body!.pelvis)).toBeLessThan(20);
    }
  });

  it.each(["KeyK", "Comma"])("protects the getting-up target from a fresh %s tap", async key => {
    const h = await launch();
    const { target } = downed(h, 46, -70);
    h.run.match.setState(target, STATE.GETTING_UP);
    expect(target.posture.lying).toBe(true);
    h.key(key);
    h.updates(16);
    expect(target.state).toBe(STATE.GETTING_UP);
    expect(h.run.match.engagements).toHaveLength(0);
    expect(h.session.snapshot().screen).toBe("running");
  });

  it.each(postures)("rolls $name into the opposite flat lying pose on a standing C-Left tap", async ({ code, z, rollCode, rollFile }) => {
    const h = await launch();
    const { actor, target } = downed(h, code, z);
    const startingPelvis = { ...target.body!.pelvis };
    h.key("Comma");
    h.updates(1);
    expect([actor.state, target.state]).toEqual([STATE.ROLLOVER_ACTOR, STATE.ROLLOVER_RECEIVER]);
    expect(actor.engagement).toBe(target.engagement);
    expect(distance(startingPelvis, target.body!.pelvis)).toBeLessThan(20);
    if (code === 44 || code === 45) {
      const bridge = code === 44 ? 12204 : 12229;
      expect(file(target)).toBe(bridge);
      await advanceUntil(h, () => file(target) !== bridge, target.body!.animation!.clip.length + 5);
      expect([actor.state, target.state]).toEqual([STATE.ROLLOVER_ACTOR, STATE.ROLLOVER_RECEIVER]);
      expect(actor.engagement).toBe(target.engagement);
    }
    const rollout = target.body!.animation!.clip;
    expect(endPosture(rollout.endCode)).toEqual(endPosture(rollCode));
    let lastPairedPelvis = { ...target.body!.pelvis };
    await advanceUntil(h, () => {
      if (target.state === STATE.LYING) return true;
      lastPairedPelvis = { ...target.body!.pelvis };
      return false;
    }, rollout.length + 5);
    expect(h.run.match.engagements).toHaveLength(0);
    expect(distance(lastPairedPelvis, target.body!.pelvis)).toBeLessThan(20);
    expect(target.lastEndCode).toBe(rollCode);
    expect(target.posture).toEqual(endPosture(rollCode));
    expect(file(target)).toBe(rollFile);
    expect(target.body!.animation!.loop).toBe(true);
  });

  it("holds C-Left inside a ground engagement to drag, then plays the paired let-go", async () => {
    const h = await launch();
    const { actor, target } = downed(h, 46, -70);
    const origin = { ...target.body!.pelvis };
    h.key("KeyK");
    h.updates(1);
    const ground = actor.engagement;
    expect(ground?.kind).toBe("ground");
    h.rawButton("Comma", true);
    await advanceUntil(h, () => file(actor) === 12328, 100);
    expect([actor.state, target.state, file(target)]).toEqual([70, 71, 12329]);
    expect(actor.engagement).toBe(ground);
    h.rawButton("Comma", false);
    await advanceUntil(h, () => file(actor) === 12330, 100);
    expect(file(target)).toBe(12331);
    expect(distance(origin, target.body!.pelvis)).toBeGreaterThan(10);
    await advanceUntil(h, () => file(actor) === 12168, 100);
    expect([actor.state, target.state, file(target)]).toEqual([70, 71, 12520]);
    expect(target.posture).toEqual(endPosture(46));
  });
});

function ringOut(run: SinglesMatchRun, slot: 0 | 1) {
  const body = run.match.wrestlers[slot].body!;
  Object.assign(body.position, { x: slot ? 120 : -120, y: 0, z: 360 });
  body.loc.applyCode(2, body.position);
  body.commitPose(true);
}

function startLateLoad(h: ReturnType<typeof setup>) {
  const { match, runtime } = h.run;
  const [actor, receiver] = match.wrestlers;
  actor.body!.position.x = -32;
  receiver.body!.position.x = 32;
  const enter = runtime.grapples.prepareLockup(actor, receiver, {
    strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
    specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
  }, match);
  expect(enter).toBeTruthy();
  enter!();
  match.rng.draw = () => 999;
  h.updates(8);
  h.key("KeyK");
  h.frame(600);
  expect(h.session.snapshot()).toMatchObject({ loadingMove: true, director: { elapsedActiveTicks: 9 } });
}

it("uses two unsigned entropy words and generates a UUID for every attempt", async () => {
  const fill = vi.fn((words: Uint32Array) => words.set([0xfedcba98, 0x76543210]));
  expect(randomMatchSeed(fill)).toBe(0xfedcba9876543210n);
  expect(fill.mock.calls[0][0]).toBeInstanceOf(Uint32Array);
  expect(fill.mock.calls[0][0]).toHaveLength(2);
  expect(randomMatchSeed()).toBeGreaterThanOrEqual(0n);
  expect(randomMatchSeed()).toBeLessThanOrEqual(0xffffffffffffffffn);
  const h = setup({ runIdSource: undefined, seedSource: undefined });
  await h.launch();
  const first = h.session.snapshot();
  await h.session.rematch();
  const second = h.session.snapshot();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  expect(first.runId).toMatch(uuid);
  expect(second.runId).toMatch(uuid);
  expect(second.runId).not.toBe(first.runId);
});

it("launches Human vs CPU and retains camera and audio on a new seeded run", async () => {
  const h = setup();
  await h.launch();
  const first = h.run;
  expect(h.render.mock.calls[0]).toEqual([first, 1]);
  expect(h.session.snapshot()).toMatchObject({
    screen: "running", seed: 100n, runId: "run-1",
    participants: [{ index: 0, writer: "human" }, { index: 1, writer: "cpu" }],
  });
  expect(first.cpuWriters[0]).toBeNull();
  expect(first.cpuWriters[1]?.controller.difficulty).toBe("normal");
  h.updates(1);
  h.rawButton("KeyD", true);
  h.updates(1);
  // Under the right-handed -Z match camera, D-Pad Right (KeyD) maps to world -X (screen-right / east).
  expect(first.match.wrestlers[0].pad.down).toBe(BUTTON.LEFT);
  expect(first.match.wrestlers[0].body!.position.x).toBeLessThan(-110);
  expect(first.cpuWriters[1]?.controller.diagnostic().writer).toBe("cpu");

  h.session.setCamera("highAngle");
  h.session.setAudioSwitch("sfx", false);
  h.session.setAudioSwitch("bgm", false);
  await h.session.restart();
  expect(h.session.snapshot()).toMatchObject({
    screen: "running", seed: 101n, runId: "run-2", clock: "00:00",
    presentation: { camera: "highAngle", sfx: false, bgm: false },
  });
  expect(h.run.match).not.toBe(first.match);
  expect(h.run.director).not.toBe(first.director);
  expect(h.run.cpuWriters[1]?.controller).not.toBe(first.cpuWriters[1]?.controller);
  expect(h.run.cpuWriters[1]?.controller.rng.stateHex).not.toBe(first.cpuWriters[1]?.controller.rng.stateHex);
  expect(h.run.match.rng.seed).toBe(101n);
  expect(h.setCamera).toHaveBeenLastCalledWith("highAngle");
  expect(h.audio.setSfxEnabled).toHaveBeenCalledExactlyOnceWith(false);
  expect(h.audio.setBgmEnabled).toHaveBeenCalledExactlyOnceWith(false);
  expect(h.audio.release).not.toHaveBeenCalled();
  expect(h.disposeScene).toHaveBeenCalledTimes(1);
  expect(h.onCommitResult).not.toHaveBeenCalled();
});

it("aligns human D-pad directions with the right-handed -Z match camera (Up=+Z, Down=-Z, Left=+X, Right=-X)", async () => {
  const h = setup({ writers: HUMAN_IDLE, start: { preBellUpdates: 0 } });
  await h.launch();
  const actor = h.run.match.wrestlers[0];
  h.updates(1); // Tick 0 bell rearm

  const move = (key: string) => {
    const start = { x: actor.body!.position.x, z: actor.body!.position.z };
    h.rawButton(key, true);
    h.updates(6);
    h.rawButton(key, false);
    h.updates(1);
    return { dx: actor.body!.position.x - start.x, dz: actor.body!.position.z - start.z };
  };

  expect(move("KeyW").dz).toBeGreaterThan(10); // North (+Z)
  expect(move("KeyS").dz).toBeLessThan(-10);   // South (-Z)
  expect(move("KeyA").dx).toBeGreaterThan(10); // West / screen-left (+X)
  expect(move("KeyD").dx).toBeLessThan(-10);   // East / screen-right (-X)
});

it("runs two CPU slots with independent streams and keeps P1 mapped Start and menus", async () => {
  const h = setup({ writers: [CPU, { kind: "cpu", difficulty: "easy" }] });
  await h.launch();
  const [left, right] = h.run.cpuWriters;
  expect(left!.controller.rng.stream).not.toBe(right!.controller.rng.stream);
  expect(left!.controller.rng.stream).not.toBe(h.run.match.rng.stream);
  const before = h.run.match.rng.stateHex;
  h.updates(8);
  expect(left!.controller.diagnostic().decisionTick).not.toBeNull();
  expect(right!.controller.diagnostic().decisionTick).not.toBeNull();
  expect(h.run.match.rng.stateHex).toBe(before);
  h.key("Enter");
  expect(h.session.snapshot()).toMatchObject({ screen: "paused", disconnectedSlots: [] });
  h.key("KeyK");
  expect(h.menuInput).toHaveBeenCalledWith(expect.objectContaining({ input: "a" }));
  h.frame(5_000);
  expect(h.run.match.tick).toBe(8);
  h.key("Enter");
  h.frame(5_000);
  expect(h.run.match.tick).toBe(8);
  h.updates(1);
  expect(h.run.match.tick).toBe(9);
});

it.each([0, 1] as const)("freezes when human controller slot %i disconnects and gates held inputs after explicit rejoin and Resume", async slot => {
  const mappings = exportPlayerMappings();
  applyPlayerMappings(defaultPlayerMappings());
  releases.push(() => applyPlayerMappings(mappings));
  const h = setup({ writers: TWO_HUMANS });
  const pad = h.connect(slot);
  if (slot === 0) h.connect(1);
  await h.launch();
  expect(h.run.cpuWriters).toEqual([null, null]);
  h.updates(1);
  h.frame();
  pad.buttons[0].pressed = true;
  pad.axes[0] = 1;
  h.updates(1);
  const wrestler = h.run.match.wrestlers[slot];
  expect(wrestler.pad.down & BUTTON.A).toBe(BUTTON.A);
  h.pads[slot] = null;
  h.frame(5_000);
  expect(h.session.snapshot()).toMatchObject({
    screen: "paused", disconnectedSlots: [slot], director: { elapsedActiveTicks: 2 },
  });
  expect(h.session.resume()).toBe(false);

  h.pads[slot] = pad;
  h.frame(5_000);
  expect(h.session.resume()).toBe(false);
  expect(h.router.assignDevice(slot, h.router.devices().gamepads.find(row => row.device.index === slot)!.device).ok).toBe(true);
  expect(h.session.snapshot()).toMatchObject({ screen: "paused", disconnectedSlots: [] });
  h.frame(5_000);
  expect(h.run.match.tick).toBe(2);
  expect(h.session.resume()).toBe(true);
  h.frame(5_000);
  h.updates(1);
  expect(wrestler.pad).toMatchObject({ down: 0, pressed: 0, stick: { x: 0, y: 0 } });
  pad.buttons[0].pressed = false;
  pad.axes[0] = 0;
  h.updates(1);
  pad.buttons[0].pressed = true;
  pad.axes[0] = 1;
  h.updates(1);
  expect(wrestler.pad).toMatchObject({ down: BUTTON.A, pressed: BUTTON.A, stick: { x: 80, y: 0 } });
});

it("starts paused for an unassigned required slot and reports two simultaneous disconnects", async () => {
  const h = setup({ writers: TWO_HUMANS });
  await h.launch();
  expect(h.session.snapshot()).toMatchObject({ screen: "paused", disconnectedSlots: [1] });
  h.connect(0);
  h.connect(1);
  expect(h.session.resume()).toBe(true);
  h.pads[0] = h.pads[1] = null;
  h.frame(1_000);
  expect(h.session.snapshot()).toMatchObject({
    screen: "paused", disconnectedSlots: [0, 1], director: { elapsedActiveTicks: 0 },
  });
});

it.each([0, 30])("rearms held input at the %i-tick bell and discards elapsed time on pause and blur", async preBellUpdates => {
  const h = setup({ writers: HUMAN_IDLE, start: { preBellUpdates } });
  await h.launch();
  const [actor] = h.run.match.wrestlers;
  h.rawButton("KeyD", true);
  h.updates(preBellUpdates);
  expect(h.session.snapshot().director?.elapsedActiveTicks).toBe(0);
  expect(h.audio.playDirectorCue).not.toHaveBeenCalled();
  h.frame(UPDATE_MS / 2);
  expect(h.run.match.tick).toBe(preBellUpdates);
  h.frame(UPDATE_MS / 2);
  expect(actor.pad.down).toBe(0);
  expect(h.audio.playDirectorCue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "bell", tick: preBellUpdates }));
  expect(h.session.snapshot().director?.elapsedActiveTicks).toBe(1);
  h.session.pause();
  h.frame(10_000);
  h.session.resume();
  h.frame(10_000);
  h.session.setForeground(false);
  h.frame(10_000);
  h.session.setForeground(true);
  h.frame(10_000);
  expect(h.session.snapshot().director?.elapsedActiveTicks).toBe(1);
  h.updates(1);
  expect(actor.pad.down).toBe(0);
  expect(h.session.snapshot().director?.elapsedActiveTicks).toBe(2);
  expect(h.audio.playDirectorCue).toHaveBeenCalledTimes(1);
  expect(h.audio.clearMatchCues).toHaveBeenCalled();
});

it("freezes at the committed pose for a late move load and re-arms without catch-up", async () => {
  const h = setup({ writers: HUMAN_IDLE });
  const pending = deferred<void>();
  const load = resources.prepared.clips.load;
  vi.spyOn(resources.prepared.clips, "load").mockImplementation(async files => {
    await pending.promise;
    await load(files);
  });
  await h.launch();
  startLateLoad(h);
  h.frame(10_000);
  expect(h.run.match.tick).toBe(9);
  expect(h.audio.clearMatchCues).toHaveBeenCalled();
  pending.resolve();
  await vi.waitFor(() => expect(h.run.runtime.loadingMove).toBe(false));
  h.frame(10_000);
  expect(h.session.snapshot().loadingMove).toBe(false);
  expect(h.run.match.tick).toBe(9);
  h.updates(1);
  expect(h.run.match.tick).toBe(10);
  expect(h.run.match.wrestlers[0].state).toBe(85);
});

it.each(["rejection", "timeout"])("interrupts a late clip %s, even while paused, and can retry", async kind => {
  if (kind === "timeout") vi.useFakeTimers();
  const h = setup({ writers: HUMAN_IDLE, loadTimeoutMs: 100 });
  const pending = deferred<void>();
  const clipLoad = vi.spyOn(resources.prepared.clips, "load").mockReturnValue(pending.promise);
  await h.launch();
  startLateLoad(h);
  h.session.pause();
  if (kind === "timeout") await vi.advanceTimersByTimeAsync(100);
  else pending.reject(new Error("private clip path"));
  await vi.waitFor(() => expect(h.session.snapshot().screen).toBe("gap"));
  expect(h.session.snapshot()).toMatchObject({
    recovery: { kind: "interrupted", title: "Match interrupted", canRematch: true }, result: null, loadingMove: false,
  });
  expect(h.session.snapshot().recovery?.message).not.toContain("private clip path");
  expect(h.onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ kind: "clip", tick: 9 }));
  expect(h.onCommitResult).not.toHaveBeenCalled();
  clipLoad.mockRestore();
  await h.session.rematch();
  expect(h.session.snapshot()).toMatchObject({ screen: "running", seed: 101n, runId: "run-2", recovery: null });
});

it("observes one frozen result at the count-out latch before advancing the detached winning pose", async () => {
  const h = setup({ writers: HUMAN_IDLE });
  await h.launch();
  ringOut(h.run, 1);
  h.updates(299);
  expect(h.onCommitResult).not.toHaveBeenCalled();
  h.updates(1);
  const { match } = h.run;
  const [winner] = match.wrestlers;
  const official = h.session.snapshot();
  expect(official).toMatchObject({
    screen: "result", winnerPresentationActive: true, director: { phase: "ending", clock: "00:10" },
    result: { kind: "count_out", winner: 0, winnerName: "AUSTIN", loser: 1 },
  });
  const event = h.onCommitResult.mock.calls[0][0];
  expect(event).toMatchObject({ runId: "run-1", seed: 100n, participantIds: ["steve-austin", "aki-man"],
    arenaKey: "raw", originSaveId: "save-1", result: { kind: "count_out", winner: 0, elapsedActiveTicks: 300 },
    rules: { countOut: { enabled: true, limit: 10 } },
  });
  expect(Object.isFrozen(event) && Object.isFrozen(event.result) && Object.isFrozen(event.participantIds)).toBe(true);
  const lastCues = h.audio.playDirectorCue.mock.calls.map(([cue]) => cue);
  expect(lastCues.filter(cue => cue.kind === "outside_count").map(cue => cue.count)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(lastCues.at(-1)).toMatchObject({ kind: "result", result: event.result });
  const override = h.render.mock.lastCall?.[2]?.get(0);
  const taunt = availableAttack(winner.moveset!, 235, combatCatalog)!;
  expect(override?.wrestler).not.toBe(winner);
  expect(override?.wrestler.body?.animation?.clip.file).toBe(taunt.master.actorFile);
  const finalRng = match.rng.stateHex;
  const finalFrame = winner.frame;
  h.key("KeyK");
  expect(h.menuInput).toHaveBeenCalledWith(expect.objectContaining({ input: "a" }));
  h.updates(160);
  expect(h.session.snapshot()).toMatchObject({ screen: "result", winnerPresentationActive: false, director: { phase: "finished" } });
  expect(h.onCommitResult).toHaveBeenCalledTimes(1);
  expect(match.tick).toBe(300);
  expect(match.rng.stateHex).toBe(finalRng);
  expect(winner.frame).toBe(finalFrame);

  await h.session.rematch();
  h.frame();
  ringOut(h.run, 1);
  h.updates(300);
  expect(h.onCommitResult.mock.calls.map(([event]) => event.runId)).toEqual(["run-1", "run-2"]);
  await h.session.rematch();
  expect(h.session.snapshot()).toMatchObject({ screen: "running", winnerPresentationActive: false, result: null, runId: "run-3" });
});

it.each(["draw", "pinfall"] as const)("skips the detached taunt for a %s and publishes its official cues", async kind => {
  const h = setup({ writers: HUMAN_IDLE });
  await h.launch();
  if (kind === "draw") {
    ringOut(h.run, 0);
    ringOut(h.run, 1);
    h.updates(300);
  } else {
    const { match, runtime } = h.run;
    const [actor, receiver] = match.wrestlers;
    runtime.condition.set(receiver, { health: 0, lastDamage: 60 });
    match.setState(receiver, STATE.LYING);
    expect(runtime.mat.startPin(actor, receiver, match)).toBeTruthy();
    h.updates(120);
    const pins = h.audio.playDirectorCue.mock.calls.map(([cue]) => cue).filter(cue => cue.kind === "pin_count");
    expect(pins.map(cue => cue.count)).toEqual([1, 2, 3]);
  }
  expect(h.session.snapshot()).toMatchObject({
    screen: "result", winnerPresentationActive: false, director: { phase: "finished" },
    result: { kind: kind === "draw" ? "count_out" : kind, winner: kind === "draw" ? null : 0 },
  });
  expect(h.onCommitResult).toHaveBeenCalledTimes(1);
  expect(h.render.mock.lastCall?.[2]).toBeUndefined();
});

it("isolates an observer's rejected persistence promise from the committed result", async () => {
  const observer = vi.fn(async () => { throw new Error("save inaccessible"); });
  const h = setup({ writers: HUMAN_IDLE, onCommitResult: observer });
  await h.launch();
  ringOut(h.run, 1);
  h.updates(300);
  await vi.waitFor(() => expect(h.onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ kind: "observer" })));
  expect(h.session.snapshot()).toMatchObject({ screen: "result", recovery: null, result: { winner: 0 } });
  expect(observer).toHaveBeenCalledTimes(1);
});

it.each(["gap", "update", "abandon"] as const)("does not commit a result or leak uncommitted effects on %s", async kind => {
  const h = setup({ writers: HUMAN_IDLE });
  await h.launch();
  ringOut(h.run, 1);
  h.updates(299);
  if (kind === "abandon") {
    h.session.dispose();
    h.updates(1);
    expect(h.audio.release).toHaveBeenCalledTimes(1);
  } else {
    const { match, runtime } = h.run;
    const [actor, receiver] = match.wrestlers;
    const move = availableAttack(actor.moveset!, 174, combatCatalog)!;
    const original = match.update.bind(match);
    vi.spyOn(match, "update").mockImplementationOnce(() => {
      runtime.condition.applyRecordHit(actor, actor, receiver, move.record, move.slot, match);
      original();
      if (kind === "update") throw new Error("private simulation error");
      vi.spyOn(runtime, "namedGap").mockReturnValue({
        reason: "missing move", participant: 0, state: 123, frame: 45, move: null, clip: 67,
        path: "/private/asset", dependency: null, error: null,
      });
    });
    h.updates(1);
    expect(h.session.snapshot()).toMatchObject({
      screen: "gap", recovery: { kind: "interrupted" }, result: null, director: { phase: "halted" },
    });
    expect(h.onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ kind, tick: 299 }));
    expect(h.session.snapshot().recovery?.message).not.toContain("private");
    expect(h.audio.playImpact).not.toHaveBeenCalled();
    expect(h.audio.playDirectorCue.mock.calls.map(([cue]) => cue.kind)).not.toContain("result");
  }
  expect(h.onCommitResult).not.toHaveBeenCalled();
});

it("plays confirmed impact cues once and discards the pending audio on pause", async () => {
  const h = setup({ writers: HUMAN_IDLE });
  await h.launch();
  const { match, runtime } = h.run;
  const [actor, receiver] = match.wrestlers;
  const move = availableAttack(actor.moveset!, 174, combatCatalog)!;
  runtime.combat.reactions.receive(actor, receiver, 0, move.record, false, match, 0, move.slot);
  h.updates(1);
  expect(h.audio.playImpact).toHaveBeenCalledExactlyOnceWith("hit");
  const cleared = h.audio.clearImpacts.mock.calls.length;
  h.session.pause();
  expect(h.audio.clearImpacts).toHaveBeenCalledTimes(cleared + 1);
  h.frame(1000);
  h.session.resume();
  h.frame(1000);
  h.updates(1);
  expect(h.audio.playImpact).toHaveBeenCalledTimes(1);
});

it("aborts startup on replacement and dispose and disposes late resources without publishing them", async () => {
  const h = setup();
  const firstLoad = deferred<MatchSessionAssets>();
  const lateDispose = vi.fn();
  h.load.mockReturnValueOnce(firstLoad.promise);
  const first = h.session.launch();
  await vi.waitFor(() => expect(h.load).toHaveBeenCalledTimes(1));
  const signal = h.load.mock.calls[0][0];
  await h.session.restart();
  await first;
  expect(signal.aborted).toBe(true);
  expect(h.session.snapshot()).toMatchObject({ screen: "running", runId: "run-2" });
  const settled = h.changed.mock.calls.length;
  firstLoad.resolve({ ...h.assets, presentation: { render: vi.fn(), dispose: lateDispose } });
  await vi.waitFor(() => expect(lateDispose).toHaveBeenCalledTimes(1));
  expect(h.changed).toHaveBeenCalledTimes(settled);
  expect(h.render).toHaveBeenCalledTimes(1);

  const later = deferred<MatchSessionAssets>();
  h.load.mockReturnValueOnce(later.promise);
  const launch = h.session.rematch();
  await vi.waitFor(() => expect(h.load).toHaveBeenCalledTimes(3));
  h.session.dispose();
  await launch;
  later.resolve({ ...h.assets, presentation: { render: vi.fn(), dispose: lateDispose } });
  await vi.waitFor(() => expect(lateDispose).toHaveBeenCalledTimes(2));
  expect(h.load.mock.calls[2][0].aborted).toBe(true);
  expect(h.render).toHaveBeenCalledTimes(1);
  expect(h.audio.release).toHaveBeenCalledTimes(1);
});

it("settles an abandoned clip load without publishing diagnostics into a replacement run", async () => {
  const h = setup({ writers: HUMAN_IDLE });
  const pending = deferred<void>();
  const clipLoad = vi.spyOn(resources.prepared.clips, "load").mockReturnValue(pending.promise);
  await h.launch();
  startLateLoad(h);
  const retired = h.run;
  await h.session.restart();
  pending.reject(new Error("old request failed"));
  await Promise.resolve();
  await Promise.resolve();
  expect(retired.runtime.loadingMove).toBe(false);
  expect(h.session.snapshot()).toMatchObject({ screen: "running", runId: "run-2", loadingMove: false });
  expect(h.onDiagnostic).not.toHaveBeenCalled();
  clipLoad.mockRestore();
});

it("distinguishes unavailable assets, stale setup, and an interrupted renderer", async () => {
  const h = setup();
  h.load.mockRejectedValueOnce(new Error("/private/arena: HTTP 404"));
  await h.session.launch();
  expect(h.session.snapshot()).toMatchObject({
    screen: "error", runId: "run-1", recovery: { kind: "unavailable", title: "Match unavailable", canRematch: true },
  });
  expect(h.session.snapshot().recovery?.message).not.toContain("/private/arena");
  expect(h.onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ kind: "startup" }));
  await h.launch();
  h.render.mockImplementationOnce(() => { throw new Error("context failed"); });
  h.updates(1);
  expect(h.session.snapshot()).toMatchObject({ screen: "gap", recovery: { kind: "interrupted" } });
  expect(h.onDiagnostic).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "render" }));
  h.load.mockRejectedValueOnce(new MatchSelectionChangedError("arena removed"));
  await h.session.rematch();
  expect(h.session.snapshot()).toMatchObject({
    screen: "error", runId: "run-3", recovery: { kind: "unavailable", canRematch: false },
  });
  await h.session.rematch();
  expect(h.load).toHaveBeenCalledTimes(3);
  expect(h.onCommitResult).not.toHaveBeenCalled();
});
