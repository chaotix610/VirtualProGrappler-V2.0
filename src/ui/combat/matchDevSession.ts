import type { AudioLease } from "@/audio/menuAudio";
import { combatCatalog } from "@/data/combat/catalog";
import type { MatchDevFixture } from "@/data/combat/matchDevFixture";
import type { InputRouterApi, RoutedMenuInput, WrestlerIndex } from "@/game/InputRouter";
import { CpuController } from "@/game/combat/cpu/controller";
import { PerceptionAdapter, type RuntimePerceptionPorts } from "@/game/combat/cpu/perception";
import type { CapabilityCertificate, CpuDifficulty } from "@/game/combat/cpu/types";
import type { EffectiveWriter } from "@/game/combat/cpu/writers";
import { formatClock, refereeCountForOrdinal } from "@/game/combat/director/rules";
import type { DirectorCue, DirectorSnapshot, MatchResult as DirectorMatchResult } from "@/game/combat/director/types";
import { FixedTick } from "@/game/combat/fixedTick";
import { EMPTY_PAD, type PadSnapshot } from "@/game/combat/input/inputWords";
import type { NavigationGeometry } from "@/game/combat/locomotion";
import type { Match } from "@/game/combat/Match";
import type { RefereeCount } from "@/game/combat/matRules";
import type { Wrestler } from "@/game/combat/Wrestler";
import type { MatchArenaOverlays, MatchPoseOverride } from "@/renderer/MatchArenaScene";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import {
  buildHostCapabilityCertificate, createRuntimePerceptionPorts,
  type createMatch, type DirectedMatchConfig, type MatchRun, type PreparedMatch,
} from "./matchBootstrap";
import { MatchDevInput } from "./matchDevInput";
import {
  participantLabel, readGameplay, type GameplaySnapshot, type MatchDiagnostic, type MatchEffect, type OutputPanel,
} from "./matchDevSnapshots";
import { createWinnerPresentation, type MatchWinnerPresentation } from "./matchWinnerPresentation";
import type { CombatEffect } from "./strikePreview";

export type MatchScreen = "loading" | "error" | "running" | "paused" | "result" | "gap";
export type PauseDeck = "main" | "opponent" | "outputs" | "camera";

/** M10-08 CPU enablement gate flag; enabled after the full M10-08 gate passed. */
export const MATCH_DEV_CPU_ENABLED = true;

interface Presentation {
  readonly sfx: boolean;
  readonly bgm: boolean;
  readonly hud: boolean;
  readonly outputs: readonly OutputPanel[];
  readonly camera: MatchCameraMode;
  readonly orbit: boolean;
  readonly overlays: Readonly<MatchArenaOverlays>;
}

function launchPresentation(): Presentation {
  return Object.freeze({
    sfx: true, bgm: true, hud: true, outputs: Object.freeze([]), camera: "default", orbit: false,
    overlays: Object.freeze({ skeleton: false, hitBounds: false, focus: false, floorWalls: false }),
  });
}

export interface MatchResult {
  readonly kind: DirectorMatchResult["kind"];
  readonly winner: number | null;
  readonly winnerName: string | null;
  readonly loser: number | null;
  readonly loserName: string | null;
  readonly drawReason: DirectorMatchResult["drawReason"];
  readonly tick: number;
  readonly elapsedActiveTicks: number;
  readonly clock: string;
}

export interface MatchDevServices {
  readonly router: InputRouterApi;
  readonly audio: AudioLease;
  readonly changed: () => void;
  readonly menuInput: (input: RoutedMenuInput) => boolean;
  readonly render: (run: MatchRun, alpha: number, poseOverrides?: ReadonlyMap<number, MatchPoseOverride>) => void;
}

export interface MatchDevSessionOptions {
  readonly rules?: DirectedMatchConfig["rules"];
  readonly start?: DirectedMatchConfig["start"];
  /** Override the M10-08 enablement flag (for pre-gate and post-gate tests). */
  readonly cpuEnabled?: boolean;
}

type LoadOutcome = { fixture: MatchDevFixture; prepared: PreparedMatch; createRun: typeof createMatch } | { error: string };

