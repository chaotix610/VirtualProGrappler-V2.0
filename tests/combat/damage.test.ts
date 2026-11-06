/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/damage.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import type { MoveRecord, Profile } from "../../src/data/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { CombatCondition } from "../../src/game/combat/condition";
import {
  applyHealthDamage, applyJointDamage, bleedingSpiritBonus, bleedChance, DamageLog,
  damageMode, effectiveBaseDamage, koChance, mainHealthDamage, submissionSkillBonus,
} from "../../src/game/combat/damageRules";
import { Guard } from "../../src/game/combat/guard";
import { LOCATION } from "../../src/game/combat/location";
import { Locomotion, speedLevel } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { PairedMoves } from "../../src/game/combat/pairedMoves";
import { HIT } from "../../src/game/combat/reactionRules";
import { Reactions } from "../../src/game/combat/reactions";
import { CombatSpirit } from "../../src/game/combat/spirit";

function makeProfile(overrides: Partial<Record<number, number>> = {}): Profile {
  const base = combatCatalog.wrestlers[0].profile;
  const parameters = [...base.parameters];
  for (let i = 10; i <= 19; i++) parameters[i] = 3;
  parameters[2] = 2;
  parameters[3] = 4;
  parameters[4] = 2;
  parameters[5] = 2;
  parameters[22] = 1;
  for (const [k, v] of Object.entries(overrides)) if (v !== undefined) parameters[Number(k)] = v;
  return { ...base, parameters: Object.freeze(parameters) };
}

function makeRecord(overrides: Partial<MoveRecord> = {}): MoveRecord {
  const base = combatCatalog.records.get(18)!;
  return Object.freeze({
    ...base,
    id: 900,
    baseDamage: 12,
    specialDamage: 20,
    specialDamageIfPreviousRecord: 0,
    knockoutChance: 0,
    bleedChance: 0,
    ownSpiritGain: 4,
    theirSpiritChange: -2,
    technicalNoHealthLoss: false,
    partUsed: "arms",
    partHit: "head",
    jointDamage: Object.freeze([2, 0, 0, 0, 0]),
    reactionClass: 0,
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
        const length = file === 12519 ? 1 : file === 12603 ? 45 : 10;
        const endCode = file === 12603 ? 46 : 1;
        clip = {
          file,
          id: `stub-${file}`,
          length,
          playedHalfFrames: length - 1,
          endTurn: 0,
          endCode,
          locationCode: 0,
          frames: Array.from({ length }, () => joints),
        };
        cache.set(file, clip);
      }
      return clip;
    },
  };
}

