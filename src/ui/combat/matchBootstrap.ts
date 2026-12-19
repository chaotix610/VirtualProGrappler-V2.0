import { clipDefinition, clipGap } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import {
  elevatedCornerActorLocationOverrides, elevatedCornerActorPerchEndings,
  elevatedCornerStart, elevatedCornerStarts,
} from "@/data/combat/cornerRoutes";
import { frontGrappleClips } from "@/data/combat/frontGrappleClips";
import { groundGrappleClips } from "@/data/combat/groundGrappleClips";
import { groundReactionFiles, groundStrikeSlots } from "@/data/combat/groundStrikes";
import { PICK_UP_BACK_HOLD_LOOP, PICK_UP_FILES } from "@/data/combat/pickUp";
import { RUN_HURDLE_FILE, STEP_OVER_FILE } from "@/data/combat/stepOver";
import type { CombatModelResources } from "@/data/combat/hitRadii";
import { directedMatReleasePlayback } from "@/data/combat/matPlayback";
import { loadStrikeClips, type StrikeClipLibrary } from "@/data/combat/strikeClips";
import type { Profile, ResolvedMoveset } from "@/data/combat/types";
import type { ClipLibrary } from "@/game/combat/animation";
import { availableAttack } from "@/game/combat/attackSelection";
import type { AttackMove } from "@/game/combat/attackSelection";
import type { BodySetup } from "@/game/combat/body";
import { buildCapabilityCertificate } from "@/game/combat/cpu/actions";
import { CpuController } from "@/game/combat/cpu/controller";
import { PerceptionAdapter, type RuntimePerceptionPorts } from "@/game/combat/cpu/perception";
import type { CapabilityCertificate, CertifiedGroundOpener, CertifiedRunningGrapple, CertifiedStrike, CpuDifficulty } from "@/game/combat/cpu/types";
import { WriterCoordinator, type RouterSessionPort } from "@/game/combat/cpu/writers";
import { MatchDirector } from "@/game/combat/director/MatchDirector";
import { DEFAULT_START, STANDARD_SINGLES } from "@/game/combat/director/rules";
import type { MatchRules, MatchStartOptions } from "@/game/combat/director/types";
import { chainedCandidates, chainSide } from "@/game/combat/chainedGrapples";
import type { ChainSide } from "@/game/combat/chainedGrapples";
import type { LockupHold } from "@/game/combat/grappleRules";
import type { RingGeometry } from "@/game/combat/geometry";
import type { ControlHooks } from "@/game/combat/hooks";
import { BUTTON } from "@/game/combat/input/buttons";
import { EMPTY_PAD } from "@/game/combat/input/inputWords";
import type { Wrestler } from "@/game/combat/Wrestler";
import type { PadSource } from "@/game/combat/input/inputWords";
import { Match } from "@/game/combat/Match";
import { groundGrappleBaseSlot, groundGrappleSpecialSlot } from "@/game/combat/matRules";
import { attackEnding, ContinuationResolutionError } from "@/game/combat/moveEndings";
import type { PairedMoveOptions } from "@/game/combat/pairedMoves";
import { endState } from "@/game/combat/reactionRules";
import { GIANT_WEIGHT_CLASS, resolveLockupReversal, SPECIAL_GRAPPLE_SLOTS } from "@/game/combat/reversalRules";
import { runningGrappleFiles, runningGrappleRecoveryFiles, runningGrappleSelection } from "@/game/combat/runningGrapples";
import { STATE } from "@/game/combat/types";
import { resolveWinnerTauntClip } from "./matchWinnerPresentation";
import { StrikePreview, type StrikePreviewHooks } from "./strikePreview";

export interface MatchParticipantSetup {
  readonly profile: Profile;
  readonly moveset: ResolvedMoveset;
  readonly source: PadSource;
  readonly control?: ControlHooks;
  readonly setup: BodySetup;
  /** Repository GLB whose normalized hit radii this slot uses (CHAR-D2). */
  readonly modelPath: string;
}

/** Opt-in Match Director launch configuration for singles runs (DIR-D1–D8). */
export interface DirectedMatchConfig {
  readonly rules?: Partial<Omit<MatchRules, "countOut">> & { readonly countOut?: Partial<MatchRules["countOut"]> };
  readonly start?: Partial<MatchStartOptions>;
  readonly generation?: number;
}

export interface CreateMatchOptions {
  readonly director?: DirectedMatchConfig;
  readonly loadMoveClips?: StrikeClipLibrary["load"];
  readonly geometry?: RingGeometry;
}

/** Frozen normalized hit-radius vectors keyed by repository model path. */
export type ModelRadii = ReadonlyMap<string, readonly number[]>;
type LoadedCombat = { readonly clips: StrikeClipLibrary; readonly radii: ModelRadii };

export interface PreparedMatch extends LoadedCombat {
  readonly placement: PairedMoveOptions["placement"];
}

/** A successful in-run model change, replayable with the same seed, starting models and inputs. */
export interface ModelSwap {
  readonly slot: number;
  readonly path: string;
  readonly tick: number;
}

export interface HostCertificateParticipant {
  readonly profile: Profile;
  readonly moveset: ResolvedMoveset;
}

export interface HostCertificateOptions {
  readonly clips: ClipLibrary;
  readonly directed: boolean;
  readonly pinSupported: boolean;
  readonly pinHoldReleaseSupported?: boolean;
  readonly submissionCrawlSupported: boolean;
  readonly dazedCounterSupported?: boolean;
  readonly groundReversalSupported?: boolean;
  readonly groundStrikeSupported?: boolean;
  readonly onDemandGroundMoves?: boolean;
  readonly pickUpSupported?: boolean;
  readonly stepOverSupported?: boolean;
  readonly standingStepOverSupported?: boolean;
  readonly matRollSupported?: boolean;
  readonly runningGrappleSupported?: boolean;
  readonly onDemandRunningGrapples?: boolean;
}

/** VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D1. Shared two-lock gate callbacks for StrikePreviewHooks. */
export function cpuOptInHooks(
  certificateFor: (w: Wrestler) => CapabilityCertificate | null | undefined,
): Pick<StrikePreviewHooks, "groundStrikeAllowed" | "pickUpAllowed" | "stepOverAllowed" | "hurdleAllowed" | "matRollAllowed" | "runningGrappleAllowed"> {
  return Object.freeze({
    groundStrikeAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.groundStrike),
    pickUpAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.pickUp),
    stepOverAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.stepOver),
    hurdleAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.runHurdle),
    matRollAllowed: w => w.control.kind === "human" || Boolean(certificateFor(w)?.matRoll),
    runningGrappleAllowed: (w, slot) => w.control.kind === "human" || Boolean(certificateFor(w)?.runningGrapple[slot === 104 ? "front" : "back"]),
  });
}

function preparedRadii(radii: ModelRadii, index: number, path: string): readonly number[] {
  const vector = radii.get(path);
  if (!vector) throw new Error(`P${index + 1} model ${path}: hit radii were not prepared`);
  return vector;
}

/**
 * Keep the decoded library, model radii and placement lookup reusable across
 * fresh runs. Every starting participant's vector resolves before any run.
 */
export async function prepareMatch(
  participants: readonly Pick<MatchParticipantSetup, "moveset" | "modelPath">[],
  load: (movesets: readonly ResolvedMoveset[], modelPaths: readonly string[]) => Promise<LoadedCombat>,
): Promise<PreparedMatch> {
  const paths = participants.map(row => row.modelPath);
  const { clips, radii } = await load(participants.map(row => row.moveset), paths);
  paths.forEach((path, index) => preparedRadii(radii, index, path));
  return Object.freeze({
    clips,
    radii,
    placement(file: number) {
      const placement = combatCatalog.clip(file).placement;
      if (!placement) {
        throw new Error(`Animation file ${file} lacks paired placement (MOVE-SYSTEM §6.2). Reset to restart the preview.`);
      }
      return placement;
    },
  });
}

/** The Sandbox shares its tool-session cache, so later committed models stay available to resets. */
export async function loadSandboxCombat(
  movesets: readonly ResolvedMoveset[], modelPaths: readonly string[],
  models: Pick<CombatModelResources, "radii" | "vectors">,
): Promise<LoadedCombat> {
  const [clips] = await Promise.all([
    loadStrikeClips(movesets, combatCatalog), ...[...new Set(modelPaths)].map(path => models.radii(path)),
  ]);
  return { clips, radii: models.vectors };
}

/**
 * Each slot's effective model path and hit radii for one run. Vectors change
 * only through `commit`, between simulation updates, so collision never
 * depends on asset latency (CHAR-D4).
 */
export class MatchModels {
  private readonly slots: { path: string; radii: readonly number[] }[];
  private readonly log: ModelSwap[] = [];

  constructor(private readonly prepared: PreparedMatch, paths: readonly string[]) {
    this.slots = paths.map((path, index) => ({ path, radii: preparedRadii(prepared.radii, index, path) }));
  }

  get count(): number { return this.slots.length; }
  get swaps(): readonly ModelSwap[] { return this.log; }

  path(index: number): string { return this.slot(index).path; }
  radii(index: number): readonly number[] { return this.slot(index).radii; }

  /** Applies a prepared model at a completed tick and records the swap. */
  commit(index: number, path: string, tick: number): readonly number[] {
    const slot = this.slot(index);
    const radii = preparedRadii(this.prepared.radii, index, path);
    slot.path = path;
    slot.radii = radii;
    this.log.push(Object.freeze({ slot: index, path, tick }));
    return radii;
  }

  private slot(index: number) {
    const slot = this.slots[index];
    if (!slot) throw new Error(`P${index + 1} has no prepared model slot`);
    return slot;
  }
}

function mergeRules(config?: DirectedMatchConfig["rules"]): MatchRules {
  if (!config) return STANDARD_SINGLES;
  return {
    pinfall: config.pinfall ?? STANDARD_SINGLES.pinfall,
    submission: config.submission ?? STANDARD_SINGLES.submission,
    countOut: {
      enabled: config.countOut?.enabled ?? STANDARD_SINGLES.countOut.enabled,
      limit: config.countOut?.limit ?? STANDARD_SINGLES.countOut.limit,
    },
    ko: config.ko ?? STANDARD_SINGLES.ko,
    timeLimitMinutes: config.timeLimitMinutes === undefined ? STANDARD_SINGLES.timeLimitMinutes : config.timeLimitMinutes,
    ropeBreak: config.ropeBreak ?? STANDARD_SINGLES.ropeBreak,
  };
}

function mergeStart(config?: DirectedMatchConfig["start"]): MatchStartOptions {
  if (!config) return DEFAULT_START;
  return {
    preBellUpdates: config.preBellUpdates ?? DEFAULT_START.preBellUpdates,
    winnerTaunt: config.winnerTaunt ?? DEFAULT_START.winnerTaunt,
  };
}

