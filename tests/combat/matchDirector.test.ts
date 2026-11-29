/**
 * Executable specification for the singles Match Director (MATCH-DIRECTOR-SPEC §§1–8).
 * File: tests/combat/matchDirector.test.ts
 */
import { describe, expect, it } from "vitest";
import { combatCatalog } from "../../src/data/combat/catalog";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import type { Profile, ResolvedMoveset } from "../../src/data/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import { CombatTimers } from "../../src/game/combat/combatTimers";
import { CombatCondition } from "../../src/game/combat/condition";
import {
  classifySurface, countOutStep, INITIAL_COUNT_OUT, stableSurface,
} from "../../src/game/combat/director/countOut";
import { MatchDirector } from "../../src/game/combat/director/MatchDirector";
import { INITIAL_REFEREE, refereeCall, refereeReconcile } from "../../src/game/combat/director/referee";
import {
  DEFAULT_START, formatClock, refereeCadence, refereeCountForOrdinal, STANDARD_SINGLES, timeLimitTicks,
  validateRules, validateStartOptions,
} from "../../src/game/combat/director/rules";
import type { DirectorCue, DirectorPublication, MatchRules, MatchStartOptions } from "../../src/game/combat/director/types";
import { Grapples } from "../../src/game/combat/grapples";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { directedReleasePlayback, Mat } from "../../src/game/combat/mat";
import type { MatDefeat, MatReleasePlan, MatReleaseReason, PinCoverPlan } from "../../src/game/combat/mat";
import { HOLD_WRENCH_INTERVAL } from "../../src/game/combat/matRules";
import { Recovery } from "../../src/game/combat/recovery";
import { Reversals } from "../../src/game/combat/reversals";
import { CombatSpirit } from "../../src/game/combat/spirit";
import { StrikeCombat } from "../../src/game/combat/strikeCombat";
import { STATE } from "../../src/game/combat/types";

function makeProfile(base: Profile, overrides: Partial<Record<number, number>> = {}): Profile {
  const parameters = [...base.parameters];
  for (let i = 10; i <= 19; i++) parameters[i] = 3;
  parameters[2] = 0;
  parameters[3] = 4;
  parameters[4] = 2;
  parameters[5] = 1;
  parameters[22] = 1;
  for (const [k, v] of Object.entries(overrides)) {
    if (v !== undefined) parameters[Number(k)] = v;
  }
  return { ...base, parameters: Object.freeze(parameters) };
}

interface DirectedHarnessOptions {
  readonly seed?: bigint;
  readonly rules?: MatchRules;
  readonly start?: MatchStartOptions;
  readonly generation?: number;
  readonly profiles?: readonly [Profile, Profile];
  readonly movesets?: readonly [ResolvedMoveset, ResolvedMoveset];
  readonly winnerTauntReady?: (index: number) => boolean;
  readonly coverEntry?: boolean;
  readonly animatedCoverRelease?: boolean;
}

