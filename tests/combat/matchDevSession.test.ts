import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { InputRouter } from "@/game/InputRouter";
import { availableAttack } from "@/game/combat/attackSelection";
import { UPDATE_MS } from "@/game/combat/fixedTick";
import { LOCATION } from "@/game/combat/location";
import type { MatchPoseOverride } from "@/renderer/MatchArenaScene";
import { createMatch, type MatchRun } from "@/ui/combat/matchBootstrap";
import { MatchDevSession, type MatchDevSessionOptions } from "@/ui/combat/matchDevSession";
import { loadFixture, sessionHarness } from "./matchDevHarness";

let resources: Awaited<ReturnType<typeof loadFixture>>;
const harnesses: Array<{ release(): void }> = [];
beforeAll(async () => { resources = await loadFixture(); }, 30_000);
afterEach(() => harnesses.splice(0).forEach(h => h.release()));

function setup(createRun?: typeof createMatch) {
  const h = sessionHarness(resources, createRun);
  harnesses.push(h);
  return h;
}

function directedSetup(options: MatchDevSessionOptions = {}) {
  const win = new EventTarget();
  let poll: FrameRequestCallback | undefined;
  const router = new InputRouter({
    window: win, document: new EventTarget(), hidden: () => false, gamepads: () => [],
    requestFrame: callback => { poll = callback; return 1; },
    cancelFrame: () => { poll = undefined; },
  });
  const rawButton = (code: string, down: boolean, repeat = false) => win.dispatchEvent(Object.assign(
    new Event(down ? "keydown" : "keyup", { cancelable: true }), { code, key: code, repeat },
  ));
  const audio = {
    start: vi.fn(async () => {}), retry: vi.fn(async () => {}), release: vi.fn(), clearImpacts: vi.fn(),
    clearMatchCues: vi.fn(), playDirectorCue: vi.fn(),
    setSfxEnabled: vi.fn(), setBgmEnabled: vi.fn(), setMusicDepth: vi.fn(), playImpact: vi.fn(), playMenuCue: vi.fn(),
  };
  let run!: MatchRun;
  let now = 0;
  const render = vi.fn<(run: MatchRun, alpha: number, poseOverrides?: ReadonlyMap<number, MatchPoseOverride>) => void>();
  const session = new MatchDevSession({ router, audio, render, changed() {}, menuInput: () => false }, options);
  router.start();
  const h = {
    router, session, audio, render, rawButton,
    get run() { return run; },
    ready() {
      session.ready(resources.fixture, resources.prepared, (...args) => {
        run = createMatch(...args);
        return run;
      });
    },
    key(code: string) { rawButton(code, true); rawButton(code, false); },
    frame(ms = 0) { now += ms; poll?.(now); session.frame(now); },
    updates(n: number) { for (let i = 0; i < n; i++) this.frame(UPDATE_MS); },
    release() { session.dispose(); router.dispose(); },
  };
  harnesses.push(h);
  return h;
}

it("holds the exact simulation and interpolation on pause or a hidden tab, with a fresh time origin", () => {
  const h = setup();
  h.ready();
  h.frame();
  h.rawButton("ArrowRight", true);
  h.updates(6);
  h.frame(UPDATE_MS / 2);
  h.key("Space");
  const frozen = h.session.snapshot();
  const lastFrame = h.render.mock.lastCall;
  h.frame(3000);
  expect(h.session.snapshot()).toEqual(frozen);
  expect(h.render.mock.lastCall).toBe(lastFrame);
  h.key("Space");
  h.frame(5000);
  expect(h.session.snapshot().gameplay).toEqual(frozen.gameplay);
  h.updates(1);
  const resumed = h.session.snapshot().gameplay!;
  expect(resumed.clock.tick).toBe(frozen.gameplay!.clock.tick + 1);
  expect(resumed.participants[0].input.down).toBe(0);
  h.session.setForeground(false);
  h.frame(5000);
  h.session.setForeground(true);
  h.frame(5000);
  expect(h.session.snapshot().gameplay).toBe(resumed);
});