const EFFECT_LOG_LIMIT = 120;
const CUE_LOG_LIMIT = 120;

/** Compatibility export delegating to the pure official pin cadence mapping (MATCH-DIRECTOR-SPEC §6). */
export const developmentRefereeCount = (ordinal: number): RefereeCount => refereeCountForOrdinal(ordinal);

function projectResult(result: DirectorMatchResult, wrestlers: readonly Wrestler[]): MatchResult {
  const winnerProfile = result.winner === null ? null : wrestlers[result.winner]?.profile ?? null;
  const loserProfile = result.loser === null ? null : wrestlers[result.loser]?.profile ?? null;
  return Object.freeze({
    kind: result.kind,
    winner: result.winner,
    winnerName: winnerProfile ? participantLabel(winnerProfile) : null,
    loser: result.loser,
    loserName: loserProfile ? participantLabel(loserProfile) : null,
    drawReason: result.drawReason,
    tick: result.tick,
    elapsedActiveTicks: result.elapsedActiveTicks,
    clock: formatClock(result.elapsedActiveTicks),
  });
}

export interface HostCpuDiagnostic {
  readonly writer: "idle" | "human" | "cpu";
  readonly preset: CpuDifficulty | null;
  readonly gesture: string | null;
  readonly decisionTick: number | null;
  readonly withheld: string | null;
  readonly lastPad: PadSnapshot;
}

function idleCpuDiagnostic(writer: "idle" | "human"): HostCpuDiagnostic {
  return Object.freeze({
    writer,
    preset: null,
    gesture: null,
    decisionTick: null,
    withheld: null,
    lastPad: EMPTY_PAD,
  });
}

export class MatchDevSession {
  private readonly input: MatchDevInput;
  private readonly clock = new FixedTick(() => this.update());
  private readonly presentationClock = new FixedTick(() => this.stepWinnerPresentation());
  private readonly options: MatchDevSessionOptions;
  private readonly cpuEnabled: boolean;
  private run?: MatchRun;
  private assets?: Extract<LoadOutcome, { prepared: PreparedMatch }>;
  private loadOutcome?: LoadOutcome;
  private batch: { effects: CombatEffect[] } | null = null;
  private cpuController: CpuController | null = null;
  private cpuPerception: PerceptionAdapter | null = null;
  private cpuPorts: RuntimePerceptionPorts | null = null;
  private cpuCertificate: CapabilityCertificate | null = null;
  private cpuGeometry: NavigationGeometry | null = null;
  private winnerPresentation: MatchWinnerPresentation | null = null;
  private presentationPreviousTime: number | null = null;
  private sequence = 0;
  private generation = 0;
  private disposed = false;
  private previousTime: number | null = null;
  private renderAlpha = 1;
  private needsFirstUpdate = true;
  private renderPending = false;
  private renderBlocked = false;
  private foreground = true;
  private waiting = false;
  private screen: MatchScreen = "loading";
  private deck: PauseDeck = "main";
  private confirmingExit = false;
  private presentation = launchPresentation();
  private gameplay: GameplaySnapshot | null = null;
  private director: DirectorSnapshot | null = null;
  private directorCues: readonly DirectorCue[] = Object.freeze([]);
  private cpuDiagnostic: HostCpuDiagnostic = idleCpuDiagnostic("idle");
  private effects: readonly MatchEffect[] = Object.freeze([]);
  private result: MatchResult | null = null;
  private diagnostic: MatchDiagnostic | null = null;
  private error = "";

  constructor(private readonly services: MatchDevServices, options: MatchDevSessionOptions = {}) {
    this.options = options;
    this.cpuEnabled = options.cpuEnabled ?? MATCH_DEV_CPU_ENABLED;
    this.input = new MatchDevInput(services.router, this.onMappedInput, {
      onCpuTurn: (wrestler, match, difficulty) => this.stepCpu(wrestler, match, difficulty),
      onInvalidate: (index, newlyAcquiredCpu, next) => this.onWriterInvalidated(index, newlyAcquiredCpu, next),
      cpuSupported: index => this.cpuEnabled && index === 1,
    });
  }

