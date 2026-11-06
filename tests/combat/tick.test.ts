/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/tick.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VirtualPad } from "../../src/game/VirtualController";
import { Match } from "../../src/game/combat/Match";
import { FixedTick, UPDATE_MS } from "../../src/game/combat/fixedTick";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import type { StateDef } from "../../src/game/combat/types";

const fixture = (id: number, update: StateDef["update"] = () => {}, parent = "Control", paired = false): StateDef => ({
  id, name: `fixture ${id}`, parent, paired, update,
});
const basicStates = (update: StateDef["update"] = () => {}) => new StateRegistry().define(fixture(1, update));
const pairStates = () => basicStates()
  .define(fixture(81, () => {}, "Engaged.LockUp", true))
  .define(fixture(82, () => {}, "Engaged.LockUp", true))
  .define(fixture(85, () => {}, "Engaged.Move", true))
  .define(fixture(86, () => {}, "Engaged.Move", true));

describe("30 Hz tick adapter", () => {
  it.each([30, 60, 144])("runs exactly 30 updates over one second at %i render frames", frames => {
    let count = 0;
    const clock = new FixedTick(() => count++);
    for (let i = 0; i < frames; i++) clock.advance(1000 / frames);
    expect(count).toBe(30);
    expect(clock.alpha).toBeCloseTo(0, 7);
  });

  it("retains partial time, catches up without dropping ticks, and resets on explicit pause", () => {
    let count = 0;
    const clock = new FixedTick(() => count++);
    expect(clock.advance(UPDATE_MS / 2)).toBe(0);
    expect(clock.alpha).toBeCloseTo(0.5);
    expect(clock.advance(UPDATE_MS / 2)).toBe(1);
    expect(clock.advance(5000)).toBe(150);
    expect(count).toBe(151);
    clock.advance(UPDATE_MS / 2); clock.reset();
    expect(clock.alpha).toBe(0);
    expect(() => clock.advance(-1)).toThrow(RangeError);
    expect(() => clock.advance(Infinity)).toThrow(RangeError);
  });
});