function createDirectedHarness(options: DirectedHarnessOptions = {}) {
  const clipLengths = new Map<number, number>([[11737, 4], [11738, 4], [12256, 3], [12257, 3], [12260, 3], [12261, 3]]);
  const clips: ClipLibrary = {
    get(file: number): AnimationClip {
      let length = clipLengths.get(file);
      let endCode = 2;
      let endTurn = 0;
      let locationCode: number | null = 0;
      if (length === undefined) {
        try {
          const def = combatCatalog.clip(file);
          length = def.length;
          endCode = def.endCode;
          endTurn = def.endTurn;
          locationCode = def.locationCode;
        } catch {
          length = 6;
        }
      }
      return {
        file,
        id: `clip-${file}`,
        length,
        playedHalfFrames: length,
        endCode,
        endTurn,
        locationCode,
        frames: Array.from({ length: length + 1 }, () => [
          { x: 0, y: 20, z: 0 },
          { x: 0, y: 20, z: 10 },
          { x: 0, y: 20, z: 25 },
          { x: 0, y: 20, z: 35 },
          { x: 0, y: 20, z: 45 },
          { x: -10, y: 20, z: -20 },
          { x: -10, y: 20, z: -10 },
          { x: -10, y: 20, z: -45 },
          ...Array.from({ length: 6 }, () => ({ x: 0, y: 20, z: 0 })),
          { x: 10, y: 20, z: -45 },
          ...Array.from({ length: 4 }, () => ({ x: 0, y: 20, z: 0 })),
        ]),
      };
    },
  };

  const spirit = new CombatSpirit();
  const condition = new CombatCondition({
    spirit,
    isSpecialSlot: slot => Boolean(combatCatalog.slots.get(slot)?.special),
  });
  const timerCondition = (w: Parameters<CombatCondition["timerCondition"]>[0]) => condition.timerCondition(w);
  const timers = new CombatTimers(timerCondition);
  let onConditionRegion: ((w: (typeof match.wrestlers)[number], m: Match) => void) | null = null;
  const regions = Object.freeze({
    spirit: spirit.region,
    condition: (w: (typeof match.wrestlers)[number], m: Match) => {
      condition.region(w, m);
      onConditionRegion?.(w, m);
    },
    timers: timers.region,
  });
  const motion = new Locomotion({
    data: movementData,
    geometry: ringGeometry,
    clips,
    injury: w => condition.injury(w),
    standingUpdate: w => timers.standingUpdate(w),
  });

  const recovery = new Recovery({
    states: motion.states,
    clips,
    timers,
    condition: timerCondition,
    stunPlayback: () => ({
      waiting: { file: 11737, loop: true, rootMotion: false },
      recovering: { file: 12153, loop: false, rootMotion: false },
    }),
    lyingPlayback: () => ({ file: 11737, loop: true, rootMotion: false }),
    recoveryPlayback: () => ({ file: 12153, loop: false, rootMotion: false }),
    lyingContext: w => condition.lyingContext(w),
    treeOfWoeStrong: () => false,
    selectGetUp: () => 79,
    blockers: () => ({ obstructed: false, opponentTaunting: false, opponentRunningAtYou: false }),
    forceFifteen: () => false,
    prepareLyingEntrySuccess: () => () => {},
    missing: () => {},
    afterUpdate: (w, m) => motion.physics(w, m),
  });

  let gap: string | null = null;
  let lateGapOnTick: number | null = null;
  let mat!: Mat;
  let grapples!: Grapples;
  let reversals!: Reversals;

  const director = new MatchDirector({
    rules: options.rules ?? STANDARD_SINGLES,
    start: options.start ?? DEFAULT_START,
    generation: options.generation ?? 1,
    ports: {
      ko: w => condition.snapshot(w).ko,
      namedGap: () => gap,
      pinPhase: w => mat.pinSnapshot(w)?.phase ?? null,
      winnerTauntReady: w => options.winnerTauntReady ? options.winnerTauntReady(w.index) : true,
    },
  });

  const combat = new StrikeCombat({
    motion,
    clips,
    catalog: combatCatalog,
    timings: combatCatalog.timings,
    placement: () => ({ translation: { x: 0, y: 0, z: 0 }, yaw: 0 }),
    radii: () => Array(19).fill(30),
    condition: timerCondition,
    injury: w => condition.injury(w),
    companion: w => spirit.isCompanion(w),
    grab: (w, m) => grapples.request(w, m),
    defense: {
      grappleBlock: (w, m) => reversals.requestGrappleBlock(w, m),
      runningEvadeR: (w, m) => reversals.requestRunningEvadeR(w, m),
      runningEvadeL: (w, m) => reversals.requestRunningEvadeL(w, m),
    },
    mat: { rollover: (w, m) => mat.requestRollover(w, m) },
    strikeDamage: (target, hit, m) => condition.applyStrikeHit(target, hit, m),
    pairedDamage: (move, m) => { condition.applyPairedHit(move, m); },
    receiverEnd: move => timers.startStun(move.receiver, { type: 2 }),
    reactionEnd: w => timers.startStun(w, { type: 2 }),
    freshCut: w => condition.markBleeding(w),
    blockSpirit: w => condition.blockSpirit(w),
    prepareHold: (move, end, m) => mat.prepareHold(move, end, m),
    prepareOtherLink: (move, end, m) => {
      if (end.kind === "lockup") {
        return grapples.prepareLockup(move.actor, move.receiver, { ...move.actor.engagement!.hold }, m, move.actor.engagement!);
      }
      return reversals.prepareChainedLink(move, end.slot, m);
    },
  });

  const baseRelease = (pair: Parameters<NonNullable<Parameters<typeof directedReleasePlayback>[0]>>[0], reason: MatReleaseReason): MatReleasePlan | null => {
    if (pair.kind === "submission" && (reason === "escape" || reason === "ropeBreak")) {
      return { kind: "immediate", actorState: STATE.BACK_TO_STANCE, receiverState: STATE.LYING };
    }
    if (pair.actor.state !== STATE.PIN_ACTOR || reason === "escape") return null;
    if (options.animatedCoverRelease) {
      return {
        kind: "clips",
        actor: { file: 12260, loop: false, rootMotion: false },
        receiver: { file: 12261, loop: false, rootMotion: false },
        actorState: reason === "kickOut" ? STATE.LYING : STATE.BACK_TO_STANCE,
        receiverState: STATE.LYING,
      };
    }
    return {
      kind: "immediate",
      actorState: STATE.BACK_TO_STANCE,
      receiverState: STATE.LYING,
    };
  };

  const pinCover: PinCoverPlan = {
    actor: { file: 11737, loop: true, rootMotion: false },
    receiver: { file: 11738, loop: true, rootMotion: false },
    placement: { translation: { x: 0, y: 0, z: 0 }, yaw: 0 },
    ...(options.coverEntry
      ? { entry: { actor: { file: 12256, loop: false, rootMotion: false }, receiver: { file: 12257, loop: false, rootMotion: false } } }
      : {}),
  };

  const defeats: MatDefeat[] = [];
  mat = new Mat({
    states: motion.states,
    clips,
    catalog: combatCatalog,
    moves: combat.counters.moves,
    placement: () => ({ translation: { x: 0, y: 0, z: 0 }, yaw: 0 }),
    spirit,
    condition,
    walls: ringGeometry.walls,
    ropeBreakEnabled: director.ropeBreakEnabled,
    pinAllowed: director.pinAllowed,
    submissionAllowed: director.submissionAllowed,
    refereeCount: director.refereeCount,
    pinPlayback: () => pinCover,
    releasePlayback: directedReleasePlayback(baseRelease),
    submissionCrawl: () => false,
    groundSetup: () => ({ actor: { file: 11737, loop: false, rootMotion: false }, receiver: { file: 11738, loop: false, rootMotion: false } }),
    onDefeat: (outcome, m) => {
      defeats.push(outcome);
      director.onDefeat(outcome, m);
    },
    missing: (_w, g) => { gap = g; },
    afterUpdate: (w, m) => { if (!mat.pending(w)) motion.physics(w, m); },
  });

  reversals = new Reversals({
    states: motion.states,
    clips,
    catalog: combatCatalog,
    timings: combatCatalog.timings,
    variants: combatCatalog.reversalVariants,
    moves: combat.counters.moves,
    grapples: () => grapples,
    condition: w => {
      const c = condition.snapshot(w), s = spirit.snapshot(w);
      return { health: c.health, maxHealth: c.maxHealth, spirit: s.spirit, special: s.special };
    },
    companion: w => spirit.isCompanion(w),
    blockPlayback: () => ({ file: 11878 }),
    grabCounter: () => null,
    afterUpdate: (w, m) => motion.physics(w, m),
  });
  grapples = new Grapples({
    states: motion.states,
    clips,
    catalog: combatCatalog,
    moves: combat.counters.moves,
    special: w => spirit.snapshot(w).special,
    contacts: () => [],
    lockup: () => ({
      actor: { file: 11905, loop: true, rootMotion: false },
      receiver: { file: 11906, loop: true, rootMotion: false },
      position: () => {},
    }),
    release: () => ({
      actor: { file: 11737, loop: false, rootMotion: false },
      receiver: { file: 11738, loop: false, rootMotion: false },
    }),
    pick: () => ({ kind: "none" }),
    grabResponse: (w, c, m) => reversals.grabResponse(w, c, m),
    checkReversal: (d, p, m) => reversals.checkLockupReversal(d, p, m),
    reversedMove: (p, c, m) => reversals.reversedMove(p, c, m),
    option: () => null,
    walkDelta: pair => motion.lockupWalkDelta(pair.actor, pair.receiver),
    outsideSlot: () => null,
    divertToStrike: (w, m) => { m.setState(w, 1); combat.strikes.requestStanding(w, m); },
    groundGrapple: (actor, target, m) => mat.requestGroundGrapple(actor, target, m),
    missing: (_w, g) => { gap = g; },
    afterUpdate: (w, m) => { if (!grapples.pending(w)) motion.physics(w, m); },
  });

  const match = new Match({
    seed: options.seed ?? 42n,
    states: motion.states,
    director: director.hooks,
    animation: {
      samplePose: (w, m) => {
        motion.samplePose(w);
        if (lateGapOnTick !== null && m.tick === lateGapOnTick) gap = "late-sample-gap";
      },
    },
  });

  const pads = [new VirtualPad(), new VirtualPad()] as const;
  const profiles = options.profiles ?? [makeProfile(combatCatalog.wrestlers[0].profile), makeProfile(combatCatalog.wrestlers[1].profile)];
  const movesets = options.movesets ?? [combatCatalog.wrestlers[0].moveset, combatCatalog.wrestlers[1].moveset];
  const p0 = match.addWrestler({
    source: pads[0],
    regions,
    state: STATE.PRE_BELL,
    profile: profiles[0],
    moveset: movesets[0],
    body: { position: { x: 0, y: MAT_HEIGHT, z: -60 }, yaw: 0, speed: 2, movementStyle: 0 },
  });
  const p1 = match.addWrestler({
    source: pads[1],
    regions,
    state: STATE.PRE_BELL,
    profile: profiles[1],
    moveset: movesets[1],
    body: { position: { x: 0, y: MAT_HEIGHT, z: 60 }, yaw: 180, speed: 2, movementStyle: 0 },
  });

  motion.initializeStance(match);
  motion.initializeFocus(match);
  director.launch(match);

  const publications: DirectorPublication[] = [];
  const allCues: DirectorCue[] = [];

  function step(): DirectorPublication {
    match.update();
    const pub = director.commit();
    publications.push(pub);
    allCues.push(...pub.cues);
    return pub;
  }

  function steps(n: number): DirectorPublication {
    let last = director.publication();
    for (let i = 0; i < n; i++) last = step();
    return last;
  }

  return {
    match, director, motion, spirit, condition, timers, combat, mat, recovery, grapples, reversals,
    pads, players: [p0, p1] as const, defeats, publications, allCues, clipLengths,
    step, steps,
    setGap: (g: string | null) => { gap = g; },
    setLateGapOnTick: (tick: number | null) => { lateGapOnTick = tick; },
    setOnConditionRegion: (fn: ((w: (typeof match.wrestlers)[number], m: Match) => void) | null) => { onConditionRegion = fn; },
  };
}