  snapshot() {
    return Object.freeze({
      screen: this.screen, deck: this.deck, confirmingExit: this.confirmingExit, generation: this.generation,
      presentation: this.presentation, opponent: this.input.opponent, difficulty: this.input.difficulty,
      cpuEnabled: this.cpuEnabled, gameplay: this.gameplay, director: this.director,
      directorCues: this.directorCues, cpu: this.cpuDiagnostic,
      winnerPresentationActive: Boolean(this.winnerPresentation && !this.winnerPresentation.done),
      effects: this.effects, result: this.result, diagnostic: this.diagnostic, error: this.error,
      blockReason: this.confirmingExit ? "Exit confirmation" : this.screen !== "running" ? this.screen
        : !this.foreground ? "Inactive tab" : this.waiting ? "Loading selected animation" : null,
    });
  }

  ready(fixture: MatchDevFixture, prepared: PreparedMatch, createRun: typeof createMatch): void {
    this.finishLoad({ fixture, prepared, createRun });
  }
  fail(reason: string): void { this.finishLoad({ error: reason }); }

  private finishLoad(outcome: LoadOutcome): void {
    if (this.disposed || this.screen !== "loading") return;
    this.loadOutcome = outcome;
    if (!this.confirmingExit) this.applyLoad();
  }

  private applyLoad(): void {
    const outcome = this.loadOutcome;
    if (!outcome) return;
    this.loadOutcome = undefined;
    if ("error" in outcome) {
      this.error = outcome.error;
      this.screen = "error";
      this.changed();
      return;
    }
    this.assets = outcome;
    this.reset();
  }

  reset(): void {
    if (!this.assets || this.disposed || this.confirmingExit) return;
    const { fixture, prepared, createRun } = this.assets;
    const generation = ++this.generation;
    this.run?.runtime.discardLoads();
    this.batch = null;
    this.winnerPresentation = null;
    this.presentationPreviousTime = null;
    this.presentationClock.reset();
    this.sequence = 0;
    this.effects = Object.freeze([]);
    this.directorCues = Object.freeze([]);
    this.result = null;
    this.diagnostic = null;
    this.waiting = false;
    this.renderBlocked = false;
    this.input.resetForNewRun();
    this.services.audio.clearImpacts();
    this.services.audio.clearMatchCues?.();

    const participants = fixture.participants.map(row => ({
      ...row,
      source: this.input.sourceFor(row.index as WrestlerIndex),
      control: this.input.controlFor(row.index as WrestlerIndex),
    }));
    this.run = createRun(
      prepared,
      participants,
      fixture.seed,
      {
        onEffect: effect => {
          if (this.generation === generation) this.batch?.effects.push(effect);
        },
      },
      {
        director: {
          rules: this.options.rules,
          start: this.options.start,
          generation,
        },
      },
    );

    const [p1, p2] = this.run.match.wrestlers;
    const directorRules = this.run.director?.rules;
    this.cpuController = new CpuController({
      wrestlerIndex: 1,
      matchSeed: fixture.seed,
      difficulty: this.input.difficulty,
    });
    this.cpuPerception = new PerceptionAdapter();
    this.cpuPorts = createRuntimePerceptionPorts(this.run.runtime, this.run.director);
    this.cpuCertificate = buildHostCapabilityCertificate(
      { profile: p2.profile!, moveset: p2.moveset! },
      [{ profile: p1.profile!, moveset: p1.moveset! }],
      {
        clips: prepared.clips,
        directed: Boolean(this.run.director),
        pinSupported: directorRules ? directorRules.pinfall : true,
        pinHoldReleaseSupported: Boolean(this.run.director),
        submissionCrawlSupported: true,
      },
    );
    this.cpuGeometry = this.run.runtime.motion.navigationGeometry();
    this.cpuDiagnostic = idleCpuDiagnostic("idle");

    this.director = this.run.director?.snapshot() ?? null;
    this.gameplay = readGameplay(this.run);
    this.deck = "main";
    this.screen = "running";
    this.input.setRunning(true);
    this.renderAlpha = 1;
    this.renderPending = true;
    this.discardTime();
    this.changed();
  }

