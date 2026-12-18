/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/controls.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindInput, conflictForBinding, controlForBinding, exportMapping,
  keysForControl, loadSavedBindings, resetBindings, STORAGE_KEY, PAD_CONTROLS, applyPlayerMappings,
  defaultMapping, defaultPlayerMappings, exportPlayerMappings, mappingRevision, resetGamepadBindings,
  setPlayerMappingsPersistence, subscribeMappings,
} from "../src/data/controls";
import { virtualInputFor, virtualInputForBinding } from "../src/game/VirtualController";

describe("controller bindings", () => {
  let saved: Map<string, string>;

  beforeEach(() => {
    saved = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
    resetBindings();
  });

  it("moves an occupied binding and updates virtual navigation", () => {
    expect(conflictForBinding("a", "ArrowUp")).toBe("controlStickUp");
    expect(bindInput("a", "ArrowUp").displaced).toBe("controlStickUp");
    expect(keysForControl("controlStickUp")).toEqual(["gamepad:axis:1:negative"]);
    expect(controlForBinding("KeyK")).toBeNull();
    expect(virtualInputForBinding("ArrowUp")).toBe("a");
    expect(JSON.parse(saved.get(STORAGE_KEY)!).bindings.a).toEqual(["ArrowUp"]);
  });

  it.each(["mouse:0", "gamepad:button:2", "gamepad:axis:1:negative"])(
    "routes a rebound %s input", (binding) => {
      bindInput("dpadUp", binding);
      expect(virtualInputForBinding(binding)).toBe("up");
    },
  );

  it("uses the rebound B input instead of keeping KeyL as back", () => {
    bindInput("b", "KeyX");
    expect(virtualInputFor({ code: "KeyL", key: "l" } as KeyboardEvent)).toBeNull();
    expect(virtualInputFor({ code: "Escape", key: "Escape" } as KeyboardEvent)).toBeNull();
    expect(virtualInputForBinding("KeyX")).toBe("b");
  });

  it("loads partial saves while preserving deliberate unbinding and new defaults", () => {
    saved.set(STORAGE_KEY, JSON.stringify({ bindings: {
      a: ["mouse:0", 42], b: [], unknownControl: ["KeyV"],
    } }));
    loadSavedBindings();
    expect(keysForControl("a")).toEqual(["mouse:0"]);
    expect(keysForControl("b")).toEqual([]);
    expect(keysForControl("dpadUp")).toEqual(["gamepad:button:12", "KeyW"]);
    expect(keysForControl("controlStickUp")).toEqual(["gamepad:axis:1:negative", "ArrowUp"]);
    expect(controlForBinding("KeyV")).toBeNull();
  });

  it("ignores malformed saved JSON", () => {
    const defaults = exportMapping();
    saved.set(STORAGE_KEY, "{broken");
    expect(() => loadSavedBindings()).not.toThrow();
    expect(exportMapping()).toEqual(defaults);
  });

  it("restores defaults and clears saved overrides", () => {
    bindInput("a", "mouse:0");
    resetBindings();
    expect(virtualInputForBinding("KeyK")).toBe("a");
    expect(virtualInputForBinding("mouse:0")).toBeNull();
    expect(saved.has(STORAGE_KEY)).toBe(false);
  });
});

describe("per-player mappings", () => {
  beforeEach(() => applyPlayerMappings(defaultPlayerMappings()));

  it("gives all 18 controls independent Standard Gamepad arrays and P1 exact default bindings", () => {
    const mappings = defaultPlayerMappings();
    const expectedGamepad = [
      "button:12", "button:13", "button:14", "button:15",
      "axis:1:negative", "axis:1:positive", "axis:0:negative", "axis:0:positive",
      "axis:3:negative", "axis:3:positive", "axis:2:negative", "axis:2:positive",
      "button:0", "button:1", "button:6", "button:9", "button:4", "button:5",
    ];
    const expectedKeyboard = [
      "KeyW", "KeyS", "KeyA", "KeyD",
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      "Semicolon", "Period", "Comma", "Slash",
      "KeyK", "KeyL", "Space", "Enter", "BracketLeft", "BracketRight",
    ];
    for (const [index, control] of PAD_CONTROLS.entries()) {
      const raw = `gamepad:${expectedGamepad[index]}`;
      expect(mappings[0].bindings[control]).toEqual([raw, expectedKeyboard[index]]);
      expect(defaultMapping().bindings[control]).toEqual([raw, expectedKeyboard[index]]);
      for (const slot of [1, 2, 3] as const) expect(mappings[slot].bindings[control]).toEqual([raw]);
      expect(mappings[1].bindings[control]).not.toBe(mappings[2].bindings[control]);
    }
    mappings[1].bindings.a.length = 0;
    expect(mappings[2].bindings.a).toEqual(["gamepad:button:0"]);
  });

  it("updates just the edited slot, retains the other P1 family and saves once before publishing", () => {
    const original = exportPlayerMappings();
    const listener = vi.fn();
    const persist = vi.fn();
    const stop = subscribeMappings(listener);
    setPlayerMappingsPersistence(persist);
    try {
      expect(conflictForBinding(1, "a", "gamepad:button:1")).toBe("b");
      bindInput(1, "a", "gamepad:button:1");
      expect(persist).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledExactlyOnceWith([1]);
      expect(exportMapping(1).bindings.b).toEqual([]);
      expect(exportMapping(0)).toEqual(original[0]);
      expect(exportMapping(2)).toEqual(original[2]);
      expect(virtualInputForBinding(2, "gamepad:button:1")).toBe("b");

      bindInput(0, "a", "KeyF");
      expect(keysForControl(0, "a")).toEqual(["gamepad:button:0", "KeyF"]);
      bindInput(0, "a", "gamepad:button:3");
      expect(keysForControl(0, "a")).toEqual(["KeyF", "gamepad:button:3"]);
      resetGamepadBindings();
      expect(keysForControl(0, "a")).toEqual(["KeyF", "gamepad:button:0"]);
      resetBindings(1);
      expect(exportMapping(1)).toEqual(original[1]);
    } finally {
      setPlayerMappingsPersistence(null);
      stop();
    }
  });

  it("preserves schema and explicit empties across hydration and aborts a rejected write", () => {
    const next = exportPlayerMappings();
    next[0].$schema = "kept-schema.json";
    next[0].bindings.l = [];
    const untouched = mappingRevision(1);
    applyPlayerMappings(next);
    expect(exportMapping(0)).toEqual(next[0]);
    expect(mappingRevision(1)).toBe(untouched);
    setPlayerMappingsPersistence(() => { throw new Error("Settings invalid"); });
    try {
      expect(() => bindInput(1, "l", "gamepad:button:3")).toThrow("Settings invalid");
      expect(mappingRevision(1)).toBe(untouched);
      expect(exportMapping(1)).toEqual(next[1]);
    } finally {
      setPlayerMappingsPersistence(null);
    }
  });
});