it("defers launch resolution behind Exit, and restores the loading/error screen on No", () => {
  const h = setup();
  h.session.requestExit();
  h.session.fail("assets/raw_stage.glb: HTTP 404");
  h.frame(15000);
  expect(h.session.snapshot()).toMatchObject({ screen: "loading", confirmingExit: true, gameplay: null });
  h.session.cancelExit();
  expect(h.session.snapshot()).toMatchObject({ screen: "error", error: "assets/raw_stage.glb: HTTP 404", gameplay: null });
  h.session.requestExit();
  h.session.cancelExit();
  expect(h.session.snapshot().screen).toBe("error");

  const exited = setup();
  exited.session.requestExit();
  exited.release();
  exited.ready();
  expect(exited.render).not.toHaveBeenCalled();
  expect(exited.audio.release).toHaveBeenCalledTimes(1);
});

it("replays the same fresh pad sequence identically and retains presentation and the lease across reset", () => {
  const h = setup();
  h.ready();
  const replay = () => {
    h.frame();
    h.rawButton("ArrowRight", true);
    h.updates(21);
    h.rawButton("ArrowRight", false);
    h.key("Escape");
    h.updates(28);
    const snapshot = h.session.snapshot();
    return { gameplay: snapshot.gameplay, effects: snapshot.effects.map(({ generation: _generation, ...entry }) => entry) };
  };
  const first = replay();
  expect(first.effects.some(effect => effect.kind === "strike")).toBe(true);
  expect(first.gameplay!.participants[1].condition.health).toBeLessThan(255);

  h.session.pause();
  expect(h.session.setOpponent("cpu")).toBe(true);
  expect(h.session.setDifficulty("hard")).toBe(true);
  expect(h.session.setOpponent("controller2")).toBe(true);
  h.session.setSwitch("hud", false);
  h.session.setSwitch("sfx", false);
  h.session.setSwitch("bgm", false);
  h.session.setSwitch("orbit", true);
  h.session.setPanel("Clock", true);
  h.session.setCamera("highAngle");
  h.session.setOverlay("hitBounds", true);
  const presentation = h.session.snapshot().presentation;
  h.session.reset();
  expect(h.session.snapshot()).toMatchObject({ opponent: "idle", generation: 2, presentation, gameplay: { clock: { tick: 0 } } });
  expect(h.audio.release).not.toHaveBeenCalled();
  expect(h.audio.setSfxEnabled).toHaveBeenCalledExactlyOnceWith(false);
  expect(h.audio.setBgmEnabled).toHaveBeenCalledExactlyOnceWith(false);
  expect(replay()).toEqual(first);
  expect(setup().session.snapshot()).toMatchObject({
    opponent: "idle", presentation: { sfx: true, bgm: true, hud: true, orbit: false, camera: "default", outputs: [],
      overlays: { skeleton: false, hitBounds: false, focus: false, floorWalls: false } },
  });
});

it("commits one cue per confirmed effect and drops uncommitted effects when a step throws", () => {
  const h = setup();
  h.ready();
  h.frame();
  const { match, runtime } = h.run;
  const [attacker, defender] = match.wrestlers;
  const move = availableAttack(attacker.moveset!, 174, combatCatalog)!;
  runtime.combat.reactions.receive(attacker, defender, 0, move.record, false, match, 0, move.slot);
  const roll = vi.spyOn(match.rng, "roll").mockReturnValueOnce(false).mockReturnValueOnce(true);
  h.updates(1);
  expect(h.session.snapshot().effects).toEqual([expect.objectContaining({ tick: 0, completedTick: 1, sequence: 1, freshCut: true })]);
  expect(h.audio.playImpact).toHaveBeenCalledExactlyOnceWith("hit");
  roll.mockRestore();
  h.session.pause();
  h.session.setPanel("Damage & Effects", true);
  h.frame(1000);
  h.session.resume();
  h.frame();
  expect(h.audio.playImpact).toHaveBeenCalledTimes(1);

  vi.spyOn(match, "update").mockImplementationOnce(() => {
    runtime.condition.applyRecordHit(attacker, attacker, defender, move.record, move.slot, match);
    throw new Error("Broken update");
  });
  h.updates(1);
  const landed = h.session.snapshot();
  expect(landed).toMatchObject({ screen: "gap", diagnostic: { tick: 1, error: "Broken update" }, gameplay: { clock: { tick: 1 } } });
  expect(landed.effects).toHaveLength(1);
  expect(h.audio.playImpact).toHaveBeenCalledTimes(1);
});

