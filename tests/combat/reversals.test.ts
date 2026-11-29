/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/reversals.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { describe, expect, it, vi } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { VirtualPad } from "../../src/game/VirtualController";
import { AnimationPlayer } from "../../src/game/combat/animation";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { CombatCondition } from "../../src/game/combat/condition";
import { CombatTimers } from "../../src/game/combat/combatTimers";
import { Grapples } from "../../src/game/combat/grapples";
import type { GrabContact, HoldBits } from "../../src/game/combat/grapples";
import { lockupPick } from "../../src/game/combat/grappleRules";
import { LOCATION } from "../../src/game/combat/location";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { PairedMoves } from "../../src/game/combat/pairedMoves";
import { Recovery } from "../../src/game/combat/recovery";
import { Reversals } from "../../src/game/combat/reversals";
import type { GrabCounterPlan, ReversalGap } from "../../src/game/combat/reversals";
import {
  effectiveReversalFrame,
  giantReversalChance,
  lockupReversalChance,
  resolveLockupReversal,
  reversalVariantOffset,
  spiritReversalChance,
  whipCounterChance,
} from "../../src/game/combat/reversalRules";
import { CombatSpirit } from "../../src/game/combat/spirit";
import { StrikeCombat } from "../../src/game/combat/strikeCombat";
import type { Wrestler } from "../../src/game/combat/Wrestler";

const baseHold: HoldBits = {
  strong: false,
  back: false,
  turnbuckle: false,
  defenderOnApron: false,
  attackerOnApron: false,
  specialAtGrab: false,
  specialRequested: false,
  swapped: false,
  whipMode: false,
};

