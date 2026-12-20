/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/mat.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { combatCatalog } from "../../src/data/combat/catalog";
import { DIVE_OUTCOMES } from "../../src/data/combat/diveOutcomes";
import { divePinPlayback, matReleasePlayback } from "../../src/data/combat/matPlayback";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import { loadStrikeClips } from "../../src/data/combat/strikeClips";
import type { StrikeClipLibrary } from "../../src/data/combat/strikeClips";
import type { MoveRecord, Profile, ResolvedMoveset } from "../../src/data/combat/types";
import { VirtualPad } from "../../src/game/VirtualController";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";
import { availableAttack } from "../../src/game/combat/attackSelection";
import type { AttackCatalog, AttackMove } from "../../src/game/combat/attackSelection";
import { CombatTimers } from "../../src/game/combat/combatTimers";
import { CombatCondition } from "../../src/game/combat/condition";
import { angleDifference, distance, rotate } from "../../src/game/combat/geometry";
import { Grapples } from "../../src/game/combat/grapples";
import { lockupPick } from "../../src/game/combat/grappleRules";
import { BUTTON } from "../../src/game/combat/input/buttons";
import { LOCATION } from "../../src/game/combat/location";
import { Locomotion } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { anchoredActorTransform, directedReleasePlayback, Mat } from "../../src/game/combat/mat";
import type {
  GroundDragPlan,
  GroundGrappleSetup,
  MatDefeat,
  MatReleasePlan,
  MatReleaseReason,
  PinCoverPlan,
  RolloverPlan,
} from "../../src/game/combat/mat";
import {
  canRopeBreakPin,
  canRopeBreakSubmission,
  chooseGroundGrapple,
  groundGrappleBaseSlot,
  groundGrappleSpecialSlot,
  HOLD_WRENCH_INTERVAL,
  initialPinTimer,
  initialSubmissionEscapeTimer,
  pinLastDamageTerm,
  pinMashBonus,
  shouldTapOut,
  stepPinTimer,
  stepSubmissionTimer,
} from "../../src/game/combat/matRules";
import type { PinTimerState, RefereeCount, SubmissionTimerState } from "../../src/game/combat/matRules";
import { moveEnding } from "../../src/game/combat/moveEndings";
import { Recovery } from "../../src/game/combat/recovery";
import { Reversals } from "../../src/game/combat/reversals";
import { CombatSpirit } from "../../src/game/combat/spirit";
import { StrikeCombat } from "../../src/game/combat/strikeCombat";
import { STATE } from "../../src/game/combat/types";
import type { Vec2 } from "../../src/game/combat/geometry";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import { StrikePreview } from "../../src/ui/combat/strikePreview";
import { bytes } from "./matchDevHarness";

function makeProfile(base: Profile, overrides: Partial<Record<number, number>> = {}): Profile {
  const parameters = [...base.parameters];
  for (let i = 10; i <= 19; i++) parameters[i] = 3;
  parameters[2] = 0; // disable random bleed unless requested
  parameters[3] = 4;
  parameters[4] = 2;
  parameters[5] = 1;
  parameters[22] = 1;
  for (const [k, v] of Object.entries(overrides)) {
    if (v !== undefined) parameters[Number(k)] = v;
  }
  return { ...base, parameters: Object.freeze(parameters) };
}

interface HarnessOptions {
  readonly profiles?: readonly [Profile, Profile];
  readonly movesets?: readonly [ResolvedMoveset, ResolvedMoveset];
  readonly catalog?: AttackCatalog;
  readonly ropeBreakEnabled?: () => boolean;
  readonly pinAllowed?: (actor: Wrestler, receiver: Wrestler, match: Match) => boolean;
  readonly submissionAllowed?: (actor: Wrestler, receiver: Wrestler, match: Match) => boolean;
  readonly directedRelease?: boolean;
  readonly customClips?: ReadonlyMap<number, AnimationClip>;
  readonly floorWalls?: readonly {
    readonly id: number; readonly side: number; readonly location: number; readonly collision: "fixture";
    readonly a: Vec2; readonly b: Vec2; readonly normal: Vec2;
    readonly yMin: number; readonly yMax: number; readonly type: number; readonly flags: number;
  }[];
}