it("holds a selected clip gate across pause and resumes at the same update when the files resolve", async () => {
  const h = setup();
  const load = resources.prepared.clips.load;
  let complete!: () => void;
  const waiting = new Promise<void>(resolve => { complete = resolve; });
  vi.spyOn(resources.prepared.clips, "load").mockImplementation(async files => {
    await waiting;
    await load(files);
  });
  h.ready();
  h.frame();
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
  h.key("Enter");
  h.frame(600);
  const selected = h.session.snapshot();
  expect(selected).toMatchObject({
    blockReason: "Loading selected animation", gameplay: { clock: { tick: 9 },
      participants: [expect.objectContaining({ state: expect.objectContaining({ move: expect.objectContaining({ slot: 1 }) }) }), expect.anything()],
    },
  });
  h.session.pause();
  complete();
  await vi.waitFor(() => expect(runtime.loadingMove).toBe(false));
  h.frame(800);
  expect(h.session.snapshot().gameplay).toBe(selected.gameplay);
  h.session.resume();
  h.frame(800);
  expect(h.session.snapshot().gameplay).toBe(selected.gameplay);
  h.updates(1);
  expect(h.session.snapshot().gameplay?.clock.tick).toBe(10);
  expect(h.session.snapshot().gameplay?.participants[0].state.leaf).toBe(85);
});

it.each([false, true])("finishes a development pinfall and prioritizes same-tick gaps (gap=%s)", competingGap => {
  const h = setup();
  h.ready();
  h.frame();
  const { match, runtime } = h.run;
  const [actor, receiver] = match.wrestlers;
  runtime.condition.set(receiver, { health: 0, lastDamage: 60 });
  match.setState(receiver, 49);
  expect(runtime.mat.startPin(actor, receiver, match)).toBeTruthy();
  while ((runtime.mat.pinSnapshot(receiver)?.holdOrdinal ?? 0) < 89 && match.tick < 200) h.updates(1);
  expect(runtime.mat.pinSnapshot(receiver)).toMatchObject({ holdOrdinal: 89, lastRefereeCount: 2 });
  const lastTick = match.tick;
  if (competingGap) vi.spyOn(runtime, "namedGap").mockReturnValue({
    reason: "Missing ground drag", participant: 1, state: 49, frame: 0, move: null,
    clip: null, path: null, dependency: "ground drag", error: null,
  });
  h.frame(600);
  expect(match.tick).toBe(lastTick + 1);
  expect(runtime.mat.pinSnapshot(receiver)).toMatchObject({ holdOrdinal: 90, phase: "defeat", lastRefereeCount: 3 });
  const snapshot = h.session.snapshot();
  if (competingGap) {
    expect(snapshot).toMatchObject({ screen: "gap", result: null, diagnostic: { reason: "Missing ground drag", tick: lastTick } });
  } else {
    expect(snapshot).toMatchObject({ screen: "result", result: { kind: "pinfall", tick: lastTick, winnerName: "AUSTIN", loserName: "AKI MAN" } });
  }
  h.frame(600);
  expect(h.session.snapshot()).toEqual(snapshot);
  h.session.reset();
  expect(h.session.snapshot()).toMatchObject({ screen: "running", result: null, diagnostic: null, gameplay: { clock: { tick: 0 } } });
});

