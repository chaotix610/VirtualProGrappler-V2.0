import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyPlayerMappings, bindInput, defaultPlayerMappings } from "../src/data/controls";
import { InputRouter, type GamepadChoice, type InputRouterEnvironment, type MenuListener, type WriterLayout } from "../src/game/InputRouter";
import { BUTTON } from "../src/game/combat/input/buttons";
import { EMPTY_PAD } from "../src/game/combat/input/inputWords";

const human = (slot: 0 | 1 | 2 | 3) => ({ kind: "human", slot } as const);
const idle = { kind: "idle" } as const;
const pair = [human(0), human(1)] as const;
const ignore: MenuListener = () => false;

function gamepad(index: number, id = "Twin controller") {
  return {
    index, id, mapping: "standard", connected: true,
    buttons: Array.from({ length: 17 }, (): { value: number; pressed: boolean; touched: boolean } => ({ value: 0, pressed: false, touched: false })),
    axes: [0, 0, 0, 0],
  } satisfies NonNullable<ReturnType<InputRouterEnvironment["gamepads"]>[number]>;
}

const routers: InputRouter[] = [];
function setup() {
  let frame: FrameRequestCallback | undefined;
  let hidden = false;
  const window = new EventTarget();
  const document = new EventTarget();
  const snapshots: (ReturnType<typeof gamepad> | null)[] = [null, null, null, null];
  const provider = vi.fn(() => snapshots.map(pad => pad && { ...pad }));
  const router = new InputRouter({
    window, document, hidden: () => hidden, gamepads: provider,
    requestFrame(callback) { frame = callback; return 1; },
    cancelFrame() { frame = undefined; },
  });
  routers.push(router);
  router.start();
  const poll = () => { frame?.(0); };
  function dispatch(type: string, props: object = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    window.dispatchEvent(event);
    return event;
  }
  return {
    router, snapshots, provider, poll, dispatch,
    key: (type: "keydown" | "keyup", code: string, repeat = false) => dispatch(type, { code, key: code, repeat }),
    device: (index: number): GamepadChoice => router.devices().gamepads.find(pad => pad.device.index === index)!.device,
    hide(value: boolean) { hidden = value; document.dispatchEvent(new Event("visibilitychange")); },
  };
}

beforeEach(() => applyPlayerMappings(defaultPlayerMappings()));
afterEach(() => { routers.splice(0).forEach(router => router.dispose()); });

