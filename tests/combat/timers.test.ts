/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/timers.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it } from "vitest";
import { VirtualPad } from "../../src/game/VirtualController";
import { CombatTimers } from "../../src/game/combat/combatTimers";
import { Countdown } from "../../src/game/combat/countdown";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { LOCATION } from "../../src/game/combat/location";
import { getUpDuration, lyingEntryChance, stunDuration } from "../../src/game/combat/timerRules";
import type { GetUpCondition, StunRequest } from "../../src/game/combat/timerRules";
import { Match } from "../../src/game/combat/Match";
import { StateRegistry } from "../../src/game/combat/stateRegistry";

describe("Blueprint §7.1 stun formulas", () => {
  const target = { health: 255, spirit: 50, special: false };
  it.each<[StunRequest, number]>([
    [{ type: 2 }, 11], [{ type: 3, attackerSpirit: 100 }, 41],
    [{ type: 4 }, 91], [{ type: 5, attackerSpirit: 100 }, 0],
    [{ type: 7, strong: false }, 45], [{ type: 7, strong: true }, 90], [{ type: 10 }, 45],
  ])("computes %j as %i updates", (request, expected) => {
    expect(stunDuration(request, target)).toBe(expected);
  });
  it("floors the final result without truncating divisions or the base before multiplication", () => {
    const condition = { health: 101, spirit: 37, special: false };
    expect(stunDuration({ type: 2 }, condition)).toBe(56);
    expect(stunDuration({ type: 3, attackerSpirit: 63 }, condition)).toBe(110);
    expect(stunDuration({ type: 5, attackerSpirit: 63 }, condition)).toBe(60);
    expect(stunDuration({ type: 7, strong: false }, condition)).toBe(225);
    expect(stunDuration({ type: 7, strong: true }, condition)).toBe(450);
    expect(stunDuration({ type: 10 }, condition)).toBe(225);
  });
  it("makes every stun type zero in Special!, except the type-3 submission timer at 60", () => {
    const condition = { ...target, special: true };
    expect(stunDuration({ type: 2 }, condition)).toBe(0);
    expect(stunDuration({ type: 3, attackerSpirit: 0 }, condition)).toBe(60);
    for (const request of [{ type: 4 }, { type: 5, attackerSpirit: 100 }, { type: 7, strong: true }, { type: 10 }] as const) {
      expect(stunDuration(request, condition)).toBe(0);
    }
  });
  it("clamps negative durations to zero", () => {
    const condition = { health: 255, spirit: 100, special: false };
    for (const request of [{ type: 2 }, { type: 5, attackerSpirit: 0 }, { type: 7, strong: true }, { type: 10 }] as const) {
      expect(stunDuration(request, condition)).toBe(0);
    }
  });
});

describe("Blueprint §7.2 get-up duration and entry chance", () => {
  const base: GetUpCondition = {
    health: 102, spirit: 37, special: false, lastDamage: 7, knockdowns: 1, specialMove: false,
    locationBits: LOCATION.RING, matchOptions: 0, forceFifteen: false,
  };
  it("uses the final location multiplier before flooring", () => {
    expect(getUpDuration(base)).toBe(51);
    expect(getUpDuration({ ...base, locationBits: LOCATION.FLOOR })).toBe(51);
    expect(getUpDuration({ ...base, matchOptions: 0x2000 })).toBe(51);
    expect(getUpDuration({ ...base, locationBits: LOCATION.FLOOR, matchOptions: 0x2000 })).toBe(77);
    expect(getUpDuration({ ...base, health: 118, locationBits: LOCATION.APRON })).toBe(28);
    expect(getUpDuration({ ...base, health: 118, locationBits: LOCATION.APRON, matchOptions: 0x2000 })).toBe(28);
  });
  it("retains effective K, zero clamp, Special and the explicit 15-update override", () => {
    expect(getUpDuration({ ...base, specialMove: true })).toBe(211);
    expect(getUpDuration({ ...base, knockdowns: 2 })).toBe(0);
    expect(getUpDuration({ ...base, special: true })).toBe(0);
    expect(getUpDuration({ ...base, forceFifteen: true })).toBe(15);
    expect(getUpDuration({ ...base, lastDamage: 180, health: 255, spirit: 50 })).toBe(487);
  });
  it.each([
    [128, 0, 62.5], [127, 0, 125], [128, 20, 62.5], [128, 21, 31.25],
    [127, 60, 62.5], [127, 61, 0], [0, 100, 0],
  ])("type-7 entry threshold at health %i / Spirit %i is %f", (health, spirit, expected) => {
    expect(lyingEntryChance({ health, spirit, special: false })).toBe(expected);
    expect(lyingEntryChance({ health, spirit, special: true })).toBe(0);
  });
});

