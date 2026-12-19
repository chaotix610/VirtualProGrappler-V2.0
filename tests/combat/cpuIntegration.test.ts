/**
 * M10-08 CPU Enablement Gate & real-clip groundDrag / MATREC-D7 integration.
 * File: tests/combat/cpuIntegration.test.ts
 *
 * CPU-SPEC §M10-08 (CPU-D1–D8) & continuity-and-mat-gaps-packet (MATREC-D1–D7).
 */
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { clipDefinition, groundDragFiles } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { InputRouter, type InputRouterEnvironment } from "@/game/InputRouter";
import { availableAttack } from "@/game/combat/attackSelection";
import { buildCapabilityCertificate, legalActions } from "@/game/combat/cpu/actions";
import { CpuController } from "@/game/combat/cpu/controller";
import { PerceptionAdapter } from "@/game/combat/cpu/perception";
import { CPU_PRESETS } from "@/game/combat/cpu/policy";
import type { CapabilityCertificate, CpuDifficulty, PerceptionFacts } from "@/game/combat/cpu/types";
import { WriterCoordinator } from "@/game/combat/cpu/writers";
import type { EffectiveWriter } from "@/game/combat/cpu/writers";
import { assertButtonWord, BUTTON, STICK_LIMIT } from "@/game/combat/input/buttons";
import { EMPTY_PAD } from "@/game/combat/input/inputWords";
import type { PadSnapshot, PadSource } from "@/game/combat/input/inputWords";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { groundGrappleBaseSlot } from "@/game/combat/matRules";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import {
  buildHostCapabilityCertificate, cpuOptInHooks, createMatch, createRuntimePerceptionPorts, type DirectedMatchConfig, type MatchRun,
} from "@/ui/combat/matchBootstrap";
import type { StrikePreviewHooks } from "@/ui/combat/strikePreview";
import { createController, loadFixture } from "./matchDevHarness";

const SEEDS = [0n, 1n, 42n, 2026n, 0xffffffffffffffffn] as const;
const DIFFICULTIES: readonly CpuDifficulty[] = ["easy", "normal", "hard"];
const FORBIDDEN_LEAVES = new Set([52, 58, 59, 60, 61, 89, 90, 134, 135, 153]);
const MAX_SINGLES_UPDATES = 3600;

let loaded: Awaited<ReturnType<typeof loadFixture>>;
beforeAll(async () => { loaded = await loadFixture(); }, 30_000);

function padWord(down = 0, pressed = 0, stick = { x: 0, y: 0 }): PadSnapshot {
  return Object.freeze({ down, pressed, stick: Object.freeze({ ...stick }) });
}

interface CpuRigOptions {
  readonly seed: bigint;
  readonly writers: readonly EffectiveWriter[];
  readonly director?: DirectedMatchConfig | null;
  readonly hooks?: StrikePreviewHooks;
  readonly humanScript?: (slot: number, wrestler: Wrestler, run: MatchRun) => PadSnapshot;
  readonly submissionCrawlSupported?: boolean;
  readonly groundStrikeSupported?: boolean;
  readonly groundReversalSupported?: boolean;
  readonly runningGrappleSupported?: boolean;
  readonly resources?: Awaited<ReturnType<typeof loadFixture>>;
  readonly loadMoveClips?: typeof loaded.prepared.clips.load;
  readonly certificateOverrides?: Partial<Record<number, CapabilityCertificate>>;
  readonly neutralOnFirstTurn?: boolean;
}

interface TraceRow {
  readonly tick: number;
  readonly writers: readonly string[];
  readonly pads: readonly { readonly down: number; readonly pressed: number; readonly sx: number; readonly sy: number }[];
  readonly states: readonly number[];
  readonly pairs: readonly (string | null)[];
  readonly positions: readonly string[];
  readonly healths: readonly number[];
  readonly spirits: readonly number[];
  readonly timers: readonly string[];
  readonly combatRng: string;
  readonly cpuRngs: readonly string[];
  readonly result: string | null;
}

function createCpuMatchRig(options: CpuRigOptions) {
  const { fixture, prepared } = options.resources ?? loaded;
  const controllers = [0, 1].map(index => {
    const w = options.writers[index];
    return new CpuController({
      wrestlerIndex: index,
      matchSeed: options.seed,
      difficulty: w.kind === "cpu" ? w.difficulty : "normal",
      neutralOnFirstTurn: options.neutralOnFirstTurn ?? false,
    });
  });
  const adapter = new PerceptionAdapter();
  let run!: MatchRun;
  let certificates!: readonly CapabilityCertificate[];
  let ports!: ReturnType<typeof createRuntimePerceptionPorts>;
  let navGeometry!: ReturnType<MatchRun["runtime"]["motion"]["navigationGeometry"]>;

  const humanScript = options.humanScript;
  const coordinator = new WriterCoordinator(options.writers, {
    humanSource: (slot, index): PadSource => ({
      sample: () => humanScript && run ? humanScript(slot, run.match.wrestlers[index], run) : EMPTY_PAD,
    }),
    onCpuTurn: (wrestler, match, difficulty) => {
      const ctrl = controllers[wrestler.index];
      if (ctrl.difficulty !== difficulty) ctrl.setDifficulty(difficulty);
      const facts = adapter.snapshotFacts(wrestler, match, ports);
      return ctrl.step(facts, certificates[wrestler.index], navGeometry);
    },
    onInvalidate: (index, newlyAcquiredCpu, next) => {
      if (next.kind === "cpu" && controllers[index].difficulty !== next.difficulty) {
        controllers[index].setDifficulty(next.difficulty);
      }
      controllers[index].invalidate(newlyAcquiredCpu);
    },
  });

  const participants = fixture.participants.map((row, index) => ({
    ...row,
    source: coordinator.sourceFor(index),
    control: coordinator.controlFor(index),
  }));

  run = createMatch(
    prepared,
    participants,
    options.seed,
    {
      ...cpuOptInHooks(w => certificates?.[w.index]),
      ...options.hooks,
    },
    { director: options.director === null ? undefined : options.director ?? {}, loadMoveClips: options.loadMoveClips },
  );

  ports = createRuntimePerceptionPorts(run.runtime, run.director);
  navGeometry = run.runtime.motion.navigationGeometry();
  const directed = Boolean(run.director);
  certificates = fixture.participants.map((actor, index) => {
    const override = options.certificateOverrides?.[index];
    if (override) return override;
    const opponents = fixture.participants.filter((_, i) => i !== index);
    return buildHostCapabilityCertificate(actor, opponents, {
      clips: prepared.clips,
      directed,
      pinSupported: directed || run.runtime.sandboxRefereeCount !== null,
      pinHoldReleaseSupported: directed,
      submissionCrawlSupported: options.submissionCrawlSupported ?? true,
      runningGrappleSupported: options.runningGrappleSupported ?? false,
      ...(options.groundStrikeSupported !== undefined ? { groundStrikeSupported: options.groundStrikeSupported } : {}),
      ...(options.groundReversalSupported !== undefined ? { groundReversalSupported: options.groundReversalSupported } : {}),
      ...(options.hooks?.pickUp !== undefined ? { pickUpSupported: options.hooks.pickUp } : {}),
      ...(options.hooks?.stepOver !== undefined ? { stepOverSupported: options.hooks.stepOver } : {}),
    });
  });

  async function flushPendingLoads(): Promise<void> {
    let guard = 0;
    while (run.runtime.loadingMove) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (++guard > 500) throw new Error("Timed out waiting for on-demand clip load");
    }
  }

  async function stepOne(captureTrace = false): Promise<TraceRow | null> {
    await flushPendingLoads();
    if (run.director && (run.director.phase === "ending" || run.director.phase === "finished" || run.director.phase === "halted")) {
      return null;
    }
    coordinator.prepareUpdate(run.match, (w, m) => run.runtime.cancelPendingDecision(w, m));
    coordinator.setUpdating(true);
    try {
      run.match.update();
    } finally {
      coordinator.setUpdating(false);
    }
    const pub = run.director?.commit() ?? null;
    await flushPendingLoads();
    if (!captureTrace) return null;
    const { match, runtime } = run;
    return {
      tick: match.tick,
      writers: coordinator.layout.map(w => w.kind === "cpu" ? `cpu:${w.difficulty}` : w.kind === "human" ? `human:${w.slot}` : "idle"),
      pads: match.wrestlers.map(w => ({
        down: w.pad.down, pressed: w.pad.pressed, sx: w.pad.stick.x, sy: w.pad.stick.y,
      })),
      states: match.wrestlers.map(w => w.state),
      pairs: match.wrestlers.map(w => w.engagement ? `${w.engagement.kind}:${w.engagement.actor.index}->${w.engagement.receiver.index}` : null),
      positions: match.wrestlers.map(w => {
        const b = w.body!;
        return `${b.position.x.toFixed(2)},${b.position.y.toFixed(2)},${b.position.z.toFixed(2)},${b.yaw.toFixed(2)},${b.loc.bits}`;
      }),
      healths: match.wrestlers.map(w => runtime.condition.snapshot(w).health),
      spirits: match.wrestlers.map(w => runtime.spirit.snapshot(w).spirit),
      timers: match.wrestlers.map(w => {
        const c = runtime.clocks(w);
        return `${c.stun}/${c.getUp}/${c.lockUpPick ?? "-"}`;
      }),
      combatRng: match.rng.stateHex,
      cpuRngs: controllers.map(c => c.rng.stateHex),
      result: pub?.snapshot.result ? `${pub.snapshot.result.kind}:${pub.snapshot.result.winner}:${pub.snapshot.result.drawReason}` : null,
    };
  }

  return { run, coordinator, controllers, certificates, ports, navGeometry, adapter, stepOne, flushPendingLoads };
}

/** Simple scripted human opponent: approaches focus and periodically taps B / guards / grabs via PadSnapshot only. */
function scriptedHumanPad(_slot: number, w: Wrestler, run: MatchRun): PadSnapshot {
  const b = w.body, focus = b?.focus?.body;
  if (!b || !focus) return EMPTY_PAD;
  if (w.state === 69 || w.state === 73 || w.state === 75 || w.state === 49 || w.state === 50 || w.state === 51) {
    return run.match.tick % 4 === 0 ? padWord(BUTTON.B, BUTTON.B) : EMPTY_PAD;
  }
  if (w.state === 81) {
    return run.match.tick % 6 === 0 ? padWord(BUTTON.A, BUTTON.A) : EMPTY_PAD;
  }
  if (w.state !== 1) return EMPTY_PAD;
  const dx = focus.pelvis.x - b.pelvis.x, dz = focus.pelvis.z - b.pelvis.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 85) {
    const dir = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? BUTTON.RIGHT : BUTTON.LEFT) : (dz > 0 ? BUTTON.UP : BUTTON.DOWN);
    return padWord(dir, 0);
  }
  const mod = run.match.tick % 19;
  if (mod === 0) return padWord(BUTTON.B, BUTTON.B);
  if (mod === 9) return padWord(BUTTON.R, BUTTON.R);
  if (mod === 10 || mod === 11) return padWord(BUTTON.R, 0);
  return EMPTY_PAD;
}

interface SinglesAuditSummary {
  readonly updates: number;
  readonly result: string | null;
  readonly trace: readonly TraceRow[];
  readonly sawApproach: boolean;
  readonly sawOffense: boolean;
  readonly sawRecovery: boolean;
  readonly runningGrapples: readonly { attempts: number; connects: number }[];
}