  pause(): void {
    if (this.disposed || this.screen !== "running") return;
    this.screen = "paused";
    this.deck = "main";
    this.freezeInput();
    this.changed();
  }

  resume(): void {
    if (this.disposed || this.screen !== "paused" || this.deck !== "main" || this.confirmingExit) return;
    this.screen = "running";
    this.input.setRunning(true);
    this.discardTime();
    this.changed();
  }

  setDeck(deck: PauseDeck): void {
    if (this.screen !== "paused" || this.confirmingExit || this.disposed) return;
    this.deck = deck;
    this.changed();
  }

  requestExit(): void {
    if (this.disposed || this.screen === "running" || this.confirmingExit) return;
    this.confirmingExit = true;
    this.presentationPreviousTime = null;
    this.presentationClock.reset();
    this.input.rearm();
    this.changed();
  }

  cancelExit(): void {
    if (!this.confirmingExit || this.disposed) return;
    this.confirmingExit = false;
    this.presentationPreviousTime = null;
    this.presentationClock.reset();
    this.input.rearm();
    this.applyLoad();
    this.changed();
  }

  setOpponent(value: string): boolean {
    if (this.screen !== "paused" || this.confirmingExit || this.disposed || !this.input.setOpponent(value)) return false;
    this.refreshCpuDiagnostic();
    this.changed();
    return true;
  }

  setDifficulty(value: string): boolean {
    if (this.screen !== "paused" || this.confirmingExit || this.disposed || !this.input.setDifficulty(value)) return false;
    this.cpuController?.setDifficulty(this.input.difficulty);
    this.refreshCpuDiagnostic();
    this.changed();
    return true;
  }

  setSwitch(key: "sfx" | "bgm" | "hud" | "orbit", value: boolean): void {
    if (this.disposed) return;
    if (key === "sfx") this.services.audio.setSfxEnabled(value);
    if (key === "bgm") this.services.audio.setBgmEnabled(value);
    this.setPresentation({ [key]: value });
  }

  setPanel(panel: OutputPanel, enabled: boolean): void {
    const outputs = this.presentation.outputs.filter(value => value !== panel);
    if (enabled) outputs.push(panel);
    this.setPresentation({ outputs: Object.freeze(outputs) });
  }

  setOverlay(key: keyof MatchArenaOverlays, enabled: boolean): void {
    this.setPresentation({ overlays: Object.freeze({ ...this.presentation.overlays, [key]: enabled }) });
  }

  setCamera(camera: MatchCameraMode): void { this.setPresentation({ camera }); }

  invalidateRender(): void { this.renderPending = true; }

  private setPresentation(values: Partial<Presentation>): void {
    if (this.disposed) return;
    this.presentation = Object.freeze({ ...this.presentation, ...values });
    this.invalidateRender();
    this.changed();
  }

  setForeground(foreground: boolean): void {
    if (foreground === this.foreground || this.disposed) return;
    this.foreground = foreground;
    this.discardTime();
    this.presentationPreviousTime = null;
    this.presentationClock.reset();
    this.input.rearm();
    if (!foreground) {
      this.services.audio.clearImpacts();
      this.services.audio.clearMatchCues?.();
    }
    this.changed();
  }

