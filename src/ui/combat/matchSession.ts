import type { AudioLease } from "@/audio/menuAudio";
import { combatCatalog } from "@/data/combat/catalog";
import type { DeviceSnapshot, InputRouterApi, MatchInputSession, MenuListener, WrestlerWriter } from "@/game/InputRouter";
import { formatClock } from "@/game/combat/director/rules";
import type {
  DirectorHalt, DirectorPublication, DirectorSnapshot, MatchResult as DirectorResult, MatchRules, MatchStartOptions,
} from "@/game/combat/director/types";
import { FixedTick } from "@/game/combat/fixedTick";
import type { SpiritMode } from "@/game/combat/spirit";
import type { StrengthSnapshot } from "@/game/combat/testOfStrength";
import type { Wrestler } from "@/game/combat/Wrestler";
import type { RingGeometry } from "@/game/combat/geometry";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import {
  createSinglesMatch, type DirectedMatchConfig, type MatchRun, type PreparedMatch, type SinglesMatchRun,
  type SinglesMatchWriter, type SinglesParticipants, type SinglesPlayerSlot, type SinglesWriterLayout,
} from "./matchBootstrap";
import { participantLabel } from "./matchDevSnapshots";
import { createWinnerPresentation, type MatchWinnerPresentation, type WinnerPoseOverride } from "./matchWinnerPresentation";
import type { CombatEffect, CombatGap } from "./strikePreview";

export type { MatchCameraMode, SinglesMatchWriter, SinglesParticipants, SinglesPlayerSlot, SinglesWriterLayout };
export type MatchScreen = "loading" | "error" | "running" | "paused" | "result" | "gap";
export type MatchAudioSwitch = "sfx" | "bgm";
export const SINGLES_MATCH_START: MatchStartOptions = Object.freeze({ preBellUpdates: 30, winnerTaunt: true });

export interface HudParticipantSnapshot {
  readonly index: number;
  readonly name: string;
  readonly writer?: SinglesMatchWriter["kind"];
  readonly controllerSlot?: number;
  readonly health?: number;
  readonly attitude: Readonly<{ spirit: number; mode: SpiritMode }>;
  readonly testOfStrength?: StrengthSnapshot;
}

export interface HudDirectorSnapshot {
  readonly phase: DirectorSnapshot["phase"];
  readonly clock: string;
  readonly referee: Pick<DirectorSnapshot["referee"], "count">;
  readonly countOut: Pick<DirectorSnapshot["countOut"], "enabled" | "count" | "limit" | "outside">;
}

export interface MatchDirectorView extends HudDirectorSnapshot {
  readonly preBellCompleted: number;
  readonly elapsedActiveTicks: number;
  readonly remainingActiveTicks: number | null;
}

export interface MatchResult extends Omit<DirectorResult, "winner" | "loser"> {
  readonly winner: number | null;
  readonly winnerName: string | null;
  readonly loser: number | null;
  readonly loserName: string | null;
  readonly clock: string;
}

export interface MatchResultCommitEvent {
  /** Also the idempotency key for an external observer. */
  readonly runId: string;
  readonly result: DirectorResult;
  readonly seed: bigint;
  readonly participantIds: readonly [string, string];
  readonly arenaKey: string;
  readonly rules: MatchRules;
  readonly originSaveId: string | null;
}

export interface MatchRecovery {
  readonly kind: "unavailable" | "interrupted";
  readonly title: "Match unavailable" | "Match interrupted";
  readonly message: string;
  readonly canRematch: boolean;
}

export interface MatchSessionDiagnostic {
  readonly kind: "startup" | "clip" | "update" | "gap" | "render" | "presentation" | "observer" | "teardown";
  readonly cause: unknown;
  readonly tick: number | null;
  readonly generation: number;
  readonly runId: string | null;
  readonly seed: bigint | null;
}