function createHarness(options: HarnessOptions = {}) {
  const catalog = options.catalog ?? combatCatalog;
  const clipLengths = new Map<number, number>();
  const clips: ClipLibrary = {
    get(file: number): AnimationClip {
      const custom = options.customClips?.get(file);
      if (custom) return custom;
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
          { x: 0, y: 20, z: 0 }, // 0: pelvis
          { x: 0, y: 20, z: 10 },
          { x: 0, y: 20, z: 25 },
          { x: 0, y: 20, z: 35 },
          { x: 0, y: 20, z: 45 }, // 4: head (+z in local space)
          { x: -10, y: 20, z: -20 },
          { x: -10, y: 20, z: -10 },
          { x: -10, y: 20, z: -45 }, // 7: left foot (-z in local space)
          ...Array.from({ length: 6 }, () => ({ x: 0, y: 20, z: 0 })),
          { x: 10, y: 20, z: -45 }, // 14: right foot (-z in local space)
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
  const regions = Object.freeze({
    spirit: spirit.region,
    condition: condition.region,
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

  let refCount: RefereeCount | null = 0;
  let pinCover: PinCoverPlan | null = {
    actor: { file: 11737, loop: true, rootMotion: false },
    receiver: { file: 11738, loop: true, rootMotion: false },
    placement: { translation: { x: 0, y: 0, z: 0 }, yaw: 0 },
  };
  let releasePlan: ((reason: MatReleaseReason) => MatReleasePlan | null) = reason => ({
    kind: "immediate",
    actorState: 48,
    receiverState: reason === "kickOut" ? 48 : 49,
  });
  let crawlPlan: Vec2 | false | null = false;
  let groundSetupPlan: GroundGrappleSetup | null = {
    actor: { file: 11737, loop: false, rootMotion: false },
    receiver: { file: 11738, loop: false, rootMotion: false },
  };
  let dragPlan: GroundDragPlan | (() => void) | null = null;
  let rolloverPlan: RolloverPlan | null = null;
  const defeats: MatDefeat[] = [];
  const missingGaps: string[] = [];

  clipLengths.set(11737, 4);
  clipLengths.set(11738, 4);

  let mat!: Mat;
  let grapples!: Grapples;
  let reversals!: Reversals;

  const combat = new StrikeCombat({
    motion,
    clips,
    catalog,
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

  mat = new Mat({
    states: motion.states,
    clips,
    catalog,
    moves: combat.counters.moves,
    placement: () => ({ translation: { x: 0, y: 0, z: 0 }, yaw: 0 }),
    spirit,
    condition,
    walls: ringGeometry.walls,
    floorWalls: options.floorWalls ?? ringGeometry.ringside?.walls,
    ropeBreakEnabled: options.ropeBreakEnabled,
    pinAllowed: options.pinAllowed,
    submissionAllowed: options.submissionAllowed,
    refereeCount: () => refCount,
    pinPlayback: () => pinCover,
    releasePlayback: options.directedRelease
      ? directedReleasePlayback((pair, reason) => (pair.actor.state === STATE.PIN_HOLD_ACTOR ? null : releasePlan(reason)))
      : (_pair, reason) => releasePlan(reason),
    submissionCrawl: () => crawlPlan,
    groundSetup: () => groundSetupPlan,
    groundDrag: () => dragPlan,
    rollover: () => rolloverPlan,
    onDefeat: outcome => { defeats.push(outcome); },
    missing: (_w, gap) => { missingGaps.push(gap); },
    afterUpdate: (w, m) => { if (!mat.pending(w)) motion.physics(w, m); },
  });

  reversals = new Reversals({
    states: motion.states,
    clips,
    catalog,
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
    afterUpdate: (w, m) => { if (!reversals.pending(w)) motion.physics(w, m); },
  });

  grapples = new Grapples({
    states: motion.states,
    clips,
    catalog,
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
    pick: pair => lockupPick(pair, pair.actor.pad, spirit.isCompanion(pair.receiver)),
    grabResponse: (w, c, m) => reversals.grabResponse(w, c, m),
    checkReversal: (d, p, m) => reversals.checkLockupReversal(d, p, m),
    reversedMove: (p, c, m) => reversals.reversedMove(p, c, m),
    option: () => null,
    walkDelta: pair => motion.lockupWalkDelta(pair.actor, pair.receiver),
    outsideSlot: () => null,
    divertToStrike: (w, m) => { m.setState(w, 1); combat.strikes.requestStanding(w, m); },
    groundGrapple: (actor, target, m) => mat.requestGroundGrapple(actor, target, m),
    missing: (_w, gap) => { missingGaps.push(gap); },
    afterUpdate: (w, m) => { if (!grapples.pending(w)) motion.physics(w, m); },
  });

  const roster = combatCatalog.wrestlers;
  const profiles = options.profiles ?? [makeProfile(roster[0].profile), makeProfile(roster[1].profile)];
  const movesets = options.movesets ?? [roster[0].moveset, roster[1].moveset];
  const pads = [new VirtualPad(), new VirtualPad()];
  const match = new Match({ seed: 12345n, states: motion.states, animation: motion });
  const players = pads.map((source, index) =>
    match.addWrestler({
      source,
      state: STATE.STANDING,
      regions,
      profile: profiles[index],
      moveset: movesets[index],
      body: { position: { x: 0, y: 90, z: index === 0 ? 40 : 0 }, yaw: 0, speed: 2, movementStyle: 0 },
    }),
  );
  motion.initializeFocus(match);

  return {
    match,
    pads,
    players,
    spirit,
    condition,
    timers,
    recovery,
    combat,
    mat,
    grapples,
    clipLengths,
    defeats,
    missingGaps,
    setRefereeCount: (value: RefereeCount | null) => { refCount = value; },
    setPinCover: (value: PinCoverPlan | null) => { pinCover = value; },
    setReleasePlan: (fn: (reason: MatReleaseReason) => MatReleasePlan | null) => { releasePlan = fn; },
    setCrawlPlan: (value: Vec2 | false | null) => { crawlPlan = value; },
    setGroundSetup: (value: GroundGrappleSetup | null) => { groundSetupPlan = value; },
    setDragPlan: (value: GroundDragPlan | (() => void) | null) => { dragPlan = value; },
    setGroundDrag: (value: GroundDragPlan | (() => void) | null) => { dragPlan = value; },
    setRolloverPlan: (value: RolloverPlan | null) => { rolloverPlan = value; },
    ticks: (n: number) => { for (let i = 0; i < n; i++) match.update(); },
  };
}

describe("Milestone 8 — Pure pin kick-out formulas (MOVE-SYSTEM §9)", () => {
  it("maps lastDamage across all four T_last buckets", () => {
    expect(pinLastDamageTerm(0)).toBe(10);
    expect(pinLastDamageTerm(15)).toBe(10);
    expect(pinLastDamageTerm(16)).toBe(15);
    expect(pinLastDamageTerm(30)).toBe(15);
    expect(pinLastDamageTerm(31)).toBe(20);
    expect(pinLastDamageTerm(45)).toBe(20);
    expect(pinLastDamageTerm(46)).toBe(25);
    expect(pinLastDamageTerm(120)).toBe(25);
  });

  it("retains intermediate fractions, floors once, caps R>=90 at 87 when Spirit>=90, and clamps at 15", () => {
    // 53/5 (10.6) + 20 + 95 + 2*3 (6) - (40/3 (13.3333) + 101/2 (50.5)) + (22.5 - 15 (7.5))
    // = 131.6 - 63.8333... + 7.5 = 75.2666... -> floor = 75
    expect(initialPinTimer({
      pinnerSpirit: 53,
      lastDamage: 35,
      timesPinnedBefore: 3,
      spirit: 40,
      health: 101,
      avgDamage30s: 22.5,
    })).toBe(75);

    // Fresh wrestler: 50/5 + 10 + 95 + 0 - (50/3 + 255/2) + 0 = 115 - 144.166... = -29.166 -> floor -30 -> max(15, R) = 15
    expect(initialPinTimer({
      pinnerSpirit: 50,
      lastDamage: 10,
      timesPinnedBefore: 0,
      spirit: 50,
      health: 255,
      avgDamage30s: 12,
    })).toBe(15);

    // High R with Spirit >= 90 caps at 87 so he always kicks out on update 88 (< 90 count-3).
    expect(initialPinTimer({
      pinnerSpirit: 100,
      lastDamage: 50,
      timesPinnedBefore: 5,
      spirit: 90,
      health: 10,
      avgDamage30s: 35,
    })).toBe(87);

    // Same setup at Spirit = 89 does NOT get the 87 cap.
    expect(initialPinTimer({
      pinnerSpirit: 100,
      lastDamage: 50,
      timesPinnedBefore: 5,
      spirit: 89,
      health: 10,
      avgDamage30s: 35,
    })).toBeGreaterThan(90);
  });

  it("applies referee-count mash bonuses, 3-update press spacing, tilted-stick hold at 0, and <0 kick-out", () => {
    expect(pinMashBonus(0, 1, 0)).toBe(0);
    expect(pinMashBonus(0, 2, 0)).toBe(1);
    expect(pinMashBonus(1, 1, 0)).toBe(1);
    expect(pinMashBonus(2, 1, 0)).toBe(2);
    expect(pinMashBonus(2, 1, 15)).toBe(2);
    expect(pinMashBonus(2, 1, 16)).toBe(3);

    let state: PinTimerState = {
      remaining: 2,
      lastTick: -1,
      lastPress: -Infinity,
      acceptedPresses: 0,
      updatesAtTwo: 0,
    };
    // Tick 0: no mash -> 2 -> 1 (not kicked out)
    let res = stepPinTimer(state, { tick: 0, pressed: 0, stickTilted: false, refereeCount: 0 });
    state = res.state;
    expect(state.remaining).toBe(1);
    expect(res.kickedOut).toBe(false);

    // Tick 1: remaining 1 -> 0 (still NOT kicked out; kick-out requires < 0!)
    res = stepPinTimer(state, { tick: 1, pressed: 0, stickTilted: false, refereeCount: 0 });
    state = res.state;
    expect(state.remaining).toBe(0);
    expect(res.kickedOut).toBe(false);

    // Tick 2: stick tilted holds countdown at 0 instead of dropping to -1
    res = stepPinTimer(state, { tick: 2, pressed: 0, stickTilted: true, refereeCount: 0 });
    state = res.state;
    expect(state.remaining).toBe(0);
    expect(res.kickedOut).toBe(false);

    // Tick 3: stick released -> 0 - 1 = -1 < 0 -> kicks out!
    res = stepPinTimer(state, { tick: 3, pressed: 0, stickTilted: false, refereeCount: 0 });
    expect(res.kickedOut).toBe(true);
  });

  it("tracks the 16-update count-2 mash escalation from -2 to -3", () => {
    let state: PinTimerState = {
      remaining: 100,
      lastTick: -1,
      lastPress: -Infinity,
      acceptedPresses: 0,
      updatesAtTwo: 0,
    };
    // Tick 0 (updatesAtTwo = 0 < 16): press A -> -1 base - 2 bonus = 97
    let res = stepPinTimer(state, { tick: 0, pressed: BUTTON.A, stickTilted: false, refereeCount: 2 });
    state = res.state;
    expect(state.remaining).toBe(97);
    expect(state.updatesAtTwo).toBe(1);

    // Ticks 1..15 (15 more updates at count 2 -> updatesAtTwo reaches 16)
    for (let t = 1; t <= 15; t++) {
      res = stepPinTimer(state, { tick: t, pressed: 0, stickTilted: false, refereeCount: 2 });
      state = res.state;
    }
    expect(state.updatesAtTwo).toBe(16);
    expect(state.remaining).toBe(82);

    // Tick 16 (updatesAtTwo = 16 >= 16): press A -> -1 base - 3 bonus = 78
    res = stepPinTimer(state, { tick: 16, pressed: BUTTON.A, stickTilted: false, refereeCount: 2 });
    expect(res.state.remaining).toBe(78);
  });
});

describe("Milestone 8 — Pure submission & tap-out formulas (DAMAGE-SYSTEM §7)", () => {
  it("computes initial submission escape countdown with Special!=60 and (-Health) term", () => {
    expect(initialSubmissionEscapeTimer({ attackerSpirit: 90, spirit: 10, health: 20, special: true })).toBe(60);
    // (300 + 80/2 - 40/4 - 200) / 2 = (300 + 40 - 10 - 200) / 2 = 65
    expect(initialSubmissionEscapeTimer({ attackerSpirit: 80, spirit: 40, health: 200, special: false })).toBe(65);
    // Lower health produces a longer initial countdown per traced formula:
    // (300 + 40 - 10 - 50) / 2 = 140
    expect(initialSubmissionEscapeTimer({ attackerSpirit: 80, spirit: 40, health: 50, special: false })).toBe(140);
  });

  it("steps submission escape timer with 4th-press bonus and strictly <0 termination", () => {
    let state: SubmissionTimerState = {
      remaining: 13,
      lastTick: -1,
      lastPress: -Infinity,
      acceptedPresses: 0,
    };
    // Press every 3 updates: ticks 0 (press 1), 3 (press 2), 6 (press 3), 9 (press 4 -> extra -1!)
    for (let t = 0; t <= 9; t++) {
      const pressed = t % 3 === 0 ? BUTTON.A : 0;
      const res = stepSubmissionTimer(state, { tick: t, pressed });
      state = res.state;
      expect(res.escaped).toBe(false);
    }
    // 10 updates (-10) + 1 fourth-press bonus (-1) -> remaining = 2
    expect(state.acceptedPresses).toBe(4);
    expect(state.remaining).toBe(2);

    // Tick 10 -> 1, Tick 11 -> 0 (not escaped yet!), Tick 12 -> -1 (escaped!)
    state = stepSubmissionTimer(state, { tick: 10, pressed: 0 }).state;
    expect(state.remaining).toBe(1);
    const atZero = stepSubmissionTimer(state, { tick: 11, pressed: 0 });
    expect(atZero.state.remaining).toBe(0);
    expect(atZero.escaped).toBe(false);
    const belowZero = stepSubmissionTimer(atZero.state, { tick: 12, pressed: 0 });
    expect(belowZero.escaped).toBe(true);
  });

  it("gates tap-out on submission flag, Spirit <= 90, and targeted partHit joint === 0", () => {
    expect(shouldTapOut({
      recordSubmission: true,
      defenderSpirit: 90,
      joints: [50, 50, 50, 0, 50],
      partHit: "legs",
    })).toBe(true);
    // Spirit 91 resists tap-out
    expect(shouldTapOut({
      recordSubmission: true,
      defenderSpirit: 91,
      joints: [50, 50, 50, 0, 50],
      partHit: "legs",
    })).toBe(false);
    // Non-submission 0x400 hold never taps out
    expect(shouldTapOut({
      recordSubmission: false,
      defenderSpirit: 20,
      joints: [0, 0, 0, 0, 0],
      partHit: "head",
    })).toBe(false);
    // Depleted non-targeted joint does not tap out
    expect(shouldTapOut({
      recordSubmission: true,
      defenderSpirit: 40,
      joints: [0, 50, 50, 0.3, 0],
      partHit: "legs",
    })).toBe(false);
  });
});

describe("ground-grapple pose continuity with gameplay clips", () => {
  const austin = combatCatalog.wrestlers.find(w => w.profile.id === "steve-austin")!;
  const essa = combatCatalog.wrestlers.find(w => w.profile.id === "essa-rios")!;
  let clips: StrikeClipLibrary;
  beforeAll(async () => {
    clips = await loadStrikeClips([austin.moveset, essa.moveset], combatCatalog, bytes);
  }, 30_000);

  function onMat(owner: typeof austin, code: number, yaw: number, anchorZ = 0) {
    const preview = new StrikePreview(clips, () => Array(19).fill(30), file => clipDefinition(file).placement!, clips.load);
    preview.sandboxRefereeCount = 0;
    const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
    const offset = rotate({ x: 10, y: 0, z: 68 }, yaw);
    const [actor, receiver] = [owner, austin].map((entry, index) => match.addWrestler({
      ...entry, source: new VirtualPad(), state: 1, regions: preview.regions,
      body: {
        position: { x: index === 0 ? offset.x : 0, y: 90, z: anchorZ + (index === 0 ? offset.z : 0) },
        yaw: yaw + (index === 0 ? 115 : 0), speed: 2, movementStyle: 0,
      },
    }));
    preview.motion.initializeFocus(match);
    receiver.setEndPosture(code);
    match.setState(receiver, 49);
    preview.timers.extendGetUp(receiver, 120);
    const update = (count: number) => {
      for (let frame = 0; frame < count; frame++) match.update();
    };
    const leaves = () => [actor.state, receiver.state];
    const pose = () => [actor.body!.pose, receiver.body!.pose];
    const stepInto = (from: number, next: readonly number[]) => {
      let before = pose();
      for (let update = 0; actor.state === from && update < 140; update++) {
        before = pose();
        match.update();
      }
      expect(leaves()).toEqual(next);
      pose().forEach((joints, member) => {
        const step = Math.max(...joints.map((joint, index) => {
          const previous = before[member][index];
          return Math.hypot(distance(joint, previous), joint.y - previous.y);
        }));
        expect(step, `joint step for member ${member} from ${from} to ${next}`).toBeLessThanOrEqual(20 + 1e-6);
      });
    };
    return { preview, match, actor, receiver, update, leaves, stepInto };
  }

  it.each([0, 90])("rebases SRA 238 into its hold and release at yaw %i", async yaw => {
    const h = onMat(austin, 47, yaw);
    expect(h.preview.mat.requestGroundGrapple(h.actor, h.receiver, h.match)).toBe(true);
    h.update(10);
    await vi.waitFor(() => expect(h.preview.loadingMove).toBe(false));
    h.update(1);
    expect(h.actor.engagement?.move?.move.slot).toBe(238);
    h.stepInto(85, [72, 73]);
    h.stepInto(72, [48, 49]);
    h.update(12);
    for (const w of [h.actor, h.receiver]) expect(w.body!.pose).toEqual(w.body!.joints);
  });

  it.each([0, 90])("rebases Mahistrol Cradle 246 into a pin without a first-update rope break at yaw %i", async yaw => {
    const h = onMat(essa, 45, yaw);
    expect(h.preview.mat.requestGroundGrapple(h.actor, h.receiver, h.match)).toBe(true);
    h.update(10);
    await vi.waitFor(() => expect(h.preview.loadingMove).toBe(false));
    h.update(1);
    expect(h.actor.engagement?.move?.move.slot).toBe(246);
    h.stepInto(85, [68, 69]);
    h.update(1);
    expect(h.preview.mat.pinSnapshot(h.receiver)).toMatchObject({ phase: "hold", releaseReason: null });
  });

  it("lerps the 12168 root and yaw to the ground class placement before starting SRA", async () => {
    const h = onMat(austin, 47, 90);
    const actor = h.actor.body!, receiver = h.receiver.body!;
    const start = { ...actor.position };
    const anchor = { ...receiver.position };
    const startYaw = actor.yaw;
    expect(h.preview.mat.requestGroundGrapple(h.actor, h.receiver, h.match)).toBe(true);
    for (let frame = 1; frame <= 10; frame++) {
      h.update(1);
      expect(h.leaves()).toEqual([70, 71]);
      expect(h.actor.frame).toBe(frame);
      expect(receiver.position).toEqual(anchor);
      expect(actor.position.x).toBeCloseTo(start.x + (110 - start.x) * frame / 10);
      expect(actor.position.z).toBeCloseTo(start.z * (1 - frame / 10));
      expect(angleDifference(actor.yaw, startYaw)).toBeCloseTo(65 * frame / 10);
    }
    const end = { ...actor.position };
    const yaw = actor.yaw;
    await vi.waitFor(() => expect(h.preview.loadingMove).toBe(false));
    h.update(1);
    expect(h.leaves()).toEqual([85, 86]);
    expect(distance(actor.position, end)).toBeLessThan(1);
    expect(angleDifference(actor.yaw, yaw)).toBeCloseTo(0);
  });

  it("clamps both sides of a diagonal kneel at the ropes without moving the receiver", async () => {
    const h = onMat(austin, 47, 45, 171);
    h.receiver.body!.position.x = 171;
    h.actor.body!.position.x += 171;
    const anchor = { ...h.receiver.body!.position };
    expect(h.preview.mat.requestGroundGrapple(h.actor, h.receiver, h.match)).toBe(true);
    expect(h.preview.mat.groundSnapshot(h.actor)?.atHead).toBe(true);
    for (let frame = 1; frame <= 10; frame++) {
      h.update(1);
      expect(h.actor.body!.joints.every(joint => Math.max(joint.x, joint.z) <= 230 + 1e-6)).toBe(true);
      expect(h.receiver.body!.position).toEqual(anchor);
    }
    await vi.waitFor(() => expect(h.preview.loadingMove).toBe(false));
  });
});

describe("same-take hold and pin entry with gameplay clips", () => {
  it.each([
    { name: "10 Punch", opener: [15520, 15521], hold: [15522, 15523], states: [72, 73], z: 70, yaw: 180, sameTake: true },
    { name: "Sleeper Hold", opener: [14384, 14385], hold: [14386, 14387], states: [72, 73], z: 39, yaw: 0, sameTake: true },
    { name: "Stalling Piledriver", opener: [13975, 13976], hold: [13977, 13978], states: [72, 73], z: 63, yaw: 180, sameTake: true },
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D1. Fitted continuations start on the drawn pelvis.
    { name: "Rolling Crutch Pin", opener: [14536, 14537], hold: [14578, 14579], states: [68, 69], z: 39, yaw: 0, sameTake: true },
    { name: "Knee Strikes 01", opener: [13333, 13334], hold: [13335, 13336], states: [72, 73], z: 65, yaw: 180, sameTake: true },
  ])("preserves the intended anchor when $name enters its continuation", async ({ opener, hold, states, z, yaw, sameTake }) => {
    const master = [...combatCatalog.masters.values()].find(entry => entry.actorFile === opener[0])!;
    const owner = combatCatalog.wrestlers.find(entry => [...entry.moveset.slots.values()].some(slot => slot?.master === master.id))!;
    const slot = [...owner.moveset.slots.values()].find(entry => entry?.master === master.id)!.slot;
    const clips = await loadStrikeClips([owner.moveset], combatCatalog, bytes);
    await clips.load([...opener, ...hold]);
    const preview = new StrikePreview(clips, () => Array(19).fill(30), file => clipDefinition(file).placement!, clips.load);
    preview.sandboxRefereeCount = 0;
    const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
    const [actor, receiver] = [owner, owner].map((entry, index) => match.addWrestler({
      ...entry, state: 1, source: new VirtualPad(), regions: preview.regions,
      body: { position: { x: 0, y: 90, z: 55 + index * 74 }, yaw: 35, speed: 2, movementStyle: 0 },
    }));
    preview.motion.initializeFocus(match);
    const pair = preview.combat.counters.moves.start(actor, slot, actor, receiver, match, 85, 86, undefined, "move");
    const body = actor.body!, target = receiver.body!, start = { ...body.position }, startYaw = body.yaw;
    const clip = pair.move!.actorClip;
    expect([clip.file, pair.move!.receiverClip.file]).toEqual(opener);
    const first = rotate(clip.frames[0][0], startYaw);
    const last = rotate(clip.frames[Math.min(clip.playedHalfFrames, clip.length - 1)][0], startYaw);

    for (let update = 0; update < 200 && actor.state === 85; update++) match.update();
    expect([actor.state, receiver.state]).toEqual(states);
    expect([body.animation!.clip.file, target.animation!.clip.file]).toEqual(hold);
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D3. The hold keeps the opener's drawn facing.
    expect(body.yaw).toBeCloseTo(startYaw, 6);
    if (sameTake) {
      expect(body.pelvis.x).toBeCloseTo(start.x + last.x, 2);
      expect(body.pelvis.z).toBeCloseTo(start.z + last.z, 2);
    } else {
      expect(body.position.x).toBeCloseTo(start.x + last.x - first.x, 2);
      expect(body.position.z).toBeCloseTo(start.z + last.z - first.z, 2);
    }
    const offset = rotate({ x: 0, y: 0, z }, body.yaw);
    expect(target.position.x - body.position.x).toBeCloseTo(offset.x, 2);
    expect(target.position.z - body.position.z).toBeCloseTo(offset.z, 2);
    expect(angleDifference(target.yaw, body.yaw + yaw)).toBeCloseTo(0, 2);
    // CS-D3: no turn at the loop wraps either, for as long as the loop plays.
    for (let update = 0; update < 2 * body.animation!.clip.length && body.animation!.clip.file === hold[0]; update++) {
      match.update();
      if (body.animation!.clip.file === hold[0]) expect(body.yaw).toBeCloseTo(startYaw, 6);
    }
  });
});

describe("Milestone 8 — Worked example: Figure 4 Leg Lock (DAMAGE-SYSTEM §9)", () => {
  it("starts the standing Reverse Armbar hold on the opener's drawn pelvis (CS-D1)", () => {
    const owner = combatCatalog.wrestlers.find(w =>
      [...w.moveset.slots.values()].some(slot => slot?.master === 930),
    )!;
    const opener = [...owner.moveset.slots.values()].find(slot => slot?.master === 930)!;
    const attack = availableAttack(owner.moveset, opener.slot, combatCatalog)!;
    const continuation = availableAttack(owner.moveset, opener.continuationSlot!, combatCatalog)!;
    const file = continuation.master.actorFile;
    const joints = Array.from({ length: 19 }, () => ({ x: 50, y: 20, z: 0 }));
    const h = createHarness({
      movesets: [owner.moveset, combatCatalog.wrestlers[1].moveset],
      customClips: new Map([[file, {
        file, id: "standing-hold", length: 1, playedHalfFrames: 1,
        frames: [joints, joints], endCode: 0, endTurn: 0,
      }]]),
    });
    const [actor, receiver] = h.players;
    h.clipLengths.set(attack.master.actorFile, 4);
    h.clipLengths.set(attack.master.receiverFile, 4);
    h.combat.counters.moves.start(actor, opener.slot, actor, receiver, h.match, 85, 86, undefined, "move");
    h.ticks(2);
    const root = { ...actor.body!.position };
    h.ticks(1);
    expect([actor.state, receiver.state]).toEqual([72, 73]);
    // VPG design: CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC CS-D1: the fixture opener draws its pelvis on its root.
    expect(actor.body!.position).toEqual({ ...root, x: root.x - 50 });
    expect(actor.body!.pelvis.x).toBeCloseTo(root.x);
  });

  it.each([
    { special: false, openHealth: 7, openMax: 1, wrenchHealth: 4, wrenchMax: 1 },
    { special: true, openHealth: 9, openMax: 2, wrenchHealth: 6, wrenchMax: 1 },
  ])("reproduces exact opening and 31-update wrench math for Special!=$special", ({
    special,
    openHealth,
    openMax,
    wrenchHealth,
    wrenchMax,
  }) => {
    // Find a wrestler with Figure 4 Leg Lock (master 11760 -> record 1534, continuation 11761 -> record 1535)
    const flairLike = combatCatalog.wrestlers.find(w =>
      [...w.moveset.slots.values()].some(s => s?.master === 11760),
    )!;
    const figure4Slot = [...flairLike.moveset.slots.values()].find(s => s?.master === 11760)!;
    expect(figure4Slot.record).toBe(1534);
    expect(figure4Slot.continuationSlot).not.toBeNull();

    const expert = makeProfile(flairLike.profile, { 22: 0 }); // Expert
    const novice = makeProfile(combatCatalog.wrestlers[1].profile, { 22: 2 }); // Novice
    const h = createHarness({
      profiles: [expert, novice],
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
    });
    const [attacker, defender] = h.players;
    h.clipLengths.set(16380, 4);
    h.clipLengths.set(16381, 4);

    // Attacker legs = 35.0, Spirit = 84, Defender Spirit = 20 (gap = 64)
    h.condition.set(attacker, { joints: [50, 50, 50, 35, 50] });
    h.spirit.set(attacker, { spirit: 84, mode: special ? "special" : "normal", timer: special ? 600 : 0 });
    h.spirit.set(defender, { spirit: 20 });

    h.combat.counters.moves.start(attacker, figure4Slot.slot, attacker, defender, h.match, 85, 86, undefined, "move");
    // PairedMoves finishes a 4-frame clip after 3 advances (length - frame = 4 - 3 < 2)
    h.ticks(3);

    // Opening move completed -> atomically entered 72/73!
    expect([attacker.state, defender.state]).toEqual([72, 73]);
    const afterOpen = h.condition.snapshot(defender);
    expect(255 - afterOpen.health).toBe(openHealth);
    expect(255 - afterOpen.maxHealth).toBe(openMax);
    expect(afterOpen.lastDamage).toBe(openHealth);
    // No submission skill bonus on opening move (defender was in 86): 3 legs, 3 flying
    expect(afterOpen.joints).toEqual([50, 50, 50, 47, 47]);
    // Mode 0 logged in 30s DamageLog
    expect(h.condition.damageLog(defender, h.match.tick)).toEqual({ hits: 1, damage: openHealth, average: openHealth });

    // Lock Spirits back to 84 vs 20 before wrench #1 to verify exact §9 wrench factors
    h.spirit.set(attacker, { spirit: 84, mode: special ? "special" : "normal", timer: special ? 600 : 0 });
    h.spirit.set(defender, { spirit: 20 });

    // 30 updates: no wrench yet
    h.ticks(HOLD_WRENCH_INTERVAL - 1);
    expect(h.mat.submissionSnapshot(defender)?.wrenches).toBe(0);
    expect(h.condition.snapshot(defender).joints).toEqual([50, 50, 50, 47, 47]);

    // 31st update: wrench #1 hits in Mode 1 + Expert-vs-Novice (+1.0) skill bonus!
    h.ticks(1);
    expect(h.mat.submissionSnapshot(defender)?.wrenches).toBe(1);
    const afterWrench = h.condition.snapshot(defender);
    expect(afterOpen.health - afterWrench.health).toBe(wrenchHealth);
    expect(afterOpen.maxHealth - afterWrench.maxHealth).toBe(wrenchMax);
    // Mode 1: NOT logged in 30s DamageLog, and lastDamage from opening move is preserved!
    expect(h.condition.damageLog(defender, h.match.tick)).toEqual({ hits: 1, damage: openHealth, average: openHealth });
    expect(afterWrench.lastDamage).toBe(openHealth);
    // Joint damage: 2 + 1.0 = 3.0 legs, 2 + 1.0 = 3.0 flying -> 44.0, 44.0
    expect(afterWrench.joints).toEqual([50, 50, 50, 44, 44]);
  });

  it("raises a submission defeat on a 31-update wrench when targeted joint reaches 0 at Spirit <= 90, and sets afterSubmission=true on escape", () => {
    const flairLike = combatCatalog.wrestlers.find(w =>
      [...w.moveset.slots.values()].some(s => s?.master === 11760),
    )!;
    const figure4Slot = [...flairLike.moveset.slots.values()].find(s => s?.master === 11760)!;
    const continuation = availableAttack(flairLike.moveset, figure4Slot.continuationSlot!, combatCatalog)!;

    const h = createHarness({
      profiles: [makeProfile(flairLike.profile, { 22: 0 }), makeProfile(combatCatalog.wrestlers[1].profile, { 22: 2 })],
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
    });
    const [attacker, defender] = h.players;

    // Case A: Escape sets LastDamage = 180 on state 49 get-up
    h.condition.set(defender, { health: 255, lastDamage: 10 });
    h.spirit.set(attacker, { spirit: 0 });
    h.spirit.set(defender, { spirit: 100 });
    // (300 + 0 - 25 - 255) / 2 = 10 updates -> escapes on update 11!
    h.mat.startSubmission(attacker, continuation, attacker, defender, h.match);
    expect(h.mat.submissionSnapshot(defender)?.remaining).toBe(10);
    h.ticks(11);
    expect([attacker.state, defender.state]).toEqual([48, 49]);
    expect(h.condition.snapshot(defender).afterSubmission).toBe(true);
    // LastDamage=180 override -> B4 = 3*180 + 180 - (255+100)/2 - 80*1 = 720 - 177.5 - 80 = 462.5 -> floor = 462 (ticks once on entry turn -> 461)
    expect(h.timers.snapshot(defender).getUp).toBeGreaterThan(400);

    // Case B: Tap-out at wrench #1 when legs drops to 0 and Spirit <= 90
    h.match.setState(attacker, 1);
    h.match.setState(defender, 1);
    h.condition.set(defender, { health: 40, joints: [50, 50, 50, 2.5, 50] });
    h.spirit.set(attacker, { spirit: 80 });
    h.spirit.set(defender, { spirit: 85 });
    h.mat.startSubmission(attacker, continuation, attacker, defender, h.match);
    h.ticks(HOLD_WRENCH_INTERVAL);
    expect(h.defeats).toHaveLength(1);
    expect(h.defeats[0]).toMatchObject({ kind: "submission", winner: attacker, loser: defender });
    expect(h.condition.snapshot(defender).joints[3]).toBe(0);
  });

  it("does not apply submission skill bonus or tap-out to non-submission 0x400 holds", () => {
    // Find a 0x400 hold whose record.submission is false (e.g. Head Pound / Choke Takedown)
    let nonSubOwner = combatCatalog.wrestlers[0];
    let nonSubCont: AttackMove | null = null;
    for (const w of combatCatalog.wrestlers) {
      for (const s of w.moveset.slots.values()) {
        if (!s || s.slot < 292) continue;
        const move = availableAttack(w.moveset, s.slot, combatCatalog);
        if (move && !move.record.submission && (combatCatalog.records.get(w.moveset.slots.get(s.parentSlot!)!.record)!.flags & 0x400)) {
          if (move.record.jointDamage.some(d => d > 0)) {
            nonSubOwner = w;
            nonSubCont = move;
            break;
          }
        }
      }
      if (nonSubCont) break;
    }
    expect(nonSubCont).not.toBeNull();
    const h = createHarness({
      profiles: [makeProfile(nonSubOwner.profile, { 22: 0 }), makeProfile(combatCatalog.wrestlers[1].profile, { 22: 2 })],
      movesets: [nonSubOwner.moveset, combatCatalog.wrestlers[1].moveset],
    });
    const [attacker, defender] = h.players;
    h.condition.set(defender, { health: 20, joints: [0.5, 0.5, 0.5, 0.5, 0.5] });
    h.spirit.set(defender, { spirit: 20 });
    h.mat.startSubmission(attacker, nonSubCont!, attacker, defender, h.match);
    h.ticks(HOLD_WRENCH_INTERVAL);
    expect(h.mat.submissionSnapshot(defender)?.wrenches).toBe(1);
    expect(h.defeats).toHaveLength(0);
  });
});

describe("Milestone 8 — Pins (68/69), empty-continuation dive pins, pin-type holds (74/75), and rope breaks", () => {
  it("routes ends_in_a_pin (0x200) moves into 68/69, tracks TimesPinnedBefore, and resolves kick-out vs count-3 pinfall", () => {
    // Find a wrestler with a ground/grapple pin move (0x200 without 0x400, e.g. Mahistrol Cradle / Cocky Pin)
    let pinOwner = combatCatalog.wrestlers[0];
    let pinSlot = 0;
    for (const w of combatCatalog.wrestlers) {
      for (const s of w.moveset.slots.values()) {
        if (!s || s.slot > 291 || s.continuationSlot === null) continue;
        const move = availableAttack(w.moveset, s.slot, combatCatalog);
        const cont = availableAttack(w.moveset, s.continuationSlot, combatCatalog);
        if (move && cont && move.record.endsInPin && !(move.record.flags & 0x400)) {
          pinOwner = w;
          pinSlot = s.slot;
          break;
        }
      }
      if (pinSlot) break;
    }
    expect(pinSlot).toBeGreaterThan(0);

    const h = createHarness({ movesets: [pinOwner.moveset, combatCatalog.wrestlers[1].moveset] });
    const [attacker, defender] = h.players;
    const attack = availableAttack(pinOwner.moveset, pinSlot, combatCatalog)!;
    h.clipLengths.set(attack.master.actorFile, 4);
    h.clipLengths.set(attack.master.receiverFile, 4);

    // 1st pin on fresh defender: kicks out after 16 updates (15 -> ... -> 0 -> -1)
    h.combat.counters.moves.start(attacker, pinSlot, attacker, defender, h.match, 85, 86, undefined, "move");
    expect(moveEnding(attacker.engagement!.move!, combatCatalog)).toMatchObject({
      kind: "pin",
      actorState: 68,
      receiverState: 69,
    });
    h.ticks(3);
    expect([attacker.state, defender.state]).toEqual([68, 69]);
    expect(h.condition.snapshot(defender).timesPinned).toBe(1);
    expect(h.mat.pinSnapshot(defender)?.remaining).toBe(15);

    h.ticks(15);
    expect([attacker.state, defender.state]).toEqual([68, 69]);
    expect(h.mat.pinSnapshot(defender)?.remaining).toBe(0);
    h.ticks(1);
    expect([attacker.state, defender.state]).toEqual([48, 48]);

    // 2nd pin on weakened defender: TimesPinnedBefore = 1 (+2 updates), referee reaches 3 -> pinfall!
    h.match.setState(attacker, 1);
    h.match.setState(defender, 49);
    h.condition.set(defender, { health: 20, lastDamage: 50 });
    h.spirit.set(attacker, { spirit: 80 });
    h.spirit.set(defender, { spirit: 15 });
    const firstExpected = initialPinTimer({
      pinnerSpirit: 80,
      lastDamage: 50,
      timesPinnedBefore: 1,
      spirit: 15,
      health: 20,
      avgDamage30s: h.condition.damageLog(defender, h.match.tick).average,
    });
    h.mat.startPin(attacker, defender, h.match);
    expect(h.condition.snapshot(defender).timesPinned).toBe(2);
    expect(h.mat.pinSnapshot(defender)?.remaining).toBe(firstExpected);

    h.setRefereeCount(1);
    h.ticks(5);
    h.setRefereeCount(2);
    h.ticks(5);
    expect(h.defeats).toHaveLength(0);
    h.setRefereeCount(3);
    h.ticks(1);
    expect(h.defeats).toHaveLength(1);
    expect(h.defeats[0]).toMatchObject({ kind: "pinfall", winner: attacker, loser: defender });
  });

  it("handles empty-continuation splash pins via pinPlayback hook and reports missing gap when absent", () => {
    // Find one of the 8 empty-continuation pin parents (e.g. Frog Splash / 450 Splash)
    let splashOwner = combatCatalog.wrestlers[0];
    let splashSlot = 0;
    for (const w of combatCatalog.wrestlers) {
      for (const s of w.moveset.slots.values()) {
        if (!s || s.slot > 291 || s.continuationSlot === null) continue;
        if (w.moveset.slots.get(s.continuationSlot) === null) {
          const move = availableAttack(w.moveset, s.slot, combatCatalog);
          if (move && move.record.endsInPin) {
            splashOwner = w;
            splashSlot = s.slot;
            break;
          }
        }
      }
      if (splashSlot) break;
    }
    expect(splashSlot).toBeGreaterThan(0);

    const h = createHarness({ movesets: [splashOwner.moveset, combatCatalog.wrestlers[1].moveset] });
    const [attacker, defender] = h.players;
    const splash = availableAttack(splashOwner.moveset, splashSlot, combatCatalog)!;
    h.clipLengths.set(splash.master.actorFile, 4);
    h.clipLengths.set(splash.master.receiverFile, 4);

    // Without pinPlayback hook, preflight holds safely at end of 85/86 and reports "pin playback"
    h.setPinCover(null);
    h.combat.counters.moves.start(attacker, splashSlot, attacker, defender, h.match, 85, 86, undefined, "move");
    expect(moveEnding(attacker.engagement!.move!, combatCatalog)).toEqual({
      kind: "pin",
      actorState: 68,
      receiverState: 69,
      continuation: null,
    });
    h.ticks(4);
    expect([attacker.state, defender.state]).toEqual([85, 86]);
    expect(h.mat.pending(attacker)).toBe("pin playback");

    // Supplying pinPlayback resumes atomic handoff into 68/69
    h.setPinCover({
      actor: { file: 11737, loop: true, rootMotion: false },
      receiver: { file: 11738, loop: true, rootMotion: false },
      placement: { translation: { x: 0, y: 0, z: 0 }, yaw: 0 },
    });
    h.ticks(1);
    expect([attacker.state, defender.state]).toEqual([68, 69]);
    expect(h.mat.pending(attacker)).toBeNull();
  });

  it("runs pin-type holds (74/75) with shared pin kick-out plus 31-update mode-1 damage ticks", () => {
    const flairLike = combatCatalog.wrestlers.find(w =>
      [...w.moveset.slots.values()].some(s => s?.master === 11760),
    )!;
    const figure4Slot = [...flairLike.moveset.slots.values()].find(s => s?.master === 11760)!;
    const cont = availableAttack(flairLike.moveset, figure4Slot.continuationSlot!, combatCatalog)!;

    const h = createHarness({
      profiles: [makeProfile(flairLike.profile, { 22: 0 }), makeProfile(combatCatalog.wrestlers[1].profile, { 22: 2 })],
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
    });
    const [attacker, defender] = h.players;
    h.condition.set(defender, { health: 40, lastDamage: 50 });
    h.spirit.set(attacker, { spirit: 80 });
    h.spirit.set(defender, { spirit: 20 });

    h.mat.startPinHold(attacker, cont, attacker, defender, h.match);
    expect([attacker.state, defender.state]).toEqual([74, 75]);
    const hpBefore = h.condition.snapshot(defender).health;

    h.ticks(HOLD_WRENCH_INTERVAL);
    expect(h.mat.pinSnapshot(defender)?.wrenches).toBe(1);
    const afterTick = h.condition.snapshot(defender);
    expect(afterTick.health).toBeLessThan(hpBefore);
    // State 75 does NOT add state-73 submission skill (+1.0): record 1535 leg damage is 2.0, not 3.0!
    expect(afterTick.joints[3]).toBe(48);
  });

  it("triggers rope break on ±230 ring-rope contact in pins and submissions, and crawls toward ropes when allowed", () => {
    const flairLike = combatCatalog.wrestlers.find(w =>
      [...w.moveset.slots.values()].some(s => s?.master === 11760),
    )!;
    const figure4Slot = [...flairLike.moveset.slots.values()].find(s => s?.master === 11760)!;
    const cont = availableAttack(flairLike.moveset, figure4Slot.continuationSlot!, combatCatalog)!;
    expect(canRopeBreakSubmission(cont.record)).toBe(true);
    expect(canRopeBreakPin(cont.record)).toBe(true);

    let ropeRule = true;
    const h = createHarness({
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
      ropeBreakEnabled: () => ropeRule,
    });
    const [attacker, defender] = h.players;

    // Place pair near north rope (z = 180; head/feet reach +-45 -> z_max = 225, 5 units short of 230)
    attacker.body!.position.z = 180;
    defender.body!.position.z = 180;
    h.setCrawlPlan({ x: 0, z: 6 }); // One press crawls +6z -> z = 186, z_max = 231 >= 230!
    h.mat.startSubmission(attacker, cont, attacker, defender, h.match);

    // Without pressing, 180 + 45 = 225 < 230 -> no rope break
    h.ticks(1);
    expect([attacker.state, defender.state]).toEqual([72, 73]);

    // Press A -> crawls +6z into north rope -> immediate rope break!
    h.pads[1].setInput("a", true);
    h.pads[1].setInput("a", false);
    h.ticks(1);
    expect([attacker.state, defender.state]).toEqual([48, 49]);

    // With rope-break rule disabled, touching z=190 (190+45=235 >= 230) does NOT break pin
    ropeRule = false;
    h.match.setState(attacker, 1);
    h.match.setState(defender, 49);
    attacker.body!.position.z = 190;
    defender.body!.position.z = 190;
    h.mat.startPin(attacker, defender, h.match);
    h.ticks(2);
    expect([attacker.state, defender.state]).toEqual([68, 69]);

    // Re-enabling rope-break rule breaks the pin on the next update!
    ropeRule = true;
    h.ticks(1);
    expect([attacker.state, defender.state]).toEqual([48, 49]);
  });

  it("skips submission crawl when record has noCrawlToTheRopes", () => {
    const flairLike = combatCatalog.wrestlers[0];
    // Find any record with noCrawlToTheRopes or clone record 1535 with noCrawlToTheRopes=true
    const baseRec = combatCatalog.records.get(1535)!;
    const noCrawlRec: MoveRecord = Object.freeze({ ...baseRec, noCrawlToTheRopes: true });
    const records = new Map(combatCatalog.records);
    records.set(1535, noCrawlRec);
    const customCatalog: AttackCatalog = { masters: combatCatalog.masters, records };

    const owner = combatCatalog.wrestlers.find(w =>
      [...w.moveset.slots.values()].some(s => s?.master === 11760),
    )!;
    const slot = [...owner.moveset.slots.values()].find(s => s?.master === 11760)!;
    const cont = availableAttack(owner.moveset, slot.continuationSlot!, customCatalog)!;

    const h = createHarness({
      catalog: customCatalog,
      movesets: [owner.moveset, flairLike.moveset],
    });
    const [attacker, defender] = h.players;
    h.setCrawlPlan(null); // Would report "submission crawl" gap if crawl were attempted!
    h.mat.startSubmission(attacker, cont, attacker, defender, h.match);
    h.pads[1].setInput("a", true);
    h.pads[1].setInput("a", false);
    h.ticks(1);
    expect(h.mat.pending(defender)).toBeNull();
    expect([attacker.state, defender.state]).toEqual([72, 73]);
  });
});

describe("Milestone 8 — Ground grapples (70/71), Special! steal, type-0 reversal, and rollover (54/55)", () => {
  it("maps all 8 posture/end base slots (236..250) and 4 Special! lying slots (155..158)", () => {
    expect(groundGrappleBaseSlot(true, false, false)).toBe(236);
    expect(groundGrappleBaseSlot(true, false, true)).toBe(238);
    expect(groundGrappleBaseSlot(false, false, false)).toBe(240);
    expect(groundGrappleBaseSlot(false, false, true)).toBe(242);
    expect(groundGrappleBaseSlot(true, true, false)).toBe(244);
    expect(groundGrappleBaseSlot(true, true, true)).toBe(246);
    expect(groundGrappleBaseSlot(false, true, false)).toBe(248);
    expect(groundGrappleBaseSlot(false, true, true)).toBe(250);

    expect(groundGrappleSpecialSlot(true, false)).toBe(155);
    expect(groundGrappleSpecialSlot(true, true)).toBe(156);
    expect(groundGrappleSpecialSlot(false, false)).toBe(157);
    expect(groundGrappleSpecialSlot(false, true)).toBe(158);
  });

  it("enters 70/71 on standing A in reach, and falls back to 80 at 100 cm with no joint contact", () => {
    const h = createHarness();
    const [actor, target] = h.players;
    h.match.setState(target, 49);
    // A fresh Health-255 target's get-up formula floors to 0; keep it down for this test.
    h.timers.extendGetUp(target, 20);
    target.posture = { lying: true, faceDown: false, sitting: false };

    // At 100 cm to the side, the actor cannot reach the head or either foot.
    Object.assign(actor.body!.position, { x: 100, z: 0 });
    target.body!.position.z = 0;
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(1);
    expect(actor.state).toBe(80);
    expect(target.state).toBe(49);

    // Distance = 60 (< 100) at head (+z relative to yaw=0 target) -> enters 70/71 -> plays 236 in 85/86!
    h.match.setState(actor, 1);
    Object.assign(actor.body!.position, { x: 0, z: 60 });
    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(1);
    expect([actor.state, target.state]).toEqual([70, 71]);
    expect(actor.engagement?.kind).toBe("ground");

    h.ticks(4);
    expect([actor.state, target.state]).toEqual([85, 86]);
    expect(actor.engagement!.move!.move.slot).toBe(236);
    expect(actor.engagement!.move!.owner).toBe(actor);
  });

  it("supports own Special! (155..158), A+B opponent Special! steal, and sitting non-replacement", () => {
    // Find a wrestler with slot 155 filled (e.g. Rock's People's Elbow or Undertaker's Pin)
    const with155 = combatCatalog.wrestlers.find(w => w.moveset.capabilities.has(155))!;
    const without155 = combatCatalog.wrestlers.find(w => !w.moveset.capabilities.has(155))!;
    const h = createHarness({
      profiles: [makeProfile(without155.profile), makeProfile(with155.profile)],
      movesets: [without155.moveset, with155.moveset],
    });
    const [actor, target] = h.players;

    // Actor in Special!, presses A+B -> steals target's slot 155!
    const stealChoice = chooseGroundGrapple({
      actor,
      receiver: target,
      atHead: true,
      sitting: false,
      faceDown: false,
      actorSpecial: true,
      stealRequested: true,
      receiverCompanion: false,
      catalog: combatCatalog,
    });
    expect(stealChoice).toEqual({
      owner: target,
      slot: 155,
      baseSlot: 236,
      reversalSlot: 237,
      stolen: true,
    });

    // Companion target blocks A+B steal -> falls back to actor's baseSlot 236
    expect(chooseGroundGrapple({
      actor,
      receiver: target,
      atHead: true,
      sitting: false,
      faceDown: false,
      actorSpecial: true,
      stealRequested: true,
      receiverCompanion: true,
      catalog: combatCatalog,
    }).slot).toBe(236);

    // Sitting posture ignores 155..158 even in Special! -> chooses 244
    expect(chooseGroundGrapple({
      actor: target,
      receiver: actor,
      atHead: true,
      sitting: true,
      faceDown: false,
      actorSpecial: true,
      stealRequested: false,
      receiverCompanion: false,
      catalog: combatCatalog,
    }).slot).toBe(244);
  });

  it("rolls type-0 Spirit-only reversal on 71's first A/B/L/R press and plays defender's own baseSlot+1 even against 155..158", () => {
    const with155 = combatCatalog.wrestlers.find(w => w.moveset.capabilities.has(155))!;
    const other = combatCatalog.wrestlers[1];
    const h = createHarness({
      profiles: [makeProfile(with155.profile), makeProfile(other.profile)],
      movesets: [with155.moveset, other.moveset],
    });
    const [actor, defender] = h.players;
    h.match.setState(defender, 49);
    defender.posture = { lying: true, faceDown: false, sitting: false };
    actor.body!.position.z = 50;

    // Gate check: actor in Special! and defender NOT in Special! -> cannot reverse!
    h.spirit.set(actor, { spirit: 80, mode: "special", timer: 500 });
    h.spirit.set(defender, { spirit: 100, mode: "normal" });
    const drawSpy = vi.spyOn(h.match.rng, "draw").mockReturnValue(0);

    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(1);
    expect([actor.state, defender.state]).toEqual([70, 71]);

    h.pads[1].setInput("a", true);
    h.pads[1].setInput("a", false);
    h.ticks(4);
    // Gate blocked reversal -> actor executes own Special! slot 155!
    expect([actor.state, defender.state]).toEqual([85, 86]);
    expect(actor.engagement!.move!.move.slot).toBe(155);
    expect(drawSpy).not.toHaveBeenCalled();

    // Now BOTH in Special!: gate passes! Defender presses B, rolls type 0 (P=500 at Spirit 100),
    // and reverses actor's 155 into defender's OWN fixed regular reversal 237!
    h.match.release(actor.engagement!, 1, 49);
    h.timers.extendGetUp(defender, 20);
    defender.posture = { lying: true, faceDown: false, sitting: false };
    h.spirit.set(actor, { spirit: 80, mode: "special", timer: 500 });
    h.spirit.set(defender, { spirit: 100, mode: "special", timer: 500 });
    drawSpy.mockReturnValue(500); // exact boundary <= 500 succeeds!

    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(1);
    expect([actor.state, defender.state]).toEqual([70, 71]);

    h.pads[1].setInput("b", true);
    h.pads[1].setInput("b", false);
    h.ticks(4);
    // Swapped! Defender is now actor (85) playing slot 237 from defender's own moveset!
    expect([defender.state, actor.state]).toEqual([85, 86]);
    expect(defender.engagement!.move!.owner).toBe(defender);
    expect(defender.engagement!.move!.move.slot).toBe(237);
    expect(drawSpy).toHaveBeenCalledTimes(1);
  });

  it("samples ground reversal input on the last kneeling update with a looping receiver pose", () => {
    const h = createHarness();
    const [actor, defender] = h.players;
    h.match.setState(defender, 49);
    h.timers.extendGetUp(defender, 20);
    h.setGroundSetup({
      actor: { file: 11737, loop: false, rootMotion: false },
      receiver: { file: 11738, loop: true, rootMotion: false },
    });
    const roll = vi.spyOn(h.match.rng, "roll").mockReturnValue(true);
    expect(h.mat.requestGroundGrapple(actor, defender, h.match)).toBe(true);
    h.ticks(3);
    expect([actor.state, defender.state]).toEqual([70, 71]);
    expect(roll).not.toHaveBeenCalled();
    h.pads[1].setInput("a", true);
    h.pads[1].setInput("a", false);
    h.ticks(1);
    expect([actor.state, defender.state]).toEqual([86, 85]);
    expect(actor.engagement!.move!.move.slot).toBe(237);
    expect(roll).toHaveBeenCalledTimes(1);
  });

  it("falls back to the ground opener on LOCATION.FLOOR when a ground reversal would clip a floor wall (CPU-D4)", () => {
    const rev = availableAttack(combatCatalog.wrestlers[1].moveset, 237, combatCatalog)!;
    const revFiles = [rev.master.actorFile, rev.master.receiverFile];
    const movingClips = new Map<number, AnimationClip>(revFiles.map(file => [file, makeMovingClip(file, 4, 0, 80)]));
    // Floor barricade along z = 500 with inward normal (0, -1) (blocking +z travel).
    const floorWall = {
      id: 901, side: 0, location: LOCATION.FLOOR, collision: "fixture" as const,
      a: { x: -400, z: 500 }, b: { x: 400, z: 500 }, normal: { x: 0, z: -1 },
      yMin: -50, yMax: 200, type: 8, flags: 0,
    };
    const runCase = (defenderZ: number) => {
      const h = createHarness({ customClips: movingClips, floorWalls: [floorWall] });
      const [actor, defender] = h.players;
      actor.body!.loc.bits = LOCATION.FLOOR;
      defender.body!.loc.bits = LOCATION.FLOOR;
      // Actor at defenderZ + 20 is near defender's head (+45 along yaw 0) -> chooses slot 236 / reversal 237.
      Object.assign(actor.body!.position, { x: 0, y: 0, z: defenderZ + 20 });
      Object.assign(defender.body!.position, { x: 0, y: 0, z: defenderZ });
      actor.body!.yaw = 0;
      defender.body!.yaw = 0; // +z forward -> movingClip travels +80 along +z into floorWall at z=500!
      actor.body!.commitPose(true);
      defender.body!.commitPose(true);
      h.match.setState(defender, 49);
      h.timers.extendGetUp(defender, 20);
      h.setGroundSetup({
        actor: { file: 11737, loop: false, rootMotion: false },
        receiver: { file: 11738, loop: true, rootMotion: false },
      });
      const roll = vi.spyOn(h.match.rng, "roll").mockReturnValue(true);
      expect(h.mat.requestGroundGrapple(actor, defender, h.match)).toBe(true);
      h.ticks(3);
      h.pads[1].setInput("l", true);
      h.pads[1].setInput("l", false);
      h.ticks(1);
      return { states: [actor.state, defender.state], slot: actor.engagement!.move!.move.slot, rolls: roll.mock.calls.length, gaps: h.missingGaps };
    };

    // Near floor wall (z=450, +80 travel hits z=500): falls back to opener with roll consumed and 0 gaps.
    const clipped = runCase(450);
    expect(clipped.states).toEqual([85, 86]);
    expect(clipped.slot).toBe(236);
    expect(clipped.rolls).toBe(1);
    expect(clipped.gaps).toEqual([]);

    // Open floor (z=250, +80 travel clears z=500): plays the reversal cleanly.
    const open = runCase(250);
    expect(open.states).toEqual([86, 85]);
    expect(open.slot).toBe(237);
    expect(open.rolls).toBe(1);
    expect(open.gaps).toEqual([]);
  });

  // UNVERIFIED: GROUND-MOVES-REMAINING-SPEC GM-D7.
  it("falls back from a Special! ground opener (158) to the base slot (242) on LOCATION.FLOOR near a floor wall", () => {
    const benoit = combatCatalog.wrestlers.find(w => w.profile.id === "chris-benoit")!;
    const special = availableAttack(benoit.moveset, 158, combatCatalog)!;
    const base = availableAttack(benoit.moveset, 242, combatCatalog)!;
    expect([special.master.actorFile, base.master.actorFile]).toEqual([16500, 16502]);
    // The Special! opener travels 80 along the actor's facing; the base opener stays in place.
    const movingClips = new Map<number, AnimationClip>([16500, 16501].map(file => [file, makeMovingClip(file, 4, 0, 80)]));
    // Floor barricade along z = -500 with inward normal (0, 1) (blocking -z travel).
    const floorWall = {
      id: 902, side: 0, location: LOCATION.FLOOR, collision: "fixture" as const,
      a: { x: 400, z: -500 }, b: { x: -400, z: -500 }, normal: { x: 0, z: 1 },
      yMin: -50, yMax: 200, type: 8, flags: 0,
    };
    const runCase = (actorZ: number, specialMode: boolean) => {
      const h = createHarness({ customClips: movingClips, floorWalls: [floorWall], movesets: [benoit.moveset, combatCatalog.wrestlers[1].moveset] });
      const [actor, defender] = h.players;
      actor.body!.loc.bits = LOCATION.FLOOR;
      defender.body!.loc.bits = LOCATION.FLOOR;
      // Actor 20 toward the defender's feet (-45 along yaw 0), facing -z: the move travels toward the barricade.
      Object.assign(actor.body!.position, { x: 0, y: 0, z: actorZ });
      Object.assign(defender.body!.position, { x: 0, y: 0, z: actorZ + 20 });
      actor.body!.yaw = 180;
      defender.body!.yaw = 0;
      actor.body!.commitPose(true);
      defender.body!.commitPose(true);
      h.match.setState(defender, 49);
      defender.posture = { lying: true, faceDown: true, sitting: false };
      h.timers.extendGetUp(defender, 20);
      if (specialMode) h.spirit.set(actor, { spirit: 100, mode: "special", timer: 300 });
      expect(h.mat.requestGroundGrapple(actor, defender, h.match)).toBe(true);
      expect(h.mat.groundSnapshot(actor)).toMatchObject({ atHead: false, posture: { faceDown: true } });
      for (let tick = 0; tick < 10 && actor.state !== 85; tick++) h.ticks(1);
      return { states: [actor.state, defender.state], slot: actor.engagement?.move?.move.slot, gaps: h.missingGaps };
    };

    // Near the barricade (z=-450, -80 travel reaches past z=-500): the base slot plays, with no gap.
    expect(runCase(-450, true)).toEqual({ states: [85, 86], slot: 242, gaps: [] });
    // Open floor (z=-250): the Special! opener plays.
    expect(runCase(-250, true)).toEqual({ states: [85, 86], slot: 158, gaps: [] });
    // Without Special! the base slot plays at the barricade as before (base slots are not gated).
    expect(runCase(-450, false)).toEqual({ states: [85, 86], slot: 242, gaps: [] });
  });

  it("runs standing C-Left rollover (54/55) when supplied and flips lying faceDown posture", () => {
    const h = createHarness();
    const [actor, target] = h.players;
    h.match.setState(target, 49);
    h.timers.extendGetUp(target, 20);
    target.posture = { lying: true, faceDown: false, sitting: false };
    actor.body!.position.z = 50;

    // Missing rollover plan reports "rollover" gap without entering 80
    h.pads[0].setInput("cLeft", true);
    h.pads[0].setInput("cLeft", false);
    h.ticks(1);
    expect(h.mat.pending(actor)).toBe("rollover");
    expect(actor.state).toBe(1);

    // Supplied rollover plan plays 54/55 and flips faceDown false -> true
    h.setRolloverPlan({
      actor: { file: 11737, loop: false, rootMotion: false },
      receiver: { file: 11738, loop: false, rootMotion: false },
    });
    h.pads[0].setInput("cLeft", true);
    h.pads[0].setInput("cLeft", false);
    h.ticks(5);
    expect([actor.state, target.state]).toEqual([48, 49]);
    expect(target.posture).toEqual({ lying: true, faceDown: true, sitting: false });
  });

  it.each([79, 153])("rejects ground grapple, rollover and manual cover against state %i", targetState => {
    const h = createHarness();
    const [actor, target] = h.players;
    target.posture = { lying: true, faceDown: false, sitting: false };
    h.match.setState(target, targetState);
    actor.body!.position.z = 50;
    actor.body!.focus = target;

    expect(h.mat.requestGroundGrapple(actor, target, h.match)).toBe(false);
    expect(h.mat.requestRollover(actor, h.match)).toBe(false);
    expect(h.mat.startPin(actor, target, h.match)).toBeNull();
    expect([actor.state, target.state]).toEqual([1, targetState]);
    expect(h.match.engagements).toHaveLength(0);
    expect(h.mat.pending(actor)).toBeNull();
  });
});

function makeMovingClip(file: number, length: number, startZ: number, endZ: number, span = 25): AnimationClip {
  return {
    file,
    id: `drag-${file}`,
    length,
    playedHalfFrames: length,
    endCode: 2,
    endTurn: 0,
    locationCode: 0,
    frames: Array.from({ length: length + 1 }, (_, i) => {
      const z = startZ + (endZ - startZ) * (i / length);
      return Array.from({ length: 19 }, (_, j) => ({
        x: 0,
        y: 20,
        z: j === 4 ? z + span : (j === 7 || j === 14) ? z - span : z,
      }));
    }),
  };
}

describe("Wave 2 Stage 2B — Directed Mat eligibility hooks & MATREC groundDrag state machine", () => {
  it("releases 68/69 and directed 74/75 when pinAllowed is false, and releases submissions on tap-out when submissionAllowed is false", () => {
    const flairLike = combatCatalog.wrestlers.find(w => [...w.moveset.slots.values()].some(s => s?.master === 11760))!;
    const figure4 = [...flairLike.moveset.slots.values()].find(s => s?.master === 11760)!;
    const cont = availableAttack(flairLike.moveset, figure4.continuationSlot!, combatCatalog)!;

    // 1. pinAllowed = false releases directed 74/75 immediately to 48/49 with no defeat or gap.
    let allowPin = false;
    let allowSub = false;
    const h = createHarness({
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
      pinAllowed: () => allowPin,
      submissionAllowed: () => allowSub,
      directedRelease: true,
    });
    const [actor, receiver] = h.players;
    h.setRefereeCount(3);
    h.mat.startPinHold(actor, cont, actor, receiver, h.match);
    expect([actor.state, receiver.state]).toEqual([STATE.PIN_HOLD_ACTOR, STATE.PIN_HOLD_RECEIVER]);
    h.ticks(1);
    expect([actor.state, receiver.state]).toEqual([STATE.BACK_TO_STANCE, STATE.LYING]);
    expect(h.defeats).toHaveLength(0);
    expect(h.missingGaps).toHaveLength(0);

    // 2. When pinAllowed = true, directed 74/75 completes pinfall at refereeCount 3.
    allowPin = true;
    h.match.setState(actor, STATE.STANDING);
    h.mat.startPinHold(actor, cont, actor, receiver, h.match);
    h.ticks(1);
    expect(h.defeats).toHaveLength(1);
    expect(h.defeats[0].kind).toBe("pinfall");

    // 3. submissionAllowed = false keeps wrench damage, releases 72/73 -> 48/49 with markAfterSubmission and no defeat!
    const hSub = createHarness({
      movesets: [flairLike.moveset, combatCatalog.wrestlers[1].moveset],
      submissionAllowed: () => false,
      directedRelease: true,
    });
    const [sa, sr] = hSub.players;
    hSub.condition.set(sr, { health: 40, joints: [50, 50, 50, 0, 50] });
    hSub.spirit.set(sr, { spirit: 0, mode: "empty", timer: 300 });
    const hpBefore = hSub.condition.snapshot(sr).health;
    hSub.mat.startSubmission(sa, cont, sa, sr, hSub.match);
    hSub.ticks(HOLD_WRENCH_INTERVAL);
    expect(hSub.condition.snapshot(sr).health).toBeLessThan(hpBefore);
    expect(hSub.condition.snapshot(sr).afterSubmission).toBe(true);
    expect([sa.state, sr.state]).toEqual([STATE.BACK_TO_STANCE, STATE.LYING]);
    expect(hSub.defeats).toHaveLength(0);
  });

  it("keeps legacy () => void groundDrag callback backward compatible", () => {
    const h = createHarness();
    const [actor, target] = h.players;
    const legacyDrag = vi.fn();
    h.setGroundDrag(legacyDrag);
    h.match.setState(target, STATE.LYING);
    h.timers.extendGetUp(target, 30);
    target.posture = { lying: true, faceDown: false, sitting: false };
    actor.body!.position.z = 50;

    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(1);
    expect([actor.state, target.state]).toEqual([70, 71]);

    h.pads[0].setInput("cLeft", true);
    h.ticks(1);
    expect(legacyDrag).toHaveBeenCalledTimes(1);
    expect(h.missingGaps).toHaveLength(0);
  });

  it("executes GroundDragPlan entry -> continueWith loop cycles -> wrap-only let-go -> 70/71 decision and enforces MATREC-D5 look-ahead", () => {
    // Entry moves -10z (0 -> -10), loop moves -62z (-10 -> -72), let-go starts at loop start (-10 -> -14).
    const customClips = new Map<number, AnimationClip>([
      [12326, makeMovingClip(12326, 4, 0, -10, 20)],
      [12327, makeMovingClip(12327, 4, 0, -10, 35)],
      [12328, makeMovingClip(12328, 6, -10, -72, 20)],
      [12329, makeMovingClip(12329, 6, -10, -72, 35)],
      [12330, makeMovingClip(12330, 3, -10, -14, 20)],
      [12331, makeMovingClip(12331, 3, -10, -14, 35)],
    ]);
    const plan: GroundDragPlan = {
      entry: { actor: { file: 12326, loop: false, rootMotion: true }, receiver: { file: 12327, loop: false, rootMotion: true } },
      loop: { actor: { file: 12328, loop: false, rootMotion: true }, receiver: { file: 12329, loop: false, rootMotion: true } },
      letGo: { actor: { file: 12330, loop: false, rootMotion: true }, receiver: { file: 12331, loop: false, rootMotion: true } },
      placement: { translation: { x: 0, y: 0, z: 80 }, yaw: 0 },
      anchorReceiver: true,
      entryClearance: 16,
      lookAheadClearance: 78,
      lateralHalfWidth: 60,
    };

    const h = createHarness({ customClips });
    const [actor, target] = h.players;
    h.setGroundDrag(plan);
    h.match.setState(target, STATE.LYING);
    h.timers.extendGetUp(target, 60);
    target.posture = { lying: true, faceDown: false, sitting: false };
    // Start near center/north (receiver at z = +120, actor placed at z = +40, dragging south toward -230 -> plenty of room for 2+ cycles!).
    target.body!.position.z = 120;
    target.body!.yaw = 0;
    actor.body!.position.z = 70;
    actor.body!.yaw = 0;

    h.pads[0].setInput("a", true);
    h.pads[0].setInput("a", false);
    h.ticks(1);
    expect([actor.state, target.state]).toEqual([70, 71]);
    expect(h.mat.groundSnapshot(actor)?.phase).toBe("setup");

    // Hold C-Left through the remaining 3 ticks of the 4-tick setup -> starts drag entry at frame 0!
    h.pads[0].setInput("cLeft", true);
    h.ticks(3);
    expect(h.mat.groundSnapshot(actor)).toMatchObject({ role: "actor", phase: "dragging", drag: { phase: "entry", cycles: 0 } });
    const startActorZ = actor.body!.pelvis.z;
    const startTargetZ = target.body!.pelvis.z;
    expect(startTargetZ).toBeCloseTo(120, 3);
    expect(startActorZ).toBeCloseTo(40, 3);

    // Finish 4-tick entry -> enters loop cycle 1!
    h.ticks(4);
    expect(h.mat.groundSnapshot(actor)?.drag).toEqual({ phase: "loop", cycles: 1 });

    // Finish 6-tick loop cycle 1 while holding C-Left -> chains cycle 2 via continueWith without stepping back!
    h.ticks(6);
    expect(h.mat.groundSnapshot(actor)?.drag).toEqual({ phase: "loop", cycles: 2 });
    const afterCycle1Z = actor.body!.pelvis.z;
    expect(afterCycle1Z).toBeCloseTo(startActorZ - 10 - 62, 1);

    // Release C-Left MID-CYCLE (after 2 ticks of cycle 2): MUST NOT start let-go until cycle 2 wraps!
    h.ticks(2);
    h.pads[0].setInput("cLeft", false);
    h.ticks(1);
    expect(h.mat.groundSnapshot(actor)?.drag).toEqual({ phase: "loop", cycles: 2 });
    h.ticks(3); // completes remaining 3 ticks of 6-tick cycle 2 -> transitions to letGo at wrap!
    expect(h.mat.groundSnapshot(actor)?.drag).toEqual({ phase: "letGo", cycles: 2 });
    const afterCycle2Z = actor.body!.pelvis.z;
    expect(afterCycle2Z).toBeCloseTo(afterCycle1Z - 62, 1);

    // Finish 3-tick let-go -> returns cleanly to 70/71 post-setup decision at the dragged spot!
    h.ticks(3);
    expect([actor.state, target.state]).toEqual([70, 71]);
    expect(h.mat.groundSnapshot(actor)).toMatchObject({ phase: "decision", drag: null });
    expect(actor.body!.pelvis.z).toBeLessThan(startActorZ - 130);
    expect(target.body!.pelvis.z).toBeLessThan(startTargetZ - 130);
    expect(h.missingGaps).toHaveLength(0);

    // Next update with C-Left released executes the ground move from the new dragged spot!
    h.ticks(1);
    expect([actor.state, target.state]).toEqual([85, 86]);
  });

  it("refuses drag entry cleanly near a wall (no gap) and stops at loop wrap when look-ahead fails", () => {
    const customClips = new Map<number, AnimationClip>([
      [12326, makeMovingClip(12326, 4, 0, -10, 20)],
      [12327, makeMovingClip(12327, 4, 0, -10, 35)],
      [12328, makeMovingClip(12328, 6, -10, -72, 20)],
      [12329, makeMovingClip(12329, 6, -10, -72, 35)],
      [12330, makeMovingClip(12330, 3, -10, -14, 20)],
      [12331, makeMovingClip(12331, 3, -10, -14, 35)],
    ]);
    const plan: GroundDragPlan = {
      entry: { actor: { file: 12326, loop: false, rootMotion: true }, receiver: { file: 12327, loop: false, rootMotion: true } },
      loop: { actor: { file: 12328, loop: false, rootMotion: true }, receiver: { file: 12329, loop: false, rootMotion: true } },
      letGo: { actor: { file: 12330, loop: false, rootMotion: true }, receiver: { file: 12331, loop: false, rootMotion: true } },
      placement: { translation: { x: 0, y: 0, z: 80 }, yaw: 0 },
      anchorReceiver: true,
      entryClearance: 16,
      lookAheadClearance: 78,
      lateralHalfWidth: 60,
    };

    // 1. Entry refusal: receiver at z = -140 -> actor placed at z = -220, only 10 units from south wall (-230) < 16!
    const hRefuse = createHarness({ customClips });
    const [a1, t1] = hRefuse.players;
    hRefuse.setGroundDrag(plan);
    hRefuse.match.setState(t1, STATE.LYING);
    hRefuse.timers.extendGetUp(t1, 40);
    t1.posture = { lying: true, faceDown: false, sitting: false };
    t1.body!.position.z = -140;
    t1.body!.yaw = 0;
    a1.body!.position.z = -180;
    a1.body!.yaw = 0;

    hRefuse.pads[0].setInput("a", true);
    hRefuse.pads[0].setInput("a", false);
    hRefuse.ticks(1);
    hRefuse.pads[0].setInput("cLeft", true);
    hRefuse.ticks(4);
    // Refused cleanly: stayed in 70/71 decision, drag is null, NO gap reported!
    expect([a1.state, t1.state]).toEqual([70, 71]);
    expect(hRefuse.mat.groundSnapshot(a1)).toMatchObject({ phase: "decision", drag: null });
    expect(hRefuse.missingGaps).toHaveLength(0);

    // 2. Look-ahead stop at wrap while C-Left stays held: receiver at z = -30 -> actor at z = -110 (120 from -230 -> 1 cycle fits, 2nd fails!).
    const hStop = createHarness({ customClips });
    const [a2, t2] = hStop.players;
    hStop.setGroundDrag(plan);
    hStop.match.setState(t2, STATE.LYING);
    hStop.timers.extendGetUp(t2, 60);
    t2.posture = { lying: true, faceDown: false, sitting: false };
    t2.body!.position.z = -30;
    t2.body!.yaw = 0;
    a2.body!.position.z = -80;
    a2.body!.yaw = 0;

    hStop.pads[0].setInput("a", true);
    hStop.pads[0].setInput("a", false);
    hStop.ticks(1);
    hStop.pads[0].setInput("cLeft", true);
    hStop.ticks(3); // completes setup and starts entry at frame 0
    expect(hStop.mat.groundSnapshot(a2)?.drag).toEqual({ phase: "entry", cycles: 0 });
    hStop.ticks(4); // finishes entry -> enters cycle 1 (actor at -120, 110 from -230 >= 78)
    expect(hStop.mat.groundSnapshot(a2)?.drag).toEqual({ phase: "loop", cycles: 1 });
    hStop.ticks(6); // finishes cycle 1 (actor at -182, 48 from -230 < 78 -> look-ahead fails even with C-Left held!)
    expect(hStop.mat.groundSnapshot(a2)?.drag).toEqual({ phase: "letGo", cycles: 1 });
    hStop.ticks(3); // finishes let-go -> back to 70/71 decision; C-Left still held does not re-enter (dragRearm)
    expect([a2.state, t2.state]).toEqual([70, 71]);
    expect(hStop.mat.groundSnapshot(a2)).toMatchObject({ phase: "decision", drag: null });
    hStop.ticks(1); // still holding C-Left does NOT re-enter drag!
    expect(hStop.mat.groundSnapshot(a2)).toMatchObject({ phase: "decision", drag: null });
    expect(hStop.missingGaps).toHaveLength(0);
  });
});

describe("dive auto-pin entry (DIVES-AND-PINS-SPEC DV-D7)", () => {
  const record = combatCatalog.records.get(1617)!;
  const outcome = DIVE_OUTCOMES.get(16602)!;
  const plan = divePinPlayback(outcome.hit, outcome.cover!)!;
  function landed(options: { lyingCode?: number; pinAllowed?: () => boolean; outside?: "actor" | "receiver" } = {}) {
    const h = createHarness({ pinAllowed: options.pinAllowed });
    const [actor, receiver] = h.players;
    Object.assign(receiver.body!.position, { x: 0, y: 90, z: 0 });
    receiver.body!.yaw = 20;
    receiver.setEndPosture(options.lyingCode ?? 20);
    h.match.setState(receiver, 49);
    h.timers.extendGetUp(receiver, 400);
    // The diver's landing transform: well off the cover placement and turned away from it.
    Object.assign(actor.body!.position, { x: 90, y: 90, z: 70 });
    actor.body!.yaw = 160;
    if (options.outside) {
      const w = options.outside === "actor" ? actor : receiver;
      w.body!.loc.applyCode(2, w.body!.position);
    }
    for (const w of [actor, receiver]) w.body!.commitPose(true);
    return { h, actor, receiver };
  }

  it("builds the approach-2 plan: cover entry 16603 / 12267 without root motion, hold 12268 / 12269 on its own placement", () => {
    expect(plan).toEqual({
      actor: { file: 12268, loop: true, rootMotion: false },
      receiver: { file: 12269, loop: true, rootMotion: false },
      placement: clipDefinition(12269).placement,
      anchorReceiver: true,
      entry: { actor: { file: 16603, loop: false, rootMotion: false }, receiver: { file: 12267, loop: false, rootMotion: false } },
      entryPlacement: { translation: { x: 35, y: 0, z: 82 }, yaw: 90 },
      entryGlide: 6,
    });
  });

  it.each([
    ["face down", { lyingCode: 21 }],
    ["sitting", { lyingCode: 44 }],
    ["receiver outside", { outside: "receiver" as const }],
    ["diver outside", { outside: "actor" as const }],
    ["pinAllowed refusing", { pinAllowed: () => false }],
  ])("refuses a %s receiver without a gap or a state change", (_label, options) => {
    const { h, actor, receiver } = landed(options);
    const before = [actor.state, receiver.state, { ...actor.body!.position }, actor.body!.yaw];
    expect(h.mat.canStartDivePin(actor, receiver, h.match)).toBe(false);
    expect(h.mat.startDivePin(actor, receiver, plan, record, h.match)).toBeNull();
    expect([actor.state, receiver.state, { ...actor.body!.position }, actor.body!.yaw]).toEqual(before);
    expect(h.missingGaps).toEqual([]);
    expect(h.mat.pending(actor)).toBeNull();
    expect(h.match.engagements).toHaveLength(0);
  });

  it("reports the pin playback gap for an unplayable plan", () => {
    const { h, actor, receiver } = landed();
    const looping = { ...plan, entry: { ...plan.entry!, actor: { ...plan.entry!.actor, loop: true } } };
    expect(h.mat.canStartDivePin(actor, receiver, h.match)).toBe(true);
    expect(h.mat.startDivePin(actor, receiver, looping, record, h.match)).toBeNull();
    expect(h.missingGaps).toEqual(["pin playback"]);
    expect(h.match.engagements).toHaveLength(0);
  });

  it("anchors the receiver, glides the diver over 6 entry updates, re-aligns at the hold and kicks out or releases from it", () => {
    for (const reason of ["kickOut", "release"] as const) {
      const { h, actor, receiver } = landed();
      h.setReleasePlan(r => matReleasePlayback(h.match.engagements[0], r));
      const from = { x: actor.body!.position.x, z: actor.body!.position.z, yaw: actor.body!.yaw };
      const anchor = { ...receiver.body!.position }, anchorYaw = receiver.body!.yaw;
      expect(h.mat.canStartDivePin(actor, receiver, h.match)).toBe(true);
      expect(h.mat.startDivePin(actor, receiver, plan, record, h.match)).not.toBeNull();
      expect([actor.state, receiver.state, actor.body!.animation!.clip.file, receiver.body!.animation!.clip.file]).toEqual([68, 69, 16603, 12267]);
      // No alignment at the commit: the glide starts from the landing transform.
      expect([actor.body!.position.x, actor.body!.position.z, actor.body!.yaw]).toEqual([from.x, from.z, from.yaw]);
      expect(h.mat.pinSnapshot(actor)?.phase).toBe("entry");
      const to = anchoredActorTransform(receiver, outcome.cover!);
      h.ticks(3);
      expect(actor.body!.position.x).toBeCloseTo((from.x + to.x) / 2, 6);
      expect(actor.body!.position.z).toBeCloseTo((from.z + to.z) / 2, 6);
      expect(angleDifference(actor.body!.yaw, from.yaw + angleDifference(to.yaw, from.yaw) / 2)).toBeCloseTo(0, 6);
      h.ticks(3);
      expect(actor.body!.position.x).toBeCloseTo(to.x, 6);
      expect(actor.body!.position.z).toBeCloseTo(to.z, 6);
      expect(angleDifference(actor.body!.yaw, to.yaw)).toBeCloseTo(0, 6);
      expect(receiver.body!.position).toEqual(anchor);
      expect(receiver.body!.yaw).toBe(anchorYaw);
      h.ticks(clipDefinition(16603).length - 6);
      expect(h.mat.pinSnapshot(actor)?.phase).toBe("entry");
      expect(actor.body!.position.x).toBeCloseTo(to.x, 6);
      expect(actor.body!.position.z).toBeCloseTo(to.z, 6);
      for (let i = 0; i < 4 && h.mat.pinSnapshot(actor)?.phase === "entry"; i++) h.ticks(1);
      expect(h.mat.pinSnapshot(actor)?.phase).toBe("hold");
      expect([actor.body!.animation!.clip.file, receiver.body!.animation!.clip.file]).toEqual([12268, 12269]);
      const hold = anchoredActorTransform(receiver, plan.placement!);
      expect(actor.body!.position.x).toBeCloseTo(hold.x, 6);
      expect(actor.body!.position.z).toBeCloseTo(hold.z, 6);
      expect(angleDifference(actor.body!.yaw, hold.yaw)).toBeCloseTo(0, 6);
      expect(actor.body!.previousPosition).toEqual(actor.body!.position);
      expect(receiver.body!.position).toEqual(anchor);
      if (reason === "release") expect(h.mat.requestPinRelease(actor)).toBe(true);
      const files = reason === "kickOut" ? [12270, 12271] : [12272, 12273];
      for (let i = 0; i < 30 && actor.body!.animation!.clip.file === 12268; i++) h.ticks(1);
      expect([actor.state, receiver.state, actor.step]).toEqual([68, 69, 2]);
      expect([actor.body!.animation!.clip.file, receiver.body!.animation!.clip.file]).toEqual(files);
      expect(h.mat.pinSnapshot(actor)?.releaseReason).toBe(reason);
      for (let i = 0; i < 70 && actor.engagement; i++) h.ticks(1);
      expect([actor.state, receiver.state]).toEqual([reason === "kickOut" ? 49 : 48, 49]);
      expect(h.missingGaps).toEqual([]);
    }
  });
});

describe("CONTINUATION-SEAMS-AND-GROUND-REVERSALS-SPEC runtime data", () => {
  it("CS-D7 kneels at the measured class distances", async () => {
    const { groundClassPlacement } = await import("../../src/game/combat/matRules");
    const z = (atHead: boolean, sitting: boolean, faceDown: boolean) =>
      groundClassPlacement(atHead, { lying: true, sitting, faceDown }).translation.z;
    expect([z(true, false, false), z(true, false, true), z(false, false, false), z(false, false, true),
      z(true, true, false), z(true, true, true), z(false, true, false), z(false, true, true)])
      .toEqual([100, 110, 140, 140, 80, 110, 130, 100]);
  });

  // VPG design: GROUND-MOVES-REMAINING-SPEC GM-D3 adds Ultimate Punching (15879 -> 15881): 23 -> 24.
  // VPG design: WHIP-PERCH-POLISH-SPEC WP-D4 adds the whip holds 3133, 3363, 3483 and the Choke Lift's 3203: 24 -> 28.
  it("CS-D1 keeps the 28 fitted continuation parents apart from the same-take parents", async () => {
    const { fittedContinuationParents, sameTakeContinuationParents } = await import("../../src/data/combat/pairedHandoffs");
    let count = 0;
    for (const [file, parents] of fittedContinuationParents) for (const parent of parents.keys()) {
      count++;
      expect(sameTakeContinuationParents.get(file)?.has(parent) ?? false, `${parent}->${file}`).toBe(false);
    }
    expect(count).toBe(28);
    expect(fittedContinuationParents.get(15881)).toEqual(new Map([[15879, null]]));
    expect(fittedContinuationParents.get(14840)).toEqual(new Map([[14838, null]]));
    expect(fittedContinuationParents.get(14855)).toEqual(new Map([[14853, null]]));
    expect(fittedContinuationParents.get(14999)).toEqual(new Map([[14997, null]]));
    expect(fittedContinuationParents.get(13807)).toEqual(new Map([
      [13805, null], [14869, { translation: { x: 13, y: 0, z: 29 }, yaw: 172.7 }],
    ]));
  });
});
