import { PLAYER_SLOTS, subscribeMappings, type InputBinding, type PlayerSlot } from "../data/controls";
import {
  VirtualPad, bindingForPointer, eventCode, isInteractivePointerTarget, virtualInputForBinding, type VirtualInput,
} from "./VirtualController";
import { EMPTY_PAD, type PadSource } from "./combat/input/inputWords";

export type WrestlerIndex = 0 | 1 | 2 | 3;

export interface GamepadChoice {
  readonly kind: "gamepad";
  readonly index: number;
  readonly id: string;
  readonly generation: number;
}
export type DeviceChoice = { readonly kind: "keyboard-mouse" } | GamepadChoice;

export type DeviceStatus =
  | { readonly state: "unassigned"; readonly label: string }
  | { readonly state: "connected"; readonly device: DeviceChoice; readonly label: string }
  | { readonly state: "disconnected"; readonly device: GamepadChoice; readonly label: string };

export interface DeviceSnapshot {
  readonly slots: Readonly<Record<PlayerSlot, DeviceStatus>>;
  readonly gamepads: readonly {
    readonly device: GamepadChoice;
    readonly label: string;
    readonly owner: PlayerSlot | null;
    readonly standard: boolean;
  }[];
}

export type AssignmentResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "owned"; readonly owner: PlayerSlot; readonly message: string }
  | { readonly ok: false; readonly reason: "unavailable" | "unsupported"; readonly message: string };

export interface RoutedMenuInput {
  readonly input: VirtualInput;
  readonly event?: KeyboardEvent | PointerEvent;
}
export type MenuListener = (input: RoutedMenuInput) => boolean;
export type CaptureEnd = "cancel" | "device-changed" | "mapping-changed" | "blur";

export type WrestlerWriter =
  | { readonly kind: "idle" }
  | { readonly kind: "human"; readonly slot: PlayerSlot };
export type WriterLayout =
  | readonly [WrestlerWriter, WrestlerWriter]
  | readonly [WrestlerWriter, WrestlerWriter, WrestlerWriter, WrestlerWriter];
export type MatchInputPhase = "running" | "paused" | "stepping";

export interface MatchInputSession {
  sourceFor(index: WrestlerIndex): PadSource;
  setWriters(layout: WriterLayout): void;
  setPhase(phase: MatchInputPhase): void;
  reset(): void;
  /** Clear device input while retaining writer decisions already accepted by the match. */
  rearmControls(): void;
  prepareUpdate(): readonly WrestlerIndex[];
  setDebugInput(index: WrestlerIndex, input: VirtualInput, down: boolean, pointerId: number): void;
  releaseDebugPointer(pointerId: number): void;
  dispose(): void;
}

// Public surface of InputRouter
export interface InputRouterApi {
  start(): void;
  dispose(): void;
  devices(): DeviceSnapshot;
  subscribeDevices(listener: (snapshot: DeviceSnapshot) => void): () => void;
  assignDevice(slot: PlayerSlot, device: DeviceChoice | null): AssignmentResult;
  openMenu(listener: MenuListener): () => void;
  openCapture(slot: PlayerSlot, handlers: {
    onBinding(binding: InputBinding, device: DeviceChoice): void;
    onCancel(reason: CaptureEnd): void;
  }): (() => void) | null;
  beginMatch(layout: WriterLayout, onPauseInput: MenuListener): MatchInputSession;
}

type GamepadSnapshot = Pick<Gamepad, "index" | "id" | "connected" | "mapping" | "buttons" | "axes">;

export interface InputRouterEnvironment {
  window: EventTarget;
  document: EventTarget;
  hidden(): boolean;
  gamepads(): ArrayLike<GamepadSnapshot | null>;
  requestFrame(callback: FrameRequestCallback): number;
  cancelFrame(id: number): void;
}

const browser: InputRouterEnvironment = {
  get window() { return window; },
  get document() { return document; },
  hidden: () => document.hidden,
  gamepads: () => navigator.getGamepads?.() ?? [],
  requestFrame: callback => requestAnimationFrame(callback),
  cancelFrame: id => cancelAnimationFrame(id),
};

