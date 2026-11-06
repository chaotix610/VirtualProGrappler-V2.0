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
  keysForControl, loadSavedBindings, resetBindings, STORAGE_KEY,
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
    expect(conflictForBinding("a", "ArrowUp")).toBe("dpadUp");
    expect(bindInput("a", "ArrowUp").displaced).toBe("dpadUp");
    expect(keysForControl("dpadUp")).toEqual([]);
    expect(controlForBinding("Enter")).toBeNull();
    expect(virtualInputForBinding("ArrowUp")).toBe("a");
    expect(JSON.parse(saved.get(STORAGE_KEY)!).bindings.a).toEqual(["ArrowUp"]);
  });

  it.each(["mouse:0", "gamepad:button:2", "gamepad:axis:1:negative"])(
    "routes a rebound %s input", (binding) => {
      bindInput("dpadUp", binding);
      expect(virtualInputForBinding(binding)).toBe("up");
    },
  );

  it("uses the rebound B input instead of keeping Escape as back", () => {
    bindInput("b", "KeyX");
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
    expect(keysForControl("dpadUp")).toEqual(["ArrowUp"]);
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
    expect(virtualInputForBinding("Enter")).toBe("a");
    expect(virtualInputForBinding("mouse:0")).toBeNull();
    expect(saved.has(STORAGE_KEY)).toBe(false);
  });
});