describe("player pass (HFSM-BLUEPRINT §2)", () => {
  it("starts with player 1 and rotates exactly once after each completed update", () => {
    const match = new Match({ seed: 42n });
    for (let i = 0; i < 4; i++) match.addWrestler();
    for (const order of [[0, 1, 2, 3], [1, 2, 3, 0], [2, 3, 0, 1], [3, 0, 1, 2], [0, 1, 2, 3]]) {
      match.update(); expect(match.lastTurnOrder).toEqual(order);
    }
    expect(match.wrestlers.map(w => w.input.sampleCount)).toEqual([5, 5, 5, 5]);
  });

  it("puts pairs first, actor then receiver back-to-back, even if receiver comes first in rotation", () => {
    const match = new Match({ seed: 42n, states: pairStates() });
    const players = Array.from({ length: 4 }, () => match.addWrestler({ state: 1 }));
    match.pair("lockup", players[3], 81, players[1], 82);
    match.update(); expect(match.lastTurnOrder).toEqual([3, 1, 0, 2]);
    match.update(); expect(match.lastTurnOrder).toEqual([3, 1, 2, 0]);
    expect(players.map(w => w.input.sampleCount)).toEqual([2, 2, 2, 2]);
  });

  it("executes director-before, CPU, input, state, regions, director-after, then pose sampling", () => {
    const events: string[] = [];
    const pad = new VirtualPad();
    const states = basicStates(w => { events.push(`state:${w.pad.pressed}`); });
    const match = new Match({
      seed: 42n, states,
      director: { beforeWrestlers: () => events.push("before"), afterWrestlers: () => events.push("after") },
      animation: { samplePose: () => events.push("pose") },
    });
    match.addWrestler({ state: 1, source: pad,
      control: { kind: "cpu", writePad: () => { events.push("cpu"); pad.setInput("a", true); } },
      regions: {
        spirit: () => events.push("spirit"), condition: () => events.push("condition"), timers: () => events.push("timers"),
      },
    });
    match.update();
    expect(events).toEqual(["before", "cpu", `state:${BUTTON.A}`, "spirit", "condition", "timers", "after", "pose"]);
  });

  it("skips the CPU hook during state 163 and leaves the input/state/region turn intact", () => {
    const events: string[] = [];
    const states = new StateRegistry().define(fixture(163, () => events.push("state"), "OutOfScope"));
    const match = new Match({ seed: 42n, states });
    const w = match.addWrestler({ state: 163, control: { kind: "cpu", writePad: () => events.push("cpu") }, regions: { timers: () => events.push("timers") } });
    match.update();
    expect(events).toEqual(["state", "timers"]);
    expect(w.input.sampleCount).toBe(1);
  });

  it("lets a paired receiver's CPU perceive the actor's completed turn, without batching pad samples", () => {
    const events: string[] = [];
    const states = basicStates()
      .define(fixture(81, () => events.push("actor state"), "Engaged.LockUp", true))
      .define(fixture(82, () => events.push("receiver state"), "Engaged.LockUp", true));
    const match = new Match({ seed: 0n, states });
    const actor = match.addWrestler({ state: 1, regions: { spirit: () => events.push("actor region") } });
    const receiver = match.addWrestler({ state: 1, control: { kind: "cpu", writePad: () => events.push("receiver CPU") } });
    match.pair("lockup", actor, 81, receiver, 82); match.update();
    expect(events).toEqual(["actor state", "actor region", "receiver CPU", "receiver state"]);
  });

  it.each([0, 1])("defers a reaction to the target's own turn (attacker index %i)", attacker => {
    let hit = false;
    const damageTicks: number[] = [];
    const states = basicStates((w, match) => {
      if (w.index === attacker && !hit) { hit = true; match.setState(match.wrestlers[1 - attacker], 45); }
    }).define(fixture(45, (_w, match) => { damageTicks.push(match.tick); } , "Reacting"));
    const match = new Match({ seed: 42n, states });
    match.addWrestler({ state: 1 }); match.addWrestler({ state: 1 });
    match.update();
    expect(damageTicks).toEqual(attacker === 0 ? [0] : []);
    if (attacker === 1) { match.update(); expect(damageTicks).toEqual([1]); }
  });

  it("never resamples or reruns an earlier partner after pairing during the pass", () => {
    let connected = false;
    const states = new StateRegistry().define(fixture(1, (w, match) => {
      if (w.index === 2 && !connected) { connected = true; match.pair("lockup", w, 81, match.wrestlers[0], 82); }
    })).define(fixture(81, () => {}, "Engaged.LockUp", true)).define(fixture(82, () => {}, "Engaged.LockUp", true));
    const match = new Match({ seed: 42n, states });
    for (let i = 0; i < 4; i++) match.addWrestler({ state: 1 });
    match.update(); expect(match.lastTurnOrder).toEqual([0, 1, 2, 3]);
    expect(match.wrestlers.map(w => w.input.sampleCount)).toEqual([1, 1, 1, 1]);
    match.update(); expect(match.lastTurnOrder).toEqual([2, 0, 1, 3]);
  });

  it("bounds explicit reruns without advancing history or region timers twice", () => {
    let statePasses = 0, timers = 0;
    const pad = new VirtualPad(); pad.setInput("a", true);
    const states = basicStates(w => { statePasses++; w.rerun = true; });
    const match = new Match({ seed: 42n, states });
    const w = match.addWrestler({ state: 1, source: pad, regions: { timers: () => timers++ } });
    for (let i = 0; i < 7; i++) match.update();
    expect(statePasses).toBe(14); expect(timers).toBe(7); expect(w.input.sampleCount).toBe(7);
    expect(w.pad.tapHold(BUTTON.A)).toBe("pending");
    match.update(); expect(w.pad.tapHold(BUTTON.A)).toBe("hold");
  });

  it("keeps empty matches finite and rejects recursive updates", () => {
    const empty = new Match({ seed: 0n }); empty.update();
    expect(empty.tick).toBe(1); expect(empty.start).toBe(0);
    const match = new Match({ seed: 0n, director: { beforeWrestlers: m => m.update() } });
    expect(() => match.update()).toThrow("recursively");
  });
});