const KEYBOARD = Object.freeze({ kind: "keyboard-mouse" } as const);
const KEYBOARD_STATUS = Object.freeze({ state: "connected", device: KEYBOARD, label: "Keyboard & Mouse" } as const);
const UNASSIGNED = Object.freeze({ state: "unassigned", label: "Unassigned" } as const);
const REST = 0.125;
const DIGITAL = 0.55;

type GamepadInfo = Omit<DeviceSnapshot["gamepads"][number], "owner">;
interface Connection extends GamepadInfo {
  baseline: boolean;
  blockedButtons: Set<number>;
  blockedAxes: Set<number>;
  digital: Map<string, VirtualInput | null>;
  sources: Set<string>;
}
type CaptureHandlers = Parameters<InputRouterApi["openCapture"]>[1];
type Scope =
  | { kind: "menu"; listener: MenuListener }
  | { kind: "match"; route: MatchRoute }
  | { kind: "capture"; slot: PlayerSlot; device: DeviceChoice; handlers: CaptureHandlers };

function writerSlot(writer: WrestlerWriter): PlayerSlot | null {
  return writer.kind === "human" ? writer.slot : null;
}

function validateLayout(layout: WriterLayout, arity: number = layout.length): WrestlerWriter[] {
  if ((arity !== 2 && arity !== 4) || layout.length !== arity) throw new RangeError("Expected a two- or four-wrestler layout of the same arity.");
  const seen = new Set<PlayerSlot>();
  return Array.from(layout, writer => {
    if (writer?.kind === "idle") return { kind: "idle" };
    if (writer?.kind !== "human" || !PLAYER_SLOTS.includes(writer.slot) || seen.has(writer.slot)) {
      throw new RangeError("Every human writer must have a valid, unique player slot.");
    }
    seen.add(writer.slot);
    return { kind: "human", slot: writer.slot };
  });
}

class MatchRoute implements MatchInputSession {
  private layout: WrestlerWriter[];
  requested: WrestlerWriter[];
  phase: MatchInputPhase = "running";
  private readonly sources: PadSource[];
  private readonly invalidated = new Set<WrestlerIndex>();
  private readonly pointers = new Map<number, { slot: PlayerSlot; input: VirtualInput }>();
  private disposed = false;

  constructor(
    layout: WriterLayout,
    readonly listener: MenuListener,
    private readonly router: InputRouter,
  ) {
    this.layout = validateLayout(layout);
    this.requested = this.layout;
    this.sources = this.layout.map((_, index) => Object.freeze({ sample: () => {
      const slot = writerSlot(this.layout[index]);
      if (this.disposed || slot === null || !router.canSample(this, slot)) return EMPTY_PAD;
      return router.pads[slot].sample();
    } }));
  }

  sourceFor(index: WrestlerIndex): PadSource {
    const source = this.sources[index];
    if (!source) throw new RangeError("Wrestler index is outside this layout.");
    return source;
  }

  setWriters(layout: WriterLayout): void {
    const next = validateLayout(layout, this.layout.length);
    if (this.disposed) return;
    const slots = new Set<PlayerSlot>();
    for (let i = 0; i < next.length; i++) {
      const before = writerSlot(this.requested[i]);
      const after = writerSlot(next[i]);
      if (before === after) continue;
      this.invalidated.add(i as WrestlerIndex);
      if (before !== null) slots.add(before);
      if (after !== null) slots.add(after);
    }
    this.requested = next;
    if (this.router.isActive(this)) for (const slot of slots) this.router.invalidate(slot);
  }

  setPhase(phase: MatchInputPhase): void {
    if (this.disposed || phase === this.phase) return;
    this.phase = phase;
    this.reset();
  }

  reset(): void {
    if (this.disposed) return;
    for (let i = 0; i < this.layout.length; i++) this.invalidated.add(i as WrestlerIndex);
    if (this.router.isActive(this)) this.router.rearm();
  }

  rearmControls(): void {
    if (!this.disposed && this.router.isActive(this)) this.router.rearm(this);
  }

  prepareUpdate(): readonly WrestlerIndex[] {
    if (this.disposed) return [];
    this.layout = this.requested;
    const indices = [...this.invalidated].sort((a, b) => a - b);
    this.invalidated.clear();
    return indices;
  }