/** Match, handlers, body poses, optional Director and scheduler all belong to this run. */
export function createMatch(
  prepared: PreparedMatch,
  participants: readonly MatchParticipantSetup[],
  seed: bigint,
  hooks?: StrikePreviewHooks,
  options?: CreateMatchOptions,
) {
  const models = new MatchModels(prepared, participants.map(row => row.modelPath));
  const loadMoveClips = options?.loadMoveClips ?? (files => prepared.clips.load(files));

  if (!options?.director) {
    const runtime = new StrikePreview(prepared.clips, w => models.radii(w.index), prepared.placement,
      loadMoveClips, hooks, options?.geometry);
    const match = new Match({ seed, states: runtime.motion.states, animation: runtime.motion });
    for (const { profile, moveset, source, control, setup } of participants) {
      match.addWrestler({ profile, moveset, source, control, body: setup, state: STATE.STANDING, regions: runtime.regions });
    }
    runtime.motion.initializeFocus(match);
    return { match, runtime, models, director: null as MatchDirector | null };
  }

  let runtime!: StrikePreview;
  const director = new MatchDirector({
    rules: mergeRules(options.director.rules),
    start: mergeStart(options.director.start),
    generation: options.director.generation ?? 0,
    ports: {
      ko: w => runtime.condition.snapshot(w).ko,
      namedGap: () => runtime.namedGap(),
      pinPhase: w => runtime.mat.pinSnapshot(w)?.phase ?? null,
      winnerTauntReady: w => Boolean(resolveWinnerTauntClip(w, prepared.clips, combatCatalog)),
    },
  });
  const directedHooks: StrikePreviewHooks = {
    ...hooks,
    directed: true,
    matRoll: hooks?.matRoll ?? true,
    // VPG design: PICKUP-AND-STEPOVER-SPEC PS-D14.
    pickUp: hooks?.pickUp ?? true,
    stepOver: hooks?.stepOver ?? true,
    refereeCount: hooks?.refereeCount ?? director.refereeCount,
    pinAllowed: hooks?.pinAllowed ?? director.pinAllowed,
    submissionAllowed: hooks?.submissionAllowed ?? director.submissionAllowed,
    ropeBreakEnabled: hooks?.ropeBreakEnabled ?? director.ropeBreakEnabled,
    releasePlayback: hooks?.releasePlayback ?? directedMatReleasePlayback,
    onDefeat: (outcome, m) => {
      director.onDefeat(outcome, m);
      hooks?.onDefeat?.(outcome, m);
    },
  };
  runtime = new StrikePreview(prepared.clips, w => models.radii(w.index), prepared.placement,
    loadMoveClips, directedHooks, options.geometry);
  const match = new Match({ seed, states: runtime.motion.states, animation: runtime.motion, director: director.hooks });
  for (const { profile, moveset, source, control, setup } of participants) {
    match.addWrestler({ profile, moveset, source, control, body: setup, state: STATE.PRE_BELL, regions: runtime.regions });
  }
  runtime.motion.initializeFocus(match);
  runtime.motion.initializeStance(match);
  director.launch(match);
  return { match, runtime, models, director: director as MatchDirector | null };
}

export type MatchRun = ReturnType<typeof createMatch>;

export type SinglesPlayerSlot = 0 | 1;
export type SinglesMatchWriter =
  | { readonly kind: "human"; readonly slot: SinglesPlayerSlot }
  | { readonly kind: "cpu"; readonly difficulty: CpuDifficulty }
  | { readonly kind: "idle" };
export type SinglesWriterLayout = readonly [Exclude<SinglesMatchWriter, { kind: "idle" }>, SinglesMatchWriter];
export type SinglesParticipantSetup = Omit<MatchParticipantSetup, "source" | "control">;
export type SinglesParticipants = readonly [SinglesParticipantSetup, SinglesParticipantSetup];

export interface CreateSinglesMatchOptions extends CreateMatchOptions {
  /** The host opens the route with the matching human slots and idle for each CPU. */
  readonly router: Pick<RouterSessionPort, "sourceFor" | "prepareUpdate">;
  readonly hooks?: StrikePreviewHooks;
}

/**
 * Mirror horizontal D-pad bits for human inputs under the right-handed `-Z`
 * match camera (`MatchArenaScene` looks toward `+Z`, so screen-left/west is
 * `+X` and screen-right/east is `-X`, opposite `dpadDirection`'s `+X = RIGHT`).
 */
export function mirrorMatchHorizontalDpad(bits: number): number {
  const left = Boolean(bits & BUTTON.LEFT);
  const right = Boolean(bits & BUTTON.RIGHT);
  if (left === right) return bits;
  return (bits & ~(BUTTON.LEFT | BUTTON.RIGHT)) | (left ? BUTTON.RIGHT : BUTTON.LEFT);
}

/** Adapt a human pad source to the match camera's horizontal screen axis. */
export function matchHumanPadSource(source: PadSource): PadSource {
  return {
    sample() {
      const pad = source.sample();
      return {
        ...pad,
        down: mirrorMatchHorizontalDpad(pad.down),
        pressed: mirrorMatchHorizontalDpad(pad.pressed),
      };
    },
  };
}

/** Wrap a router session port so human match inputs align with the `-Z` match camera. */
export function matchHumanRouterPort(
  router: Pick<RouterSessionPort, "sourceFor" | "prepareUpdate"> & Partial<Pick<RouterSessionPort, "setWriters">>,
): RouterSessionPort {
  const sources = new Map<number, PadSource>();
  return {
    sourceFor(index) {
      let wrapped = sources.get(index);
      if (!wrapped) {
        wrapped = matchHumanPadSource(router.sourceFor(index));
        sources.set(index, wrapped);
      }
      return wrapped;
    },
    setWriters(layout) { router.setWriters?.(layout); },
    prepareUpdate() { return router.prepareUpdate(); },
  };
}

/** Start belongs to the P1 menu route and never becomes a wrestler input. */
export function matchPadSource(source: PadSource): PadSource {
  return {
    sample() {
      const pad = source.sample();
      return { ...pad, down: pad.down & ~BUTTON.START, pressed: pad.pressed & ~BUTTON.START };
    },
  };
}

export function prepareMatchWriters({ match, runtime }: MatchRun, writers: WriterCoordinator): readonly number[] {
  return writers.prepareUpdate(match, (wrestler, activeMatch) => runtime.cancelPendingDecision(wrestler, activeMatch));
}

