import { readFile } from "node:fs/promises";
import { FreeCamera, NullEngine, Quaternion, Scene, Vector3 } from "@babylonjs/core";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition } from "../../src/data/combat/animations";
import { numericClip } from "../../src/data/combat/clips";
import { jointNames, jointParents } from "../../src/data/combat/skeleton";
import { AnimationPlayer, type AnimationClip, type PoseQuaternion } from "../../src/game/combat/animation";
import { Body } from "../../src/game/combat/body";
import { CombatCharacterRig, interpolateRotation, loadCharacterContainer } from "../../src/renderer/CombatCharacterRig";

const readAsset = (path: string) => readFile(new URL(`../../${path}`, import.meta.url));
const bodyAt = (yaw = 0) => new Body({ position: { x: 32, y: 90, z: -45 }, yaw, speed: 2, movementStyle: 0 });
let clip: AnimationClip;
let nonSkinnedClip: AnimationClip;

beforeAll(async () => {
  const definition = clipDefinition(15020);
  const bytes = await readAsset(definition.path);
  clip = numericClip(Uint8Array.from(bytes).buffer, definition, jointNames);
  const { localChannels: _channels, ...rest } = clip;
  nonSkinnedClip = rest;
});

describe("Form L simulation channels", () => {
  it("keeps 19 frozen joint rotations and translations, including all six animated translation channels", () => {
    const channels = clip.localChannels!;
    expect(Object.isFrozen(channels)).toBe(true);
    expect(channels).toHaveLength(clip.frames.length);
    const first = channels[0];
    const animatedTranslations = jointNames.filter((_, joint) =>
      channels.some(frame => {
        const t = first.translations[joint];
        const v = frame.translations[joint];
        return Math.hypot(t.x - v.x, t.y - v.y, t.z - v.z) > 1e-6;
      }));
    expect(animatedTranslations).toEqual([
      "pelvis", "lower-abdomen", "upper-body", "left-upper-leg", "left-upper-arm", "right-upper-leg", "right-upper-arm",
    ]);
    for (const frame of channels) {
      expect(Object.isFrozen(frame)).toBe(true);
      expect(Object.isFrozen(frame.rotations)).toBe(true);
      expect(Object.isFrozen(frame.translations)).toBe(true);
      expect(frame.rotations).toHaveLength(19);
      expect(frame.translations).toHaveLength(19);
      for (const q of frame.rotations) {
        expect(Object.isFrozen(q)).toBe(true);
        expect(Math.hypot(...q)).toBeCloseTo(1, 6);
      }
      for (const t of frame.translations) {
        expect(Object.isFrozen(t)).toBe(true);
        expect([t.x, t.y, t.z].every(Number.isFinite)).toBe(true);
      }
    }
    expect(clip.frames[0][0].y).toBeCloseTo(first.translations[0].y * 100);
    expect(new AnimationPlayer(nonSkinnedClip, false, false).localChannels()).toBeUndefined();
  });

  it("uses the same floor, endpoint and loop clock as position sampling", () => {
    const delayedEnd = { ...clip, length: clip.playedHalfFrames + 3 };
    const player = new AnimationPlayer(delayedEnd, true, true);
    const channels = clip.localChannels!;
    for (const [frame, index] of [[-3, 0], [0, 0], [2.75, 2], [999, clip.playedHalfFrames]]) {
      expect(player.sample(frame)).toBe(clip.frames[index]);
      expect(player.localChannels(frame)).toBe(channels[index]);
    }
    player.elapsed = delayedEnd.length - 1;
    expect(player.localChannels()).toBe(channels.at(-1));
    expect(player.joints).toBe(clip.frames.at(-1));
    player.advance();
    expect(player.frame).toBe(0);
    expect(player.localChannels()).toBe(channels[0]);

    const oneShot = new AnimationPlayer(delayedEnd, false, true);
    oneShot.elapsed = delayedEnd.length + 1;
    expect(oneShot.localChannels()).toBe(channels.at(-1));
  });

  it("commits matching pose and channel endpoints, with an explicit baseline for snaps", () => {
    const body = bodyAt(90);
    body.animation = new AnimationPlayer(clip, false, true);
    body.commitPose(true);
    expect(body.pose).toBe(body.previousPose);
    expect(body.poseChannels).toBe(body.previousPoseChannels);
    const local = Quaternion.FromArray([...clip.localChannels![0].rotations[0]]);
    const expected = Quaternion.RotationAxis(Vector3.Up(), Math.PI / 2).multiply(local);
    expect(Quaternion.Dot(expected, Quaternion.FromArray([...body.poseChannels!.pelvisRotation]))).toBeCloseTo(1, 6);

    const original = body.pose, originalChannels = body.poseChannels;
    body.animation.advance();
    const endpoint = { x: body.pelvis.x + 4, z: body.pelvis.z - 2 };
    body.animation = body.animation.continueWith(clip);
    body.rebasePelvis(endpoint);
    body.commitPose();
    expect(body.previousPose).toBe(original);
    expect(body.previousPoseChannels).toBe(originalChannels);
    expect(body.pose[0]).toMatchObject(endpoint);
    expect(body.poseChannels!.rotations).toBe(clip.localChannels![0].rotations);

    body.position.x += 210;
    body.yaw = 270;
    body.commitPose(true);
    expect(body.pose).toBe(body.previousPose);
    expect(body.poseChannels).toBe(body.previousPoseChannels);
    expect(body.previousPoseYaw).toBe(270);
    const afterSnap = body.pose;
    body.animation.advance();
    body.commitPose();
    expect(body.previousPose).toBe(afterSnap);

    body.animation = new AnimationPlayer(nonSkinnedClip, false, false);
    body.commitPose();
    expect(body.poseChannels).toBeUndefined();
    expect(body.previousPoseChannels).toBeDefined();
  });
});

