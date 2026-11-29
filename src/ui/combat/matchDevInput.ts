import type { DeviceStatus, InputRouterApi, MenuListener, WrestlerIndex } from "@/game/InputRouter";
import { DEFAULT_CPU_DIFFICULTY, isCpuDifficulty } from "@/game/combat/cpu/policy";
import type { CpuDifficulty } from "@/game/combat/cpu/types";
import { WriterCoordinator, type EffectiveWriter } from "@/game/combat/cpu/writers";
import type { ControlHooks } from "@/game/combat/hooks";
import { BUTTON } from "@/game/combat/input/buttons";
import { EMPTY_PAD, type PadSnapshot, type PadSource } from "@/game/combat/input/inputWords";
import type { Match } from "@/game/combat/Match";
import type { Wrestler } from "@/game/combat/Wrestler";
import type { MatchRun } from "./matchBootstrap";

export type OpponentControl = "idle" | "controller2" | "cpu";

export function describeDevice(status: DeviceStatus): string {
  if (status.state === "unassigned") return "Unassigned";
  return `${status.state === "connected" ? "Connected" : "Disconnected"} · ${status.label}`;
}

export interface MatchDevInputOptions {
  readonly onCpuTurn?: (wrestler: Wrestler, match: Match, difficulty: CpuDifficulty) => PadSnapshot;
  readonly onInvalidate?: (index: number, newlyAcquiredCpu: boolean, next: EffectiveWriter) => void;
  readonly cpuSupported?: (index: number, difficulty: CpuDifficulty) => boolean;
}

const PLAYER_ONE: EffectiveWriter = Object.freeze({ kind: "human", slot: 0 });
const IDLE: EffectiveWriter = Object.freeze({ kind: "idle" });
const CONTROLLER_TWO: EffectiveWriter = Object.freeze({ kind: "human", slot: 1 });
const ROUTER_INITIAL = [{ kind: "human", slot: 0 }, { kind: "idle" }] as const;

export class MatchDevInput {
  private readonly session;
  private readonly coordinator: WriterCoordinator;
  private readonly options: MatchDevInputOptions;
  private control: OpponentControl = "idle";
  private cpuDifficulty: CpuDifficulty = DEFAULT_CPU_DIFFICULTY;

  constructor(router: InputRouterApi, onPauseInput: MenuListener, options: MatchDevInputOptions = {}) {
    this.options = options;
    this.session = router.beginMatch([ROUTER_INITIAL[0], ROUTER_INITIAL[1]], onPauseInput);
    this.session.setPhase("paused");
    this.coordinator = new WriterCoordinator([PLAYER_ONE, IDLE], {
      router: this.session,
      validHumanSlots: [0, 1],
      onCpuTurn: (wrestler, match, difficulty) => options.onCpuTurn?.(wrestler, match, difficulty) ?? EMPTY_PAD,
      onInvalidate: (index, newlyAcquiredCpu, next) => options.onInvalidate?.(index, newlyAcquiredCpu, next),
      cpuSupported: (index, difficulty) => options.cpuSupported?.(index, difficulty) ?? false,
    });
  }

  get opponent(): OpponentControl { return this.control; }
  get difficulty(): CpuDifficulty { return this.cpuDifficulty; }
  get effectiveLayout(): readonly EffectiveWriter[] { return this.coordinator.layout; }
  get requestedLayout(): readonly EffectiveWriter[] { return this.coordinator.requested; }

  setOpponent(value: string): boolean {
    if (value !== "idle" && value !== "controller2" && value !== "cpu") return false;
    if (value === "cpu" && !(this.options.cpuSupported?.(1, this.cpuDifficulty) ?? false)) return false;
    const nextWriter: EffectiveWriter = value === "idle"
      ? IDLE
      : value === "controller2"
        ? CONTROLLER_TWO
        : Object.freeze({ kind: "cpu", difficulty: this.cpuDifficulty });
    try {
      this.coordinator.setWriters([PLAYER_ONE, nextWriter]);
    } catch {
      return false;
    }
    this.control = value;
    return true;
  }

  setDifficulty(value: string): boolean {
    if (!isCpuDifficulty(value)) return false;
    if (value === this.cpuDifficulty) return true;
    if (this.control === "cpu") {
      try {
        this.coordinator.setWriters([PLAYER_ONE, Object.freeze({ kind: "cpu", difficulty: value })]);
      } catch {
        return false;
      }
    }
    this.cpuDifficulty = value;
    return true;
  }

  /** Restore default Match Dev opponent control (Idle) and difficulty (Normal) for a fresh run. */
  resetForNewRun(): void {
    this.control = "idle";
    this.cpuDifficulty = DEFAULT_CPU_DIFFICULTY;
    this.coordinator.setWriters([PLAYER_ONE, IDLE]);
    this.coordinator.invalidate();
    this.session.reset();
  }

  sourceFor(index: WrestlerIndex): PadSource {
    const source = this.coordinator.sourceFor(index);
    return {
      sample() {
        const pad = source.sample();
        return { ...pad, down: pad.down & ~BUTTON.START, pressed: pad.pressed & ~BUTTON.START };
      },
    };
  }

  controlFor(index: WrestlerIndex): ControlHooks {
    return this.coordinator.controlFor(index);
  }

  setRunning(running: boolean): void {
    this.session.setPhase(running ? "running" : "paused");
    if (!running) this.coordinator.invalidate();
  }

  setUpdating(updating: boolean): void {
    this.coordinator.setUpdating(updating);
  }

  rearm(): void {
    this.session.reset();
    this.coordinator.invalidate();
  }

  dispose(): void { this.session.dispose(); }

  prepareUpdate({ match, runtime }: MatchRun): readonly number[] {
    return this.coordinator.prepareUpdate(match, (wrestler, activeMatch) => {
      runtime.cancelPendingDecision(wrestler, activeMatch);
    });
  }
}
