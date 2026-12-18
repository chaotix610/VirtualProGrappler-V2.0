/**
 * Read-only prototype probe for docs/combat/CPU-BATCH34-OPTIN-SPEC.md.
 *
 * Exercises either the untouched `fcf8703a` baseline (`CPU_B34_MODE=baseline`),
 * the proposed Batch 3/4 CPU opt-in contract (`CPU_B34_MODE=optin`), or the
 * `153` Mat Roll-Away A/B variant (`CPU_B34_MODE=optin-matroll`) against:
 *   1. Exact startup preload deltas across all 23 playable Singles wrestlers
 *   2. All 529 directed Singles capability certificates (23 × 23)
 *   3. All 110 M10-08 simulations (50 CPU-vs-CPU + 60 scripted-human-vs-CPU)
 *   4. Dedicated directed cases (97/98, 56/57 full+half, 159 hurdle, expanded 70/71,
 *      237-251 reversal center + §11 Q3 rope fallback, and optional 153 roll-away).
 *
 * Writes per-mode JSON output to `$CPU_B34_OUT` when set. Never touches `src/`, `data/`, `tests/`, or `dist/`.
 */
import { createHash } from "node:crypto";
import { statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { groundGrappleClips } from "@/data/combat/groundGrappleClips";
import { groundReactionFiles, groundStrikeSlots } from "@/data/combat/groundStrikes";
import { PICK_UP_BACK_HOLD_LOOP, PICK_UP_FILES } from "@/data/combat/pickUp";
import { SINGLES_INVENTORY, singlesRosterRecord } from "@/data/combat/singlesRoster";
import { RUN_HURDLE_FILE, STEP_OVER_FILE } from "@/data/combat/stepOver";
import { strikeClipFiles } from "@/data/combat/strikeClips";
import type { ClipLibrary } from "@/game/combat/animation";
import { availableAttack } from "@/game/combat/attackSelection";
import { CpuController } from "@/game/combat/cpu/controller";
import { PerceptionAdapter } from "@/game/combat/cpu/perception";
import type { CapabilityCertificate, CpuDifficulty } from "@/game/combat/cpu/types";
import { WriterCoordinator, type EffectiveWriter } from "@/game/combat/cpu/writers";
import { assertButtonWord, BUTTON, STICK_LIMIT } from "@/game/combat/input/buttons";
import { EMPTY_PAD, type PadSnapshot, type PadSource } from "@/game/combat/input/inputWords";
import { LOCATION, MAT_HEIGHT } from "@/game/combat/location";
import { groundGrappleBaseSlot, groundGrappleSpecialSlot } from "@/game/combat/matRules";
import { STATE } from "@/game/combat/types";
import type { Wrestler } from "@/game/combat/Wrestler";
import * as matchBootstrap from "@/ui/combat/matchBootstrap";
import type { DirectedMatchConfig, MatchRun } from "@/ui/combat/matchBootstrap";
import type { StrikePreviewHooks } from "@/ui/combat/strikePreview";
import { loadFixture } from "../../../tests/combat/matchDevHarness";

const MODE = process.env.CPU_B34_MODE ?? "optin";
const OUT_PATH = process.env.CPU_B34_OUT;
const REPO_ROOT = process.cwd();

const SEEDS = [0n, 1n, 42n, 2026n, 0xffffffffffffffffn] as const;
const DIFFICULTIES: readonly CpuDifficulty[] = ["easy", "normal", "hard"];
const MAX_SINGLES_UPDATES = 3600;
const REVERSAL_SLOTS = [237, 239, 241, 243, 245, 247, 249, 251] as const;
const MAT_ROLL_FILES = [12135, 12136, 12137, 12139, 12140, 12204, 12229] as const;
const GROUND_COMBOS = [false, true].flatMap(sitting =>
  [false, true].flatMap(atHead =>
    [false, true].map(faceDown => ({ atHead, faceDown, sitting })),
  ),
);

// Dynamic access for opt-in helper added by the in-memory contract transform.
const optInHooksFn = (matchBootstrap as unknown as {
  cpuOptInHooks?: (fn: (w: Wrestler) => CapabilityCertificate | null | undefined) => Partial<StrikePreviewHooks>;
}).cpuOptInHooks;

const fileSize = (file: number): number => statSync(join(REPO_ROOT, clipDefinition(file).path)).size;
const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

function padWord(down = 0, pressed = 0, stick = { x: 0, y: 0 }): PadSnapshot {
  return Object.freeze({ down, pressed, stick: Object.freeze({ ...stick }) });
}

interface DifficultyCounters {
  groundStrike97: number;
  runningGroundStrike98: number;
  pickUp56Total: number;
  pickUp56Full: number;
  pickUp56Half: number;
  stepOver158: number;
  runHurdle159: number;
  voluntaryRunsStoppedAtLying: number;
  groundGrapple70Total: number;
  groundGrappleSlots: Record<string, number>;
  groundReversalAttempts: number;
  groundReversalRolled: number;
  groundReversalWonRoll: number;
  groundReversalWallFallback: number;
  groundReversalSuccess: number;
  groundReversalSlots: Record<string, number>;
  rollover54: number;
  matRoll153: number;
  pinEntries: number;
  submissionEntries: number;
  maxConsecutive97: number;
}

function emptyCounters(): DifficultyCounters {
  return {
    groundStrike97: 0,
    runningGroundStrike98: 0,
    pickUp56Total: 0,
    pickUp56Full: 0,
    pickUp56Half: 0,
    stepOver158: 0,
    runHurdle159: 0,
    voluntaryRunsStoppedAtLying: 0,
    groundGrapple70Total: 0,
    groundGrappleSlots: {},
    groundReversalAttempts: 0,
    groundReversalRolled: 0,
    groundReversalWonRoll: 0,
    groundReversalWallFallback: 0,
    groundReversalSuccess: 0,
    groundReversalSlots: {},
    rollover54: 0,
    matRoll153: 0,
    pinEntries: 0,
    submissionEntries: 0,
    maxConsecutive97: 0,
  };
}

function addSlot(map: Record<string, number>, slot: number): void {
  const key = String(slot);
  map[key] = (map[key] ?? 0) + 1;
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

let loaded: Awaited<ReturnType<typeof loadFixture>>;
beforeAll(async () => { loaded = await loadFixture(); }, 60_000);

function createRig(options: {
  readonly seed: bigint;
  readonly writers: readonly EffectiveWriter[];
  readonly director?: DirectedMatchConfig | null;
  readonly hooks?: StrikePreviewHooks;
  readonly humanScript?: (slot: number, wrestler: Wrestler, run: MatchRun) => PadSnapshot;
  readonly certificateOverrides?: Partial<Record<number, CapabilityCertificate>>;
}) {
  const { fixture, prepared } = loaded;
  const controllers = [0, 1].map(index => {
    const w = options.writers[index];
    return new CpuController({
      wrestlerIndex: index,
      matchSeed: options.seed,
      difficulty: w.kind === "cpu" ? w.difficulty : "normal",
    });
  });
  const adapter = new PerceptionAdapter();
  let run!: MatchRun;
  let certificates: readonly CapabilityCertificate[] = [];
  let ports!: ReturnType<typeof matchBootstrap.createRuntimePerceptionPorts>;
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

  const optInHooks = optInHooksFn ? optInHooksFn(w => certificates[w.index]) : {};
  run = matchBootstrap.createMatch(
    prepared,
    participants,
    options.seed,
    { ...optInHooks, ...options.hooks },
    options.director === null ? undefined : { director: options.director ?? {} },
  );

  ports = matchBootstrap.createRuntimePerceptionPorts(run.runtime, run.director);
  navGeometry = run.runtime.motion.navigationGeometry();
  const directed = Boolean(run.director);
  certificates = fixture.participants.map((actor, index) => {
    const override = options.certificateOverrides?.[index];
    if (override) return override;
    const opponents = fixture.participants.filter((_, i) => i !== index);
    return matchBootstrap.buildHostCapabilityCertificate(actor, opponents, {
      clips: prepared.clips,
      directed,
      pinSupported: directed || run.runtime.sandboxRefereeCount !== null,
      pinHoldReleaseSupported: directed,
      submissionCrawlSupported: true,
      ...(options.hooks?.pickUp !== undefined ? { pickUpSupported: options.hooks.pickUp } : {}),
      ...(options.hooks?.stepOver !== undefined ? { stepOverSupported: options.hooks.stepOver } : {}),
    } as Parameters<typeof matchBootstrap.buildHostCapabilityCertificate>[2]);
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

  return { run, coordinator, controllers, certificates, stepOne, flushPendingLoads };
}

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

const report: Record<string, unknown> = { mode: MODE };

describe(`CPU Batch 3/4 Read-Only Probe (${MODE})`, () => {
  it("1. Audits all 529 directed Singles certificates and exact preload deltas", () => {
    const ids = SINGLES_INVENTORY.map(e => e.id);
    const records = ids.map(id => singlesRosterRecord(id));
    const startupMap = new Map(records.map(r => [r.id, strikeClipFiles([r.moveset], combatCatalog)]));
    const startupSets = new Map(records.map(r => [r.id, new Set(startupMap.get(r.id)!)]));

    const certCounts = {
      totalPairs: 0,
      groundStrike: 0,
      groundRoll: 0,
      pickUp: 0,
      runHurdle: 0,
      stepOver: 0,
      matRoll: 0,
      groundOpenersTotal: 0,
      groundOpenersMin: Infinity,
      groundOpenersMax: 0,
    };
    const perWrestler: Record<string, {
      groundStrike: boolean;
      groundRoll: boolean;
      pickUp: boolean;
      runHurdle: boolean;
      stepOver: boolean;
      matRoll: boolean;
      groundOpenersCount: number;
      groundOpenerSlots: number[];
    }> = {};
    const certDigests: string[] = [];

    for (const actor of records) {
      for (const opponent of records) {
        const union = new Set([...startupMap.get(actor.id)!, ...startupMap.get(opponent.id)!]);
        const clips: ClipLibrary = {
          get(file) {
            if (!union.has(file)) throw new Error(`File ${file} not in startup union`);
            return { file } as never;
          },
        };
        const cert = matchBootstrap.buildHostCapabilityCertificate(actor, [opponent], {
          clips,
          directed: true,
          pinSupported: true,
          pinHoldReleaseSupported: true,
          submissionCrawlSupported: true,
        });
        const ext = cert as CapabilityCertificate & {
          groundStrike?: boolean;
          pickUp?: boolean;
          runHurdle?: boolean;
          stepOver?: boolean;
          matRoll?: boolean;
        };
        certCounts.totalPairs++;
        if (ext.groundStrike) certCounts.groundStrike++;
        if (cert.defense.groundRoll) certCounts.groundRoll++;
        if (ext.pickUp) certCounts.pickUp++;
        if (ext.runHurdle) certCounts.runHurdle++;
        if (ext.stepOver) certCounts.stepOver++;
        if (ext.matRoll) certCounts.matRoll++;
        certCounts.groundOpenersTotal += cert.groundOpeners.length;
        certCounts.groundOpenersMin = Math.min(certCounts.groundOpenersMin, cert.groundOpeners.length);
        certCounts.groundOpenersMax = Math.max(certCounts.groundOpenersMax, cert.groundOpeners.length);
        certDigests.push(sha256(JSON.stringify(cert)));

        if (opponent.id === actor.id) {
          perWrestler[actor.id] = {
            groundStrike: Boolean(ext.groundStrike),
            groundRoll: cert.defense.groundRoll,
            pickUp: Boolean(ext.pickUp),
            runHurdle: Boolean(ext.runHurdle),
            stepOver: Boolean(ext.stepOver),
            matRoll: Boolean(ext.matRoll),
            groundOpenersCount: cert.groundOpeners.length,
            groundOpenerSlots: cert.groundOpeners.map(g => g.slot).sort((a, b) => a - b),
          };
        }
      }
    }
    expect(certCounts.totalPairs).toBe(529);

    // Measure exact startup preload sizes and optional preload deltas
    const austinSet = startupSets.get("steve-austin")!;
    const austinStartupBytes = [...austinSet].reduce((s, f) => s + fileSize(f), 0);

    let worstBaselinePair = { a: "", b: "", files: 0, bytes: 0 };
    for (const a of records) {
      for (const b of records) {
        const union = new Set([...startupMap.get(a.id)!, ...startupMap.get(b.id)!]);
        const bytes = [...union].reduce((s, f) => s + fileSize(f), 0);
        if (bytes > worstBaselinePair.bytes) {
          worstBaselinePair = { a: a.id, b: b.id, files: union.size, bytes };
        }
      }
    }

    // Ground openers file set (both current mode and expanded)
    const perWrestlerGroundFiles = new Map<string, Set<number>>();
    const allGroundFiles = new Set<number>();
    for (const r of records) {
      const files = new Set<number>();
      for (const combo of GROUND_COMBOS) {
        const slots = [groundGrappleBaseSlot(combo.atHead, combo.sitting, combo.faceDown)];
        if (!combo.sitting) slots.push(groundGrappleSpecialSlot(combo.atHead, combo.faceDown));
        for (const slot of slots) {
          const attack = availableAttack(r.moveset, slot, combatCatalog);
          if (!attack || (attack.record.flags & 0x1800)) continue;
          const pair = groundGrappleClips(r.moveset, attack, combatCatalog, { cpu: true });
          if (!pair) continue;
          for (const f of pair) {
            if (!startupSets.get(r.id)!.has(f)) {
              files.add(f);
              allGroundFiles.add(f);
            }
          }
        }
      }
      perWrestlerGroundFiles.set(r.id, files);
    }

    let worstGroundPair = { a: "", b: "", files: 0, bytes: 0 };
    for (const a of records) {
      for (const b of records) {
        const union = new Set([...perWrestlerGroundFiles.get(a.id)!, ...perWrestlerGroundFiles.get(b.id)!]);
        const bytes = [...union].reduce((s, f) => s + fileSize(f), 0);
        if (bytes > worstGroundPair.bytes) {
          worstGroundPair = { a: a.id, b: b.id, files: union.size, bytes };
        }
      }
    }

    const austinGroundFiles = perWrestlerGroundFiles.get("steve-austin")!;
    const austinGroundBytes = [...austinGroundFiles].reduce((s, f) => s + fileSize(f), 0);

    const reversalFiles = new Set<number>();
    for (const slot of REVERSAL_SLOTS) {
      const attack = availableAttack(records[0].moveset, slot, combatCatalog)!;
      reversalFiles.add(attack.master.actorFile);
      reversalFiles.add(attack.master.receiverFile);
    }
    const reversalBytes = [...reversalFiles].reduce((s, f) => s + fileSize(f), 0);

    const pickUpPreloaded = [...PICK_UP_FILES, PICK_UP_BACK_HOLD_LOOP.actor, PICK_UP_BACK_HOLD_LOOP.receiver].every(f => austinSet.has(f));
    const stepOverPreloaded = [STEP_OVER_FILE, RUN_HURDLE_FILE].every(f => austinSet.has(f));
    const groundStrikePreloaded = groundReactionFiles.every(f => austinSet.has(f))
      && records.every(r => groundStrikeSlots.every(s => {
        const m = availableAttack(r.moveset, s, combatCatalog);
        return Boolean(m && startupSets.get(r.id)!.has(m.master.actorFile));
      }));
    const matRollPreloaded = MAT_ROLL_FILES.every(f => austinSet.has(f));

    expect(pickUpPreloaded).toBe(true);
    expect(stepOverPreloaded).toBe(true);
    expect(groundStrikePreloaded).toBe(true);
    expect(matRollPreloaded).toBe(true);

    report.certificates529 = {
      ...certCounts,
      groundOpenersMean: Math.round((certCounts.groundOpenersTotal / certCounts.totalPairs) * 100) / 100,
      sha256: sha256(certDigests.join("\n") + "\n"),
      perWrestler,
    };
    report.preload = {
      baselineAustin: { files: austinSet.size, bytes: austinStartupBytes, KiB: Math.round(austinStartupBytes / 1024 * 10) / 10 },
      baselineWorstPair: { ...worstBaselinePair, KiB: Math.round(worstBaselinePair.bytes / 1024 * 10) / 10 },
      groundStrikes: { alreadyPreloaded: groundStrikePreloaded, deltaFiles: 0, deltaKiB: 0 },
      pickUp: { alreadyPreloaded: pickUpPreloaded, deltaFiles: 0, deltaKiB: 0 },
      stepOverHurdle: { alreadyPreloaded: stepOverPreloaded, deltaFiles: 0, deltaKiB: 0 },
      matRoll: { alreadyPreloaded: matRollPreloaded, deltaFiles: 0, deltaKiB: 0 },
      groundOpenersOnDemand: { deltaFiles: 0, deltaKiB: 0 },
      groundOpenersIfPreloaded: {
        austinFiles: austinGroundFiles.size,
        austinKiB: Math.round(austinGroundBytes / 1024 * 10) / 10,
        worstPair: { ...worstGroundPair, KiB: Math.round(worstGroundPair.bytes / 1024 * 10) / 10 },
        all23UnionFiles: allGroundFiles.size,
        all23UnionKiB: Math.round([...allGroundFiles].reduce((s, f) => s + fileSize(f), 0) / 1024 * 10) / 10,
      },
      groundReversalsOnDemand: { deltaFiles: 0, deltaKiB: 0 },
      groundReversalsIfPreloaded: {
        files: reversalFiles.size,
        bytes: reversalBytes,
        KiB: Math.round(reversalBytes / 1024 * 10) / 10,
        fileIds: [...reversalFiles].sort((a, b) => a - b),
      },
    };
  }, 120_000);

  it("2. Runs all 110 M10-08 simulations (50 CPU-vs-CPU + 60 scripted-human-vs-CPU) with 100% replay determinism", async () => {
    const byDifficulty: Record<CpuDifficulty, DifficultyCounters> = {
      easy: emptyCounters(),
      normal: emptyCounters(),
      hard: emptyCounters(),
    };
    const traceDigests: string[] = [];
    const resultsByKind: Record<string, number> = {};
    let totalRuns = 0;
    let identicalPairs = 0;
    let totalPairs = 0;
    let totalUpdatesAll110 = 0;
    let finishedUniqueMatches = 0;
    let totalUniqueUpdates = 0;
    let totalFinalHealth = 0;
    let totalStrikeEffects = 0;
    let totalPairedEffects = 0;
    let totalWrenchEffects = 0;
    let namedGaps = 0;
    let nanViolations = 0;
    let stallViolations = 0;
    let pendingOver9 = 0;

    async function runOne(
      seed: bigint,
      writers: readonly EffectiveWriter[],
      recordMetrics: boolean,
      humanScript?: (slot: number, w: Wrestler, run: MatchRun) => PadSnapshot,
    ) {
      const rig = createRig({ seed, writers, humanScript, hooks: { matRoll: true } });
      const { match, runtime, director } = rig.run;
      const trace: TraceRow[] = [];
      const prevState = [-1, -1];
      const prevPickPhase: (string | null)[] = [null, null];
      const prevRunVoluntary = [false, false];
      const ground97Streak = [0, 0];
      const pendingAge = [0, 0];
      const stallAnchor = [
        { x: match.wrestlers[0].body!.pelvis.x, z: match.wrestlers[0].body!.pelvis.z, state: 1, health: [255, 255], tick: 0 },
        { x: match.wrestlers[1].body!.pelvis.x, z: match.wrestlers[1].body!.pelvis.z, state: 1, health: [255, 255], tick: 0 },
      ];
      const phaseAge = [0, 0];
      const lastPhaseKey = ["", ""];
      const seenGroundMoveEng = new WeakSet<object>();
      const seenReversalEng = new WeakSet<object>();
      const seenReversalAttempt = new WeakSet<object>();
      const seenReversalRolled = new WeakSet<object>();
      const seenReversalWon = new WeakSet<object>();
      const seenReversalFallback = new WeakSet<object>();
      const seenPickUpResolved = new WeakSet<object>();

      for (let u = 0; u < MAX_SINGLES_UPDATES; u++) {
        const row = await rig.stepOne(true);
        if (!row) break;
        trace.push(row);

        if (runtime.namedGap() !== null) namedGaps++;
        expect(runtime.namedGap(), `Unexpected gap at tick ${match.tick} seed=${seed} writers=${row.writers.join(",")}`).toBeNull();

        for (let i = 0; i < 2; i++) {
          const w = match.wrestlers[i];
          const b = w.body!;
          assertButtonWord(w.pad.down);
          assertButtonWord(w.pad.pressed);
          expect(Number.isInteger(w.pad.stick.x) && Math.abs(w.pad.stick.x) <= STICK_LIMIT).toBe(true);
          expect(Number.isInteger(w.pad.stick.y) && Math.abs(w.pad.stick.y) <= STICK_LIMIT).toBe(true);
          expect(w.input.sampleCount).toBe(match.tick);

          const cond = runtime.condition.snapshot(w);
          const sp = runtime.spirit.snapshot(w);
          if (!Number.isFinite(b.position.x) || !Number.isFinite(b.position.y) || !Number.isFinite(b.position.z)
              || !Number.isFinite(b.yaw) || !Number.isFinite(cond.health) || !Number.isFinite(sp.spirit)) {
            nanViolations++;
          }

          if (runtime.selectionPending(w)) {
            pendingAge[i]++;
            if (pendingAge[i] > 9) pendingOver9++;
            expect(pendingAge[i]).toBeLessThanOrEqual(9);
          } else {
            pendingAge[i] = 0;
          }

          const isCpu = writers[i].kind === "cpu";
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
              const waitingCountOut = Boolean(director?.snapshot().countOut.sequenceTicks) && b.loc.bits === LOCATION.RING
                && match.wrestlers[1 - i].body!.loc.bits !== LOCATION.RING;
              if (!waitingCountOut && match.tick - anchor.tick >= 180) {
                stallViolations++;
                expect(match.tick - anchor.tick, `CPU ${i} stalled at tick ${match.tick} seed=${seed}`).toBeLessThan(180);
              }
            }
          }

          const anim = b.animation;
          const phaseKey = `${w.state}:${w.step}:${anim?.clip.file ?? "none"}`;
          if (phaseKey !== lastPhaseKey[i]) { lastPhaseKey[i] = phaseKey; phaseAge[i] = 1; }
          else { phaseAge[i]++; }
          if (w.state === 105 || w.state === 106) {
            expect(phaseAge[i]).toBeLessThanOrEqual(120);
          } else if (anim && !anim.loop && w.state !== 1 && w.state !== 49 && w.state !== 50 && w.state !== 51) {
            expect(phaseAge[i], `Clip bound exceeded in ${phaseKey} len=${anim.clip.length} seed=${seed}`)
              .toBeLessThanOrEqual(anim.clip.length + 30);
          }

          // Collect CPU usage metrics on first run of each pair
          if (recordMetrics && isCpu) {
            const diff = (writers[i] as { kind: "cpu"; difficulty: CpuDifficulty }).difficulty;
            const c = byDifficulty[diff];
            const other = match.wrestlers[1 - i];
            const entered = w.state !== prevState[i];

            if (entered) {
              if (w.state === STATE.GROUND_STRIKE) {
                c.groundStrike97++;
                ground97Streak[i]++;
                if (ground97Streak[i] > c.maxConsecutive97) c.maxConsecutive97 = ground97Streak[i];
              } else if (w.state === STATE.RUNNING_GROUND_STRIKE) {
                c.runningGroundStrike98++;
              } else if (w.state === STATE.PICK_UP_ACTOR) {
                c.pickUp56Total++;
                ground97Streak[i] = 0;
              } else if (w.state === STATE.STEP_OVER) {
                c.stepOver158++;
              } else if (w.state === STATE.RUN_HURDLE) {
                c.runHurdle159++;
              } else if (w.state === STATE.GROUND_GRAPPLE_ACTOR) {
                c.groundGrapple70Total++;
                ground97Streak[i] = 0;
              } else if (w.state === STATE.ROLLOVER_ACTOR) {
                c.rollover54++;
                ground97Streak[i] = 0;
              } else if (w.state === STATE.MAT_ROLL) {
                c.matRoll153++;
              } else if (w.state === STATE.PIN_ACTOR || w.state === STATE.PIN_HOLD_ACTOR) {
                c.pinEntries++;
              } else if (w.state === STATE.SUBMISSION_ACTOR) {
                c.submissionEntries++;
              }
            }
            if (other.state !== STATE.LYING && other.state !== 99 && other.state !== STATE.GROUND_GRAPPLE_RECEIVER
                && other.state !== STATE.PICK_UP_RECEIVER && other.state !== STATE.ROLLOVER_RECEIVER) {
              ground97Streak[i] = 0;
            }

            // Detect voluntary run stopped dead at a lying opponent (<= 68 cm)
            if (prevRunVoluntary[i] && w.state === STATE.STANDING && other.state === STATE.LYING
                && other.body && Math.hypot(b.pelvis.x - other.body.pelvis.x, b.pelvis.z - other.body.pelvis.z) <= 68
                && (w.pad.pressed & BUTTON.C_DOWN) === 0) {
              c.voluntaryRunsStoppedAtLying++;
            }

            // Pick-up full vs half tracking
            if (w.state === STATE.PICK_UP_ACTOR && w.engagement && !seenPickUpResolved.has(w.engagement)) {
              const pPhase = runtime.pickUp.phase(w);
              if (pPhase === "half") {
                c.pickUp56Half++;
                seenPickUpResolved.add(w.engagement);
              } else if (pPhase === "pull" || pPhase === "standUp" || pPhase === "counter") {
                c.pickUp56Full++;
                seenPickUpResolved.add(w.engagement);
              }
              prevPickPhase[i] = pPhase;
            } else {
              prevPickPhase[i] = null;
            }

            // Ground reversal attempts, rolls, §11 Q3 wall fallbacks & successes
            if (w.state === STATE.GROUND_GRAPPLE_RECEIVER && w.engagement) {
              if ((w.pad.pressed & BUTTON.L) && !seenReversalAttempt.has(w.engagement)) {
                c.groundReversalAttempts++;
                seenReversalAttempt.add(w.engagement);
              }
              if (seenReversalAttempt.has(w.engagement) && w.engagement.reversal.rolled && !seenReversalRolled.has(w.engagement)) {
                c.groundReversalRolled++;
                seenReversalRolled.add(w.engagement);
              }
              if (seenReversalAttempt.has(w.engagement) && w.engagement.reversal.reversed && !seenReversalWon.has(w.engagement)) {
                c.groundReversalWonRoll++;
                seenReversalWon.add(w.engagement);
              }
            }
            if (w.state === STATE.MOVE_RECEIVER && w.engagement && seenReversalWon.has(w.engagement)
                && !seenReversalEng.has(w.engagement) && !seenReversalFallback.has(w.engagement)) {
              c.groundReversalWallFallback++;
              seenReversalFallback.add(w.engagement);
            }
            if (w.state === STATE.MOVE_ACTOR && w.engagement) {
              const mv = runtime.activeMove(w);
              if (mv && mv.owner === i && mv.slot !== null) {
                if (mv.slot >= 236 && mv.slot <= 251 && mv.slot % 2 === 1 && !seenReversalEng.has(w.engagement)) {
                  c.groundReversalSuccess++;
                  addSlot(c.groundReversalSlots, mv.slot);
                  seenReversalEng.add(w.engagement);
                } else if (((mv.slot >= 236 && mv.slot <= 250 && mv.slot % 2 === 0) || (mv.slot >= 155 && mv.slot <= 158))
                    && !seenGroundMoveEng.has(w.engagement)) {
                  addSlot(c.groundGrappleSlots, mv.slot);
                  seenGroundMoveEng.add(w.engagement);
                }
              }
            }
          }

          prevState[i] = w.state;
          prevRunVoluntary[i] = w.state === STATE.RUNNING && (b.run.bits & 0x20) === 0;
        }

        if (director && (director.phase === "ending" || director.phase === "finished")) break;
      }

      const serialized = JSON.stringify(trace);
      traceDigests.push(sha256(serialized));
      totalRuns++;
      totalUpdatesAll110 += trace.length;

      const lastResult = trace.at(-1)?.result ?? null;
      if (recordMetrics) {
        totalUniqueUpdates += trace.length;
        const finalH = runtime.condition.snapshot(match.wrestlers[0]).health
          + runtime.condition.snapshot(match.wrestlers[1]).health;
        totalFinalHealth += finalH / 2;
        totalStrikeEffects += runtime.strikeEffects;
        totalPairedEffects += runtime.pairedEffects;
        totalWrenchEffects += runtime.wrenchEffects;
        if (lastResult) {
          finishedUniqueMatches++;
          const kind = lastResult.split(":")[0];
          resultsByKind[kind] = (resultsByKind[kind] ?? 0) + 1;
        } else {
          resultsByKind.timeCap = (resultsByKind.timeCap ?? 0) + 1;
        }
      }
      return { trace, result: lastResult, updates: trace.length };
    }

    // 25 unique CPU-vs-CPU pairs × 2 = 50 runs
    const cpuMatchups: readonly [string, readonly EffectiveWriter[]][] = [
      ["easy-vs-easy", [{ kind: "cpu", difficulty: "easy" }, { kind: "cpu", difficulty: "easy" }]],
      ["normal-vs-normal", [{ kind: "cpu", difficulty: "normal" }, { kind: "cpu", difficulty: "normal" }]],
      ["hard-vs-hard", [{ kind: "cpu", difficulty: "hard" }, { kind: "cpu", difficulty: "hard" }]],
      ["easy-vs-hard", [{ kind: "cpu", difficulty: "easy" }, { kind: "cpu", difficulty: "hard" }]],
      ["hard-vs-easy", [{ kind: "cpu", difficulty: "hard" }, { kind: "cpu", difficulty: "easy" }]],
    ];
    for (const seed of SEEDS) {
      for (const [, writers] of cpuMatchups) {
        const first = await runOne(seed, writers, true);
        const second = await runOne(seed, writers, false);
        totalPairs++;
        expect(second.trace).toEqual(first.trace);
        identicalPairs++;
      }
    }

    // 30 unique scripted-human-vs-CPU pairs × 2 = 60 runs
    for (const seed of SEEDS) {
      for (const difficulty of DIFFICULTIES) {
        for (const cpuIndex of [0, 1] as const) {
          const writers: EffectiveWriter[] = cpuIndex === 0
            ? [{ kind: "cpu", difficulty }, { kind: "human", slot: 0 }]
            : [{ kind: "human", slot: 0 }, { kind: "cpu", difficulty }];
          const first = await runOne(seed, writers, true, scriptedHumanPad);
          const second = await runOne(seed, writers, false, scriptedHumanPad);
          totalPairs++;
          expect(second.trace).toEqual(first.trace);
          identicalPairs++;
        }
      }
    }

    expect(totalRuns).toBe(110);
    expect(totalPairs).toBe(55);
    expect(identicalPairs).toBe(55);
    expect(namedGaps).toBe(0);
    expect(nanViolations).toBe(0);
    expect(stallViolations).toBe(0);
    expect(pendingOver9).toBe(0);

    const aggregateSha256 = sha256(traceDigests.join("\n") + "\n");
    const totals = emptyCounters();
    for (const d of DIFFICULTIES) {
      const c = byDifficulty[d];
      totals.groundStrike97 += c.groundStrike97;
      totals.runningGroundStrike98 += c.runningGroundStrike98;
      totals.pickUp56Total += c.pickUp56Total;
      totals.pickUp56Full += c.pickUp56Full;
      totals.pickUp56Half += c.pickUp56Half;
      totals.stepOver158 += c.stepOver158;
      totals.runHurdle159 += c.runHurdle159;
      totals.voluntaryRunsStoppedAtLying += c.voluntaryRunsStoppedAtLying;
      totals.groundGrapple70Total += c.groundGrapple70Total;
      totals.groundReversalAttempts += c.groundReversalAttempts;
      totals.groundReversalRolled += c.groundReversalRolled;
      totals.groundReversalWonRoll += c.groundReversalWonRoll;
      totals.groundReversalWallFallback += c.groundReversalWallFallback;
      totals.groundReversalSuccess += c.groundReversalSuccess;
      totals.rollover54 += c.rollover54;
      totals.matRoll153 += c.matRoll153;
      totals.pinEntries += c.pinEntries;
      totals.submissionEntries += c.submissionEntries;
      totals.maxConsecutive97 = Math.max(totals.maxConsecutive97, c.maxConsecutive97);
      for (const [k, v] of Object.entries(c.groundGrappleSlots)) {
        totals.groundGrappleSlots[k] = (totals.groundGrappleSlots[k] ?? 0) + v;
      }
      for (const [k, v] of Object.entries(c.groundReversalSlots)) {
        totals.groundReversalSlots[k] = (totals.groundReversalSlots[k] ?? 0) + v;
      }
    }

    report.m10_08 = {
      totalRuns,
      totalPairs,
      identicalPairs,
      pairDeterminismPct: 100,
      namedGaps,
      nanViolations,
      stallViolations,
      pendingOver9,
      totalUpdatesAll110,
      uniqueMatchups: 55,
      finishedUniqueMatches,
      finishRatePct: Math.round((finishedUniqueMatches / 55) * 1000) / 10,
      avgDurationUpdates: Math.round((totalUniqueUpdates / 55) * 10) / 10,
      avgFinalHealthPerWrestler: Math.round((totalFinalHealth / 55) * 10) / 10,
      totalStrikeEffects,
      totalPairedEffects,
      totalWrenchEffects,
      resultsByKind,
      orderedTraceAggregateSha256: aggregateSha256,
      byDifficulty,
      totals,
    };
  }, 480_000);

  it("3. Verifies directed opt-in scenarios (97/98, 56/57 full+half, 159 hurdle, 236 Head Pound, 237-251 center & §11 Q3 rope fallback)", async () => {
    if (MODE === "baseline") {
      report.directedCases = { skippedInBaseline: true };
      return;
    }

    const results: Record<string, unknown> = {};

    // Case A: Standing 97 across all 4 postures (face up, face down, sitting, all fours)
    {
      const postures = [
        ["faceUp", 20],
        ["faceDown", 21],
        ["sitting", 44],
        ["allFours", 45],
      ] as const;
      const hit97: Record<string, boolean> = {};
      for (const [label, code] of postures) {
        const rig = createRig({ seed: 42n, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
        const [cpu, foe] = rig.run.match.wrestlers;
        // Disable groundOpeners & pickUp on a cloned cert so standing 97 is deterministically isolated
        const cert = rig.certificates[0];
        (rig.certificates as CapabilityCertificate[])[0] = Object.freeze({
          ...cert, groundOpeners: Object.freeze([]), pickUp: false, rollover: false,
        });
        Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
        foe.setEndPosture(code);
        rig.run.match.setState(foe, STATE.LYING);
        rig.run.runtime.timers.extendGetUp(foe, 300);
        Object.assign(cpu.body!.position, { x: foe.body!.pelvis.x + 85, y: MAT_HEIGHT, z: foe.body!.pelvis.z });
        cpu.body!.yaw = -90;
        cpu.body!.commitPose(true); foe.body!.commitPose(true);
        let saw97 = false, saw99 = false;
        for (let u = 0; u < 120; u++) {
          await rig.stepOne();
          if (cpu.state === STATE.GROUND_STRIKE) saw97 = true;
          if (foe.state === 99) saw99 = true;
          expect(rig.run.runtime.namedGap()).toBeNull();
          if (saw97 && saw99) break;
        }
        expect(saw97 && saw99, `Expected 97+99 on ${label}`).toBe(true);
        hit97[label] = true;
      }
      results.standingGroundStrike97 = hit97;
    }

    // Case B: Running 98 + Voluntary Run 159 Hurdle
    {
      // B1: Running 98
      let saw98 = false;
      for (const seed of [1n, 2n, 42n] as const) {
        if (saw98) break;
        const rig = createRig({ seed, director: null, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
        const [cpu, foe] = rig.run.match.wrestlers;
        Object.assign(foe.body!.position, { x: 80, y: MAT_HEIGHT, z: 0 });
        foe.setEndPosture(46);
        rig.run.match.setState(foe, STATE.LYING);
        rig.run.runtime.timers.extendGetUp(foe, 300);
        Object.assign(cpu.body!.position, { x: -120, y: MAT_HEIGHT, z: 0 });
        cpu.body!.yaw = 90;
        cpu.body!.commitPose(true); foe.body!.commitPose(true);
        rig.run.runtime.motion.startRun(cpu, rig.run.match);
        for (let u = 0; u < 40; u++) {
          await rig.stepOne();
          if (cpu.state === STATE.RUNNING_GROUND_STRIKE) { saw98 = true; break; }
          expect(rig.run.runtime.namedGap()).toBeNull();
        }
      }
      expect(saw98).toBe(true);

      // B2: Voluntary Run 159 Hurdle (with groundStrike disabled on cert so CPU runs straight across perpendicular body)
      let saw159 = false, resumed3 = false;
      {
        const rig = createRig({ seed: 42n, director: null, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }], hooks: { stepOver: true } });
        const [cpu, foe] = rig.run.match.wrestlers;
        const cert = rig.certificates[0];
        (rig.certificates as CapabilityCertificate[])[0] = Object.freeze({ ...cert, groundStrike: false });
        Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
        foe.body!.yaw = 0; // perpendicular to +X run (yaw 90)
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
      results.running98AndHurdle159 = { saw98, saw159, resumed3 };
    }

    // Case C: Pick-Up 56/57 (full & half)
    {
      let sawFull = false, sawHalf = false;
      for (const seed of [0n, 1n, 2n, 3n, 4n, 5n, 42n, 99n, 100n, 200n] as const) {
        if (sawFull && sawHalf) break;
        const rig = createRig({ seed, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
        const [cpu, foe] = rig.run.match.wrestlers;
        const cert = rig.certificates[0];
        // Keep sitting ground openers so `canFollowSitting` allows both full and half pick-up on a flat target!
        (rig.certificates as CapabilityCertificate[])[0] = Object.freeze({
          ...cert,
          groundOpeners: Object.freeze(cert.groundOpeners.filter(g => g.sitting)),
          groundStrike: false,
          rollover: false,
        });
        Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
        foe.body!.yaw = 0;
        foe.setEndPosture(46);
        rig.run.match.setState(foe, STATE.LYING);
        rig.run.runtime.timers.extendGetUp(foe, 300);
        Object.assign(cpu.body!.position, { x: 75, y: MAT_HEIGHT, z: 0 });
        cpu.body!.yaw = -90;
        cpu.body!.commitPose(true); foe.body!.commitPose(true);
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
      results.pickUp56_57 = { sawFull, sawHalf };
    }

    // Case D: Expanded Ground Opener (Austin 236 Head Pound -> 15909/15910 -> 15911/15912)
    {
      const rig = createRig({ seed: 42n, writers: [{ kind: "cpu", difficulty: "hard" }, { kind: "idle" }] });
      const [cpu, foe] = rig.run.match.wrestlers;
      const cert = rig.certificates[0];
      (rig.certificates as CapabilityCertificate[])[0] = Object.freeze({
        ...cert, groundStrike: false, pickUp: false, rollover: false,
      });
      Object.assign(foe.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
      foe.body!.yaw = 0;
      foe.setEndPosture(46);
      rig.run.match.setState(foe, STATE.LYING);
      rig.run.runtime.timers.extendGetUp(foe, 300);
      const head = foe.body!.joints[4];
      Object.assign(cpu.body!.position, { x: head.x, y: MAT_HEIGHT, z: head.z + 55 });
      cpu.body!.yaw = 180;
      cpu.body!.commitPose(true); foe.body!.commitPose(true);
      let sawHeadPoundOpener = false, sawHeadPoundHold = false;
      for (let u = 0; u < 180; u++) {
        await rig.stepOne();
        const f = cpu.body!.animation?.clip.file;
        if (f === 15909) sawHeadPoundOpener = true;
        if (f === 15911) { sawHeadPoundHold = true; break; }
        expect(rig.run.runtime.namedGap()).toBeNull();
      }
      expect(sawHeadPoundOpener && sawHeadPoundHold).toBe(true);
      results.expandedHeadPound236 = { sawHeadPoundOpener, sawHeadPoundHold };
    }

    // Case E: CPU 71 Ground Reversal at center (plays & rises via 12157) AND near ropes (§11 Q3 fallback to opener, 0 gaps)
    {
      let centerReversalPlayed = false, centerRoseVia12157 = false;
      for (const seed of [1n, 2n, 3n, 4n, 5n, 42n] as const) {
        if (centerReversalPlayed && centerRoseVia12157) break;
        const rig = createRig({ seed, writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }] });
        const [actor, def] = rig.run.match.wrestlers;
        rig.run.runtime.spirit.set(def, { spirit: 100 }); // max reversal chance
        Object.assign(def.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
        def.body!.yaw = 0;
        def.setEndPosture(46);
        rig.run.match.setState(def, STATE.LYING);
        rig.run.runtime.timers.extendGetUp(def, 300);
        const head = def.body!.joints[4];
        Object.assign(actor.body!.position, { x: head.x, y: MAT_HEIGHT, z: head.z + 55 });
        actor.body!.yaw = 180;
        actor.body!.commitPose(true); def.body!.commitPose(true);
        expect(rig.run.runtime.mat.requestGroundGrapple(actor, def, rig.run.match)).toBe(true);
        for (let u = 0; u < 120; u++) {
          await rig.stepOne();
          expect(rig.run.runtime.namedGap()).toBeNull();
          if (def.state === STATE.MOVE_ACTOR && def.body!.animation?.clip.file === 16037) centerReversalPlayed = true;
          if (centerReversalPlayed && def.state === STATE.BACK_TO_STANCE && def.body!.animation?.clip.file === 12157) {
            centerRoseVia12157 = true;
            break;
          }
        }
      }
      expect(centerReversalPlayed && centerRoseVia12157).toBe(true);

      // Rope-side §11 Q3 fallback: defender at z=160 facing -z (feet toward +z ropes -> slot 241 kicks into rope!)
      let ropeWallFallbackToOpener = false;
      for (const seed of [1n, 2n, 3n, 4n, 5n, 42n] as const) {
        if (ropeWallFallbackToOpener) break;
        const rig = createRig({ seed, writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }] });
        const [actor, def] = rig.run.match.wrestlers;
        rig.run.runtime.spirit.set(def, { spirit: 100 });
        Object.assign(def.body!.position, { x: 0, y: MAT_HEIGHT, z: 155 });
        def.body!.yaw = 180; // head at -z (115), feet at +z (195, right by +z ropes at 230!)
        def.setEndPosture(46);
        rig.run.match.setState(def, STATE.LYING);
        rig.run.runtime.timers.extendGetUp(def, 300);
        Object.assign(actor.body!.position, { x: 0, y: MAT_HEIGHT, z: 210 });
        actor.body!.yaw = 180;
        actor.body!.commitPose(true); def.body!.commitPose(true);
        expect(rig.run.runtime.mat.requestGroundGrapple(actor, def, rig.run.match)).toBe(true);
        let sawWonRoll = false;
        for (let u = 0; u < 60; u++) {
          await rig.stepOne();
          expect(rig.run.runtime.namedGap()).toBeNull();
          if (def.engagement?.reversal.reversed) sawWonRoll = true;
          if (sawWonRoll && actor.state === STATE.MOVE_ACTOR && def.state === STATE.MOVE_RECEIVER) {
            ropeWallFallbackToOpener = true;
            break;
          }
        }
      }
      expect(ropeWallFallbackToOpener).toBe(true);
      results.groundReversal237_251 = { centerReversalPlayed, centerRoseVia12157, ropeWallFallbackToOpener };
    }

    // Case F: Mat Roll-Away 153 (when enabled in optin-matroll mode)
    if (MODE === "optin-matroll") {
      let saw153 = false;
      for (const seed of [0n, 1n, 2n, 3n, 4n, 42n] as const) {
        if (saw153) break;
        const rig = createRig({ seed, writers: [{ kind: "idle" }, { kind: "cpu", difficulty: "hard" }] });
        const [foe, cpu] = rig.run.match.wrestlers;
        Object.assign(cpu.body!.position, { x: 0, y: MAT_HEIGHT, z: 0 });
        cpu.body!.yaw = 0;
        cpu.setEndPosture(46);
        rig.run.match.setState(cpu, STATE.LYING);
        rig.run.runtime.timers.restoreGetUp(cpu, { getUp: 6, knockdowns: 1 });
        Object.assign(foe.body!.position, { x: 90, y: MAT_HEIGHT, z: 0 });
        foe.body!.yaw = -90;
        foe.body!.commitPose(true); cpu.body!.commitPose(true);
        for (let u = 0; u < 30; u++) {
          await rig.stepOne();
          expect(rig.run.runtime.namedGap()).toBeNull();
          if (cpu.state === STATE.MAT_ROLL) { saw153 = true; break; }
        }
      }
      expect(saw153).toBe(true);
      results.matRoll153 = { saw153 };
    }

    report.directedCases = results;
  }, 120_000);

  it("4. Writes deterministic JSON report", () => {
    if (OUT_PATH) {
      writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
    }
    expect(report.certificates529).toBeTruthy();
    expect(report.m10_08).toBeTruthy();
  });
});