/** Create an independent controller and certify its moves against its actual opponent. */
export function createHostCpuWriter(
  run: MatchRun, clips: ClipLibrary, index: SinglesPlayerSlot, seed: bigint, difficulty: CpuDifficulty,
  options: Pick<HostCertificateOptions, "runningGrappleSupported"> = {},
) {
  const actor = run.match.wrestlers[index];
  const opponent = run.match.wrestlers[1 - index];
  const controller = new CpuController({ wrestlerIndex: index, matchSeed: seed, difficulty });
  const perception = new PerceptionAdapter();
  const ports = createRuntimePerceptionPorts(run.runtime, run.director);
  const geometry = run.runtime.motion.navigationGeometry();
  const certificate = buildHostCapabilityCertificate(
    { profile: actor.profile!, moveset: actor.moveset! },
    [{ profile: opponent.profile!, moveset: opponent.moveset! }],
    {
      clips,
      directed: Boolean(run.director),
      pinSupported: run.director?.rules.pinfall ?? true,
      pinHoldReleaseSupported: Boolean(run.director),
      submissionCrawlSupported: true,
      groundStrikeSupported: true,
      groundReversalSupported: true,
      onDemandGroundMoves: true,
      pickUpSupported: Boolean(run.director),
      stepOverSupported: Boolean(run.director),
      standingStepOverSupported: false,
      matRollSupported: false,
      runningGrappleSupported: options.runningGrappleSupported,
    },
  );
  return {
    controller, certificate,
    step(wrestler: Wrestler, match: Match, preset: CpuDifficulty) {
      controller.setDifficulty(preset);
      return controller.step(perception.snapshotFacts(wrestler, match, ports), certificate, geometry);
    },
  };
}

/** A directed two-slot run with one fixed writer per wrestler and fresh CPU state. */
export function createSinglesMatch(
  prepared: PreparedMatch, participants: SinglesParticipants, layout: SinglesWriterLayout, seed: bigint,
  options: CreateSinglesMatchOptions,
) {
  const cpuWriters: [ReturnType<typeof createHostCpuWriter> | null, ReturnType<typeof createHostCpuWriter> | null] = [null, null];
  const writers = new WriterCoordinator(layout, {
    router: matchHumanRouterPort(options.router),
    validHumanSlots: [0, 1],
    onCpuTurn: (wrestler, match, difficulty) => cpuWriters[wrestler.index]?.step(wrestler, match, difficulty) ?? EMPTY_PAD,
    onInvalidate: (index, newlyAcquiredCpu) => cpuWriters[index]?.controller.invalidate(newlyAcquiredCpu),
  });
  const rows = participants.map((row, index) => ({
    ...row, source: matchPadSource(writers.sourceFor(index)), control: writers.controlFor(index),
  }));
  const run = createMatch(prepared, rows, seed, {
    ...cpuOptInHooks(w => cpuWriters[w.index]?.certificate),
    ...options.hooks,
  }, {
    director: options.director ?? {},
    loadMoveClips: options.loadMoveClips,
    geometry: options.geometry,
  });
  for (const index of [0, 1] as const) {
    const writer = layout[index];
    if (writer.kind === "cpu") {
      cpuWriters[index] = createHostCpuWriter(run, prepared.clips, index, seed, writer.difficulty, { runningGrappleSupported: true });
    }
  }
  return {
    ...run,
    director: run.director!,
    cpuWriters: Object.freeze(cpuWriters),
    input: {
      prepareUpdate: () => prepareMatchWriters(run, writers),
      setUpdating: (updating: boolean) => writers.setUpdating(updating),
      invalidate: () => writers.invalidate(),
    },
  };
}

export type SinglesMatchRun = ReturnType<typeof createSinglesMatch>;

// ---- Host-side CPU perception ports & capability certificates (M10-03) ----

/** Build the read-only perception ports consumed by `PerceptionAdapter`. */
export function createRuntimePerceptionPorts(
  runtime: StrikePreview,
  director: MatchDirector | null = null,
): RuntimePerceptionPorts {
  const ports: RuntimePerceptionPorts = {
    condition(w) {
      const cond = runtime.condition.snapshot(w);
      const sp = runtime.spirit.snapshot(w);
      return Object.freeze({
        health: cond.health,
        maxHealth: cond.maxHealth,
        bleeding: cond.bleeding,
        ko: cond.ko,
        spirit: sp.spirit,
        spiritMode: sp.mode,
      });
    },
    affordances: w => runtime.motion.affordances(w),
    lockupPhase: pair => runtime.grapples.lockupPhase(pair),
    pinSnapshot: w => runtime.mat.pinSnapshot(w),
    submissionSnapshot: w => runtime.mat.submissionSnapshot(w),
    submissionNoCrawl: pair => runtime.submissionNoCrawl(pair),
    groundSnapshot: w => runtime.mat.groundSnapshot(w),
    pickUpPhase: w => runtime.pickUp.phase(w),
    selectionPending: w => runtime.selectionPending(w),
    directorTiming: director
      ? () => {
        const snap = director.snapshot();
        return Object.freeze({
          clockTicks: snap.elapsedActiveTicks,
          pinCount: snap.referee.count,
          countOutActive: snap.countOut.sequenceTicks > 0,
          countOutCount: snap.countOut.count,
          outside: snap.countOut.outside,
        });
      }
      : () => null,
  };
  return Object.freeze(ports);
}

const FLYING_SLOTS = [256, 257, 261, 262, 263, 264] as const;
const SOLO_STRIKE_CERT_SLOTS = new Set([172, 173, 174, 175, 186, 188, 205]);
const STRIKE_DESCRIPTORS: readonly CertifiedStrike[] = Object.freeze([
  Object.freeze({ strength: "weak" as const, direction: "none" as const, branches: Object.freeze([172, 174, 205]) }),
  Object.freeze({ strength: "weak" as const, direction: "up" as const, branches: Object.freeze([173, 175, 205]) }),
  Object.freeze({ strength: "weak" as const, direction: "down" as const, branches: Object.freeze([173, 175, 205]) }),
  Object.freeze({ strength: "weak" as const, direction: "left" as const, branches: Object.freeze([173, 175, 205]) }),
  Object.freeze({ strength: "weak" as const, direction: "right" as const, branches: Object.freeze([173, 175, 205]) }),
  Object.freeze({ strength: "strong" as const, direction: "none" as const, branches: Object.freeze([186, 174, 205]) }),
  Object.freeze({ strength: "strong" as const, direction: "up" as const, branches: Object.freeze([188, 175, 205]) }),
  Object.freeze({ strength: "strong" as const, direction: "down" as const, branches: Object.freeze([188, 175, 205]) }),
  Object.freeze({ strength: "strong" as const, direction: "left" as const, branches: Object.freeze([188, 175, 205]) }),
  Object.freeze({ strength: "strong" as const, direction: "right" as const, branches: Object.freeze([188, 175, 205]) }),
]);
const GROUND_COMBINATIONS: readonly { readonly atHead: boolean; readonly faceDown: boolean; readonly sitting: boolean }[] =
  Object.freeze([false, true].flatMap(sitting => [false, true].flatMap(atHead => [false, true].map(faceDown =>
    Object.freeze({ atHead, faceDown, sitting })))));