describe("numeric hierarchy and pair transitions", () => {
  it("treats a same-leaf transition as a step change, without enter/exit or frame reset", () => {
    const events: string[] = [];
    const states = new StateRegistry().define({ ...fixture(1), enter: () => events.push("enter"), exit: () => events.push("exit") });
    const match = new Match({ seed: 0n, states }); const w = match.addWrestler({ state: 1 });
    w.frame = 12;
    match.setState(w, 1, 3);
    expect(events).toEqual(["enter"]); expect(w.step).toBe(3); expect(w.frame).toBe(12);
    expect(w.prevStep).toBe(0);
  });

  it("shares ancestor rules and only exits/enters the branches that actually change", () => {
    const events: string[] = [];
    const states = new StateRegistry()
      .defineSuperstate({ name: "Control.Fixture", parent: "Control", enter: () => events.push("parent enter"), exit: () => events.push("parent exit"), update: () => events.push("parent update") })
      .define({ ...fixture(1, () => events.push("leaf update"), "Control.Fixture"), enter: () => events.push("1 enter"), exit: () => events.push("1 exit") })
      .define({ ...fixture(2, () => {}, "Control.Fixture"), enter: () => events.push("2 enter"), exit: () => events.push("2 exit") });
    const match = new Match({ seed: 0n, states }); const w = match.addWrestler({ state: 1 });
    match.update(); match.setState(w, 2); match.setState(w, 0);
    expect(events).toEqual(["parent enter", "1 enter", "parent update", "leaf update", "1 exit", "2 enter", "2 exit", "parent exit"]);
    expect(states.isIn(2, "Control")).toBe(true);
    expect(states.isIn(2, "Engaged")).toBe(false);
    expect(w.prevState).toBe(2);
  });

  it("commits both pair states before either enter hook and preserves shared data on reuse", () => {
    const observations: number[][] = [];
    const states = basicStates()
      .define({ ...fixture(81, () => {}, "Engaged.LockUp", true), enter: (w, m) => observations.push(m.wrestlers.map(p => p.state)) })
      .define(fixture(82, () => {}, "Engaged.LockUp", true))
      .define(fixture(85, () => {}, "Engaged.Move", true))
      .define(fixture(86, () => {}, "Engaged.Move", true));
    const match = new Match({ seed: 0n, states });
    const a = match.addWrestler({ state: 1 }), b = match.addWrestler({ state: 1 });
    const pair = match.pair("lockup", a, 81, b, 82);
    expect(observations).toEqual([[81, 82]]);
    expect(a.engagement).toBe(b.engagement);
    pair.hold.strong = true; pair.reversal.reversed = true;
    match.pair("move", b, 85, a, 86, pair);
    expect(match.engagements).toHaveLength(1);
    expect(pair.actor).toBe(b); expect(pair.receiver).toBe(a);
    expect(pair.hold.strong).toBe(true); expect(pair.reversal.reversed).toBe(true);
    expect(() => match.setState(a, 1)).toThrow("engagement");
    match.release(pair, 1, 1);
    expect(a.engagement).toBeNull(); expect(b.engagement).toBeNull();
    expect(match.engagements).toHaveLength(0);
    expect([a.state, b.state]).toEqual([1, 1]);
  });

  it("does not enter an obsolete leaf after an ancestor redirects the transition", () => {
    const events: string[] = [];
    const states = basicStates()
      .defineSuperstate({ name: "Control.Redirect", parent: "Control", enter: (w, m) => m.setState(w, 1) })
      .define({ ...fixture(2, () => {}, "Control.Redirect"), enter: () => events.push("obsolete enter") });
    const match = new Match({ seed: 0n, states }); const w = match.addWrestler();
    match.setState(w, 2);
    expect(w.state).toBe(1); expect(events).toEqual([]);
  });

  it("rejects unsupported leaves and invalid pair mutations before changing either player", () => {
    const states = pairStates();
    for (const id of [83, 84, 87, 88, 162, -1, 211, 1.5]) expect(() => states.define(fixture(id))).toThrow();
    const match = new Match({ seed: 0n, states });
    const a = match.addWrestler({ state: 1 }), b = match.addWrestler({ state: 1 });
    expect(() => match.setState(a, 81)).toThrow("pair()");
    expect(() => match.pair("lockup", a, 81, b, 999)).toThrow();
    expect([a.state, b.state]).toEqual([1, 1]);
    expect(() => match.setState(a, 1, -1)).toThrow(RangeError);
    expect(() => match.setState(a, 45)).toThrow("not been implemented");
  });
});

describe("deterministic simulation boundary", () => {
  function run(renderFrames: number, seed: bigint) {
    const draws: number[] = [];
    const pads = [new VirtualPad(), new VirtualPad()];
    const states = basicStates((w, match) => { if (w.pad.pressed & BUTTON.A) draws.push(match.rng.draw()); });
    const match = new Match({ seed, states });
    for (const source of pads) match.addWrestler({ source, state: 1 });
    const clock = new FixedTick(() => {
      for (const [index, pad] of pads.entries()) {
        pad.setInput("a", (match.tick + index) % 7 === 0);
        pad.setInput("left", match.tick % 11 < 3);
      }
      match.update();
    });
    for (let i = 0; i < renderFrames; i++) clock.advance(3000 / renderFrames);
    return { draws, tick: match.tick, start: match.start, rng: match.rng.stateHex,
      words: match.wrestlers.map(w => [w.pad.down, w.pad.pressed, w.input.sampleCount]) };
  }

  it("produces the same match at 30, 60 and 144 FPS from the same inputs and seed", () => {
    expect(run(90, 42n)).toEqual(run(180, 42n));
    expect(run(90, 42n)).toEqual(run(432, 42n));
    expect(run(90, 43n).draws).not.toEqual(run(90, 42n).draws);
  });

  it("keeps the simulation core free of renderer, device, CSV and nondeterministic clock APIs", () => {
    const root = new URL("../../src/game/combat/", import.meta.url);
    const files = readdirSync(root, { recursive: true }).filter(name => String(name).endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(new URL(String(file), root), "utf8");
      expect(source, String(file)).not.toMatch(/@babylonjs|\.csv["']|\b(?:window|navigator|document)\.|Math\.random|Date\.now|performance\.now|requestAnimationFrame/);
    }
  });
});