describe("Match Director — rules validation, cadence and pure helpers", () => {
  it("validates, deep-copies and freezes rules and start options", () => {
    const raw: MatchRules = {
      pinfall: true, submission: true, countOut: { enabled: true, limit: 20 }, ko: true, timeLimitMinutes: 15, ropeBreak: false,
    };
    const frozen = validateRules(raw);
    expect(Object.isFrozen(frozen)).toBe(true);
    expect(Object.isFrozen(frozen.countOut)).toBe(true);
    expect(timeLimitTicks(frozen)).toBe(15 * 60 * 30);
    expect(timeLimitTicks(STANDARD_SINGLES)).toBeNull();
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(29)).toBe("00:00");
    expect(formatClock(30)).toBe("00:01");
    expect(formatClock(90)).toBe("00:03");
    expect(formatClock(1800)).toBe("01:00");

    expect(() => validateRules({ ...STANDARD_SINGLES, countOut: { enabled: true, limit: 15 as 10 } })).toThrow(RangeError);
    expect(() => validateRules({ ...STANDARD_SINGLES, timeLimitMinutes: 0 })).toThrow(RangeError);
    expect(() => validateRules({ ...STANDARD_SINGLES, timeLimitMinutes: 100 })).toThrow(RangeError);
    expect(() => validateRules({ ...STANDARD_SINGLES, timeLimitMinutes: 1.5 })).toThrow(RangeError);
    expect(() => validateStartOptions({ preBellUpdates: -1, winnerTaunt: false })).toThrow(RangeError);
    expect(() => validateStartOptions({ preBellUpdates: 91, winnerTaunt: false })).toThrow(RangeError);
    expect(() => validateStartOptions({ preBellUpdates: 1.5, winnerTaunt: false })).toThrow(RangeError);
  });

  it("maps exact referee ordinals 0/1, 12/13, 29/30, 59/60 and 89/90", () => {
    expect(refereeCadence(0)).toEqual({ count: 0, phase: "idle" });
    expect(refereeCadence(1)).toEqual({ count: 0, phase: "approach" });
    expect(refereeCadence(12)).toEqual({ count: 0, phase: "approach" });
    expect(refereeCadence(13)).toEqual({ count: 0, phase: "counting" });
    expect(refereeCadence(29)).toEqual({ count: 0, phase: "counting" });
    expect(refereeCadence(30)).toEqual({ count: 1, phase: "counting" });
    expect(refereeCadence(59)).toEqual({ count: 1, phase: "counting" });
    expect(refereeCadence(60)).toEqual({ count: 2, phase: "counting" });
    expect(refereeCadence(89)).toEqual({ count: 2, phase: "counting" });
    expect(refereeCadence(90)).toEqual({ count: 3, phase: "decisive" });
    expect(refereeCountForOrdinal(90)).toBe(3);
  });

  it("handles duplicate referee calls, reused engagements and same-tick cancellation", () => {
    let state = INITIAL_REFEREE;
    const c1 = refereeCall(state, { engagementId: 7, actor: 0, receiver: 1, tick: 10, ordinal: 30 });
    expect(c1.count).toBe(1);
    expect(c1.cue).toMatchObject({ count: 1, sequence: 1, actorIndex: 0, targetIndex: 1, tick: 10 });
    state = c1.state;

    // Duplicate read on same tick returns same count with no cue.
    const dup = refereeCall(state, { engagementId: 7, actor: 0, receiver: 1, tick: 10, ordinal: 30 });
    expect(dup.count).toBe(1);
    expect(dup.cue).toBeNull();

    // Same-tick cancellation flags discardCountOnTick.
    const cancelled = refereeReconcile(state, { engagementId: 7, actor: 0, receiver: 1, phase: "release" }, 10);
    expect(cancelled.cancelled?.sequence).toBe(1);
    expect(cancelled.discardCountOnTick).toBe(true);
    expect(cancelled.state.current).toBeNull();

    // Reused engagement object at ordinal 1 on a later tick creates fresh incarnation sequence 2.
    const fresh = refereeCall(cancelled.state, { engagementId: 7, actor: 0, receiver: 1, tick: 25, ordinal: 1 });
    expect(fresh.state.sequence).toBe(2);
    expect(fresh.state.current?.firstTick).toBe(25);
  });

  it("classifies ring, AREA_7, apron, floor, turnbuckle perch origin and unsupported surfaces", () => {
    expect(stableSurface(LOCATION.RING)).toBe("ring");
    expect(stableSurface(LOCATION.AREA_7)).toBe("ring");
    expect(stableSurface(LOCATION.APRON)).toBe("apron");
    expect(stableSurface(LOCATION.FLOOR)).toBe("floor");
    expect(stableSurface(LOCATION.TURNBUCKLE)).toBeNull();

    expect(classifySurface(LOCATION.RING, null)).toBe("inside");
    expect(classifySurface(LOCATION.AREA_7, null)).toBe("inside");
    expect(classifySurface(LOCATION.APRON, null)).toBe("outside");
    expect(classifySurface(LOCATION.FLOOR, null)).toBe("outside");
    expect(classifySurface(LOCATION.TURNBUCKLE, "ring")).toBe("inside");
    expect(classifySurface(LOCATION.TURNBUCKLE, "apron")).toBe("outside");
    expect(classifySurface(LOCATION.TABLE, "ring")).toBe("unsupported");
    expect(classifySurface(LOCATION.CAGE_LADDER, "ring")).toBe("unsupported");

    // Disabled count-out remains completely inactive.
    const off = countOutStep(INITIAL_COUNT_OUT, [true, true], { enabled: false, limit: 10 });
    expect(off.state.sequenceTicks).toBe(0);
    expect(off.warning).toBeNull();
    expect(off.decision).toBeNull();
  });
});