  clearSlot(slot: PlayerSlot, invalidateWriter = true): void {
    if (invalidateWriter) {
      for (let i = 0; i < this.layout.length; i++) {
        if (writerSlot(this.layout[i]) === slot || writerSlot(this.requested[i]) === slot) {
          this.invalidated.add(i as WrestlerIndex);
        }
      }
    }
    for (const [pointer, owner] of this.pointers) if (owner.slot === slot) this.pointers.delete(pointer);
  }

  setDebugInput(index: WrestlerIndex, input: VirtualInput, down: boolean, pointerId: number): void {
    this.releaseDebugPointer(pointerId);
    if (!down || this.disposed) return;
    const writer = this.requested[index];
    const slot = writer ? writerSlot(writer) : null;
    if (slot === null || !this.router.canSample(this, slot)) return;
    if (slot === 0 && input === "start" && this.phase === "running") {
      this.listener({ input });
      return;
    }
    this.pointers.set(pointerId, { slot, input });
    this.router.pads[slot].setInput(input, true, `debug:${pointerId}`);
  }

  releaseDebugPointer(pointerId: number): void {
    const owner = this.pointers.get(pointerId);
    if (!owner) return;
    this.pointers.delete(pointerId);
    this.router.pads[owner.slot].releaseSource(`debug:${pointerId}`);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.router.closeMatch(this);
    this.pointers.clear();
  }
}

export class InputRouter implements InputRouterApi {
  readonly pads = PLAYER_SLOTS.map(() => new VirtualPad());
  private readonly inventory = new Map<number, Connection>();
  private readonly retired = new Map<number, string>();
  private readonly slots: Record<PlayerSlot, DeviceStatus> = { 0: KEYBOARD_STATUS, 1: UNASSIGNED, 2: UNASSIGNED, 3: UNASSIGNED };
  private snapshot = this.snapshotDevices();
  private readonly subscribers = new Set<(snapshot: DeviceSnapshot) => void>();
  private readonly scopes: Scope[] = [];
  private readonly keys = new Map<string, VirtualInput | null>();
  private readonly pointers = new Map<number, Map<string, VirtualInput | null>>();
  private readonly deliveries = PLAYER_SLOTS.map(() => 0);
  private generation = 0;
  private scopeGeneration = 0;
  private frame: number | undefined;
  private unsubscribe: (() => void) | undefined;
  private focused = true;
  private foreground = true;

  constructor(private readonly env: InputRouterEnvironment = browser) {}

  start(): void {
    if (this.unsubscribe) return;
    this.focused = true;
    this.foreground = !this.env.hidden();
    const target = this.env.window;
    target.addEventListener("keydown", this.keyDown, true);
    target.addEventListener("keyup", this.keyUp, true);
    target.addEventListener("pointerdown", this.pointerDown, true);
    target.addEventListener("pointerup", this.pointerUp, true);
    target.addEventListener("pointercancel", this.pointerCancel, true);
    target.addEventListener("lostpointercapture", this.pointerCancel, true);
    target.addEventListener("blur", this.blur);
    target.addEventListener("focus", this.focus);
    target.addEventListener("gamepadconnected", this.gamepadConnected);
    target.addEventListener("gamepaddisconnected", this.gamepadDisconnected);
    this.env.document.addEventListener("visibilitychange", this.visibility);
    this.unsubscribe = subscribeMappings(changed => {
      for (const slot of changed) {
        this.invalidate(slot);
        this.cancelSlotCapture(slot, "mapping-changed");
      }
    });
    this.poll();
  }

  dispose(): void {
    if (!this.unsubscribe) return;
    this.unsubscribe();
    this.unsubscribe = undefined;
    if (this.frame !== undefined) this.env.cancelFrame(this.frame);
    this.frame = undefined;
    const target = this.env.window;
    target.removeEventListener("keydown", this.keyDown, true);
    target.removeEventListener("keyup", this.keyUp, true);
    target.removeEventListener("pointerdown", this.pointerDown, true);
    target.removeEventListener("pointerup", this.pointerUp, true);
    target.removeEventListener("pointercancel", this.pointerCancel, true);
    target.removeEventListener("lostpointercapture", this.pointerCancel, true);
    target.removeEventListener("blur", this.blur);
    target.removeEventListener("focus", this.focus);
    target.removeEventListener("gamepadconnected", this.gamepadConnected);
    target.removeEventListener("gamepaddisconnected", this.gamepadDisconnected);
    this.env.document.removeEventListener("visibilitychange", this.visibility);
    this.foreground = false;
    this.rearm();
    this.scopes.length = 0;
    this.keys.clear();
    this.pointers.clear();
    this.inventory.clear();
    this.retired.clear();
    for (const slot of PLAYER_SLOTS) this.slots[slot] = slot === 0 ? KEYBOARD_STATUS : UNASSIGNED;
    this.publishDevices();
    this.subscribers.clear();
  }

