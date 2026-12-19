/**
 * Preset-A shading pass for Character Creator wrestlers (Stage 2B):
 * src/data/characters/polishNormals.ts, its CharacterComposer wiring, and the
 * runtime material polish of compiled wrestler GLBs.
 */
import { readFile } from "node:fs/promises";
import { Mesh, NullEngine, PBRMaterial, Scene, StandardMaterial, Texture, VertexBuffer } from "@babylonjs/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAkiCharacterGlb } from "@/data/characters/akiGlbExport";
import { computeAkiRigLayout } from "@/data/characters/akiRig";
import {
  CharacterLookBook, type CharacterManifest, type CostumeRecipe, type WrestlerDocument,
} from "@/data/characters/characterLook";
import {
  HAND_BONES, polishNormals, PRESET_A, weightedNormalBase, type PolishPartInput,
} from "@/data/characters/polishNormals";
import { numericHitRadii } from "@/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE } from "@/data/combat/skeleton";
import { loadCharacterContainer } from "@/renderer/CombatCharacterRig";
import { AkiCharacterRig } from "@/renderer/character/AkiCharacterRig";
import {
  CharacterComposer, compileModularCharacterGlb, type ComposedCharacterPart,
} from "@/renderer/character/CharacterComposer";

const read = (path: string) => readFile(new URL(`../../${path}`, import.meta.url));
const creatorBytes = (path: string) => read(`assets/characters/creator/${path}`);
const json = async <T>(path: string): Promise<T> => JSON.parse((await creatorBytes(path)).toString("utf8"));
const WRESTLERS = ["default", "the-rock", "steve-austin", "undertaker", "kane"] as const;

let manifest: CharacterManifest;
beforeAll(async () => {
  manifest = await json<CharacterManifest>("manifest.json");
});

async function recipeFor(id: string): Promise<CostumeRecipe> {
  const wrestler = await json<WrestlerDocument>(`wrestlers/${id}.json`);
  return new CharacterLookBook(manifest).recipe(wrestler.look.costumes[0]);
}

async function composed(id: string, polish: boolean): Promise<ComposedCharacterPart[]> {
  const { parts, problems } = await new CharacterComposer(manifest, creatorBytes, { polishNormals: polish })
    .buildParts(await recipeFor(id));
  expect(problems).toEqual([]);
  return parts;
}

// ------------------------------------------------------------- synthetic meshes

type Vec3 = readonly [number, number, number];

/** One rigid part: vertices with their own UV and bone, plus triangles. */
function part(vertices: readonly { p: Vec3; uv?: readonly [number, number]; bone?: number }[], triangles: readonly number[]): PolishPartInput {
  const count = vertices.length;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const jointsUint8 = new Uint8Array(count * 4);
  const matricesIndices = new Float32Array(count * 4);
  const weights = new Float32Array(count * 4);
  vertices.forEach(({ p, uv = [0, 0], bone = 0 }, v) => {
    positions.set(p, v * 3);
    normals.set([0, 1, 0], v * 3);
    uvs.set(uv, v * 2);
    jointsUint8[v * 4] = bone;
    matricesIndices[v * 4] = bone;
    weights[v * 4] = 1;
  });
  return { positions, normals, uvs, indices: Uint16Array.from(triangles), jointsUint8, matricesIndices, weights };
}

/**
 * Two triangles hinged on the edge a-b: `left` lies flat (normal +Y), `right`
 * is folded down by `fold` degrees. Wound [b, a, left] and [a, b, right].
 */
function hinge(fold: number) {
  const radians = fold * Math.PI / 180;
  const a: Vec3 = [0, 0, 0];
  const b: Vec3 = [0, 0, 0.1];
  const left: Vec3 = [-0.1, 0, 0.05];
  const right: Vec3 = [0.1 * Math.cos(radians), -0.1 * Math.sin(radians), 0.05];
  return { a, b, left, right };
}

