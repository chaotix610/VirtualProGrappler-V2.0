/**
 * Per-wrestler CPU controller. Teaching focus: one private RNG stream, one
 * public observer and one gesture queue producing validated N64 pad snapshots.
 * File: src/game/combat/cpu/controller.ts
 *
 * CPU-SPEC M10-01–M10-05 (CPU-D1–D6). Preserves RNG stream state across writer
 * switches, pauses and difficulty changes while dropping stale plans/gestures.
 */
import { assertButtonWord, STICK_LIMIT } from "../input/buttons";
import { EMPTY_PAD } from "../input/inputWords";
import type { PadSnapshot } from "../input/inputWords";
import type { NavigationGeometry } from "../locomotion";
import type { SeededRng } from "../rng";
import { cpuRunningGrappleSlot, gestureSamples } from "./actions";
import { PerceptionObserver } from "./perception";
import { createCpuRng, decidePolicy, DEFAULT_CPU_DIFFICULTY, getCpuPreset, INITIAL_POLICY_STATE } from "./policy";
import type { PolicyState } from "./policy";
import type {
  CapabilityCertificate, CpuAction, CpuDiagnostic, CpuDifficulty, CpuPerception, CpuPreset, PerceptionFacts,
} from "./types";

interface ActiveGesture {
  readonly action: CpuAction;
  readonly samples: readonly PadSnapshot[];
  cursor: number;
  readonly startedEngagementId: number | null;
  readonly startedFocusIndex: number | null;
  readonly startedSurface: string;
}

export interface CpuControllerOptions {
  readonly wrestlerIndex: number;
  readonly matchSeed: bigint;
  readonly difficulty?: CpuDifficulty;
  /** M10-01: emit neutral on the first update when newly acquiring CPU control. */
  readonly neutralOnFirstTurn?: boolean;
}

function validatePad(pad: PadSnapshot): PadSnapshot {
  assertButtonWord(pad.down);
  assertButtonWord(pad.pressed);
  for (const axis of [pad.stick.x, pad.stick.y]) {
    if (!Number.isInteger(axis) || Math.abs(axis) > STICK_LIMIT) {
      throw new RangeError(`Invalid CPU stick axis: ${axis}`);
    }
  }
  return pad;
}

function gestureStillValid(active: ActiveGesture, perception: CpuPerception): boolean {
  const { self, focus, spacing, engagement, timing } = perception;
  if (!self.available) return false;

  // Count-out return preempts ordinary standing/non-transit gestures.
  if (timing.director?.countOutActive && self.surface !== "ring" && active.action.cls !== "transit" && active.action.cls !== "mash") {
    return false;
  }

  if (active.action.cls === "runningGrapple" && (active.samples[active.cursor].down & active.action.gesture.button)) {
    return self.leaf === 3 && perception.visibleAction.self.running === "voluntary" && !engagement &&
      perception.focusIndex === active.startedFocusIndex && self.surface === active.startedSurface && Boolean(focus && spacing &&
        cpuRunningGrappleSlot(self, focus, spacing) === active.action.branches[0]);
  }

  // Expected state progress (e.g. 1 -> 34/80 -> 81, or 1 -> 110/111).
  if (!active.action.progress.includes(self.leaf)) return false;

  // Unexpected engagement appearance/change aborts unresolved standing gestures.
  if (active.startedEngagementId === null && engagement !== null) {
    if (active.action.cls !== "grapple" && active.action.cls !== "ground" && active.action.cls !== "rollover"
        && active.action.cls !== "pickUp" && active.action.cls !== "runningGrapple") {
      return false;
    }
  } else if (active.startedEngagementId !== null && engagement?.id !== active.startedEngagementId) {
    return false;
  }

  // Unexpected focus loss during an unresolved targeting hold aborts cleanly.
  if ((active.action.cls === "strike" || active.action.cls === "grapple" || active.action.cls === "ground"
      || active.action.cls === "groundStrike" || active.action.cls === "pickUp")
      && active.startedFocusIndex !== null && perception.focusIndex !== active.startedFocusIndex) {
    return false;
  }

  return true;
}

/**
 * Stateful per-wrestler CPU controller. Create a fresh controller on run
 * creation / Reset / Rematch (which seeds a fresh private stream); call
 * `invalidate()` / `setDifficulty()` on in-run handoffs (which retain the stream).
 */
export class CpuController {
  readonly wrestlerIndex: number;
  readonly rng: SeededRng;
  private preset: CpuPreset;
  private readonly observer = new PerceptionObserver();
  private policyState: PolicyState = INITIAL_POLICY_STATE;
  private activeGesture: ActiveGesture | null = null;
  private neutralNext: boolean;
  private lastDiagnostic: CpuDiagnostic;