async function runAuditedSingles(
  seed: bigint,
  writers: readonly EffectiveWriter[],
  maxUpdates: number,
  humanScript?: CpuRigOptions["humanScript"],
): Promise<SinglesAuditSummary> {
  const rig = createCpuMatchRig({ seed, writers, humanScript, runningGrappleSupported: true, hooks: { matRoll: true } });
  const { match, runtime, director } = rig.run;
  const trace: TraceRow[] = [];
  const pendingDecisionAge = [0, 0];
  const stallAnchor: { x: number; z: number; state: number; health: [number, number]; tick: number }[] = [
    { x: match.wrestlers[0].body!.pelvis.x, z: match.wrestlers[0].body!.pelvis.z, state: 1, health: [255, 255], tick: 0 },
    { x: match.wrestlers[1].body!.pelvis.x, z: match.wrestlers[1].body!.pelvis.z, state: 1, health: [255, 255], tick: 0 },
  ];
  const phaseAge = [0, 0];
  const lastPhaseKey = ["", ""];
  let sawApproach = false;
  let sawOffense = false;
  let sawRecovery = false;
  const runningGrapples = [{ attempts: 0, connects: 0 }, { attempts: 0, connects: 0 }];
  const previousAttempts = [false, false];
  const connected = new WeakSet<object>();
  const initialDistance = Math.hypot(
    match.wrestlers[0].body!.pelvis.x - match.wrestlers[1].body!.pelvis.x,
    match.wrestlers[0].body!.pelvis.z - match.wrestlers[1].body!.pelvis.z,
  );

  for (let u = 0; u < maxUpdates; u++) {
    const row = await rig.stepOne(true);
    if (!row) break;
    trace.push(row);

    // 1. No unexpected gaps.
    expect(runtime.namedGap() ?? runtime.runningGrappleGap,
      `Unexpected gap at tick ${match.tick} seed=${seed} writers=${row.writers.join(",")}`).toBeNull();

    // 2. Valid N64 words & exactly one sample per wrestler per update.
    for (let i = 0; i < 2; i++) {
      const w = match.wrestlers[i];
      assertButtonWord(w.pad.down);
      assertButtonWord(w.pad.pressed);
      expect(Number.isInteger(w.pad.stick.x) && Math.abs(w.pad.stick.x) <= STICK_LIMIT).toBe(true);
      expect(Number.isInteger(w.pad.stick.y) && Math.abs(w.pad.stick.y) <= STICK_LIMIT).toBe(true);
      expect(w.input.sampleCount).toBe(match.tick);
      expect(w.state, `Wrestler ${i} entered mat roll at tick ${match.tick}`).not.toBe(STATE.MAT_ROLL);

      // 3. No forbidden / unsupported leaves or elevated corner slots or CPU C-Left during state 70.
      const isCpu = writers[i].kind === "cpu";
      if (isCpu) {
        if (w.runningGrappleAttempt && !previousAttempts[i]) runningGrapples[i].attempts++;
        previousAttempts[i] = w.runningGrappleAttempt;
        const pair = w.engagement;
        if (pair?.kind === "running" && pair.actor === w && !connected.has(pair)) {
          runningGrapples[i].connects++;
          connected.add(pair);
        }
        expect(FORBIDDEN_LEAVES.has(w.state), `CPU ${i} entered forbidden state ${w.state} at tick ${match.tick}`).toBe(false);
        const activeMove = runtime.activeMove(w);
        if (activeMove && activeMove.owner === i && activeMove.slot !== null) {
          expect(activeMove.slot !== 129 && activeMove.slot !== 139, `CPU ${i} picked unplayed corner slot ${activeMove.slot}`).toBe(true);
        }
        if (w.state === STATE.GROUND_GRAPPLE_ACTOR) {
          expect(w.pad.down & BUTTON.C_LEFT, `CPU ${i} sent C-Left in state 70`).toBe(0);
        }
      }

      // 4. Unresolved 34/80 decision must never exceed 9 samples.
      if (runtime.selectionPending(w)) {
        pendingDecisionAge[i]++;
        expect(pendingDecisionAge[i], `Wrestler ${i} stuck in unresolved ${w.state} for ${pendingDecisionAge[i]} samples`).toBeLessThanOrEqual(9);
      } else {
        pendingDecisionAge[i] = 0;
      }

      // 5. No 180-update stall in controllable state (1 or voluntary 3) for CPU.
      const b = w.body!;
      const { x, y, z } = b.position;
      if (![x, y, z, b.yaw].every(Number.isFinite)) throw new Error(`Non-finite pose for wrestler ${i} at tick ${match.tick}`);
      const h0 = runtime.condition.snapshot(match.wrestlers[0]).health;
      const h1 = runtime.condition.snapshot(match.wrestlers[1]).health;
      const anchor = stallAnchor[i];
      const controllable = w.state === 1 || (w.state === 3 && (b.run.bits & 0x20) === 0);
      if (!isCpu || !controllable) {
        anchor.x = b.pelvis.x; anchor.z = b.pelvis.z; anchor.state = w.state; anchor.health = [h0, h1]; anchor.tick = match.tick;
      } else {
        const moved = Math.hypot(b.pelvis.x - anchor.x, b.pelvis.z - anchor.z);
        const progressed = moved >= 8 || w.state !== anchor.state || h0 !== anchor.health[0] || h1 !== anchor.health[1];
        if (progressed) {
          anchor.x = b.pelvis.x; anchor.z = b.pelvis.z; anchor.state = w.state; anchor.health = [h0, h1]; anchor.tick = match.tick;
        } else {
          // Only flag if there is an eligible path (not waiting in-ring during an outside count-out).
          const waitingCountOut = Boolean(director?.snapshot().countOut.sequenceTicks) && b.loc.bits === LOCATION.RING
            && match.wrestlers[1 - i].body!.loc.bits !== LOCATION.RING;
          if (!waitingCountOut) {
            expect(match.tick - anchor.tick, `CPU ${i} stalled in state ${w.state} for ${match.tick - anchor.tick} ticks (seed=${seed})`)
              .toBeLessThan(180);
          }
        }
      }

      // 6. Finite authored phases remain bounded by their clip/timer bound + 30 updates.
      const anim = b.animation;
      const phaseKey = `${w.state}:${w.step}:${anim?.clip.file ?? "none"}`;
      if (phaseKey !== lastPhaseKey[i]) {
        lastPhaseKey[i] = phaseKey;
        phaseAge[i] = 1;
      } else {
        phaseAge[i]++;
      }
      if (w.state === 105 || w.state === 106) {
        // Kick catch freezes the contact pose and waits up to kickCatchLimit (90) updates.
        expect(phaseAge[i], `Wrestler ${i} exceeded kick-catch timer bound in ${phaseKey}`).toBeLessThanOrEqual(120);
      } else if (anim && !anim.loop && w.state !== 1 && w.state !== 49 && w.state !== 50 && w.state !== 51) {
        expect(phaseAge[i], `Wrestler ${i} exceeded finite clip bound in ${phaseKey} (len=${anim.clip.length})`)
          .toBeLessThanOrEqual(anim.clip.length + 30);
      }

      // 7. Track progress signals.
      if (w.state === 48 || w.state === 78 || w.state === 79) sawRecovery = true;
    }

    const currDist = Math.hypot(
      match.wrestlers[0].body!.pelvis.x - match.wrestlers[1].body!.pelvis.x,
      match.wrestlers[0].body!.pelvis.z - match.wrestlers[1].body!.pelvis.z,
    );
    if (currDist < initialDistance - 40) sawApproach = true;
    if (runtime.strikeEffects > 0 || runtime.pairedEffects > 0 || runtime.blockEffects > 0) sawOffense = true;

    if (director && (director.phase === "ending" || director.phase === "finished")) break;
  }

  return {
    updates: trace.length,
    result: trace.at(-1)?.result ?? null,
    trace,
    sawApproach,
    sawOffense,
    sawRecovery,
    runningGrapples,
  };
}