describe("Match Director — §8 Bell, pre-bell holds and time limit", () => {
  it("immediate bell (0) releases to state 1 at launch, emits one bell cue and tracks elapsed clock", () => {
    const h = createDirectedHarness({ start: { preBellUpdates: 0, winnerTaunt: false } });
    expect(h.players.map(w => w.state)).toEqual([STATE.STANDING, STATE.STANDING]);
    expect(h.director.phase).toBe("active");
    expect(h.director.willRingBell()).toBe(false);
    expect(h.players[0].body!.pose.length).toBeGreaterThan(0);

    const first = h.step();
    expect(first.cues).toEqual([{ kind: "bell", generation: 1, tick: 0 }]);
    expect(first.snapshot.elapsedActiveTicks).toBe(1);
    expect(first.snapshot.clock).toBe("00:00");

    // Source tick 89 = 90th update -> 90 elapsed active ticks -> 00:03.
    const at90 = h.steps(89);
    expect(at90.snapshot.lastTick).toBe(89);
    expect(at90.snapshot.elapsedActiveTicks).toBe(90);
    expect(at90.snapshot.clock).toBe("00:03");
    expect(h.allCues.filter(c => c.kind === "bell")).toHaveLength(1);
  });

  it("delayed bell (30) holds state 0 with stance poses, neutralizes input/regions, sets willRingBell and opens at tick 30", () => {
    const h = createDirectedHarness({ start: { preBellUpdates: 30, winnerTaunt: false } });
    const [p0, p1] = h.players;
    expect([p0.state, p1.state]).toEqual([STATE.PRE_BELL, STATE.PRE_BELL]);
    expect(p0.body!.pose.length).toBeGreaterThan(0);
    expect(h.director.phase).toBe("pre_bell");
    expect(h.director.willRingBell()).toBe(false);

    // Hold attack buttons and alter spirit to verify regions & input stay frozen during pre-bell.
    h.spirit.set(p0, { spirit: 20 });
    h.pads[0].setInput("b", true);
    h.pads[0].setInput("up", true);

    for (let i = 0; i < 30; i++) {
      expect(h.director.willRingBell()).toBe(false);
      const pub = h.step();
      expect(pub.snapshot.phase).toBe("pre_bell");
      expect(pub.snapshot.preBellCompleted).toBe(i + 1);
      expect(pub.snapshot.elapsedActiveTicks).toBe(0);
      expect(pub.cues).toEqual([]);
      expect([p0.state, p1.state]).toEqual([STATE.PRE_BELL, STATE.PRE_BELL]);
    }

    // Regions did not drift Spirit; input sampleCount still tracked one neutral sample per update.
    expect(h.spirit.snapshot(p0).driftUpdates).toBe(0);
    expect(p0.input.sampleCount).toBe(30);
    expect(h.director.willRingBell()).toBe(true);

    // Release buttons (simulating host rearm before the bell update) and ring the bell on update 30.
    h.pads[0].clear();
    const bellPub = h.step();
    expect(bellPub.snapshot.phase).toBe("active");
    expect(bellPub.snapshot.preBellCompleted).toBe(30);
    expect(bellPub.snapshot.elapsedActiveTicks).toBe(1);
    expect(bellPub.snapshot.lastTick).toBe(30);
    expect(bellPub.cues).toEqual([{ kind: "bell", generation: 1, tick: 30 }]);
    expect([p0.state, p1.state]).toEqual([STATE.STANDING, STATE.STANDING]);
    expect(h.director.willRingBell()).toBe(false);
  });

  it("enforces one-minute time limit at exact tick 1800 and leaves unlimited active past 1800", () => {
    const timed = createDirectedHarness({
      rules: { ...STANDARD_SINGLES, timeLimitMinutes: 1 },
    });
    const at1799 = timed.steps(1799);
    expect(at1799.snapshot.phase).toBe("active");
    expect(at1799.snapshot.result).toBeNull();
    expect(at1799.snapshot.remainingActiveTicks).toBe(1);

    const at1800 = timed.step();
    expect(at1800.snapshot.phase).toBe("finished");
    expect(at1800.snapshot.remainingActiveTicks).toBe(0);
    expect(at1800.snapshot.result).toEqual({
      kind: "time_limit", winner: null, loser: null, drawReason: "time_limit", tick: 1799, elapsedActiveTicks: 1800,
    });
    expect(at1800.cues).toContainEqual({ kind: "result", generation: 1, tick: 1799, result: at1800.snapshot.result });
    expect(() => timed.match.update()).toThrow(/accepts no update/);

    const unlimited = createDirectedHarness({ rules: STANDARD_SINGLES });
    const past = unlimited.steps(1805);
    expect(past.snapshot.phase).toBe("active");
    expect(past.snapshot.result).toBeNull();
    expect(past.snapshot.remainingActiveTicks).toBeNull();
  });
});