function createHarness(options: {
  readonly rosterIds?: readonly [string, string];
  readonly lengths?: ReadonlyMap<number, number>;
  readonly grabCounter?: GrabCounterPlan | null;
} = {}) {
  const [p0Id, p1Id] = options.rosterIds ?? ["the-rock", "steve-austin"];
  const roster = [
    combatCatalog.wrestlers.find(w => w.profile.id === p0Id)!,
    combatCatalog.wrestlers.find(w => w.profile.id === p1Id)!,
  ];

  const clips: ClipLibrary = {
    get(file): AnimationClip {
      const def = (() => {
        try {
          return combatCatalog.clip(file);
        } catch {
          return null;
        }
      })();
      const length = options.lengths?.get(file)
        ?? (file === 11905 || file === 11906 ? 30 : def?.length ?? 8);
      const endCode = def?.endCode ?? 2;
      const endTurn = def?.endTurn ?? 0;
      const locationCode = def?.locationCode ?? 1;
      return {
        file,
        id: def?.id ?? String(file),
        length,
        playedHalfFrames: length,
        endCode,
        endTurn,
        locationCode,
        frames: Array.from({ length: length + 1 }, (_, f) =>
          Array.from({ length: 19 }, () => ({ x: 0, y: 88, z: f })),
        ),
      };
    },
  };

  const companions = new Set<Wrestler>();
  const spirit = new CombatSpirit({ companion: w => companions.has(w) });
  const condition = new CombatCondition({
    spirit,
    isSpecialSlot: slot => Boolean(combatCatalog.slots.get(slot)?.special),
  });
  const timers = new CombatTimers(w => condition.timerCondition(w));
  const motion = new Locomotion({
    data: movementData,
    geometry: ringGeometry,
    clips,
    injury: w => condition.injury(w),
    standingUpdate: w => timers.standingUpdate(w),
  });

  const gaps: { wrestler: number; gap: string }[] = [];
  let contacts: readonly GrabContact[] | null = [];
  let counterPlan: GrabCounterPlan | null = options.grabCounter ?? null;
  let grapples!: Grapples;
  let reversals!: Reversals;

  new Recovery({
    states: motion.states,
    clips,
    timers,
    condition: w => condition.timerCondition(w),
    stunPlayback: () => ({
      waiting: { file: 11737, loop: true, rootMotion: false },
      recovering: { file: 11737, loop: false, rootMotion: false },
    }),
    lyingPlayback: () => ({ file: 11737, loop: true, rootMotion: false }),
    recoveryPlayback: () => ({ file: 11737, loop: false, rootMotion: true }),
    lyingContext: w => condition.lyingContext(w),
    treeOfWoeStrong: () => false,
    selectGetUp: () => 79,
    blockers: () => ({ obstructed: false, opponentTaunting: false, opponentRunningAtYou: false }),
    forceFifteen: () => false,
    prepareLyingEntrySuccess: () => null,
    missing: (w, gap) => gaps.push({ wrestler: w.index, gap }),
    afterUpdate: (w, m) => motion.physics(w, m),
  });

  for (const id of [72, 73, 74, 75]) {
    motion.states.define({
      id,
      name: "test hold handoff",
      parent: "Engaged.Holds",
      paired: true,
      update: () => {},
    });
  }

  const combat = new StrikeCombat({
    motion,
    clips,
    catalog: combatCatalog,
    timings: combatCatalog.timings,
    placement: () => ({ translation: { x: 0, y: 0, z: 63 }, yaw: 180 }),
    radii: () => Array(19).fill(35),
    condition: w => condition.timerCondition(w),
    injury: w => condition.injury(w),
    companion: w => spirit.isCompanion(w),
    grab: (w, m) => grapples.request(w, m),
    defense: {
      grappleBlock: (w, m) => reversals.requestGrappleBlock(w, m),
      runningEvadeR: (w, m) => reversals.requestRunningEvadeR(w, m),
      runningEvadeL: (w, m) => reversals.requestRunningEvadeL(w, m),
    },
    strikeDamage: (target, hit, m) => condition.applyStrikeHit(target, hit, m),
    pairedDamage: (move, m) => condition.applyPairedHit(move, m),
    receiverEnd: move => timers.startStun(move.receiver, { type: 2 }),
    reactionEnd: w => timers.startStun(w, { type: 2 }),
    freshCut: w => condition.markBleeding(w),
    blockSpirit: w => condition.blockSpirit(w),
    prepareHold: (move, end, m) => () => {
      move.actor.engagement!.move = null;
      m.pair(end.actorState === 72 ? "submission" : "pin", move.actor, end.actorState, move.receiver, end.receiverState, move.actor.engagement!);
    },
    prepareOtherLink: (move, end, m) => {
      if (end.kind === "lockup") {
        return grapples.prepareLockup(move.actor, move.receiver, { ...move.actor.engagement!.hold }, m, move.actor.engagement!);
      }
      return reversals.prepareChainedLink(move, end.slot, m);
    },
  });

  const moves: PairedMoves = combat.counters.moves;
  reversals = new Reversals({
    states: motion.states,
    clips,
    catalog: combatCatalog,
    timings: combatCatalog.timings,
    variants: combatCatalog.reversalVariants,
    moves,
    grapples: () => grapples,
    condition: w => {
      const c = condition.snapshot(w), s = spirit.snapshot(w);
      return { health: c.health, maxHealth: c.maxHealth, spirit: s.spirit, special: s.special };
    },
    companion: w => spirit.isCompanion(w),
    isDerivedReversalSlot: (baseSlot, revSlot) => {
      const def = combatCatalog.slots.get(revSlot);
      return def?.fill === "derived" && def.base === baseSlot;
    },
    blockPlayback: () => ({ file: 11878 }),
    grabCounter: () => counterPlan,
    grabCounterEnd: (_actor, receiver, receiverNext) => {
      if (receiverNext === 50 || receiverNext === 51) timers.startStun(receiver, { type: 2 });
    },
    evadeComplete: (w, record) => condition.completeEvade(w, record),
    missing: (w, gap: ReversalGap) => gaps.push({ wrestler: w.index, gap }),
    afterUpdate: (w, m) => motion.physics(w, m),
  });

  grapples = new Grapples({
    states: motion.states,
    clips,
    catalog: combatCatalog,
    moves,
    special: w => spirit.snapshot(w).special,
    contacts: () => contacts,
    lockup: () => ({
      actor: { file: 11905, loop: true, rootMotion: false },
      receiver: { file: 11906, loop: true, rootMotion: false },
      position: () => {},
    }),
    release: () => ({
      actor: { file: 11737, loop: false, rootMotion: false },
      receiver: { file: 11737, loop: false, rootMotion: false },
    }),
    pick: pair => lockupPick(pair, pair.actor.pad, spirit.isCompanion(pair.receiver)),
    grabResponse: (w, contact, m) => reversals.grabResponse(w, contact, m),
    checkReversal: (defender, pair, m) => reversals.checkLockupReversal(defender, pair, m),
    reversedMove: (pair, choice, m) => reversals.reversedMove(pair, choice, m),
    option: () => null,
    walkDelta: pair => motion.lockupWalkDelta(pair.actor, pair.receiver),
    outsideSlot: () => null,
    divertToStrike: (w, m) => {
      m.setState(w, 1);
      combat.strikes.requestStanding(w, m);
    },
    missing: (w, gap) => gaps.push({ wrestler: w.index, gap }),
    afterUpdate: (w, m) => motion.physics(w, m),
  });

  const match = new Match({ seed: 42n, states: motion.states, animation: motion });
  const pads = [new VirtualPad(), new VirtualPad()];
  const players = pads.map((source, index) => {
    const w = match.addWrestler({
      source,
      state: 1,
      profile: roster[index].profile,
      moveset: roster[index].moveset,
      regions: {
        spirit: spirit.region,
        condition: condition.region,
        timers: timers.region,
      },
      body: {
        position: { x: 0, y: 90, z: index === 0 ? -40 : 40 },
        yaw: index === 0 ? 0 : 180,
        speed: 2,
        movementStyle: 0,
      },
    });
    w.body!.animation = new AnimationPlayer(clips.get(11737), true, false);
    return w;
  });
  motion.initializeFocus(match);

  return {
    match,
    pads,
    players,
    spirit,
    condition,
    timers,
    motion,
    combat,
    grapples,
    reversals,
    moves,
    gaps,
    setContacts: (value: readonly GrabContact[] | null) => { contacts = value; },
    setCounterPlan: (plan: GrabCounterPlan | null) => { counterPlan = plan; },
    setCompanion: (w: Wrestler, value: boolean) => {
      if (value) companions.add(w);
      else companions.delete(w);
    },
    enterLockup: (bits: Partial<HoldBits> = {}, actor: Wrestler = players[0], receiver: Wrestler = players[1]) =>
      grapples.prepareLockup(actor, receiver, { ...baseHold, ...bits }, match)!(),
    ticks: (count: number) => {
      for (let i = 0; i < count; i++) match.update();
    },
  };
}

