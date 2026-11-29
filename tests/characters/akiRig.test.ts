import { readFile } from "node:fs/promises";
import { Matrix, Mesh, NullEngine, Scene, Vector3, VertexBuffer } from "@babylonjs/core";
import { beforeAll, describe, expect, it } from "vitest";
import { AKI_SKELETON_LINKS, computeAkiRigLayout, skinModularMeshToAki } from "@/data/characters/akiRig";
import { CharacterLookBook, type CharacterManifest, type WrestlerDocument } from "@/data/characters/characterLook";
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
    expect(hat).toMatchObject({ source: 10218, width: 32, height: 64 });
    expect(hat!.rgba.some((value, index) => index % 4 === 3 && value === 255)).toBe(true);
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
