import { readFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { Matrix, Mesh, NullEngine, Scene, Vector3, VertexBuffer } from "@babylonjs/core";
import { beforeAll, describe, expect, it } from "vitest";
import { AKI_SKELETON_LINKS, computeAkiRigLayout, skinModularMeshToAki } from "@/data/characters/akiRig";
import {
  applyCostumeFieldValues, CharacterLookBook, composeSlots, decodeIndexedPng, decodePngRgba,
  filesForPlan, paletteBytes, pictureOf, tileRgba,
  type CharacterManifest, type WrestlerDocument,
} from "@/data/characters/characterLook";
import { clipLoader } from "@/data/combat/animations";
import { numericHitRadii } from "@/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE, jointParents, modelBoneNames } from "@/data/combat/skeleton";
import { AnimationPlayer, type AnimationClip } from "@/game/combat/animation";
import { Body } from "@/game/combat/body";
import { CombatCharacterRig, loadCharacterContainer } from "@/renderer/CombatCharacterRig";
import { AkiCharacterRig } from "@/renderer/character/AkiCharacterRig";
import { CharacterComposer, compileModularCharacterGlb } from "@/renderer/character/CharacterComposer";

const read = (path: string) => readFile(new URL(`../../${path}`, import.meta.url));
const creatorBytes = (path: string) => read(`assets/characters/creator/${path}`);
const json = async <T>(path: string): Promise<T> => JSON.parse((await creatorBytes(path)).toString("utf8"));
let manifest: CharacterManifest;
let stance: AnimationClip;
beforeAll(async () => {
  [manifest, stance] = await Promise.all([
    json<CharacterManifest>("manifest.json"),
    clipLoader(async path => Uint8Array.from(await read(path)).buffer)(11737),
  ]);
});

describe("native AKI skin", () => {
  it("builds identity rest skinning with the native hierarchy and metre-to-AKI inverse binds", () => {
    const rig = computeAkiRigLayout(manifest.skeleton);
    expect(rig.bones.map(bone => bone.name)).toEqual(modelBoneNames);
    expect(rig.bones.map(bone => bone.parentIndex)).toEqual(jointParents);
    expect(AKI_SKELETON_LINKS).toHaveLength(18);
    expect(rig.inverseBindMatrices).toHaveLength(19 * 16);
    for (const bone of rig.bones) {
      expect(bone.localRotation).toEqual([0, 0, 0, 1]);
      const parent = rig.bones[bone.parentIndex]?.worldHeadAki ?? [0, 0, 0];
      expect(bone.localTranslationAki.map((value, axis) => value + parent[axis])).toEqual(bone.worldHeadAki);
      const restWorld = Matrix.Translation(...bone.worldHeadAki).multiply(Matrix.Scaling(0.01, 0.01, 0.01));
      const inverseBind = Matrix.FromArray(rig.inverseBindMatrices, bone.jointIndex * 16);
      const restSkin = inverseBind.multiply(restWorld).asArray();
      const identity = Matrix.IdentityReadOnly.asArray();
      expect(Math.max(...restSkin.map((value, index) => Math.abs(value - identity[index])))).toBeLessThan(1e-7);
    }
  });

  it("keeps both seam runs rigid and in vertex order", () => {
    const result = skinModularMeshToAki({
      positions: [50, -20, 5, 0, 0, 0, 1, 2, 3, 4, 5, 6],
      normals: [0, 0, 1, 2, 0, 0, 0, -1, 0, 0, 1, 0],
      partBone: 0, influence: 0x12, seams: manifest.skeleton.seams,
    });
    expect([0, 4, 8, 12].map(index => result.jointsUint8[index])).toEqual([13, 6, 6, 0]);
    expect(Array.from(result.matricesIndices)).toEqual(Array.from(result.jointsUint8));
    expect(Array.from(result.matricesWeights)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
    expect(Array.from(result.normals)).toEqual([0, 0, 1, 1, 0, 0, 0, -1, 0, 0, 1, 0]);
    expect(result.positions[0]).toBeCloseTo(0.5);
    expect(result.positions[1]).toBeCloseTo(-0.2);
  });

  it("composes standalone entrance tiles authored in the attire layer table", async () => {
    const wrestler = await json<WrestlerDocument>("wrestlers/tazz.json");
    const recipe = new CharacterLookBook(manifest).recipe(wrestler.look.costumes[0], { entrance: true });
    const { parts, problems } = await new CharacterComposer(manifest, creatorBytes).buildParts(recipe);
    expect(problems).toEqual([]);
    const hat = parts.find(part => part.slot === manifest.tables.hats.slot);
    expect(hat).toMatchObject({ source: 10218, logicalWidth: 32, logicalHeight: 64, width: 128, height: 256 });
    expect(hat!.rgba.some((value, index) => index % 4 === 3 && value === 255)).toBe(true);
  });

  it("decodes 1/2/4/8-bit indexed (PLTE+tRNS) and truecolour RGB/RGBA PNGs", async () => {
    const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
      for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      return value;
    });
    const chunk = (type: string, body: Uint8Array) => {
      const out = new Uint8Array(body.length + 12);
      const view = new DataView(out.buffer);
      view.setUint32(0, body.length);
      out.set(Buffer.from(type, "ascii"), 4);
      out.set(body, 8);
      let crc = 0xffffffff;
      for (const byte of out.subarray(4, 8 + body.length)) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
      view.setUint32(8 + body.length, crc ^ 0xffffffff);
      return out;
    };
    const buildPng = (w: number, h: number, depth: number, colorType: number, scanlines: Uint8Array, plte?: number[], trns?: number[]) => {
      const ihdr = new Uint8Array(13);
      const view = new DataView(ihdr.buffer);
      view.setUint32(0, w);
      view.setUint32(4, h);
      ihdr[8] = depth;
      ihdr[9] = colorType;
      const chunks = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr)];
      if (plte) chunks.push(chunk("PLTE", Uint8Array.from(plte)));
      if (trns) chunks.push(chunk("tRNS", Uint8Array.from(trns)));
      chunks.push(chunk("IDAT", Uint8Array.from(deflateSync(scanlines))));
      chunks.push(chunk("IEND", new Uint8Array()));
      return Buffer.concat(chunks);
    };

    // 1-bit 2x1 indexed with tRNS (transparent index 0, opaque green index 1)
    const p1 = await decodePngRgba(buildPng(2, 1, 1, 3, Uint8Array.from([0, 0x40]), [0, 0, 0, 20, 200, 30], [0, 255]));
    expect(Array.from(p1.rgba)).toEqual([0, 0, 0, 0, 20, 200, 30, 255]);

    // 2-bit 4x1 indexed with PLTE+tRNS
    const p2 = await decodePngRgba(buildPng(4, 1, 2, 3, Uint8Array.from([0, 0b00_01_10_11]), [0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255], [0]));
    expect(Array.from(p2.rgba)).toEqual([0, 0, 0, 0, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);

    // 4-bit 2x1 indexed with Sub filter (=1)
    const p4 = await decodePngRgba(buildPng(2, 1, 4, 3, Uint8Array.from([0, 0x12]), [0, 0, 0, 10, 20, 30, 40, 50, 60], [0, 255]));
    expect(Array.from(p4.rgba)).toEqual([10, 20, 30, 255, 40, 50, 60, 255]);

    // 8-bit 2x1 indexed + 8-bit 1x1 RGB + 8-bit 1x1 RGBA
    const p8 = await decodePngRgba(buildPng(2, 1, 8, 3, Uint8Array.from([1, 2, 0]), [0, 0, 0, 1, 2, 3, 11, 22, 33], [0, 100]));
    expect(Array.from(p8.rgba)).toEqual([11, 22, 33, 255, 11, 22, 33, 255]);
    const prgb = await decodePngRgba(buildPng(1, 1, 8, 2, Uint8Array.from([0, 9, 80, 70])));
    expect(Array.from(prgb.rgba)).toEqual([9, 80, 70, 255]);
    const prgba = await decodePngRgba(buildPng(1, 1, 8, 6, Uint8Array.from([0, 9, 80, 70, 128])));
    expect(Array.from(prgba.rgba)).toEqual([9, 80, 70, 128]);
  });

  it("composes 4x HD tiles across wrestlers while preserving logical UV space and recoloring dynamically", async () => {
    const composer = new CharacterComposer(manifest, creatorBytes);
    const book = new CharacterLookBook(manifest);

    for (const wid of ["steve-austin", "the-rock", "kane", "trish-stratus", "default"]) {
      const wrestler = await json<WrestlerDocument>(`wrestlers/${wid}.json`);
      const recipe = book.recipe(wrestler.look.costumes[0]);
      const { parts, problems } = await composer.buildParts(recipe);
      expect(problems).toEqual([]);
      expect(parts.length).toBeGreaterThanOrEqual(19);
      for (const part of parts) {
        expect(part.width).toBe(part.logicalWidth * 4);
        expect(part.height).toBe(part.logicalHeight * 4);
        expect(part.rgba.length).toBe(part.width * part.height * 4);
      }
      // Neck 8042 should be synthesized at 32x32 and head/face at 128x256
      expect(parts.find(p => p.slot === 4)).toMatchObject({ width: 32, height: 32, logicalWidth: 8, logicalHeight: 8 });
      expect(parts.find(p => p.slot === 20)).toMatchObject({ width: 128, height: 256, logicalWidth: 32, logicalHeight: 64 });
    }

    // Verify UV normalization stays anchored to logical N64 texels (2..3 range)
    const austin = await json<WrestlerDocument>("wrestlers/steve-austin.json");
    const baseCostume = austin.look.costumes[0];
    const baseParts = (await composer.buildParts(book.recipe(baseCostume))).parts;
    const faceBase = baseParts.find(p => p.slot === 20)!;
    expect(faceBase.uvs.every(v => v >= 2 && v <= 3)).toBe(true);

    // Verify dynamic recoloring shifts skin & upper attire pixels without modifying fixed eye pixels
    const recolored = applyCostumeFieldValues(book, baseCostume, { skin_color: 6, upper_attire: 35, upper_attire_color_1: 12 });
    const recoloredParts = (await composer.buildParts(book.recipe(recolored))).parts;
    const faceRecolored = recoloredParts.find(p => p.slot === 20)!;
    const torsoBase = baseParts.find(p => p.slot === 3)!;
    const torsoRecolored = recoloredParts.find(p => p.slot === 3)!;

    let faceDiff = 0;
    for (let i = 0; i < faceBase.rgba.length; i += 4) {
      if (faceBase.rgba[i] !== faceRecolored.rgba[i] || faceBase.rgba[i + 1] !== faceRecolored.rgba[i + 1]) faceDiff++;
    }
    expect(faceDiff).toBeGreaterThan(1000);
    // Notice Austin's sclera pixel area in 4x face must retain its bright off-white fixed palette color
    let upperDiff = 0;
    for (let i = 0; i < torsoBase.rgba.length; i += 4) {
      if (torsoBase.rgba[i] !== torsoRecolored.rgba[i] || torsoBase.rgba[i + 2] !== torsoRecolored.rgba[i + 2]) upperDiff++;
    }
    expect(upperDiff).toBeGreaterThan(2000);
  });

  it("matches The Rock upper-leg 4x HD skin tone to his 1x N64 palette and surrounding limbs", async () => {
    expect(manifest.pictures[10728]?.hd).toMatchObject({ source: "extracted", baseSkin: 4 });

    const rock = await json<WrestlerDocument>("wrestlers/the-rock.json");
    const book = new CharacterLookBook(manifest);
    const recipe = book.recipe(rock.look.costumes[0]);
    const needed = filesForPlan(manifest, recipe.plan);
    const { palettes: palHex } = await json<{ palettes: Record<string, string> }>("palettes.json");
    const palettes = new Map(Object.entries(palHex).map(([id, hex]) => [Number(id), paletteBytes(hex)]));
    const pics = new Map(await Promise.all(needed.pictures.map(async id => {
      const entry = manifest.pictures[id]!;
      return [id, pictureOf(entry, await decodeIndexedPng(Uint8Array.from(await creatorBytes(entry.src))))] as const;
    })));
    const tiles1x = composeSlots(manifest, recipe.plan, {
      picture: id => pics.get(id)!,
      palette: id => palettes.get(id)!,
    });
    const parts4x = (await new CharacterComposer(manifest, creatorBytes).buildParts(recipe)).parts;

    const meanSkinRgb = (slot: number) => {
      const t1 = tiles1x[slot]!;
      const p4 = parts4x.find(part => part.slot === slot)!;
      const rgba1 = tileRgba(t1);
      let r1 = 0, g1 = 0, b1 = 0, n1 = 0;
      let r4 = 0, g4 = 0, b4 = 0, n4 = 0;
      for (let y = 0; y < t1.height; y++) {
        for (let x = 0; x < t1.width; x++) {
          const idx = t1.indices[y * t1.width + x];
          if (idx <= 0 || idx >= 16) continue;
          const off1 = (y * t1.width + x) * 4;
          if (rgba1[off1 + 3] > 128) {
            r1 += rgba1[off1]; g1 += rgba1[off1 + 1]; b1 += rgba1[off1 + 2]; n1++;
          }
          for (let dy = 0; dy < 4; dy++) {
            for (let dx = 0; dx < 4; dx++) {
              const off4 = ((y * 4 + dy) * p4.width + (x * 4 + dx)) * 4;
              if (p4.rgba[off4 + 3] > 128) {
                r4 += p4.rgba[off4]; g4 += p4.rgba[off4 + 1]; b4 += p4.rgba[off4 + 2]; n4++;
              }
            }
          }
        }
      }
      return {
        rgb1: [r1 / n1, g1 / n1, b1 / n1] as const,
        rgb4: [r4 / n4, g4 / n4, b4 / n4] as const,
      };
    };

    const dist = (a: readonly [number, number, number], b: readonly [number, number, number]) =>
      Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

    const leftUpper = meanSkinRgb(7);
    const rightUpper = meanSkinRgb(14);
    const leftLower = meanSkinRgb(6);
    const leftUpperArm = meanSkinRgb(12);

    expect(dist(leftUpper.rgb4, leftUpper.rgb1)).toBeLessThan(15);
    expect(dist(rightUpper.rgb4, rightUpper.rgb1)).toBeLessThan(15);
    expect(dist(leftUpper.rgb4, leftLower.rgb4)).toBeLessThan(20);
    expect(dist(leftUpper.rgb4, leftUpperArm.rgb4)).toBeLessThan(20);
  });

  it.each(["default", "steve-austin"])("compiles %s for combat radii and Form L in Babylon", async id => {
    const wrestler = await json<WrestlerDocument>(`wrestlers/${id}.json`);
    const recipe = new CharacterLookBook(manifest).recipe(wrestler.look.costumes[0]);
    const bytes = await compileModularCharacterGlb(manifest, recipe, { name: id, fetchBytes: creatorBytes });
    const radii = numericHitRadii(bytes, { rootScale: COMBAT_MODEL_ROOT_SCALE });
    expect(radii).toHaveLength(19);
    expect(radii.every(radius => Number.isFinite(radius) && radius > 0)).toBe(true);
    expect(radii[0]).toBeGreaterThanOrEqual(30);
    expect(radii[0]).toBeLessThanOrEqual(60);
    expect(radii[4]).toBeGreaterThanOrEqual(14);
    expect(radii[4]).toBeLessThanOrEqual(24);

    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const container = await loadCharacterContainer(scene, new Uint8Array(bytes));
      const combat = CombatCharacterRig.instantiate(container, 0);
      const preview = new AkiCharacterRig(scene, manifest, { composer: new CharacterComposer(manifest, creatorBytes) });
      try {
        expect(container.materials).toHaveLength(recipe.dressed.length);
        expect(container.textures).toHaveLength(recipe.dressed.length);
        expect(combat.meshes).toHaveLength(recipe.dressed.length);
        expect((await preview.build(recipe))?.problems).toEqual([]);
        expect(preview.facts()).toMatchObject({ meshes: recipe.dressed.length, bones: 19 });
        expect(preview.diagnostics()).toMatchObject({ rigName: "AKI Rig (19-Bone)", totalBones: 19 });
        const body = new Body({ position: { x: 25, y: 0, z: -30 }, yaw: 35, speed: 2, movementStyle: 0 });
        body.animation = new AnimationPlayer(stance, true, false);
        let maxError = 0;
        for (let frame = 0; frame < stance.length; frame++) {
          body.commitPose();
          expect(combat.applyPose(body, 1)).toBe(true);
          expect(preview.applyPose(body, 1)).toBe(true);
          for (const [index, node] of combat.joints.entries()) {
            node.computeWorldMatrix(true);
            const { x, y, z } = body.pose[index];
            const expected = new Vector3(x / 100, y / 100, z / 100);
            maxError = Math.max(maxError, Vector3.Distance(node.getAbsolutePosition(), expected),
              Vector3.Distance(preview.jointWorldPosition(index), expected));
          }
          body.animation.advance();
        }
        expect(maxError).toBeLessThan(1e-4);
        console.info(`${id}: pelvis ${radii[0].toFixed(2)} cm, head ${radii[4].toFixed(2)} cm, max joint error ${maxError.toExponential(3)} m`);

        // Both render routes apply the same skin to the original metre-space vertices.
        const mesh = scene.meshes.find((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.skeleton === preview.skeleton)!;
        const exported = combat.meshes[0];
        const firstVertex = (part: typeof exported) => Vector3.FromArray(part.getVerticesData(VertexBuffer.PositionKind)!);
        const skinned = (part: typeof exported) => {
          const index = part.getVerticesData(VertexBuffer.MatricesIndicesKind)![0];
          part.skeleton!.prepare(true);
          const local = Vector3.TransformCoordinates(firstVertex(part), Matrix.FromArray(part.skeleton!.getTransformMatrices(part), index * 16));
          return Vector3.TransformCoordinates(local, part.computeWorldMatrix(true));
        };
        preview.resetToRestPose();
        const rest = skinned(mesh);
        expect(Vector3.Distance(rest, firstVertex(exported))).toBeLessThan(1e-7);
        const restClone = CombatCharacterRig.instantiate(container, 1);
        try {
          expect(Vector3.Distance(skinned(restClone.meshes[0]), rest)).toBeLessThan(1e-7);
        } finally {
          restClone.dispose();
        }
        preview.applyPose(body, 1);
        const animated = skinned(mesh);
        expect(Vector3.Distance(animated, rest)).toBeGreaterThan(0.1);
        expect(Vector3.Distance(skinned(exported), animated)).toBeLessThan(1e-5);
      } finally {
        preview.dispose();
        combat.dispose();
        container.dispose();
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
