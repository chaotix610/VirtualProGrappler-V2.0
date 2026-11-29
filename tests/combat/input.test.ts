/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/combat/input.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bindInput, resetBindings } from "../../src/data/controls";
import { Wrestler } from "../../src/game/combat/Wrestler";
import { VirtualPad, connectVirtualController } from "../../src/game/VirtualController";
import { BUTTON, stickAxis } from "../../src/game/combat/input/buttons";
import { EMPTY_PAD, InputHistory } from "../../src/game/combat/input/inputWords";

beforeEach(() => resetBindings());

describe("combat input words (MOVE-SYSTEM §3)", () => {
  it("records a press and release entirely between updates without inventing held time", () => {
    const pad = new VirtualPad(), history = new InputHistory();
    pad.setInput("a", true); pad.setInput("a", false);
    const first = history.sample(pad.sample());
    expect(first.down).toBe(0);
    expect(first.pressed).toBe(BUTTON.A);
    expect(first.tapHold(BUTTON.A)).toBe("tap");
    expect(first.heldUpdates(BUTTON.A)).toBe(0);
    expect(first.recent).toBe(BUTTON.A);
    const second = history.sample(pad.sample());
    expect(second.pressed).toBe(0);
    expect(second.recent).toBe(BUTTON.A);
    expect(history.sample(pad.sample()).recent).toBe(0);
  });

  it.each(["a", "b", "cUp"] as const)("classifies %s as hold on update 8, not 7", input => {
    const pad = new VirtualPad(), history = new InputHistory();
    const bit = input === "a" ? BUTTON.A : input === "b" ? BUTTON.B : BUTTON.C_UP;
    pad.setInput(input, true);
    for (let tick = 1; tick <= 7; tick++) {
      const words = history.sample(pad.sample());
      expect(words.tapHold(bit)).toBe("pending");
      expect(words.heldUpdates(bit)).toBe(tick);
      expect(words.pressed).toBe(tick === 1 ? bit : 0);
    }
    const held = history.sample(pad.sample());
    expect(held.tapHold(bit)).toBe("hold");
    expect(held.heldUpdates(bit)).toBe(8);
    pad.setInput(input, false);
    expect(history.sample(pad.sample()).tapHold(bit)).toBe("hold");
  });

  it("resets a wrestler's current words and tap/hold history without sampling", () => {
    const pad = new VirtualPad();
    const wrestler = new Wrestler(0, { source: pad });
    pad.setInput("b", true);
    pad.setStick(0.8, -0.6);
    wrestler.sampleInput();
    wrestler.sampleInput();
    const prior = wrestler.pad;
    expect(prior.down).toBe(BUTTON.B);
    expect(prior.stick.tilted).toBe(true);
    pad.clear();
    wrestler.resetInput();
    expect(wrestler.input.sampleCount).toBe(2);
    expect(wrestler.input.history).toEqual(Array(10).fill(EMPTY_PAD));
    expect(wrestler.pad).toMatchObject({ down: 0, downLast: 0, pressed: 0, recent: 0, stick: { x: 0, y: 0, tilted: false } });
    expect(wrestler.pad.tapHold(BUTTON.B)).toBe("pending");
    expect(wrestler.pad.heldUpdates(BUTTON.B)).toBe(0);
    expect(wrestler.pad.pressAge(BUTTON.B)).toBe(Infinity);
    wrestler.sampleInput();
    expect(wrestler.pad.tapHold(BUTTON.B)).toBe("pending");
    expect(prior.heldUpdates(BUTTON.B)).toBe(2);
  });

  it("keeps 10 samples, expires press ages, and preserves old input-word values", () => {
    const pad = new VirtualPad(), history = new InputHistory();
    pad.setInput("l", true);
    const first = history.sample(pad.sample());
    pad.setInput("l", false);
    for (let age = 1; age <= 9; age++) expect(history.sample(pad.sample()).pressAge(BUTTON.L)).toBe(age);
    expect(history.history).toHaveLength(10);
    expect(history.sample(pad.sample()).pressAge(BUTTON.L)).toBe(Infinity);
    expect(first.pressed).toBe(BUTTON.L);
    expect(first.heldUpdates(BUTTON.L)).toBe(1);
    expect(first.pressAge(BUTTON.L)).toBe(0);
  });

  it("treats release after seven held samples as a tap and starts a new hold window", () => {
    const pad = new VirtualPad(), history = new InputHistory();
    pad.setInput("b", true);
    for (let i = 0; i < 7; i++) history.sample(pad.sample());
    pad.setInput("b", false);
    expect(history.sample(pad.sample()).tapHold(BUTTON.B)).toBe("tap");
    pad.setInput("b", true);
    const words = history.sample(pad.sample());
    expect(words.tapHold(BUTTON.B)).toBe("pending");
    expect(words.heldUpdates(BUTTON.B)).toBe(1);
  });

  it("gives the newest held opposing direction priority and restores an older held one", () => {
    const pad = new VirtualPad();
    pad.setInput("left", true); pad.setInput("up", true); pad.setInput("right", true);
    expect(pad.sample().down).toBe(BUTTON.RIGHT | BUTTON.UP);
    pad.setInput("right", false);
    expect(pad.sample().down).toBe(BUTTON.LEFT | BUTTON.UP);
    pad.setInput("down", true);
    expect(pad.sample().down).toBe(BUTTON.LEFT | BUTTON.DOWN);
  });

  it("aggregates multiple sources and ignores repeated down events", () => {
    const pad = new VirtualPad();
    pad.setInput("a", true, "keyboard");
    expect(pad.sample().pressed).toBe(BUTTON.A);
    pad.setInput("a", true, "keyboard"); pad.setInput("a", true, "gamepad");
    expect(pad.sample().pressed).toBe(0);
    pad.releaseSource("keyboard");
    expect(pad.sample().down).toBe(BUTTON.A);
    pad.releaseSource("gamepad");
    expect(pad.sample().down).toBe(0);
  });

  it("routes current mappings and releases a source even if rebound while held", () => {
    const pad = new VirtualPad();
    bindInput("a", "KeyX");
    expect(pad.setBinding("KeyX", true, "key")).toBe(true);
    expect(pad.sample().down).toBe(BUTTON.A);
    bindInput("b", "KeyX");
    pad.setBinding("KeyX", false, "key");
    expect(pad.sample().down).toBe(0);
    pad.setBinding("KeyX", true, "key");
    expect(pad.sample().pressed).toBe(BUTTON.B);
  });

  it("scales analog axes symmetrically, preserves digital 100%, and tilts past 41", () => {
    expect(stickAxis(1)).toBe(80); expect(stickAxis(-1)).toBe(-80);
    expect(stickAxis(0.00625)).toBe(1); expect(stickAxis(-0.00625)).toBe(-1);
    const pad = new VirtualPad(), history = new InputHistory();
    pad.setStick(41 / 80, -41 / 80);
    expect(history.sample(pad.sample()).stick).toEqual({ x: 41, y: -41, tilted: false });
    pad.setStick(42 / 80, 0);
    expect(history.sample(pad.sample()).stick).toEqual({ x: 42, y: 0, tilted: true });
    pad.setInput("stickLeft", true);
    expect(history.sample(pad.sample()).stick).toEqual({ x: -80, y: 0, tilted: true });
  });

  it("retains analog gamepad strength below the menu's digital axis threshold", () => {
    bindInput("controlStickRight", "gamepad:axis:0:positive");
    bindInput("controlStickLeft", "gamepad:axis:0:negative");
    const pad = new VirtualPad(), history = new InputHistory();
    pad.updateGamepad({ axes: [0.525], buttons: [] });
    expect(history.sample(pad.sample()).stick).toEqual({ x: 42, y: 0, tilted: true });
    pad.updateGamepad({ axes: [-1], buttons: [] });
    expect(pad.sample().stick.x).toBe(-80);
    pad.updateGamepad(null);
    expect(pad.sample().stick.x).toBe(0);
  });

  it("clears held state and pending edges on blur/disposal", () => {
    const pad = new VirtualPad();
    pad.setInput("a", true); pad.setStick(1, 1); pad.clear();
    expect(pad.sample()).toEqual(EMPTY_PAD);
  });

  it("rejects malformed virtual snapshots", () => {
    const history = new InputHistory();
    expect(() => history.sample({ ...EMPTY_PAD, down: 0x0040 })).toThrow(RangeError);
    expect(() => history.sample({ ...EMPTY_PAD, stick: { x: 81, y: 0 } })).toThrow(RangeError);
    expect(() => history.sample({ ...EMPTY_PAD, stick: { x: 0.5, y: 0 } })).toThrow(RangeError);
  });
});

describe("browser-to-virtual-pad adapter", () => {
  it("captures short keyboard presses and detaches all input on disposal", () => {
    const events = new EventTarget();
    vi.stubGlobal("window", events);
    vi.stubGlobal("Element", class {});
    vi.stubGlobal("navigator", { getGamepads: () => [] });
    const request = vi.fn(() => 1), cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", request);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const key = (type: string, repeat = false) => {
      const event = new Event(type, { cancelable: true });
      Object.defineProperties(event, { code: { value: "Enter" }, key: { value: "Enter" }, repeat: { value: repeat } });
      events.dispatchEvent(event);
    };
    const pad = new VirtualPad();
    const disconnect = connectVirtualController(pad);
    key("keydown"); key("keyup");
    expect(pad.sample()).toMatchObject({ down: 0, pressed: BUTTON.A });
    key("keydown"); pad.sample(); key("keydown", true);
    expect(pad.sample().pressed).toBe(0);
    events.dispatchEvent(new Event("blur"));
    expect(pad.sample()).toEqual(EMPTY_PAD);
    disconnect(); key("keydown");
    expect(pad.sample()).toEqual(EMPTY_PAD);
    expect(cancel).toHaveBeenCalledWith(1);
  });
});