export interface MatchSessionSnapshot {
  readonly screen: MatchScreen;
  readonly participants: readonly HudParticipantSnapshot[];
  readonly director: MatchDirectorView | null;
  readonly result: MatchResult | null;
  readonly recovery: MatchRecovery | null;
  readonly disconnectedSlots: readonly SinglesPlayerSlot[];
  readonly loadingMove: boolean;
  readonly clock: string;
  readonly runId: string | null;
  readonly seed: bigint | null;
  readonly winnerPresentationActive: boolean;
  readonly presentation: Readonly<{ camera: MatchCameraMode; sfx: boolean; bgm: boolean }>;
}

export interface MatchSessionPresentation {
  /** The session renders the initial committed pose before publishing the running screen. */
  render(run: MatchRun, alpha: number, poseOverrides?: ReadonlyMap<number, WinnerPoseOverride>): void;
  setCamera?(mode: MatchCameraMode): void;
  /** Dispose the scene before releasing any assets it still holds. */
  dispose(): void;
}

export interface MatchSessionAssets {
  readonly prepared: PreparedMatch;
  readonly participants: SinglesParticipants;
  readonly arenaKey: string;
  readonly geometry?: RingGeometry;
  readonly originSaveId?: string | null;
  readonly presentation?: MatchSessionPresentation;
}

export interface MatchSessionServices {
  readonly router: Pick<InputRouterApi, "beginMatch" | "subscribeDevices">;
  readonly audio: Pick<AudioLease, "setSfxEnabled" | "setBgmEnabled" | "playImpact" | "playDirectorCue"
    | "clearImpacts" | "clearMatchCues" | "release">;
  /**
   * Revalidate the arena each attempt. Use the signal for startup and later clip reads.
   * The loader owns partial resources until it returns the prepared assets.
   */
  readonly load: (signal: AbortSignal) => Promise<MatchSessionAssets>;
  readonly changed?: (snapshot: MatchSessionSnapshot) => void;
  readonly menuInput?: MenuListener;
  readonly onDiagnostic?: (diagnostic: MatchSessionDiagnostic) => void;
}

export interface MatchSessionOptions {
  readonly writers: SinglesWriterLayout;
  readonly rules?: DirectedMatchConfig["rules"];
  readonly start?: DirectedMatchConfig["start"];
  readonly seedSource?: () => bigint;
  readonly runIdSource?: () => string;
  readonly onCommitResult?: (payload: MatchResultCommitEvent) => void;
  readonly loadTimeoutMs?: number;
}

/** Use when the arena selection must be repaired in Setup before any new attempt. */
export class MatchSelectionChangedError extends Error {}

export function randomMatchSeed(
  fill: (words: Uint32Array) => void = words => { globalThis.crypto.getRandomValues(words); },
): bigint {
  const words = new Uint32Array(2);
  fill(words);
  return (BigInt(words[0]) << 32n) | BigInt(words[1]);
}

export function projectMatchResult(result: DirectorResult, wrestlers: readonly Wrestler[]): MatchResult {
  const name = (index: number | null) => {
    const profile = index === null ? null : wrestlers[index]?.profile;
    return profile ? participantLabel(profile) : null;
  };
  return Object.freeze({ ...result, winnerName: name(result.winner), loserName: name(result.loser),
    clock: formatClock(result.elapsedActiveTicks) });
}

/** A host clock with a fresh time origin after any suspension. */
export class MatchFrameClock {
  private readonly tick: FixedTick;
  private previous: number | null = null;
  private stepped = false;

  constructor(step: () => void) {
    this.tick = new FixedTick(() => {
      this.stepped = true;
      step();
    });
  }

  advance(time: number): void {
    const elapsed = this.previous === null ? 0 : time - this.previous;
    this.previous = time;
    this.tick.advance(elapsed);
  }

  get alpha(): number { return this.tick.alpha; }
  get hasStepped(): boolean { return this.stepped; }