  constructor(options: CpuControllerOptions) {
    this.wrestlerIndex = options.wrestlerIndex;
    this.rng = createCpuRng(options.matchSeed, options.wrestlerIndex);
    this.preset = getCpuPreset(options.difficulty ?? DEFAULT_CPU_DIFFICULTY);
    this.neutralNext = Boolean(options.neutralOnFirstTurn);
    this.lastDiagnostic = Object.freeze({
      writer: "cpu",
      preset: this.preset.difficulty,
      gesture: null,
      decisionTick: null,
      withheld: null,
      lastPad: EMPTY_PAD,
    });
  }

  get difficulty(): CpuDifficulty { return this.preset.difficulty; }

  /** M10-02/M10-06: change difficulty in-run, dropping the old plan while preserving the RNG stream. */
  setDifficulty(difficulty: CpuDifficulty): void {
    const next = getCpuPreset(difficulty);
    if (next.difficulty === this.preset.difficulty) return;
    this.preset = next;
    this.clearPlan();
    this.lastDiagnostic = Object.freeze({ ...this.lastDiagnostic, preset: next.difficulty, gesture: null });
  }

  /**
   * M10-01 boundary invalidation: clear gesture queue, observations and
   * navigation plan while preserving the private RNG stream. When newly
   * acquiring CPU control, emit neutral on the first update while observing.
   */
  invalidate(newlyAcquiredCpu: boolean): void {
    this.clearPlan();
    this.neutralNext = newlyAcquiredCpu;
    this.lastDiagnostic = Object.freeze({
      writer: "cpu",
      preset: this.preset.difficulty,
      gesture: null,
      decisionTick: null,
      withheld: newlyAcquiredCpu ? "acquired-neutral" : "invalidated",
      lastPad: EMPTY_PAD,
    });
  }

  /** Read-only diagnostic snapshot for Match Dev Outputs / Sandbox inspection. */
  diagnostic(): CpuDiagnostic { return this.lastDiagnostic; }

  /**
   * Execute one CPU turn: observe frozen facts -> revalidate active gesture ->
   * decide policy -> emit one validated N64 `PadSnapshot`.
   */
  step(facts: PerceptionFacts, certificate: CapabilityCertificate, geometry: NavigationGeometry): PadSnapshot {
    const perception = this.observer.perceive(facts, certificate);

    // M10-01: a newly acquired CPU emits neutral on its first update and starts observing then.
    if (this.neutralNext) {
      this.neutralNext = false;
      return this.publish(EMPTY_PAD, null, this.policyState.lastDecisionTick, "acquired-neutral");
    }

    if (!perception.self.available) {
      this.activeGesture = null;
      return this.publish(EMPTY_PAD, null, this.policyState.lastDecisionTick, "body-unavailable");
    }

    // Revalidate and advance any multi-sample gesture in progress.
    if (this.activeGesture) {
      const active = this.activeGesture;
      const isFinalRelease = active.cursor >= active.samples.length - 1;
      if (!isFinalRelease && !gestureStillValid(active, perception)) {
        // M10-04: unexpected state/target change releases the action bit cleanly.
        this.activeGesture = null;
        return this.publish(EMPTY_PAD, null, this.policyState.lastDecisionTick, "gesture-aborted");
      }
      const pad = active.samples[active.cursor++];
      const gestureId = active.action.id;
      if (active.cursor >= active.samples.length) this.activeGesture = null;
      return this.publish(pad, gestureId, this.policyState.lastDecisionTick, null);
    }

    const decision = decidePolicy(
      perception,
      this.policyState,
      this.preset,
      this.rng,
      geometry,
      certificate,
      { outsideFocusTicks: this.observer.outsideFocusTicks },
    );
    this.policyState = decision.state;

    if (decision.action) {
      const samples = gestureSamples(decision.action.gesture);
      if (samples.length === 0) {
        return this.publish(EMPTY_PAD, null, decision.decisionTick, "empty-gesture");
      }
      if (samples.length > 1) {
        this.activeGesture = {
          action: decision.action,
          samples,
          cursor: 1,
          startedEngagementId: perception.engagement?.id ?? null,
          startedFocusIndex: perception.focusIndex,
          startedSurface: perception.self.surface,
        };
      }
      return this.publish(samples[0], decision.action.id, decision.decisionTick, null);
    }

    return this.publish(decision.pad ?? EMPTY_PAD, null, decision.decisionTick, decision.withheld);
  }

  private clearPlan(): void {
    this.activeGesture = null;
    this.observer.reset();
    this.policyState = INITIAL_POLICY_STATE;
  }

  private publish(pad: PadSnapshot, gesture: string | null, decisionTick: number | null, withheld: string | null): PadSnapshot {
    const valid = validatePad(pad);
    this.lastDiagnostic = Object.freeze({
      writer: "cpu",
      preset: this.preset.difficulty,
      gesture,
      decisionTick,
      withheld,
      lastPad: valid,
    });
    return valid;
  }
}
