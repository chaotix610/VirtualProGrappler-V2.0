/**
 * Executable design note. Teaching focus: the smallest fixture and assertion that document this subsystem's intended behavior.
 * File: tests/data.test.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { pieceFitsStage, stageById } from "../src/data/stages";
import type { ArenaData } from "../src/data/arenas";

const readJson = (path: string) => JSON.parse(
  readFileSync(new URL(`../data/${path}`, import.meta.url), "utf8"),
);
const ajv = new Ajv2020({ allErrors: true, strict: false });
const arenas = readdirSync(fileURLToPath(new URL("../data/environments/arenas/", import.meta.url)))
  .filter((name) => name.endsWith(".json"));

describe("authored project data", () => {
  it.each([
    ["ui/main-menu.json", "main-menu.schema.json"],
    ["settings/control-mappings.json", "control-mappings.schema.json"],
    ["environments/stages.json", "stages.schema.json"],
    ["combat/moves.json", "moves.schema.json"],
    ["combat/move-slots.json", "move-slots.schema.json"],
    ["animations/animations.json", "animations.schema.json"],
    ["hfsm/wrestler-core.hfsm.json", "hfsm.schema.json"],
  ])("validates %s against its schema", (file, schema) => {
    const schemaData = readJson(`schemas/${schema}`);
    const validator = schemaData.$schema.includes("draft-07")
      ? new Ajv({ allErrors: true, strict: false }) : ajv;
    const validate = validator.compile(schemaData);
    expect(validate(readJson(file)), JSON.stringify(validate.errors)).toBe(true);
  });

  it("routes Exhibition and Single Match to Production Singles Setup without disturbing existing entries", () => {
    const menu = readJson("ui/main-menu.json") as {
      pages: Record<string, { menuItems: { id: string; displayName: string; target: string;
        instructions: { blocks: { type: string; text?: string; items?: { term: string; definition: string }[] }[] } }[] }>;
    };
    const items = (page: string) => menu.pages[page].menuItems;
    const exhibition = items("multiPlay").find((item) => item.id === "exhibition");
    expect(exhibition?.target).toBe("match_setup.exhibition");
    const matchTypes = exhibition!.instructions.blocks.flatMap((block) => block.items ?? []);
    expect(Object.fromEntries(matchTypes.map(({ term, definition }) => [term, definition]))).toEqual({
      "Single Match": "1 vs. 1 (available)",
      "Tag Match": "2 vs. 2 (Planned)",
      "Triple Threat Match": "1 vs. 1 vs. 1 (Planned)",
      "Handicap Match": "2 vs. 1 (Planned)",
      "Cage Match": "1 vs. 1 (Planned)",
    });

    expect(items("singlePlay").map(({ id, displayName, target }) => [id, displayName, target])).toEqual([
      ["single_match", "Single Match", "match_setup.singles"],
      ["championship", "Championship", "single_play.championship"],
      ["survival", "Survival", "single_play.survival"],
    ]);
    for (const planned of items("singlePlay").slice(1)) {
      expect(planned.instructions.blocks.some((block) => /^Planned:/.test(block.text ?? ""))).toBe(true);
    }

    // The production browser suite walks these labels, order and targets.
    expect(items("mainMenu").map(({ displayName, target }) => [displayName, target])).toEqual([
      ["Multi Play", "multiPlay"], ["Single Play", "singlePlay"], ["Commissioner", "commissioner"], ["Exit", "session.exit"],
    ]);
    expect(items("commissioner").map(({ displayName, target }) => [displayName, target])).toEqual([
      ["Options", "options"], ["Arena Viewer", "commissioner.arena_viewer"],
      ["Arena Editor", "commissioner.arena_editor"], ["Character Editor", "commissioner.character_editor"],
      ["Controls", "commissioner.controls"],
    ]);
    expect(items("options").map(({ displayName, target }) => [displayName, target])).toEqual([["Save Data", "commissioner.save_data"]]);
  });

  const validateArena = ajv.compile(readJson("schemas/arenas.schema.json"));
  it.each(arenas)("validates arena %s and its stage compatibility", (file) => {
    const arena = readJson(`environments/arenas/${file}`) as ArenaData;
    expect(validateArena(arena), JSON.stringify(validateArena.errors)).toBe(true);
    expect(arena.id).toBe(file.replace(/\.json$/, ""));
    if (arena.stage) {
      expect(stageById(arena.stage)).not.toBeNull();
      for (const kind of ["floor", "barricade", "outer"] as const) {
        if (arena[kind]) expect(pieceFitsStage(arena.stage, kind, arena[kind]!)).toBe(true);
      }
    }
  });
});

// Exercise Vite's real asset glob so directory moves cannot silently empty
// the editor's asset picker or leave authored arena paths unresolved.
import { knownAssetPaths, missingAssets, resolveAsset } from "../src/data/assets";
import { availableArenas } from "../src/data/arenas";
import { RING } from "../src/game/ringConfig";

function assetReferences(value: unknown): string[] {
  if (typeof value === "string") return value.startsWith("assets/") ? [value] : [];
  if (value && typeof value === "object") return Object.values(value).flatMap(assetReferences);
  return [];
}

describe("domain resource discovery", () => {
  it("discovers every authored arena through the runtime loader", () => {
    expect(availableArenas({ includeHidden: true }).length).toBe(arenas.length);
    expect(arenas.length).toBeGreaterThan(0);
  });

  it("resolves all arena and stage asset references through the runtime registry", () => {
    const references = [
      ...assetReferences(readJson("environments/stages.json")),
      ...arenas.flatMap((file) => assetReferences(readJson(`environments/arenas/${file}`))),
    ];
    expect(references.length).toBeGreaterThan(0);
    expect(missingAssets(references)).toEqual([]);
    expect(resolveAsset(RING.file)).not.toBeNull();
    expect(knownAssetPaths().some((path) => path.startsWith("assets/ui/fonts/"))).toBe(true);
  });
});


describe("control mapping schema", () => {
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(
    readJson("schemas/control-mappings.schema.json"),
  );

  it("accepts unbound controls and multiple supported input devices", () => {
    const mapping = readJson("settings/control-mappings.json");
    mapping.bindings.a = ["Enter", "mouse:0", "gamepad:button:0", "gamepad:axis:1:negative"];
    mapping.bindings.b = [];
    expect(validate(mapping), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each(["missing control", "unknown control", "duplicate input", "invalid axis", "non-string input"])(
    "rejects %s", (problem) => {
      const mapping = readJson("settings/control-mappings.json");
      if (problem === "missing control") delete mapping.bindings.a;
      if (problem === "unknown control") mapping.bindings.unknown = ["KeyX"];
      if (problem === "duplicate input") mapping.bindings.a = ["Enter", "Enter"];
      if (problem === "invalid axis") mapping.bindings.a = ["gamepad:axis:1:sideways"];
      if (problem === "non-string input") mapping.bindings.a = [1];
      expect(validate(mapping)).toBe(false);
    },
  );
});