  reset(): void {
    this.previous = null;
    this.stepped = false;
    this.tick.reset();
  }
}

interface MatchUpdateInput {
  rearm(): void;
  setUpdating(updating: boolean): void;
  prepareUpdate(run: MatchRun): unknown;
}

type MatchUpdate =
  | { readonly kind: "error"; readonly tick: number; readonly cause: unknown; readonly publication: DirectorPublication | null }
  | { readonly kind: "completed"; readonly tick: number; readonly effects: readonly CombatEffect[];
    readonly publication: DirectorPublication | null; readonly gap: CombatGap | null };

/** Capture the simulation's synchronous effects through the Director commit boundary. */
export class MatchUpdateBuffer {
  private effects: CombatEffect[] | undefined;
  readonly collect = (effect: CombatEffect): void => { this.effects?.push(effect); };

  step(run: MatchRun, input: MatchUpdateInput, rearmImmediate = false): MatchUpdate {
    const { match, runtime, director } = run;
    const tick = match.tick;
    const effects: CombatEffect[] = [];
    try {
      if (director?.willRingBell() || (rearmImmediate && tick === 0 && director?.phase === "active")) input.rearm();
      this.effects = effects;
      input.setUpdating(true);
      try {
        input.prepareUpdate(run);
        match.update();
      } finally {
        input.setUpdating(false);
        this.effects = undefined;
      }
      return { kind: "completed", tick, effects, publication: director?.commit() ?? null, gap: runtime.namedGap() };
    } catch (cause) {
      this.effects = undefined;
      return { kind: "error", tick, cause, publication: director?.fail(cause) ?? null };
    }
  }
}

export function playMatchImpact(audio: Pick<AudioLease, "playImpact">, effect: CombatEffect): void {
  audio.playImpact(effect.kind === "block" ? "block" : effect.kind === "wrench" ? "wrench" : "hit");
}

export function startWinnerPresentation(run: MatchRun, prepared: PreparedMatch): MatchWinnerPresentation | null {
  const winner = run.director?.winnerPresentation();
  if (winner == null) return null;
  const presentation = createWinnerPresentation(run.match.wrestlers[winner], prepared.clips, combatCatalog);
  if (!presentation) run.director?.settle();
  return presentation;
}

function readDirector(snapshot: DirectorSnapshot): MatchDirectorView {
  const { phase, clock, preBellCompleted, elapsedActiveTicks, remainingActiveTicks, referee, countOut } = snapshot;
  const { enabled, count, limit, outside } = countOut;
  return Object.freeze({ phase, clock, preBellCompleted, elapsedActiveTicks, remainingActiveTicks,
    referee: Object.freeze({ count: referee.count }), countOut: Object.freeze({ enabled, count, limit, outside }) });
}

function readParticipants(run: MatchRun, writers: SinglesWriterLayout): readonly HudParticipantSnapshot[] {
  return Object.freeze(run.match.wrestlers.map(w => {
    const { spirit, mode } = run.runtime.spirit.snapshot(w);
    const { health } = run.runtime.condition.snapshot(w);
    const writer = writers[w.index];
    const testOfStrength = run.runtime.testOfStrength.snapshot(w);
    return Object.freeze({
      index: w.index,
      name: participantLabel(w.profile!),
      writer: writer.kind,
      ...(writer.kind === "human" ? { controllerSlot: writer.slot } : {}),
      health,
      ...(testOfStrength ? { testOfStrength } : {}),
      attitude: Object.freeze({ spirit, mode }),
    });
  }));
}

function routeWriter(writer: SinglesMatchWriter): WrestlerWriter {
  return writer.kind === "human" ? writer : { kind: "idle" };
}