function isSupportedUnpairedEnd(state: number): boolean {
  return state === 1 || state === STATE.TURNBUCKLE_CLIMB || state === 24 || state === 48 || state === 49 || state === 50 || state === 51;
}

function isSafeLocationCode(code: number | null): boolean {
  return code === null || code === 0 || code === 1 || code === 2 || code === 3 || code === 4;
}

function isDerivedReversalSlot(baseSlot: number, reversalSlot: number): boolean {
  const def = combatCatalog.slots.get(reversalSlot);
  return def?.fill === "derived" && def.base === baseSlot;
}

function holdForLockupSlot(slot: number): LockupHold | null {
  const base = {
    strong: false, back: false, turnbuckle: false, defenderOnApron: false, attackerOnApron: false,
    specialAtGrab: false, specialRequested: false,
  };
  if (slot >= 1 && slot <= 24) return base;
  if (slot >= 25 && slot <= 69) return { ...base, strong: true };
  if (slot === 70) return { ...base, strong: true, specialAtGrab: true, specialRequested: true };
  if (slot >= 73 && slot <= 76) return { ...base, back: true };
  if (slot >= 77 && slot <= 80) return { ...base, strong: true, back: true };
  if (slot === 81) return { ...base, strong: true, back: true, specialAtGrab: true, specialRequested: true };
  if (slot >= 108 && slot <= 117) return { ...base, turnbuckle: true };
  if (slot >= 118 && slot <= 127) return { ...base, strong: true, turnbuckle: true };
  if (slot === 128) return { ...base, strong: true, turnbuckle: true, specialAtGrab: true, specialRequested: true };
  if (slot >= 130 && slot <= 133) return { ...base, back: true, turnbuckle: true };
  if (slot >= 134 && slot <= 137) return { ...base, strong: true, back: true, turnbuckle: true };
  if (slot === 138) return { ...base, strong: true, back: true, turnbuckle: true, specialAtGrab: true, specialRequested: true };
  if (slot === 145) return { ...base, defenderOnApron: true };
  if (slot === 146) return { ...base, strong: true, defenderOnApron: true };
  if (slot === 147) return { ...base, strong: true, defenderOnApron: true, specialAtGrab: true, specialRequested: true };
  if (slot === 149) return { ...base, attackerOnApron: true };
  if (slot === 150) return { ...base, strong: true, attackerOnApron: true };
  if (slot === 151) return { ...base, strong: true, attackerOnApron: true, specialAtGrab: true, specialRequested: true };
  return null;
}

// RGP-D12. Intersect the live, two-sample hold results at every sampled aim from −1° to +1°.
const RUNNING_GRAPPLE_HOLD_CM: Readonly<Partial<Record<number, CertifiedRunningGrapple["holdCm"]>>> = {
  3520: [199, 287],
  3530: [83, 287],
  3540: [146, 287],
  3580: [79, 287],
  3590: [161, 242],
  3600: [79, 259],
  3640: [248, 287],
  3660: [122, 242],
  3670: [79, 259],
  3680: [79, 259],
  3700: [79, 287],
  3710: [79, 290],
};