describe("30 Hz countdown and mashing", () => {
  it("counts one update, accepts at most one A/B/L/R edge every three updates, and subtracts one extra every fourth accepted press", () => {
    const timer = new Countdown(); timer.start(30);
    const keys = [BUTTON.A, BUTTON.B, BUTTON.L, BUTTON.R];
    for (let tick = 0; tick < 10; tick++) timer.update(tick, keys[tick % 4]);
    expect(timer.acceptedPresses).toBe(4); expect(timer.remaining).toBe(19);
    for (let tick = 10; tick < 22; tick++) timer.update(tick, BUTTON.A | BUTTON.B | BUTTON.L | BUTTON.R);
    expect(timer.acceptedPresses).toBe(8); expect(timer.remaining).toBe(6);
  });
  it("ignores D-pad/C buttons and never drops below zero, even with a fourth press", () => {
    const timer = new Countdown(); timer.start(10);
    for (let tick = 0; tick < 10; tick++) timer.update(tick, BUTTON.C_DOWN | BUTTON.UP);
    expect(timer.acceptedPresses).toBe(0); expect(timer.remaining).toBe(0);
    timer.start(10);
    for (let tick = 10; tick < 20; tick++) timer.update(tick, BUTTON.A);
    expect(timer.acceptedPresses).toBe(4); expect(timer.remaining).toBe(0);
    timer.update(20, BUTTON.B); expect(timer.remaining).toBe(0);
  });
  it("guards repeated ticks and restarts, and allows an integer climb extension at zero", () => {
    const timer = new Countdown(); timer.start(5);
    timer.update(0, BUTTON.A); timer.update(0, BUTTON.A);
    expect(timer.remaining).toBe(4); expect(timer.acceptedPresses).toBe(1);
    timer.start(3); timer.update(0, BUTTON.B); expect(timer.remaining).toBe(3);
    timer.update(1, 0); timer.update(2, 0); timer.update(3, 0); expect(timer.remaining).toBe(0);
    timer.extend(42); expect(timer.remaining).toBe(42);
    timer.update(4, 0); expect(timer.remaining).toBe(41);
    expect(() => timer.start(1.5)).toThrow(); expect(() => timer.extend(-1)).toThrow();
  });
});

describe("timer region integration", () => {
  function setup() {
    const states = new StateRegistry(), pad = new VirtualPad();
    let condition = { health: 100, spirit: 40, special: false };
    const timers = new CombatTimers(() => condition), seen: number[] = [];
    let rerun = false;
    states.define({ id: 50, name: "fixture stun observer", parent: "Stunned", update(w) {
      seen.push(timers.snapshot(w).stun);
      if (rerun) { w.rerun = true; rerun = false; }
    } });
    const match = new Match({ seed: 42n, states });
    const w = match.addWrestler({ state: 50, source: pad, regions: { timers: timers.region } });
    return { match, w, pad, timers, seen, rerun: () => { rerun = true; }, condition: (value: typeof condition) => { condition = value; } };
  }

  it("runs the countdown after state, Spirit and condition; a state sees expiry on its next pass", () => {
    const events: string[] = [], states = new StateRegistry();
    const timers = new CombatTimers(() => ({ health: 255, spirit: 50, special: false }));
    states.define({ id: 50, name: "fixture ordering", parent: "Stunned", update(w) {
      events.push(`state:${timers.snapshot(w).stun}`);
    } });
    const match = new Match({ seed: 1n, states });
    const w = match.addWrestler({ state: 50, regions: {
      spirit: () => { events.push("spirit"); }, condition: () => { events.push("condition"); },
      timers: (w, m) => { timers.region(w, m); events.push(`timers:${timers.snapshot(w).stun}`); },
    } });
    timers.startStun(w, { type: 2 });
    for (let i = 0; i < 12; i++) match.update();
    expect(events.slice(0, 4)).toEqual(["state:11", "spirit", "condition", "timers:10"]);
    expect(events.slice(-8)).toEqual(["state:1", "spirit", "condition", "timers:0", "state:0", "spirit", "condition", "timers:0"]);
  });

  it("does not advance clocks or resample pads during state reruns", () => {
    const s = setup(); s.timers.startStun(s.w, { type: 2 }); s.rerun(); s.match.update();
    expect(s.seen).toEqual([55, 54]); expect(s.timers.snapshot(s.w).stun).toBe(54);
    expect(s.w.input.sampleCount).toBe(1);
  });

  it("counts latched between-sample taps, not held buttons repeated each sample", () => {
    const s = setup(); s.timers.startStun(s.w, { type: 2 });
    for (let tick = 0; tick < 10; tick++) {
      if (tick % 3 === 0) { s.pad.setInput("a", true); s.pad.setInput("a", false); }
      s.match.update();
    }
    expect(s.w.pad.down).toBe(0); expect(s.w.pad.pressed & BUTTON.A).toBe(BUTTON.A);
    expect(s.timers.snapshot(s.w).stun).toBe(44);
    s.timers.startStun(s.w, { type: 2 }); s.pad.setInput("b", true);
    for (let tick = 0; tick < 10; tick++) s.match.update();
    expect(s.timers.snapshot(s.w).stun).toBe(45);
  });

  it("samples condition at timer start, retains consecutive entries, and exposes the climb extension", () => {
    const s = setup(); s.timers.startStun(s.w, { type: 2 });
    s.condition({ health: 0, spirit: 0, special: false }); s.match.update();
    expect(s.timers.snapshot(s.w).stun).toBe(54);
    s.timers.startStun(s.w, { type: 2 }); expect(s.timers.snapshot(s.w).stun).toBe(100);
    expect(s.timers.recordKnockdown(s.w)).toBe(1); expect(s.timers.recordKnockdown(s.w)).toBe(2);
    s.timers.startGetUp(s.w, { lastDamage: 0, knockdowns: 2, specialMove: false, locationBits: LOCATION.RING, matchOptions: 0, forceFifteen: false });
    expect(s.timers.snapshot(s.w)).toEqual({ stun: 100, getUp: 20, knockdowns: 2 });
    s.timers.extendGetUp(s.w, 33); expect(s.timers.snapshot(s.w).getUp).toBe(53);
    s.timers.standingUpdate(s.w); expect(s.timers.snapshot(s.w).knockdowns).toBe(0);
  });
});