const normalOf = (geometry: PolishPartInput, vertex: number) => Array.from(geometry.normals.subarray(vertex * 3, vertex * 3 + 3));
const angleDeg = (u: readonly number[], v: readonly number[]) => {
  const dot = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v));
  return Math.acos(Math.min(1, Math.max(-1, dot))) * 180 / Math.PI;
};
const cornerNormal = (geometry: PolishPartInput, triangle: number, corner: number) =>
  normalOf(geometry, geometry.indices[triangle * 3 + corner]);

describe("polishNormals (synthetic)", () => {
  it("maps Blender's Weighted Normal weight to its exponent base", () => {
    expect(weightedNormalBase(50)).toBe(1);
    expect(weightedNormalBase(51)).toBeCloseTo(1.02, 12);
    expect(weightedNormalBase(75)).toBeCloseTo(12.5, 12);
    expect(weightedNormalBase(100)).toBe(32767);
    expect(weightedNormalBase(1)).toBe(1 / 32767);
    expect(PRESET_A).toEqual({
      mergeDistance: 1e-4, sharpAngle: 80, seamSharpAngle: 65, weight: 50, thresh: 0.01, uvEpsilon: 1e-6,
      preserveBones: HAND_BONES,
    });
  });

  it("unifies coincident same-bone vertices across parts and never merges across bones", () => {
    const { a, b, left, right } = hinge(30);
    const torso = part([{ p: a, bone: 2 }, { p: b, bone: 2 }, { p: left, bone: 2 }], [1, 0, 2]);
    const waist = part([{ p: b, bone: 2 }, { p: a, bone: 2 }, { p: right, bone: 2 }], [1, 0, 2]);
    const { parts, stats } = polishNormals([torso, waist]);
    expect(stats).toMatchObject({ mergedVertices: 4, partSeams: 1, hardEdges: 0, boundaryEdges: 4, splitVertices: 0 });
    // The shared hinge vertices get one area-weighted normal on both parts.
    expect(angleDeg(normalOf(parts[0], 0), normalOf(parts[1], 1))).toBeLessThan(1e-6);
    expect(angleDeg(normalOf(parts[0], 1), normalOf(parts[1], 0))).toBeLessThan(1e-6);
    expect(angleDeg(normalOf(parts[0], 0), [0, 1, 0])).toBeCloseTo(15, 4);

    // The same geometry on two bones is two separate surfaces with face normals.
    const forearm = part([{ p: b, bone: 3 }, { p: a, bone: 3 }, { p: right, bone: 3 }], [1, 0, 2]);
    const split = polishNormals([torso, forearm]);
    expect(split.stats).toMatchObject({ mergedVertices: 6, partSeams: 0, boundaryEdges: 6 });
    expect(angleDeg(normalOf(split.parts[0], 0), [0, 1, 0])).toBeLessThan(1e-4);
    expect(angleDeg(normalOf(split.parts[1], 1), normalOf(split.parts[0], 0))).toBeCloseTo(30, 4);
    for (const geometry of split.parts) {
      expect(Array.from(geometry.jointsUint8.filter((_, index) => index % 4 === 0))).toEqual([geometry === split.parts[0] ? 2 : 3, ...Array(2).fill(geometry === split.parts[0] ? 2 : 3)]);
    }
  });

  it("splits a shared vertex at a hard edge without adding triangles", () => {
    const { a, b, left, right } = hinge(85);
    const geometry = part([{ p: a }, { p: b }, { p: left }, { p: right }], [1, 0, 2, 0, 1, 3]);
    const { parts, stats } = polishNormals([geometry]);
    expect(stats).toMatchObject({ hardEdges: 1, hardEdgesByAngle: 1, splitVertices: 2, outputVertices: 6, triangles: 2 });
    const [out] = parts;
    expect(out.indices).toHaveLength(6);
    expect(out.indices).toBeInstanceOf(Uint16Array);
    expect(angleDeg(cornerNormal(out, 0, 0), [0, 1, 0])).toBeLessThan(1e-4);
    expect(angleDeg(cornerNormal(out, 1, 1), cornerNormal(out, 0, 0))).toBeCloseTo(85, 4);
    // The first triangle keeps the source slots; the folded one uses appended
    // copies of the hinge vertices with their exact source attributes.
    expect(Array.from(out.indices)).toEqual([1, 0, 2, 4, 5, 3]);
    for (const [copy, source] of [[4, 0], [5, 1]]) {
      expect(Array.from(out.positions.subarray(copy * 3, copy * 3 + 3))).toEqual(Array.from(out.positions.subarray(source * 3, source * 3 + 3)));
      expect(Array.from(out.uvs.subarray(copy * 2, copy * 2 + 2))).toEqual(Array.from(out.uvs.subarray(source * 2, source * 2 + 2)));
    }
  });

  it("uses the lower 65 degree limit only on UV and part seams", () => {
    const { a, b, left, right } = hinge(70);
    const interior = polishNormals([part([{ p: a }, { p: b }, { p: left }, { p: right }], [1, 0, 2, 0, 1, 3])]);
    expect(interior.stats).toMatchObject({ hardEdges: 0, uvSeams: 0, splitVertices: 0 });

    const seamed = part([
      { p: a, uv: [0, 0] }, { p: b, uv: [0, 1] }, { p: left, uv: [1, 0] },
      { p: b, uv: [0.5, 1] }, { p: a, uv: [0.5, 0] }, { p: right, uv: [1, 1] },
    ], [1, 0, 2, 4, 3, 5]);
    const uvSeam = polishNormals([seamed]);
    expect(uvSeam.stats).toMatchObject({ uvSeams: 1, hardEdges: 1, hardEdgesOnSeams: 1, hardEdgesByAngle: 0 });
    expect(angleDeg(cornerNormal(uvSeam.parts[0], 0, 0), cornerNormal(uvSeam.parts[0], 1, 1))).toBeCloseTo(70, 4);

    const partSeam = polishNormals([
      part([{ p: a }, { p: b }, { p: left }], [1, 0, 2]),
      part([{ p: b }, { p: a }, { p: right }], [1, 0, 2]),
    ]);
    expect(partSeam.stats).toMatchObject({ partSeams: 1, hardEdgesOnSeams: 1 });

    const { a: a2, b: b2, left: l2, right: r2 } = hinge(60);
    const softSeam = polishNormals([part([
      { p: a2, uv: [0, 0] }, { p: b2, uv: [0, 1] }, { p: l2, uv: [1, 0] },
      { p: b2, uv: [0.5, 1] }, { p: a2, uv: [0.5, 0] }, { p: r2, uv: [1, 1] },
    ], [1, 0, 2, 4, 3, 5])]);
    expect(softSeam.stats).toMatchObject({ uvSeams: 1, hardEdges: 0 });
    // Smooth across the UV seam: both UV copies share one normal, UVs untouched.
    expect(angleDeg(cornerNormal(softSeam.parts[0], 0, 0), cornerNormal(softSeam.parts[0], 1, 1))).toBeLessThan(1e-4);
    expect(Array.from(softSeam.parts[0].uvs)).toEqual([0, 0, 0, 1, 1, 0, 0.5, 1, 0.5, 0, 1, 1]);
  });

  it("weights each smooth fan by face area (Blender FACE_AREA at weight 50)", () => {
    // A big flat triangle and a small one tilted 40 degrees around a shared edge.
    const geometry = part([
      { p: [0, 0, 0] }, { p: [0, 0, 0.1] }, { p: [-0.3, 0, 0.05] },
      { p: [0.02 * Math.cos(40 * Math.PI / 180), -0.02 * Math.sin(40 * Math.PI / 180), 0.05] },
    ], [1, 0, 2, 0, 1, 3]);
    const { parts } = polishNormals([geometry]);
    const big = 0.5 * 0.1 * 0.3;
    const small = 0.5 * 0.1 * 0.02;
    const tilted = [Math.sin(40 * Math.PI / 180), Math.cos(40 * Math.PI / 180), 0];
    const expected = [small * tilted[0], big + small * tilted[1], 0];
    expect(angleDeg(normalOf(parts[0], 0), expected)).toBeLessThan(1e-4);
    // Plain averaging would land at 20 degrees; area weighting stays near the big face.
    expect(angleDeg(normalOf(parts[0], 0), [0, 1, 0])).toBeLessThan(5);
  });

  it("separates fans across flipped winding and keeps degenerate triangles finite", () => {
    const { a, b, left, right } = hinge(10);
    const flipped = polishNormals([part([{ p: a }, { p: b }, { p: left }, { p: right }], [0, 1, 2, 0, 1, 3])]);
    expect(flipped.stats).toMatchObject({ flippedEdges: 1, hardEdges: 1, splitVertices: 2 });

    const degenerate = polishNormals([part([{ p: a }, { p: b }, { p: left }, { p: [0, 0, 0.05] }], [0, 1, 2, 0, 3, 1])]);
    expect(degenerate.stats).toMatchObject({ degenerateTriangles: 1, triangles: 2 });
    const normals = Array.from(degenerate.parts[0].normals);
    expect(normals.every(Number.isFinite)).toBe(true);
    for (let v = 0; v < normals.length / 3; v++) expect(Math.hypot(...normals.slice(v * 3, v * 3 + 3))).toBeCloseTo(1, 6);
  });
});