  frame(time: number): void {
    if (!this.run || this.disposed || !this.foreground) return;
    if (this.screen === "running") {
      if (this.waiting && !this.run.runtime.loadingMove) {
        this.waiting = false;
        this.discardTime();
        this.changed();
      }
      if (!this.waiting) {
        const elapsed = this.previousTime === null ? 0 : time - this.previousTime;
        this.previousTime = time;
        this.clock.advance(elapsed);
        if (!this.needsFirstUpdate && this.clock.alpha !== this.renderAlpha) {
          this.renderAlpha = this.clock.alpha;
          this.renderPending = true;
        }
      }
    } else if (this.screen === "result" && this.winnerPresentation && !this.winnerPresentation.done && !this.confirmingExit) {
      const elapsed = this.presentationPreviousTime === null ? 0 : time - this.presentationPreviousTime;
      this.presentationPreviousTime = time;
      this.presentationClock.advance(elapsed);
      this.renderPending = true;
    }

    if (!this.renderBlocked && (this.renderPending || this.presentation.orbit)) {
      const presentation = this.winnerPresentation;
      if (presentation) {
        this.services.render(this.run, this.renderAlpha, presentation.overrideMap(this.presentationClock.alpha));
      } else {
        this.services.render(this.run, this.renderAlpha);
      }
      this.renderPending = false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generation++;
    this.batch = null;
    this.loadOutcome = undefined;
    this.winnerPresentation = null;
    this.presentationPreviousTime = null;
    this.presentationClock.reset();
    this.cpuController = null;
    this.cpuPerception = null;
    this.cpuPorts = null;
    this.cpuCertificate = null;
    this.cpuGeometry = null;
    this.run?.runtime.discardLoads();
    this.run = undefined;
    this.assets = undefined;
    this.discardTime();
    this.input.dispose();
    this.services.audio.clearMatchCues?.();
    this.services.audio.release();
  }

  private readonly onMappedInput = (routed: RoutedMenuInput): boolean => {
    if (this.disposed) return false;
    if (routed.input === "start") {
      if (this.screen === "running") this.pause();
      else this.resume();
      return true;
    }
    return this.services.menuInput(routed);
  };

  private onWriterInvalidated(index: number, newlyAcquiredCpu: boolean, next: EffectiveWriter): void {
    if (index !== 1 || !this.cpuController) return;
    if (next.kind === "cpu") {
      this.cpuController.setDifficulty(next.difficulty);
      this.cpuController.invalidate(newlyAcquiredCpu);
    } else {
      this.cpuController.invalidate(false);
    }
  }

  private stepCpu(wrestler: Wrestler, match: Match, difficulty: CpuDifficulty): PadSnapshot {
    if (!this.cpuController || !this.cpuPerception || !this.cpuPorts || !this.cpuCertificate || !this.cpuGeometry) return EMPTY_PAD;
    this.cpuController.setDifficulty(difficulty);
    const facts = this.cpuPerception.snapshotFacts(wrestler, match, this.cpuPorts);
    return this.cpuController.step(facts, this.cpuCertificate, this.cpuGeometry);
  }

  private refreshCpuDiagnostic(): void {
    const mode = this.input.opponent;
    if (mode === "cpu" && this.cpuController) {
      this.cpuDiagnostic = this.cpuController.diagnostic();
    } else {
      this.cpuDiagnostic = idleCpuDiagnostic(mode === "controller2" ? "human" : "idle");
    }
  }

  private freezeInput(preserveCues = false): void {
    this.discardTime();
    this.services.audio.clearImpacts();
    if (!preserveCues) this.services.audio.clearMatchCues?.();
    this.input.setRunning(false);
    for (const w of this.run?.match.wrestlers ?? []) w.resetInput();
  }

  private discardTime(): void {
    this.previousTime = null;
    this.clock.reset();
    this.needsFirstUpdate = true;
  }

  private stepWinnerPresentation(): void {
    const presentation = this.winnerPresentation;
    if (!presentation || presentation.done || !this.run || this.disposed) return;
    presentation.step();
    this.renderPending = true;
    if (presentation.done) {
      this.run.director?.settle();
      this.director = this.run.director?.snapshot() ?? this.director;
      this.presentationClock.reset();
      this.presentationPreviousTime = null;
      this.changed();
    }
  }

  private update(): void {
    const run = this.run;
    if (!run || this.screen !== "running" || this.waiting || !this.foreground) return;
    const { match, runtime, director } = run;
    if (director?.willRingBell()) this.input.rearm();
    const sourceTick = match.tick;
    const batch = { effects: [] as CombatEffect[] };
    this.batch = batch;
    this.input.setUpdating(true);
    try {
      this.input.prepareUpdate(run);
      match.update();
    } catch (cause) {
      if (director) this.director = director.fail(cause).snapshot;
      this.diagnostic = Object.freeze({
        reason: "Simulation update failed", tick: sourceTick, participant: null, state: null, frame: null,
        move: null, clip: null, path: null, dependency: null,
        error: cause instanceof Error ? cause.message : String(cause),
      });
      this.screen = "gap";
      this.renderBlocked = true;
      this.freezeInput();
      this.changed();
      return;
    } finally {
      this.input.setUpdating(false);
      this.batch = null;
    }

    const publication = director?.commit() ?? null;
    if (publication) this.director = publication.snapshot;

    const gap = runtime.namedGap();
    if (gap) {
      this.diagnostic = Object.freeze({ ...gap, tick: sourceTick });
      this.screen = "gap";
    } else if (publication?.snapshot.halt) {
      const halt = publication.snapshot.halt;
      if (halt.kind === "unsupported_location") {
        const w = match.wrestlers[halt.index];
        this.diagnostic = Object.freeze({
          reason: "Unsupported participant location", tick: halt.tick, participant: halt.index,
          state: w?.state ?? null, frame: w?.frame ?? null, move: null, clip: null, path: null,
          dependency: `location bits ${typeof halt.bits === "number" ? `0x${halt.bits.toString(16)}` : String(halt.bits)}`, error: null,
        });
      } else if (halt.kind === "gap") {
        this.diagnostic = Object.freeze({
          reason: typeof halt.gap === "string" ? halt.gap : "Named gap", tick: halt.tick,
          participant: null, state: null, frame: null, move: null, clip: null, path: null, dependency: null, error: null,
        });
      } else {
        this.diagnostic = Object.freeze({
          reason: "Simulation update failed", tick: halt.tick, participant: null, state: null, frame: null,
          move: null, clip: null, path: null, dependency: null, error: halt.error,
        });
      }
      this.screen = "gap";
    } else if (publication?.snapshot.result) {
      this.result = projectResult(publication.snapshot.result, match.wrestlers);
      this.screen = "result";
      if (publication.snapshot.phase === "ending" && publication.snapshot.result.winner !== null && this.assets) {
        const winner = match.wrestlers[publication.snapshot.result.winner];
        const presentation = createWinnerPresentation(winner, this.assets.prepared.clips, combatCatalog);
        if (presentation) {
          this.winnerPresentation = presentation;
          this.presentationPreviousTime = null;
          this.presentationClock.reset();
        } else {
          director?.settle();
          this.director = director?.snapshot() ?? this.director;
        }
      }
    }

    this.gameplay = readGameplay(run);
    this.refreshCpuDiagnostic();

    if (this.screen !== "running") {
      this.freezeInput(this.screen === "result");
      this.renderAlpha = 1;
    } else if (runtime.loadingMove) {
      this.waiting = true;
      this.discardTime();
      this.services.audio.clearImpacts();
      this.services.audio.clearMatchCues?.();
      this.renderAlpha = 1;
    } else {
      this.needsFirstUpdate = false;
    }

    this.renderPending = true;
    if (publication?.cues.length) this.commitDirectorCues(publication.cues);
    if (batch.effects.length) this.commitEffects(batch.effects, match.tick);
    this.changed();
  }

  private commitDirectorCues(cues: readonly DirectorCue[]): void {
    this.directorCues = Object.freeze([...this.directorCues, ...cues].slice(-CUE_LOG_LIMIT));
    for (const cue of cues) {
      this.services.audio.playDirectorCue?.(cue);
    }
  }

  private commitEffects(effects: readonly CombatEffect[], completedTick: number): void {
    const entries = effects.map(effect => Object.freeze({
      ...effect, generation: this.generation, completedTick, sequence: ++this.sequence,
    }));
    this.effects = Object.freeze([...this.effects, ...entries].slice(-EFFECT_LOG_LIMIT));
    for (const entry of entries) {
      this.services.audio.playImpact(entry.kind === "block" ? "block" : entry.kind === "wrench" ? "wrench" : "hit");
    }
  }

  private changed(): void { this.services.changed(); }
}

export type MatchDevView = ReturnType<MatchDevSession["snapshot"]>;
