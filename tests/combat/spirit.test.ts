/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/spirit.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import type { MoveRecord, Profile } from "../../src/data/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { CombatCondition } from "../../src/game/combat/condition";
import { Guard } from "../../src/game/combat/guard";
import { LOCATION } from "../../src/game/combat/location";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import {
  CombatSpirit, EMPTY_EXIT_SPIRIT, EMPTY_SPIRIT_DURATION, FULL_EXIT_SPIRIT,
  FULL_SPIRIT_DURATION, INITIAL_SPIRIT, SPECIAL_DURATION, SPECIAL_EXIT_SPIRIT,
  SPECIAL_HIT_PENALTY, SPIRIT_DRIFT_INTERVAL, spiritDriftDelta,
} from "../../src/game/combat/spirit";

function makeProfile(field5 = 1): Profile {
  const base = combatCatalog.wrestlers[0].profile;
  const parameters = [...base.parameters];
  parameters[5] = field5;
  return { ...base, parameters: Object.freeze(parameters) };
}

function makeRecord(overrides: Partial<MoveRecord> = {}): MoveRecord {
  const base = combatCatalog.records.get(18)!;
  return Object.freeze({
    ...base,
    id: 950,
    baseDamage: 10,
    ownSpiritGain: 5,
    theirSpiritChange: -4,
    knockoutChance: 0,
    bleedChance: 0,
    ...overrides,
  });
}

function stubClips(): ClipLibrary {
  const joints = Array.from({ length: 19 }, () => ({ x: 0, y: 90, z: 0 }));
  const cache = new Map<number, AnimationClip>();
  return {
    get(file: number): AnimationClip {
      let clip = cache.get(file);
      if (!clip) {
        clip = {
          file, id: `stub-${file}`, length: 8, playedHalfFrames: 7,
          endTurn: 0, endCode: 1, locationCode: 0,
          frames: Array.from({ length: 8 }, () => joints),
        };
        cache.set(file, clip);
      }
      return clip;
    },
  };
}