it("enforces delayed 30-update pre-bell hold, rearm on bell, official bell cue, and 1-minute time-limit draw (1799/1800)", () => {
  const h = directedSetup({ rules: { timeLimitMinutes: 1 }, start: { preBellUpdates: 30, winnerTaunt: false } });
  h.ready();
  h.frame();
  expect(h.session.snapshot().director).toMatchObject({ phase: "pre_bell", elapsedActiveTicks: 0, clock: "00:00" });
  expect(h.run.match.wrestlers.map(w => w.state)).toEqual([0, 0]);
  // Hold a movement key during pre-bell: it must be neutralized before the bell and rearmed at the bell.
  h.rawButton("ArrowRight", true);
  h.updates(30);
  expect(h.session.snapshot().director).toMatchObject({ phase: "pre_bell", preBellCompleted: 30, elapsedActiveTicks: 0 });
  expect(h.audio.playDirectorCue).not.toHaveBeenCalled();

  h.updates(1);
  expect(h.session.snapshot().director).toMatchObject({ phase: "active", elapsedActiveTicks: 1, clock: "00:00" });
  expect(h.run.match.wrestlers.map(w => w.state)).toEqual([1, 1]);
  expect(h.run.match.wrestlers[0].pad.down).toBe(0);
  expect(h.audio.playDirectorCue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "bell", tick: 30 }));
  h.rawButton("ArrowRight", false);

  // Advance to 1799 active updates: still active with 00:59 clock, no result yet.
  h.updates(1798);
  expect(h.session.snapshot()).toMatchObject({
    screen: "running",
    result: null,
    director: { phase: "active", elapsedActiveTicks: 1799, clock: "00:59", remainingActiveTicks: 1 },
  });

  // Pause at boundary: preserves published state and clears cues without replaying on resume.
  h.session.pause();
  expect(h.audio.clearMatchCues).toHaveBeenCalled();
  const pausedSnap = h.session.snapshot();
  h.frame(2000);
  expect(h.session.snapshot()).toEqual(pausedSnap);
  h.session.resume();
  h.frame();
  expect(h.audio.playDirectorCue).toHaveBeenCalledTimes(1);

  // 1800th active update commits time_limit draw with null winnerName/loserName.
  h.updates(1);
  expect(h.session.snapshot()).toMatchObject({
    screen: "result",
    director: { phase: "finished", elapsedActiveTicks: 1800, clock: "01:00", remainingActiveTicks: 0 },
    result: {
      kind: "time_limit", winner: null, winnerName: null, loser: null, loserName: null,
      drawReason: "time_limit", elapsedActiveTicks: 1800, clock: "01:00",
    },
  });
  expect(h.audio.playDirectorCue).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "result" }));
});