describe("Babylon Form L retargeting", () => {
  it("slerps across yaw wrap and treats opposite quaternion signs as the same rotation", () => {
    const yaw = (degrees: number): PoseQuaternion => [
      0, Math.sin(degrees * Math.PI / 360), 0, Math.cos(degrees * Math.PI / 360),
    ];
    const result = new Quaternion(), first = new Quaternion(), second = new Quaternion();
    interpolateRotation(yaw(179), yaw(-179), .5, result, first, second);
    expect(Math.abs(result.y)).toBeCloseTo(1, 10);
    expect(result.w).toBeCloseTo(0, 10);
    const q = yaw(40);
    interpolateRotation(q, [-q[0], -q[1], -q[2], -q[3]], .5, result, first, second);
    expect(Math.abs(Quaternion.Dot(result, Quaternion.FromArray([...q])))).toBeCloseTo(1, 10);
  });

  it.each(["steve_austin", "aki_man"])("drives independent %s.glb clones in a right-handed NullEngine scene", async model => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    new FreeCamera("camera", new Vector3(0, 2, 5), scene);
    const container = await loadCharacterContainer(scene, await readAsset(`assets/characters/models/${model}.glb`), true);
    const a = CombatCharacterRig.instantiate(container, 0);
    const b = CombatCharacterRig.instantiate(container, 1);
    try {
      expect(container.animationGroups).toHaveLength(0);
      expect(a.animationGroupCount + b.animationGroupCount).toBe(0);
      expect(a.skeletonId).not.toBe(b.skeletonId);
      expect(new Set([...a.joints, ...b.joints])).toHaveProperty("size", 38);
      expect(a.meshes).toHaveLength(model === "steve_austin" ? 13 : 21);
      expect(a.meshes.every(mesh => mesh.alwaysSelectAsActiveMesh)).toBe(true);
      const points = (rig: CombatCharacterRig) => rig.joints.map(node => {
        node.computeWorldMatrix(true);
        return node.getAbsolutePosition().clone();
      });
      let maxAlignment = 0, maxLengthError = 0;
      for (const yaw of [0, 90, 180, 275]) {
        const body = bodyAt(yaw);
        body.animation = new AnimationPlayer(clip, false, true);
        const other = bodyAt(yaw + 30);
        other.position.x += 110;
        other.animation = new AnimationPlayer(clip, false, false);
        other.commitPose(true);
        b.applyPose(other, 1);
        const otherPelvis = points(b)[0];
        for (let frame = 0; frame <= 24; frame++) {
          body.animation.elapsed = frame;
          body.commitPose();
          expect(a.applyPose(body, 1)).toBe(true);
          for (const [joint, p] of points(a).entries()) {
            const { x, y, z } = body.pose[joint];
            maxAlignment = Math.max(maxAlignment, Math.hypot(p.x - x / 100, p.y - y / 100, p.z - z / 100));
          }
          a.applyPose(body, .5);
          const halfway = points(a);
          for (const [joint, parent] of jointParents.entries()) {
            if (parent < 0) continue;
            const old = body.previousPoseChannels!.translations[joint], cur = body.poseChannels!.translations[joint];
            const length = Math.hypot((old.x + cur.x) / 2, (old.y + cur.y) / 2, (old.z + cur.z) / 2);
            maxLengthError = Math.max(maxLengthError, Math.abs(Vector3.Distance(halfway[parent], halfway[joint]) - length));
          }
        }
        expect(Vector3.Distance(otherPelvis, points(b)[0])).toBeLessThan(1e-6);
      }
      console.info(`${model}: max alignment ${maxAlignment.toExponential(3)} m; midpoint length error ${maxLengthError.toExponential(3)} m`);
      expect(maxAlignment).toBeLessThanOrEqual(.001);
      expect(maxLengthError).toBeLessThan(1e-6);
    } finally {
      a.dispose();
      b.dispose();
      container.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