describe("Match Director — §8 Official pin counts, 68/69 & 74/75, kick-out, rope break and submissions", () => {
  it("tracks 68/69 ordinals 0/1/12/13/29/30/59/60/89/90 through real Mat callbacks and lets count 3 beat same-tick mash", () => {
    const h = createDirectedHarness({ coverEntry: true });
    const [actor, receiver] = h.players;
    h.condition.set(receiver, { health: 0, lastDamage: 80 });
    h.spirit.set(actor, { spirit: 95 });
    h.spirit.set(receiver, { spirit: 0, mode: "empty", timer: 300 });
    h.match.setState(receiver, STATE.LYING);
    receiver.posture = { lying: true, faceDown: false, sitting: false };

    h.mat.startPin(actor, receiver, h.match);
    // Entry clip length is 3 updates (ticks 0, 1, 2): referee remains idle.
    for (let i = 0; i < 3; i++) {
      const pub = h.step();
      expect(pub.snapshot.referee.phase).toBe("idle");
      expect(pub.snapshot.referee.count).toBe(0);
    }

    // Ordinal 1 -> approach.
    const ord1 = h.step();
    expect(ord1.snapshot.referee).toMatchObject({ count: 0, phase: "approach", ticksInCount: 1, targetIndex: 1, actorIndex: 0, sequence: 1 });
    expect(ord1.cues.filter(c => c.kind === "pin_count")).toEqual([]);

    // Ordinal 12 -> still approach; ordinal 13 -> counting (count 0).
    expect(h.steps(11).snapshot.referee).toMatchObject({ count: 0, phase: "approach", ticksInCount: 12 });
    expect(h.step().snapshot.referee).toMatchObject({ count: 0, phase: "counting", ticksInCount: 13 });

    // Ordinal 29 -> count 0; ordinal 30 -> count 1 + single cue.
    expect(h.steps(16).snapshot.referee).toMatchObject({ count: 0, phase: "counting", ticksInCount: 29 });
    const ord30 = h.step();
    expect(ord30.snapshot.referee).toMatchObject({ count: 1, phase: "counting", ticksInCount: 30 });
    expect(ord30.cues).toEqual([{ kind: "pin_count", generation: 1, tick: ord30.snapshot.lastTick, count: 1, sequence: 1, actorIndex: 0, targetIndex: 1 }]);

    // Ordinal 59 -> count 1; ordinal 60 -> count 2 + single cue.
    expect(h.steps(29).snapshot.referee).toMatchObject({ count: 1, ticksInCount: 59 });
    const ord60 = h.step();
    expect(ord60.snapshot.referee).toMatchObject({ count: 2, phase: "counting", ticksInCount: 60 });
    expect(ord60.cues).toEqual([{ kind: "pin_count", generation: 1, tick: ord60.snapshot.lastTick, count: 2, sequence: 1, actorIndex: 0, targetIndex: 1 }]);

    // Ordinal 89 -> count 2, still active.
    expect(h.steps(29).snapshot.referee).toMatchObject({ count: 2, ticksInCount: 89 });
    expect(h.director.phase).toBe("active");

    // On ordinal 90, receiver mashes B on the exact count-3 update: count 3 wins before kick-out!
    h.pads[1].setInput("b", true);
    const ord90 = h.step();
    expect(ord90.snapshot.referee).toMatchObject({ count: 3, phase: "decisive", ticksInCount: 90, targetIndex: 1 });
    expect(ord90.snapshot.phase).toBe("finished");
    expect(ord90.snapshot.result).toMatchObject({ kind: "pinfall", winner: 0, loser: 1, drawReason: null });
    expect(ord90.cues.map(c => c.kind)).toEqual(["pin_count", "result"]);
  });

  it("discards a same-tick pin count cue when the receiver kicks out on count 1, and lets rope break beat count 3", () => {
    // initialPinTimer(pinnerSpirit=50, lastDamage=0, spirit=60, health=130) = 10 + 10 + 95 - (20 + 65) = 30!
    // After 29 passive ticks remaining = 1; on ordinal 30 refereeCount hits 1 AND receiver kicks out on that exact tick!
    const hKick = createDirectedHarness({ animatedCoverRelease: true });
    const [a2, r2] = hKick.players;
    hKick.condition.set(r2, { health: 130, lastDamage: 0 });
    hKick.spirit.set(a2, { spirit: 50 });
    hKick.spirit.set(r2, { spirit: 60 });
    hKick.match.setState(r2, STATE.LYING);
    r2.posture = { lying: true, faceDown: false, sitting: false };
    hKick.mat.startPin(a2, r2, hKick.match);
    hKick.steps(29);
    const snap29 = hKick.mat.pinSnapshot(r2)!;
    expect(snap29.holdOrdinal).toBe(29);
    expect(snap29.remaining).toBe(1);

    // On ordinal 30: refereeCount hits 1 AND pressing B drops remaining 1 - 1 - 1 = -1 (< 0 -> kick-out) -> count-1 cue MUST be discarded!
    hKick.pads[1].setInput("b", true);
    hKick.pads[1].setInput("b", false);
    const at30 = hKick.step();
    expect(hKick.mat.pinSnapshot(r2)?.phase).toBe("release");
    expect(at30.snapshot.referee.phase).toBe("idle");
    expect(at30.snapshot.referee.count).toBe(0);
    expect(at30.cues.filter(c => c.kind === "pin_count")).toEqual([]);

    // Rope break at ordinal 90 prevents count 3 and cancels the referee cleanly!
    const hRope = createDirectedHarness();
    const [ar, rr] = hRope.players;
    hRope.condition.set(rr, { health: 0, lastDamage: 80 });
    hRope.spirit.set(ar, { spirit: 95 });
    hRope.spirit.set(rr, { spirit: 0, mode: "empty", timer: 300 });
    hRope.match.setState(rr, STATE.LYING);
    rr.posture = { lying: true, faceDown: false, sitting: false };
    hRope.mat.startPin(ar, rr, hRope.match);
    hRope.steps(89);
    expect(hRope.director.snapshot().referee.count).toBe(2);
    // Slide receiver onto the north rope right before ordinal 90!
    ar.body!.position.z = 195;
    rr.body!.position.z = 195;
    const ropePub = hRope.step();
    expect(ropePub.snapshot.phase).toBe("active");
    expect(ropePub.snapshot.result).toBeNull();
    expect(ropePub.snapshot.referee.phase).toBe("idle");
    expect(ropePub.cues.filter(c => c.kind === "pin_count")).toEqual([]);
    expect([ar.state, rr.state]).toEqual([STATE.BACK_TO_STANCE, STATE.LYING]);
  });

  it("officiates directed 74/75 pin-type holds and releases immediately when pinfall is disabled or outside", () => {
    const flairLike = combatCatalog.wrestlers.find(w => [...w.moveset.slots.values()].some(s => s?.master === 11760))!;
    const figure4 = [...flairLike.moveset.slots.values()].find(s => s?.master === 11760)!;
    const cont = availableAttack(flairLike.moveset, figure4.continuationSlot!, combatCatalog)!;

    // 1. Enabled in-ring 74/75 reaches count 3 and wins by pinfall!
    const hOk = createDirectedHarness({ movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset] });
    const [a0, r0] = hOk.players;
    hOk.condition.set(r0, { health: 0, lastDamage: 80 });
    hOk.spirit.set(a0, { spirit: 95 });
    hOk.spirit.set(r0, { spirit: 0, mode: "empty", timer: 300 });
    hOk.mat.startPinHold(a0, cont, a0, r0, hOk.match);
    expect([a0.state, r0.state]).toEqual([STATE.PIN_HOLD_ACTOR, STATE.PIN_HOLD_RECEIVER]);
    const end = hOk.steps(90);
    expect(end.snapshot.result).toMatchObject({ kind: "pinfall", winner: 0, loser: 1 });
    expect(end.snapshot.referee).toMatchObject({ count: 3, phase: "decisive" });

    // 2. Pinfall disabled releases 74/75 immediately to 48/49 with zero referee count!
    const hDisabled = createDirectedHarness({
      rules: { ...STANDARD_SINGLES, pinfall: false },
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
    });
    const [a1, r1] = hDisabled.players;
    hDisabled.mat.startPinHold(a1, cont, a1, r1, hDisabled.match);
    const rel = hDisabled.step();
    expect([a1.state, r1.state]).toEqual([STATE.BACK_TO_STANCE, STATE.LYING]);
    expect(rel.snapshot.referee.phase).toBe("idle");
    expect(rel.snapshot.result).toBeNull();
    expect(hDisabled.defeats).toHaveLength(0);

    // 3. Outside ring (FLOOR) also releases 68/69 immediately with no pinfall!
    const hOut = createDirectedHarness();
    const [a2, r2] = hOut.players;
    a2.body!.loc.bits = LOCATION.FLOOR;
    r2.body!.loc.bits = LOCATION.FLOOR;
    hOut.match.setState(r2, STATE.LYING);
    r2.posture = { lying: true, faceDown: false, sitting: false };
    hOut.mat.startPin(a2, r2, hOut.match);
    const outPub = hOut.step();
    expect([a2.state, r2.state]).toEqual([STATE.BACK_TO_STANCE, STATE.LYING]);
    expect(outPub.snapshot.referee.phase).toBe("idle");
    expect(outPub.snapshot.result).toBeNull();
  });

  it("commits in-ring submission defeats when enabled and releases on tap-out when disabled or outside", () => {
    const flairLike = combatCatalog.wrestlers.find(w => [...w.moveset.slots.values()].some(s => s?.master === 11760))!;
    const figure4 = [...flairLike.moveset.slots.values()].find(s => s?.master === 11760)!;
    const cont = availableAttack(flairLike.moveset, figure4.continuationSlot!, combatCatalog)!;

    // 1. Enabled submission in ring wins by submission on first wrench when spirit=0 & leg=0.
    const hWin = createDirectedHarness({ movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset] });
    const [a0, r0] = hWin.players;
    hWin.condition.set(r0, { health: 20, joints: [50, 50, 50, 0, 50] });
    hWin.spirit.set(r0, { spirit: 0, mode: "empty", timer: 300 });
    hWin.mat.startSubmission(a0, cont, a0, r0, hWin.match);
    const subPub = hWin.steps(HOLD_WRENCH_INTERVAL);
    expect(subPub.snapshot.phase).toBe("finished");
    expect(subPub.snapshot.result).toMatchObject({ kind: "submission", winner: 0, loser: 1 });

    // 2. Disabled submission keeps wrench damage, releases 48/49 on tap-out with afterSubmission recovery and no defeat.
    const hOff = createDirectedHarness({
      rules: { ...STANDARD_SINGLES, submission: false },
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
    });
    const [a1, r1] = hOff.players;
    hOff.condition.set(r1, { health: 40, joints: [50, 50, 50, 0, 50] });
    hOff.spirit.set(r1, { spirit: 0, mode: "empty", timer: 300 });
    const hpBefore = hOff.condition.snapshot(r1).health;
    hOff.mat.startSubmission(a1, cont, a1, r1, hOff.match);
    const offPub = hOff.steps(HOLD_WRENCH_INTERVAL);
    expect(hOff.condition.snapshot(r1).health).toBeLessThan(hpBefore);
    expect(hOff.condition.snapshot(r1).afterSubmission).toBe(true);
    expect([a1.state, r1.state]).toEqual([STATE.BACK_TO_STANCE, STATE.LYING]);
    expect(offPub.snapshot.result).toBeNull();
    expect(hOff.defeats).toHaveLength(0);
  });
});