describe("Milestone 6 Spirit meter, Empty/Full/Special! timers and drift", () => {
  it("tracks Empty (300 -> 40), Full (600 -> 70), Special! (600 -> 60, -60/hit) and frozen meter rules", () => {
    const spirit = new CombatSpirit();
    const match = new Match({ seed: 3n });
    match.states.define({ id: 1, name: "standing", parent: "Control", update() {} });
    const w = match.addWrestler({
      state: 1,
      regions: { spirit: spirit.region },
      body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    });

    expect(spirit.snapshot(w)).toEqual({
      spirit: INITIAL_SPIRIT, mode: "normal", special: false, timer: 0, driftUpdates: 0,
    });

    // Drain to 0 -> Empty for 300 updates, frozen against gains/drains, exits at 40.
    spirit.change(w, -60);
    expect(spirit.snapshot(w)).toMatchObject({ spirit: 0, mode: "empty", timer: EMPTY_SPIRIT_DURATION });
    spirit.change(w, 25);
    expect(spirit.snapshot(w).spirit).toBe(0);
    for (let i = 0; i < EMPTY_SPIRIT_DURATION - 1; i++) match.update();
    expect(spirit.snapshot(w)).toMatchObject({ spirit: 0, mode: "empty", timer: 1 });
    match.update();
    expect(spirit.snapshot(w)).toMatchObject({ spirit: EMPTY_EXIT_SPIRIT, mode: "normal", timer: 0 });

    // Gain to 100 -> Full for 600 updates, exits at 70 when unactivated.
    spirit.change(w, 80);
    expect(spirit.snapshot(w)).toMatchObject({ spirit: 100, mode: "full", timer: FULL_SPIRIT_DURATION });
    spirit.change(w, -15);
    expect(spirit.snapshot(w)).toMatchObject({ spirit: 100, mode: "full" });
    for (let i = 0; i < FULL_SPIRIT_DURATION; i++) match.update();
    expect(spirit.snapshot(w)).toMatchObject({ spirit: FULL_EXIT_SPIRIT, mode: "normal", timer: 0 });

    // Full -> startSpecial -> Special! for 600 updates, syncs body.special, -60 per hit, exits at 60.
    spirit.change(w, 40);
    expect(spirit.startSpecial(w)).toBe(true);
    expect(w.body!.special).toBe(true);
    expect(spirit.snapshot(w)).toMatchObject({ spirit: 100, mode: "special", special: true, timer: SPECIAL_DURATION });
    spirit.takeHitInSpecial(w);
    expect(spirit.snapshot(w).timer).toBe(SPECIAL_DURATION - SPECIAL_HIT_PENALTY);
    for (let i = 0; i < 9; i++) spirit.takeHitInSpecial(w);
    expect(spirit.snapshot(w)).toMatchObject({ spirit: SPECIAL_EXIT_SPIRIT, mode: "normal", special: false, timer: 0 });
    expect(w.body!.special).toBe(false);
  });

  it("caps ringside companions at 99 Spirit so they never enter Full or Special!", () => {
    const companions = new Set<number>([1]);
    const spirit = new CombatSpirit({ companion: w => companions.has(w.index) });
    const match = new Match({ seed: 5n });
    match.states.define({ id: 1, name: "standing", parent: "Control", update() {} });
    const normal = match.addWrestler({ state: 1 });
    const companion = match.addWrestler({ state: 1 });

    spirit.change(normal, 80);
    spirit.change(companion, 80);
    expect(spirit.snapshot(normal)).toMatchObject({ spirit: 100, mode: "full" });
    expect(spirit.snapshot(companion)).toMatchObject({ spirit: 99, mode: "normal" });
    expect(spirit.startSpecial(companion, true)).toBe(false);
    expect(() => spirit.set(companion, { mode: "special" })).toThrow("companion");
  });

  it("applies low-health (+3), bleeding field-5 bonus, Special! hit timer loss and block (+1) Spirit", () => {
    const clips = stubClips();
    const spirit = new CombatSpirit();
    const condition = new CombatCondition({ spirit });
    const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips });
    const guard = new Guard({
      states: motion.states, clips,
      faceFocus: (w, m) => motion.faceFocus(w, m),
      injury: w => condition.injury(w),
      blockSpirit: w => condition.blockSpirit(w),
      afterUpdate: (w, m) => motion.physics(w, m),
    });
    const pad = new VirtualPad();
    const match = new Match({ seed: 13n, states: motion.states, animation: motion });
    const attacker = match.addWrestler({
      state: 1, source: pad,
      regions: { spirit: spirit.region, condition: condition.region },
      profile: makeProfile(2), // field 5 = 2 -> +1 while bleeding
      body: { position: { x: -40, y: 90, z: 0 }, yaw: 90, speed: 2, movementStyle: 0 },
    });
    const defender = match.addWrestler({
      state: 1,
      regions: { spirit: spirit.region, condition: condition.region },
      profile: makeProfile(0), // field 5 = 0 -> -1 while bleeding
      body: { position: { x: 40, y: 90, z: 0 }, yaw: -90, speed: 2, movementStyle: 0 },
    });

    // Attacker at health 48 (+3 low-health bonus) and bleeding (+1) -> +5 + 3 + 1 = +9.
    // Defender bleeding (-1) -> -4 + (-1) = -5.
    condition.set(attacker, { health: 48, bleeding: true });
    condition.set(defender, { bleeding: true });
    condition.applyRecordHit(attacker, attacker, defender, makeRecord({ ownSpiritGain: 5, theirSpiritChange: -4 }), 172, match);
    expect(spirit.snapshot(attacker).spirit).toBe(59);
    expect(spirit.snapshot(defender).spirit).toBe(45);

    // Zero Spirit change on a record stays 0 even when bleeding.
    condition.set(attacker, { health: 100 });
    condition.applyRecordHit(attacker, attacker, defender, makeRecord({ ownSpiritGain: 0, theirSpiritChange: 0 }), 172, match);
    expect(spirit.snapshot(attacker).spirit).toBe(59);
    expect(spirit.snapshot(defender).spirit).toBe(45);

    // Hit against a defender whose Special! has 30 updates left exits to 60 without also subtracting theirSpiritChange.
    spirit.set(defender, { mode: "special", timer: 30 });
    condition.applyRecordHit(attacker, attacker, defender, makeRecord({ ownSpiritGain: 2, theirSpiritChange: -10 }), 172, match);
    expect(spirit.snapshot(defender)).toMatchObject({ spirit: 60, mode: "normal", special: false });

    // Blocking a strike in state 77 grants +1 Spirit (plus attacker's bleeding +1 = +2 here).
    guard.start(attacker, match);
    guard.block(attacker, match);
    while (attacker.state === 77) match.update();
    expect(attacker.state).toBe(76);
    expect(spirit.snapshot(attacker).spirit).toBe(64); // 59 + (2+1 from hit) + (1+1 from block)
  });

  it("drifts Spirit every 120 state-1 updates, resets on leaving state 1 and applies -8 when opponent is outside", () => {
    expect(spiritDriftDelta(80, false)).toBe(-1);
    expect(spiritDriftDelta(50, false)).toBe(0);
    expect(spiritDriftDelta(40, false)).toBe(2);
    expect(spiritDriftDelta(30, false)).toBe(3);
    expect(spiritDriftDelta(30, true)).toBe(-8);

    const clips = stubClips();
    const spirit = new CombatSpirit();
    const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips });
    const match = new Match({ seed: 21n, states: motion.states, animation: motion });
    const a = match.addWrestler({
      state: 1, regions: { spirit: spirit.region },
      body: { position: { x: -50, y: 90, z: 0 }, yaw: 90, speed: 2, movementStyle: 0 },
    });
    const b = match.addWrestler({
      state: 1, regions: { spirit: spirit.region },
      body: { position: { x: 50, y: 90, z: 0 }, yaw: -90, speed: 2, movementStyle: 0 },
    });
    motion.initializeFocus(match);

    spirit.set(a, { spirit: 30 });
    for (let i = 0; i < SPIRIT_DRIFT_INTERVAL - 1; i++) match.update();
    expect(spirit.snapshot(a)).toMatchObject({ spirit: 30, driftUpdates: 119 });

    // Leaving state 1 resets driftUpdates.
    motion.turn(a, match, 1);
    match.update();
    expect(spirit.snapshot(a).driftUpdates).toBe(0);
    match.setState(a, 1);

    for (let i = 0; i < SPIRIT_DRIFT_INTERVAL; i++) match.update();
    expect(spirit.snapshot(a).spirit).toBe(33); // +3 for <= 30

    // Focused opponent outside the ring -> -8 drift instead.
    match.setState(b, 0);
    b.body!.loc.bits = LOCATION.FLOOR;
    for (let i = 0; i < SPIRIT_DRIFT_INTERVAL; i++) match.update();
    expect(spirit.snapshot(a).spirit).toBe(25);
  });
});

