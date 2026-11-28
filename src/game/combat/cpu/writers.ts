/**
 * Writer layout multiplexer and boundary invalidation. Teaching focus: each
 * wrestler has exactly one effective writer per update (`human(slot)`, `idle`,
 * or `cpu`), with stable `PadSource` and `ControlHooks` bound at construction.
 * File: src/game/combat/cpu/writers.ts
 *
 * CPU-SPEC M10-01 (CPU-D1). Plain TypeScript only: interacts with `InputRouter`
 * solely through the narrow structural `RouterSessionPort` interface.
 */
import type { ControlHooks } from "../hooks";
import { EMPTY_PAD, UNCONNECTED_PAD } from "../input/inputWords";
import type { PadSnapshot, PadSource } from "../input/inputWords";
import type { Match } from "../Match";
import type { Wrestler } from "../Wrestler";
import { isCpuDifficulty } from "./policy";
import type { CpuDifficulty } from "./types";

export type EffectiveWriter =
  | { readonly kind: "idle" }
  | { readonly kind: "human"; readonly slot: number }
  | { readonly kind: "cpu"; readonly difficulty: CpuDifficulty };

export type RouterWriter =
  | { readonly kind: "idle" }
  | { readonly kind: "human"; readonly slot: number };

/** Structural subset of `MatchInputSession` (keeps browser/DOM code out of `src/game/combat/`). */
export interface RouterSessionPort {
  sourceFor(index: number): PadSource;
  setWriters(layout: readonly RouterWriter[]): void;
  prepareUpdate(): readonly number[];
}

export interface WriterCoordinatorOptions {
  readonly router?: RouterSessionPort;
  /** Optional fallback human pad sources when running headless without `InputRouter`. */
  readonly humanSource?: (slot: number, index: number) => PadSource;
  /** Called from `ControlHooks.writePad` during a CPU wrestler's turn (never on state 163 or reruns). */
  readonly onCpuTurn: (wrestler: Wrestler, match: Match, difficulty: CpuDifficulty) => PadSnapshot;
  /** Called at the update boundary for every invalidated wrestler before any turn runs. */
  readonly onInvalidate?: (index: number, newlyAcquiredCpu: boolean, next: EffectiveWriter) => void;
  /** Capability / gate check for enabling CPU on a wrestler index. Defaults to true. */
  readonly cpuSupported?: (index: number, difficulty: CpuDifficulty) => boolean;
  /** Host phase eligibility check (e.g. paused Opponent Control deck in Match Dev). Defaults to true. */
  readonly phaseEligible?: () => boolean;
  /** Valid human player slot numbers (default `[0, 1, 2, 3]`). */
  readonly validHumanSlots?: readonly number[];
}

const DEFAULT_SLOTS: readonly number[] = Object.freeze([0, 1, 2, 3]);
const ROUTER_IDLE: RouterWriter = Object.freeze({ kind: "idle" });

export function writerEquals(a: EffectiveWriter, b: EffectiveWriter): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "human" && b.kind === "human") return a.slot === b.slot;
  if (a.kind === "cpu" && b.kind === "cpu") return a.difficulty === b.difficulty;
  return true;
}

/** M10-01: keep the router's human/idle union by mapping every CPU entry to `idle`. */
export function toRouterLayout(layout: readonly EffectiveWriter[]): readonly RouterWriter[] {
  return Object.freeze(layout.map(entry =>
    entry.kind === "human" ? Object.freeze({ kind: "human" as const, slot: entry.slot }) : ROUTER_IDLE));
}

function cloneWriter(w: EffectiveWriter): EffectiveWriter {
  if (w.kind === "idle") return Object.freeze({ kind: "idle" });
  if (w.kind === "human") return Object.freeze({ kind: "human", slot: w.slot });
  return Object.freeze({ kind: "cpu", difficulty: w.difficulty });
}