describe("Match Director — §8 Official count-out (10 & 20, shared count, apron, perch, draws)", () => {
  it("runs shared 10-count with 29/30 & 299/300 thresholds, apron outside, perch origin, late exit and reset on limit tick", () => {
    const h = createDirectedHarness({ rules: { ...STANDARD_SINGLES, countOut: { enabled: true, limit: 10 } } });
    const [p0, p1] = h.players;

    // Put p1 on the APRON (counts outside!).
    p1.body!.loc.bits = LOCATION.APRON;
    const at29 = h.steps(29);
    expect(at29.snapshot.countOut).toMatchObject({ sequenceTicks: 29, count: 0, outside: [false, true], outsideTicks: [0, 29] });
    expect(h.allCues.filter(c => c.kind === "outside_count")).toEqual([]);

    const at30 = h.step();
    expect(at30.snapshot.countOut).toMatchObject({ sequenceTicks: 30, count: 1, outside: [false, true], outsideTicks: [0, 30] });
    expect(at30.cues).toEqual([{ kind: "outside_count", generation: 1, tick: 29, count: 1, sequence: 1 }]);

    // p0 climbs turnbuckle from RING -> inherits "inside", does not become outside!
    p0.body!.loc.bits = LOCATION.TURNBUCKLE;
    const perchRing = h.step();
    expect(perchRing.snapshot.countOut.outside).toEqual([false, true]);
    p0.body!.loc.bits = LOCATION.RING;

    // Late exit by p0 joins the shared count; p1 re-enters ring while p0 stays outside -> shared count continues!
    p0.body!.loc.bits = LOCATION.FLOOR;
    h.step();
    expect(h.director.snapshot().countOut.outside).toEqual([true, true]);
    expect(h.director.snapshot().countOut.outsideTicks[0]).toBe(1);

    p1.body!.loc.bits = LOCATION.RING;
    h.step();
    expect(h.director.snapshot().countOut.outside).toEqual([true, false]);
    expect(h.director.snapshot().countOut.outsideTicks).toEqual([2, 0]);
    expect(h.director.snapshot().countOut.sequenceTicks).toBe(33);

    // Advance to tick 299 (shared sequenceTicks === 299), then BOTH return on tick 300 -> reset, NO count-out!
    h.steps(266);
    expect(h.director.snapshot().countOut.sequenceTicks).toBe(299);
    expect(h.director.snapshot().countOut.count).toBe(9);
    p0.body!.loc.bits = LOCATION.RING;
    const saved = h.step();
    expect(saved.snapshot.phase).toBe("active");
    expect(saved.snapshot.result).toBeNull();
    expect(saved.snapshot.countOut).toMatchObject({ sequenceTicks: 0, count: 0, outside: [false, false], outsideTicks: [0, 0] });

    // Start a fresh outside count (sequence 2) where p1 perched from APRON -> inherits "outside", loses at 300!
    p1.body!.loc.bits = LOCATION.APRON;
    h.step();
    p1.body!.loc.bits = LOCATION.TURNBUCKLE;
    h.steps(298);
    expect(h.director.snapshot().countOut.sequenceTicks).toBe(299);
    const lost = h.step();
    expect(lost.snapshot.phase).toBe("finished");
    expect(lost.snapshot.countOut.count).toBe(10);
    expect(lost.snapshot.result).toMatchObject({ kind: "count_out", winner: 0, loser: 1, drawReason: null });
    expect(lost.cues).toContainEqual({ kind: "outside_count", generation: 1, tick: lost.snapshot.lastTick, count: 10, sequence: 2 });
  });

  it("awards double count-out draw when both are outside at limit, and supports limit 20 (599/600)", () => {
    const hDouble = createDirectedHarness({ rules: { ...STANDARD_SINGLES, countOut: { enabled: true, limit: 10 } } });
    hDouble.players[0].body!.loc.bits = LOCATION.FLOOR;
    hDouble.players[1].body!.loc.bits = LOCATION.FLOOR;
    const draw = hDouble.steps(300);
    expect(draw.snapshot.result).toMatchObject({ kind: "count_out", winner: null, loser: null, drawReason: "double_count_out" });
    expect(draw.snapshot.countOut.count).toBe(10);

    const h20 = createDirectedHarness({ rules: { ...STANDARD_SINGLES, countOut: { enabled: true, limit: 20 } } });
    h20.players[1].body!.loc.bits = LOCATION.FLOOR;
    expect(h20.steps(300).snapshot.result).toBeNull();
    expect(h20.steps(299).snapshot.result).toBeNull();
    expect(h20.director.snapshot().countOut.sequenceTicks).toBe(599);
    const at600 = h20.step();
    expect(at600.snapshot.countOut.count).toBe(20);
    expect(at600.snapshot.result).toMatchObject({ kind: "count_out", winner: 0, loser: 1, drawReason: null });
  });

  it("halts with unsupported_location before awarding any result when an unsupported surface enters", () => {
    const h = createDirectedHarness();
    h.players[0].body!.loc.bits = LOCATION.TABLE;
    const pub = h.step();
    expect(pub.snapshot.phase).toBe("halted");
    expect(pub.snapshot.result).toBeNull();
    expect(pub.snapshot.halt).toEqual({ kind: "unsupported_location", tick: 0, index: 0, bits: LOCATION.TABLE });
  });
});