  devices(): DeviceSnapshot { return this.snapshot; }

  subscribeDevices(listener: (snapshot: DeviceSnapshot) => void): () => void {
    this.subscribers.add(listener);
    listener(this.snapshot);
    return () => { this.subscribers.delete(listener); };
  }

  assignDevice(slot: PlayerSlot, device: DeviceChoice | null): AssignmentResult {
    if (!PLAYER_SLOTS.includes(slot) || (device?.kind === "keyboard-mouse" && slot !== 0) || (!device && slot === 0)) {
      return { ok: false, reason: "unsupported", message: "Only P1 can use Keyboard & Mouse. P1 must have an assigned device." };
    }
    let next: DeviceStatus = device ? KEYBOARD_STATUS : UNASSIGNED;
    if (device?.kind === "gamepad") {
      const pad = this.inventory.get(device.index);
      if (!pad || !this.foreground || pad.device.id !== device.id || pad.device.generation !== device.generation) {
        return { ok: false, reason: "unavailable", message: "That gamepad connection is no longer available." };
      }
      const owner = this.owner(pad.device);
      if (owner !== null && owner !== slot) {
        return { ok: false, reason: "owned", owner, message: `Gamepad #${device.index + 1} is assigned to P${owner + 1}. Release it from P${owner + 1} first.` };
      }
      const current = this.slots[slot];
      if (current.state === "connected" && current.device === pad.device) return { ok: true };
      next = Object.freeze({ state: "connected", device: pad.device, label: pad.label });
    }
    if (this.slots[slot] !== next) {
      this.slots[slot] = next;
      this.invalidate(slot);
      this.cancelSlotCapture(slot, "device-changed");
      this.publishDevices();
    }
    return { ok: true };
  }

  openMenu(listener: MenuListener): () => void {
    return this.open({ kind: "menu", listener });
  }

  openCapture(slot: PlayerSlot, handlers: CaptureHandlers): (() => void) | null {
    const current = this.slots[slot];
    if (!this.foreground || current?.state !== "connected") return null;
    return this.open({ kind: "capture", slot, device: current.device, handlers });
  }

  beginMatch(layout: WriterLayout, onPauseInput: MenuListener): MatchInputSession {
    const route = new MatchRoute(layout, onPauseInput, this);
    this.open({ kind: "match", route });
    return route;
  }

  closeMatch(route: MatchRoute): void {
    const scope = this.scopes.find(scope => scope.kind === "match" && scope.route === route);
    if (scope) this.close(scope);
  }

  isActive(route: MatchRoute): boolean {
    const active = this.active;
    return active?.kind === "match" && active.route === route;
  }

  canSample(route: MatchRoute, slot: PlayerSlot): boolean {
    return this.foreground && this.isActive(route) && route.phase !== "paused" && this.slots[slot].state === "connected";
  }

  invalidate(slot: PlayerSlot, preserveWriters?: MatchRoute): void {
    this.deliveries[slot]++;
    this.pads[slot].clear();
    const current = this.slots[slot];
    if (current.state === "connected" && current.device.kind === "gamepad") {
      const connection = this.inventory.get(current.device.index);
      if (connection) connection.baseline = true;
    }
    if (slot === 0) {
      for (const key of this.keys.keys()) this.keys.set(key, null);
      for (const pointer of this.pointers.values()) for (const key of pointer.keys()) pointer.set(key, null);
    }
    for (const scope of this.scopes) {
      if (scope.kind === "match") scope.route.clearSlot(slot, scope.route !== preserveWriters);
    }
  }

  rearm(preserveWriters?: MatchRoute): void {
    this.scopeGeneration++;
    for (const slot of PLAYER_SLOTS) this.invalidate(slot, preserveWriters);
  }

