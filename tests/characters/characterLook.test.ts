import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyCostumeFieldValues, CharacterLookBook, extractCostumeFieldValues, heightInches,
  heightScaleFor, heightText, weightPounds, weightText, type CharacterManifest, type WrestlerDocument,
} from "@/data/characters/characterLook";
import { CREATOR_PREVIEW_ANIMATIONS, creatorAssetUrl } from "@/data/characters/creatorAssets";
import { clipDefinition } from "@/data/combat/animations";

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../assets/characters/creator/${path}`, import.meta.url), "utf8"));
const manifest = read<CharacterManifest>("manifest.json");
const book = new CharacterLookBook(manifest);
const defaultWrestler = read<WrestlerDocument>("wrestlers/default.json");

describe("AKI costume recipes", () => {
  it.each(["default", "steve-austin"])("plans every bundled %s attire and round-trips all 36 fields", id => {
    const wrestler = read<WrestlerDocument>(`wrestlers/${id}.json`);
    for (const base of wrestler.look.costumes) {
      const values = extractCostumeFieldValues(base);
      expect(Object.keys(values)).toHaveLength(36);
      expect(Object.values(values).every(Number.isInteger)).toBe(true);
      const hydrated = applyCostumeFieldValues(book, base, values);
      expect(hydrated).not.toBe(base);
      expect(extractCostumeFieldValues(hydrated)).toEqual(book.record(base));
      const recipe = book.recipe(hydrated);
      expect(recipe).toEqual(book.recipe(base));
      expect(recipe.dressed.length).toBeGreaterThanOrEqual(19);
      expect(new Set(recipe.dressed.map(part => part.bone)).size).toBe(19);
      expect(recipe.dressed.every(part => manifest.models[part.model])).toBe(true);
    }
  });

  it("applies the build first, clamps dependent fields, and preserves the base metadata", () => {
    const base = defaultWrestler.look.costumes[0];
    const original = structuredClone(base);
    const femaleBuild = manifest.tables.typeToSet.findIndex(set => set >= manifest.tables.femaleFromSet);
    const hydrated = applyCostumeFieldValues(book, base, {
      hair_type: 99, head_shape: -9, body_type: femaleBuild, unknown: 17,
    });
    expect(hydrated.female).toBe(true);
    expect(hydrated.fields.head_shape).toMatchObject({ range: [7, 9], value: 7 });
    expect(hydrated.fields.hair_type).toMatchObject({ range: [22, 31], value: 31 });
    expect(hydrated.fields.unknown).toBeUndefined();
    expect(hydrated.costume).toBe(base.costume);
    expect(base).toEqual(original);
  });

  it("formats literal and classified height and weight", () => {
    const { heightRaw, weightRaw } = defaultWrestler.profile;
    expect([heightText(heightRaw), weightText(weightRaw)]).toEqual(["6'1\"", "240 lb"]);
    expect(heightScaleFor(heightRaw)).toBe(1);
    expect([heightText(38), heightInches(38)]).toEqual(["tall", 78]);
    expect([weightText(502), weightPounds(502)]).toEqual(["super heavy", 380]);
  });

  it("uses bundled asset paths and real native preview file identities", () => {
    expect(creatorAssetUrl("meshes/faces/test face.glb")).toBe(`${import.meta.env.BASE_URL}assets/characters/creator/meshes/faces/test%20face.glb`);
    expect(CREATOR_PREVIEW_ANIMATIONS.map(preset => preset.fileId)).toEqual([
      11737, 11738, 11739, 11740, 11741, 11742, 11743, 12103, 12556, null,
    ]);
    for (const { fileId } of CREATOR_PREVIEW_ANIMATIONS) {
      if (fileId !== null) expect(clipDefinition(fileId).path).toMatch(/^assets\/animations\//);
    }
  });
});