describe("M10-08 CPU Enablement Gate", () => {
  const hash = createHash("sha256");
  const runningByDifficulty = {
    easy: { attempts: 0, connects: 0 }, normal: { attempts: 0, connects: 0 }, hard: { attempts: 0, connects: 0 },
  };
  let replayCount = 0, updateCount = 0;
  function recordReplayPair(first: SinglesAuditSummary, second: SinglesAuditSummary, writers: readonly EffectiveWriter[]) {
    expect(second.runningGrapples).toEqual(first.runningGrapples);
    for (const result of [first, second]) {
      const digest = createHash("sha256").update(JSON.stringify(result.trace)).digest("hex");
      hash.update(digest + "\n");
      replayCount++;
      updateCount += result.updates;
      writers.forEach((writer, index) => {
        if (writer.kind !== "cpu") return;
        const total = runningByDifficulty[writer.difficulty];
        const stats = result.runningGrapples[index];
        total.attempts += stats.attempts;
        total.connects += stats.connects;
      });
    }
  }

  afterAll(() => {
    if (replayCount === 110) {
      console.info(`RGP-D12 110 M10-08 replays SHA-256 ${hash.digest("hex")}, ${updateCount} updates, ` +
        `55/55 identical pairs, running grapples ${JSON.stringify(runningByDifficulty)}`);
    }
  });

  it("builds reviewed host capability certificates for Austin/AKI Man and rejects unsafe branches", () => {
    const { fixture, prepared } = loaded;
    const [austin, aki] = fixture.participants;
    const directedCert = buildHostCapabilityCertificate(austin, [aki], {
      clips: prepared.clips, directed: true, pinSupported: true, submissionCrawlSupported: true,
    });
    const sandboxCert = buildHostCapabilityCertificate(austin, [aki], {
      clips: prepared.clips, directed: false, pinSupported: false, submissionCrawlSupported: false,
    });

    expect(directedCert.strikes.length).toBeGreaterThanOrEqual(10);
    expect(directedCert.runningStrike).toBe(true);
    expect(directedCert.runningEvade).toEqual({ r: true, l: true });
    expect(directedCert.grabs.front).toBe(true);
    expect(directedCert.grabs.back).toBe(true);
    expect(directedCert.grabs.corner).toBe(true);
    expect(directedCert.lockupRelease.corner).toBe(true);
    expect(directedCert.lockupRelease.front).toBe(true);
    expect(directedCert.lockupRelease.back).toBe(true);
    expect(directedCert.lockupRelease.backCorner).toBe(true);
    expect(directedCert.lockupRelease.apron).toBe(true);
    expect(directedCert.lockupPicks.some(p => p.variant === "corner" && p.slot === 123)).toBe(true);
    expect(directedCert.lockupPicks.some(p => p.variant === "corner" && p.special && p.slot === 128)).toBe(true);
    expect(directedCert.lockupPicks.some(p => p.variant === "backCorner" && p.slot === 134 && p.cornerAnchorOnly)).toBe(true);
    expect(directedCert.lockupPicks.some(p => p.variant === "corner" && p.option !== null && p.cornerAnchorOnly)).toBe(true);
    expect(directedCert.lockupPicks.some(p => p.variant === "front" && p.option !== null)).toBe(true); // front whip
    expect(directedCert.lockupPicks.some(p => p.special && p.slot === 70)).toBe(true);
    expect(directedCert.rollover).toBe(true);
    expect(directedCert.taunts).toMatchObject({ standing: true, corner: true, apron: true, perch: true });
    expect(directedCert.transits).toEqual({ leaveRing: true, enterRing: true, slideIn: true });
    expect(directedCert.defense.guard).toBe(true);
    expect(directedCert.defense.grappleBlock).toBe(true);
    expect(directedCert.defense.dazedRoll).toBe(false);
    expect(directedCert.defense.groundRoll).toBe(true);
    expect(directedCert.groundStrike).toBe(true);
    expect(directedCert.pickUp).toBe(true);
    expect(directedCert.runHurdle).toBe(true);
    expect(directedCert.stepOver).toBe(false);
    expect(directedCert.matRoll).toBe(false);
    expect(directedCert.mash).toEqual({
      stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true,
    });

    // Undirected Sandbox disables 74/75 pin-hold mashing and pin-ending routes when no referee count is active.
    expect(sandboxCert.mash.pinHold).toBe(false);
    expect(sandboxCert.mash.submissionCrawlSupported).toBe(false);
    for (const certificate of [directedCert, sandboxCert]) {
      expect(certificate.lockupPicks.every(pick => !(pick.button & BUTTON.C_LEFT))).toBe(true);
    }
    // CPU-D4: Austin certifies all 8 reviewed ground openers (including Head Pound slot 236),
    // while Bradshaw's Eye Gouge (236, hypothesis continuation 15902) stays excluded.
    expect(directedCert.groundOpeners).toHaveLength(8);
    expect(directedCert.groundOpeners.some(opener => opener.slot === 236)).toBe(true);
    const bradshaw = combatCatalog.wrestlers.find(w => w.profile.id === "bradshaw")!;
    const bradshawCert = buildHostCapabilityCertificate(bradshaw, [austin], {
      clips: loaded.prepared.clips,
      directed: true,
      pinSupported: true,
      pinHoldReleaseSupported: true,
      submissionCrawlSupported: true,
    });
    expect(bradshawCert.groundOpeners.some(opener => opener.slot === 236)).toBe(false);
  });

  it("passes 3600-update CPU-vs-CPU singles across all 5 seeds, all 3 presets, and Easy vs Hard in both index assignments with identical replays", async () => {
    const matchups: readonly [string, readonly EffectiveWriter[]][] = [
      ["easy-vs-easy", [{ kind: "cpu", difficulty: "easy" }, { kind: "cpu", difficulty: "easy" }]],
      ["normal-vs-normal", [{ kind: "cpu", difficulty: "normal" }, { kind: "cpu", difficulty: "normal" }]],
      ["hard-vs-hard", [{ kind: "cpu", difficulty: "hard" }, { kind: "cpu", difficulty: "hard" }]],
      ["easy-vs-hard", [{ kind: "cpu", difficulty: "easy" }, { kind: "cpu", difficulty: "hard" }]],
      ["hard-vs-easy", [{ kind: "cpu", difficulty: "hard" }, { kind: "cpu", difficulty: "easy" }]],
    ];
    for (const seed of SEEDS) {
      for (const [label, writers] of matchups) {
        const first = await runAuditedSingles(seed, writers, MAX_SINGLES_UPDATES);
        expect(first.updates, `${label} seed=${seed} ran 0 updates`).toBeGreaterThan(0);
        expect(first.sawApproach, `${label} seed=${seed} showed no approach`).toBe(true);
        expect(first.sawOffense, `${label} seed=${seed} showed no offense`).toBe(true);
        expect(first.sawRecovery, `${label} seed=${seed} showed no recovery`).toBe(true);

        const second = await runAuditedSingles(seed, writers, MAX_SINGLES_UPDATES);
        expect(second.updates, `${label} seed=${seed} replay length mismatch`).toBe(first.updates);
        expect(second.result, `${label} seed=${seed} replay result mismatch`).toBe(first.result);
        expect(second.trace, `${label} seed=${seed} replay trace mismatch`).toEqual(first.trace);
        recordReplayPair(first, second, writers);
      }
    }
  }, 180_000);

  it("passes 3600-update scripted-human-vs-CPU singles across all 5 seeds, all 3 presets, and both index assignments with identical replays", async () => {
    for (const seed of SEEDS) {
      for (const difficulty of DIFFICULTIES) {
        for (const cpuIndex of [0, 1] as const) {
          const writers: EffectiveWriter[] = cpuIndex === 0
            ? [{ kind: "cpu", difficulty }, { kind: "human", slot: 0 }]
            : [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty }];
          const first = await runAuditedSingles(seed, writers, MAX_SINGLES_UPDATES, scriptedHumanPad);
          expect(first.updates).toBeGreaterThan(0);
          expect(first.sawApproach).toBe(true);
          expect(first.sawOffense).toBe(true);
          expect(first.sawRecovery).toBe(true);

          const second = await runAuditedSingles(seed, writers, MAX_SINGLES_UPDATES, scriptedHumanPad);
          expect(second.trace).toEqual(first.trace);
          recordReplayPair(first, second, writers);
        }
      }
    }
  }, 180_000);

  describe("Dedicated 240-update action cases at seed 42n", () => {
    it("executes standing strikes (weak & strong, directions), voluntary run B/R/L, and Full taunt / Special! pick", async () => {
      // 1. Standing weak & strong strikes across directions.
      const seenStrikeLeaves = new Set<number>();
      for (const difficulty of ["easy", "hard"] as const) {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty }, { kind: "idle" }],
          certificateOverrides: {
            0: buildCapabilityCertificate({
              key: "strikes-only",
              capabilities: loaded.fixture.participants[0].moveset.capabilities,
              slotCertified: slot => [172, 173, 174, 175, 186, 188, 205].includes(slot),
              strikes: [
                { strength: "weak", direction: "none", branches: [172, 174, 205] },
                { strength: "weak", direction: "right", branches: [173, 175, 205] },
                { strength: "strong", direction: "none", branches: [186, 174, 205] },
                { strength: "strong", direction: "up", branches: [188, 175, 205] },
              ],
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        const [cpu, dummy] = rig.run.match.wrestlers;
        cpu.body!.position.x = -35;
        dummy.body!.position.x = 35;
        cpu.body!.commitPose(true);
        dummy.body!.commitPose(true);
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === 34 || cpu.state === 35) seenStrikeLeaves.add(cpu.state);
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
      }
      expect(seenStrikeLeaves.has(34)).toBe(true);
      expect(seenStrikeLeaves.has(35)).toBe(true);

      // 2. Voluntary run B (state 7), R evade (state 6), and L duck-around (state 3 step 4).
      {
        const rig = createCpuMatchRig({
          seed: 42n, director: null,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        });
        const [cpu, dummy] = rig.run.match.wrestlers;
        let sawRun = false, sawRunStrike = false;
        for (let u = 0; u < 240 && !sawRunStrike; u++) {
          // Keep a clear, eligible approach while the CPU decides whether to run.
          if (!sawRun && cpu.state === STATE.STANDING) {
            Object.assign(cpu.body!.position, { x: -120, y: MAT_HEIGHT, z: 0 });
            Object.assign(dummy.body!.position, { x: 120, y: MAT_HEIGHT, z: 0 });
            cpu.body!.yaw = 90;
            dummy.body!.yaw = -90;
            cpu.body!.commitPose(true);
            dummy.body!.commitPose(true);
          }
          await rig.stepOne();
          if (cpu.state === 3) sawRun = true;
          if (cpu.state === 7) sawRunStrike = true;
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawRun).toBe(true);
        expect(sawRunStrike).toBe(true);
      }

      // Voluntary run R evade (slot 208 -> state 6) and L evade (11850/11851 -> state 3 step 4) under incoming threat.
      for (const kind of ["r", "l"] as const) {
        let triggered = false;
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "human", slot: 0 }],
          humanScript: (_slot, w) => (w.state === STATE.STANDING ? padWord(BUTTON.B, BUTTON.B) : EMPTY_PAD),
          certificateOverrides: {
            0: buildCapabilityCertificate({
              key: `evade-${kind}`,
              capabilities: loaded.fixture.participants[0].moveset.capabilities,
              slotCertified: () => false,
              runningStrike: false,
              runningEvade: { r: kind === "r", l: kind === "l" },
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        const [cpu, foe] = rig.run.match.wrestlers;
        for (let attempt = 0; attempt < 8 && !triggered; attempt++) {
          if (foe.state !== STATE.STANDING) rig.run.match.setState(foe, STATE.STANDING);
          if (cpu.state !== STATE.STANDING) rig.run.match.setState(cpu, STATE.STANDING);
          Object.assign(cpu.body!.position, { x: -155, y: MAT_HEIGHT, z: 0 });
          Object.assign(foe.body!.position, { x: 25, y: MAT_HEIGHT, z: 0 });
          cpu.body!.yaw = 90; foe.body!.yaw = -90;
          cpu.body!.commitPose(true); foe.body!.commitPose(true);
          rig.run.runtime.motion.startRun(cpu, rig.run.match);
          for (let u = 0; u < 16 && !triggered; u++) {
            await rig.stepOne();
            if (kind === "r" && cpu.state === STATE.EVADE_ROLL) triggered = true;
            if (kind === "l" && cpu.state === STATE.RUNNING && cpu.step === 4) triggered = true;
            expect(rig.run.runtime.namedGap()).toBeNull();
          }
        }
        expect(triggered, `Expected running evade ${kind.toUpperCase()}`).toBe(true);
      }

      // 3. Full taunt (promotes Full -> Special!) and Special! lock-up pick (slot 70).
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        });
        const [cpu, foe] = rig.run.match.wrestlers;
        cpu.body!.position.x = -125;
        foe.body!.position.x = 125;
        rig.run.runtime.spirit.set(cpu, { spirit: 100 });
        rig.run.runtime.spirit.region(cpu, rig.run.match);
        let sawTaunt = false, sawSpecial = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === STATE.TAUNT) sawTaunt = true;
          if (rig.run.runtime.spirit.snapshot(cpu).mode === "special") sawSpecial = true;
          expect(rig.run.runtime.namedGap()).toBeNull();
          if (sawTaunt && sawSpecial) break;
        }
        expect(sawTaunt).toBe(true);
        expect(sawSpecial).toBe(true);

        // Stage a strong front lock-up with Special! at grab and confirm CPU picks slot 70!
        const specialRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        });
        const [scpu, sfoe] = specialRig.run.match.wrestlers;
        scpu.body!.position.x = -32;
        sfoe.body!.position.x = 32;
        specialRig.run.runtime.spirit.startSpecial(scpu, true);
        const enter = specialRig.run.runtime.grapples.prepareLockup(scpu, sfoe, {
          strong: true, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
          specialAtGrab: true, specialRequested: false, swapped: false, whipMode: false,
        }, specialRig.run.match);
        expect(enter).toBeTruthy();
        enter!();
        let pickedSpecial70 = false;
        for (let u = 0; u < 240; u++) {
          await specialRig.stepOne();
          if (specialRig.run.runtime.activeMove(scpu)?.slot === 70) pickedSpecial70 = true;
          expect(specialRig.run.runtime.namedGap()).toBeNull();
          if (pickedSpecial70) break;
        }
        expect(pickedSpecial70).toBe(true);
      }
    });

    it("executes front whip, front/back/corner/apron grabs & eligible pick/release, ring/floor/apron escapes (110/111/155), blocked corner escape, and perch 233 -> climb-down", async () => {
      // 1. Front lock-up whip (11/12) via real C-Down pad input.
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
          certificateOverrides: {
            0: buildCapabilityCertificate({
              key: "whip-only",
              capabilities: loaded.fixture.participants[0].moveset.capabilities,
              slotCertified: () => false,
              frontWhip: true,
              grabs: { front: true },
              lockupRelease: { front: true },
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        const [cpu, foe] = rig.run.match.wrestlers;
        cpu.body!.position.x = -35; foe.body!.position.x = 35;
        let sawWhip = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === 11 && foe.state === 12) sawWhip = true;
          expect(rig.run.runtime.namedGap()).toBeNull();
          if (sawWhip) break;
        }
        expect(sawWhip).toBe(true);
      }

      // 2. Front / Back / BackCorner / Apron lock-up release (R) and Corner lock-up certified pick (never R!).
      for (const variant of ["front", "back", "backCorner", "apron"] as const) {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "normal" }, { kind: "idle" }],
          certificateOverrides: {
            0: buildCapabilityCertificate({
              key: `release-${variant}`,
              capabilities: loaded.fixture.participants[0].moveset.capabilities,
              slotCertified: () => false,
              lockupRelease: { [variant]: true },
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        const [cpu, foe] = rig.run.match.wrestlers;
        if (variant === "apron") {
          Object.assign(cpu.body!.position, { x: 0, y: MAT_HEIGHT, z: 195 });
          Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 265 });
          cpu.body!.loc.applyCode(1, cpu.body!.position);
          foe.body!.loc.applyCode(3, foe.body!.position);
          cpu.body!.yaw = 0; foe.body!.yaw = 180;
        } else if (variant === "backCorner") {
          Object.assign(foe.body!.position, { x: 230, y: MAT_HEIGHT, z: 230 });
          foe.setEndPosture(8);
          rig.run.match.setState(foe, 24);
          Object.assign(cpu.body!.position, { x: 170, y: MAT_HEIGHT, z: 170 });
        } else {
          cpu.body!.position.x = -32; foe.body!.position.x = 32;
          if (variant === "back") foe.body!.yaw = cpu.body!.yaw;
        }
        const enter = rig.run.runtime.grapples.prepareLockup(cpu, foe, {
          strong: false,
          back: variant === "back" || variant === "backCorner",
          turnbuckle: variant === "backCorner",
          defenderOnApron: variant === "apron",
          attackerOnApron: false,
          specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
        }, rig.run.match);
        expect(enter, `Failed to enter ${variant} lockup`).toBeTruthy();
        enter!();
        let released = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === 1 && !cpu.engagement) { released = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(released, `Expected ${variant} lockup release via R`).toBe(true);
      }

      // Back-corner lock-up: CPU picks certified Forearm Smash (130/132) cleanly.
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        });
        const [cpu, foe] = rig.run.match.wrestlers;
        Object.assign(foe.body!.position, { x: 230, y: MAT_HEIGHT, z: 230 });
        foe.setEndPosture(8);
        rig.run.match.setState(foe, 24);
        Object.assign(cpu.body!.position, { x: 165, y: MAT_HEIGHT, z: 165 });
        const enter = rig.run.runtime.grapples.prepareLockup(cpu, foe, {
          strong: false, back: true, turnbuckle: true, defenderOnApron: false, attackerOnApron: false,
          specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
        }, rig.run.match);
        expect(enter).toBeTruthy();
        enter!();
        let moved = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === STATE.MOVE_ACTOR) moved = true;
          expect(rig.run.runtime.namedGap()).toBeNull();
          if (moved) break;
        }
        expect(moved).toBe(true);
      }

      // Front-corner lock-up on Austin: no unreviewed flurry/elevated picks and NEVER presses R release.
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        });
        const [cpu, foe] = rig.run.match.wrestlers;
        Object.assign(foe.body!.position, { x: 230, y: MAT_HEIGHT, z: 230 });
        foe.setEndPosture(7);
        rig.run.match.setState(foe, 24);
        Object.assign(cpu.body!.position, { x: 165, y: MAT_HEIGHT, z: 165 });
        const enter = rig.run.runtime.grapples.prepareLockup(cpu, foe, {
          strong: false, back: false, turnbuckle: true, defenderOnApron: false, attackerOnApron: false,
          specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
        }, rig.run.match);
        expect(enter).toBeTruthy();
        enter!();
        for (let u = 0; u < 30; u++) {
          await rig.stepOne();
          expect(cpu.pad.pressed & BUTTON.R).toBe(0);
          expect(cpu.pad.down & BUTTON.R).toBe(0);
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
      }

      // 3. Ring -> Apron/Floor (110), Apron -> Ring (111), and Floor -> Ring slide-in (155) / climb (111).
      {
        // Floor -> Ring (155 slide-in when aligned at >=110 units from skirt!).
        const slideRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "normal" }, { kind: "idle" }],
        });
        const [cpu] = slideRig.run.match.wrestlers;
        Object.assign(cpu.body!.position, { x: 0, y: 0, z: 420 });
        cpu.body!.loc.applyCode(2, cpu.body!.position);
        cpu.body!.yaw = 180;
        cpu.body!.commitPose(true);
        let sawSlideIn = false, returnedToRing = false;
        for (let u = 0; u < 240; u++) {
          await slideRig.stepOne();
          if (cpu.state === STATE.SLIDE_IN) sawSlideIn = true;
          if (cpu.body!.loc.bits === LOCATION.RING && cpu.state === 1) { returnedToRing = true; break; }
          expect(slideRig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawSlideIn).toBe(true);
        expect(returnedToRing).toBe(true);

        // Apron -> Ring (111), starting near steps so CPU must align away from step corner first!
        const apronRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "normal" }, { kind: "idle" }],
        });
        const [acpu] = apronRig.run.match.wrestlers;
        Object.assign(acpu.body!.position, { x: 185, y: MAT_HEIGHT, z: 265 });
        acpu.body!.loc.applyCode(3, acpu.body!.position);
        acpu.body!.yaw = 180;
        acpu.body!.loc.updateSides(acpu.body!.position, acpu.body!.pelvis);
        acpu.body!.commitPose(true);
        let sawEnter111 = false, apronReturned = false;
        for (let u = 0; u < 240; u++) {
          await apronRig.stepOne();
          if (acpu.state === STATE.ENTER_RING) sawEnter111 = true;
          if (acpu.body!.loc.bits === LOCATION.RING && acpu.state === 1) { apronReturned = true; break; }
          expect(apronRig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawEnter111).toBe(true);
        expect(apronReturned).toBe(true);

        // Ring -> Outside chase (110) when count-out is disabled and opponent stays outside >= 30 updates!
        const chaseRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "normal" }, { kind: "idle" }],
          director: { rules: { countOut: { enabled: false, limit: 10 } } },
        });
        const [ccpu, cfoe] = chaseRig.run.match.wrestlers;
        Object.assign(ccpu.body!.position, { x: 0, y: MAT_HEIGHT, z: 160 });
        Object.assign(cfoe.body!.position, { x: 0, y: 0, z: 360 });
        cfoe.body!.loc.applyCode(2, cfoe.body!.position);
        ccpu.body!.commitPose(true);
        cfoe.body!.commitPose(true);
        let sawLeave110 = false;
        for (let u = 0; u < 240; u++) {
          await chaseRig.stepOne();
          if (ccpu.state === STATE.LEAVE_RING) { sawLeave110 = true; break; }
          expect(chaseRig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawLeave110).toBe(true);
      }

      // 4. Certified corner escape with blocked initial approach (floor post obstacle between CPU and ring skirt).
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "normal" }, { kind: "idle" }],
        });
        const [cpu] = rig.run.match.wrestlers;
        Object.assign(cpu.body!.position, { x: 340, y: 0, z: 340 });
        cpu.body!.loc.applyCode(2, cpu.body!.position);
        cpu.body!.yaw = -135;
        cpu.body!.commitPose(true);
        let returned = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.body!.loc.bits === LOCATION.RING && cpu.state === 1) { returned = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(returned).toBe(true);
      }

      // 5. Perch 233 -> climb-down sequence via real pad input!
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
          certificateOverrides: {
            0: buildCapabilityCertificate({
              key: "perch-only",
              capabilities: loaded.fixture.participants[0].moveset.capabilities,
              slotCertified: () => false,
              taunts: { perch: true },
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        const [cpu, foe] = rig.run.match.wrestlers;
        Object.assign(cpu.body!.position, { x: 200, y: MAT_HEIGHT, z: 200 });
        Object.assign(foe.body!.position, { x: -160, y: MAT_HEIGHT, z: -160 });
        cpu.body!.commitPose(true);
        foe.body!.commitPose(true);
        rig.run.runtime.spirit.set(cpu, { spirit: 100 });
        rig.run.runtime.spirit.region(cpu, rig.run.match);
        let sawClimb = false, sawPerch = false, sawTaunt233 = false, sawDescend = false, backInRing = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === 10 && cpu.step === 0) sawClimb = true;
          if (cpu.state === 10 && cpu.step === 3) sawPerch = true;
          if (cpu.state === 10 && cpu.step === 5 && rig.run.runtime.activeMove(cpu)?.slot === 233) sawTaunt233 = true;
          if (cpu.state === 10 && cpu.step === 4) sawDescend = true;
          if (sawDescend && cpu.state === 1 && cpu.body!.loc.bits === LOCATION.RING) { backInRing = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawClimb).toBe(true);
        expect(sawPerch).toBe(true);
        expect(sawTaunt233).toBe(true);
        expect(sawDescend).toBe(true);
        expect(backInRing).toBe(true);
      }
    }, 30_000);
  });

  describe("Dedicated 240-update mat & defense cases at seed 42n", () => {
    it("executes reviewed ground opener & rollover, pin escape mash cadence, no-crawl & crawl-capable submissions, stun/get-up, delayed guard/grapple-block, and valid reversal press", async () => {
      // 1. Reviewed ground opener (face down head -> Austin's Sitting Reverse Armbar, slot 238) and rollover (54/55).
      {
        const groundRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        });
        const [cpu, foe] = groundRig.run.match.wrestlers;
        groundRig.run.runtime.condition.set(foe, { health: 40, lastDamage: 40 });
        Object.assign(foe.body!.position, { x: 30, y: MAT_HEIGHT, z: 0 });
        foe.setEndPosture(47); // lying face down -> Austin slot 238 reviewed!
        groundRig.run.match.setState(foe, STATE.LYING);
        groundRig.run.runtime.timers.extendGetUp(foe, 120);
        // Place CPU right next to foe's actual head joint so resolveAtHead is deterministically true.
        const head = foe.body!.joints[4];
        Object.assign(cpu.body!.position, { x: head.x - 25, y: MAT_HEIGHT, z: head.z });
        cpu.body!.commitPose(true);
        let sawGround = false, sawMove = false;
        for (let u = 0; u < 240; u++) {
          await groundRig.stepOne();
          if (cpu.state === STATE.GROUND_GRAPPLE_ACTOR) sawGround = true;
          if (sawGround && cpu.state === STATE.MOVE_ACTOR) { sawMove = true; break; }
          expect(groundRig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawGround).toBe(true);
        expect(sawMove).toBe(true);

        // Rollover (54/55) when face-up head has no certified ground opener, groundStrike, or pickUp.
        const rollRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        });
        (rollRig.certificates as CapabilityCertificate[])[0] = Object.freeze({
          ...rollRig.certificates[0],
          groundOpeners: Object.freeze([]),
          groundStrike: false,
          pickUp: false,
        });
        const [rcpu, rfoe] = rollRig.run.match.wrestlers;
        rollRig.run.runtime.condition.set(rfoe, { health: 40, lastDamage: 40 });
        Object.assign(rfoe.body!.position, { x: 30, y: MAT_HEIGHT, z: 0 });
        rfoe.setEndPosture(46); // lying face up -> no ground opener / strike / pickUp -> CPU rolls over!
        rollRig.run.match.setState(rfoe, STATE.LYING);
        rollRig.run.runtime.timers.extendGetUp(rfoe, 120);
        const rHead = rfoe.body!.joints[4];
        Object.assign(rcpu.body!.position, { x: rHead.x - 25, y: MAT_HEIGHT, z: rHead.z });
        rcpu.body!.commitPose(true);
        let sawRollover = false;
        for (let u = 0; u < 240; u++) {
          await rollRig.stepOne();
          if (rcpu.state === STATE.ROLLOVER_ACTOR && rfoe.state === STATE.ROLLOVER_RECEIVER) { sawRollover = true; break; }
          expect(rollRig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawRollover).toBe(true);
      }

      // 2. Pin escape & mash cadence (>= 3 updates between accepted presses, no leaked mash into standing).
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }],
        });
        const [actor, cpu] = rig.run.match.wrestlers;
        actor.body!.position.x = -30; cpu.body!.position.x = 30;
        cpu.setEndPosture(46);
        rig.run.match.setState(cpu, STATE.LYING);
        expect(rig.run.runtime.mat.startPin(actor, cpu, rig.run.match)).toBeTruthy();
        const mashTicks: number[] = [];
        let kickedOut = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === STATE.PIN_RECEIVER && (cpu.pad.pressed & BUTTON.B)) mashTicks.push(rig.run.match.tick);
          if (cpu.state === STATE.LYING && !cpu.engagement) { kickedOut = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(kickedOut).toBe(true);
        expect(mashTicks.length).toBeGreaterThan(0);
        for (let i = 1; i < mashTicks.length; i++) {
          expect(mashTicks[i] - mashTicks[i - 1]).toBeGreaterThanOrEqual(CPU_PRESETS.hard.mashInterval);
        }
      }

      // 3. Submission crawl-capable: BOTH passive neutral escape (submissionCrawlSupported: false + null hook) AND MATREC-D7 mash!
      for (const crawlSupported of [false, true]) {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }],
          submissionCrawlSupported: crawlSupported,
          hooks: crawlSupported ? undefined : { submissionCrawl: () => null },
        });
        const [actor, cpu] = rig.run.match.wrestlers;
        const contSlot = actor.moveset!.continuations.get(238)!;
        const continuation = availableAttack(actor.moveset!, contSlot, combatCatalog)!;
        await loaded.prepared.clips.load([continuation.master.actorFile, continuation.master.receiverFile]);
        actor.body!.position.x = -30; cpu.body!.position.x = 30;
        expect(rig.run.runtime.mat.startSubmission(actor, continuation, actor, cpu, rig.run.match)).toBeTruthy();
        const startPos = { ...cpu.body!.position };
        let presses = 0, escaped = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === STATE.SUBMISSION_RECEIVER) {
            if (cpu.pad.pressed !== 0) presses++;
            expect(cpu.body!.position.x).toBeCloseTo(startPos.x, 4);
            expect(cpu.body!.position.z).toBeCloseTo(startPos.z, 4);
          }
          if (cpu.state === STATE.LYING && !cpu.engagement) { escaped = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(escaped).toBe(true);
        if (!crawlSupported) {
          expect(presses).toBe(0);
        } else {
          expect(presses).toBeGreaterThan(0);
        }
      }

      // 4. Stun (50) mash & get-up (49 -> 79 -> 48 -> 1 with centered stick in 78/79).
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }],
        });
        const [, cpu] = rig.run.match.wrestlers;
        rig.run.runtime.timers.startStun(cpu, { type: 2 });
        rig.run.match.setState(cpu, STATE.DAZED);
        let recoveredStun = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === 1) { recoveredStun = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(recoveredStun).toBe(true);

        cpu.setEndPosture(46);
        rig.run.match.setState(cpu, STATE.LYING);
        rig.run.runtime.timers.extendGetUp(cpu, 20);
        let sawGetUp = false, stood = false;
        for (let u = 0; u < 240; u++) {
          await rig.stepOne();
          if (cpu.state === STATE.GETTING_UP || cpu.state === STATE.QUICK_RECOVERY) {
            sawGetUp = true;
            expect(cpu.pad.stick).toMatchObject({ x: 0, y: 0, tilted: false });
          }
          if (sawGetUp && cpu.state === 1) { stood = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawGetUp).toBe(true);
        expect(stood).toBe(true);
      }

      // 5. Delayed guard (76) and grapple block (107) + valid lock-up reversal press (82) with identical replay outcome.
      {
        const guardRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }],
          humanScript: (_slot, w, r) => (w.state === 1 && r.match.tick % 20 === 0 ? padWord(BUTTON.B, BUTTON.B) : EMPTY_PAD),
          certificateOverrides: {
            1: buildCapabilityCertificate({
              key: "guard-only",
              capabilities: loaded.fixture.participants[1].moveset.capabilities,
              slotCertified: () => false,
              defense: { guard: true },
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        const [human, cpu] = guardRig.run.match.wrestlers;
        human.body!.position.x = -55; cpu.body!.position.x = 55;
        let sawGuard = false;
        for (let u = 0; u < 240; u++) {
          await guardRig.stepOne();
          if (cpu.state === STATE.GUARD || cpu.state === STATE.BLOCK) { sawGuard = true; break; }
          expect(guardRig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawGuard).toBe(true);

        const blockRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }],
          humanScript: (_slot, w, r) => {
            if (w.state === 1 && r.match.tick % 40 === 0) return padWord(BUTTON.A, BUTTON.A);
            if (w.state === 80 && r.match.tick % 40 < 8) return padWord(BUTTON.A, 0);
            if (w.state === 81) return padWord(BUTTON.R, BUTTON.R);
            return EMPTY_PAD;
          },
          certificateOverrides: {
            1: buildCapabilityCertificate({
              key: "grapple-block-only",
              capabilities: loaded.fixture.participants[1].moveset.capabilities,
              slotCertified: () => false,
              defense: { grappleBlock: true },
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        const [ghuman, gcpu] = blockRig.run.match.wrestlers;
        ghuman.body!.position.x = -45; gcpu.body!.position.x = 45;
        let sawGrappleBlock = false;
        for (let u = 0; u < 240; u++) {
          await blockRig.stepOne();
          if (gcpu.state === STATE.GRAPPLE_BLOCK || gcpu.state === STATE.GRAB_COUNTER_ACTOR) { sawGrappleBlock = true; break; }
          expect(blockRig.run.runtime.namedGap()).toBeNull();
        }
        expect(sawGrappleBlock).toBe(true);

        // Lock-up receiver timed L press + unchanged engine roll outcome under replay.
        // Because `hard.timedCounter` is 520/1000 per unique lock-up threat, run up to 6
        // fresh lock-ups on the same deterministic RNG stream and verify replay identity.
        const runReversalCase = async () => {
          const revRig = createCpuMatchRig({
            seed: 42n,
            writers: [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }],
            humanScript: (_slot, w, r) => (
              w.state === 81 && r.runtime.grapples.lockupPhase(w.engagement!)?.phase === "picking" && w.frame >= 12
                ? padWord(BUTTON.A, BUTTON.A)
                : EMPTY_PAD
            ),
          });
          const [actor, def] = revRig.run.match.wrestlers;
          let pressedL = false;
          let rolled = false;
          for (let attempt = 0; attempt < 6 && !pressedL; attempt++) {
            if (actor.engagement) revRig.run.match.release(actor.engagement, STATE.STANDING, STATE.STANDING);
            if (actor.state !== STATE.STANDING) revRig.run.match.setState(actor, STATE.STANDING);
            if (def.state !== STATE.STANDING) revRig.run.match.setState(def, STATE.STANDING);
            Object.assign(actor.body!.position, { x: -32, y: MAT_HEIGHT, z: 0 });
            Object.assign(def.body!.position, { x: 32, y: MAT_HEIGHT, z: 0 });
            actor.body!.yaw = 90; def.body!.yaw = -90;
            actor.body!.commitPose(true); def.body!.commitPose(true);
            const enter = revRig.run.runtime.grapples.prepareLockup(actor, def, {
              strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
              specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
            }, revRig.run.match);
            enter!();
            for (let u = 0; u < 20; u++) {
              await revRig.stepOne();
              if (def.pad.pressed & BUTTON.L) pressedL = true;
              if (def.engagement?.reversal.rolled) rolled = true;
              expect(revRig.run.runtime.namedGap()).toBeNull();
              if (pressedL && rolled) break;
            }
          }
          return { pressedL, rolled, rng: revRig.run.match.rng.stateHex, state: def.state };
        };
        const r1 = await runReversalCase();
        const r2 = await runReversalCase();
        expect(r1.pressedL).toBe(true);
        expect(r1.rolled).toBe(true);
        expect(r2).toEqual(r1);
      }
    }, 30_000);

    it("rejects unreviewed ground/reversal, elevated corner, front-corner release, drag, and unsafe apron/step branches before any pad attempt", () => {
      const { fixture, prepared } = loaded;
      const [austin, aki] = fixture.participants;
      const cert = buildHostCapabilityCertificate(austin, [aki], {
        clips: prepared.clips, directed: true, pinSupported: true, submissionCrawlSupported: true,
      });

      const baseSelf = Object.freeze({
        index: 0, available: true, attackable: true, position: { x: 0, y: 90, z: 0 }, pelvis: { x: 0, y: 110, z: 0 },
        head: { x: 0, y: 110, z: 40 }, feet: { x: 0, y: 110, z: -40 }, yaw: 0, surface: "ring" as const,
        baseSide: 0, touchedWalls: [] as number[], leaf: 1,
        posture: { lying: false, faceDown: false, sitting: false }, cornerPose: false,
        health: 255, maxHealth: 255, bleeding: false, ko: false, spirit: 50, spiritMode: "normal" as const,
        visible: { actionId: 1, phase: "stance" as const, approaching: false, running: null, key: "1:stance" },
      });

      // 1. Unreviewed ground opener (Bradshaw face up at head -> Eye Gouge slot 236 has hypothesis continuation 15902).
      const bradshaw = combatCatalog.wrestlers.find(w => w.profile.id === "bradshaw")!;
      const bradshawCert = buildHostCapabilityCertificate(bradshaw, [loaded.fixture.participants[1]], {
        clips: loaded.prepared.clips,
        directed: true,
        pinSupported: true,
        pinHoldReleaseSupported: true,
        submissionCrawlSupported: true,
      });
      const faceUpFacts: PerceptionFacts = Object.freeze({
        tick: 1, selfIndex: 0, focusIndex: 1,
        self: baseSelf,
        focus: Object.freeze({
          ...baseSelf, index: 1, leaf: 49, pelvis: { x: 0, y: 100, z: 40 }, head: { x: 0, y: 100, z: 20 },
          feet: { x: 0, y: 100, z: 80 }, posture: { lying: true, faceDown: false, sitting: false },
          visible: { actionId: 49, phase: "down" as const, approaching: false, running: null, key: "49:down" },
        }),
        engagement: null, director: null,
        affordances: { contacts: [], corner: null, apron: null, committed: false },
      });
      const groundActions = legalActions(faceUpFacts, bradshawCert);
      expect(groundActions.some(a => a.cls === "ground")).toBe(false);
      expect(groundActions.some(a => a.cls === "rollover")).toBe(true);

      // 2. Uncertified ground reversal (groundReversalSupported: false -> no counter action emitted in 71 setup).
      const noGroundRevCert = buildHostCapabilityCertificate(loaded.fixture.participants[0], [loaded.fixture.participants[1]], {
        clips: loaded.prepared.clips,
        directed: true,
        pinSupported: true,
        pinHoldReleaseSupported: true,
        submissionCrawlSupported: true,
        groundReversalSupported: false,
      });
      const groundRevFacts: PerceptionFacts = Object.freeze({
        ...faceUpFacts,
        self: Object.freeze({ ...baseSelf, leaf: 71 }),
        engagement: Object.freeze({
          id: 1, kind: "ground", actorIndex: 1, receiverIndex: 0, phase: "setup" as const,
          variant: { front: true, back: false, corner: false, apron: false, strong: false },
          specialAtGrab: null, holdKind: null, noCrawl: null,
        }),
      });
      expect(legalActions(groundRevFacts, noGroundRevCert)).toEqual([]);
      expect(legalActions(groundRevFacts, cert).some(a => a.id === "counter:ground")).toBe(true);

      // 3. Ground drag (state 70 actor -> never emits C-Left).
      const groundActorFacts: PerceptionFacts = Object.freeze({
        ...groundRevFacts,
        self: Object.freeze({ ...baseSelf, leaf: 70 }),
        engagement: Object.freeze({ ...groundRevFacts.engagement!, actorIndex: 0, receiverIndex: 1, phase: "decision" as const }),
      });
      expect(legalActions(groundActorFacts, cert)).toEqual([]);

      // 4. Front-corner release is certified in state 81 picking; corner-anchored whip and elevated
      // picks require a true corner anchor (omitted when engagement.corner is null, e.g. mid-rope lean).
      const ropeLeanPickFacts: PerceptionFacts = Object.freeze({
        ...faceUpFacts,
        self: Object.freeze({ ...baseSelf, leaf: 81 }),
        engagement: Object.freeze({
          id: 2, kind: "lockup", actorIndex: 0, receiverIndex: 1, phase: "picking" as const, corner: null,
          variant: { front: false, back: false, corner: true, apron: false, strong: true },
          specialAtGrab: true, holdKind: null, noCrawl: null,
        }),
      });
      const ropeLeanActions = legalActions(ropeLeanPickFacts, cert);
      expect(ropeLeanActions.some(a => a.cls === "release")).toBe(true);
      expect(ropeLeanActions.some(a => a.id === "pick:corner:whip")).toBe(false);
      // With a true corner anchor, front-corner whip becomes legal; during climb setup, no picks/releases/rolls fire.
      const anchoredCornerActions = legalActions(Object.freeze({
        ...ropeLeanPickFacts,
        engagement: Object.freeze({ ...ropeLeanPickFacts.engagement!, corner: 0 }),
      }), cert);
      expect(anchoredCornerActions.some(a => a.id === "pick:corner:whip")).toBe(true);
      const climbSetupFacts: PerceptionFacts = Object.freeze({
        ...ropeLeanPickFacts,
        engagement: Object.freeze({ ...ropeLeanPickFacts.engagement!, phase: "setup" as const, corner: 0 }),
      });
      expect(legalActions(climbSetupFacts, cert)).toEqual([]);

      // 5. Unsafe apron near-step transit rejected before pad attempt.
      const nearStepFacts: PerceptionFacts = Object.freeze({
        ...faceUpFacts,
        self: Object.freeze({ ...baseSelf, surface: "apron" as const }),
        affordances: {
          contacts: [], corner: null,
          apron: { side: 0, along: 210, limit: 220, nearStep: true },
          committed: false,
        },
      });
      expect(legalActions(nearStepFacts, cert).some(a => a.cls === "transit")).toBe(false);

      // 6. Front-corner lock-up is now certified for Austin/AKI Man (mat moves + immediate 48/48 release),
      // so rope-lean (23) and staggering (53) grabs are legal when grabs.corner is certified, and withheld if disabled.
      expect(cert.grabs.corner).toBe(true);
      const uncertifiedCorner = Object.freeze({ ...cert, grabs: Object.freeze({ ...cert.grabs, corner: false }) });
      for (const unsafeLeaf of [STATE.ROPE_LEAN, STATE.STAGGERING] as const) {
        const unsafeGrabFacts: PerceptionFacts = Object.freeze({
          tick: 1, selfIndex: 0, focusIndex: 1,
          self: baseSelf,
          focus: Object.freeze({
            ...baseSelf, index: 1, leaf: unsafeLeaf, pelvis: { x: 0, y: 100, z: 45 }, position: { x: 0, y: 90, z: 45 },
            yaw: 180, cornerPose: unsafeLeaf === STATE.ROPE_LEAN,
            visible: { actionId: unsafeLeaf, phase: "stunned" as const, approaching: false, running: null, key: `${unsafeLeaf}:stunned` },
          }),
          engagement: null, director: null,
          affordances: { contacts: [], corner: null, apron: null, committed: false },
        });
        expect(legalActions(unsafeGrabFacts, uncertifiedCorner).some(a => a.cls === "grapple")).toBe(false);
      }

      // 7. Equidistant face-up lying target (where only feet is certified on Bradshaw, head=236 Eye Gouge unreviewed) withholds ground opener.
      const midpointFaceUpFacts: PerceptionFacts = Object.freeze({
        ...faceUpFacts,
        focus: Object.freeze({
          ...faceUpFacts.focus!,
          pelvis: { x: 0, y: 100, z: 40 },
          head: { x: -30, y: 100, z: 40 },
          feet: { x: 28, y: 100, z: 40 },
        }),
      });
      expect(legalActions(midpointFaceUpFacts, bradshawCert).some(a => a.cls === "ground")).toBe(false);
    });
  });

  describe("120-update writer handoff, routing & combat RNG isolation cases", () => {
    it("handles all 6 directed Idle/Controller2/CPU transitions, burst requests, unresolved 34/80 cancellation, resolved attacks, established pairs, state 163 suppression, reruns, and pause", async () => {
      const modes: readonly EffectiveWriter[] = [
        { kind: "idle" },
        { kind: "human", slot: 1 },
        { kind: "cpu", difficulty: "normal" },
      ];

      // 1. All 6 directed transitions (120 updates each) with real InputRouter & Controller 2.
      for (const from of modes) {
        for (const to of modes) {
          if (from.kind === to.kind) continue;
          const win = new EventTarget();
          const pads: (ReturnType<typeof createController> | null)[] = [];
          let poll: FrameRequestCallback | undefined;
          const router = new InputRouter({
            window: win, document: new EventTarget(), hidden: () => false, gamepads: () => pads,
            requestFrame: cb => { poll = cb; return 1; }, cancelFrame: () => { poll = undefined; },
          });
          router.start();
          const p2Pad = pads[2] = createController(2);
          poll?.(16);
          router.assignDevice(1, router.devices().gamepads[0].device);
          const session = router.beginMatch([{ kind: "human", slot: 0 }, from.kind === "human" ? { kind: "human", slot: 1 } : { kind: "idle" }], () => false);
          session.setPhase("running");

          const cpu = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "normal", neutralOnFirstTurn: from.kind === "cpu" });
          const adapter = new PerceptionAdapter();
          let run!: MatchRun;
          let ports!: ReturnType<typeof createRuntimePerceptionPorts>;
          let cert!: CapabilityCertificate;
          let nav!: ReturnType<MatchRun["runtime"]["motion"]["navigationGeometry"]>;

          const coordinator = new WriterCoordinator([{ kind: "human", slot: 0 }, from], {
            router: session,
            onCpuTurn: (w, m, diff) => {
              if (cpu.difficulty !== diff) cpu.setDifficulty(diff);
              return cpu.step(adapter.snapshotFacts(w, m, ports), cert, nav);
            },
            onInvalidate: (index, newlyAcquired, next) => {
              if (index === 1) {
                if (next.kind === "cpu") cpu.setDifficulty(next.difficulty);
                cpu.invalidate(newlyAcquired);
              }
            },
          });

          const participants = loaded.fixture.participants.map((row, idx) => ({
            ...row, source: coordinator.sourceFor(idx), control: coordinator.controlFor(idx),
          }));
          run = createMatch(loaded.prepared, participants, 42n, undefined, { director: {} });
          ports = createRuntimePerceptionPorts(run.runtime, run.director);
          nav = run.runtime.motion.navigationGeometry();
          cert = buildHostCapabilityCertificate(loaded.fixture.participants[1], [loaded.fixture.participants[0]], {
            clips: loaded.prepared.clips, directed: true, pinSupported: true, submissionCrawlSupported: true,
          });

          try {
            // Run 20 updates in `from` mode.
            for (let u = 0; u < 20; u++) {
              while (run.runtime.loadingMove) await new Promise(r => setTimeout(r, 0));
              poll?.(100 + u * 33);
              coordinator.prepareUpdate(run.match, (w, m) => run.runtime.cancelPendingDecision(w, m));
              run.match.update();
              run.director?.commit();
            }

            // Hold button A on Controller 2 across transition to verify release/center gate on return to Controller 2.
            p2Pad.buttons[0].pressed = true;
            poll?.(900);

            // Switch from -> to.
            expect(coordinator.setWriters([{ kind: "human", slot: 0 }, to])).toBe(true);
            poll?.(933);
            coordinator.prepareUpdate(run.match, (w, m) => run.runtime.cancelPendingDecision(w, m));
            run.match.update();
            run.director?.commit();

            // Newly acquired CPU emits neutral on first update; newly acquired human ignores held pre-switch button.
            if (to.kind === "cpu") {
              expect(run.match.wrestlers[1].pad.down).toBe(0);
              expect(run.match.wrestlers[1].pad.pressed).toBe(0);
            } else if (to.kind === "human") {
              expect(run.match.wrestlers[1].pad.down).toBe(0);
              // Release & center, then fresh press works!
              p2Pad.buttons[0].pressed = false;
              poll?.(966);
              coordinator.prepareUpdate(run.match, (w, m) => run.runtime.cancelPendingDecision(w, m));
              run.match.update();
              run.director?.commit();
              p2Pad.buttons[0].pressed = true;
              poll?.(1000);
              coordinator.prepareUpdate(run.match, (w, m) => run.runtime.cancelPendingDecision(w, m));
              run.match.update();
              run.director?.commit();
              expect(run.match.wrestlers[1].pad.pressed & BUTTON.A).toBe(BUTTON.A);
              p2Pad.buttons[0].pressed = false;
            }

            // Finish remaining updates up to 120 with zero gaps/exceptions.
            for (let u = 0; u < 95; u++) {
              while (run.runtime.loadingMove) await new Promise(r => setTimeout(r, 0));
              if (run.director?.phase !== "active") break;
              poll?.(1100 + u * 33);
              coordinator.prepareUpdate(run.match, (w, m) => run.runtime.cancelPendingDecision(w, m));
              run.match.update();
              run.director?.commit();
              expect(run.runtime.namedGap()).toBeNull();
            }
          } finally {
            session.dispose();
            router.dispose();
          }
        }
      }

      // 2. Burst requests, unresolved 34/80 at 1 & 7 samples, resolved 8-sample attack, established pair, state 163, rerun.
      for (const holdSamples of [1, 7, 8] as const) {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "idle" }, { kind: "human", slot: 1 }],
          humanScript: (_slot, _w, r) => (r.match.tick === 0 ? padWord(BUTTON.B, BUTTON.B) : padWord(BUTTON.B, 0)),
        });
        rig.run.match.wrestlers[0].body!.position.x = -35;
        rig.run.match.wrestlers[1].body!.position.x = 35;
        for (let u = 0; u < holdSamples; u++) await rig.stepOne();
        const p2 = rig.run.match.wrestlers[1];
        expect(p2.state).toBe(holdSamples === 8 ? 35 : 34);

        // Burst of 3 writer changes before one update: Human -> Idle -> CPU(easy) -> CPU(hard).
        rig.coordinator.setWriters([{ kind: "idle" }, { kind: "idle" }]);
        rig.coordinator.setWriters([{ kind: "idle" }, { kind: "cpu", difficulty: "easy" }]);
        rig.coordinator.setWriters([{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }]);
        await rig.stepOne();

        if (holdSamples < 8) {
          expect(p2.state).toBe(1); // Unresolved 34 cancelled cleanly!
        } else {
          expect(p2.state).toBe(35); // Resolved 8-sample strong strike continues through normal rules!
        }
        expect(p2.pad.down).toBe(0); // Neutral first CPU sample!
        expect(rig.controllers[1].difficulty).toBe("hard");
      }

      // Established pair continues across writer switch; state 163 suppresses CPU turn; same-update rerun reuses sampled word.
      {
        const rig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }],
        });
        const [p1, p2] = rig.run.match.wrestlers;
        p1.body!.position.x = -32; p2.body!.position.x = 32;
        const enter = rig.run.runtime.grapples.prepareLockup(p2, p1, {
          strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
          specialAtGrab: false, specialRequested: false, swapped: false, whipMode: false,
        }, rig.run.match);
        enter!();
        await rig.stepOne();
        rig.coordinator.setWriters([{ kind: "idle" }, { kind: "idle" }]);
        await rig.stepOne();
        expect(p2.engagement).not.toBeNull(); // Established pair survives handoff!

        // State 163 suppression & same-update rerun guard.
        const rig2 = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }],
        });
        const p2b = rig2.run.match.wrestlers[1];
        let turnCalls = 0;
        const origStep = rig2.controllers[1].step.bind(rig2.controllers[1]);
        rig2.controllers[1].step = (...args) => { turnCalls++; return origStep(...args); };
        p2b.rerun = true;
        await rig2.stepOne();
        expect(turnCalls).toBe(1); // Rerun did NOT call CPU planner twice!

        // Define state 163 temporarily on a fresh match to confirm suppression leaves CPU buffer neutral.
        rig2.run.match.states.define({ id: 163, name: "suppressed", parent: "Control", update() {} });
        rig2.run.match.setState(p2b, 163);
        const before163 = turnCalls;
        await rig2.stepOne();
        expect(turnCalls).toBe(before163);
        expect(p2b.pad.down).toBe(0);
        expect(p2b.pad.pressed).toBe(0);

        // Unresolved 80 (grab attempt) at 1 and 7 samples cancels cleanly on writer switch.
        for (const grabSamples of [1, 7] as const) {
          const gRig = createCpuMatchRig({
            seed: 42n,
            writers: [{ kind: "idle" }, { kind: "human", slot: 1 }],
            humanScript: (_slot, _w, r) => (r.match.tick === 0 ? padWord(BUTTON.A, BUTTON.A) : padWord(BUTTON.A, 0)),
          });
          gRig.run.match.wrestlers[0].body!.position.x = -120;
          gRig.run.match.wrestlers[1].body!.position.x = 120;
          for (let u = 0; u < grabSamples; u++) await gRig.stepOne();
          expect(gRig.run.match.wrestlers[1].state).toBe(80);
          gRig.coordinator.setWriters([{ kind: "idle" }, { kind: "cpu", difficulty: "normal" }]);
          await gRig.stepOne();
          expect(gRig.run.match.wrestlers[1].state).toBe(1);
          expect(gRig.run.match.wrestlers[1].pad.down).toBe(0);
        }

        // Pause with a due reaction drops stale threat/gesture while preserving private CPU RNG.
        const pauseRig = createCpuMatchRig({
          seed: 42n,
          writers: [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty: "hard" }],
          humanScript: (_slot, w) => (w.state === 1 ? padWord(BUTTON.B, BUTTON.B) : EMPTY_PAD),
          certificateOverrides: {
            1: buildCapabilityCertificate({
              key: "pause-guard",
              capabilities: loaded.fixture.participants[1].moveset.capabilities,
              slotCertified: () => false,
              defense: { guard: true },
              mash: { stun: true, pin: true, pinHold: true, submissionNoCrawl: true, submissionCrawlSupported: true },
            }),
          },
        });
        pauseRig.run.match.wrestlers[0].body!.position.x = -55;
        pauseRig.run.match.wrestlers[1].body!.position.x = 55;
        // Let human enter attack (tick 0..1) and CPU observe threat for 2 ticks (reactionDelay = 3, almost due!).
        for (let u = 0; u < 4; u++) await pauseRig.stepOne();
        const rngBeforePause = pauseRig.controllers[1].rng.stateHex;
        // Pause boundary invalidates CPU plan while preserving its RNG stream.
        pauseRig.coordinator.invalidate();
        await pauseRig.stepOne();
        expect(pauseRig.controllers[1].rng.stateHex).toBe(rngBeforePause);
        expect(pauseRig.run.match.wrestlers[1].state).not.toBe(STATE.GUARD);
      }
    }, 60_000);

    it("keeps combat RNG strictly isolated from CPU RNG and difficulty/enablement changes for identical sampled pads", async () => {
      // 1. Run a 120-update CPU-vs-CPU match and record every effective sampled PadSnapshot + combat RNG hex!
      const cpuRig = createCpuMatchRig({
        seed: 42n,
        writers: [{ kind: "cpu", difficulty: "normal" }, { kind: "cpu", difficulty: "hard" }],
      });
      const capturedPads: [PadSnapshot, PadSnapshot][] = [];
      const combatRngs: string[] = [];
      const finalHealths: [number, number][] = [];
      for (let u = 0; u < 120; u++) {
        await cpuRig.stepOne();
        const [w0, w1] = cpuRig.run.match.wrestlers;
        capturedPads.push([
          padWord(w0.pad.down, w0.pad.pressed, { ...w0.pad.stick }),
          padWord(w1.pad.down, w1.pad.pressed, { ...w1.pad.stick }),
        ]);
        combatRngs.push(cpuRig.run.match.rng.stateHex);
        finalHealths.push([
          cpuRig.run.runtime.condition.snapshot(w0).health,
          cpuRig.run.runtime.condition.snapshot(w1).health,
        ]);
      }

      // 2. Replay the exact captured pads as scripted human writers (CPU disabled) AND run an isolated CPU controller with preset flips!
      const replayRig = createCpuMatchRig({
        seed: 42n,
        writers: [{ kind: "human", slot: 0 }, { kind: "human", slot: 1 }],
        humanScript: (slot, _w, r) => capturedPads[r.match.tick]?.[slot] ?? EMPTY_PAD,
      });
      const isolatedCpu = new CpuController({ wrestlerIndex: 1, matchSeed: 42n, difficulty: "easy" });
      for (let u = 0; u < 120; u++) {
        if (u === 30) isolatedCpu.setDifficulty("hard");
        if (u === 70) isolatedCpu.setDifficulty("normal");
        const facts = replayRig.adapter.snapshotFacts(replayRig.run.match.wrestlers[1], replayRig.run.match, replayRig.ports);
        isolatedCpu.step(facts, replayRig.certificates[1], replayRig.navGeometry);
        await replayRig.stepOne();
        expect(replayRig.run.match.rng.stateHex).toBe(combatRngs[u]);
        expect([
          replayRig.run.runtime.condition.snapshot(replayRig.run.match.wrestlers[0]).health,
          replayRig.run.runtime.condition.snapshot(replayRig.run.match.wrestlers[1]).health,
        ]).toEqual(finalHealths[u]);
      }
      // Private CPU RNG stream stays completely distinct from combat RNG.
      expect(isolatedCpu.rng.stateHex).not.toBe(replayRig.run.match.rng.stateHex);
    });
  });
});