describe("Milestone 6 damage and condition system", () => {
  it("reproduces the DAMAGE-SYSTEM §9 Figure 4 Leg Lock worked example (records 1534 and 1535)", () => {
    const figure4Hold = combatCatalog.records.get(1534)!;
    const figure4Wrench = combatCatalog.records.get(1535)!;
    expect(figure4Hold).toMatchObject({ baseDamage: 5, partUsed: "legs", jointDamage: [0, 0, 0, 3, 3] });
    expect(figure4Wrench).toMatchObject({ baseDamage: 2, partUsed: "legs", jointDamage: [0, 0, 0, 2, 2] });

    const holdNormal = mainHealthDamage({
      baseDamage: figure4Hold.baseDamage,
      attackerJoint: 35,
      attackerOffense: 3,
      defenderDefense: 3,
      attackerSpirit: 84,
      defenderSpirit: 20,
      attackerSpecial: false,
    });
    expect(holdNormal).toEqual({
      baseDamage: 5, factor1: 4, factor2: 0, factor3: 3, raw: 7, total: 7, maxHealthDamage: 1,
    });

    const holdSpecial = mainHealthDamage({
      baseDamage: figure4Hold.baseDamage,
      attackerJoint: 35,
      attackerOffense: 3,
      defenderDefense: 3,
      attackerSpirit: 84,
      defenderSpirit: 20,
      attackerSpecial: true,
    });
    expect(holdSpecial).toEqual({
      baseDamage: 5, factor1: 5, factor2: 0, factor3: 3, raw: 8, total: 9, maxHealthDamage: 2,
    });

    const holdJoints = applyJointDamage({
      joints: [50, 50, 50, 50, 50],
      recordDamage: figure4Hold.jointDamage,
      partHit: figure4Hold.partHit,
      heldLimb: null,
      defenderState: 86,
      attackerSubmissionSkill: 0,
      defenderSubmissionSkill: 2,
    });
    expect(holdJoints.joints).toEqual([50, 50, 50, 47, 47]);
    expect(holdJoints.heldLimb).toBe(3);

    const wrenchNormal = mainHealthDamage({
      baseDamage: figure4Wrench.baseDamage,
      attackerJoint: 35,
      attackerOffense: 3,
      defenderDefense: 3,
      attackerSpirit: 84,
      defenderSpirit: 20,
      attackerSpecial: false,
    });
    expect(wrenchNormal).toEqual({
      baseDamage: 2, factor1: 1, factor2: 0, factor3: 3, raw: 4, total: 4, maxHealthDamage: 1,
    });

    const wrenchSpecial = mainHealthDamage({
      baseDamage: figure4Wrench.baseDamage,
      attackerJoint: 35,
      attackerOffense: 3,
      defenderDefense: 3,
      attackerSpirit: 84,
      defenderSpirit: 20,
      attackerSpecial: true,
    });
    expect(wrenchSpecial).toEqual({
      baseDamage: 2, factor1: 2, factor2: 0, factor3: 3, raw: 5, total: 6, maxHealthDamage: 1,
    });

    const wrenchJoints = applyJointDamage({
      joints: holdJoints.joints,
      recordDamage: figure4Wrench.jointDamage,
      partHit: figure4Wrench.partHit,
      heldLimb: holdJoints.heldLimb,
      defenderState: 73,
      attackerSubmissionSkill: 0,
      defenderSubmissionSkill: 2,
    });
    expect(wrenchJoints.joints).toEqual([50, 50, 50, 44, 44]);
  });

  it("applies Factor 2, zero-base-damage rules, previous-record special damage and Max Health clamping", () => {
    const comboRecord = makeRecord({ id: 901, baseDamage: 10, specialDamage: 25, specialDamageIfPreviousRecord: 900 });
    expect(effectiveBaseDamage(comboRecord, null)).toBe(10);
    expect(effectiveBaseDamage(comboRecord, 899)).toBe(10);
    expect(effectiveBaseDamage(comboRecord, 900)).toBe(25);

    // 5 offense vs 1 defense -> +40% of D; Spirit deficit -> 0 penalty.
    expect(mainHealthDamage({
      baseDamage: 15, attackerJoint: 50, attackerOffense: 5, defenderDefense: 1,
      attackerSpirit: 10, defenderSpirit: 90, attackerSpecial: false,
    })).toEqual({
      baseDamage: 15, factor1: 15, factor2: 6, factor3: 0, raw: 21, total: 21, maxHealthDamage: 5,
    });

    // D = 0 deals 0 Factor 3 and 0 Max Health damage even with maximum Spirit advantage.
    expect(mainHealthDamage({
      baseDamage: 0, attackerJoint: 50, attackerOffense: 5, defenderDefense: 1,
      attackerSpirit: 100, defenderSpirit: 0, attackerSpecial: true,
    })).toEqual({
      baseDamage: 0, factor1: 0, factor2: 0, factor3: 0, raw: 0, total: 0, maxHealthDamage: 0,
    });

    // 1-3 damage still costs 1 Max Health, floors Max Health at 64, and clamps Current Health to Max Health.
    const smallHit = mainHealthDamage({
      baseDamage: 2, attackerJoint: 50, attackerOffense: 1, defenderDefense: 5,
      attackerSpirit: 50, defenderSpirit: 50, attackerSpecial: false,
    });
    expect(smallHit.total).toBe(2);
    expect(smallHit.maxHealthDamage).toBe(1);
    expect(applyHealthDamage(250, 250, 0, 1, 0)).toEqual({ health: 249, maxHealth: 249 });
    expect(applyHealthDamage(70, 65, 2, 5, 0)).toEqual({ health: 64, maxHealth: 64 });
  });

  it("enforces damage modes 0/1/2 and the 30-second rolling DamageLog", () => {
    expect(damageMode(45, false)).toBe(0);
    expect(damageMode(69, false)).toBe(1);
    expect(damageMode(73, false)).toBe(1);
    expect(damageMode(75, false)).toBe(1);
    expect(damageMode(73, true)).toBe(2);

    const spirit = new CombatSpirit();
    const condition = new CombatCondition({ spirit, isSpecialSlot: slot => slot === 181 });
    const match = new Match({ seed: 7n });
    match.states.define({ id: 1, name: "standing", parent: "Control", update() {} });
    match.states.define({ id: 73, name: "submission hold receiver", parent: "Engaged.Holds", update() {} });
    const attacker = match.addWrestler({ state: 1, profile: makeProfile({ 27: 210 }) });
    const defender = match.addWrestler({ state: 1, profile: makeProfile() });

    // Mode 0 normal hit on finisher slot 210: logs damage, sets lastDamage and lastMoveSpecial.
    const normalHit = condition.applyRecordHit(attacker, attacker, defender, makeRecord({ id: 50, baseDamage: 20 }), 210, match);
    expect(normalHit.mainDamage).toBe(20);
    expect(condition.snapshot(defender)).toMatchObject({
      health: 235, maxHealth: 250, lastDamage: 20, lastMoveSpecial: true,
    });
    expect(condition.snapshot(attacker).previousRecord).toBe(50);
    expect(condition.damageLog(defender, 0)).toEqual({ hits: 1, damage: 20, average: 20 });

    // Mode 1 held hit in state 73: drops health/maxHealth, neither logs nor overwrites lastDamage/lastMoveSpecial.
    match.setState(defender, 73);
    condition.applyRecordHit(attacker, attacker, defender, makeRecord({ id: 51, baseDamage: 8 }), 172, match);
    expect(condition.snapshot(defender)).toMatchObject({
      health: 227, maxHealth: 248, lastDamage: 20, lastMoveSpecial: true,
    });
    expect(condition.damageLog(defender, 0)).toEqual({ hits: 1, damage: 20, average: 20 });

    // Mode 2 technical hit: preserves health/maxHealth, does not log, updates lastDamage/lastMoveSpecial and joints.
    match.setState(defender, 1);
    condition.applyRecordHit(
      attacker, attacker, defender,
      makeRecord({ id: 52, baseDamage: 12, technicalNoHealthLoss: true, partHit: "arms", jointDamage: [0, 0, 6, 0, 0] }),
      172, match,
    );
    expect(condition.snapshot(defender)).toMatchObject({
      health: 227, maxHealth: 248, lastDamage: 12, lastMoveSpecial: false, heldLimb: 2,
    });
    expect(condition.snapshot(defender).joints[2]).toBe(44);
    expect(condition.damageLog(defender, 0)).toEqual({ hits: 1, damage: 20, average: 20 });

    // Rolling 30-second window (900 ticks at 30 Hz).
    const log = new DamageLog();
    log.record(0, 20);
    log.record(450, 10);
    expect(log.summary(899)).toEqual({ hits: 2, damage: 30, average: 15 });
    expect(log.summary(900)).toEqual({ hits: 1, damage: 10, average: 10 });
    expect(log.summary(1350)).toEqual({ hits: 0, damage: 0, average: 0 });
  });

  it("tracks submission skill tenths, held limb, leg speed sync and <15 hurt animations", () => {
    expect([0, 1, 2].map(a => [0, 1, 2].map(d => submissionSkillBonus(a, d)))).toEqual([
      [0, 0.5, 1.0],
      [-0.3, 0, 0.3],
      [-0.5, -0.3, 0],
    ]);
    expect(bleedingSpiritBonus(0)).toBe(-1);
    expect(bleedingSpiritBonus(1)).toBe(0);
    expect(bleedingSpiritBonus(2)).toBe(1);
    expect(bleedingSpiritBonus(3)).toBe(1);

    const fractional = applyJointDamage({
      joints: [50, 50, 50, 50, 50],
      recordDamage: [2, 0, 0, 0, 0],
      partHit: "head",
      heldLimb: null,
      defenderState: 73,
      attackerSubmissionSkill: 1, // Normal vs Expert -> -0.3 => 1.7 damage => 48.3
      defenderSubmissionSkill: 0,
    });
    expect(fractional.joints).toEqual([48.3, 50, 50, 50, 50]);
    expect(fractional.heldLimb).toBe(0);

    // Flying hit never changes heldLimb.
    const afterFlying = applyJointDamage({
      joints: fractional.joints,
      recordDamage: [0, 0, 0, 0, 30],
      partHit: "flying",
      heldLimb: fractional.heldLimb,
      defenderState: 45,
      attackerSubmissionSkill: 0,
      defenderSubmissionSkill: 2,
    });
    expect(afterFlying.joints).toEqual([48.3, 50, 50, 50, 20]);
    expect(afterFlying.heldLimb).toBe(0);

    const clips = stubClips();
    const spirit = new CombatSpirit();
    const condition = new CombatCondition({ spirit });
    const motion = new Locomotion({
      data: movementData, geometry: ringGeometry, clips,
      injury: w => condition.injury(w),
    });
    const guard = new Guard({
      states: motion.states, clips,
      faceFocus: (w, m) => motion.faceFocus(w, m),
      injury: w => condition.injury(w),
      blockSpirit: w => condition.blockSpirit(w),
      afterUpdate: (w, m) => motion.physics(w, m),
    });
    const pad = new VirtualPad();
    const match = new Match({ seed: 11n, states: motion.states, animation: motion });
    const w = match.addWrestler({
      state: 1, source: pad, regions: { spirit: spirit.region, condition: condition.region },
      profile: makeProfile(),
      body: { position: { x: -80, y: 90, z: 0 }, yaw: 0, speed: 3, movementStyle: 0 },
    });
    match.addWrestler({
      state: 1, profile: makeProfile(),
      body: { position: { x: 80, y: 90, z: 0 }, yaw: 180, speed: 2, movementStyle: 0 },
    });
    motion.initializeFocus(match);

    // At 15.0 leg stamina: speed level drops from 3 to 2, but animations stay normal (>= 15).
    condition.set(w, { joints: [50, 50, 50, 15, 50], heldLimb: 3 });
    expect(w.body!.leg).toBe(15);
    expect(speedLevel(w.body!.speed, w.body!.leg, false)).toBe(2);
    match.update();
    expect(w.body!.animation!.clip.file).toBe(11737);

    // At 14.9 leg stamina (< 15.0): standing, walking and guarding switch to leg-hurt animations.
    condition.set(w, { joints: [50, 50, 50, 14.9, 50], heldLimb: 3 });
    match.update();
    expect(w.body!.animation!.clip.file).toBe(11749); // 11746 + 3

    pad.setInput("right", true);
    match.update();
    expect(w.body!.animation!.clip.file).toBeGreaterThanOrEqual(11815); // 11797 + 6*3 = 11815..11820
    expect(w.body!.animation!.clip.file).toBeLessThanOrEqual(11820);
    pad.setInput("right", false);

    guard.start(w, match);
    expect(w.body!.animation!.clip.file).toBe(11868); // 11863 + 2 + 3 hurt leg guard
  });

  it("regenerates health every 60 updates in state 1, 90 while bleeding, and resets on leaving state 1", () => {
    const clips = stubClips();
    const spirit = new CombatSpirit();
    const condition = new CombatCondition({ spirit });
    const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips });
    const match = new Match({ seed: 19n, states: motion.states, animation: motion });
    const w = match.addWrestler({
      state: 1,
      regions: { spirit: spirit.region, condition: condition.region },
      profile: makeProfile({ 3: 5, 4: 2 }),
      body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    });
    condition.set(w, { health: 200, maxHealth: 203 });

    for (let i = 0; i < 59; i++) match.update();
    expect(condition.snapshot(w)).toMatchObject({ health: 200, regenUpdates: 59 });
    // Leaving state 1 resets consecutive regen updates.
    motion.turn(w, match, 1);
    match.update();
    expect(condition.snapshot(w).regenUpdates).toBe(0);
    match.setState(w, 1);

    for (let i = 0; i < 60; i++) match.update();
    expect(condition.snapshot(w).health).toBe(203); // Capped at maxHealth 203.

    condition.set(w, { health: 190, bleeding: true, regenUpdates: 0 });
    for (let i = 0; i < 89; i++) match.update();
    expect(condition.snapshot(w).health).toBe(190);
    match.update();
    expect(condition.snapshot(w).health).toBe(192); // +field 4 (2) at 90 updates.
  });

  it("evaluates KO and bleeding gates and gives KO (46) state precedence over fresh cut (47) on strikes", () => {
    expect(koChance({ knockoutChance: 3, health: 25, locationBits: LOCATION.RING, special: false })).toBe(0);
    expect(koChance({ knockoutChance: 3, health: 24, locationBits: LOCATION.APRON, special: false })).toBe(0);
    expect(koChance({ knockoutChance: 3, health: 24, locationBits: LOCATION.RING, special: true })).toBe(0);
    expect(koChance({ knockoutChance: 5, health: 24, locationBits: LOCATION.RING, special: false })).toBe(666);

    expect(bleedChance({
      bleedEnabled: true, alreadyBleeding: false, recordBleed: 4, bleedTendency: 3, spirit: 60, partners: false,
    })).toBeCloseTo(1000 / (15 - 3 - 4 - 2));
    expect(bleedChance({
      bleedEnabled: true, alreadyBleeding: false, recordBleed: 4, bleedTendency: 3, spirit: 60, partners: true,
    })).toBe(0);

    const clips = stubClips();
    const spirit = new CombatSpirit();
    const condition = new CombatCondition({ spirit });
    const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips });
    motion.states.define({ id: 49, name: "lying stub", parent: "Down", update() {} });
    const reactions = new Reactions({
      states: motion.states,
      clips,
      condition: w => condition.timerCondition(w),
      damage: (target, hit, m) => condition.applyStrikeHit(target, hit, m),
      freshCut: w => condition.markBleeding(w),
      afterUpdate: (w, m) => motion.physics(w, m),
    });
    const match = new Match({ seed: 99n, states: motion.states, animation: motion });
    const attacker = match.addWrestler({
      state: 1, profile: makeProfile(),
      body: { position: { x: -40, y: 90, z: 0 }, yaw: 90, speed: 2, movementStyle: 0 },
    });
    const defender = match.addWrestler({
      state: 1, profile: makeProfile({ 2: 3 }),
      body: { position: { x: 40, y: 90, z: 0 }, yaw: -90, speed: 2, movementStyle: 0 },
    });

    // Force every RNG draw to 1 so both KO and bleed succeed when eligible.
    vi.spyOn(match.rng, "draw").mockReturnValue(1);
    condition.set(defender, { health: 30, maxHealth: 150 });
    reactions.receive(
      attacker, defender, HIT.STRONG,
      makeRecord({ baseDamage: 10, knockoutChance: 2, bleedChance: 3 }),
      false, match, 0, 186,
    );
    match.update();
    // KO (46) wins state precedence over fresh cut (47), while setting both ko and bleeding flags.
    expect(defender.state).toBe(46);
    expect(condition.snapshot(defender)).toMatchObject({ health: 20, ko: true, bleeding: true });

    // Paired moves set ko and bleeding flags at completion without transitioning into strike-only 46/47.
    const pairedMoves = new PairedMoves({
      catalog: {
        masters: new Map([[1, { id: 1, record: 902, actorFile: 13201, receiverFile: 13202, familyBase: 1, noAnimation: false }]]),
        records: new Map([[902, makeRecord({ id: 902, baseDamage: 10, knockoutChance: 2, bleedChance: 3 })]]),
      },
      clips,
      placement: () => ({ translation: { x: 0, y: 0, z: 50 }, yaw: 180 }),
      damage: (move, m) => { condition.applyPairedHit(move, m); },
      receiverEnd: () => {},
      prepareEnd: (move, _end, m) => () => m.release(move.actor.engagement!, 48, 49),
      afterUpdate: () => {},
    });
    motion.states.define({ id: 85, name: "move actor", parent: "Engaged.Move", paired: true, enter: w => pairedMoves.enter(w), update: (w, m) => pairedMoves.update(w, m) });
    motion.states.define({ id: 86, name: "move receiver", parent: "Engaged.Move", paired: true, enter: w => pairedMoves.enter(w), update: (w, m) => pairedMoves.update(w, m) });
    const pairMatch = new Match({ seed: 101n, states: motion.states });
    vi.spyOn(pairMatch.rng, "draw").mockReturnValue(1);
    const pAttacker = pairMatch.addWrestler({
      state: 1, profile: makeProfile(),
      moveset: { slots: new Map([[10, { slot: 10, master: 1, record: 902, filledBy: "stored", continuationSlot: null, parentSlot: null }]]), capabilities: new Set([10]), continuations: new Map() },
      body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    });
    const pDefender = pairMatch.addWrestler({
      state: 1, profile: makeProfile({ 2: 3 }),
      body: { position: { x: 0, y: 90, z: 50 }, yaw: 180, speed: 2, movementStyle: 0 },
    });
    condition.set(pDefender, { health: 30, maxHealth: 150 });
    pairedMoves.start(pAttacker, 10, pAttacker, pDefender, pairMatch, 85, 86);
    for (let i = 0; i < 12 && pAttacker.engagement; i++) pairMatch.update();
    expect(pDefender.state).toBe(49);
    expect(condition.snapshot(pDefender)).toMatchObject({ health: 20, ko: true, bleeding: true });
  });
});
