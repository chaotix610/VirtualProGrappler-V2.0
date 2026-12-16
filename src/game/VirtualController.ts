/**
 * Application entry module. Teaching focus: how this file connects one project boundary to the next.
 * File: src/game/VirtualController.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { type PadControl, type PlayerSlot, controlForBinding } from "../data/controls";
import { BUTTON, stickAxis } from "./combat/input/buttons";
import type { PadSnapshot, PadSource } from "./combat/input/inputWords";

/**
 * The virtual controller the menus consume.
 *
 * Menus never look at key names. A keyboard event becomes a pad control via
 * the bindings, and the pad control becomes a virtual input here, so rebinding
 * a key in the mapper changes menu navigation too without any screen knowing
 * about it.
 */

export type VirtualInput =
  | "up"
  | "down"
  | "left"
  | "right"
  | "stickUp"
  | "stickDown"
  | "stickLeft"
  | "stickRight"
  | "a"
  | "b"
  | "z"
  | "start"
  | "l"
  | "r"
  | "cUp"
  | "cDown"
  | "cLeft"
  | "cRight";

const VIRTUAL_BY_CONTROL: Record<PadControl, VirtualInput> = {
  dpadUp: "up",
  dpadDown: "down",
  dpadLeft: "left",
  dpadRight: "right",
  controlStickUp: "stickUp",
  controlStickDown: "stickDown",
  controlStickLeft: "stickLeft",
  controlStickRight: "stickRight",
  a: "a",
  b: "b",
  z: "z",
  start: "start",
  l: "l",
  r: "r",
  cUp: "cUp",
  cDown: "cDown",
  cLeft: "cLeft",
  cRight: "cRight",
};

/**
 * The identifier a keyboard event is bound by.
 *
 * `code` is the physical key and is what the bindings store; `key` is the
 * fallback for events that carry no code.
 */
export function eventCode(event: KeyboardEvent): string {
  return event.code || event.key;
}

export function bindingForPointer(event: PointerEvent): string | null {
  if (event.pointerType !== "mouse" || event.button < 0 || event.button > 4) {
    return null;
  }
  return `mouse:${event.button}`;
}

export function isInteractivePointerTarget(event: PointerEvent): boolean {
  return typeof Element !== "undefined" && event.target instanceof Element && Boolean(
    event.target.closest("button, input, select, textarea, a, .item, .row")
  );
}

export function virtualInputForBinding(binding: string): VirtualInput | null;
export function virtualInputForBinding(slot: PlayerSlot, binding: string): VirtualInput | null;
export function virtualInputForBinding(slot: PlayerSlot | string, binding?: string): VirtualInput | null {
  const control = typeof slot === "string" ? controlForBinding(slot) : controlForBinding(slot, binding!);
  return control ? VIRTUAL_BY_CONTROL[control] : null;
}

/** The virtual input a keyboard or pointer event stands for, if any. */
export function virtualInputFor(event: KeyboardEvent | PointerEvent): VirtualInput | null {
  const binding = "code" in event ? eventCode(event) : bindingForPointer(event);
  if (!binding) return null;
  return virtualInputForBinding(binding);
}

/** Reports each newly pressed gamepad button or stick direction once. */
export function pollGamepadBindings(onBinding: (binding: string) => void): () => void {
  let previous = new Set<string>();
  let frame = 0;

  const poll = () => {
    const active = new Set<string>();
    for (const gamepad of navigator.getGamepads?.() ?? []) {
      if (!gamepad?.connected) continue;
      gamepad.buttons.forEach((button, index) => {
        if (!button.pressed && button.value < 0.5) return;
        const binding = `gamepad:button:${index}`;
        active.add(binding);
        if (!previous.has(binding)) onBinding(binding);
      });
      gamepad.axes.forEach((value, index) => {
        if (Math.abs(value) < 0.55) return;
        const direction = value > 0 ? "positive" : "negative";
        const binding = `gamepad:axis:${index}:${direction}`;
        active.add(binding);
        if (!previous.has(binding)) onBinding(binding);
      });
    }
    previous = active;
    frame = requestAnimationFrame(poll);
  };

  frame = requestAnimationFrame(poll);
  return () => cancelAnimationFrame(frame);
}