describe("RGP-D10–D13 running grapple CPU opt-in", () => {
  const front = [16724, 16725, 16726] as const;
  const back = [16754, 16755, 16756] as const;

  function setRun(rig: ReturnType<typeof createCpuMatchRig>, index: 0 | 1, rear: boolean) {
    const { match, runtime } = rig.run;
    const actor = match.wrestlers[index], focus = match.wrestlers[1 - index];
    const gap = rear ? 205 : 265;
    actor.body!.yaw = 0;
    focus.body!.yaw = rear ? 0 : 180;
    actor.body!.rebasePelvis({ x: 0, z: -gap / 2 });
    focus.body!.rebasePelvis({ x: 0, z: gap / 2 });
    expect(runtime.motion.startRun(actor, match)).toBe(true);
    actor.body!.rebasePelvis({ x: 0, z: -gap / 2 });
    return { actor, focus };
  }

  it.each([{ index: 0, rear: false, slot: 104, files: front }, { index: 1, rear: true, slot: 105, files: back }] as const)(
    "runs and connects cold slot $slot through the CPU pad writer", async ({ index, rear, slot, files }) => {
      const resources = await loadFixture();
      const library = resources.prepared.clips;
      for (const file of files) expect(() => library.get(file)).toThrow();
      const loadMoveClips = vi.fn(library.load);
      const hard = { kind: "cpu", difficulty: "hard" } as const, human = { kind: "human", slot: 0 } as const;
      const rig = createCpuMatchRig({ seed: 42n, writers: index === 0 ? [hard, human] : [human, hard],
        resources, loadMoveClips, runningGrappleSupported: true });
      const { actor, focus } = setRun(rig, index, rear);
      const rng = vi.spyOn(rig.controllers[index].rng, "draw").mockReturnValue(0);
      await rig.stepOne();
      expect(actor.pad.pressed & BUTTON.A).toBe(BUTTON.A);
      expect(actor.state).toBe(3);
      expect(loadMoveClips).not.toHaveBeenCalled();
      await rig.stepOne();
      expect(actor.pad.down & BUTTON.A).toBe(BUTTON.A);
      expect(actor.pad.pressed & BUTTON.A).toBe(0);
      expect(actor.state).toBe(3);
      expect(loadMoveClips.mock.calls.flatMap(([group]) => group)).toEqual(files);
      await rig.stepOne();
      expect(actor.pad.down & BUTTON.A).toBe(0);
      expect(actor).toMatchObject({ state: 80, frame: 0 });
      expect(actor.body!.animation!.clip.file).toBe(files[0]);
      expect(rng).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 24 && actor.state === 80; i++) await rig.stepOne();
      const { match, runtime } = rig.run;
      expect([actor.state, focus.state]).toEqual([85, 86]);
      expect(runtime.activeMove(actor)).toMatchObject({ slot });
      expect(actor.body!.animation!.clip.file).toBe(files[1]);
      expect(focus.body!.animation!.clip.file).toBe(files[2]);
      expect([actor.input.sampleCount, focus.input.sampleCount]).toEqual([match.tick, match.tick]);
      expect(runtime.namedGap() ?? runtime.runningGrappleGap).toBeNull();
    }, 60_000,
  );

  it("requires both CPU locks, defaults to on-demand resources and preserves human entry", async () => {
    const [actorSetup, opponentSetup] = loaded.fixture.participants;
    const files = loaded.fixture.startupClipFiles;
    const clips = { get(file: number) {
      if (!files.includes(file)) throw new Error(`Clip ${file} requires staging`);
      return loaded.prepared.clips.get(file);
    } };
    const options = { clips, directed: true, pinSupported: true, submissionCrawlSupported: true };
    for (const support of [{ runningGrappleSupported: false }, { runningGrappleSupported: true, onDemandRunningGrapples: false }]) {
      expect(buildHostCapabilityCertificate(actorSetup, [opponentSetup], { ...options, ...support }).runningGrapple)
        .toEqual({ front: null, back: null });
    }
    for (const supported of [false, true]) {
      const rig = createCpuMatchRig({ seed: 42n, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        runningGrappleSupported: supported, hooks: supported ? { runningGrappleAllowed: w => w.control.kind === "human" } : undefined });
      const { actor } = setRun(rig, 0, false);
      vi.spyOn(rig.controllers[0].rng, "draw").mockReturnValue(0);
      for (let i = 0; i < 3; i++) {
        await rig.stepOne();
        expect(actor.state).toBe(3);
        if (i < 2) expect(Boolean(actor.pad.down & BUTTON.A)).toBe(supported);
      }
      expect(rig.run.runtime.activeMove(actor)).toBeNull();
    }

    let hold = true;
    const rig = createCpuMatchRig({ seed: 42n, writers: [{ kind: "human", slot: 0 }, { kind: "idle" }],
      humanScript: (_slot, w) => hold ? padWord(BUTTON.A, w.pad.down & BUTTON.A ? 0 : BUTTON.A) : EMPTY_PAD });
    const { actor } = setRun(rig, 0, false);
    await rig.stepOne();
    await rig.stepOne();
    hold = false;
    await rig.stepOne();
    expect(actor).toMatchObject({ state: 80, frame: 0 });
  });

  it("drops a staged CPU press on writer handoff", async () => {
    const rig = createCpuMatchRig({ seed: 42n, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }], runningGrappleSupported: true });
    const { actor } = setRun(rig, 0, false);
    vi.spyOn(rig.controllers[0].rng, "draw").mockReturnValue(0);
    await rig.stepOne();
    await rig.stepOne();
    expect(actor.state).toBe(3);
    expect(actor.pad.down & BUTTON.A).toBe(BUTTON.A);
    rig.coordinator.setWriters([{ kind: "human", slot: 0 }, { kind: "idle" }]);
    await rig.stepOne();
    expect(actor.state).toBe(3);
    expect(actor.pad.down & BUTTON.A).toBe(0);
    expect(rig.run.runtime.activeMove(actor)).toBeNull();
    expect(rig.run.runtime.runningGrappleGap).toBeNull();
  });
});