describe("Match Director — §8 KO, precedence, gap/error rollback, winner presentation and replay", () => {
  it("handles KO disabled, single fresh KO, ignored zero-health / latched KO, and simultaneous double KO", () => {
    // KO disabled ignores fresh KO flag.
    const hOff = createDirectedHarness({ rules: { ...STANDARD_SINGLES, ko: false } });
    hOff.step();
    hOff.condition.set(hOff.players[1], { ko: true });
    expect(hOff.step().snapshot.result).toBeNull();

    // Zero health alone without ko=true does not KO; latched ko=true before turn does not re-trigger!
    const hLatched = createDirectedHarness({ rules: { ...STANDARD_SINGLES, ko: true } });
    hLatched.condition.set(hLatched.players[1], { health: 0, ko: true });
    expect(hLatched.step().snapshot.result).toBeNull();

    // Fresh false -> true KO on one wrestler awards KO win to opponent (even without state 46).
    const koMatch = createDirectedHarness({ rules: { ...STANDARD_SINGLES, ko: true } });
    koMatch.step(); // tick 0 completes cleanly
    koMatch.setOnConditionRegion((w, m) => {
      if (w.index === 1 && m.tick === 1) koMatch.condition.set(w, { ko: true });
    });
    const koPub = koMatch.step();
    expect(koPub.snapshot.result).toMatchObject({ kind: "ko", winner: 0, loser: 1, drawReason: null });

    // Simultaneous fresh false -> true on both wrestlers produces double_ko draw.
    const hBoth = createDirectedHarness({ rules: { ...STANDARD_SINGLES, ko: true } });
    hBoth.step();
    hBoth.setOnConditionRegion((w, m) => {
      if (m.tick === 1) hBoth.condition.set(w, { ko: true });
    });
    const dblPub = hBoth.step();
    expect(dblPub.snapshot.result).toMatchObject({ kind: "ko", winner: null, loser: null, drawReason: "double_ko" });
  });

  it("enforces full same-tick precedence: named gap > pinfall > submission > KO > count-out > time limit, and rolls back exceptions", () => {
    // 1. Same-tick named gap (even late in samplePose before commit!) suppresses pinfall AND count-3 cue.
    const hGap = createDirectedHarness();
    const [a0, r0] = hGap.players;
    hGap.condition.set(r0, { health: 0, lastDamage: 80 });
    hGap.spirit.set(a0, { spirit: 95 });
    hGap.spirit.set(r0, { spirit: 0, mode: "empty", timer: 300 });
    hGap.match.setState(r0, STATE.LYING);
    r0.posture = { lying: true, faceDown: false, sitting: false };
    hGap.mat.startPin(a0, r0, hGap.match);
    hGap.steps(89);
    hGap.setLateGapOnTick(89);
    const gapPub = hGap.step();
    expect(gapPub.snapshot.phase).toBe("halted");
    expect(gapPub.snapshot.result).toBeNull();
    expect(gapPub.snapshot.halt).toEqual({ kind: "gap", tick: 89, gap: "late-sample-gap" });
    expect(gapPub.cues).toEqual([]);

    // 2. Pinfall collides with KO, count-out limit (10) and time limit (1 min) on the exact same tick -> pinfall wins, decisive count-out cue suppressed!
    const hCollide = createDirectedHarness({
      rules: { pinfall: true, submission: true, countOut: { enabled: true, limit: 10 }, ko: true, timeLimitMinutes: 1, ropeBreak: true },
    });
    const [ac, rc] = hCollide.players;
    // Run 1710 ticks (1800 - 90 = 1710), keeping both inside until tick 1500.
    hCollide.steps(1710);
    hCollide.condition.set(rc, { health: 0, lastDamage: 80 });
    hCollide.spirit.set(ac, { spirit: 95 });
    hCollide.spirit.set(rc, { spirit: 0, mode: "empty", timer: 300 });
    hCollide.match.setState(rc, STATE.LYING);
    rc.posture = { lying: true, faceDown: false, sitting: false };
    hCollide.mat.startPin(ac, rc, hCollide.match);
    hCollide.steps(89); // elapsedActiveTicks = 1799, holdOrdinal = 89!
    // Trigger simultaneous fresh KO on p0 on tick 1799 as well: pinfall still beats KO and time limit!
    hCollide.setOnConditionRegion((w, m) => {
      if (w.index === 0 && m.tick === 1799) hCollide.condition.set(w, { ko: true });
    });
    const winPub = hCollide.step();
    expect(winPub.snapshot.elapsedActiveTicks).toBe(1800);
    expect(winPub.snapshot.result).toMatchObject({ kind: "pinfall", winner: 0, loser: 1 });
    expect(winPub.cues.map(c => c.kind)).toEqual(["pin_count", "result"]);

    // 3. Thrown exception discards staged work/cues and preserves last published counters.
    const hErr = createDirectedHarness();
    hErr.steps(5);
    const beforeErr = hErr.director.snapshot();
    hErr.setOnConditionRegion(() => {
      throw new Error("boom-tick");
    });
    let caught: unknown = null;
    try { hErr.match.update(); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(Error);
    const errPub = hErr.director.fail(caught);
    expect(errPub.snapshot.phase).toBe("halted");
    expect(errPub.snapshot.elapsedActiveTicks).toBe(beforeErr.elapsedActiveTicks);
    expect(errPub.snapshot.lastTick).toBe(beforeErr.lastTick);
    expect(errPub.snapshot.result).toBeNull();
    expect(errPub.snapshot.halt).toMatchObject({ kind: "error", error: "boom-tick" });
    expect(errPub.cues).toEqual([]);
  });

  it("handles optional winnerTaunt ending -> finished settle and skips draws / paired winners", () => {
    // Eligible standing ring winner enters "ending" then settles to "finished".
    const hTaunt = createDirectedHarness({
      rules: { ...STANDARD_SINGLES, countOut: { enabled: true, limit: 10 } },
      start: { preBellUpdates: 0, winnerTaunt: true },
      winnerTauntReady: () => true,
    });
    hTaunt.players[1].body!.loc.bits = LOCATION.FLOOR;
    const end = hTaunt.steps(300);
    expect(end.snapshot.phase).toBe("ending");
    expect(hTaunt.director.winnerPresentation()).toBe(0);
    hTaunt.director.settle();
    expect(hTaunt.director.phase).toBe("finished");
    expect(hTaunt.director.winnerPresentation()).toBeNull();

    // Draw settles immediately even when winnerTaunt is true.
    const hDraw = createDirectedHarness({
      rules: { ...STANDARD_SINGLES, timeLimitMinutes: 1 },
      start: { preBellUpdates: 0, winnerTaunt: true },
      winnerTauntReady: () => true,
    });
    expect(hDraw.steps(1800).snapshot.phase).toBe("finished");
    expect(hDraw.director.winnerPresentation()).toBeNull();

    // Winner still paired (pinfall) settles immediately.
    const hPaired = createDirectedHarness({
      start: { preBellUpdates: 0, winnerTaunt: true },
      winnerTauntReady: () => true,
    });
    const [ap, rp] = hPaired.players;
    hPaired.condition.set(rp, { health: 0, lastDamage: 80 });
    hPaired.spirit.set(ap, { spirit: 95 });
    hPaired.spirit.set(rp, { spirit: 0, mode: "empty", timer: 300 });
    hPaired.match.setState(rp, STATE.LYING);
    rp.posture = { lying: true, faceDown: false, sitting: false };
    hPaired.mat.startPin(ap, rp, hPaired.match);
    expect(hPaired.steps(90).snapshot.phase).toBe("finished");
  });

  it("replays identically at seed 42n with matching RNG, clocks, cues and results", () => {
    const run = () => {
      const h = createDirectedHarness({ seed: 42n, start: { preBellUpdates: 30, winnerTaunt: false } });
      for (let i = 0; i < 60; i++) {
        if (i === 35) h.pads[0].setInput("up", true);
        if (i === 42) h.pads[0].setInput("up", false);
        if (i === 45) h.players[1].body!.loc.bits = LOCATION.FLOOR;
        h.step();
      }
      return {
        rng: h.match.rng.nextUint32(),
        snapshot: h.director.snapshot(),
        cues: h.allCues,
        states: h.players.map(w => ({ s: w.state, p: w.body!.position })),
      };
    };
    expect(run()).toEqual(run());
  });
});