describe("Milestone 7 reversal probability and variant formulas (REVERSALS §§2–3, 7–8)", () => {
  it("matches every Spirit band, whip counter row, weight bonus, strong-grab health scale and giant gap", () => {
    expect([0, 10, 11, 30, 31, 60, 61, 80, 81, 99, 100].map(spiritReversalChance))
      .toEqual([31, 31, 62, 62, 125, 125, 250, 250, 333, 333, 500]);
    expect([0, 10, 11, 30, 31, 60, 61, 80, 81, 99, 100].map(whipCounterChance))
      .toEqual([125, 125, 200, 200, 250, 250, 333, 333, 500, 500, 1000]);

    expect(giantReversalChance(40, 60)).toBe(500);
    expect(giantReversalChance(80, 60)).toBe(300);
    expect(giantReversalChance(100, 50)).toBe(0);

    // REVERSALS §2.5 worked example: Jeff Hardy (factor 2) grabs Undertaker (factor 5) at 70 Spirit.
    expect(lockupReversalChance({
      attackerSpirit: 50,
      defenderSpirit: 70,
      attackerSpecial: false,
      defenderSpecial: false,
      attackerWeightFactor: 2,
      defenderWeightFactor: 5,
      defenderWeightClass: 0x800,
      defenderHealth: 100,
      defenderMaxHealth: 255,
      strongGrab: false,
    })).toBe(500);

    // With strong grab and health >= 192: 250 * 2 * 4 = 2000 -> capped at 1000.
    expect(lockupReversalChance({
      attackerSpirit: 50,
      defenderSpirit: 70,
      attackerSpecial: false,
      defenderSpecial: false,
      attackerWeightFactor: 2,
      defenderWeightFactor: 5,
      defenderWeightClass: 0x800,
      defenderHealth: 192,
      defenderMaxHealth: 255,
      strongGrab: true,
    })).toBe(1000);

    // Special! gate: attacker in Special!, defender not -> 0; both in Special! uses maxHealth for strong grab.
    expect(lockupReversalChance({
      attackerSpirit: 80,
      defenderSpirit: 100,
      attackerSpecial: true,
      defenderSpecial: false,
      attackerWeightFactor: 2,
      defenderWeightFactor: 5,
      defenderWeightClass: 0x800,
      defenderHealth: 255,
      defenderMaxHealth: 255,
      strongGrab: true,
    })).toBe(0);

    expect(lockupReversalChance({
      attackerSpirit: 80,
      defenderSpirit: 50,
      attackerSpecial: true,
      defenderSpecial: true,
      attackerWeightFactor: 4,
      defenderWeightFactor: 4,
      defenderWeightClass: 0x800,
      defenderHealth: 20,
      defenderMaxHealth: 200,
      strongGrab: true,
    })).toBe(500); // 125 * 4 (maxHealth >= 192) = 500
  });

  it("picks variant offsets n from nm-reversal-variants.csv and treats all special choices as non-reversible", () => {
    // Record 54 (Brainbuster): styles [1, 0, 0, 2, 3, 0].
    expect([0, 1, 2, 3, 4, 5].map(s => reversalVariantOffset(55, 54, s, combatCatalog.reversalVariants)))
      .toEqual([1, 0, 0, 2, 3, 0]);
    // Turnbuckle-back (130..136), giant fallbacks (159, 161) and 287 always use n = 0.
    expect(reversalVariantOffset(130, 54, 5, combatCatalog.reversalVariants)).toBe(0);
    expect(reversalVariantOffset(159, 54, 5, combatCatalog.reversalVariants)).toBe(0);
    expect(reversalVariantOffset(287, 54, 5, combatCatalog.reversalVariants)).toBe(0);
    expect(effectiveReversalFrame(0)).toBe(1);
    expect(effectiveReversalFrame(1)).toBe(1);
    expect(effectiveReversalFrame(14)).toBe(14);

    // VPG design: special-requested choices (including back 81) do not reverse even when both are in Special!.
    expect(resolveLockupReversal({
      reversed: true,
      hold: { ...baseHold, back: true, strong: true, specialAtGrab: true, specialRequested: true },
      slot: 81,
      specialChoice: true,
      recordId: 454,
      reversible: true,
      defenderStyle: 0,
      defenderWeightClass: 0x800,
      reversalFrame: 1,
      variants: combatCatalog.reversalVariants,
    })).toBeNull();
  });
});