/** M10-03: certify the reviewed routes and recovery resources for this host. */
export function buildHostCapabilityCertificate(
  actor: HostCertificateParticipant,
  opponents: readonly HostCertificateParticipant[],
  options: HostCertificateOptions,
): CapabilityCertificate {
  const peerList = opponents.length > 0 ? opponents : [actor];
  const pinHoldRelease = options.pinHoldReleaseSupported ?? options.directed;
  const hasLoaded = (file: number): boolean => {
    try { options.clips.get(file); return true; }
    catch { return false; }
  };
  const allLoaded = (files: readonly number[]): boolean => files.every(hasLoaded);

  const certifyRunningGrapple = (slot: 104 | 105): CertifiedRunningGrapple | null => {
    if (!options.runningGrappleSupported) return null;
    const selection = runningGrappleSelection(actor.moveset, slot, combatCatalog);
    if (!selection) return null;
    const master = selection.start.master.id;
    const holdCm = RUNNING_GRAPPLE_HOLD_CM[master];
    const files = runningGrappleFiles(selection);
    const [startFile, actorFile, receiverFile] = files;
    if (!holdCm || files.some(file => clipGap(file)) || clipDefinition(receiverFile).placement?.status !== "likely" ||
        (options.onDemandRunningGrapples === false && !allLoaded(files))) return null;
    const timings = combatCatalog.timings;
    const actorTiming = timings.get(actorFile), receiverTiming = timings.get(receiverFile);
    if (!timings.has(startFile) || !actorTiming || !receiverTiming) return null;
    const recovery = runningGrappleRecoveryFiles(actor.moveset, selection.move, actorTiming.endCode, receiverTiming.endCode, combatCatalog);
    return recovery && allLoaded(recovery) ? { slot, master, holdCm } : null;
  };

  const validatePairedEnding = (
    ownerMoveset: ResolvedMoveset,
    playbackActor: ChainSide,
    playbackReceiver: ChainSide,
    attack: AttackMove,
    seen: Set<string>,
  ): boolean => {
    const key = `${ownerMoveset === actor.moveset ? "a" : "d"}:${playbackActor.moveset === actor.moveset ? "a" : "d"}:${attack.slot}:${playbackReceiver.style}:${playbackReceiver.isGiant}`;
    if (seen.has(key)) return true;
    seen.add(key);
    if (attack.record.flags & 0x1800) return false;
    const { actorFile, receiverFile } = attack.master;
    if (clipGap(actorFile) || clipGap(receiverFile)) return false;
    const actDef = clipDefinition(actorFile);
    const recDef = clipDefinition(receiverFile);
    if (!recDef.placement) return false;
    const effectiveActorLoc = elevatedCornerActorLocationOverrides.get(actorFile) ?? actDef.locationCode;
    if (!isSafeLocationCode(effectiveActorLoc) || !isSafeLocationCode(recDef.locationCode)) return false;

    let end;
    try {
      end = attackEnding(ownerMoveset, attack, actDef.endCode, recDef.endCode, combatCatalog);
    } catch (error) {
      if (error instanceof ContinuationResolutionError) return false;
      throw error;
    }

    switch (end.kind) {
      case "release": {
        if (recDef.locationCode === 4 || end.receiverState === STATE.TURNBUCKLE_CLIMB || !isSupportedUnpairedEnd(end.receiverState)) {
          return false;
        }
        if (end.actorState === STATE.TURNBUCKLE_CLIMB) {
          return elevatedCornerActorPerchEndings.has(actorFile) && effectiveActorLoc === 4 && allLoaded([12089, 12092]);
        }
        return effectiveActorLoc !== 4 && isSupportedUnpairedEnd(end.actorState);
      }
      case "lockup":
        return effectiveActorLoc !== 4 && recDef.locationCode !== 4;
      case "pin": {
        if (!options.pinSupported || effectiveActorLoc === 4 || recDef.locationCode === 4) return false;
        if (!end.continuation) return allLoaded([12258, 12259, 12260, 12261, 12262, 12263]);
        const c = end.continuation.master;
        return !clipGap(c.actorFile) && !clipGap(c.receiverFile) && Boolean(clipDefinition(c.receiverFile).placement);
      }
      case "hold": {
        if (effectiveActorLoc === 4 || recDef.locationCode === 4) return false;
        const c = end.continuation.master;
        if (clipGap(c.actorFile) || clipGap(c.receiverFile) || !clipDefinition(c.receiverFile).placement) return false;
        if (end.actorState === STATE.PIN_HOLD_ACTOR) return options.pinSupported && pinHoldRelease;
        return end.actorState === STATE.SUBMISSION_ACTOR;
      }
      case "strike": {
        if (effectiveActorLoc === 4 || recDef.locationCode === 4 || !isSupportedUnpairedEnd(end.receiverState)) return false;
        const linked = availableAttack(ownerMoveset, end.slot, combatCatalog);
        return Boolean(linked && !clipGap(linked.master.actorFile) && combatCatalog.timings.has(linked.master.actorFile));
      }
      case "counter": {
        if (effectiveActorLoc === 4 || recDef.locationCode === 4) return false;
        const linked = availableAttack(ownerMoveset, end.slot, combatCatalog);
        return Boolean(linked && validatePairedEnding(ownerMoveset, playbackActor, playbackReceiver, linked, seen));
      }
      case "link": {
        if (effectiveActorLoc === 4 || recDef.locationCode === 4) return false;
        const candidates = chainedCandidates(end.slot, playbackActor, playbackReceiver, combatCatalog,
          combatCatalog.reversalVariants, isDerivedReversalSlot);
        return Boolean(candidates?.every(({ forward, reversal }) =>
          validatePairedEnding(playbackActor.moveset, playbackActor, playbackReceiver, forward, seen) &&
          (!reversal || validatePairedEnding(reversal.immediate ? playbackReceiver.moveset : playbackActor.moveset,
            playbackReceiver, playbackActor, reversal.move, seen))));
      }
    }
  };

  const certifySoloStrike = (slot: number): boolean => {
    const move = availableAttack(actor.moveset, slot, combatCatalog);
    if (!move) return false;
    const file = move.master.actorFile;
    if (clipGap(file) || !combatCatalog.timings.has(file) || !hasLoaded(file)) return false;
    const def = clipDefinition(file);
    if (!isSafeLocationCode(def.locationCode)) return false;
    if (move.record.noReturnToStance && !isSupportedUnpairedEnd(endState(def.endCode))) return false;
    return true;
  };

  const certifyLockupSlot = (slot: number): boolean => {
    const hold = holdForLockupSlot(slot);
    if (!hold) return false;
    const move = availableAttack(actor.moveset, slot, combatCatalog);
    if (!move || (move.record.flags & 0x1800)) return false;
    for (const opponent of peerList) {
      const receiverIsGiant = opponent.profile.weightClass === GIANT_WEIGHT_CLASS;
      const effectiveMove = receiverIsGiant && !move.record.worksOnGiant
        ? availableAttack(actor.moveset, hold.back ? 161 : 159, combatCatalog)
        : move;
      if (!effectiveMove) return false;
      if (elevatedCornerStarts.has(effectiveMove.master.actorFile)) {
        const route = elevatedCornerStart(effectiveMove.master.actorFile, effectiveMove.record.flags);
        if (!route || !hold.turnbuckle || route.side !== (hold.back ? "back" : "front") || !allLoaded(route.climbFiles)) {
          return false;
        }
      }

      const attacking = chainSide(actor.moveset, actor.profile);
      const defending = chainSide(opponent.moveset, opponent.profile);
      const forward = frontGrappleClips(actor.moveset, effectiveMove, combatCatalog, "lock-up move", {
        actor: attacking, receiver: defending,
      });
      if ("gap" in forward) return false;
      if (!validatePairedEnding(actor.moveset, attacking, defending, effectiveMove, new Set())) return false;
      // VPG design: CHAINED-COUNTERS-TB-SPEC CT-D5. Keep the certified CPU pick table from M10-08.
      if (forward.selectableChain) return false;

      const reversal = resolveLockupReversal({
        reversed: true,
        hold: { ...hold, swapped: false, whipMode: false },
        slot: effectiveMove.slot,
        specialChoice: SPECIAL_GRAPPLE_SLOTS.has(effectiveMove.slot),
        recordId: effectiveMove.record.id,
        reversible: effectiveMove.record.reversible,
        defenderStyle: opponent.profile.parameters[1] ?? 0,
        defenderWeightClass: opponent.profile.weightClass,
        reversalFrame: combatCatalog.timings.get(effectiveMove.master.actorFile)?.reversalFrame,
        variants: combatCatalog.reversalVariants,
        isDerivedReversalSlot,
      });
      if (reversal) {
        const revOwner = reversal.kind === "immediate" ? opponent.moveset : actor.moveset;
        if (!revOwner.capabilities.has(reversal.slot)) return false;
        const variant = availableAttack(revOwner, reversal.slot, combatCatalog);
        if (!variant || (variant.record.flags & 0x1800)) return false;
        if (reversal.kind === "frontSwap" && reversal.swapFrame >= clipDefinition(effectiveMove.master.actorFile).length) {
          return false;
        }
        const revClips = frontGrappleClips(revOwner, variant, combatCatalog, "lock-up reversal", {
          actor: defending, receiver: attacking,
        });
        if ("gap" in revClips) return false;
        if (!validatePairedEnding(revOwner, defending, attacking, variant, new Set())) return false;
        if (revClips.selectableChain) return false;
      }
    }
    return true;
  };

  const onDemandGround = options.onDemandGroundMoves ?? true;
  const certifyGroundAttack = (attack: AttackMove): boolean => {
    if (attack.record.flags & 0x1800) return false;
    const files = groundGrappleClips(actor.moveset, attack, combatCatalog, { cpu: true });
    if (!files) return false;
    if (!onDemandGround && !allLoaded(files)) return false;
    const actDef = clipDefinition(attack.master.actorFile);
    const recDef = clipDefinition(attack.master.receiverFile);
    if (!isSafeLocationCode(actDef.locationCode) || !isSafeLocationCode(recDef.locationCode)) return false;
    let end;
    try {
      end = attackEnding(actor.moveset, attack, actDef.endCode, recDef.endCode, combatCatalog);
    } catch (error) {
      if (error instanceof ContinuationResolutionError) return false;
      throw error;
    }
    if (end.kind === "release") {
      return isSupportedUnpairedEnd(end.actorState) && isSupportedUnpairedEnd(end.receiverState);
    }
    if (end.kind === "pin") {
      if (!options.pinSupported) return false;
      if (!end.continuation) return allLoaded([12258, 12259, 12260, 12261, 12262, 12263]);
      return files.includes(end.continuation.master.actorFile)
        && files.includes(end.continuation.master.receiverFile)
        && clipDefinition(end.continuation.master.receiverFile).placement?.status === "likely";
    }
    if (end.kind === "hold") {
      // M10-04 and GG-D6: a CPU hold also needs its continuation certified.
      const reviewedCont = files.includes(end.continuation.master.actorFile)
        && files.includes(end.continuation.master.receiverFile)
        && clipDefinition(end.continuation.master.receiverFile).placement?.status === "likely";
      if (!reviewedCont) return false;
      if (end.actorState === STATE.PIN_HOLD_ACTOR) return options.pinSupported && pinHoldRelease;
      return end.actorState === STATE.SUBMISSION_ACTOR;
    }
    return false;
  };

  const groundOpeners: CertifiedGroundOpener[] = [];
  const certifiedGroundSlots = new Set<number>();
  for (const combo of GROUND_COMBINATIONS) {
    const baseSlot = groundGrappleBaseSlot(combo.atHead, combo.sitting, combo.faceDown);
    const baseAttack = availableAttack(actor.moveset, baseSlot, combatCatalog);
    if (!baseAttack || !certifyGroundAttack(baseAttack)) continue;
    if (!combo.sitting) {
      const specialSlot = groundGrappleSpecialSlot(combo.atHead, combo.faceDown);
      if (actor.moveset.capabilities.has(specialSlot)) {
        const specialAttack = availableAttack(actor.moveset, specialSlot, combatCatalog);
        if (specialAttack && !certifyGroundAttack(specialAttack)) continue;
      }
    }
    certifiedGroundSlots.add(baseSlot);
    groundOpeners.push(Object.freeze({ ...combo, slot: baseSlot }));
  }

  const slotCache = new Map<number, boolean>();
  const slotCertified = (slot: number): boolean => {
    const cached = slotCache.get(slot);
    if (cached !== undefined) return cached;
    let ok = false;
    if (SOLO_STRIKE_CERT_SLOTS.has(slot)) ok = certifySoloStrike(slot);
    else if (certifiedGroundSlots.has(slot)) ok = true;
    else ok = certifyLockupSlot(slot);
    slotCache.set(slot, ok);
    return ok;
  };

  const hasTaunt = (slot: number, requireLoaded: boolean): boolean => {
    const move = availableAttack(actor.moveset, slot, combatCatalog);
    if (!move || clipGap(move.master.actorFile)) return false;
    return !requireLoaded || hasLoaded(move.master.actorFile);
  };

  const lockupRollOk = (() => {
    const actorIsGiant = actor.profile.weightClass === GIANT_WEIGHT_CLASS;
    const immediateSlots = actorIsGiant ? [162, 148, 152] : [84, 85, 148, 152];
    return immediateSlots.every(slot => {
      if (!actor.moveset.capabilities.has(slot)) return true;
      const move = availableAttack(actor.moveset, slot, combatCatalog);
      if (!move) return true;
      return peerList.every(opponent => {
        const attacking = chainSide(actor.moveset, actor.profile);
        const defending = chainSide(opponent.moveset, opponent.profile);
        const clips = frontGrappleClips(actor.moveset, move, combatCatalog, "lock-up reversal", {
          actor: attacking, receiver: defending,
        });
        return !("gap" in clips) && validatePairedEnding(actor.moveset, attacking, defending, move, new Set()) &&
          !clips.selectableChain;
      });
    });
  })();

  const runningStrike = [192, 196, 200].every(slot => !actor.moveset.capabilities.has(slot) || certifySoloStrike(slot))
    && certifySoloStrike(192);
  const evadeRMove = actor.moveset.capabilities.has(208) ? availableAttack(actor.moveset, 208, combatCatalog) : null;
  const evadeR = Boolean(evadeRMove && !clipGap(evadeRMove.master.actorFile) && hasLoaded(evadeRMove.master.actorFile));
  const evadeL = allLoaded([11850, 11851]);

  const perchTauntOk = FLYING_SLOTS.some(slot => Boolean(availableAttack(actor.moveset, slot, combatCatalog)))
    && hasTaunt(233, false)
    && allLoaded([12084, 12085, 12086, 12087, 12089, 12090, 12092]);

  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D3 / GS-D12.
  const groundStrikeOk = (options.groundStrikeSupported ?? true)
    && allLoaded(groundReactionFiles)
    && groundStrikeSlots.every(slot => certifySoloStrike(slot));

  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D4. Certify all 8 fixed ground reversal odd slots (237-251) + 12157 rise.
  const GROUND_REVERSAL_SLOTS = [237, 239, 241, 243, 245, 247, 249, 251] as const;
  const groundRollOk = (options.groundReversalSupported ?? true)
    && hasLoaded(12157)
    && GROUND_REVERSAL_SLOTS.every(slot => {
      const attack = availableAttack(actor.moveset, slot, combatCatalog);
      return Boolean(attack && certifyGroundAttack(attack));
    });

  // VPG design: CPU-BATCH34-OPTIN-SPEC CPU-D5 / CPU-D6 / CPU-D7.
  const pickUpOk = (options.pickUpSupported ?? options.directed)
    && allLoaded(PICK_UP_FILES)
    && allLoaded([PICK_UP_BACK_HOLD_LOOP.actor, PICK_UP_BACK_HOLD_LOOP.receiver]);
  const runHurdleOk = (options.stepOverSupported ?? options.directed) && hasLoaded(RUN_HURDLE_FILE);
  const stepOverOk = (options.standingStepOverSupported ?? false) && hasLoaded(STEP_OVER_FILE);
  const matRollOk = (options.matRollSupported ?? false)
    && allLoaded([12135, 12136, 12137, 12139, 12140, 12204, 12229]);

  const key = [
    actor.profile.id,
    peerList.map(p => p.profile.id).join(","),
    options.directed ? "dir" : "undir",
    options.pinSupported ? "pin" : "nopin",
    pinHoldRelease ? "pinhold" : "nopinhold",
    options.submissionCrawlSupported ? "crawl" : "nocrawl",
  ].join("|");

  return buildCapabilityCertificate({
    key,
    capabilities: actor.moveset.capabilities,
    slotCertified,
    strikes: STRIKE_DESCRIPTORS,
    runningStrike,
    runningGrapple: { front: certifyRunningGrapple(104), back: certifyRunningGrapple(105) },
    runningEvade: { r: evadeR, l: evadeL },
    grabs: {
      front: allLoaded([11892, 11893, 11905, 11906]),
      back: allLoaded([11892, 11893, 11909, 11910]),
      corner: allLoaded([11892, 11893, 11913, 11914]),
      backCorner: allLoaded([11892, 11893, 11917, 11918]),
      apron: allLoaded([11892, 11893, 11902, 11903, 11921, 11922, 11925, 11926]),
    },
    lockupRelease: {
      front: allLoaded([11905, 11906, 11907, 11908]),
      back: allLoaded([11909, 11910, 11911, 11912]),
      corner: allLoaded([11913, 11914, 12519]),
      backCorner: allLoaded([11917, 11918, 11919, 11920]),
      apron: allLoaded([11921, 11922, 11923, 11924, 11925, 11926, 11927, 11928, 12559]),
    },
    frontWhip: allLoaded([11981, 11982, 11983, 11984, 11953, 11954]),
    cornerWhip: allLoaded([11991, 11992, 11993, 11994, 11983, 11984, 11953, 11954]),
    requiresCornerAnchor: slot => {
      const move = availableAttack(actor.moveset, slot, combatCatalog);
      return Boolean(move && elevatedCornerStart(move.master.actorFile, move.record.flags));
    },
    groundOpeners,
    groundStrike: groundStrikeOk,
    pickUp: pickUpOk,
    runHurdle: runHurdleOk,
    stepOver: stepOverOk,
    matRoll: matRollOk,
    rollover: allLoaded([12358, 12359, 12360, 12361, 12362, 12363, 12364, 12365, 12366, 12367, 12368, 12369, 12370, 12371, 12372, 12373]),
    taunts: {
      standing: hasTaunt(227, true) && hasTaunt(230, true),
      corner: hasTaunt(232, true),
      apron: hasTaunt(234, false),
      perch: perchTauntOk,
    },
    transits: {
      leaveRing: allLoaded([12109, 12110, 12111, 12128]),
      enterRing: allLoaded([12119, 12120, 12121, 12122]),
      slideIn: allLoaded([11853]),
    },
    defense: {
      guard: allLoaded([11863, 11864, 11865, 11866, 11867, 11868, 11870, 11871, 11872, 11873, 11874, 11875]),
      grappleBlock: allLoaded([11878, 11858, 11859]) && Boolean(clipDefinition(11859).placement),
      lockupRoll: lockupRollOk,
      groundRoll: groundRollOk,
      dazedRoll: Boolean(options.dazedCounterSupported),
    },
    mash: {
      stun: true,
      pin: true,
      pinHold: pinHoldRelease,
      submissionNoCrawl: true,
      submissionCrawlSupported: options.submissionCrawlSupported,
    },
  });
}