describe("Real-clip groundDrag (MATREC-D1–D5) and MATREC-D7 submissionCrawl integration", () => {
  it("preloads all 24 groundDrag clips and runs C-Left entry -> multi-cycle continueWith loop -> look-ahead rope stop -> let-go -> 70/71 kneel -> A/B follow-up", async () => {
    const { fixture, prepared } = loaded;
    for (const file of groundDragFiles) {
      expect(prepared.clips.get(file).file).toBe(file);
    }

    // Place Austin & AKI Man near one side of the ring so dragging backward travels across the ring
    // for multiple 62 cm cycles before triggering the MATREC-D5 look-ahead rope stop!
    let cLeftHeld = false;
    let tapA = false;
    const rig = createCpuMatchRig({
      seed: 42n,
      writers: [{ kind: "human", slot: 0 }, { kind: "idle" }],
      humanScript: slot => {
        if (slot !== 0) return EMPTY_PAD;
        if (tapA) { tapA = false; return padWord(BUTTON.A, BUTTON.A); }
        return cLeftHeld ? padWord(BUTTON.C_LEFT, 0) : EMPTY_PAD;
      },
    });
    const [actor, receiver] = rig.run.match.wrestlers;
    // Receiver lying face-down near x = +90 facing +x -> gripping at head places actor on +x side pulling toward -x?
    // Position receiver at (-120, 0) yaw 180 (head at z = -160) or yaw 0 (head at z = +40) so actor drags toward -z!
    Object.assign(receiver.body!.position, { x: 0, y: MAT_HEIGHT, z: 120 });
    receiver.body!.yaw = 180; // head toward -z, feet toward +z; faceDown head placement puts actor at +z facing -z -> dragging backward toward +z or -z!
    receiver.setEndPosture(47); // lying face down
    rig.run.match.setState(receiver, STATE.LYING);
    rig.run.runtime.timers.extendGetUp(receiver, 300);
    // Put actor near receiver's head (z = 60, facing +z toward receiver -> backward drag travels toward -z across ±230 ring!).
    Object.assign(actor.body!.position, { x: 0, y: MAT_HEIGHT, z: 50 });
    actor.body!.yaw = 0;
    actor.body!.commitPose(true);
    receiver.body!.commitPose(true);
    // Align receiver yaw so entry placement anchors actor facing +z (dragging backward toward -z where >300 cm room exists!).
    const def12343 = clipDefinition(12343);
    receiver.body!.yaw = def12343.placement!.yaw; // actor yaw = receiver.yaw - placement.yaw = 0 -> pulls along -z!
    receiver.body!.commitPose(true);

    // Enter ground grapple 70/71 via real Mat handler.
    expect(rig.run.runtime.mat.requestGroundGrapple(actor, receiver, rig.run.match)).toBe(true);
    expect([actor.state, receiver.state]).toEqual([70, 71]);
    const startSnap = rig.run.runtime.mat.groundSnapshot(actor)!;
    expect(startSnap.atHead).toBe(true);
    expect(startSnap.posture.faceDown).toBe(true);

    // Hold C-Left through setup into drag entry -> multi-cycle loop -> look-ahead rope stop -> let-go -> post-setup decision!
    cLeftHeld = true;
    let sawEntry = false;
    let maxCycles = 0;
    let sawLetGo = false;
    let returnedToDecision = false;
    const pelvisZDuringLoop: number[] = [];
    const receiverStartZ = receiver.body!.pelvis.z;

    for (let u = 0; u < 240; u++) {
      await rig.stepOne();
      expect(rig.run.runtime.namedGap()).toBeNull();
      const snap = rig.run.runtime.mat.groundSnapshot(actor);
      expect(snap).not.toBeNull();
      if (snap!.phase === "dragging" && snap!.drag) {
        if (snap!.drag.phase === "entry") {
          sawEntry = true;
          expect(actor.body!.animation!.clip.file).toBe(12342);
          expect(receiver.body!.animation!.clip.file).toBe(12343);
        } else if (snap!.drag.phase === "loop") {
          maxCycles = Math.max(maxCycles, snap!.drag.cycles);
          expect(actor.body!.animation!.clip.file).toBe(12344);
          expect(receiver.body!.animation!.clip.file).toBe(12345);
          pelvisZDuringLoop.push(receiver.body!.pelvis.z);
        } else if (snap!.drag.phase === "letGo") {
          sawLetGo = true;
          expect(actor.body!.animation!.clip.file).toBe(12346);
          expect(receiver.body!.animation!.clip.file).toBe(12347);
        }
      } else if (sawLetGo && snap!.phase === "decision") {
        returnedToDecision = true;
        // MATREC-D4: actor back in 12168 kneel at end, receiver in lying pose.
        expect(actor.body!.animation!.clip.file).toBe(12168);
        break;
      }
    }

    expect(sawEntry).toBe(true);
    expect(maxCycles).toBeGreaterThanOrEqual(2); // Multi-cycle continueWith loop!
    expect(sawLetGo).toBe(true); // Look-ahead stopped before ropes & played let-go at wrap!
    expect(returnedToDecision).toBe(true);
    // Travel carried across cycles (~62 cm/cycle along -z, zero backward reset!).
    expect(receiverStartZ - receiver.body!.pelvis.z).toBeGreaterThan(100);
    for (let i = 1; i < pelvisZDuringLoop.length; i++) {
      expect(pelvisZDuringLoop[i] - pelvisZDuringLoop[i - 1]).toBeLessThan(20); // No 64 cm backward step-back!
    }

    // Release C-Left -> post-setup 70/71 executes the ground follow-up move (Sitting Reverse Armbar 15975/15976) at the dragged spot!
    cLeftHeld = false;
    let enteredMove = false;
    for (let u = 0; u < 30; u++) {
      await rig.stepOne();
      expect(rig.run.runtime.namedGap()).toBeNull();
      if (actor.state === STATE.MOVE_ACTOR && receiver.state === STATE.MOVE_RECEIVER) {
        enteredMove = true;
        break;
      }
    }
    expect(enteredMove).toBe(true);
    expect(actor.body!.animation!.clip.file).toBe(15975);
    expect(receiver.body!.animation!.clip.file).toBe(15976);
  }, 30_000);
});