// ------------------------------------------------------------- real wrestlers

/** Largest cross-part normal split at each same-bone position shared by two or more parts. */
function crossPartSplits(parts: readonly PolishPartInput[], minDeg: number) {
  const groups = new Map<string, { part: number; normal: number[] }[]>();
  parts.forEach((geometry, index) => {
    for (let v = 0; v < geometry.positions.length / 3; v++) {
      const key = `${geometry.jointsUint8[v * 4]}:${geometry.positions.subarray(v * 3, v * 3 + 3).join(",")}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push({ part: index, normal: normalOf(geometry, v) });
    }
  });
  let shared = 0;
  let split = 0;
  for (const list of groups.values()) {
    if (new Set(list.map(entry => entry.part)).size < 2) continue;
    shared++;
    const worst = Math.max(...list.flatMap(x => list.filter(y => y.part !== x.part).map(y => angleDeg(x.normal, y.normal))));
    split += Number(worst > minDeg);
  }
  return { shared, split };
}

const placeholderPng = new Uint8Array([137, 80, 78, 71]);
const radiiOf = (parts: readonly ComposedCharacterPart[]) => numericHitRadii(
  buildAkiCharacterGlb(computeAkiRigLayout(manifest.skeleton), parts.map(entry => ({ ...entry, pngBytes: placeholderPng }))).buffer,
  { rootScale: COMBAT_MODEL_ROOT_SCALE },
);

describe("polishNormals on Character Creator wrestlers", () => {
  it.each(WRESTLERS)("%s keeps triangles, corners, rigid skin and hit radii exactly", async id => {
    const source = await composed(id, false);
    const parts = await composed(id, true);
    const { stats } = polishNormals(source);
    expect(parts).toHaveLength(source.length);
    expect(stats.degenerateTriangles).toBe(0);
    expect(stats.outputVertices - stats.sourceVertices).toBe(stats.splitVertices);
    expect(stats.splitVertices).toBeGreaterThan(0);

    parts.forEach((out, p) => {
      const original = source[p];
      expect(out.slot).toBe(original.slot);
      expect(out.indices.length).toBe(original.indices.length);
      expect(out.rgba.length).toBe(original.rgba.length);
      // The first source-vertex slots keep their exact attributes.
      expect(out.positions.subarray(0, original.positions.length)).toEqual(original.positions);
      expect(out.uvs.subarray(0, original.uvs.length)).toEqual(original.uvs);
      for (let corner = 0; corner < original.indices.length; corner++) {
        const v = out.indices[corner];
        const s = original.indices[corner];
        for (let axis = 0; axis < 3; axis++) expect(out.positions[v * 3 + axis]).toBe(original.positions[s * 3 + axis]);
        for (let axis = 0; axis < 2; axis++) expect(out.uvs[v * 2 + axis]).toBe(original.uvs[s * 2 + axis]);
        expect(out.jointsUint8[v * 4]).toBe(original.jointsUint8[s * 4]);
      }
      for (let v = 0; v < out.positions.length / 3; v++) {
        // 100% rigid single-bone skinning (the pilot's multi_vg = 0).
        expect(Array.from(out.weights.subarray(v * 4, v * 4 + 4))).toEqual([1, 0, 0, 0]);
        expect(Array.from(out.matricesIndices.subarray(v * 4, v * 4 + 4))).toEqual(Array.from(out.jointsUint8.subarray(v * 4, v * 4 + 4)));
        const normal = normalOf(out, v);
        expect(normal.every(Number.isFinite)).toBe(true);
        expect(Math.abs(Math.hypot(...normal) - 1)).toBeLessThan(1e-6);
      }
    });

    // 0.000 cm hit-radius delta.
    expect(radiiOf(parts)).toEqual(radiiOf(source));

    // Cross-part seams: same-bone positions shared by two parts no longer split,
    // except where a real hard edge meets the seam.
    const before = crossPartSplits(source, 1);
    const after = crossPartSplits(parts, 1);
    expect(after.shared).toBe(before.shared);
    expect(before.split).toBeGreaterThanOrEqual(15);
    expect(after.split).toBeLessThanOrEqual(2);
  });

  it("runs in under 2 ms per wrestler", async () => {
    const source = await composed("the-rock", false);
    for (let run = 0; run < 20; run++) polishNormals(source);
    const times = Array.from({ length: 21 }, () => {
      const start = performance.now();
      polishNormals(source);
      return performance.now() - start;
    }).sort((x, y) => x - y);
    console.info(`polishNormals the-rock: median ${times[10].toFixed(3)} ms, max ${times[20].toFixed(3)} ms`);
    expect(times[10]).toBeLessThan(2);
  });

  it("matches Blender 5.0.1 polish_wrestler.py --preset A on the-rock (unfiltered bones)", async () => {
    const fixture = JSON.parse((await read("tests/characters/fixtures/the-rock.blender-preset-a.normals.json")).toString("utf8")) as {
      parts: { slot: number; triangles: number; normals: string }[];
    };
    const source = await composed("the-rock", false);
    const { parts } = polishNormals(source, { preserveBones: [] });
    expect(fixture.parts.map(entry => entry.slot)).toEqual(parts.map(entry => entry.slot));
    const angles: number[] = [];
    parts.forEach((out, p) => {
      const bytes = Buffer.from(fixture.parts[p].normals, "base64");
      const blender = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
      expect(blender.length).toBe(out.indices.length * 3);
      for (let corner = 0; corner < out.indices.length; corner++) {
        angles.push(angleDeg(normalOf(out, out.indices[corner]), Array.from(blender.subarray(corner * 3, corner * 3 + 3))));
      }
    });
    const mean = angles.reduce((sum, value) => sum + value, 0) / angles.length;
    const max = Math.max(...angles);
    console.info(`the-rock vs Blender Preset A: ${angles.length} corners, mean ${mean.toFixed(4)} deg, max ${max.toFixed(4)} deg`);
    expect(angles).toHaveLength(790 * 3);
    expect(mean).toBeLessThan(0.05);
    expect(max).toBeLessThan(0.25);
  });

  it("preserves smooth authored normals on hand and finger bones without knuckle bevel splits", async () => {
    const handBones = new Set(HAND_BONES);
    for (const id of WRESTLERS) {
      const source = await composed(id, false);
      const parts = await composed(id, true);
      parts.forEach((out, p) => {
        const original = source[p];
        const origVerts = original.positions.length / 3;
        let allHand = true;
        for (let v = 0; v < origVerts; v++) {
          if (!handBones.has(original.jointsUint8[v * 4])) { allHand = false; continue; }
          expect(angleDeg(normalOf(out, v), normalOf(original, v))).toBeLessThan(1e-4);
        }
        if (allHand) expect(out.positions.length).toBe(original.positions.length);
      });
    }
  });

  it("gives the creator preview and the compiled match GLB the same polished normals and material", async () => {
    const recipe = await recipeFor("the-rock");
    const bytes = await compileModularCharacterGlb(manifest, recipe, { name: "the-rock", fetchBytes: creatorBytes });
    const document = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, new DataView(bytes).getUint32(12, true))));
    expect(new Set(document.samplers.map((sampler: { magFilter: number; minFilter: number }) => `${sampler.magFilter}/${sampler.minFilter}`))).toEqual(new Set(["9729/9987"]));
    expect(document.materials.every((material: { pbrMetallicRoughness: { roughnessFactor: number; metallicFactor: number } }) =>
      material.pbrMetallicRoughness.roughnessFactor === 0.76 && material.pbrMetallicRoughness.metallicFactor === 0)).toBe(true);

    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const container = await loadCharacterContainer(scene, new Uint8Array(bytes));
      const preview = new AkiCharacterRig(scene, manifest, { composer: new CharacterComposer(manifest, creatorBytes) });
      try {
        expect((await preview.build(recipe))?.problems).toEqual([]);
        const previewMeshes = scene.meshes.filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.skeleton === preview.skeleton);
        const matchMeshes = container.meshes.filter(mesh => mesh.getTotalVertices() > 0);
        expect(matchMeshes).toHaveLength(previewMeshes.length);
        previewMeshes.forEach((mesh, index) => {
          expect(matchMeshes[index].getVerticesData(VertexBuffer.NormalKind)).toEqual(mesh.getVerticesData(VertexBuffer.NormalKind));
          expect(matchMeshes[index].getIndices()).toEqual(mesh.getIndices());
          const material = mesh.material as StandardMaterial;
          expect(material).toBeInstanceOf(StandardMaterial);
          const texture = material.diffuseTexture as Texture;
          expect(texture.samplingMode).toBe(Texture.TRILINEAR_SAMPLINGMODE);
          expect(texture.anisotropicFilteringLevel).toBe(4);
          expect(material.specularPower).toBe(32);
          expect(material.specularColor.asArray()).toEqual([0.14, 0.14, 0.14]);
        });
        expect(preview.facts().vertices).toBe(previewMeshes.reduce((sum, mesh) => sum + mesh.getTotalVertices(), 0));

        // Runtime material polish on the loaded match GLB.
        for (const material of container.materials) {
          expect(material).toBeInstanceOf(PBRMaterial);
          const pbr = material as PBRMaterial;
          expect(pbr).toMatchObject({ roughness: 0.76, metallic: 0, transparencyMode: PBRMaterial.MATERIAL_ALPHATEST, alphaCutOff: 0.5 });
          expect(pbr.albedoTexture).toBeInstanceOf(Texture);
          expect((pbr.albedoTexture as Texture).samplingMode).toBe(Texture.TRILINEAR_SAMPLINGMODE);
          expect(pbr.albedoTexture!.anisotropicFilteringLevel).toBe(4);
        }
      } finally {
        preview.dispose();
        container.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("polishes roster GLB materials at load but skips AKI Man's hidden neck quad", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const container = await loadCharacterContainer(scene, new Uint8Array(await read("assets/characters/models/aki_man.glb")));
      const hidden = container.materials.find(material => material.name === "Hidden Neck quad") as PBRMaterial;
      expect(hidden).toBeInstanceOf(PBRMaterial);
      expect(hidden.alpha).toBe(0);
      expect(hidden.roughness).toBe(1);
      const visible = container.materials.filter(material => material !== hidden) as PBRMaterial[];
      expect(visible.length).toBeGreaterThan(10);
      for (const material of visible) {
        expect(material).toMatchObject({ roughness: 0.76, metallic: 0 });
        const texture = material.albedoTexture as Texture | null;
        if (!texture) continue;
        expect(texture.samplingMode).toBe(Texture.TRILINEAR_SAMPLINGMODE);
        expect(texture.anisotropicFilteringLevel).toBe(4);
      }

      const raw = await loadCharacterContainer(scene, new Uint8Array(await read("assets/characters/models/aki_man.glb")), true);
      expect(raw.materials).toHaveLength(0);
      raw.dispose();
      container.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