describe("lock-up reversal rolls, resolution and front t9 swap", () => {
  it("enforces one roll per lock-up, no-draw Special! gate, and companion restriction except for giants", () => {
    const h = createHarness();
    const [, austin] = h.players;
    const drawSpy = vi.spyOn(h.match.rng, "draw");

    // Attacker in Special!, defender not: pressing B consumes zero RNG draws and does not mark rolled.
    h.spirit.set(h.players[0], { spirit: 80, mode: "special", timer: 400 });
    const pair1 = h.enterLockup();
    h.pads[1].setInput("b", true);
    h.pads[1].setInput("b", false);
    h.match.update();
    expect(drawSpy).not.toHaveBeenCalled();
    expect(pair1.reversal).toMatchObject({ rolled: false, reversed: false });

    // Non-giant companion rolls once on press, marks rolled, and never gets reversed=true.
    h.match.release(pair1, 1, 1);
    h.spirit.set(h.players[0], { spirit: 50, mode: "normal", timer: 0 });
    h.setCompanion(austin, true);
    drawSpy.mockReturnValue(0);
    const pair2 = h.enterLockup();
    h.pads[1].setInput("a", true);
    h.pads[1].setInput("a", false);
    h.match.update();
    expect(drawSpy).toHaveBeenCalledTimes(1);
    expect(pair2.reversal).toMatchObject({ rolled: true, reversed: false });
    // Second press in same lock-up cannot draw again.
    h.pads[1].setInput("r", true);
    h.pads[1].setInput("r", false);
    h.match.update();
    expect(drawSpy).toHaveBeenCalledTimes(1);

    // Giant companion rolls automatically on lock-up start without button press and CAN reverse.
    const giantH = createHarness({ rosterIds: ["the-rock", "andre-the-giant"] });
    giantH.setCompanion(giantH.players[1], true);
    const giantDraw = vi.spyOn(giantH.match.rng, "draw").mockReturnValue(0);
    const giantPair = giantH.enterLockup();
    giantH.match.update();
    expect(giantDraw).toHaveBeenCalledTimes(1);
    expect(giantPair.reversal).toMatchObject({ rolled: true, reversed: true });
  });

  it("clears reversed on non-reversible moves and special moves, and swaps front grapples at t9 using defender style n", () => {
    // Rock's slot 50 is DDT 01 (record 87, styles [1, 0, 1, 0, 0, 0] -> n = 1 for Austin style 0 -> slot 52 = 50 + 1 + 1).
    const rockMove50 = combatCatalog.wrestlers[0].moveset.slots.get(50)!;
    const rockMaster50 = combatCatalog.masters.get(rockMove50.master)!;
    const h = createHarness({ rosterIds: ["the-rock", "steve-austin"] });
    const [rock, austin] = h.players;
    expect(austin.profile!.parameters[1]).toBe(0);
    expect(rockMove50.record).toBe(87);

    // 1) Non-reversible Front Weak A (slot 1) throws away stored reversal success.
    const pairA = h.enterLockup();
    h.ticks(6);
    pairA.reversal.rolled = true;
    pairA.reversal.reversed = true;
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.match.update();
    expect([rock.state, austin.state]).toEqual([85, 86]);
    expect(pairA.reversal.reversed).toBe(false);
    expect(pairA.reversal.frontPending).toBe(false);
    expect(pairA.move!.move.slot).toBe(1);

    // 2) Special move when both are in Special! clears reversed and runs normally.
    h.match.release(pairA, 1, 1);
    h.spirit.set(rock, { spirit: 90, mode: "special", timer: 500 });
    h.spirit.set(austin, { spirit: 90, mode: "special", timer: 500 });
    const pairSpec = h.enterLockup({ back: true, strong: true, specialAtGrab: true });
    h.ticks(6);
    pairSpec.reversal.rolled = true;
    pairSpec.reversal.reversed = true;
    h.pads[0].setInput("stickUp", true);
    h.match.update();
    h.pads[0].setInput("stickUp", false);
    expect([rock.state, austin.state]).toEqual([85, 86]);
    expect(pairSpec.actor).toBe(rock);
    expect(pairSpec.move!.move.slot).toBe(81);
    expect(pairSpec.reversal.reversed).toBe(false);

    // 3) Reversible Strong Front B+Left (slot 50, DDT 01, rec 87): Austin (style 0) picks n = 1 -> slot 52!
    h.match.release(pairSpec, 1, 1);
    h.spirit.set(rock, { spirit: 50, mode: "normal", timer: 0 });
    h.spirit.set(austin, { spirit: 50, mode: "normal", timer: 0 });
    const t9 = effectiveReversalFrame(combatCatalog.timings.get(rockMaster50.actorFile)?.reversalFrame);
    const pairRev = h.enterLockup({ strong: true });
    h.ticks(6);
    pairRev.reversal.rolled = true;
    pairRev.reversal.reversed = true;
    h.pads[0].setInput("left", true);
    h.pads[0].setInput("b", true);
    h.match.update();
    h.pads[0].setInput("left", false);
    h.pads[0].setInput("b", false);

    expect([rock.state, austin.state]).toEqual([85, 86]);
    expect(pairRev.reversal.frontPending).toBe(true);
    expect(pairRev.move!.move.slot).toBe(50);

    // Advance until t9 swap frame:
    for (let step = 0; step < t9; step++) {
      rock.rerun = true;
      austin.rerun = true;
      h.match.update();
    }
    expect(pairRev.actor).toBe(austin);
    expect(pairRev.receiver).toBe(rock);
    expect([austin.state, rock.state]).toEqual([85, 86]);
    expect(pairRev.reversal).toMatchObject({ frontPending: false, swapDone: true });
    expect(pairRev.move!.owner).toBe(rock);
    expect(pairRev.move!.move.slot).toBe(52);

    const rockHpBefore = h.condition.snapshot(rock).health;
    const austinHpBefore = h.condition.snapshot(austin).health;
    for (let i = 0; i < 300 && rock.engagement === pairRev; i++) h.match.update();
    expect(h.match.engagements).toHaveLength(0);
    // Only Rock (new receiver) took reversal damage; Austin (new actor) took none.
    expect(h.condition.snapshot(austin).health).toBe(austinHpBefore);
    expect(h.condition.snapshot(rock).health).toBeLessThanOrEqual(rockHpBefore);
    expect(h.condition.snapshot(austin).previousRecord).toBe(rock.moveset!.slots.get(52)!.record);
  });

  it("plays defender's own 84 / 85 / 162 on back holds and 148 / 152 on apron holds", () => {
    const h = createHarness();
    const [rock, austin] = h.players;

    // Weak back -> Austin's own 84
    const pWeak = h.enterLockup({ back: true, strong: false });
    h.ticks(6);
    pWeak.reversal.rolled = true;
    pWeak.reversal.reversed = true;
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.match.update();
    expect(pWeak.actor).toBe(austin);
    expect(pWeak.move!.owner).toBe(austin);
    expect(pWeak.move!.move.slot).toBe(84);

    // Strong back -> Austin's own 85
    h.match.release(pWeak, 1, 1);
    const pStrong = h.enterLockup({ back: true, strong: true });
    h.ticks(6);
    pStrong.reversal.rolled = true;
    pStrong.reversal.reversed = true;
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.match.update();
    expect(pStrong.actor).toBe(austin);
    expect(pStrong.move!.owner).toBe(austin);
    expect(pStrong.move!.move.slot).toBe(85);

    // Apron: defender on apron -> 148; attacker on apron -> 152
    h.match.release(pStrong, 1, 1);
    const pApronDef = h.enterLockup({ defenderOnApron: true });
    h.ticks(6);
    pApronDef.reversal.rolled = true;
    pApronDef.reversal.reversed = true;
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.match.update();
    expect(pApronDef.actor).toBe(austin);
    expect(pApronDef.move!.move.slot).toBe(148);

    h.match.release(pApronDef, 1, 1);
    const pApronAtt = h.enterLockup({ attackerOnApron: true });
    h.ticks(6);
    pApronAtt.reversal.rolled = true;
    pApronAtt.reversal.reversed = true;
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.match.update();
    expect(pApronAtt.actor).toBe(austin);
    expect(pApronAtt.move!.move.slot).toBe(152);

    // Giant back -> Andre's own 162
    const giantH = createHarness({ rosterIds: ["the-rock", "andre-the-giant"] });
    const [rock2, andre] = giantH.players;
    const pGiant = giantH.enterLockup({ back: true, strong: false });
    giantH.ticks(6);
    pGiant.reversal.rolled = true;
    pGiant.reversal.reversed = true;
    giantH.pads[0].setInput("a", true);
    giantH.pads[0].setInput("a", false);
    giantH.match.update();
    expect(pGiant.actor).toBe(andre);
    expect(pGiant.receiver).toBe(rock2);
    expect(pGiant.move!.owner).toBe(andre);
    expect(pGiant.move!.move.slot).toBe(162);
  });

  it("chains turnbuckle-back reversal 131 into defender's 85 and runs automatic giant rolls on chained back grapples", () => {
    const h = createHarness({ rosterIds: ["the-rock", "andre-the-giant"] });
    const [rock, andre] = h.players;

    // Turnbuckle-back 130 reversed -> swaps to 131 (record 708, linkSlot = 85) -> chains into Andre's own 85!
    const pTb = h.enterLockup({ turnbuckle: true, back: true, strong: false });
    h.ticks(6);
    pTb.reversal.rolled = true;
    pTb.reversal.reversed = true;
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.match.update();
    expect(pTb.move!.move.slot).toBe(130);
    h.match.update();
    expect(pTb.actor).toBe(andre);
    expect(pTb.move!.move.slot).toBe(131);
    expect(pTb.move!.move.record.linkSlot).toBe(85);
    for (let i = 0; i < 60 && pTb.move?.move.slot === 131; i++) h.match.update();
    expect(pTb.actor).toBe(andre);
    expect(pTb.move?.owner).toBe(andre);
    expect(pTb.move?.move.slot).toBe(85);

    // Chained back grapple (slot 6 -> link 77 on Arm Wrench reversal, or direct start of a record with link 77) against giant Andre:
    h.match.release(pTb, 1, 1);
    // Find a slot in Rock's moveset whose record links into 77..80 (e.g. slot 6, reversal of Weak Front B slot 5).
    const linkedSlot = [...rock.moveset!.slots.values()].find(
      s => s !== null && combatCatalog.records.get(s.record)!.linkSlot === 77,
    )!.slot;
    const drawSpy = vi.spyOn(h.match.rng, "draw").mockReturnValue(0); // Picks 77 and wins giant roll (0 <= P)
    const chainPair = h.moves.start(rock, linkedSlot, rock, andre, h.match, 85, 86, undefined, "move");
    for (let i = 0; i < 60 && chainPair.move?.move.slot === linkedSlot; i++) h.match.update();
    expect(drawSpy).toHaveBeenCalled();
    expect(chainPair.actor).toBe(andre);
    expect(chainPair.receiver).toBe(rock);
    expect([162, 85]).toContain(chainPair.move?.move.slot);
  });
});