async function waitForLoad<T>(load: Promise<T>, signal: AbortSignal, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort!: () => void;
  const stop = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    timer = setTimeout(() => reject(new Error("Match asset load timed out")), timeoutMs);
  });
  try {
    return await Promise.race([load, stop]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

interface Attempt {
  readonly generation: number;
  readonly abort: AbortController;
  runId: string | null;
  seed: bigint | null;
  assets?: MatchSessionAssets;
  run?: SinglesMatchRun;
  commitObserved: boolean;
}

const DEFAULT_LOAD_TIMEOUT_MS = 30_000;

/** Presentation-independent host. The caller supplies RAF timestamps and renders the committed pose. */
export class MatchSession {
  private readonly route: MatchInputSession;
  private readonly writers: SinglesWriterLayout;
  private readonly requiredSlots: readonly SinglesPlayerSlot[];
  private readonly unsubscribe: () => void;
  private readonly updates = new MatchFrameClock(() => this.update());
  private readonly ending = new MatchFrameClock(() => this.stepWinner());
  private readonly buffer = new MatchUpdateBuffer();
  private attempt?: Attempt;
  private disposed = false;
  private foreground = true;
  private generation = 0;
  private screen: MatchScreen = "loading";
  private runId: string | null = null;
  private seed: bigint | null = null;
  private disconnectedSlots: readonly SinglesPlayerSlot[] = Object.freeze([]);
  private participants: readonly HudParticipantSnapshot[] = Object.freeze([]);
  private director: MatchDirectorView | null = null;
  private result: MatchResult | null = null;
  private recovery: MatchRecovery | null = null;
  private waiting = false;
  private winner: MatchWinnerPresentation | null = null;
  private renderAlpha = 1;
  private renderPending = false;
  private presentation: MatchSessionSnapshot["presentation"] = Object.freeze({ camera: "default", sfx: true, bgm: true });

  constructor(private readonly services: MatchSessionServices, private readonly options: MatchSessionOptions) {
    const [first, second] = options.writers;
    this.writers = Object.freeze([Object.freeze({ ...first }), Object.freeze({ ...second })]);
    this.requiredSlots = this.writers.flatMap(writer => writer.kind === "human" ? [writer.slot] : []).sort();
    this.route = services.router.beginMatch([routeWriter(first), routeWriter(second)], this.onMenuInput);
    this.route.setPhase("paused");
    this.unsubscribe = services.router.subscribeDevices(this.onDevices);
  }

  snapshot(): MatchSessionSnapshot {
    return Object.freeze({
      screen: this.screen, participants: this.participants, director: this.director, result: this.result,
      recovery: this.recovery, disconnectedSlots: this.disconnectedSlots, loadingMove: this.waiting,
      clock: this.director?.clock ?? "00:00", runId: this.runId, seed: this.seed,
      winnerPresentationActive: Boolean(this.winner && !this.winner.done), presentation: this.presentation,
    });
  }

  async launch(): Promise<void> {
    if (this.disposed || this.recovery?.canRematch === false) return;
    const generation = ++this.generation;
    this.retire();
    const attempt: Attempt = { generation, abort: new AbortController(), runId: null, seed: null, commitObserved: false };
    this.attempt = attempt;
    this.screen = "loading";
    this.participants = Object.freeze([]);
    this.director = null;
    this.result = null;
    this.recovery = null;
    this.runId = this.seed = null;
    const { signal } = attempt.abort;
    try {
      this.runId = attempt.runId = (this.options.runIdSource ?? (() => globalThis.crypto.randomUUID()))();
      this.seed = attempt.seed = (this.options.seedSource ?? randomMatchSeed)();
      this.changed();
      const pending = Promise.resolve().then(() => {
        signal.throwIfAborted();
        return this.services.load(signal);
      }).then(assets => {
        if (!this.isCurrent(attempt)) {
          this.disposePresentation(assets, attempt);
          signal.throwIfAborted();
        }
        attempt.assets = assets;
        return assets;
      });
      const assets = await waitForLoad(pending, signal, this.loadTimeoutMs);
      if (!this.isCurrent(attempt)) return;
      const run = createSinglesMatch(assets.prepared, assets.participants, this.writers, attempt.seed, {
        router: this.route,
        director: {
          rules: this.options.rules,
          start: {
            preBellUpdates: this.options.start?.preBellUpdates ?? SINGLES_MATCH_START.preBellUpdates,
            winnerTaunt: this.options.start?.winnerTaunt ?? SINGLES_MATCH_START.winnerTaunt,
          },
          generation,
        },
        hooks: { onEffect: effect => { if (this.isCurrent(attempt)) this.buffer.collect(effect); } },
        loadMoveClips: files => this.loadMoveClips(attempt, assets.prepared, files),
        geometry: assets.geometry,
      });
      attempt.run = run;
      this.renderAlpha = 1;
      assets.presentation?.setCamera?.(this.presentation.camera);
      assets.presentation?.render(run, this.renderAlpha);
      if (!this.isCurrent(attempt)) return;
      this.director = readDirector(run.director.snapshot());
      this.participants = readParticipants(run, this.writers);
      this.screen = this.disconnectedSlots.length ? "paused" : "running";
      this.route.setPhase(this.screen);
      this.rearm();
      this.changed();
    } catch (cause) {
      this.fail(attempt, "startup", cause);
    }
  }

  restart(): Promise<void> { return this.launch(); }
  rematch(): Promise<void> { return this.launch(); }

  pause(): boolean {
    if (this.screen !== "running" || this.disposed) return false;
    this.screen = "paused";
    this.freezeInput();
    this.changed();
    return true;
  }

  resume(): boolean {
    if (this.screen !== "paused" || !this.foreground || this.disconnectedSlots.length || this.disposed) return false;
    this.screen = "running";
    this.route.setPhase("running");
    this.rearm();
    this.updates.reset();
    this.changed();
    return true;
  }

  setForeground(foreground: boolean): void {
    if (this.disposed || foreground === this.foreground) return;
    this.foreground = foreground;
    this.updates.reset();
    this.ending.reset();
    this.rearm();
    if (!foreground) this.clearAudio();
  }

  setCamera(camera: MatchCameraMode): void {
    if (this.disposed || camera === this.presentation.camera) return;
    this.presentation = Object.freeze({ ...this.presentation, camera });
    try {
      this.attempt?.assets?.presentation?.setCamera?.(camera);
      this.renderPending = true;
      this.changed();
    } catch (cause) {
      this.interrupt(cause);
    }
  }

  setAudioSwitch(key: MatchAudioSwitch, enabled: boolean): void {
    if (this.disposed || this.presentation[key] === enabled) return;
    if (key === "sfx") this.services.audio.setSfxEnabled(enabled);
    else this.services.audio.setBgmEnabled(enabled);
    this.presentation = Object.freeze({ ...this.presentation, [key]: enabled });
    this.changed();
  }

  /** Report a failure such as a lost renderer context from the current attempt. */
  interrupt(cause: unknown): void {
    if (this.attempt) this.fail(this.attempt, this.screen === "loading" ? "startup" : "render", cause);
  }

  frame(time: number): void {
    const attempt = this.attempt;
    const run = attempt?.run;
    if (!attempt || !run || !this.foreground) return;
    if (this.screen === "running") {
      if (this.waiting && !run.runtime.loadingMove) {
        this.waiting = false;
        // Discard device edges accumulated during the load, then consume the accepted combat choice.
        this.route.rearmControls();
        for (const wrestler of run.match.wrestlers) wrestler.resetInput();
        this.updates.reset();
        this.changed();
      }
      if (!this.waiting && this.isCurrent(attempt) && this.screen === "running") {
        this.updates.advance(time);
        if (this.screen === "running" && this.isCurrent(attempt) && this.updates.hasStepped
          && this.renderAlpha !== this.updates.alpha) {
          this.renderAlpha = this.updates.alpha;
          this.renderPending = true;
        }
      }
    } else if (this.screen === "result" && this.winner && !this.winner.done) {
      this.ending.advance(time);
      this.renderPending = true;
    }
    if (!this.renderPending || !this.isCurrent(attempt)) return;
    this.renderPending = false;
    try {
      attempt.assets?.presentation?.render(run, this.renderAlpha, this.winner?.overrideMap(this.ending.alpha));
    } catch (cause) {
      this.fail(attempt, "render", cause);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generation++;
    this.unsubscribe();
    this.retire();
    this.route.dispose();
    this.services.audio.release();
  }

  private get loadTimeoutMs(): number { return this.options.loadTimeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS; }

  private readonly onMenuInput: MenuListener = routed => {
    if (this.disposed) return false;
    if (routed.input === "start" && this.screen === "running") return this.pause();
    if (routed.input === "start" && this.screen === "paused") {
      this.resume();
      return true;
    }
    return this.services.menuInput?.(routed) ?? false;
  };

  private readonly onDevices = ({ slots }: DeviceSnapshot): void => {
    const disconnected = this.requiredSlots.filter(slot => slots[slot].state !== "connected");
    if (disconnected.length === this.disconnectedSlots.length
      && disconnected.every((slot, index) => slot === this.disconnectedSlots[index])) return;
    this.disconnectedSlots = Object.freeze(disconnected);
    if (this.screen === "running" && disconnected.length) this.pause();
    else if (this.attempt) this.changed();
  };

  private isCurrent(attempt: Attempt): boolean {
    return this.attempt === attempt && !this.disposed && !attempt.abort.signal.aborted;
  }

  private changed(): void { this.services.changed?.(this.snapshot()); }

  private rearm(): void {
    this.route.reset();
    this.attempt?.run?.input.invalidate();
  }

  private clearAudio(): void {
    this.services.audio.clearImpacts();
    this.services.audio.clearMatchCues?.();
  }

  private freezeInput(): void {
    this.updates.reset();
    this.route.setPhase("paused");
    this.rearm();
    for (const wrestler of this.attempt?.run?.match.wrestlers ?? []) wrestler.resetInput();
    this.clearAudio();
  }

  private retire(): void {
    const attempt = this.attempt;
    this.attempt = undefined;
    attempt?.abort.abort();
    attempt?.run?.runtime.discardLoads();
    this.waiting = false;
    this.winner = null;
    this.ending.reset();
    this.renderPending = false;
    this.freezeInput();
    if (attempt?.assets) this.disposePresentation(attempt.assets, attempt);
  }

  private disposePresentation(assets: MatchSessionAssets, attempt: Attempt): void {
    try {
      assets.presentation?.dispose();
    } catch (cause) {
      this.diagnose(attempt, "teardown", cause);
    }
  }

  private diagnose(attempt: Attempt, kind: MatchSessionDiagnostic["kind"], cause: unknown, tick?: number): void {
    try {
      this.services.onDiagnostic?.(Object.freeze({
        kind, cause, tick: tick ?? attempt.run?.match.tick ?? null, generation: attempt.generation,
        runId: attempt.runId, seed: attempt.seed,
      }));
    } catch {
      // Diagnostic reporting is independent from player-facing recovery.
    }
  }

  private fail(attempt: Attempt, kind: MatchSessionDiagnostic["kind"], cause: unknown, tick?: number): void {
    if (!this.isCurrent(attempt)) return;
    const startup = kind === "startup";
    this.screen = startup ? "error" : "gap";
    this.recovery = Object.freeze({
      kind: startup ? "unavailable" : "interrupted",
      title: startup ? "Match unavailable" : "Match interrupted",
      message: cause instanceof MatchSelectionChangedError ? "Choose an available arena in Match Setup."
        : startup ? "The match could not be loaded." : "The match could not continue.",
      canRematch: !(cause instanceof MatchSelectionChangedError),
    });
    this.retire();
    this.diagnose(attempt, kind, cause, tick);
    this.changed();
  }

  private async loadMoveClips(attempt: Attempt, prepared: PreparedMatch, files: readonly number[]): Promise<void> {
    const { signal } = attempt.abort;
    try {
      signal.throwIfAborted();
      await waitForLoad(prepared.clips.load(files), signal, this.loadTimeoutMs);
    } catch (cause) {
      // Even a synchronously thrown loader must let the in-flight update close its batch first.
      await Promise.resolve();
      if (this.screen !== "result") this.fail(attempt, "clip", { files, cause });
      throw cause;
    }
  }

  private update(): void {
    const attempt = this.attempt;
    const run = attempt?.run;
    if (!attempt || !run || this.screen !== "running" || this.waiting || !this.foreground) return;
    const update = this.buffer.step(run, { ...run.input, rearm: () => this.rearm() }, true);
    if (!this.isCurrent(attempt)) return;
    if (update.publication) this.director = readDirector(update.publication.snapshot);
    if (update.kind === "error") {
      this.fail(attempt, "update", update.cause, update.tick);
      return;
    }
    const halt: DirectorHalt | null | undefined = update.publication?.snapshot.halt;
    if (update.gap || halt) {
      this.fail(attempt, "gap", update.gap ?? halt, update.tick);
      return;
    }
    this.participants = readParticipants(run, this.writers);
    this.renderPending = true;
    const result = update.publication?.snapshot.result;
    if (result) {
      this.result = projectMatchResult(result, run.match.wrestlers);
      this.screen = "result";
      run.runtime.discardLoads();
      this.waiting = false;
      this.renderAlpha = 1;
      this.freezeInput();
      this.observeResult(attempt, result);
      if (!this.isCurrent(attempt)) return;
      try {
        this.winner = startWinnerPresentation(run, attempt.assets!.prepared);
      } catch (cause) {
        run.director.settle();
        this.diagnose(attempt, "presentation", cause);
      }
      this.director = readDirector(run.director.snapshot());
    } else if (run.runtime.loadingMove) {
      this.waiting = true;
      this.updates.reset();
      this.renderAlpha = 1;
    }

    if (this.foreground && (this.screen === "running" || this.screen === "result")) {
      for (const cue of update.publication?.cues ?? []) this.services.audio.playDirectorCue?.(cue);
      for (const effect of update.effects) playMatchImpact(this.services.audio, effect);
    }
    if (this.waiting) this.clearAudio();
    this.changed();
  }

  private stepWinner(): void {
    const attempt = this.attempt;
    if (!attempt?.run || !this.winner || this.winner.done) return;
    try {
      if (!this.winner.step()) return;
    } catch (cause) {
      this.winner = null;
      this.diagnose(attempt, "presentation", cause);
    }
    if (!this.isCurrent(attempt)) return;
    attempt.run.director.settle();
    this.director = readDirector(attempt.run.director.snapshot());
    this.ending.reset();
    this.changed();
  }

  private observeResult(attempt: Attempt, result: DirectorResult): void {
    const observe = this.options.onCommitResult;
    if (!observe || attempt.commitObserved || !attempt.assets || !attempt.run) return;
    attempt.commitObserved = true;
    const { participants, arenaKey, originSaveId = null } = attempt.assets;
    const payload: MatchResultCommitEvent = Object.freeze({
      runId: attempt.runId!, seed: attempt.seed!, result, arenaKey, originSaveId, rules: attempt.run.director.rules,
      participantIds: Object.freeze([participants[0].profile.id, participants[1].profile.id] as const),
    });
    try {
      void Promise.resolve(observe(payload)).catch(cause => this.diagnose(attempt, "observer", cause, result.tick));
    } catch (cause) {
      this.diagnose(attempt, "observer", cause, result.tick);
    }
  }
}
