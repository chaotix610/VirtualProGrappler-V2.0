/**
 * Executable specification for M10 CPU AI Core (CPU-SPEC M10-01–M10-05).
 * File: tests/combat/cpuPolicy.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { movementData, ringGeometry } from "../../src/data/combat/movement";
import {
  buildCapabilityCertificate, cornerDiagonalBits, emptyCertificate, gesture, gestureSamples, legalActions,
} from "../../src/game/combat/cpu/actions";
import { CpuController } from "../../src/game/combat/cpu/controller";
import {
  chooseCertifiedMidSide, INITIAL_NAVIGATION_STATE, STUCK_WINDOW_UPDATES, stepNavigation, TANGENT_UPDATES,
} from "../../src/game/combat/cpu/navigation";
import { PerceptionAdapter, PerceptionObserver } from "../../src/game/combat/cpu/perception";
import {
  CPU_PRESETS, CPU_SEED_MIX, CPU_STREAM_BASE, createCpuRng, cpuSeed, cpuStream, decidePolicy, INITIAL_POLICY_STATE,
  MAX_CONSECUTIVE_GROUND_STRIKES, PICK_UP_COOLDOWN_UPDATES, policyChance, policyPickUniform, ROLLOVER_COOLDOWN_UPDATES,
  sortLockupPicks,
} from "../../src/game/combat/cpu/policy";
import type {
  CapabilityCertificate, CpuDifficulty, MemberFacts, PerceptionFacts,
} from "../../src/game/combat/cpu/types";
import { toRouterLayout, WriterCoordinator } from "../../src/game/combat/cpu/writers";
import type { EffectiveWriter, RouterSessionPort, RouterWriter } from "../../src/game/combat/cpu/writers";
import { InputRouter } from "../../src/game/InputRouter";
import { BUTTON, STICK_LIMIT } from "../../src/game/combat/input/buttons";
import { EMPTY_PAD, HOLD_UPDATES } from "../../src/game/combat/input/inputWords";
import type { PadSnapshot } from "../../src/game/combat/input/inputWords";
import { LOCATION, MAT_HEIGHT } from "../../src/game/combat/location";
import { Locomotion } from "../../src/game/combat/locomotion";
import type { NavigationGeometry } from "../../src/game/combat/locomotion";
import { Match } from "../../src/game/combat/Match";
import { DEFAULT_RNG_STREAM, SeededRng } from "../../src/game/combat/rng";
import { StateRegistry } from "../../src/game/combat/stateRegistry";
import { STATE } from "../../src/game/combat/types";
import type { Wrestler } from "../../src/game/combat/Wrestler";
import type { AnimationClip, ClipLibrary } from "../../src/game/combat/animation";

function dummyClips(): ClipLibrary {
  return {
    get(file: number): AnimationClip {
      return {
        file, id: `c-${file}`, length: 4, playedHalfFrames: 4, endCode: 2, endTurn: 0, locationCode: 0,
        frames: Array.from({ length: 5 }, () => Array.from({ length: 19 }, (_, j) => ({
          x: 0, y: 20, z: j === 4 ? 40 : (j === 7 || j === 14) ? -40 : 0,
        }))),
      };
    },
  };
}

function defaultNavGeometry(): NavigationGeometry {
  const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips: dummyClips() });
  return motion.navigationGeometry();
}

function makeMember(overrides: Partial<MemberFacts> = {}): MemberFacts {
  return Object.freeze({
    index: 0,
    available: true,
    attackable: true,
    position: Object.freeze({ x: 0, y: MAT_HEIGHT, z: 0 }),
    pelvis: Object.freeze({ x: 0, y: MAT_HEIGHT + 20, z: 0 }),
    head: Object.freeze({ x: 0, y: MAT_HEIGHT + 20, z: 40 }),
    feet: Object.freeze({ x: 0, y: MAT_HEIGHT + 20, z: -40 }),
    yaw: 0,
    surface: "ring",
    baseSide: 0,
    touchedWalls: Object.freeze([]),
    leaf: 1,
    posture: Object.freeze({ lying: false, faceDown: false, sitting: false }),
    cornerPose: false,
    health: 255,
    maxHealth: 255,
    bleeding: false,
    ko: false,
    spirit: 50,
    spiritMode: "normal",
    visible: Object.freeze({ actionId: 1, phase: "stance", approaching: false, running: null, key: "1:stance" }),
    ...overrides,
  });
}

function makeFacts(overrides: Partial<PerceptionFacts> = {}): PerceptionFacts {
  const self = overrides.self ?? makeMember({ index: 1, pelvis: { x: 0, y: 110, z: 0 }, position: { x: 0, y: 90, z: 0 }, yaw: 0 });
  const focus = overrides.focus === undefined
    ? makeMember({ index: 0, pelvis: { x: 0, y: 110, z: 80 }, position: { x: 0, y: 90, z: 80 }, yaw: 180 })
    : overrides.focus;
  return Object.freeze({
    tick: 0,
    selfIndex: self.index,
    focusIndex: focus ? focus.index : null,
    self,
    focus,
    engagement: null,
    director: null,
    affordances: Object.freeze({ contacts: Object.freeze([]), corner: null, apron: null, committed: false }),
    ...overrides,
  });
}

function fullCertificate(overrides: { submissionCrawlSupported?: boolean; perch?: boolean } = {}): CapabilityCertificate {
  // Include typical front/back/corner/apron slots so projectLockupPick populates picks.
  const caps = new Set<number>([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55,
    56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81,
    120, 121, 122, 124, 125, 126, 127, 130, 131, 132, 133, 135, 137,
    144, 145, 146, 147, 148, 149, 150, 151,
    236, 240, 244, 248,
  ]);
  return buildCapabilityCertificate({
    key: "test-full",
    capabilities: caps,
    slotCertified: slot => caps.has(slot),
    strikes: [
      { strength: "weak", direction: "none", branches: [1] },
      { strength: "strong", direction: "none", branches: [5] },
    ],
    runningStrike: true,
    runningEvade: { r: true, l: true },
    grabs: { front: true, back: true, corner: true, backCorner: true, apron: true },
    lockupRelease: { front: true, back: true, corner: true, backCorner: true, apron: true },
    frontWhip: true,
    groundOpeners: [{ atHead: true, faceDown: false, sitting: false, slot: 236 }],
    rollover: true,
    taunts: { standing: true, corner: true, apron: true, perch: overrides.perch ?? true },
    transits: { leaveRing: true, enterRing: true, slideIn: true },
    defense: { guard: true, grappleBlock: true, lockupRoll: true, groundRoll: true, dazedRoll: true },
    mash: {
      stun: true, pin: true, pinHold: true, submissionNoCrawl: true,
      submissionCrawlSupported: overrides.submissionCrawlSupported ?? false,
    },
  });
}

describe("M10-02 — Private RNG stream isolation & exact SeededRng compatibility", () => {
  it("preserves exact default PCG32 stream 54 output and isolates per-index CPU streams", () => {
    const combatDefault = new SeededRng(42n);
    const combatExplicit = new SeededRng(42n, DEFAULT_RNG_STREAM);
    expect(combatDefault.stream).toBe(54n);
    expect(Array.from({ length: 6 }, () => combatDefault.nextUint32())).toEqual([
      0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e,
    ]);
    expect(Array.from({ length: 6 }, () => combatExplicit.nextUint32())).toEqual([
      0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e,
    ]);

    expect(cpuSeed(42n)).toBe((42n ^ CPU_SEED_MIX) & ((1n << 64n) - 1n));
    expect(cpuStream(0)).toBe(CPU_STREAM_BASE);
    expect(cpuStream(1)).toBe(CPU_STREAM_BASE + 1n);

    const cpu0 = createCpuRng(42n, 0);
    const cpu1 = createCpuRng(42n, 1);
    const seq0 = Array.from({ length: 8 }, () => cpu0.nextUint32());
    const seq1 = Array.from({ length: 8 }, () => cpu1.nextUint32());
    expect(seq0).not.toEqual(seq1);
    expect(() => new SeededRng(42n, -1n)).toThrow(RangeError);
    expect(() => new SeededRng(42n, 1n << 63n)).toThrow(RangeError);
  });

  it("consumes zero RNG draws on degenerate probabilities/singletons and uses draw < threshold / below(n)", () => {
    const rng = createCpuRng(42n, 1);
    const drawSpy = vi.spyOn(rng, "draw");
    const belowSpy = vi.spyOn(rng, "below");

    expect(policyChance(rng, 0)).toBe(false);
    expect(policyChance(rng, 1000)).toBe(true);
    expect(policyPickUniform(rng, [])).toBeNull();
    expect(policyPickUniform(rng, ["only"])).toBe("only");
    expect(drawSpy).not.toHaveBeenCalled();
    expect(belowSpy).not.toHaveBeenCalled();

    drawSpy.mockReturnValueOnce(499).mockReturnValueOnce(500);
    expect(policyChance(rng, 500)).toBe(true);
    expect(policyChance(rng, 500)).toBe(false);
    expect(drawSpy).toHaveBeenCalledTimes(2);

    belowSpy.mockReturnValueOnce(2);
    expect(policyPickUniform(rng, ["a", "b", "c"])).toBe("c");
    expect(belowSpy).toHaveBeenCalledWith(3);
  });
});

describe("M10-01 — Writer handoff, coalescing, invalidation, rerun & state-163 suppression", () => {
  function fakeRouter(initial: readonly RouterWriter[]) {
    let layout: readonly RouterWriter[] = initial;
    const invalid = new Set<number>();
    const humanPads = Array.from({ length: 4 }, (): PadSnapshot => EMPTY_PAD);
    const router: RouterSessionPort = {
      sourceFor: (i: number) => ({
        sample: () => {
          const w = layout[i];
          return w?.kind === "human" ? humanPads[w.slot] : EMPTY_PAD;
        },
      }),
      setWriters: (next: readonly RouterWriter[]) => {
        for (let i = 0; i < next.length; i++) {
          const a = layout[i], b = next[i];
          if (a.kind !== b.kind || (a.kind === "human" && b.kind === "human" && a.slot !== b.slot)) {
            invalid.add(i);
          }
        }
        layout = next;
      },
      prepareUpdate: () => {
        const out = [...invalid].sort((a, b) => a - b);
        invalid.clear();
        return out;
      },
    };
    return { router, humanPads, getRouterLayout: () => layout };
  }

  it("handles all 6 directed transitions, coalesced bursts, Idle<->CPU invalidation, neutral first CPU sample, state 163 and reruns", () => {
    const { router, humanPads, getRouterLayout } = fakeRouter([{ kind: "human", slot: 0 }, { kind: "idle" }]);
    const cpuCalls: { index: number; tick: number; difficulty: CpuDifficulty }[] = [];
    const invalidations: { index: number; newlyAcquiredCpu: boolean; next: EffectiveWriter }[] = [];
    const cancelled: number[] = [];

    const padA: PadSnapshot = Object.freeze({ down: BUTTON.A, pressed: BUTTON.A, stick: Object.freeze({ x: 0, y: 0 }) });
    const coordinator = new WriterCoordinator(
      [{ kind: "human", slot: 0 }, { kind: "idle" }],
      {
        router,
        onCpuTurn: (w, m, difficulty) => {
          cpuCalls.push({ index: w.index, tick: m.tick, difficulty });
          return padA;
        },
        onInvalidate: (index, newlyAcquiredCpu, next) => {
          invalidations.push({ index, newlyAcquiredCpu, next });
        },
      },
    );

    const states = new StateRegistry();
    states.define({ id: STATE.STANDING, name: "standing", parent: "Control", update() {} });
    states.define({ id: 163, name: "suppressed", parent: "OutOfScope", update() {} });
    const match = new Match({ seed: 42n, states });
    const p0 = match.addWrestler({ source: coordinator.sourceFor(0), control: coordinator.controlFor(0), state: STATE.STANDING });
    const p1 = match.addWrestler({ source: coordinator.sourceFor(1), control: coordinator.controlFor(1), state: STATE.STANDING });

    // Stable adapters bound at construction: idle uses "human" non-CPU path!
    expect(p0.control.kind).toBe("human");
    expect(p1.control.kind).toBe("human");

    // Validation checks: duplicate slot, wrong arity, unsupported phase, inside Match.update().
    expect(() => coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "human", slot: 0 }])).toThrow(RangeError);
    expect(() => coordinator.setWriters([{ kind: "human", slot: 0 }])).toThrow(RangeError);
    coordinator.setUpdating(true);
    expect(() => coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "normal" }])).toThrow(/outside Match.update/);
    coordinator.setUpdating(false);

    // Same-mode + same-preset is a no-op!
    expect(coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "idle" }])).toBe(false);

    // Transition 1: Idle -> CPU (router sees idle on both sides, P0 untouched, P1 invalidated!).
    expect(coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "normal" }])).toBe(true);
    expect(toRouterLayout(coordinator.requested)).toEqual([{ kind: "human", slot: 0 }, { kind: "idle" }]);
    expect(getRouterLayout()).toEqual([{ kind: "human", slot: 0 }, { kind: "idle" }]);
    // Active layout stays frozen until prepareUpdate!
    expect(p1.control.kind).toBe("human");

    const inv1 = coordinator.prepareUpdate(match, w => cancelled.push(w.index));
    expect(inv1).toEqual([1]);
    expect(cancelled).toEqual([1]);
    expect(invalidations).toEqual([{ index: 1, newlyAcquiredCpu: true, next: { kind: "cpu", difficulty: "normal" } }]);
    expect(p1.control.kind).toBe("cpu");

    // Tick 0: CPU writes padA; sampleCount increments by 1.
    match.update();
    expect(cpuCalls).toEqual([{ index: 1, tick: 0, difficulty: "normal" }]);
    expect(p1.pad.down).toBe(BUTTON.A);

    // Tick 1 with state 163: CPU hook suppressed; buffer starts neutral -> NEVER replays padA!
    match.setState(p1, 163);
    match.update();
    expect(cpuCalls).toHaveLength(1);
    expect(p1.pad.down).toBe(0);
    expect(p1.pad.pressed).toBe(0);

    // Tick 2 with rerun flag: planner runs once on normal turn, rerun reuses sampled word!
    match.setState(p1, STATE.STANDING);
    const statesBefore = states.get(STATE.STANDING);
    let runs = 0;
    const rerunStates = new StateRegistry();
    rerunStates.define({
      id: STATE.STANDING, name: "standing", parent: "Control",
      update(w) { runs++; if (w.index === 1 && runs === 1) w.rerun = true; },
    });
    const m2 = new Match({ seed: 42n, states: rerunStates });
    const w0 = m2.addWrestler({ source: coordinator.sourceFor(0), control: coordinator.controlFor(0), state: STATE.STANDING });
    const w1 = m2.addWrestler({ source: coordinator.sourceFor(1), control: coordinator.controlFor(1), state: STATE.STANDING });
    void w0;
    void statesBefore;
    cpuCalls.length = 0;
    coordinator.prepareUpdate(m2);
    m2.update();
    expect(cpuCalls).toHaveLength(1);
    expect(w1.input.sampleCount).toBe(1);

    // Burst before one update: CPU -> Controller 2 -> Idle -> CPU(hard) coalesces to final layout & invalidates P1!
    invalidations.length = 0;
    expect(coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "human", slot: 1 }])).toBe(true);
    expect(coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "idle" }])).toBe(true);
    expect(coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }])).toBe(true);
    expect(coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }])).toBe(false);
    const invBurst = coordinator.prepareUpdate(match);
    expect(invBurst).toEqual([1]);
    expect(invalidations[0]).toEqual({ index: 1, newlyAcquiredCpu: true, next: { kind: "cpu", difficulty: "hard" } });

    // Transition back to Controller 2 reads human pad slot 1 and turns off CPU control!
    humanPads[1] = Object.freeze({ down: BUTTON.B, pressed: BUTTON.B, stick: Object.freeze({ x: 0, y: 0 }) });
    coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "human", slot: 1 }]);
    expect(coordinator.prepareUpdate(match)).toEqual([1]);
    expect(p1.control.kind).toBe("human");
    const countBefore = p1.input.sampleCount;
    match.update();
    expect(p1.pad.down).toBe(BUTTON.B);
    expect(p1.input.sampleCount).toBe(countBefore + 1);
  });

  it("wires cleanly with real InputRouter and requires release/center when returning to Controller 2 without rearming P1", () => {
    const target = new EventTarget();
    let pad2Buttons = [{ pressed: true, value: 1 }];
    let rafCb: FrameRequestCallback | undefined;
    const tickRaf = (ts: number) => { rafCb?.(ts); };
    const router = new InputRouter({
      window: target,
      document: target,
      hidden: () => false,
      gamepads: () => [{
        index: 0, id: "Pad2", connected: true, mapping: "standard",
        buttons: Array.from({ length: 16 }, (_, i) => (i === 0 ? pad2Buttons[0] : { pressed: false, value: 0 })) as unknown as readonly GamepadButton[],
        axes: [0, 0, 0, 0],
      }],
      requestFrame: cb => { rafCb = cb; return 1; },
      cancelFrame: () => {},
    });
    router.start();
    const gp = router.devices().gamepads[0].device;
    expect(router.assignDevice(1, gp).ok).toBe(true);
    const session = router.beginMatch([{ kind: "human", slot: 0 }, { kind: "idle" }], () => false);
    const coordinator = new WriterCoordinator(
      [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "normal" }],
      {
        router: session as unknown as RouterSessionPort,
        onCpuTurn: () => EMPTY_PAD,
      },
    );
    const states = new StateRegistry();
    states.define({ id: STATE.STANDING, name: "standing", parent: "Control", update() {} });
    const match = new Match({ seed: 1n, states });
    match.addWrestler({ source: coordinator.sourceFor(0), control: coordinator.controlFor(0), state: STATE.STANDING });
    const p1 = match.addWrestler({ source: coordinator.sourceFor(1), control: coordinator.controlFor(1), state: STATE.STANDING });

    // Consume initial launch rearm from beginMatch (P1 human slot 0; P2 was idle) before testing isolated P2 switch.
    expect(coordinator.prepareUpdate(match)).toEqual([0]);

    // Switch P2 from CPU to Controller 2 while button 0 is ALREADY held -> blocked until released, P1 NOT rearmed!
    coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "human", slot: 1 }]);
    expect(coordinator.prepareUpdate(match)).toEqual([1]);
    tickRaf(16);
    match.update();
    expect(p1.pad.down).toBe(0);

    // Release button 0, scan, then press fresh -> activates cleanly!
    pad2Buttons = [{ pressed: false, value: 0 }];
    tickRaf(32);
    pad2Buttons = [{ pressed: true, value: 1 }];
    tickRaf(48);
    match.update();
    expect(p1.pad.down).not.toBe(0);

    session.dispose();
    router.dispose();
  });
});

describe("M10-03 — Perception freezing, hidden-field exclusion & capability certificates", () => {
  it("freezes CpuPerception deeply, masks pending 34/80 and frame-0 attacks, hides opponent specialAtGrab and resets pairAge on phase change", () => {
    const adapter = new PerceptionAdapter();
    const observer = new PerceptionObserver();
    const cert = fullCertificate();
    const states = new StateRegistry();
    for (const id of [1, 34, 35, 80, 81, 82]) {
      states.define({ id, name: `s${id}`, parent: id >= 81 ? "Engaged.LockUp" : "Control", paired: id >= 81, update() {} });
    }
    const match = new Match({ seed: 42n, states });
    const p0 = match.addWrestler({ state: 1, body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
    const p1 = match.addWrestler({ state: 1, body: { position: { x: 0, y: 90, z: 70 }, yaw: 180, speed: 2, movementStyle: 0 } });
    p1.body!.focus = p0;
    p0.body!.focus = p1;

    // Put opponent p0 in unresolved state 34 (frame 0) -> must read as stance with no strength/slot leak!
    match.setState(p0, 34);
    p0.frame = 0;
    const ports = {
      condition: () => ({ health: 255, maxHealth: 255, bleeding: false, ko: false, spirit: 50, spiritMode: "normal" as const }),
      selectionPending: (w: Wrestler) => w.state === 34 && w.frame === 0,
      lockupPhase: (pair: NonNullable<Wrestler["engagement"]>) => Object.freeze({
        phase: "picking" as const,
        positionAge: 6,
        variant: Object.freeze({ ...pair.hold }),
      }),
    };

    const hiddenFacts = adapter.snapshotFacts(p1, match, ports);
    const hiddenPerc = observer.perceive(hiddenFacts, cert);
    expect(Object.isFrozen(hiddenPerc)).toBe(true);
    expect(Object.isFrozen(hiddenPerc.self)).toBe(true);
    expect(Object.isFrozen(hiddenPerc.actions)).toBe(true);
    expect(hiddenPerc.focus?.leaf).toBe(1);
    expect(hiddenPerc.visibleAction.focus?.actionId).toBe(1);
    expect(hiddenPerc.visibleAction.focus?.phase).toBe("stance");

    // Once p0 advances past frame 0 into committed strike, focus becomes visibly attacking.
    p0.frame = 2;
    const visiblePerc = observer.perceive(adapter.snapshotFacts(p1, match, ports), cert);
    expect(visiblePerc.visibleAction.focus?.phase).toBe("attack");
    expect(visiblePerc.visibleAction.focus?.token).toBeGreaterThan(hiddenPerc.visibleAction.focus!.token);

    // Pair with opponent as actor: receiver must NOT see opponent's specialAtGrab or reversal flags!
    const pair = match.pair("lockup", p0, 81, p1, 82);
    pair.hold.strong = true;
    pair.hold.specialAtGrab = true;
    pair.hold.specialRequested = true;
    pair.reversal.rolled = true;
    pair.reversal.reversed = true;
    const receiverPerc = observer.perceive(adapter.snapshotFacts(p1, match, ports), cert);
    expect(receiverPerc.engagement?.role).toBe("receiver");
    expect(receiverPerc.engagement?.specialAtGrab).toBeNull();
    expect("reversal" in (receiverPerc.engagement as object)).toBe(false);
    expect("specialRequested" in (receiverPerc.engagement as object)).toBe(false);

    // Own actor pair DOES see recorded public specialAtGrab.
    const actorObserver = new PerceptionObserver();
    const actorPerc = actorObserver.perceive(adapter.snapshotFacts(p0, match, ports), cert);
    expect(actorPerc.engagement?.role).toBe("actor");
    expect(actorPerc.engagement?.specialAtGrab).toBe(true);
  });

  it("advertises certified whip options only for front and anchored front-corner holds", () => {
    const certificate = buildCapabilityCertificate({
      key: "whips", capabilities: new Set(), slotCertified: () => false,
      frontWhip: true, cornerWhip: true, mash: { submissionCrawlSupported: false },
    });
    expect(certificate.lockupPicks.map(pick => [pick.variant, pick.strong, pick.button, pick.option])).toEqual([
      ["front", false, BUTTON.C_DOWN, [11, 12]], ["front", true, BUTTON.C_DOWN, [11, 12]],
      ["corner", false, BUTTON.C_DOWN, [11, 12]], ["corner", true, BUTTON.C_DOWN, [11, 12]],
    ]);
    expect(certificate.lockupPicks.every(pick => !(pick.button & BUTTON.C_LEFT))).toBe(true);

    for (const [back, corner, apron, anchor, expected] of [
      [false, false, false, null, "pick:front:whip"], [true, false, false, null, null],
      [false, true, false, 0, "pick:corner:whip"], [false, true, false, null, null],
      [true, true, false, 0, null], [false, false, true, null, null],
    ] as const) {
      const facts = makeFacts({
        self: makeMember({ index: 1, leaf: 81 }),
        engagement: {
          id: 1, kind: "lockup", actorIndex: 1, receiverIndex: 0, phase: "picking", corner: anchor,
          variant: { front: !back && !corner && !apron, back, corner, apron, strong: false },
          specialAtGrab: false, holdKind: null, noCrawl: null,
        },
      });
      expect(legalActions(facts, certificate).map(action => action.id)).toEqual(expected ? [expected] : []);
    }
  });

  it("enforces certificate exclusions: uncertified corner slots, grab coverage, unassigned apron Special!, floor-to-floor grabs, drag and crawl-capable mash (both modes)", () => {
    // Uncertified corner slots and no corner release keep corner grab ineligible; unassigned apron special 147/151 is never advertised.
    const caps = new Set<number>([123, 128, 134, 136, 138, 146, 150, 56, 70]);
    const restricted = buildCapabilityCertificate({
      key: "restricted",
      capabilities: caps,
      slotCertified: slot => ![123, 128, 134, 136, 138].includes(slot),
      grabs: { front: true, corner: true, apron: true },
      lockupRelease: { front: true, corner: false, apron: true },
      mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: false },
    });
    expect(restricted.lockupPicks.some(p => [123, 128, 134, 136, 138].includes(p.slot ?? -1))).toBe(false);
    expect(restricted.lockupRelease.corner).toBe(false);
    expect(restricted.grabs.corner).toBe(false);
    expect(restricted.lockupPicks.some(p => p.variant === "apron" && p.special)).toBe(false);

    // Certified corner routes + front-corner release + cornerWhip are admitted via per-route certification.
    const cornerCertified = buildCapabilityCertificate({
      key: "corner-certified",
      capabilities: caps,
      slotCertified: () => true,
      requiresCornerAnchor: slot => [123, 128, 134, 136, 138].includes(slot),
      grabs: { front: true, corner: true, apron: true },
      lockupRelease: { front: true, corner: true, apron: true },
      cornerWhip: true,
      mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: false },
    });
    expect(cornerCertified.lockupRelease.corner).toBe(true);
    expect(cornerCertified.grabs.corner).toBe(true);
    expect(cornerCertified.lockupPicks.some(p => p.slot === 123 && p.cornerAnchorOnly)).toBe(true);
    expect(cornerCertified.lockupPicks.some(p => p.variant === "corner" && p.option !== null && p.cornerAnchorOnly)).toBe(true);
    expect(cornerCertified.lockupPicks.some(p => p.variant === "apron" && p.special)).toBe(false);

    // Floor-to-floor standing grab is forbidden even with a full certificate!
    const full = fullCertificate();
    const floorFacts = makeFacts({
      self: makeMember({ index: 1, surface: "floor", pelvis: { x: 0, y: 20, z: 300 }, yaw: 0 }),
      focus: makeMember({ index: 0, surface: "floor", pelvis: { x: 0, y: 20, z: 360 }, yaw: 180 }),
    });
    expect(legalActions(floorFacts, full).some(a => a.cls === "grapple")).toBe(false);

    // Ground grapple actor in 70 never emits C-Left (ground drag).
    const ground70 = makeFacts({
      self: makeMember({ index: 1, leaf: 70 }),
      engagement: {
        id: 5, kind: "ground", actorIndex: 1, receiverIndex: 0, phase: "decision",
        variant: { front: true, back: false, corner: false, apron: false, strong: false },
        specialAtGrab: false, holdKind: null, noCrawl: null,
      },
    });
    expect(legalActions(ground70, full)).toEqual([]);

    // Submission 73 crawl-capable: BOTH modes tested (CPU-D6 & MATREC-D7)!
    const crawlSubFacts = makeFacts({
      self: makeMember({ index: 1, leaf: 73 }),
      engagement: {
        id: 9, kind: "submission", actorIndex: 0, receiverIndex: 1, phase: "hold",
        variant: { front: true, back: false, corner: false, apron: false, strong: false },
        specialAtGrab: null, holdKind: "submission", noCrawl: false,
      },
    });
    const nav = defaultNavGeometry();
    // Mode 1: submissionCrawlSupported = false -> stays neutral, withheld reason recorded!
    const cpuNoCrawl = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "hard" });
    const padNoCrawl = cpuNoCrawl.step(crawlSubFacts, fullCertificate({ submissionCrawlSupported: false }), nav);
    expect(padNoCrawl).toEqual(EMPTY_PAD);
    expect(cpuNoCrawl.diagnostic().withheld).toBe("submission-crawl-unsupported");

    // Mode 2: submissionCrawlSupported = true -> legally mashes B on 73 at preset cadence!
    const cpuWithCrawl = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "hard" });
    const certCrawl = fullCertificate({ submissionCrawlSupported: true });
    const padCrawl0 = cpuWithCrawl.step({ ...crawlSubFacts, tick: 0 }, certCrawl, nav);
    expect(padCrawl0.down).toBe(BUTTON.B);
    expect(padCrawl0.pressed).toBe(BUTTON.B);
    // Next tick is release sample (0), tick 2 is cadence wait (0), tick 3 is next B press (interval = 3)!
    expect(cpuWithCrawl.step({ ...crawlSubFacts, tick: 1 }, certCrawl, nav).pressed).toBe(0);
    expect(cpuWithCrawl.step({ ...crawlSubFacts, tick: 2 }, certCrawl, nav).pressed).toBe(0);
    expect(cpuWithCrawl.step({ ...crawlSubFacts, tick: 3 }, certCrawl, nav).pressed).toBe(BUTTON.B);

    // noCrawl = true ALWAYS allows mashing even when submissionCrawlSupported = false!
    const noCrawlSubFacts: PerceptionFacts = {
      ...crawlSubFacts,
      engagement: { ...crawlSubFacts.engagement!, noCrawl: true },
    };
    expect(legalActions(noCrawlSubFacts, fullCertificate({ submissionCrawlSupported: false })).some(a => a.cls === "mash")).toBe(true);
  });
});

describe("M10-04 / M10-05 — Gestures, presets, delayed single-attempt reactions, perch 233 & navigation", () => {
  it("matches the exact M10-05 + Batch 3/4 Easy / Normal / Hard policy table", () => {
    expect(CPU_PRESETS.easy).toEqual({
      difficulty: "easy", decisionCadence: 12, reactionDelay: 8, guardEvade: 220, timedCounter: 100,
      strongPreference: 200, grapplePreference: 300, runPreference: 150, mashInterval: 9, tauntOpportunity: 130, specialPreference: 500,
      runningGrapple: 250, runningGroundStrike: 500, pickUpOpportunity: 120, matRollOpportunity: 150,
    });
    expect(CPU_PRESETS.normal).toEqual({
      difficulty: "normal", decisionCadence: 8, reactionDelay: 5, guardEvade: 480, timedCounter: 300,
      strongPreference: 400, grapplePreference: 450, runPreference: 275, mashInterval: 6, tauntOpportunity: 100, specialPreference: 750,
      runningGrapple: 400, runningGroundStrike: 650, pickUpOpportunity: 200, matRollOpportunity: 300,
    });
    expect(CPU_PRESETS.hard).toEqual({
      difficulty: "hard", decisionCadence: 5, reactionDelay: 3, guardEvade: 660, timedCounter: 520,
      strongPreference: 550, grapplePreference: 600, runPreference: 400, mashInterval: 3, tauntOpportunity: 80, specialPreference: 900,
      runningGrapple: 550, runningGroundStrike: 800, pickUpOpportunity: 280, matRollOpportunity: 450,
    });
  });

  it("emits exact 1-sample tap, 8-sample hold, neutral-flushed R release, Special! combo and centered taunt recipes", () => {
    const tap = gestureSamples(gesture("tap", BUTTON.B, { direction: BUTTON.UP }));
    expect(tap).toHaveLength(2);
    expect(tap[0]).toEqual({ down: BUTTON.B | BUTTON.UP, pressed: BUTTON.B, stick: { x: 0, y: 0 } });
    expect(tap[1]).toEqual({ down: BUTTON.UP, pressed: 0, stick: { x: 0, y: 0 } });

    const hold = gestureSamples(gesture("hold", BUTTON.A, { direction: BUTTON.LEFT }));
    expect(hold).toHaveLength(HOLD_UPDATES + 1);
    expect(hold[0]).toEqual({ down: BUTTON.A | BUTTON.LEFT, pressed: BUTTON.A, stick: { x: 0, y: 0 } });
    for (let i = 1; i < HOLD_UPDATES; i++) {
      expect(hold[i]).toEqual({ down: BUTTON.A | BUTTON.LEFT, pressed: 0, stick: { x: 0, y: 0 } });
    }
    expect(hold[HOLD_UPDATES]).toEqual(EMPTY_PAD);

    const rTap = gestureSamples(gesture("rTap", BUTTON.R));
    expect(rTap).toEqual([EMPTY_PAD, { down: BUTTON.R, pressed: BUTTON.R, stick: { x: 0, y: 0 } }, EMPTY_PAD]);

    const special = gestureSamples(gesture("combo", BUTTON.A, { stick: { x: 0, y: STICK_LIMIT }, lead: 1 }));
    expect(special).toEqual([
      EMPTY_PAD,
      { down: BUTTON.A, pressed: BUTTON.A, stick: { x: 0, y: STICK_LIMIT } },
      EMPTY_PAD,
    ]);

    const taunt = gestureSamples(gesture("stick", 0, { stick: { x: 0, y: STICK_LIMIT } }));
    expect(taunt).toEqual([
      { down: 0, pressed: 0, stick: { x: 0, y: STICK_LIMIT } },
      EMPTY_PAD,
    ]);
  });

  it("executes the full certified top-rope 233 perch taunt -> R+C-Down climb-down sequence without diving", () => {
    const controller = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "hard" });
    const cert = fullCertificate({ perch: true });
    const nav = defaultNavGeometry();

    // Climbing up (state 10, phase "climb"): must hold C-Down!
    const climbPad = controller.step(makeFacts({
      tick: 10,
      self: makeMember({ index: 1, leaf: 10, surface: "turnbuckle", visible: { actionId: 10, phase: "climb", approaching: false, running: null, key: "10:climb:s0" } }),
    }), cert, nav);
    expect(climbPad.down).toBe(BUTTON.C_DOWN);
    expect(climbPad.stick).toEqual({ x: 0, y: 0 });

    // Stable perch (state 10, phase "perch") before taunt: tilts stick up while keeping C-Down held!
    const perchTilt = controller.step(makeFacts({
      tick: 11,
      self: makeMember({ index: 1, leaf: 10, surface: "turnbuckle", visible: { actionId: 10, phase: "perch", approaching: false, running: null, key: "10:perch:s3" } }),
    }), cert, nav);
    expect(perchTilt.down).toBe(BUTTON.C_DOWN);
    expect(perchTilt.stick.y).toBe(STICK_LIMIT);

    // During taunt (state 10, phase "taunt"): centers stick while holding C-Down through the last taunt frame!
    const tauntHold1 = controller.step(makeFacts({
      tick: 12,
      self: makeMember({ index: 1, leaf: 10, surface: "turnbuckle", visible: { actionId: 10, phase: "taunt", approaching: false, running: null, key: "10:taunt:s5" } }),
    }), cert, nav);
    expect(tauntHold1).toEqual({ down: BUTTON.C_DOWN, pressed: 0, stick: { x: 0, y: 0 } });
    const tauntHold2 = controller.step(makeFacts({
      tick: 13,
      self: makeMember({ index: 1, leaf: 10, surface: "turnbuckle", visible: { actionId: 10, phase: "taunt", approaching: false, running: null, key: "10:taunt:s5" } }),
    }), cert, nav);
    expect(tauntHold2).toEqual({ down: BUTTON.C_DOWN, pressed: 0, stick: { x: 0, y: 0 } });

    // Back to perch after taunt finishes: presses R while keeping C-Down held to climb down (no dive!).
    const descend = controller.step(makeFacts({
      tick: 14,
      self: makeMember({ index: 1, leaf: 10, surface: "turnbuckle", visible: { actionId: 10, phase: "perch", approaching: false, running: null, key: "10:perch:s3" } }),
    }), cert, nav);
    expect(descend).toEqual({ down: BUTTON.C_DOWN | BUTTON.R, pressed: BUTTON.R, stick: { x: 0, y: 0 } });
    expect(cornerDiagonalBits(0)).toBe(BUTTON.RIGHT | BUTTON.UP);
  });

  it("enforces delayed single-attempt reactive defense and canonical lock-up pick ordering", () => {
    const nav = defaultNavGeometry();
    const cert = fullCertificate();
    const observer = new PerceptionObserver();
    const rng = createCpuRng(42n, 1);
    const drawSpy = vi.spyOn(rng, "draw").mockReturnValue(999); // fail the guard roll so we prove NO reroll!
    const preset = CPU_PRESETS.normal; // reactionDelay = 5, guardEvade = 480

    let state = INITIAL_POLICY_STATE;
    const attackFacts = (tick: number) => makeFacts({
      tick,
      self: makeMember({ index: 1, leaf: 1, pelvis: { x: 0, y: 110, z: 0 }, yaw: 0 }),
      focus: makeMember({
        index: 0, leaf: 34, pelvis: { x: 0, y: 110, z: 100 }, yaw: 180,
        visible: { actionId: 34, phase: "attack", approaching: false, running: null, key: "34:attack" },
      }),
    });

    // Ticks 0..4: inside reactionDelay (5) -> zero guard rolls!
    for (let t = 0; t < 5; t++) {
      const perc = observer.perceive(attackFacts(t), cert);
      const dec = decidePolicy(perc, state, preset, rng, nav, cert, { outsideFocusTicks: 0 });
      state = dec.state;
      expect(dec.action?.cls).not.toBe("guard");
    }
    const callsBeforeDelayEnd = drawSpy.mock.calls.length;

    // Tick 5: delay elapsed -> exactly ONE threat draw attempted, fails (999 >= 480), marks attempted = true!
    const at5 = decidePolicy(observer.perceive(attackFacts(5), cert), state, preset, rng, nav, cert, { outsideFocusTicks: 0 });
    state = at5.state;
    expect(state.threat?.attempted).toBe(true);
    expect(drawSpy.mock.calls.length).toBeGreaterThan(callsBeforeDelayEnd);

    // Tick 6 (same threat): NO second guard attempt!
    const callsAfter5 = drawSpy.mock.calls.length;
    const at6 = decidePolicy(observer.perceive(attackFacts(6), cert), state, preset, rng, nav, cert, { outsideFocusTicks: 0 });
    expect(at6.action?.cls).not.toBe("guard");
    expect(drawSpy.mock.calls.length).toBe(callsAfter5);

    // Canonical lock-up pick order: A -> B -> C-Down, none -> left -> up -> down!
    const lockFacts = makeFacts({
      tick: 20,
      self: makeMember({ index: 1, leaf: 81 }),
      engagement: {
        id: 2, kind: "lockup", actorIndex: 1, receiverIndex: 0, phase: "picking",
        variant: { front: true, back: false, corner: false, apron: false, strong: false },
        specialAtGrab: false, holdKind: null, noCrawl: null,
      },
    });
    const ordered = sortLockupPicks(legalActions(lockFacts, cert).filter(a => a.cls === "pick"));
    expect(ordered.length).toBeGreaterThan(2);
    const buttons = ordered.map(a => a.gesture.button);
    expect(buttons[0]).toBe(BUTTON.A);
    expect(buttons[buttons.length - 1]).toBe(BUTTON.C_DOWN);
  });

  it("prioritizes count-out return even without a focus, breaks mid-side ties by ascending side, and recovers from stuck movement", () => {
    const nav = defaultNavGeometry();
    const cert = fullCertificate();

    // Tie-break on mid-side selection from center (0, 0): all 4 walls equidistant -> side 0 wins!
    const tied = chooseCertifiedMidSide({ x: 0, z: 0 }, nav.ringWalls, nav.minimumWallRadius);
    expect(tied?.wall.side).toBe(0);

    // Count-out active while on floor with focus === null -> navigates toward ring skirt (never stays idle!).
    const observer = new PerceptionObserver();
    const countOutFloor = makeFacts({
      tick: 50,
      focusIndex: null,
      focus: null,
      self: makeMember({ index: 1, leaf: 1, surface: "floor", pelvis: { x: 0, y: 20, z: 340 }, position: { x: 0, y: 0, z: 340 } }),
      director: { clockTicks: 50, pinCount: 0, countOutActive: true, countOutCount: 1, outside: [false, true] },
    });
    const outRes = stepNavigation(observer.perceive(countOutFloor, cert), INITIAL_NAVIGATION_STATE, nav, cert, { outsideFocusTicks: 0 });
    expect(outRes.pad?.down ?? 0).not.toBe(0);
    expect(outRes.reason).toContain("return-count-out");

    // Once back inside the ring while count-out is still running, stays in-ring and does NOT chase outside focus!
    const inRingDuringCount = makeFacts({
      tick: 55,
      self: makeMember({ index: 1, leaf: 1, surface: "ring", pelvis: { x: 0, y: 110, z: 0 }, position: { x: 0, y: 90, z: 0 } }),
      focus: makeMember({ index: 0, leaf: 1, surface: "floor", pelvis: { x: 0, y: 20, z: 340 }, position: { x: 0, y: 0, z: 340 } }),
      director: { clockTicks: 55, pinCount: 0, countOutActive: true, countOutCount: 2, outside: [true, false] },
    });
    const stayRes = stepNavigation(observer.perceive(inRingDuringCount, cert), INITIAL_NAVIGATION_STATE, nav, cert, { outsideFocusTicks: 60 });
    expect(stayRes.action).toBeNull();
    expect(stayRes.reason).toBe("hold-ring-count-out");

    // Stuck recovery: zero displacement over 12 updates -> 1 release sample -> 12 tangent updates -> after 2 blocked tangents -> 8-update delay!
    const blockedFacts = makeFacts({
      tick: 100,
      self: makeMember({ index: 1, leaf: 1, surface: "ring", pelvis: { x: 0, y: 110, z: 0 } }),
      focus: makeMember({ index: 0, leaf: 1, surface: "ring", pelvis: { x: 0, y: 110, z: 200 } }),
    });
    const perc = observer.perceive(blockedFacts, cert);
    let navState = INITIAL_NAVIGATION_STATE;
    for (let i = 0; i < STUCK_WINDOW_UPDATES; i++) {
      navState = stepNavigation(perc, navState, nav, cert, { outsideFocusTicks: 0 }).state;
    }
    expect(navState.mode).toBe("release");
    const relOut = stepNavigation(perc, navState, nav, cert, { outsideFocusTicks: 0 });
    expect(relOut.pad).toEqual(EMPTY_PAD);
    expect(relOut.state.mode).toBe("tangent");
    navState = relOut.state;
    // Complete 1st blocked tangent (12 ticks) -> release -> 2nd tangent (12 ticks) -> release -> delay!
    for (let i = 0; i < TANGENT_UPDATES; i++) navState = stepNavigation(perc, navState, nav, cert, { outsideFocusTicks: 0 }).state;
    expect(navState.mode).toBe("release");
    expect(navState.blockedTangents).toBe(1);
    navState = stepNavigation(perc, navState, nav, cert, { outsideFocusTicks: 0 }).state; // release -> tangent 2
    for (let i = 0; i < TANGENT_UPDATES; i++) navState = stepNavigation(perc, navState, nav, cert, { outsideFocusTicks: 0 }).state;
    expect(navState.blockedTangents).toBe(2);
    navState = stepNavigation(perc, navState, nav, cert, { outsideFocusTicks: 0 }).state; // release -> delay
    expect(navState.mode).toBe("delay");
  });

  it("replays identically across seeds, preserves RNG stream across difficulty switches and isolates combat RNG", () => {
    const cert = fullCertificate();
    const nav = defaultNavGeometry();
    const runTrace = (seed: bigint) => {
      const cpu = new CpuController({ wrestlerIndex: 1, matchSeed: seed, difficulty: "normal" });
      const pads: PadSnapshot[] = [];
      for (let t = 0; t < 40; t++) {
        if (t === 15) cpu.setDifficulty("hard");
        pads.push(cpu.step(makeFacts({ tick: t }), cert, nav));
      }
      return { pads, nextCpuRng: cpu.rng.nextUint32() };
    };
    expect(runTrace(0n)).toEqual(runTrace(0n));
    expect(runTrace(42n)).toEqual(runTrace(42n));
    expect(runTrace(0xffffffffffffffffn)).toEqual(runTrace(0xffffffffffffffffn));

    // Preserving RNG stream across difficulty change vs fresh reset:
    const a = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "normal" });
    const b = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "normal" });
    a.step(makeFacts({ tick: 0 }), cert, nav);
    b.step(makeFacts({ tick: 0 }), cert, nav);
    a.setDifficulty("hard");
    expect(a.rng.nextUint32()).toBe(b.rng.nextUint32());

    // Empty certificate produces safe navigation/neutral with zero crashes.
    const emptyCpu = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "normal" });
    const emptyPad = emptyCpu.step(makeFacts({ tick: 0 }), emptyCertificate(), nav);
    expect(emptyPad.pressed).toBe(0);
  });
});

describe("RGP-D11/D13 running grapple policy", () => {
  const certificate = buildCapabilityCertificate({
    key: "running grapple", capabilities: new Set([104, 105]), slotCertified: () => false,
    runningGrapple: { front: { slot: 104, master: 3640, holdCm: [248, 287] }, back: { slot: 105, master: 3660, holdCm: [122, 242] } },
    mash: { submissionCrawlSupported: false },
  });

  function runFacts(gap = 260, self: Partial<MemberFacts> = {}, focus: Partial<MemberFacts> = {}): PerceptionFacts {
    return makeFacts({
      self: makeMember({ leaf: 3, visible: { actionId: 3, phase: "run", running: "voluntary", approaching: false, key: "3:run:voluntary" }, ...self }),
      focus: makeMember({ index: 1, pelvis: { x: 0, y: 110, z: gap }, yaw: 180, ...focus }),
    });
  }

  it.each([
    [247.99, 0, 180, null], [248, 1, 180, 104], [287, -1, 180, 104], [287.01, 0, 180, null],
    [260, 1.01, 180, null], [260, 0, 90, 104], [200, 0, 89.99, 105], [200, 0, 90, null],
    [122, 0, 0, 105], [242, 0, 0, 105], [242.01, 0, 0, null],
  ] as const)("checks hold gap %s, aim %s and target yaw %s", (gap, yaw, targetYaw, slot) => {
    const action = legalActions(runFacts(gap, { yaw }, { yaw: targetYaw }), certificate).find(a => a.cls === "runningGrapple");
    if (slot === null) expect(action).toBeUndefined();
    else expect(action).toMatchObject({ id: "runningGrapple:A", branches: [slot], progress: [3, 80, 85],
      gesture: { kind: "hold", button: BUTTON.A, samples: 2 } });
  });

  it("requires a certified side and an eligible live target", () => {
    expect(legalActions(runFacts(), emptyCertificate()).some(a => a.cls === "runningGrapple")).toBe(false);
    const ineligible: Partial<MemberFacts>[] = [
      ...[3, 4, 49, 80, 107].map(leaf => ({ leaf })), { attackable: false }, { runningGrappleTarget: false },
      { posture: { lying: true, faceDown: false, sitting: false } }, { surface: "apron" },
    ];
    for (const focus of ineligible) {
      expect(legalActions(runFacts(260, {}, focus), certificate).some(a => a.cls === "runningGrapple")).toBe(false);
    }
  });

  it("uses the engine's inclusive facing boundary on a diagonal", () => {
    const aim = -166.1130935862034;
    const diagonal = runFacts(279, { yaw: aim }, { pelvis: { x: -67, y: 110, z: -271 }, yaw: aim - 90 });
    expect(legalActions(diagonal, certificate).find(a => a.cls === "runningGrapple")?.branches).toEqual([104]);
  });

  it.each([0, 999])("only rolls once per run after the action first becomes legal (draw %s)", draw => {
    const cpu = new CpuController({ matchSeed: 42n, wrestlerIndex: 0, difficulty: "hard" });
    const rng = vi.spyOn(cpu.rng, "draw").mockReturnValue(draw);
    const geometry = defaultNavGeometry();
    cpu.step(runFacts(300), certificate, geometry);
    expect(rng).not.toHaveBeenCalled();
    const first = cpu.step({ ...runFacts(), tick: 1 }, certificate, geometry);
    expect(rng).toHaveBeenCalledTimes(1);
    expect(first.pressed & BUTTON.A).toBe(draw === 0 ? BUTTON.A : 0);
    for (let tick = 2; tick <= 5; tick++) {
      const pad = cpu.step({ ...runFacts(), tick }, certificate, geometry);
      expect(pad.down & BUTTON.A).toBe(draw === 0 && tick === 2 ? BUTTON.A : 0);
      expect(pad.pressed & BUTTON.A).toBe(0);
    }
    expect(rng).toHaveBeenCalledTimes(1);
    cpu.step({ ...makeFacts({ self: makeMember({ leaf: 48 }) }), tick: 6 }, certificate, geometry);
    cpu.step({ ...runFacts(), tick: 7 }, certificate, geometry);
    expect(rng).toHaveBeenCalledTimes(2);
  });

  it("revalidates the second hold sample and releases on lost focus, changed side, whip or count-out return", () => {
    const floor = { surface: "floor" as const, position: { x: 0, y: 0, z: 0 } };
    const aborts = [
      [runFacts(), runFacts(260, {}, { index: 2 })],
      [runFacts(), runFacts(260, {}, { yaw: 0 })],
      [runFacts(), runFacts(260, {}, { surface: "apron" })],
      [runFacts(), runFacts(260, { visible: { ...runFacts().self.visible, running: "whipped" } })],
      [runFacts(260, floor, floor), { ...runFacts(260, floor, floor), director: {
        clockTicks: 1, pinCount: 0, countOutActive: true, countOutCount: 1, outside: [true, true],
      } } satisfies PerceptionFacts],
    ] as const;
    for (const [first, invalidated] of aborts) {
      const cpu = new CpuController({ matchSeed: 42n, wrestlerIndex: 0, difficulty: "hard" });
      const rng = vi.spyOn(cpu.rng, "draw").mockReturnValue(0);
      const geometry = defaultNavGeometry();
      expect(cpu.step(first, certificate, geometry).down).toBe(BUTTON.A);
      expect(cpu.step({ ...invalidated, tick: 1 }, certificate, geometry)).toEqual(EMPTY_PAD);
      expect(cpu.diagnostic().withheld).toBe("gesture-aborted");
      expect(rng).toHaveBeenCalledTimes(1);
    }
  });
});

describe("CPU-BATCH34-OPTIN-SPEC — Batch 3/4 CPU perception, gestures & policy (CPU-D2..D7)", () => {
  it("classifies Batch 3/4 leaves (97, 98, 99, 56, 57, 158, 159) and C2 paired leaves (91, 92, 136, 137) accurately (CPU-D2)", () => {
    const motion = new Locomotion({ data: movementData, geometry: ringGeometry, clips: dummyClips() });
    const reg = new StateRegistry();
    for (const id of [
      STATE.STANDING, STATE.GROUND_STRIKE, STATE.RUNNING_GROUND_STRIKE, 99,
      STATE.PICK_UP_ACTOR, STATE.PICK_UP_RECEIVER, STATE.STEP_OVER, STATE.RUN_HURDLE,
      STATE.WHIP_CATCH_ACTOR, STATE.WHIP_CATCH_RECEIVER, STATE.PERCH_GRAB_ACTOR, STATE.PERCH_GRAB_RECEIVER,
    ]) {
      reg.define({ id, name: `s${id}`, parent: "Wrestler", update() {} });
    }
    const match = new Match({ seed: 7n, states: reg, animation: motion });
    const p1 = match.addWrestler({ state: 1, body: { position: { x: 0, y: MAT_HEIGHT, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
    const p2 = match.addWrestler({ state: 1, body: { position: { x: 0, y: MAT_HEIGHT, z: 80 }, yaw: 180, speed: 2, movementStyle: 0 } });
    p1.body!.focus = p2;
    p2.body!.focus = p1;

    const adapter = new PerceptionAdapter();
    let pickPhase: "lift" | "pull" | "half" | "standUp" | "counter" | null = null;
    const ports = {
      condition: () => ({ health: 255, maxHealth: 255, bleeding: false, ko: false, spirit: 50, spiritMode: "normal" as const }),
      pickUpPhase: () => pickPhase,
    };

    const cases: readonly [number, string, "voluntary" | "whipped" | null][] = [
      [STATE.GROUND_STRIKE, "attack", null],
      [STATE.RUNNING_GROUND_STRIKE, "attack", null],
      [99, "reaction", null],
      [STATE.PICK_UP_ACTOR, "paired", null],
      [STATE.PICK_UP_RECEIVER, "paired", null],
      [STATE.STEP_OVER, "transit", null],
      [STATE.RUN_HURDLE, "run", "voluntary"],
      [STATE.WHIP_CATCH_ACTOR, "paired", null],
      [STATE.WHIP_CATCH_RECEIVER, "paired", null],
      [STATE.PERCH_GRAB_ACTOR, "paired", null],
      [STATE.PERCH_GRAB_RECEIVER, "paired", null],
    ];
    for (const [leaf, phase, running] of cases) {
      match.setState(p2, leaf);
      const facts = adapter.snapshotFacts(p1, match, ports);
      expect(facts.focus?.visible.phase, `leaf ${leaf}`).toBe(phase);
      expect(facts.focus?.visible.running, `leaf ${leaf}`).toBe(running);
    }

    // Handling engagement phase maps lift -> setup and pull -> move.
    const pairReg = new StateRegistry();
    pairReg.define({ id: STATE.STANDING, name: "s1", parent: "Wrestler", update() {} });
    pairReg.define({ id: STATE.PICK_UP_ACTOR, name: "s56", parent: "Wrestler", paired: true, update() {} });
    pairReg.define({ id: STATE.PICK_UP_RECEIVER, name: "s57", parent: "Wrestler", paired: true, update() {} });
    const pairMatch = new Match({ seed: 7n, states: pairReg, animation: motion });
    const pa = pairMatch.addWrestler({ state: 1, body: { position: { x: 0, y: MAT_HEIGHT, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
    const pb = pairMatch.addWrestler({ state: 1, body: { position: { x: 0, y: MAT_HEIGHT, z: 80 }, yaw: 180, speed: 2, movementStyle: 0 } });
    pa.body!.focus = pb;
    pb.body!.focus = pa;
    const pair = pairMatch.pair("handling", pa, STATE.PICK_UP_ACTOR, pb, STATE.PICK_UP_RECEIVER);
    expect(pair).toBeTruthy();
    pickPhase = "lift";
    expect(adapter.snapshotFacts(pa, pairMatch, ports).engagement?.phase).toBe("setup");
    pickPhase = "pull";
    expect(adapter.snapshotFacts(pa, pairMatch, ports).engagement?.phase).toBe("move");
  });

  it("caps consecutive standing ground strikes at MAX_CONSECUTIVE_GROUND_STRIKES and resets on stand-up or grapple (CPU-D3)", () => {
    const geom = defaultNavGeometry();
    const obs = new PerceptionObserver();
    const rng = createCpuRng(42n, 0);
    const cert = Object.freeze({
      ...emptyCertificate("gs-only"),
      groundStrike: true,
    });
    const lyingFacts = (tick: number, focusLeaf = 49, focusPhase: "down" | "stance" = "down") => makeFacts({
      tick,
      self: makeMember({ index: 0, pelvis: { x: 0, y: 110, z: 0 }, yaw: 0, leaf: 1 }),
      focus: makeMember({
        index: 1, pelvis: { x: 0, y: 110, z: 80 }, yaw: 180, leaf: focusLeaf,
        posture: { lying: focusLeaf === 49, faceDown: false, sitting: false },
        visible: { actionId: focusLeaf, phase: focusPhase, approaching: false, running: null, key: `${focusLeaf}:${focusPhase}` },
      }),
    });

    // Strike 1
    const d1 = decidePolicy(obs.perceive(lyingFacts(0), cert), INITIAL_POLICY_STATE, CPU_PRESETS.hard, rng, geom, cert, { outsideFocusTicks: 0 });
    expect(d1.action?.cls).toBe("groundStrike");
    expect(d1.state.consecutiveGroundStrikes).toBe(1);

    // Strike 2 (reaches cap = 2)
    const d2 = decidePolicy(obs.perceive(lyingFacts(10), cert), d1.state, CPU_PRESETS.hard, rng, geom, cert, { outsideFocusTicks: 0 });
    expect(d2.action?.cls).toBe("groundStrike");
    expect(d2.state.consecutiveGroundStrikes).toBe(MAX_CONSECUTIVE_GROUND_STRIKES);

    // Strike 3 suppressed at cap
    const d3 = decidePolicy(obs.perceive(lyingFacts(20), cert), d2.state, CPU_PRESETS.hard, rng, geom, cert, { outsideFocusTicks: 0 });
    expect(d3.action?.cls).not.toBe("groundStrike");
    expect(d3.state.consecutiveGroundStrikes).toBe(MAX_CONSECUTIVE_GROUND_STRIKES);

    // Focus stands up -> streak resets to 0
    const dStand = decidePolicy(obs.perceive(lyingFacts(30, 1, "stance"), cert), d3.state, CPU_PRESETS.hard, rng, geom, cert, { outsideFocusTicks: 0 });
    expect(dStand.state.consecutiveGroundStrikes).toBe(0);

    // Subsequent knockdown allows groundStrike again
    const d4 = decidePolicy(obs.perceive(lyingFacts(40), cert), dStand.state, CPU_PRESETS.hard, rng, geom, cert, { outsideFocusTicks: 0 });
    expect(d4.action?.cls).toBe("groundStrike");
    expect(d4.state.consecutiveGroundStrikes).toBe(1);
  });

  it("keeps pickUp:full 20-sample R hold alive across 1 -> 56 engagement entry and aborts if 56 declines to 76 (CPU-D5)", () => {
    const geom = defaultNavGeometry();
    const cert = Object.freeze({ ...emptyCertificate("pickup-only"), pickUp: true });
    const ctrl = new CpuController({ wrestlerIndex: 0, matchSeed: 42n, difficulty: "hard" });
    const lyingStanding = (tick: number, leaf = 1, eng: PerceptionFacts["engagement"] = null) => makeFacts({
      tick,
      self: makeMember({ index: 0, pelvis: { x: 0, y: 110, z: 0 }, yaw: 0, leaf, spirit: 100, spiritMode: "special" }),
      focus: makeMember({
        index: 1, pelvis: { x: 0, y: 110, z: 80 }, yaw: 180, leaf: leaf === 56 ? 57 : 49,
        posture: { lying: true, faceDown: false, sitting: false },
        visible: { actionId: leaf === 56 ? 57 : 49, phase: leaf === 56 ? "paired" : "down", approaching: false, running: null, key: leaf === 56 ? "57:paired" : "49:down" },
      }),
      engagement: eng,
    });

    let startedTick = -1;
    for (let t = 0; t < 200; t += 5) {
      const pad = ctrl.step(lyingStanding(t), cert, geom);
      if (pad.pressed === BUTTON.R && ctrl.diagnostic().gesture === "pickUp:full") {
        startedTick = t;
        break;
      }
    }
    expect(startedTick).toBeGreaterThanOrEqual(0);

    // Tick +1: engagement enters 56/57 -> hold R stays valid!
    const eng56: NonNullable<PerceptionFacts["engagement"]> = Object.freeze({
      id: 77, kind: "handling", actorIndex: 0, receiverIndex: 1, phase: "setup",
      variant: { front: true, back: false, corner: false, apron: false, strong: false },
      specialAtGrab: null, holdKind: null, noCrawl: null,
    });
    const heldPad = ctrl.step(lyingStanding(startedTick + 1, 56, eng56), cert, geom);
    expect(heldPad.down).toBe(BUTTON.R);
    expect(heldPad.pressed).toBe(0);
    expect(ctrl.diagnostic().gesture).toBe("pickUp:full");

    // Tick +2: if state instead declined to 76 (guard), gesture aborts cleanly!
    const abortPad = ctrl.step(lyingStanding(startedTick + 2, 76, null), cert, geom);
    expect(abortPad).toEqual(EMPTY_PAD);
    expect(ctrl.diagnostic().withheld).toBe("gesture-aborted");
  });

  it("withholds pickUp:half without a sitting follow-up or during special mode, and enforces pick-up & rollover cooldowns (CPU-D5)", () => {
    const geom = defaultNavGeometry();
    const obs = new PerceptionObserver();
    const lyingFlat = (tick: number, spiritMode: "normal" | "special") => makeFacts({
      tick,
      self: makeMember({ index: 0, pelvis: { x: 0, y: 110, z: 0 }, yaw: 0, leaf: 1, spiritMode }),
      focus: makeMember({
        index: 1, pelvis: { x: 0, y: 110, z: 80 }, yaw: 180, leaf: 49,
        posture: { lying: true, faceDown: false, sitting: false },
        visible: { actionId: 49, phase: "down", approaching: false, running: null, key: "49:down" },
      }),
    });

    // No sitting follow-up -> always pickUp:full across 20 seeds
    const certNoFollow = Object.freeze({ ...emptyCertificate("pickup-nofollow"), pickUp: true });
    for (let s = 0n; s < 20n; s++) {
      const d = decidePolicy(obs.perceive(lyingFlat(0, "normal"), certNoFollow), INITIAL_POLICY_STATE,
        { ...CPU_PRESETS.hard, pickUpOpportunity: 1000 }, createCpuRng(s, 0), geom, certNoFollow, { outsideFocusTicks: 0 });
      expect(d.action?.id).toBe("pickUp:full");
    }

    // Special mode -> always pickUp:full (never pickUp:half) even when sitting follow-up exists
    const certWithFollow = Object.freeze({ ...emptyCertificate("pickup-follow"), pickUp: true, groundStrike: true });
    let specialPickUps = 0;
    for (let s = 0n; s < 20n; s++) {
      const d = decidePolicy(obs.perceive(lyingFlat(0, "special"), certWithFollow), INITIAL_POLICY_STATE,
        { ...CPU_PRESETS.hard, pickUpOpportunity: 1000 }, createCpuRng(s, 0), geom, certWithFollow, { outsideFocusTicks: 0 });
      if (d.action?.cls === "pickUp") {
        expect(d.action.id).toBe("pickUp:full");
        specialPickUps++;
      }
    }
    expect(specialPickUps).toBeGreaterThan(0);

    // Pick-up cooldown (120 updates) blocks repeat until tick >= lastPickUpTick + 120
    const afterPick = decidePolicy(obs.perceive(lyingFlat(10, "normal"), certNoFollow), INITIAL_POLICY_STATE,
      { ...CPU_PRESETS.hard, pickUpOpportunity: 1000 }, createCpuRng(1n, 0), geom, certNoFollow, { outsideFocusTicks: 0 });
    expect(afterPick.state.lastPickUpTick).toBe(10);
    const blockedPick = decidePolicy(obs.perceive(lyingFlat(10 + PICK_UP_COOLDOWN_UPDATES - 1, "normal"), certNoFollow),
      afterPick.state, { ...CPU_PRESETS.hard, pickUpOpportunity: 1000 }, createCpuRng(2n, 0), geom, certNoFollow, { outsideFocusTicks: 0 });
    expect(blockedPick.action?.cls).not.toBe("pickUp");
    const readyPick = decidePolicy(obs.perceive(lyingFlat(10 + PICK_UP_COOLDOWN_UPDATES, "normal"), certNoFollow),
      afterPick.state, { ...CPU_PRESETS.hard, pickUpOpportunity: 1000 }, createCpuRng(3n, 0), geom, certNoFollow, { outsideFocusTicks: 0 });
    expect(readyPick.action?.cls).toBe("pickUp");

    // Rollover cooldown (90 updates) blocks repeat until tick >= lastRolloverTick + 90
    const certRoll = Object.freeze({ ...emptyCertificate("roll-only"), rollover: true });
    const afterRoll = decidePolicy(obs.perceive(lyingFlat(5, "normal"), certRoll), INITIAL_POLICY_STATE,
      CPU_PRESETS.hard, createCpuRng(1n, 0), geom, certRoll, { outsideFocusTicks: 0 });
    expect(afterRoll.action?.cls).toBe("rollover");
    expect(afterRoll.state.lastRolloverTick).toBe(5);
    const blockedRoll = decidePolicy(obs.perceive(lyingFlat(5 + ROLLOVER_COOLDOWN_UPDATES - 1, "normal"), certRoll),
      afterRoll.state, CPU_PRESETS.hard, createCpuRng(2n, 0), geom, certRoll, { outsideFocusTicks: 0 });
    expect(blockedRoll.action?.cls).not.toBe("rollover");
    const readyRoll = decidePolicy(obs.perceive(lyingFlat(5 + ROLLOVER_COOLDOWN_UPDATES, "normal"), certRoll),
      afterRoll.state, CPU_PRESETS.hard, createCpuRng(3n, 0), geom, certRoll, { outsideFocusTicks: 0 });
    expect(readyRoll.action?.cls).toBe("rollover");
  });

  it("rolls runningGroundStrike at most once per voluntary run token (CPU-D3)", () => {
    const geom = defaultNavGeometry();
    const obs = new PerceptionObserver();
    const cert = Object.freeze({ ...emptyCertificate("run-gs"), groundStrike: true });
    const runFacts = (tick: number) => makeFacts({
      tick,
      self: makeMember({
        index: 0, pelvis: { x: 0, y: 110, z: 0 }, yaw: 0, leaf: 3,
        visible: { actionId: 3, phase: "run", approaching: false, running: "voluntary", key: "3:run:voluntary" },
      }),
      focus: makeMember({
        index: 1, pelvis: { x: 0, y: 110, z: 90 }, yaw: 180, leaf: 49,
        posture: { lying: true, faceDown: false, sitting: false },
        visible: { actionId: 49, phase: "down", approaching: false, running: null, key: "49:down" },
      }),
    });

    let declinedRng!: SeededRng;
    let d1!: ReturnType<typeof decidePolicy>;
    for (let s = 0n; s < 50n; s++) {
      const r = createCpuRng(s, 0);
      const res = decidePolicy(obs.perceive(runFacts(1), cert), INITIAL_POLICY_STATE, CPU_PRESETS.easy, r, geom, cert, { outsideFocusTicks: 0 });
      if (res.state.runGroundStrike?.active === false) {
        declinedRng = r;
        d1 = res;
        break;
      }
    }
    expect(d1.state.runGroundStrike?.active).toBe(false);
    const rngHexBefore = declinedRng.stateHex;
    const d2 = decidePolicy(obs.perceive(runFacts(2), cert), d1.state, CPU_PRESETS.easy, declinedRng, geom, cert, { outsideFocusTicks: 0 });
    expect(d2.action?.cls).not.toBe("runningGroundStrike");
    expect(declinedRng.stateHex).toBe(rngHexBefore);
  });
});