  private get active(): Scope | undefined { return this.scopes.at(-1); }

  private open(scope: Scope): () => void {
    const current = this.active;
    if (current?.kind === "capture") this.cancelCapture(current, "cancel");
    this.scopes.push(scope);
    this.rearm();
    return () => this.close(scope);
  }

  private close(scope: Scope): void {
    const index = this.scopes.indexOf(scope);
    if (index < 0) return;
    if (this.active === scope) this.rearm();
    this.scopes.splice(index, 1);
  }

  private cancelCapture(scope: Extract<Scope, { kind: "capture" }>, reason: CaptureEnd): void {
    this.close(scope);
    scope.handlers.onCancel(reason);
  }

  private cancelSlotCapture(slot: PlayerSlot, reason: CaptureEnd): void {
    const scope = this.active;
    if (scope?.kind === "capture" && scope.slot === slot) this.cancelCapture(scope, reason);
  }

  private owner(device: GamepadChoice): PlayerSlot | null {
    // Disconnected slots reserve the pair, even if the connection generation changed.
    return PLAYER_SLOTS.find(slot => {
      const status = this.slots[slot];
      return status.state !== "unassigned" && status.device.kind === "gamepad" &&
        status.device.index === device.index && status.device.id === device.id;
    }) ?? null;
  }

  private snapshotDevices(): DeviceSnapshot {
    const gamepads = [...this.inventory.values()].sort((a, b) => a.device.index - b.device.index)
      .map(({ device, label, standard }) => Object.freeze({ device, label, standard, owner: this.owner(device) }));
    return Object.freeze({ slots: Object.freeze({ ...this.slots }), gamepads: Object.freeze(gamepads) });
  }

  private publishDevices(): void {
    this.snapshot = this.snapshotDevices();
    for (const listener of this.subscribers) listener(this.snapshot);
  }

  private drop(connection: Connection): void {
    const slot = this.owner(connection.device);
    this.inventory.delete(connection.device.index);
    if (slot === null) return;
    const current = this.slots[slot];
    if (current.state === "connected" && current.device === connection.device) {
      this.slots[slot] = Object.freeze({ state: "disconnected", device: connection.device, label: connection.label });
      this.invalidate(slot);
      this.cancelSlotCapture(slot, "device-changed");
    }
  }

  private gamepadConnected = (event: Event): void => {
    const pad = (event as GamepadEvent).gamepad;
    if (this.retired.get(pad.index) === pad.id) this.retired.delete(pad.index);
    if (this.foreground && this.register(pad)) this.publishDevices();
  };

  private gamepadDisconnected = (event: Event): void => {
    const pad = (event as GamepadEvent).gamepad;
    const current = this.inventory.get(pad.index);
    if (current && current.device.id !== pad.id) return;
    this.retired.set(pad.index, pad.id);
    if (current) {
      this.drop(current);
      this.publishDevices();
    }
  };

  private register(pad: GamepadSnapshot): boolean {
    if (!pad.connected || this.retired.get(pad.index) === pad.id) return false;
    const current = this.inventory.get(pad.index);
    if (current?.device.id === pad.id) return false;
    if (current) this.drop(current);
    const device = Object.freeze({ kind: "gamepad", index: pad.index, id: pad.id, generation: ++this.generation } as const);
    const label = `Gamepad #${pad.index + 1}${pad.id ? ` · ${pad.id}` : ""}`;
    this.inventory.set(pad.index, {
      device, label, standard: pad.mapping === "standard", baseline: true,
      blockedAxes: new Set(), blockedButtons: new Set(), digital: new Map(), sources: new Set(),
    });
    return true;
  }