describe("CPU-BATCH34-OPTIN-SPEC — Directed Batch 3 & Batch 4 CPU Opt-In & Negative Gates (CPU-D1..CPU-D7)", () => {
  it.each([
    ["face up", 20], ["face down", 21], ["sitting", 44], ["all fours", 45],
  ] as const)("hard CPU executes standing ground strike 97 on %s posture with zero gaps (CPU-D3)", async (_label, code) => {
    const rig = createCpuMatchRig({ seed: 42n, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
    const [cpu, foe] = rig.run.match.wrestlers;
    (rig.certificates as CapabilityCertificate[])[0] = Object.freeze({
      ...rig.certificates[0], groundOpeners: Object.freeze([]), pickUp: false, rollover: false,
    });
    Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
    foe.setEndPosture(code);
    rig.run.match.setState(foe, STATE.LYING);
    rig.run.runtime.timers.extendGetUp(foe, 300);
    Object.assign(cpu.body!.position, { x: foe.body!.pelvis.x + 85, y: MAT_HEIGHT, z: foe.body!.pelvis.z });
    cpu.body!.yaw = -90;
    cpu.body!.commitPose(true);
    foe.body!.commitPose(true);
    let saw97 = false, saw99 = false;
    for (let u = 0; u < 120; u++) {
      await rig.stepOne();
      if (cpu.state === STATE.GROUND_STRIKE) saw97 = true;
      if (foe.state === 99) saw99 = true;
      expect(rig.run.runtime.namedGap()).toBeNull();
      if (saw97 && saw99) break;
    }
    expect(saw97 && saw99).toBe(true);
  }, 60_000);

  it("keeps CPU out of 97/98 when groundStrikeSupported is false (CPU-D1 two-lock negative gate)", async () => {
    const rig = createCpuMatchRig({
      seed: 42n,
      writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
      groundStrikeSupported: false,
    });
    const { match, runtime } = rig.run;
    const [cpu, foe] = match.wrestlers;
    Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
    foe.setEndPosture(20);
    match.setState(foe, STATE.LYING);
    runtime.timers.extendGetUp(foe, 300);
    Object.assign(cpu.body!.position, { x: foe.body!.pelvis.x + 90, y: MAT_HEIGHT, z: foe.body!.pelvis.z });
    cpu.body!.yaw = -90;
    cpu.body!.commitPose(true);
    foe.body!.commitPose(true);
    const ground = runtime.combat.groundStrikes;
    const chooser = { standing: vi.spyOn(ground, "standing"), running: vi.spyOn(ground, "running") };
    const leaves = new Set<number>();
    for (let u = 0; u < 120; u++) {
      await rig.stepOne();
      leaves.add(cpu.state);
      expect(runtime.namedGap()).toBeNull();
    }
    expect(leaves.has(STATE.GROUND_STRIKE)).toBe(false);
    expect(leaves.has(STATE.RUNNING_GROUND_STRIKE)).toBe(false);
    for (const spy of [chooser.standing, chooser.running]) expect(spy.mock.calls.filter(([w]) => w === cpu)).toEqual([]);
  }, 60_000);

  it("executes running ground strike 98, voluntary run hurdle 159 -> 3, pick-up 56/57 full & half, expanded 236 Head Pound, and 71 ground reversal + rope wall fallback (CPU-D3..D6)", async () => {
    // 1. Running ground strike 98
    let saw98 = false;
    for (const seed of [1n, 2n, 42n] as const) {
      if (saw98) break;
      const rig = createCpuMatchRig({ seed, director: null, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
      const [cpu, foe] = rig.run.match.wrestlers;
      Object.assign(foe.body!.position, { x: 80, y: MAT_HEIGHT, z: 0 });
      foe.setEndPosture(46);
      rig.run.match.setState(foe, STATE.LYING);
      rig.run.runtime.timers.extendGetUp(foe, 300);
      Object.assign(cpu.body!.position, { x: -120, y: MAT_HEIGHT, z: 0 });
      cpu.body!.yaw = 90;
      cpu.body!.commitPose(true);
      foe.body!.commitPose(true);
      rig.run.runtime.motion.startRun(cpu, rig.run.match);
      for (let u = 0; u < 40; u++) {
        await rig.stepOne();
        if (cpu.state === STATE.RUNNING_GROUND_STRIKE) { saw98 = true; break; }
        expect(rig.run.runtime.namedGap()).toBeNull();
      }
    }
    expect(saw98).toBe(true);

    // 2. Voluntary run hurdle 159 -> 3
    let saw159 = false, resumed3 = false;
    {
      const rig = createCpuMatchRig({
        seed: 42n, director: null, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }],
        hooks: { stepOver: true }, groundStrikeSupported: false,
      });
      const [cpu, foe] = rig.run.match.wrestlers;
      Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
      foe.body!.yaw = 0;
      foe.setEndPosture(46);
      rig.run.match.setState(foe, STATE.LYING);
      rig.run.runtime.timers.extendGetUp(foe, 300);
      foe.body!.commitPose(true);
      Object.assign(cpu.body!.position, { x: foe.body!.pelvis.x - 140, y: MAT_HEIGHT, z: foe.body!.pelvis.z });
      cpu.body!.yaw = 90;
      cpu.body!.commitPose(true);
      rig.run.runtime.motion.startRun(cpu, rig.run.match);
      for (let u = 0; u < 60; u++) {
        await rig.stepOne();
        if (cpu.state === STATE.RUN_HURDLE) saw159 = true;
        if (saw159 && cpu.state === STATE.RUNNING) { resumed3 = true; break; }
        expect(rig.run.runtime.namedGap()).toBeNull();
      }
    }
    expect(saw159 && resumed3).toBe(true);

    // 3. Pick-Up 56/57 (full & half)
    let sawFull = false, sawHalf = false;
    for (const seed of [0n, 1n, 2n, 3n, 4n, 5n, 42n, 99n, 100n, 200n] as const) {
      if (sawFull && sawHalf) break;
      const rig = createCpuMatchRig({ seed, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
      const [cpu, foe] = rig.run.match.wrestlers;
      const cert = rig.certificates[0];
      (rig.certificates as CapabilityCertificate[])[0] = Object.freeze({
        ...cert, groundOpeners: Object.freeze(cert.groundOpeners.filter(g => g.sitting)), groundStrike: false, rollover: false,
      });
      Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
      foe.body!.yaw = 0;
      foe.setEndPosture(46);
      rig.run.match.setState(foe, STATE.LYING);
      rig.run.runtime.timers.extendGetUp(foe, 300);
      Object.assign(cpu.body!.position, { x: 75, y: MAT_HEIGHT, z: 0 });
      cpu.body!.yaw = -90;
      cpu.body!.commitPose(true);
      foe.body!.commitPose(true);
      for (let u = 0; u < 120; u++) {
        await rig.stepOne();
        const ph = rig.run.runtime.pickUp.phase(cpu);
        if (ph === "pull") sawFull = true;
        if (ph === "half") sawHalf = true;
        expect(rig.run.runtime.namedGap()).toBeNull();
        if (ph === "pull" || ph === "half") break;
      }
    }
    expect(sawFull && sawHalf).toBe(true);

    // 4. Expanded ground opener 236 (Head Pound 15909/15910 -> 15911/15912)
    {
      const rig = createCpuMatchRig({ seed: 42n, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
      const [cpu, foe] = rig.run.match.wrestlers;
      (rig.certificates as CapabilityCertificate[])[0] = Object.freeze({
        ...rig.certificates[0], groundStrike: false, pickUp: false, rollover: false,
      });
      Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
      foe.body!.yaw = 0;
      foe.setEndPosture(46);
      rig.run.match.setState(foe, STATE.LYING);
      rig.run.runtime.timers.extendGetUp(foe, 300);
      const head = foe.body!.joints[4];
      Object.assign(cpu.body!.position, { x: head.x, y: MAT_HEIGHT, z: head.z + 55 });
      cpu.body!.yaw = 180;
      cpu.body!.commitPose(true);
      foe.body!.commitPose(true);
      let sawOpener = false, sawHold = false;
      for (let u = 0; u < 180; u++) {
        await rig.stepOne();
        const f = cpu.body!.animation?.clip.file;
        if (f === 15909) sawOpener = true;
        if (f === 15911) { sawHold = true; break; }
        expect(rig.run.runtime.namedGap()).toBeNull();
      }
      expect(sawOpener && sawHold).toBe(true);
    }

    // 5. Directed 71 CPU ground reversal at center (16037 -> 12157 rise) + rope-side §11 Q3 fallback to opener
    let centerReversal = false, centerRose = false;
    for (const seed of [1n, 2n, 3n, 4n, 5n, 42n] as const) {
      if (centerReversal && centerRose) break;
      const rig = createCpuMatchRig({ seed, writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }] });
      const [actor, def] = rig.run.match.wrestlers;
      rig.run.runtime.spirit.set(def, { spirit: 100 });
      Object.assign(def.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
      def.body!.yaw = 0;
      def.setEndPosture(46);
      rig.run.match.setState(def, STATE.LYING);
      rig.run.runtime.timers.extendGetUp(def, 300);
      const head = def.body!.joints[4];
      Object.assign(actor.body!.position, { x: head.x, y: MAT_HEIGHT, z: head.z + 55 });
      actor.body!.yaw = 180;
      actor.body!.commitPose(true);
      def.body!.commitPose(true);
      expect(rig.run.runtime.mat.requestGroundGrapple(actor, def, rig.run.match)).toBe(true);
      for (let u = 0; u < 120; u++) {
        await rig.stepOne();
        expect(rig.run.runtime.namedGap()).toBeNull();
        if (def.state === STATE.MOVE_ACTOR && def.body!.animation?.clip.file === 16037) centerReversal = true;
        if (centerReversal && def.state === STATE.BACK_TO_STANCE && def.body!.animation?.clip.file === 12157) {
          centerRose = true;
          break;
        }
      }
    }
    expect(centerReversal && centerRose).toBe(true);

    let ropeFallback = false;
    for (const seed of [1n, 2n, 3n, 4n, 5n, 42n] as const) {
      if (ropeFallback) break;
      const rig = createCpuMatchRig({ seed, writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }] });
      const [actor, def] = rig.run.match.wrestlers;
      rig.run.runtime.spirit.set(def, { spirit: 100 });
      Object.assign(def.body!.position, { x: 0, y: MAT_HEIGHT, z: 155 });
      def.body!.yaw = 180;
      def.setEndPosture(46);
      rig.run.match.setState(def, STATE.LYING);
      rig.run.runtime.timers.extendGetUp(def, 300);
      Object.assign(actor.body!.position, { x: 0, y: MAT_HEIGHT, z: 210 });
      actor.body!.yaw = 180;
      actor.body!.commitPose(true);
      def.body!.commitPose(true);
      expect(rig.run.runtime.mat.requestGroundGrapple(actor, def, rig.run.match)).toBe(true);
      let sawWonRoll = false;
      for (let u = 0; u < 60; u++) {
        await rig.stepOne();
        expect(rig.run.runtime.namedGap()).toBeNull();
        if (def.engagement?.reversal.reversed) sawWonRoll = true;
        if (sawWonRoll && actor.state === STATE.MOVE_ACTOR && def.state === STATE.MOVE_RECEIVER) {
          ropeFallback = true;
          break;
        }
      }
    }
    expect(ropeFallback).toBe(true);
  }, 120_000);
});
