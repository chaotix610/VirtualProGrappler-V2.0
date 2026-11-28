import type { DeviceStatus, InputRouterApi, MenuListener, WrestlerIndex, WriterLayout } from "@/game/InputRouter";
import { BUTTON } from "@/game/combat/input/buttons";
import type { PadSource } from "@/game/combat/input/inputWords";
import type { MatchRun } from "./matchBootstrap";

export type OpponentControl = "idle" | "controller2";

export function describeDevice(status: DeviceStatus): string {
  if (status.state === "unassigned") return "Unassigned";
  return `${status.state === "connected" ? "Connected" : "Disconnected"} · ${status.label}`;
}

const PLAYER_ONE = { kind: "human", slot: 0 } as const;
const IDLE = { kind: "idle" } as const;
const CONTROLLER_TWO = { kind: "human", slot: 1 } as const;

export class MatchDevInput {
  private readonly session;
  private control: OpponentControl = "idle";

  constructor(router: InputRouterApi, onPauseInput: MenuListener) {
    this.session = router.beginMatch([PLAYER_ONE, IDLE], onPauseInput);
    this.session.setPhase("paused");
  }

  get opponent(): OpponentControl { return this.control; }

  setOpponent(value: string): boolean {
    if (value !== "idle" && value !== "controller2") return false;
    const writers: WriterLayout = [PLAYER_ONE, value === "idle" ? IDLE : CONTROLLER_TWO];
    this.session.setWriters(writers);
    this.control = value;
    return true;
  }

  sourceFor(index: WrestlerIndex): PadSource {
    const source = this.session.sourceFor(index);
    return { sample() {
      const pad = source.sample();
      return { ...pad, down: pad.down & ~BUTTON.START, pressed: pad.pressed & ~BUTTON.START };
    } };
  }
  setRunning(running: boolean): void { this.session.setPhase(running ? "running" : "paused"); }
  rearm(): void { this.session.reset(); }
  dispose(): void { this.session.dispose(); }

  prepareUpdate({ match, runtime }: MatchRun): void {
    for (const index of this.session.prepareUpdate()) {
      const wrestler = match.wrestlers[index];
      wrestler.resetInput();
      runtime.cancelPendingDecision(wrestler, match);
    }
  }
}