  private poll = (): void => {
    if (this.foreground) {
      let snapshots: ArrayLike<GamepadSnapshot | null>;
      try { snapshots = this.env.gamepads(); } catch { snapshots = []; }
      const pads = new Map<number, GamepadSnapshot>();
      for (const pad of Array.from(snapshots)) if (pad?.connected) pads.set(pad.index, pad);
      let changed = false;
      for (const [index, id] of this.retired) if (pads.get(index)?.id !== id) this.retired.delete(index);
      for (const [index, connection] of this.inventory) if (pads.get(index)?.id !== connection.device.id) {
        this.drop(connection);
        changed = true;
      }
      for (const pad of pads.values()) if (this.register(pad)) changed = true;
      if (changed) this.publishDevices();
      // Capture a single scope/delivery snapshot for the display scan.
      const generation = this.scopeGeneration;
      const deliveries = [...this.deliveries];
      for (const [index, pad] of pads) {
        const connection = this.inventory.get(index);
        if (!connection) continue;
        const slot = this.owner(connection.device);
        if (slot === null) continue;
        const status = this.slots[slot];
        if (status.state !== "connected" || status.device !== connection.device) continue;
        if (generation !== this.scopeGeneration || deliveries[slot] !== this.deliveries[slot]) continue;
        this.scan(connection, pad, slot, () => generation === this.scopeGeneration && deliveries[slot] === this.deliveries[slot]);
      }
    }
    if (this.unsubscribe) this.frame = this.env.requestFrame(this.poll);
  };

  private scan(connection: Connection, pad: GamepadSnapshot, slot: PlayerSlot, current: () => boolean): void {
    const baseline = connection.baseline;
    connection.baseline = false;
    if (baseline) {
      connection.blockedButtons.clear();
      connection.blockedAxes.clear();
      connection.digital.clear();
      connection.sources.clear();
    }
    const active = new Set<string>();
    const digital = new Map<string, VirtualInput | null>();
    const previous = new Set(connection.digital.values());
    const emitted = new Set<VirtualInput>();
    const apply = (binding: string, strength: number, pressed: boolean) => {
      if (!current() || strength <= 0) return;
      const input = virtualInputForBinding(slot, binding);
      if (pressed) digital.set(binding, input);
      const rawEdge = pressed && !connection.digital.has(binding);
      const edge = rawEdge && input !== null && !previous.has(input) && !emitted.has(input);
      if (edge) emitted.add(input);
      const source = `gamepad:${connection.device.generation}:${binding}`;
      active.add(source);
      this.deliver(slot, connection.device, binding, strength, source, rawEdge, edge);
    };
    pad.buttons.forEach((button, index) => {
      const down = button.pressed || button.value >= 0.5;
      if (!down) connection.blockedButtons.delete(index);
      else if (baseline) connection.blockedButtons.add(index);
      if (down && !connection.blockedButtons.has(index)) apply(`gamepad:button:${index}`, 1, true);
    });
    pad.axes.forEach((raw, index) => {
      if (!Number.isFinite(raw)) { connection.blockedAxes.add(index); return; }
      const magnitude = Math.min(1, Math.abs(raw));
      if (magnitude <= REST) { connection.blockedAxes.delete(index); return; }
      if (baseline) connection.blockedAxes.add(index);
      if (!connection.blockedAxes.has(index)) {
        apply(`gamepad:axis:${index}:${raw > 0 ? "positive" : "negative"}`, magnitude, magnitude >= DIGITAL);
      }
    });
    if (!current()) return;
    for (const source of connection.sources) if (!active.has(source)) this.pads[slot].releaseSource(source);
    connection.sources = active;
    connection.digital = digital;
  }

  private visibility = (): void => { this.updateForeground(); };
  private blur = (): void => { this.focused = false; this.updateForeground(); };
  private focus = (): void => { this.focused = true; this.updateForeground(); };

  private updateForeground(): void {
    const next = this.focused && !this.env.hidden();
    if (next === this.foreground) return;
    this.foreground = next;
    this.rearm();
    if (!next) {
      this.keys.clear();
      this.pointers.clear();
      const scope = this.active;
      if (scope?.kind === "capture") this.cancelCapture(scope, "blur");
    }
  }

