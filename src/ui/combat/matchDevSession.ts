import type { AudioLease } from "@/audio/menuAudio";
import type { MatchDevFixture } from "@/data/combat/matchDevFixture";
import type { InputRouterApi, RoutedMenuInput, WrestlerIndex } from "@/game/InputRouter";
import { FixedTick } from "@/game/combat/fixedTick";
import type { MatDefeat } from "@/game/combat/mat";
import type { RefereeCount } from "@/game/combat/matRules";
import type { MatchArenaOverlays } from "@/renderer/MatchArenaScene";
import type { MatchCameraMode } from "@/renderer/matchArenaPresets";
import type { createMatch, MatchRun, PreparedMatch } from "./matchBootstrap";
import { MatchDevInput } from "./matchDevInput";
import {
  participantLabel, readGameplay, type GameplaySnapshot, type MatchDiagnostic, type MatchEffect, type OutputPanel,
} from "./matchDevSnapshots";
import type { CombatEffect } from "./strikePreview";

export type MatchScreen = "loading" | "error" | "running" | "paused" | "result" | "gap";
export type PauseDeck = "main" | "opponent" | "outputs" | "camera";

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

interface MatchResult {
  readonly kind: MatDefeat["kind"];
  readonly winner: number;
  readonly winnerName: string;
  readonly loser: number;
  readonly loserName: string;
  readonly tick: number;
}

interface MatchDevServices {
  readonly router: InputRouterApi;
  readonly audio: AudioLease;
  readonly changed: () => void;
  readonly menuInput: (input: RoutedMenuInput) => boolean;
  readonly render: (run: MatchRun, alpha: number) => void;
}

type LoadOutcome = { fixture: MatchDevFixture; prepared: PreparedMatch; createRun: typeof createMatch } | { error: string };

const EFFECT_LOG_LIMIT = 120;
export const developmentRefereeCount = (ordinal: number): RefereeCount =>
  ordinal >= 90 ? 3 : ordinal >= 60 ? 2 : ordinal >= 30 ? 1 : 0;

export class MatchDevSession {
  private readonly input: MatchDevInput;
  private readonly clock = new FixedTick(() => this.update());
  private run?: MatchRun;
  private assets?: Extract<LoadOutcome, { prepared: PreparedMatch }>;
  private loadOutcome?: LoadOutcome;
  private batch: { effects: CombatEffect[]; result: MatchResult | null } | null = null;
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
  private effects: readonly MatchEffect[] = Object.freeze([]);
  private result: MatchResult | null = null;
  private diagnostic: MatchDiagnostic | null = null;
  private error = "";

  constructor(private readonly services: MatchDevServices) {
    this.input = new MatchDevInput(services.router, this.onMappedInput);
  }

  snapshot() {
    return Object.freeze({
      screen: this.screen, deck: this.deck, confirmingExit: this.confirmingExit, generation: this.generation,
      presentation: this.presentation, opponent: this.input.opponent, gameplay: this.gameplay,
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
    this.sequence = 0;
    this.effects = Object.freeze([]);
    this.result = null;
    this.diagnostic = null;
    this.waiting = false;
    this.renderBlocked = false;
    this.input.setOpponent("idle");
    this.input.rearm();
    this.services.audio.clearImpacts();

    const participants = fixture.participants.map(row => ({ ...row, source: this.input.sourceFor(row.index as WrestlerIndex) }));
    this.run = createRun(prepared, participants, fixture.seed, {
      refereeCount: (_actor, _receiver, _match, ordinal) => developmentRefereeCount(ordinal ?? 0),
      onDefeat: defeat => {
        if (this.generation !== generation || !this.batch || this.batch.result) return;
        this.batch.result = Object.freeze({
          kind: defeat.kind, tick: defeat.tick,
          winner: defeat.winner.index, winnerName: participantLabel(defeat.winner.profile!),
          loser: defeat.loser.index, loserName: participantLabel(defeat.loser.profile!),
        });
      },
      onEffect: effect => {
        if (this.generation === generation) this.batch?.effects.push(effect);
      },
    });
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
    this.input.rearm();
    this.changed();
  }

  cancelExit(): void {
    if (!this.confirmingExit || this.disposed) return;
    this.confirmingExit = false;
    this.input.rearm();
    this.applyLoad();
    this.changed();
  }

  setOpponent(value: string): boolean {
    if (this.screen !== "paused" || this.confirmingExit || this.disposed || !this.input.setOpponent(value)) return false;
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
    this.input.rearm();
    if (!foreground) this.services.audio.clearImpacts();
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
    }
    if (!this.renderBlocked && (this.renderPending || this.presentation.orbit)) {
      this.services.render(this.run, this.renderAlpha);
      this.renderPending = false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generation++;
    this.batch = null;
    this.loadOutcome = undefined;
    this.run?.runtime.discardLoads();
    this.run = undefined;
    this.assets = undefined;
    this.discardTime();
    this.input.dispose();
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

  private freezeInput(): void {
    this.discardTime();
    this.services.audio.clearImpacts();
    this.input.setRunning(false);
    for (const w of this.run?.match.wrestlers ?? []) w.resetInput();
  }

  private discardTime(): void {
    this.previousTime = null;
    this.clock.reset();
    this.needsFirstUpdate = true;
  }

  private update(): void {
    const run = this.run;
    if (!run || this.screen !== "running" || this.waiting || !this.foreground) return;
    const { match, runtime } = run;
    const sourceTick = match.tick;
    const batch = { effects: [] as CombatEffect[], result: null as MatchResult | null };
    this.batch = batch;
    try {
      this.input.prepareUpdate(run);
      match.update();
    } catch (cause) {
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
      this.batch = null;
    }

    const gap = runtime.namedGap();
    if (gap) {
      this.diagnostic = Object.freeze({ ...gap, tick: sourceTick });
      this.screen = "gap";
    } else if (batch.result) {
      this.result = batch.result;
      this.screen = "result";
    }

    this.gameplay = readGameplay(run);
    if (this.screen !== "running") {
      this.freezeInput();
      this.renderAlpha = 1;
    } else if (runtime.loadingMove) {
      this.waiting = true;
      this.discardTime();
      this.services.audio.clearImpacts();
      this.renderAlpha = 1;
    } else {
      this.needsFirstUpdate = false;
    }
    this.renderPending = true;
    if (batch.effects.length) this.commitEffects(batch.effects, match.tick);
    this.changed();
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