/** Whether an input moves a menu cursor up, from either stick or d-pad. */
export function isMenuUp(input: VirtualInput): boolean {
  return input === "up" || input === "stickUp";
}

/** Whether an input moves a menu cursor down, from either stick or d-pad. */
export function isMenuDown(input: VirtualInput): boolean {
  return input === "down" || input === "stickDown";
}

/** Whether an input moves a menu cursor left, from either stick or d-pad. */
export function isMenuLeft(input: VirtualInput): boolean {
  return input === "left" || input === "stickLeft";
}

/** Whether an input moves a menu cursor right, from either stick or d-pad. */
export function isMenuRight(input: VirtualInput): boolean {
  return input === "right" || input === "stickRight";
}

/** Converts any D-pad or stick virtual input into a 2D menu direction. */
export function menuDirection(input: VirtualInput): "up" | "down" | "left" | "right" | null {
  if (isMenuUp(input)) return "up";
  if (isMenuDown(input)) return "down";
  if (isMenuLeft(input)) return "left";
  if (isMenuRight(input)) return "right";
  return null;
}

const BIT_BY_INPUT: Partial<Record<VirtualInput, number>> = {
  up: BUTTON.UP, down: BUTTON.DOWN, left: BUTTON.LEFT, right: BUTTON.RIGHT,
  a: BUTTON.A, b: BUTTON.B, z: BUTTON.Z, start: BUTTON.START,
  l: BUTTON.L, r: BUTTON.R,
  cUp: BUTTON.C_UP, cDown: BUTTON.C_DOWN, cLeft: BUTTON.C_LEFT, cRight: BUTTON.C_RIGHT,
};

interface HeldInput {
  input: VirtualInput;
  strength: number;
  order: number;
}

/**
 * Stateful virtual pad for combat. Multiple bindings can hold the same control;
 * releasing one device cannot release another device's held button.
 * Device adapters and future CPU controllers both write through this pad.
 */
export class VirtualPad implements PadSource {
  private held = new Map<string, HeldInput>();
  private pressEdges = 0;
  private order = 0;

  setInput(input: VirtualInput, down: boolean, source: string = input): void {
    this.setStrength(input, down ? 1 : 0, source);
  }

  setBinding(binding: string, down: boolean, source: string = binding): boolean {
    if (!down) { this.releaseSource(source); return false; }
    const input = virtualInputForBinding(binding);
    if (!input) { this.releaseSource(source); return false; }
    this.setInput(input, true, source);
    return true;
  }

  /** Normalized analog values; digital stick bindings use setInput for ±100%. */
  setStick(x: number, y: number, source = "stick"): void {
    for (const value of [x, y]) {
      if (!Number.isFinite(value)) throw new RangeError("Stick input must be finite");
    }
    this.setStrength(x >= 0 ? "stickRight" : "stickLeft", Math.min(1, Math.abs(x)), `${source}:x`);
    this.setStrength(y >= 0 ? "stickUp" : "stickDown", Math.min(1, Math.abs(y)), `${source}:y`);
  }

  releaseSource(source: string): void { this.held.delete(source); }

  /** Blur/disposal cancels pending edges as well as held controls. */
  clear(): void { this.held.clear(); this.pressEdges = 0; }

  sample(): PadSnapshot {
    let down = 0;
    for (const value of this.held.values()) down |= BIT_BY_INPUT[value.input] ?? 0;
    for (const [negative, positive] of [["left", "right"], ["down", "up"]] as const) {
      const axisBits = BIT_BY_INPUT[negative]! | BIT_BY_INPUT[positive]!;
      down &= ~axisBits;
      const winner = this.latest(negative, positive);
      if (winner) down |= BIT_BY_INPUT[winner.input]!;
    }
    const x = this.latest("stickLeft", "stickRight");
    const y = this.latest("stickDown", "stickUp");
    const snapshot = Object.freeze({
      down,
      pressed: this.pressEdges,
      stick: Object.freeze({
        x: x ? stickAxis((x.input === "stickLeft" ? -1 : 1) * x.strength) : 0,
        y: y ? stickAxis((y.input === "stickDown" ? -1 : 1) * y.strength) : 0,
      }),
    });
    this.pressEdges = 0;
    return snapshot;
  }

