import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { combatCatalog } from "@/data/combat/catalog";
import { availableAttack } from "@/game/combat/attackSelection";
import { UPDATE_MS } from "@/game/combat/fixedTick";
import { createMatch } from "@/ui/combat/matchBootstrap";
import { loadFixture, sessionHarness } from "./matchDevHarness";

let resources: Awaited<ReturnType<typeof loadFixture>>;
const harnesses: ReturnType<typeof sessionHarness>[] = [];
beforeAll(async () => { resources = await loadFixture(); }, 30_000);
afterEach(() => harnesses.splice(0).forEach(h => h.release()));

function setup(createRun?: typeof createMatch) {
  const h = sessionHarness(resources, createRun);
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
  expect(h.session.setOpponent("cpu")).toBe(false);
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