it("adjudicates count-out (10 and 20), double count-out draw, KO & double KO, and same-tick precedence", () => {
  // Single count-out at limit 10 (299 active -> running, 300 -> count_out loss; apron counts outside).
  const singleOut = directedSetup({ rules: { countOut: { enabled: true, limit: 10 } } });
  singleOut.ready();
  singleOut.frame();
  const [, p2] = singleOut.run.match.wrestlers;
  Object.assign(p2.body!.position, { x: 0, y: 90, z: 265 });
  p2.body!.loc.applyCode(3, p2.body!.position); // LOCATION.APRON
  p2.body!.commitPose(true);
  singleOut.updates(299);
  expect(singleOut.session.snapshot()).toMatchObject({
    screen: "running",
    director: { countOut: { count: 9, sequenceTicks: 299, outside: [false, true] } },
  });
  singleOut.updates(1);
  expect(singleOut.session.snapshot()).toMatchObject({
    screen: "result",
    result: { kind: "count_out", winner: 0, winnerName: "AUSTIN", loser: 1, loserName: "AKI MAN", drawReason: null },
    director: { countOut: { count: 10, sequenceTicks: 300 } },
  });
  const countCues = singleOut.audio.playDirectorCue.mock.calls.map(([c]) => c).filter(c => c.kind === "outside_count");
  expect(countCues.map(c => c.count)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  // Double count-out draw at optional limit 20 (599 -> running, 600 -> double_count_out draw).
  const doubleOut = directedSetup({ rules: { countOut: { enabled: true, limit: 20 } } });
  doubleOut.ready();
  doubleOut.frame();
  for (const [i, w] of doubleOut.run.match.wrestlers.entries()) {
    Object.assign(w.body!.position, { x: i === 0 ? -120 : 120, y: 0, z: 360 });
    w.body!.loc.applyCode(2, w.body!.position); // LOCATION.FLOOR
    w.body!.commitPose(true);
  }
  doubleOut.updates(599);
  expect(doubleOut.session.snapshot().screen).toBe("running");
  expect(doubleOut.session.snapshot().director?.countOut).toMatchObject({ limit: 20, count: 19, outside: [true, true] });
  doubleOut.updates(1);
  expect(doubleOut.session.snapshot()).toMatchObject({
    screen: "result",
    result: { kind: "count_out", winner: null, winnerName: null, loser: null, loserName: null, drawReason: "double_count_out" },
  });

  // KO enabled: single fresh false -> true transition awards win; simultaneous fresh KOs commit double_ko draw.
  const koRun = directedSetup({ rules: { ko: true } });
  koRun.ready();
  koRun.frame();
  const [a, b] = koRun.run.match.wrestlers;
  const move = availableAttack(a.moveset!, 174, combatCatalog)!;
  koRun.run.runtime.condition.set(b, { health: 0 });
  koRun.run.runtime.combat.reactions.receive(a, b, 0, move.record, false, koRun.run.match, 0, move.slot);
  vi.spyOn(koRun.run.match.rng, "roll").mockReturnValue(true);
  koRun.updates(1);
  expect(koRun.session.snapshot()).toMatchObject({
    screen: "result",
    result: { kind: "ko", winner: 0, winnerName: "AUSTIN", loser: 1, loserName: "AKI MAN", drawReason: null },
  });

  const doubleKo = directedSetup({ rules: { ko: true } });
  doubleKo.ready();
  doubleKo.frame();
  const origSnapshot = doubleKo.run.runtime.condition.snapshot.bind(doubleKo.run.runtime.condition);
  let calls = 0;
  vi.spyOn(doubleKo.run.runtime.condition, "snapshot").mockImplementation(w => {
    calls++;
    return Object.freeze({ ...origSnapshot(w), ko: calls > 2 });
  });
  doubleKo.updates(1);
  expect(doubleKo.session.snapshot()).toMatchObject({
    screen: "result",
    result: { kind: "ko", winner: null, winnerName: null, loser: null, loserName: null, drawReason: "double_ko" },
  });
});

it("plays detached slot-235 winner presentation on separate clock when enabled without mutating simulation, and skips for draws/paired winners", () => {
  // 1. Eligible standing winner via count-out -> enters `ending`, advances slot 235 detached, settles to `finished`.
  const h = directedSetup({ rules: { countOut: { enabled: true, limit: 10 } }, start: { preBellUpdates: 0, winnerTaunt: true } });
  h.ready();
  h.frame();
  const [winner, loser] = h.run.match.wrestlers;
  Object.assign(loser.body!.position, { x: 0, y: 0, z: 360 });
  loser.body!.loc.applyCode(2, loser.body!.position);
  loser.body!.commitPose(true);
  h.updates(300);

  const atFinish = h.session.snapshot();
  expect(atFinish).toMatchObject({
    screen: "result",
    winnerPresentationActive: true,
    director: { phase: "ending" },
    result: { kind: "count_out", winner: 0, winnerName: "AUSTIN", loser: 1, loserName: "AKI MAN" },
  });
  const frozenTick = h.run.match.tick;
  const frozenRng = h.run.match.rng.stateHex;
  const frozenPos = { ...winner.body!.position };
  const frozenYaw = winner.body!.yaw;
  const frozenFrame = winner.frame;
  const frozenSpirit = h.run.runtime.spirit.snapshot(winner).spirit;

  // Advance detached presentation clock until slot 235 completes.
  let sawOverride = false;
  for (let i = 0; i < 160 && h.session.snapshot().winnerPresentationActive; i++) {
    h.frame(UPDATE_MS);
    const lastOverrides = h.render.mock.lastCall?.[2];
    if (lastOverrides?.has(0)) sawOverride = true;
  }
  expect(sawOverride).toBe(true);
  expect(h.session.snapshot()).toMatchObject({
    screen: "result",
    winnerPresentationActive: false,
    director: { phase: "finished" },
  });
  // Zero simulation mutations during `ending`.
  expect(h.run.match.tick).toBe(frozenTick);
  expect(h.run.match.rng.stateHex).toBe(frozenRng);
  expect(winner.body!.position).toEqual(frozenPos);
  expect(winner.body!.yaw).toBe(frozenYaw);
  expect(winner.frame).toBe(frozenFrame);
  expect(h.run.runtime.spirit.snapshot(winner).spirit).toBe(frozenSpirit);

  // 2. Paired pinfall winner settles `finished` immediately even when winnerTaunt is true.
  const pairedWin = directedSetup({ start: { preBellUpdates: 0, winnerTaunt: true } });
  pairedWin.ready();
  pairedWin.frame();
  const [pActor, pRecv] = pairedWin.run.match.wrestlers;
  pairedWin.run.runtime.condition.set(pRecv, { health: 0, lastDamage: 60 });
  pairedWin.run.match.setState(pRecv, 49);
  expect(pairedWin.run.runtime.mat.startPin(pActor, pRecv, pairedWin.run.match)).toBeTruthy();
  for (let i = 0; i < 120 && pairedWin.session.snapshot().screen === "running"; i++) pairedWin.updates(1);
  expect(pairedWin.session.snapshot()).toMatchObject({
    screen: "result",
    winnerPresentationActive: false,
    director: { phase: "finished" },
    result: { kind: "pinfall", winner: 0 },
  });

  // 3. Unsupported location halts cleanly as a diagnostic gap with no result.
  const badLoc = directedSetup();
  badLoc.ready();
  badLoc.frame();
  badLoc.run.match.wrestlers[1].body!.loc.bits = LOCATION.CAGE_LADDER;
  badLoc.updates(1);
  expect(badLoc.session.snapshot()).toMatchObject({
    screen: "gap",
    result: null,
    diagnostic: { reason: "Unsupported participant location", participant: 1, dependency: "location bits 0x400" },
  });
});

it("enforces pre-gate CPU rejection and supports post-gate CPU control, difficulty changes, diagnostics, and Reset to Idle/Normal", () => {
  // Pre-gate: disabled CPU rejects programmatic setter.
  const preGate = directedSetup({ cpuEnabled: false });
  preGate.ready();
  preGate.frame();
  preGate.session.pause();
  expect(preGate.session.snapshot().cpuEnabled).toBe(false);
  expect(preGate.session.setOpponent("cpu")).toBe(false);
  expect(preGate.session.snapshot().opponent).toBe("idle");

  // Post-gate: CPU enabled -> accepts cpu, switches difficulty, steps real CPU turns, Reset restores Idle & Normal.
  const postGate = directedSetup({ cpuEnabled: true });
  postGate.ready();
  postGate.frame();
  postGate.session.pause();
  expect(postGate.session.snapshot()).toMatchObject({ cpuEnabled: true, opponent: "idle", difficulty: "normal" });
  expect(postGate.session.setOpponent("cpu")).toBe(true);
  expect(postGate.session.setDifficulty("hard")).toBe(true);
  expect(postGate.session.snapshot()).toMatchObject({ opponent: "cpu", difficulty: "hard" });
  postGate.session.resume();
  postGate.frame();
  // First update after newly acquiring CPU is neutral while observing.
  postGate.updates(1);
  expect(postGate.run.match.wrestlers[1].pad).toMatchObject({ down: 0, pressed: 0 });
  expect(postGate.session.snapshot().cpu).toMatchObject({ writer: "cpu", preset: "hard", withheld: "acquired-neutral" });
  // Subsequent updates produce live CPU navigation/combat with zero named gaps.
  const startX = postGate.run.match.wrestlers[1].body!.position.x;
  postGate.updates(30);
  expect(postGate.session.snapshot().screen).toBe("running");
  expect(Math.abs(postGate.run.match.wrestlers[1].body!.position.x - startX)).toBeGreaterThan(10);

  // Reset restores P2 to Idle and Normal difficulty with fresh tick 0.
  postGate.session.pause();
  postGate.session.reset();
  expect(postGate.session.snapshot()).toMatchObject({
    screen: "running", opponent: "idle", difficulty: "normal",
    gameplay: { clock: { tick: 0 } },
    cpu: { writer: "idle", preset: null },
  });
});