describe("grapple defense 107 -> 108/109, simultaneous-grab role swap and running evade 6/208", () => {
  it("counters grabs within 5 updates of standing L into 108/109 -> 48/51, and allows grabs on update 6+", () => {
    const h = createHarness({
      grabCounter: {
        actorFile: 11858,
        receiverFile: 11859,
        placement: { translation: { x: 0, y: 0, z: 60 }, yaw: 180 },
        geometry: ringGeometry,
      },
    });
    const [rock, austin] = h.players;
    h.setContacts([{ target: austin, hold: { back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false } }]);

    // Rock starts weak grab (frame=1 on tick 0, frame=13 on tick 12). Press L on Austin on tick 8 -> age on tick 12 is 4 (5th update -> countered!).
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(8);
    h.pads[1].setInput("l", true);
    h.pads[1].setInput("l", false);
    h.ticks(4); // ticks 8, 9, 10, 11 -> Austin in 107; next tick (tick 12, age 4) Rock hits frame 13!
    expect(austin.state).toBe(107);
    expect(h.reversals.isInCounterWindow(austin, h.match)).toBe(true);
    h.match.update();
    expect([austin.state, rock.state]).toEqual([108, 109]);
    expect(austin.engagement?.actor).toBe(austin);
    for (let i = 0; i < 20 && austin.engagement !== null; i++) h.match.update();
    expect([austin.state, rock.state]).toEqual([48, 51]);
    expect(h.timers.snapshot(rock).stun).toBeGreaterThan(0);

    // Now test pressing L 1 update earlier (6th update when grab reaches frame 13 -> window expired -> normal lock-up 81/82!).
    const h2 = createHarness({
      grabCounter: {
        actorFile: 11858,
        receiverFile: 11859,
        placement: { translation: { x: 0, y: 0, z: 60 }, yaw: 180 },
        geometry: ringGeometry,
      },
    });
    h2.setContacts([{ target: h2.players[1], hold: { back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false } }]);
    h2.pads[0].setInput("a", true);
    h2.pads[0].setInput("a", false);
    h2.ticks(7);
    h2.pads[1].setInput("l", true);
    h2.pads[1].setInput("l", false);
    h2.ticks(6); // 6 updates of 107 pass before Rock hits frame 13 -> age > 4 -> normal lock-up!
    expect([h2.players[0].state, h2.players[1].state]).toEqual([81, 82]);
  });

  it("swaps lock-up attacker and defender when both wrestlers grab within 3 updates of each other", () => {
    const h = createHarness();
    const [rock, austin] = h.players;
    // With four turns Rock connects before the newly promoted actor can update.
    h.match.addWrestler();
    h.match.addWrestler();

    // Austin starts a strong grab (8-tick hold + 20 frames = window at tick 27);
    // Rock starts a weak grab later so Rock enters frame 13 within 3 updates after Austin entered frame 20!
    h.setContacts([]); // Austin's first window tick finds no contact yet
    h.pads[1].setInput("a", true);
    h.ticks(8);
    h.pads[1].setInput("a", false);
    // Austin is now at frame 1 on tick 8, so Austin hits frame 20 on tick 27.
    // Start Rock's weak grab on tick 15 so Rock hits frame 13 on tick 27/28!
    h.ticks(7); // tick 15
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(12); // tick 27: Austin reaches frame 20 (step 4, windowAt = 26)
    expect(austin.state).toBe(80);
    expect(austin.step).toBe(4);
    h.setContacts([{ target: austin, hold: { back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false } }]);
    h.match.update(); // Rock reaches frame 13 and connects with Austin in 80 step 4!
    expect([austin.state, rock.state]).toEqual([81, 82]);
    expect(austin.engagement!.actor).toBe(austin);
    expect(austin.engagement!.hold.strong).toBe(true);
    expect(austin.engagement!.hold.swapped).toBe(true);
    expect(austin.engagement!.pickTimer).toBe(210);
    expect([austin.frame, rock.frame]).toEqual([0, 0]);
    h.ticks(6);
    expect([austin.frame, rock.frame]).toEqual([6, 6]);
    expect(austin.engagement!.pickTimer).toBe(210);
  });

  it("plays state 6 slot 208 Roll/Cartwheel on voluntary running R in ring area, blocks whipped/apron R, and reports L evade gap", () => {
    const h = createHarness();
    const [rock, austin] = h.players;
    rock.body!.position.z = -180;
    austin.body!.position.z = 180;

    // Start voluntary run in ring, then press R -> state 6 (slot 208), +1 Spirit on completion -> 48.
    h.pads[0].setInput("cDown", true);
    h.pads[0].setInput("cDown", false);
    h.match.update();
    expect(rock.state).toBe(3);
    const spiritBefore = h.spirit.snapshot(rock).spirit;
    const yawBefore = rock.body!.yaw;
    const evadeSlot = rock.moveset!.slots.get(208)!;
    const evadeClip = combatCatalog.clip(combatCatalog.masters.get(evadeSlot.master)!.actorFile);

    h.pads[0].setInput("r", true);
    h.pads[0].setInput("r", false);
    h.match.update();
    expect(rock.state).toBe(6);
    expect(rock.frame).toBe(1);
    for (let i = 1; i < evadeClip.length; i++) h.match.update();
    expect(rock.state).toBe(48);
    expect(h.spirit.snapshot(rock).spirit).toBe(spiritBefore + 1);
    expect(rock.body!.yaw).toBeCloseTo(yawBefore + evadeClip.endTurn, 4);

    // Forced whipped run (bit 0x20) ignores R; apron location ignores R; voluntary running L reports "running evade" gap.
    h.match.update(); // 48 -> 1
    expect(rock.state).toBe(1);
    rock.body!.position.z = -180;
    austin.body!.position.z = 180;
    h.pads[0].setInput("cDown", true);
    h.pads[0].setInput("cDown", false);
    h.match.update();
    expect(rock.state).toBe(3);
    rock.body!.run.bits |= 0x20;
    h.pads[0].setInput("r", true);
    h.pads[0].setInput("r", false);
    h.match.update();
    expect(rock.state).toBe(3);

    rock.body!.run.bits &= ~0x20;
    rock.body!.loc.bits = LOCATION.APRON;
    expect(h.reversals.requestRunningEvadeR(rock, h.match)).toBe(false);
    expect(rock.state).toBe(3);

    rock.body!.loc.bits = LOCATION.FLOOR;
    expect(h.reversals.requestRunningEvadeR(rock, h.match)).toBe(true);
    expect(rock.state).toBe(6);
    h.match.setState(rock, 3);
    rock.body!.loc.bits = LOCATION.RING;
    h.pads[0].setInput("l", true);
    h.pads[0].setInput("l", false);
    h.match.update();
    expect(h.reversals.pending(rock)).toBe("running evade");
    expect(rock.state).toBe(3); // Never substitutes 6/208 for L!
  });
});