function validateLayout(
  layout: readonly EffectiveWriter[],
  arity: number,
  validSlots: readonly number[],
  cpuSupported?: (index: number, difficulty: CpuDifficulty) => boolean,
): readonly EffectiveWriter[] {
  if (!Array.isArray(layout) || layout.length !== arity || arity < 1) {
    throw new RangeError(`Expected writer layout of arity ${arity}`);
  }
  const seenSlots = new Set<number>();
  return Object.freeze(layout.map((entry, index) => {
    if (!entry || typeof entry !== "object") throw new TypeError(`Invalid writer at index ${index}`);
    if (entry.kind === "idle") return cloneWriter(entry);
    if (entry.kind === "human") {
      if (!validSlots.includes(entry.slot) || seenSlots.has(entry.slot)) {
        throw new RangeError(`Human writer at index ${index} must use a valid, unique player slot`);
      }
      seenSlots.add(entry.slot);
      return cloneWriter(entry);
    }
    if (entry.kind === "cpu") {
      if (!isCpuDifficulty(entry.difficulty)) {
        throw new RangeError(`Unsupported CPU difficulty at index ${index}: ${String((entry as { difficulty?: unknown }).difficulty)}`);
      }
      if (cpuSupported && !cpuSupported(index, entry.difficulty)) {
        throw new Error(`CPU control is not supported for wrestler ${index}`);
      }
      return cloneWriter(entry);
    }
    throw new TypeError(`Unknown writer kind at index ${index}`);
  }));
}

/**
 * Coordinates human, idle and CPU writers for one match run (M10-01):
 * - Binds one stable `PadSource` and one stable `ControlHooks` per wrestler at
 *   construction, even when initially idle.
 * - Queues writer/difficulty changes outside `Match.update()`, coalescing
 *   bursts to the final layout while retaining invalidations for every
 *   wrestler whose effective writer or preset changed (including `Idle ↔ CPU`).
 * - Starts every per-update CPU buffer neutral so state-163 suppression cannot
 *   replay a stale word, and guards `writePad` by tick so reruns never advance
 *   the planner twice.
 */
export class WriterCoordinator {
  readonly arity: number;
  private readonly options: WriterCoordinatorOptions;
  private readonly validSlots: readonly number[];
  private activeLayout: readonly EffectiveWriter[];
  private requestedLayout: readonly EffectiveWriter[];
  private readonly cpuBuffers: PadSnapshot[];
  private readonly cpuBufferTicks: number[];
  private readonly queuedInvalidations = new Set<number>();
  private readonly leftCpuDuringQueue = new Set<number>();
  private readonly sources: readonly PadSource[];
  private readonly controls: readonly ControlHooks[];
  private inMatchUpdate = false;

  constructor(initialLayout: readonly EffectiveWriter[], options: WriterCoordinatorOptions) {
    this.arity = initialLayout.length;
    this.options = options;
    this.validSlots = options.validHumanSlots ?? DEFAULT_SLOTS;
    this.activeLayout = validateLayout(initialLayout, this.arity, this.validSlots, options.cpuSupported);
    this.requestedLayout = this.activeLayout;
    this.cpuBuffers = Array.from({ length: this.arity }, () => EMPTY_PAD);
    this.cpuBufferTicks = Array.from({ length: this.arity }, () => -1);

    this.sources = Object.freeze(Array.from({ length: this.arity }, (_, index) => Object.freeze({
      sample: (): PadSnapshot => this.sampleIndex(index),
    })));
    this.controls = Object.freeze(Array.from({ length: this.arity }, (_, index) => {
      const coordinator = this;
      return {
        get kind(): "human" | "cpu" {
          return coordinator.activeLayout[index].kind === "cpu" ? "cpu" : "human";
        },
        writePad(wrestler: Wrestler, match: Match): void {
          coordinator.writeCpuPad(index, wrestler, match);
        },
      };
    }));
  }

  /** The frozen layout effective for the current / last prepared update. */
  get layout(): readonly EffectiveWriter[] { return this.activeLayout; }
  /** The latest queued layout awaiting the next `prepareUpdate()`. */
  get requested(): readonly EffectiveWriter[] { return this.requestedLayout; }

  /** Stable multiplexing `PadSource` bound at wrestler construction. */
  sourceFor(index: number): PadSource {
    const source = this.sources[index];
    if (!source) throw new RangeError(`Wrestler index ${index} out of range`);
    return source;
  }

  /** Stable `ControlHooks` bound at wrestler construction (`idle` uses `"human"`). */
  controlFor(index: number): ControlHooks {
    const control = this.controls[index];
    if (!control) throw new RangeError(`Wrestler index ${index} out of range`);
    return control;
  }

  /** Optional host guard so `setWriters` rejects calls made inside `Match.update()`. */
  setUpdating(updating: boolean): void {
    this.inMatchUpdate = updating;
  }