  /** Poll a single routed device, preserving binding strength for virtual stick controls. */
  updateGamepad(gamepad: Pick<Gamepad, "buttons" | "axes"> | null, playerDevice = 0): void {
    const prefix = `gamepad:${playerDevice}:`;
    const seen = new Set<string>();
    const apply = (binding: string, strength: number) => {
      const source = prefix + binding;
      seen.add(source);
      const input = virtualInputForBinding(binding);
      if (!input) { this.releaseSource(source); return; }
      this.setResolvedStrength(input, strength, source);
    };
    gamepad?.buttons.forEach((button, index) => {
      apply(`gamepad:button:${index}`, Number(button.pressed || button.value >= 0.5));
    });
    gamepad?.axes.forEach((axis, index) => {
      const value = Number.isFinite(axis) ? Math.max(-1, Math.min(1, axis)) : 0;
      apply(`gamepad:axis:${index}:positive`, Math.max(0, value));
      apply(`gamepad:axis:${index}:negative`, Math.max(0, -value));
    });
    for (const source of this.held.keys()) {
      if (source.startsWith(prefix) && !seen.has(source)) this.held.delete(source);
    }
  }

  /** Shared normalization for resolved gamepad bindings. */
  setResolvedStrength(input: VirtualInput, strength: number, source: string): void {
    const finite = Number.isFinite(strength) ? Math.min(1, strength) : 0;
    this.setStrength(input, input.startsWith("stick") ? finite : Number(finite >= 0.55), source);
  }

  private setStrength(input: VirtualInput, strength: number, source: string): void {
    if (strength <= 0) { this.releaseSource(source); return; }
    const previous = this.held.get(source);
    if (previous?.input === input) { previous.strength = strength; return; }
    this.held.delete(source);
    const alreadyHeld = [...this.held.values()].some(value => value.input === input);
    this.held.set(source, { input, strength, order: ++this.order });
    if (!alreadyHeld) this.pressEdges |= BIT_BY_INPUT[input] ?? 0;
  }

  private latest(negative: VirtualInput, positive: VirtualInput): HeldInput | undefined {
    let latest: HeldInput | undefined;
    for (const value of this.held.values()) {
      if ((value.input === negative || value.input === positive) && (!latest || value.order > latest.order)) {
        latest = value;
      }
    }
    return latest;
  }
}

/** Browser adapter for one human pad. The existing menu polling API stays unchanged. */
export function connectVirtualController(pad: VirtualPad, gamepadIndex = 0): () => void {
  let frame = 0;
  const editing = (target: EventTarget | null) => target instanceof Element &&
    Boolean(target.closest("input, select, textarea, [contenteditable='true']"));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat || editing(event.target)) return;
    const code = eventCode(event);
    if (pad.setBinding(code, true, `keyboard:${code}`)) event.preventDefault();
  };
  const onKeyUp = (event: KeyboardEvent) => pad.releaseSource(`keyboard:${eventCode(event)}`);
  const onPointerDown = (event: PointerEvent) => {
    if (isInteractivePointerTarget(event)) return;
    const binding = bindingForPointer(event);
    if (binding && pad.setBinding(binding, true, `pointer:${binding}`)) event.preventDefault();
  };
  const onPointerUp = (event: PointerEvent) => {
    const binding = bindingForPointer(event);
    if (binding) pad.releaseSource(`pointer:${binding}`);
  };
  const clear = () => pad.clear();
  const poll = () => {
    const gamepad = navigator.getGamepads?.()[gamepadIndex];
    pad.updateGamepad(gamepad?.connected ? gamepad : null, gamepadIndex);
    frame = requestAnimationFrame(poll);
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("blur", clear);
  frame = requestAnimationFrame(poll);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    window.removeEventListener("blur", clear);
    pad.clear();
  };
}
