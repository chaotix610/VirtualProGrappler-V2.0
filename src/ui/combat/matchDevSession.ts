import type { AudioLease } from "@/audio/menuAudio";
import type { MatchDevFixture } from "@/data/combat/matchDevFixture";
import { ringGeometryForArena } from "@/data/combat/movement";
import type { InputRouterApi, RoutedMenuInput, WrestlerIndex } from "@/game/InputRouter";
import type { CpuDifficulty } from "@/game/combat/cpu/types";
import type { EffectiveWriter } from "@/game/combat/cpu/writers";
import { refereeCountForOrdinal } from "@/game/combat/director/rules";
import type { DirectorCue, DirectorSnapshot } from "@/game/combat/director/types";
import { EMPTY_PAD, type PadSnapshot } from "@/game/combat/input/inputWords";
import type { Match } from "@/game/combat/Match";
import type { RefereeCount } from "@/game/combat/matRules";
import type { Wrestler } from "@/game/combat/Wrestler";
import type { MatchArenaOverlays, MatchPoseOverride } from "@/renderer/MatchArenaScene";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import {
  cpuOptInHooks,
  createHostCpuWriter,
  type createMatch, type DirectedMatchConfig, type MatchRun, type PreparedMatch,
} from "./matchBootstrap";
import { MatchDevInput } from "./matchDevInput";
import {
  readGameplay, type GameplaySnapshot, type MatchDiagnostic, type MatchEffect, type OutputPanel,
} from "./matchDevSnapshots";
import {
  MatchFrameClock, MatchUpdateBuffer, playMatchImpact, projectMatchResult, startWinnerPresentation,
  type MatchResult, type MatchScreen,
} from "./matchSession";
import type { MatchWinnerPresentation } from "./matchWinnerPresentation";
import type { CombatEffect } from "./strikePreview";

export type { MatchResult, MatchScreen } from "./matchSession";
export type PauseDeck = "main" | "opponent" | "outputs" | "camera" | "cameraPreset" | "cpuDifficulty" | "p2Device";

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
  private readonly clock = new MatchFrameClock(() => this.update());
  private readonly presentationClock = new MatchFrameClock(() => this.stepWinnerPresentation());
  private readonly updateBuffer = new MatchUpdateBuffer();
  private readonly options: MatchDevSessionOptions;
  private readonly cpuEnabled: boolean;
  private run?: MatchRun;
  private assets?: Extract<LoadOutcome, { prepared: PreparedMatch }>;
  private loadOutcome?: LoadOutcome;
  private cpuWriter: ReturnType<typeof createHostCpuWriter> | null = null;
  private winnerPresentation: MatchWinnerPresentation | null = null;
  private sequence = 0;
  private generation = 0;
  private disposed = false;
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
    const diagnostic = this.diagnostic ?? this.run?.runtime.runningGrappleGap ?? null;
    return Object.freeze({
      screen: this.screen, deck: this.deck, confirmingExit: this.confirmingExit, generation: this.generation,
      presentation: this.presentation, opponent: this.input.opponent, difficulty: this.input.difficulty,
      cpuEnabled: this.cpuEnabled, gameplay: this.gameplay, director: this.director,
      directorCues: this.directorCues, cpu: this.cpuDiagnostic,
      winnerPresentationActive: Boolean(this.winnerPresentation && !this.winnerPresentation.done),
      effects: this.effects, result: this.result, diagnostic, error: this.error,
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
    this.winnerPresentation = null;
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
        ...cpuOptInHooks(w => (w.index === 1 ? this.cpuWriter?.certificate : null)),
        onEffect: effect => {
          if (this.generation === generation) this.updateBuffer.collect(effect);
        },
      },
      {
        geometry: ringGeometryForArena(fixture.arena.collision),
        director: {
          rules: this.options.rules,
          start: this.options.start,
          generation,
        },
      },
    );

    this.cpuWriter = createHostCpuWriter(this.run, prepared.clips, 1, fixture.seed, this.input.difficulty, { runningGrappleSupported: true });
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
    this.presentationClock.reset();
    this.input.rearm();
    this.changed();
  }

  cancelExit(): void {
    if (!this.confirmingExit || this.disposed) return;
    this.confirmingExit = false;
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
    this.cpuWriter?.controller.setDifficulty(this.input.difficulty);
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
        this.clock.advance(time);
        if (!this.needsFirstUpdate && this.clock.alpha !== this.renderAlpha) {
          this.renderAlpha = this.clock.alpha;
          this.renderPending = true;
        }
      }
    } else if (this.screen === "result" && this.winnerPresentation && !this.winnerPresentation.done && !this.confirmingExit) {
      this.presentationClock.advance(time);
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
    this.loadOutcome = undefined;
    this.winnerPresentation = null;
    this.presentationClock.reset();
    this.cpuWriter = null;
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
    const controller = this.cpuWriter?.controller;
    if (index !== 1 || !controller) return;
    if (next.kind === "cpu") {
      controller.setDifficulty(next.difficulty);
      controller.invalidate(newlyAcquiredCpu);
    } else {
      controller.invalidate(false);
    }
  }

  private stepCpu(wrestler: Wrestler, match: Match, difficulty: CpuDifficulty): PadSnapshot {
    return this.cpuWriter?.step(wrestler, match, difficulty) ?? EMPTY_PAD;
  }

  private refreshCpuDiagnostic(): void {
    const mode = this.input.opponent;
    if (mode === "cpu" && this.cpuWriter) {
      this.cpuDiagnostic = this.cpuWriter.controller.diagnostic();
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
      this.changed();
    }
  }

  private update(): void {
    const run = this.run;
    if (!run || this.screen !== "running" || this.waiting || !this.foreground) return;
    const { match, runtime, director } = run;
    const update = this.updateBuffer.step(run, this.input);
    const { publication, tick: sourceTick } = update;
    if (publication) this.director = publication.snapshot;
    if (update.kind === "error") {
      const { cause } = update;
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
    }

    const { gap } = update;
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
      this.result = projectMatchResult(publication.snapshot.result, match.wrestlers);
      this.screen = "result";
      if (publication.snapshot.phase === "ending" && publication.snapshot.result.winner !== null && this.assets) {
        const presentation = startWinnerPresentation(run, this.assets.prepared);
        if (presentation) {
          this.winnerPresentation = presentation;
          this.presentationClock.reset();
        } else {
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
    if (update.effects.length) this.commitEffects(update.effects, match.tick);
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
      playMatchImpact(this.services.audio, entry);
    }
  }

  private changed(): void { this.services.changed(); }
}

export type MatchDevView = ReturnType<MatchDevSession["snapshot"]>;