  /**
   * Queue a whole-layout change outside `Match.update()`.
   * Returns `false` if no wrestler's requested writer or preset changed (no-op).
   * Throws on invalid arity/slots/difficulty, unsupported CPU or ineligible phase.
   */
  setWriters(layout: readonly EffectiveWriter[]): boolean {
    if (this.inMatchUpdate) throw new Error("Writer layout changes must be queued outside Match.update()");
    if (this.options.phaseEligible && !this.options.phaseEligible()) {
      throw new Error("Writer layout changes are not permitted in the current host phase");
    }
    const next = validateLayout(layout, this.arity, this.validSlots, this.options.cpuSupported);
    let anyChange = false;
    for (let i = 0; i < this.arity; i++) {
      if (!writerEquals(this.requestedLayout[i], next[i])) {
        anyChange = true;
        this.queuedInvalidations.add(i);
        if (next[i].kind !== "cpu") this.leftCpuDuringQueue.add(i);
      }
    }
    if (!anyChange) return false;
    this.requestedLayout = next;
    // Forward mapped human/idle layout immediately so the router clears old & new human slots at request time.
    this.options.router?.setWriters(toRouterLayout(next));
    return true;
  }

  /** Mark one wrestler (or all wrestlers when omitted) invalidated for the next update (pause/blur/reset). */
  invalidate(index?: number): void {
    if (index === undefined) {
      for (let i = 0; i < this.arity; i++) this.queuedInvalidations.add(i);
    } else if (index >= 0 && index < this.arity) {
      this.queuedInvalidations.add(index);
    }
  }

  /**
   * M10-01 step 2–3: publish queued writer choices immediately before the next
   * eligible `Match.update()`, clear CPU buffers, union & sort router + effective
   * invalidations, reset input words and cancel unresolved `34`/`80` decisions.
   */
  prepareUpdate(match: Match, cancelPendingDecision?: (wrestler: Wrestler, match: Match) => void): readonly number[] {
    const routerInvalidations = this.options.router?.prepareUpdate() ?? [];
    const merged = new Set<number>(routerInvalidations);
    for (const i of this.queuedInvalidations) merged.add(i);
    for (let i = 0; i < this.arity; i++) {
      if (!writerEquals(this.activeLayout[i], this.requestedLayout[i])) merged.add(i);
    }

    const previous = this.activeLayout;
    const next = this.requestedLayout;
    this.activeLayout = next;
    const leftCpu = new Set(this.leftCpuDuringQueue);
    this.queuedInvalidations.clear();
    this.leftCpuDuringQueue.clear();

    // Every per-update CPU buffer starts neutral before any wrestler runs.
    for (let i = 0; i < this.arity; i++) {
      this.cpuBuffers[i] = EMPTY_PAD;
      this.cpuBufferTicks[i] = -1;
    }

    const invalidated = [...merged].filter(i => i >= 0 && i < this.arity).sort((a, b) => a - b);
    for (const i of invalidated) {
      const newlyAcquiredCpu = next[i].kind === "cpu" && (previous[i].kind !== "cpu" || leftCpu.has(i));
      this.options.onInvalidate?.(i, newlyAcquiredCpu, next[i]);
      const wrestler = match.wrestlers[i];
      if (wrestler) {
        wrestler.resetInput();
        cancelPendingDecision?.(wrestler, match);
      }
    }
    return Object.freeze(invalidated);
  }

  private writeCpuPad(index: number, wrestler: Wrestler, match: Match): void {
    const writer = this.activeLayout[index];
    if (writer.kind !== "cpu") {
      this.cpuBuffers[index] = EMPTY_PAD;
      return;
    }
    // M10-01: on a same-update rerun, reuse the sampled word and never re-run the planner.
    if (this.cpuBufferTicks[index] === match.tick) return;
    this.cpuBuffers[index] = EMPTY_PAD;
    const pad = this.options.onCpuTurn(wrestler, match, writer.difficulty);
    this.cpuBuffers[index] = pad;
    this.cpuBufferTicks[index] = match.tick;
  }

  private sampleIndex(index: number): PadSnapshot {
    const writer = this.activeLayout[index];
    if (writer.kind === "idle") return EMPTY_PAD;
    if (writer.kind === "cpu") {
      const pad = this.cpuBuffers[index];
      // Clear immediately after sampling so a suppressed hook (e.g. state 163) next tick reads neutral.
      this.cpuBuffers[index] = EMPTY_PAD;
      return pad;
    }
    if (this.options.router) return this.options.router.sourceFor(index).sample();
    if (this.options.humanSource) return this.options.humanSource(writer.slot, index).sample();
    return UNCONNECTED_PAD.sample();
  }
}