describe("session device ownership", () => {
  it("uses sparse browser indices, separates identical IDs and rejects duplicate owners without changing the snapshot", () => {
    const f = setup();
    const changed = vi.fn();
    f.router.subscribeDevices(changed);
    expect(f.router.devices().slots[0].label).toBe("Keyboard & Mouse");
    f.snapshots[1] = gamepad(1);
    f.snapshots[3] = gamepad(3);
    f.poll();
    expect(f.router.devices().gamepads.map(pad => pad.label)).toEqual([
      "Gamepad #2 · Twin controller", "Gamepad #4 · Twin controller",
    ]);
    expect(f.router.assignDevice(1, f.device(3))).toEqual({ ok: true });
    const prior = f.router.devices();
    expect(Object.isFrozen(prior.gamepads[0].device)).toBe(true);
    expect(f.router.assignDevice(0, f.device(3))).toMatchObject({ ok: false, owner: 1, message: expect.stringContaining("P2") });
    expect(f.router.assignDevice(1, { kind: "keyboard-mouse" })).toMatchObject({ reason: "unsupported" });
    expect(f.router.assignDevice(0, null)).toMatchObject({ reason: "unsupported" });
    expect(f.router.assignDevice(1, f.device(3))).toEqual({ ok: true });
    f.poll();
    expect(f.router.devices()).toBe(prior);
    expect(changed).toHaveBeenCalledTimes(3);
    expect(f.router.assignDevice(1, null)).toEqual({ ok: true });
    expect(f.router.assignDevice(0, f.device(3))).toEqual({ ok: true });
  });

  it("retires a disconnected generation, reserves its pair and requires an explicit rejoin", () => {
    const f = setup();
    const pad = gamepad(1);
    f.snapshots[1] = pad;
    f.poll();
    const old = f.device(1);
    f.router.assignDevice(1, old);
    const game = f.router.beginMatch(pair, ignore);
    f.poll();
    pad.buttons[0].pressed = true;
    f.poll();
    game.prepareUpdate();
    expect(game.sourceFor(1).sample().down).toBe(BUTTON.A);

    f.dispatch("gamepaddisconnected", { gamepad: pad });
    expect(game.sourceFor(1).sample()).toBe(EMPTY_PAD);
    expect(game.prepareUpdate()).toEqual([1]);
    f.poll();
    expect(f.router.devices().gamepads).toHaveLength(0); // stale browser snapshot
    expect(f.router.devices().slots[1]).toMatchObject({ state: "disconnected", device: old });
    expect(f.router.assignDevice(1, old)).toMatchObject({ reason: "unavailable" });

    f.dispatch("gamepadconnected", { gamepad: pad });
    const rejoined = f.device(1);
    expect(rejoined.generation).not.toBe(old.generation);
    expect(f.router.devices().gamepads[0].owner).toBe(1);
    expect(f.router.assignDevice(2, rejoined)).toMatchObject({ reason: "owned", owner: 1 });
    f.poll();
    expect(game.sourceFor(1).sample()).toBe(EMPTY_PAD);
    f.router.assignDevice(1, rejoined);
    f.poll();
    expect(game.sourceFor(1).sample().down).toBe(0);
    pad.buttons[0].pressed = false;
    f.poll();
    pad.buttons[0].pressed = true;
    f.poll();
    expect(game.sourceFor(1).sample()).toMatchObject({ down: BUTTON.A, pressed: BUTTON.A });
  });

  it("handles index reuse, new enumeration indices, hidden polling and a denied API", () => {
    const f = setup();
    f.snapshots[1] = gamepad(1);
    f.poll();
    f.router.assignDevice(1, f.device(1));
    const connected = f.router.devices();
    f.hide(true);
    f.snapshots.fill(null);
    f.poll();
    expect(f.router.devices()).toBe(connected);
    f.snapshots[1] = gamepad(1, "Replacement");
    f.snapshots[3] = gamepad(3);
    f.hide(false);
    f.poll();
    expect(f.router.devices().slots[1].state).toBe("disconnected");
    expect(f.router.devices().gamepads.map(pad => pad.owner)).toEqual([null, null]);
    f.provider.mockImplementation(() => { throw new DOMException("Gamepads denied", "SecurityError"); });
    f.poll();
    expect(f.router.devices().gamepads).toEqual([]);
    const listener = vi.fn(() => true);
    f.router.openMenu(listener);
    f.key("keydown", "Enter");
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ input: "a" }));
    f.router.dispose();
    f.key("keyup", "Enter");
    f.key("keydown", "Enter");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("match input boundaries", () => {
  it("freezes stable sources, routes identical raw buttons independently and preserves short native edges", () => {
    const f = setup();
    const p2 = gamepad(1), p3 = gamepad(3);
    f.snapshots[1] = p2;
    f.snapshots[3] = p3;
    f.poll();
    f.router.assignDevice(1, f.device(1));
    f.router.assignDevice(2, f.device(3));
    bindInput(2, "b", "gamepad:button:0");
    const game = f.router.beginMatch([human(0), human(1), human(2), idle], ignore);
    const p1Source = game.sourceFor(0);
    expect(game.sourceFor(0)).toBe(p1Source);
    expect(() => game.setWriters(pair)).toThrow(RangeError);
    expect(() => game.setWriters([human(1), human(1), idle, idle])).toThrow(RangeError);
    expect(() => game.sourceFor(4 as never)).toThrow(RangeError);
    expect(() => f.router.beginMatch([idle] as unknown as WriterLayout, ignore)).toThrow(RangeError);
    f.poll();
    f.key("keydown", "Enter");
    f.key("keyup", "Enter");
    p2.buttons[0].pressed = p3.buttons[0].pressed = true;
    f.poll();
    f.router.devices();
    game.prepareUpdate();
    expect(p1Source.sample()).toMatchObject({ down: 0, pressed: BUTTON.A });
    expect(game.sourceFor(1).sample()).toMatchObject({ down: BUTTON.A, pressed: BUTTON.A });
    expect(game.sourceFor(2).sample()).toMatchObject({ down: BUTTON.B, pressed: BUTTON.B });
    expect(game.sourceFor(3).sample()).toBe(EMPTY_PAD);
    expect(p1Source.sample()).toMatchObject({ down: 0, pressed: 0 });

    game.setWriters([idle, human(1), human(2), human(0)]);
    f.key("keydown", "ArrowLeft");
    expect(game.prepareUpdate()).toEqual([0, 3]);
    expect(p1Source.sample()).toBe(EMPTY_PAD);
    expect(game.sourceFor(1).sample().down).toBe(BUTTON.A);
    expect(game.sourceFor(3).sample()).toMatchObject({ down: BUTTON.LEFT, pressed: BUTTON.LEFT });
    game.dispose();
    expect(game.sourceFor(3).sample()).toBe(EMPTY_PAD);
  });

  it("quarantines a trigger and whole axes across a boundary until released and finitely centered", () => {
    const f = setup();
    const pad = gamepad(1);
    pad.buttons[6].value = 0.8;
    pad.axes[0] = 0.8;
    pad.axes[1] = NaN;
    f.snapshots[1] = pad;
    f.poll();
    f.router.assignDevice(1, f.device(1));
    const game = f.router.beginMatch(pair, ignore);
    const source = game.sourceFor(1);
    f.poll();
    expect(source.sample()).toEqual(EMPTY_PAD);
    pad.axes[0] = -0.8;
    pad.axes[1] = 1;
    f.poll();
    expect(source.sample()).toEqual(EMPTY_PAD);
    pad.axes = [0.125, -0.125, 0, 0];
    pad.buttons[6].value = 0.49;
    f.poll();
    pad.axes[0] = -0.525;
    pad.axes[1] = -0.525;
    pad.buttons[6].value = 0.5;
    f.poll();
    expect(source.sample()).toEqual({ down: BUTTON.Z, pressed: BUTTON.Z, stick: { x: -42, y: 42 } });
    f.poll();
    expect(source.sample().pressed).toBe(0);
    game.setPhase("stepping");
    f.poll();
    expect(source.sample()).toEqual(EMPTY_PAD);
  });

  it("isolates P1 pause, active captures and menu scopes, and rejects held or repeated native input", () => {
    const f = setup();
    const pad = gamepad(1);
    f.snapshots[1] = pad;
    f.poll();
    f.router.assignDevice(1, f.device(1));
    const menu = vi.fn(() => true);
    const closeMenu = f.router.openMenu(menu);
    const pauses = vi.fn(({ input }: Parameters<MenuListener>[0]) => {
      if (input !== "start") return false;
      game.setPhase(pauses.mock.calls.length === 1 ? "paused" : "running");
      return true;
    });
    const game = f.router.beginMatch(pair, pauses);
    f.poll();
    pad.buttons[9].pressed = true;
    f.poll();
    game.prepareUpdate();
    expect(game.sourceFor(1).sample().pressed).toBe(BUTTON.START);
    expect(pauses).not.toHaveBeenCalled();
    expect(f.key("keydown", "Space").defaultPrevented).toBe(true);
    expect(game.sourceFor(0).sample()).toBe(EMPTY_PAD);
    expect(f.key("keydown", "Space", true).defaultPrevented).toBe(false);
    f.key("keyup", "Space");
    f.key("keydown", "Space");
    f.key("keyup", "Space");
    expect(pauses).toHaveBeenCalledTimes(2);
    f.poll();
    expect(game.sourceFor(1).sample()).toEqual(EMPTY_PAD);

    const onBinding = vi.fn(), onCancel = vi.fn();
    f.router.openCapture(1, { onBinding, onCancel });
    f.poll();
    f.key("keydown", "Enter");
    expect(onBinding).not.toHaveBeenCalled();
    expect(game.sourceFor(0).sample()).toBe(EMPTY_PAD);
    pad.buttons[9].pressed = false;
    f.poll();
    pad.buttons[0].pressed = true;
    pad.buttons[1].pressed = true;
    f.poll();
    expect(onBinding).toHaveBeenCalledExactlyOnceWith("gamepad:button:0", f.device(1));
    expect(game.sourceFor(1).sample()).toEqual(EMPTY_PAD);
    f.router.openCapture(1, { onBinding, onCancel });
    f.key("keydown", "Escape");
    expect(onCancel).toHaveBeenCalledWith("cancel");
    game.dispose();
    f.key("keydown", "Enter", true);
    expect(menu).not.toHaveBeenCalled();
    f.key("keyup", "Enter");
    f.key("keydown", "Enter");
    expect(menu).toHaveBeenCalledTimes(1);
    closeMenu();
  });

  it("releases mouse/debug pointers by owner and allows new gestures after a missed release on blur", () => {
    const f = setup();
    bindInput(0, "a", "mouse:0");
    const game = f.router.beginMatch([human(0), idle], ignore);
    const source = game.sourceFor(0);
    game.prepareUpdate();
    f.dispatch("pointerdown", { pointerId: 1, pointerType: "mouse", button: 0 });
    game.setDebugInput(0, "b", true, 2);
    expect(source.sample().down).toBe(BUTTON.A | BUTTON.B);
    f.dispatch("pointercancel", { pointerId: 1 });
    expect(source.sample().down).toBe(BUTTON.B);
    game.releaseDebugPointer(2);
    f.key("keydown", "ArrowUp");
    expect(source.sample().down).toBe(BUTTON.UP);
    f.dispatch("blur");
    expect(source.sample()).toBe(EMPTY_PAD);
    f.dispatch("focus");
    game.prepareUpdate();
    f.key("keydown", "ArrowUp", true);
    expect(source.sample()).toEqual(EMPTY_PAD);
    f.key("keydown", "ArrowUp");
    expect(source.sample().pressed).toBe(BUTTON.UP);
  });

  it("cancels captured input on mapping change, device change and blur", () => {
    const f = setup();
    const pad = gamepad(3);
    f.snapshots[3] = pad;
    f.poll();
    f.router.assignDevice(1, f.device(3));
    const handlers = { onBinding: vi.fn(), onCancel: vi.fn() };
    f.router.openCapture(1, handlers);
    bindInput(1, "a", "gamepad:button:2");
    f.router.openCapture(1, handlers);
    f.dispatch("gamepaddisconnected", { gamepad: pad });
    f.router.openCapture(0, handlers);
    f.dispatch("blur");
    expect(handlers.onCancel.mock.calls).toEqual([["mapping-changed"], ["device-changed"], ["blur"]]);
    expect(handlers.onBinding).not.toHaveBeenCalled();
    expect(f.router.openCapture(1, handlers)).toBeNull();
  });
});