  private keyDown = (raw: Event): void => {
    const event = raw as KeyboardEvent;
    if (!this.foreground || event.isComposing) return;
    const binding = eventCode(event);
    const scope = this.active;
    if (scope?.kind === "capture" && scope.device.kind === "gamepad" && binding === "Escape") {
      if (!event.repeat) {
        this.keys.set(binding, null);
        event.preventDefault();
        this.cancelCapture(scope, "cancel");
      }
      return;
    }
    // Preserve native Tab and browser shortcuts in menus, including when a modifier itself is mapped.
    const menuShortcut = scope?.kind === "menu" && (
      event.ctrlKey && !binding.startsWith("Control") ||
      event.metaKey && !binding.startsWith("Meta") ||
      event.altKey && !binding.startsWith("Alt")
    );
    if (binding === "Tab" || menuShortcut) return;
    const keys = this.keys;
    if (event.repeat) {
      const input = keys.get(binding);
      if (input && scope?.kind === "menu" && scope.listener({ input, event })) event.preventDefault();
      return;
    }
    if (keys.has(binding)) return;
    this.nativeDown(binding, `keyboard:${binding}`, keys, event);
  };

  private keyUp = (raw: Event): void => {
    const binding = eventCode(raw as KeyboardEvent);
    this.keys.delete(binding);
    this.pads[0].releaseSource(`keyboard:${binding}`);
  };

  private pointerDown = (raw: Event): void => {
    const event = raw as PointerEvent;
    const binding = bindingForPointer(event);
    if (!this.foreground || !binding) return;
    const held = this.pointers.get(event.pointerId) ?? new Map();
    this.pointers.set(event.pointerId, held);
    if (!held.has(binding)) this.nativeDown(binding, `mouse:${event.pointerId}:${binding}`, held, event);
  };

  private pointerUp = (raw: Event): void => {
    const event = raw as PointerEvent;
    const binding = bindingForPointer(event);
    if (!binding) return;
    const held = this.pointers.get(event.pointerId);
    held?.delete(binding);
    if (!held?.size) this.pointers.delete(event.pointerId);
    this.pads[0].releaseSource(`mouse:${event.pointerId}:${binding}`);
  };

  private pointerCancel = (raw: Event): void => {
    const pointer = (raw as PointerEvent).pointerId;
    const held = this.pointers.get(pointer);
    if (held) for (const binding of held.keys()) this.pads[0].releaseSource(`mouse:${pointer}:${binding}`);
    this.pointers.delete(pointer);
    const scope = this.active;
    if (scope?.kind === "match") scope.route.releaseDebugPointer(pointer);
  };

  private nativeDown(
    binding: string, source: string, held: Map<string, VirtualInput | null>, event: KeyboardEvent | PointerEvent,
  ): void {
    const scope = this.active;
    const target = typeof Element !== "undefined" && event.target instanceof Element ? event.target : null;
    held.set(binding, null);
    if (this.slots[0] !== KEYBOARD_STATUS) return;
    if ("pointerId" in event) {
      if (scope?.kind === "capture" ? target?.closest("[data-capture-cancel]") : isInteractivePointerTarget(event)) return;
    } else if (scope?.kind === "match" && target?.closest("input, select, textarea, [contenteditable='true']")) return;
    const input = virtualInputForBinding(0, binding);
    const edge = input !== null && ![this.keys, ...this.pointers.values()].some(map => [...map.values()].includes(input));
    held.set(binding, input);
    this.deliver(0, KEYBOARD, binding, 1, source, true, edge, event);
  }

  private deliver(
    slot: PlayerSlot, device: DeviceChoice, binding: string, strength: number, source: string,
    rawEdge: boolean, logicalEdge: boolean, event?: KeyboardEvent | PointerEvent,
  ): void {
    const scope = this.active;
    if (scope?.kind === "capture") {
      if (scope.slot === slot && scope.device === device && rawEdge) {
        event?.preventDefault();
        event?.stopImmediatePropagation();
        this.close(scope);
        scope.handlers.onBinding(binding, device);
      }
      return;
    }
    const input = virtualInputForBinding(slot, binding);
    if (!scope || !input) return;
    if (scope.kind === "menu") {
      if (slot === 0 && logicalEdge && scope.listener({ input, event })) event?.preventDefault();
      return;
    }
    const { route } = scope;
    if (route.phase === "paused" || (route.phase === "running" && slot === 0 && input === "start")) {
      if (slot === 0 && logicalEdge && route.listener({ input, event })) event?.preventDefault();
      return;
    }
    if (!route.requested.some(writer => writerSlot(writer) === slot)) return;
    this.pads[slot].setResolvedStrength(input, strength, source);
    event?.preventDefault();
  }
}

export const inputRouter: InputRouterApi = new InputRouter();
