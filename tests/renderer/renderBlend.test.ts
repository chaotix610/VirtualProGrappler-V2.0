import { readFile } from "node:fs/promises";
import { FreeCamera, NullEngine, Quaternion, Scene, Vector3, VertexBuffer } from "@babylonjs/core";
import { beforeAll, describe, expect, it } from "vitest";
import { clipDefinition } from "@/data/combat/animations";
import { combatCatalog } from "@/data/combat/catalog";
import { numericClip } from "@/data/combat/clips";
import { jointNames, jointParents } from "@/data/combat/skeleton";
import { loadStrikeClips } from "@/data/combat/strikeClips";
import { AnimationPlayer, type AnimationClip } from "@/game/combat/animation";
import { availableAttack } from "@/game/combat/attackSelection";
import { Body } from "@/game/combat/body";
import { angleDifference, heading } from "@/game/combat/geometry";
import { Match } from "@/game/combat/Match";
import { Wrestler } from "@/game/combat/Wrestler";
import {
  CombatCharacterRig,
  DEFAULT_BLEND_TICKS,
  interpolatePoint,
  interpolateRotation,
  loadCharacterContainer,
  METRES_PER_GAME_UNIT,
  powerQuaternionToRef,
  quaternionAngleDeg,
  swingTwistY,
} from "@/renderer/CombatCharacterRig";
import { CombatCharacterViews } from "@/renderer/CombatCharacterViews";
import { StrikePreview } from "@/ui/combat/strikePreview";

const readAsset = (path: string) => readFile(new URL(`../../${path}`, import.meta.url));

const ANIMATED_TRANSLATION_JOINTS = new Set(
  ["lower-abdomen", "upper-body", "left-upper-arm", "right-upper-arm", "left-upper-leg", "right-upper-leg"]
    .map(name => jointNames.indexOf(name)),
);
const FIXED_BONES = Array.from({ length: jointNames.length - 1 }, (_, i) => i + 1)
  .filter(joint => !ANIMATED_TRANSLATION_JOINTS.has(joint));

const CLIPS: Record<number, AnimationClip> = {};
const CLIP_FILES = [11737, 12519, 13093, 15020, 15022, 15023, 12520, 13540, 12877, 12153] as const;

beforeAll(async () => {
  for (const file of CLIP_FILES) {
    const def = clipDefinition(file);
    const bytes = await readAsset(def.path);
    CLIPS[file] = numericClip(Uint8Array.from(bytes).buffer, def, jointNames);
  }
});

function makeScene() {
  const engine = new NullEngine({
    renderWidth: 640, renderHeight: 480, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 4,
  });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  new FreeCamera("cam", new Vector3(0, 2, 5), scene);
  return { engine, scene };
}

function makeBody(yaw = 0, x = 0, z = 0) {
  return new Body({ position: { x, y: 90, z }, yaw, speed: 2, movementStyle: 0 });
}

function worldJoints(rig: CombatCharacterRig): Vector3[] {
  return rig.joints.map(node => {
    node.computeWorldMatrix(true);
    return node.getAbsolutePosition().clone();
  });
}

function maxJointDist(a: readonly Vector3[], b: readonly Vector3[]): number {
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Vector3.Distance(a[i], b[i]));
  return worst;
}

function boneLengths(points: readonly Vector3[]): number[] {
  return Array.from({ length: jointParents.length }, (_, j) =>
    j === 0 ? 0 : Vector3.Distance(points[j], points[jointParents[j]]));
}

/** Recovers the drawn world pelvis quaternion `dispPelvisQ` from the rig's actual Babylon pelvis TransformNode. */
function capturePelvisBind(rig: CombatCharacterRig, body: Body): Quaternion {
  rig.joints[0].computeWorldMatrix(true);
  const worldQ = rig.joints[0].absoluteRotationQuaternion.clone().normalize();
  const refQ = Quaternion.FromArray([...body.poseChannels!.pelvisRotation]).normalize();
  return refQ.conjugate().multiply(worldQ).normalize();
}

function actualPelvisWorldQ(rig: CombatCharacterRig, pelvisBind: Quaternion): Quaternion {
  rig.joints[0].computeWorldMatrix(true);
  return rig.joints[0].absoluteRotationQuaternion.clone().normalize().multiply(pelvisBind.conjugate()).normalize();
}

function refPelvisQ(body: Body, alpha: number): Quaternion {
  const cur = body.poseChannels!;
  const prev = body.previousPoseChannels ?? cur;
  const out = new Quaternion(), a = new Quaternion(), b = new Quaternion();
  interpolateRotation(prev.pelvisRotation, cur.pelvisRotation, alpha, out, a, b);
  return out;
}

function yawErrorDeg(actualQ: Quaternion, expectedQ: Quaternion): number {
  const sA = new Quaternion(), tA = new Quaternion();
  const sB = new Quaternion(), tB = new Quaternion();
  swingTwistY(actualQ, sA, tA);
  swingTwistY(expectedQ, sB, tB);
  return quaternionAngleDeg(tA.multiply(tB.conjugate()));
}

/** Root-relative joints with simulated pelvis twist removed (exact counterpart to continuity.py `local_points`). */
function localPoints(points: readonly Vector3[], refQ: Quaternion): Vector3[] {
  const swing = new Quaternion(), twist = new Quaternion();
  swingTwistY(refQ, swing, twist);
  const invTwist = twist.conjugate();
  const root = points[0];
  return points.map(p => {
    const rel = p.subtract(root);
    const out = new Vector3();
    rel.rotateByQuaternionToRef(invTwist, out);
    return out;
  });
}

/** Samples CPU-skinned world vertices across every mesh of a rig for Form L mesh-step verification. */
function skinnedWorldVertices(rig: CombatCharacterRig): Float32Array[] {
  for (const node of rig.joints) node.computeWorldMatrix(true);
  const skeleton = rig.meshes[0].skeleton!;
  skeleton.prepare(true);
  return rig.meshes.map(mesh => {
    mesh.computeWorldMatrix(true);
    const data = mesh.getPositionData(true, true);
    if (!data) throw new Error(`Missing skinned position data on ${mesh.name}`);
    const world = mesh.getWorldMatrix();
    const out = new Float32Array(data.length);
    const tmp = new Vector3();
    for (let i = 0; i < data.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(data[i], data[i + 1], data[i + 2], world, tmp);
      out[i] = tmp.x;
      out[i + 1] = tmp.y;
      out[i + 2] = tmp.z;
    }
    return out;
  });
}

function maxVertexDist(a: readonly Float32Array[], b: readonly Float32Array[]): number {
  let worst = 0;
  for (let m = 0; m < a.length; m++) {
    const va = a[m], vb = b[m];
    for (let i = 0; i < va.length; i += 3) {
      worst = Math.max(worst, Math.hypot(va[i] - vb[i], va[i + 1] - vb[i + 1], va[i + 2] - vb[i + 2]));
    }
  }
  return worst;
}

describe("DEV-06 quaternion math helpers", () => {
  it("decomposes swing * twist about +Y accurately and sign-agnostically", () => {
    const swing = new Quaternion(), twist = new Quaternion();
    const cases = [
      Quaternion.RotationYawPitchRoll(1.2, 0.3, -0.25),
      Quaternion.RotationYawPitchRoll(-2.7, -0.5, 0.4),
      Quaternion.RotationYawPitchRoll(Math.PI, 0.15, -0.1),
      Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI), // 180° X flip singularity
      Quaternion.RotationAxis(new Vector3(0, 1, 0), 2.1),
      Quaternion.Identity(),
    ];
    for (const q of cases) {
      swingTwistY(q, swing, twist);
      expect(Math.abs(swing.y)).toBeLessThan(1e-12);
      expect(Math.abs(twist.x)).toBeLessThan(1e-12);
      expect(Math.abs(twist.z)).toBeLessThan(1e-12);
      const recomposed = swing.multiply(twist).normalize();
      expect(quaternionAngleDeg(recomposed.multiply(q.conjugate()))).toBeLessThan(1e-10);

      // Negated quaternion represents the same rotation.
      const neg = new Quaternion(-q.x, -q.y, -q.z, -q.w);
      const swingNeg = new Quaternion(), twistNeg = new Quaternion();
      swingTwistY(neg, swingNeg, twistNeg);
      expect(quaternionAngleDeg(swingNeg.multiply(swing.conjugate()))).toBeLessThan(1e-10);
      expect(quaternionAngleDeg(twistNeg.multiply(twist.conjugate()))).toBeLessThan(1e-10);
    }
    // 180° X flip has 180° swing (non-upright) and 0° twist.
    swingTwistY(new Quaternion(1, 0, 0, 0), swing, twist);
    expect(quaternionAngleDeg(swing)).toBeCloseTo(180, 6);
    expect(quaternionAngleDeg(twist)).toBeCloseTo(0, 6);
  });

  it("raises quaternions to powers along the shortest arc with sign invariance", () => {
    const q = Quaternion.RotationAxis(new Vector3(1, 2, -1).normalize(), (120 * Math.PI) / 180);
    const neg = new Quaternion(-q.x, -q.y, -q.z, -q.w);
    const out = new Quaternion(), outNeg = new Quaternion();
    powerQuaternionToRef(q, 0, out);
    expect(quaternionAngleDeg(out)).toBeLessThan(1e-12);
    powerQuaternionToRef(q, 0.5, out);
    powerQuaternionToRef(neg, 0.5, outNeg);
    expect(quaternionAngleDeg(out)).toBeCloseTo(60, 8);
    expect(quaternionAngleDeg(out.multiply(outNeg.conjugate()))).toBeLessThan(1e-10);
    powerQuaternionToRef(q, 1, out);
    expect(quaternionAngleDeg(out.multiply(q.conjugate()))).toBeLessThan(1e-10);
    // Tiny rotation stays finite and near identity.
    powerQuaternionToRef(new Quaternion(1e-14, 0, 0, 1).normalize(), 0.5, out);
    expect(quaternionAngleDeg(out)).toBeLessThan(1e-10);
  });
});

describe("DEV-06 render-only cross-clip pose blending", () => {
  it.each(["steve_austin", "aki_man"])(
    "smooths 48 -> 1 (12519 -> 11737) on %s.glb with exact root, yaw, fixed bones, and convergence at k+2",
    async model => {
      const { engine, scene } = makeScene();
      const container = await loadCharacterContainer(scene, await readAsset(`assets/characters/models/${model}.glb`), true);
      const blended = CombatCharacterRig.instantiate(container, 0);
      const reference = CombatCharacterRig.instantiate(container, 1);
      reference.setBlendTicks(0);
      expect(blended.blendTicks).toBe(DEFAULT_BLEND_TICKS);
      try {
        const body = makeBody(37, -110, 110);
        body.animation = new AnimationPlayer(CLIPS[12519], false, true);
        body.commitPose(true);
        blended.applyPose(body, 1, 0);
        reference.applyPose(body, 1, 0);
        const pelvisBind = capturePelvisBind(reference, body);
        const restLengths = boneLengths(worldJoints(reference));

        const alphas = [0, 0.25, 0.5, 0.75] as const;
        let prevBlendedLocal: Vector3[] | null = null;
        let prevRefLocal: Vector3[] | null = null;
        let prevBlendedVerts: Float32Array[] | null = null;
        let prevRefVerts: Float32Array[] | null = null;
        let peakBlendedLocalStep = 0;
        let peakRefLocalStep = 0;
        let peakBlendedMeshStep = 0;
        let peakRefMeshStep = 0;
        let maxPelvisPosErr = 0;
        let maxPelvisYawErr = 0;
        let maxFixedBoneErr = 0;
        let maxMidBlendDev = 0;

        // Tick 1: non-snap switch 12519 -> 11737; ticks 2..4: advance 11737.
        for (let tick = 1; tick <= 4; tick++) {
          if (tick === 1) {
            body.animation = new AnimationPlayer(CLIPS[11737], true, true);
            body.position.x += 2;
            body.yaw += 12;
          } else {
            body.animation!.advance();
            body.position.x += 1;
            body.yaw += 3;
          }
          body.commitPose(false);
          for (const alpha of alphas) {
            expect(blended.applyPose(body, alpha, tick)).toBe(true);
            expect(reference.applyPose(body, alpha, tick)).toBe(true);
            const bp = worldJoints(blended);
            const rp = worldJoints(reference);
            const rq = refPelvisQ(body, alpha);
            const bq = actualPelvisWorldQ(blended, pelvisBind);

            maxPelvisPosErr = Math.max(maxPelvisPosErr, Vector3.Distance(bp[0], rp[0]));
            maxPelvisYawErr = Math.max(maxPelvisYawErr, yawErrorDeg(bq, rq));
            const bLens = boneLengths(bp);
            for (const j of FIXED_BONES) maxFixedBoneErr = Math.max(maxFixedBoneErr, Math.abs(bLens[j] - restLengths[j]));
            if (tick <= 3) maxMidBlendDev = Math.max(maxMidBlendDev, maxJointDist(bp, rp));

            const bLocal = localPoints(bp, rq);
            const rLocal = localPoints(rp, rq);
            if (prevBlendedLocal && prevRefLocal) {
              peakBlendedLocalStep = Math.max(peakBlendedLocalStep, maxJointDist(bLocal, prevBlendedLocal));
              peakRefLocalStep = Math.max(peakRefLocalStep, maxJointDist(rLocal, prevRefLocal));
            }
            prevBlendedLocal = bLocal;
            prevRefLocal = rLocal;

            const bVerts = skinnedWorldVertices(blended);
            const rVerts = skinnedWorldVertices(reference);
            if (prevBlendedVerts && prevRefVerts) {
              peakBlendedMeshStep = Math.max(peakBlendedMeshStep, maxVertexDist(bVerts, prevBlendedVerts));
              peakRefMeshStep = Math.max(peakRefMeshStep, maxVertexDist(rVerts, prevRefVerts));
            }
            prevBlendedVerts = bVerts;
            prevRefVerts = rVerts;
          }
          // At tick k + 2 (tick 3) alpha = 1, blend reaches w = 1 -> 0.000 deviation.
          if (tick === 3) {
            blended.applyPose(body, 1, tick);
            reference.applyPose(body, 1, tick);
            expect(blended.isBlending).toBe(false);
            expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
          }
          if (tick === 4) {
            expect(blended.isBlending).toBe(false);
            expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
          }
        }

        // BLEND-D1: visible reduction on both local joint step and skinned mesh vertex step.
        expect(maxMidBlendDev).toBeGreaterThan(0.2);
        expect(peakRefLocalStep).toBeGreaterThan(0.15);
        expect(peakBlendedLocalStep).toBeLessThan(peakRefLocalStep * 0.45);
        expect(peakBlendedMeshStep).toBeLessThan(peakRefMeshStep * 0.6);
        // BLEND-D2: root & fixed-bone invariants hold on every blended sample.
        expect(maxPelvisPosErr).toBeLessThan(1e-6);
        expect(maxPelvisYawErr).toBeLessThan(1e-5);
        expect(maxFixedBoneErr).toBeLessThan(1e-5);
      } finally {
        blended.dispose();
        reference.dispose();
        container.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it("is tick-clocked (Pause freezes, Step advances deterministically) and matches omitted-tick auto-advance", async () => {
    const { engine, scene } = makeScene();
    const container = await loadCharacterContainer(scene, await readAsset("assets/characters/models/steve_austin.glb"), true);
    const explicitRig = CombatCharacterRig.instantiate(container, 0);
    const autoRig = CombatCharacterRig.instantiate(container, 1);
    const refRig = CombatCharacterRig.instantiate(container, 2);
    refRig.setBlendTicks(0);
    try {
      const body = makeBody(0);
      body.animation = new AnimationPlayer(CLIPS[12519], false, true);
      body.commitPose(true);
      explicitRig.applyPose(body, 1, 10);
      autoRig.applyPose(body, 1);
      refRig.applyPose(body, 1, 10);

      // Tick 11: switch to 11737.
      body.animation = new AnimationPlayer(CLIPS[11737], true, true);
      body.commitPose(false);

      // Pause: repeated renders at (tick=11, alpha=1) keep the exact same pose (w = 1/3).
      explicitRig.applyPose(body, 1, 11);
      autoRig.applyPose(body, 1);
      refRig.applyPose(body, 1, 11);
      expect(explicitRig.isBlending).toBe(true);
      const pausedPose1 = worldJoints(explicitRig);
      const devAtTick11 = maxJointDist(pausedPose1, worldJoints(refRig));
      expect(devAtTick11).toBeGreaterThan(0.15);
      expect(maxJointDist(pausedPose1, worldJoints(autoRig))).toBeLessThan(1e-6);

      // Re-sample multiple times while paused (including out-of-order alphas).
      explicitRig.applyPose(body, 0.25, 11);
      const atQuarter = worldJoints(explicitRig);
      explicitRig.applyPose(body, 1, 11);
      expect(maxJointDist(worldJoints(explicitRig), pausedPose1)).toBeLessThan(1e-6);
      explicitRig.applyPose(body, 0.25, 11);
      expect(maxJointDist(worldJoints(explicitRig), atQuarter)).toBeLessThan(1e-6);
      autoRig.applyPose(body, 0.25);
      expect(maxJointDist(worldJoints(autoRig), atQuarter)).toBeLessThan(1e-6);

      // Step one update -> tick 12 (w = 2/3 -> strictly smaller deviation than tick 11).
      body.animation.advance();
      body.commitPose(false);
      explicitRig.applyPose(body, 1, 12);
      autoRig.applyPose(body, 1);
      refRig.applyPose(body, 1, 12);
      const devAtTick12 = maxJointDist(worldJoints(explicitRig), worldJoints(refRig));
      expect(devAtTick12).toBeGreaterThan(0.05);
      expect(devAtTick12).toBeLessThan(devAtTick11);
      expect(maxJointDist(worldJoints(explicitRig), worldJoints(autoRig))).toBeLessThan(1e-6);

      // Step one update -> tick 13 (w = 1 at alpha = 1 -> exact convergence, while alpha = 0.5 is still mid-blend).
      body.animation.advance();
      body.commitPose(false);
      explicitRig.applyPose(body, 0.5, 13);
      autoRig.applyPose(body, 0.5);
      refRig.applyPose(body, 0.5, 13);
      expect(explicitRig.isBlending).toBe(true);
      expect(maxJointDist(worldJoints(explicitRig), worldJoints(refRig))).toBeGreaterThan(0.02);
      expect(maxJointDist(worldJoints(explicitRig), worldJoints(autoRig))).toBeLessThan(1e-6);

      explicitRig.applyPose(body, 1, 13);
      autoRig.applyPose(body, 1);
      refRig.applyPose(body, 1, 13);
      expect(explicitRig.isBlending).toBe(false);
      expect(autoRig.isBlending).toBe(false);
      expect(maxJointDist(worldJoints(explicitRig), worldJoints(refRig))).toBeLessThan(1e-6);
      expect(maxJointDist(worldJoints(autoRig), worldJoints(refRig))).toBeLessThan(1e-6);
    } finally {
      explicitRig.dispose();
      autoRig.dispose();
      refRig.dispose();
      container.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it("exempts commitPose(true) snaps (15020 -> 15022) and cancels an active blend on snap (BLEND-D4)", async () => {
    const { engine, scene } = makeScene();
    const container = await loadCharacterContainer(scene, await readAsset("assets/characters/models/steve_austin.glb"), true);
    const blended = CombatCharacterRig.instantiate(container, 0);
    const reference = CombatCharacterRig.instantiate(container, 1);
    reference.setBlendTicks(0);
    try {
      const body = makeBody(90);
      body.animation = new AnimationPlayer(CLIPS[15020], false, true);
      body.animation.elapsed = CLIPS[15020].playedHalfFrames;
      body.commitPose(true);
      blended.applyPose(body, 1, 1);
      reference.applyPose(body, 1, 1);

      // Counter handoff 15020 -> 15022: mid-tick commitPose(true) followed by end-of-tick commitPose(false).
      body.animation = new AnimationPlayer(CLIPS[15022], true, true);
      body.commitPose(true);
      body.animation.advance();
      body.commitPose(false);
      for (const alpha of [0, 0.25, 0.5, 0.75, 1]) {
        blended.applyPose(body, alpha, 2);
        reference.applyPose(body, alpha, 2);
        expect(blended.isBlending).toBe(false);
        expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
      }

      // Now start a real non-snap blend (12519 -> 11737), then interrupt it with a commitPose(true) snap.
      body.animation = new AnimationPlayer(CLIPS[12519], false, true);
      body.commitPose(true);
      blended.applyPose(body, 1, 3);
      reference.applyPose(body, 1, 3);

      body.animation = new AnimationPlayer(CLIPS[11737], true, true);
      body.commitPose(false);
      blended.applyPose(body, 0.5, 4);
      reference.applyPose(body, 0.5, 4);
      expect(blended.isBlending).toBe(true);
      expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeGreaterThan(0.15);

      // Standalone commitPose(true) snap on tick 5 cancels the active blend cleanly.
      body.position.x += 50;
      body.commitPose(true);
      for (const alpha of [0, 0.5, 1]) {
        blended.applyPose(body, alpha, 5);
        reference.applyPose(body, alpha, 5);
        expect(blended.isBlending).toBe(false);
        expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
      }
    } finally {
      blended.dispose();
      reference.dispose();
      container.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it("never triggers a blend on a loop wrap of the same AnimationPlayer (BLEND-D3)", async () => {
    const { engine, scene } = makeScene();
    const container = await loadCharacterContainer(scene, await readAsset("assets/characters/models/steve_austin.glb"), true);
    const blended = CombatCharacterRig.instantiate(container, 0);
    const reference = CombatCharacterRig.instantiate(container, 1);
    reference.setBlendTicks(0);
    try {
      const body = makeBody(0);
      const player = new AnimationPlayer(CLIPS[15023], true, true);
      player.elapsed = CLIPS[15023].length - 1;
      body.animation = player;
      body.commitPose(true);
      blended.applyPose(body, 1, 1);
      reference.applyPose(body, 1, 1);

      // Advance across the loop wrap boundary (same AnimationPlayer reference, frame wraps to 0).
      player.advance();
      expect(player.frame).toBe(0);
      body.commitPose(false);
      for (const alpha of [0, 0.25, 0.5, 0.75, 1]) {
        blended.applyPose(body, alpha, 2);
        reference.applyPose(body, alpha, 2);
        expect(blended.isBlending).toBe(false);
        expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
      }
    } finally {
      blended.dispose();
      reference.dispose();
      container.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it("enforces posture-flip guard (13540 -> 12877, 15023 -> 12520) and pelvis auto mode (BLEND-D2, BLEND-D5)", async () => {
    const { engine, scene } = makeScene();
    const container = await loadCharacterContainer(scene, await readAsset("assets/characters/models/steve_austin.glb"), true);
    const blended = CombatCharacterRig.instantiate(container, 0);
    const reference = CombatCharacterRig.instantiate(container, 1);
    reference.setBlendTicks(0);
    try {
      // 1) Guarded non-upright > 90° flips: 13540 (end) -> 12877 (164.9°) and 15023 -> 12520 (178.2°) at same yaw.
      for (const [fromFile, fromFrame, toFile] of [
        [13540, CLIPS[13540].playedHalfFrames, 12877],
        [15023, CLIPS[15023].playedHalfFrames, 12520],
      ] as const) {
        const body = makeBody(0);
        const fromPlayer = new AnimationPlayer(CLIPS[fromFile], false, true);
        fromPlayer.elapsed = fromFrame;
        body.animation = fromPlayer;
        body.commitPose(true);
        blended.resetBlend();
        reference.resetBlend();
        blended.applyPose(body, 1, 1);
        reference.applyPose(body, 1, 1);

        body.animation = new AnimationPlayer(CLIPS[toFile], false, true);
        body.commitPose(false);
        for (const alpha of [0, 0.25, 0.5, 0.75, 1]) {
          blended.applyPose(body, alpha, 2);
          reference.applyPose(body, alpha, 2);
          expect(blended.isBlending).toBe(false);
          expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
        }
      }

      // 2) Non-upright switch with < 90° pelvis rotation change (12877 -> 12153): blends joints 1..18, pelvis = auto -> none.
      {
        const body = makeBody(0);
        body.animation = new AnimationPlayer(CLIPS[12877], false, true);
        body.commitPose(true);
        blended.resetBlend();
        reference.resetBlend();
        blended.applyPose(body, 1, 1);
        reference.applyPose(body, 1, 1);
        const pelvisBind = capturePelvisBind(reference, body);

        body.animation = new AnimationPlayer(CLIPS[12153], false, true);
        body.commitPose(false);
        blended.applyPose(body, 0.5, 2);
        reference.applyPose(body, 0.5, 2);
        expect(blended.isBlending).toBe(true);
        // Pelvis world rotation draws exactly as today (0° difference from reference, including swing).
        const bq = actualPelvisWorldQ(blended, pelvisBind);
        const rq = actualPelvisWorldQ(reference, pelvisBind);
        expect(quaternionAngleDeg(bq.multiply(rq.conjugate()))).toBeLessThan(1e-5);
      }

      // 3) Upright switch with > 90° yaw change (12519 -> 11737, yaw 0° -> 130°): NOT guarded; blends with 0° yaw error!
      {
        const body = makeBody(0);
        body.animation = new AnimationPlayer(CLIPS[12519], false, true);
        body.commitPose(true);
        blended.resetBlend();
        reference.resetBlend();
        blended.applyPose(body, 1, 1);
        reference.applyPose(body, 1, 1);
        const pelvisBind = capturePelvisBind(reference, body);

        body.yaw = 130;
        body.animation = new AnimationPlayer(CLIPS[11737], true, true);
        body.commitPose(false);
        for (const alpha of [0, 0.25, 0.5, 0.75, 1]) {
          blended.applyPose(body, alpha, 2);
          reference.applyPose(body, alpha, 2);
          expect(blended.isBlending).toBe(true);
          const bq = actualPelvisWorldQ(blended, pelvisBind);
          const rq = refPelvisQ(body, alpha);
          expect(yawErrorDeg(bq, rq)).toBeLessThan(1e-5);
        }
      }
    } finally {
      blended.dispose();
      reference.dispose();
      container.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it.each([[13540, 12877, 1], [15023, 12521, 8]])(
    "blends the engine's resolved %i -> %i switch", async (outgoing, incoming, maxPelvisAngle) => {
      const roster = combatCatalog.wrestlers.slice(0, 2);
      const clips = await loadStrikeClips(roster.map(w => w.moveset), combatCatalog,
        async path => Uint8Array.from(await readAsset(path)).buffer);
      if (outgoing === 13540) await clips.load([13539, 13540]);
      const preview = new StrikePreview(clips, () => Array(19).fill(15), file => combatCatalog.clip(file).placement!);
      const match = new Match({ seed: 42n, states: preview.motion.states, animation: preview.motion });
      const [rock, austin] = roster.map((w, index) => match.addWrestler({
        ...w, regions: preview.regions,
        body: {
          position: { x: index ? 69.35645 : 0, y: 90, z: index ? 110.77122 : 0 },
          yaw: index ? -116.41728 : 90, speed: 2, movementStyle: 0,
        },
      }));
      preview.motion.initializeFocus(match);
      const body = (outgoing === 13540 ? austin : rock).body!;
      if (outgoing === 13540) {
        preview.combat.counters.moves.start(rock, 60, rock, austin, match, 85, 86, undefined, "move");
        while (austin.frame < 72 && match.tick < 75) match.update();
        expect(austin.frame).toBe(72);
      } else {
        const hold = availableAttack(rock.moveset!, 312, combatCatalog)!;
        expect(preview.mat.startSubmission(rock, hold, austin, rock, match)).not.toBeNull();
      }
      expect(body.animation!.clip.file).toBe(outgoing);

      const { engine, scene } = makeScene();
      const container = await loadCharacterContainer(scene, await readAsset("assets/characters/models/steve_austin.glb"), true);
      const blended = CombatCharacterRig.instantiate(container, 0);
      const reference = CombatCharacterRig.instantiate(container, 1);
      reference.setBlendTicks(0);
      try {
        while (body.animation!.clip.file === outgoing && match.tick < 77) {
          blended.applyPose(body, 1, match.tick);
          reference.applyPose(body, 1, match.tick);
          match.update();
        }
        expect(body.animation!.clip.file).toBe(incoming);
        const from = Quaternion.FromArray([...body.previousPoseChannels!.pelvisRotation]);
        const to = Quaternion.FromArray([...body.poseChannels!.pelvisRotation]);
        expect(quaternionAngleDeg(to.multiply(from.conjugate()))).toBeLessThan(maxPelvisAngle);
        blended.applyPose(body, 0.5, match.tick);
        reference.applyPose(body, 0.5, match.tick);
        expect(blended.isBlending).toBe(true);
        const blendJoints = worldJoints(blended), referenceJoints = worldJoints(reference);
        expect(Vector3.Distance(blendJoints[0], referenceJoints[0])).toBeLessThan(1e-6);
        expect(maxJointDist(blendJoints, referenceJoints)).toBeGreaterThan(0.001);
        for (let update = 0; update < 2; update++) {
          match.update();
          blended.applyPose(body, 1, match.tick);
          reference.applyPose(body, 1, match.tick);
        }
        expect(blended.isBlending).toBe(false);
        expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
      } finally {
        blended.dispose();
        reference.dispose();
        container.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it("composes chained switches smoothly with zero pop at re-entry (13093 -> 12519 -> 11737, BLEND-D8)", async () => {
    const { engine, scene } = makeScene();
    const container = await loadCharacterContainer(scene, await readAsset("assets/characters/models/steve_austin.glb"), true);
    const blended = CombatCharacterRig.instantiate(container, 0);
    const reference = CombatCharacterRig.instantiate(container, 1);
    reference.setBlendTicks(0);
    try {
      const body = makeBody(20);
      const strike = new AnimationPlayer(CLIPS[13093], false, true);
      strike.elapsed = CLIPS[13093].playedHalfFrames;
      body.animation = strike;
      body.commitPose(true);
      blended.applyPose(body, 1, 10);
      reference.applyPose(body, 1, 10);
      const pelvisBind = capturePelvisBind(reference, body);
      const restLengths = boneLengths(worldJoints(reference));

      // Tick 11: first switch 13093 -> 12519 (only 1 tick before second switch!).
      body.animation = new AnimationPlayer(CLIPS[12519], false, true);
      body.commitPose(false);
      blended.applyPose(body, 1, 11);
      reference.applyPose(body, 1, 11);
      expect(blended.isBlending).toBe(true);
      const drawnAtEndOf12519 = worldJoints(blended);
      // Confirm 12519 had a real residual offset from 13093 at alpha = 1.
      expect(maxJointDist(drawnAtEndOf12519, worldJoints(reference))).toBeGreaterThan(0.05);

      // Tick 12: chained switch 12519 -> 11737 while first blend still has 2/3 residual!
      body.animation = new AnimationPlayer(CLIPS[11737], true, true);
      body.commitPose(false);
      blended.applyPose(body, 0, 12);
      reference.applyPose(body, 0, 12);
      expect(blended.isBlending).toBe(true);
      // Zero pop across the chained switch boundary: tick 12 alpha=0 == tick 11 alpha=1!
      expect(maxJointDist(worldJoints(blended), drawnAtEndOf12519)).toBeLessThan(1e-5);

      // Verify root/yaw/fixed-bone exactness throughout ticks 12..14 and full convergence at tick 14 alpha=1.
      for (let tick = 12; tick <= 14; tick++) {
        if (tick > 12) {
          body.animation.advance();
          body.commitPose(false);
        }
        for (const alpha of [0, 0.25, 0.5, 0.75, 1]) {
          blended.applyPose(body, alpha, tick);
          reference.applyPose(body, alpha, tick);
          const bp = worldJoints(blended);
          const rp = worldJoints(reference);
          expect(Vector3.Distance(bp[0], rp[0])).toBeLessThan(1e-6);
          expect(yawErrorDeg(actualPelvisWorldQ(blended, pelvisBind), refPelvisQ(body, alpha))).toBeLessThan(1e-5);
          const lens = boneLengths(bp);
          for (const j of FIXED_BONES) expect(Math.abs(lens[j] - restLengths[j])).toBeLessThan(1e-5);
        }
      }
      expect(blended.isBlending).toBe(false);
      expect(maxJointDist(worldJoints(blended), worldJoints(reference))).toBeLessThan(1e-6);
    } finally {
      blended.dispose();
      reference.dispose();
      container.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it("handles hard resets, tick regression, missing channels, hot-swap, and blendTicks=0 cleanly (BLEND-D6)", async () => {
    const { engine, scene } = makeScene();
    const load = async (path: string) => loadCharacterContainer(scene, await readAsset(path), true);
    const views = new CombatCharacterViews(scene, jointParents, undefined, load);
    try {
      expect(() => views.setBlendTicks(-1)).toThrow(RangeError);
      expect(() => views.setBlendTicks(Number.NaN)).toThrow(RangeError);

      const austin = "assets/characters/models/steve_austin.glb";
      const aki = "assets/characters/models/aki_man.glb";
      await views.setModel(0, austin);
      await views.stageModel(aki);
      await scene.whenReadyAsync();

      const w = new Wrestler(0, { body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
      const body = w.body!;
      const startSwitch = (tickBase: number) => {
        body.animation = new AnimationPlayer(CLIPS[12519], false, true);
        body.commitPose(true);
        views.applyPoses([w], 1, tickBase);
        body.animation = new AnimationPlayer(CLIPS[11737], true, true);
        body.commitPose(false);
        views.applyPoses([w], 0.5, tickBase + 1);
      };

      // 1) resetBlend() mid-blend clears blend immediately.
      startSwitch(1);
      expect(views.inspect()[0].blending).toBe(true);
      views.resetBlend(0);
      views.applyPoses([w], 0.5, 2);
      expect(views.inspect()[0].blending).toBe(false);

      // 2) Tick regression (match reset back to tick 0) and new Body instance both clear blend automatically.
      startSwitch(10);
      expect(views.inspect()[0].blending).toBe(true);
      body.animation = new AnimationPlayer(CLIPS[12519], false, true);
      body.commitPose(false);
      views.applyPoses([w], 0.5, 0);
      expect(views.inspect()[0].blending).toBe(false);

      startSwitch(15);
      expect(views.inspect()[0].blending).toBe(true);
      const resetWrestler = new Wrestler(0, { body: { position: { x: 0, y: 90, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 } });
      resetWrestler.body!.animation = new AnimationPlayer(CLIPS[12519], false, true);
      resetWrestler.body!.commitPose(true);
      views.applyPoses([resetWrestler], 0.5, 16);
      expect(views.inspect()[0].blending).toBe(false);

      // 3) Missing channels clears blend and returning to channels draws unblended first frame.
      startSwitch(20);
      expect(views.inspect()[0].blending).toBe(true);
      const { localChannels: _omit, ...noChannelsClip } = CLIPS[11737];
      body.animation = new AnimationPlayer(noChannelsClip, true, true);
      body.commitPose(false);
      views.applyPoses([w], 0.5, 22);
      expect(views.inspect()[0]).toMatchObject({ status: "missing-channels", blending: false });
      body.animation = new AnimationPlayer(CLIPS[11737], true, true);
      body.commitPose(false);
      views.applyPoses([w], 0.5, 23);
      expect(views.inspect()[0]).toMatchObject({ status: "ready", blending: false });

      // 4) Hot-swap via commitStagedModel clears blend and inherits configured blendTicks.
      startSwitch(30);
      expect(views.inspect()[0].blending).toBe(true);
      views.commitStagedModel(0, aki, Array(19).fill(15));
      views.applyPoses([w], 0.5, 31);
      expect(views.inspect()[0]).toMatchObject({ path: aki, blending: false, blendTicks: DEFAULT_BLEND_TICKS });

      // 5) blendTicks = 0 disables blending immediately and persists across future model swaps.
      startSwitch(40);
      expect(views.inspect()[0].blending).toBe(true);
      views.setBlendTicks(0);
      views.applyPoses([w], 0.5, 41);
      expect(views.inspect()[0]).toMatchObject({ blending: false, blendTicks: 0 });
      views.commitStagedModel(0, austin, Array(19).fill(15));
      startSwitch(50);
      expect(views.inspect()[0]).toMatchObject({ blending: false, blendTicks: 0 });
    } finally {
      views.dispose();
      engine.dispose();
    }
  });

  it("draws skeleton, hitBounds, and focus overlays from Body.pose gameplay truth mid-blend (BLEND-D7)", async () => {
    const { engine, scene } = makeScene();
    const austin = "assets/characters/models/steve_austin.glb";
    const load = async (path: string) => loadCharacterContainer(scene, await readAsset(path), true);
    const views = new CombatCharacterViews(scene, jointParents, undefined, load);
    try {
      await Promise.all([views.setModel(0, austin), views.setModel(1, austin)]);
      await scene.whenReadyAsync();
      const radii = Array.from({ length: 19 }, (_, j) => 12 + j);
      views.setHitRadii(0, radii);
      views.overlays = { skeleton: true, hitBounds: true, focus: true };

      const p1 = new Wrestler(0, { body: { position: { x: -110, y: 90, z: 40 }, yaw: 45, speed: 2, movementStyle: 0 } });
      const p2 = new Wrestler(1, { body: { position: { x: 110, y: 90, z: -20 }, yaw: -135, speed: 2, movementStyle: 0 } });
      p1.body!.focus = p2;
      p2.body!.focus = p1;

      p1.body!.animation = new AnimationPlayer(CLIPS[12519], false, true);
      p2.body!.animation = new AnimationPlayer(CLIPS[11737], true, true);
      p1.body!.commitPose(true);
      p2.body!.commitPose(true);
      views.applyPoses([p1, p2], 1, 0);

      // Tick 1: switch P1 12519 -> 11737 (large mid-blend deviation on fingers/arms) and advance P2.
      p1.body!.animation = new AnimationPlayer(CLIPS[11737], true, true);
      p1.body!.yaw = 60;
      p1.body!.position.x += 10;
      p1.body!.commitPose(false);
      p2.body!.animation.advance();
      p2.body!.position.z += 8;
      p2.body!.commitPose(false);

      const alpha = 0.5;
      views.applyPoses([p1, p2], alpha, 1);

      const expectedGameplay = p1.body!.pose.map((cur, joint) => {
        const out = new Vector3();
        interpolatePoint(p1.body!.previousPose[joint] ?? cur, cur, alpha, out);
        return out.scaleInPlace(METRES_PER_GAME_UNIT);
      });

      // Confirm skinned mesh IS mid-blend and genuinely differs from Body.pose (> 15 cm).
      const inspected = views.inspect();
      expect(inspected[0].blending).toBe(true);
      const skinnedJoints = inspected[0].joints.map(([x, y, z]) => new Vector3(x, y, z));
      expect(maxJointDist(skinnedJoints, expectedGameplay)).toBeGreaterThan(0.15);

      // 1) Debug skeleton overlay vertices match interpolated Body.pose (NOT blended skinned joints).
      const skeletonMesh = scene.getMeshByName("player-1-skeleton")!;
      expect(skeletonMesh.isEnabled()).toBe(true);
      const skelPos = skeletonMesh.getVerticesData(VertexBuffer.PositionKind)!;
      const expectedBonePairs = jointParents.flatMap((parent, joint) =>
        parent >= 0 ? [[expectedGameplay[parent], expectedGameplay[joint]]] : []);
      expect(skelPos.length / 3).toBe(expectedBonePairs.length * 2);
      for (let b = 0; b < expectedBonePairs.length; b++) {
        const [a, c] = expectedBonePairs[b];
        const va = new Vector3(skelPos[b * 6], skelPos[b * 6 + 1], skelPos[b * 6 + 2]);
        const vc = new Vector3(skelPos[b * 6 + 3], skelPos[b * 6 + 4], skelPos[b * 6 + 5]);
        expect(Vector3.Distance(va, a)).toBeLessThan(1e-5);
        expect(Vector3.Distance(vc, c)).toBeLessThan(1e-5);
      }

      // 2) Hit bounds overlay circle centers & radii match interpolated Body.pose.
      const hitMesh = scene.getMeshByName("player-1-hitBounds")!;
      expect(hitMesh.isEnabled()).toBe(true);
      const hitPos = hitMesh.getVerticesData(VertexBuffer.PositionKind)!;
      const stride = 25;
      for (let joint = 0; joint < 19; joint++) {
        const center = new Vector3();
        for (let i = 0; i < 24; i++) {
          const offset = (joint * stride + i) * 3;
          center.addInPlaceFromFloats(hitPos[offset], hitPos[offset + 1], hitPos[offset + 2]);
        }
        center.scaleInPlace(1 / 24);
        expect(Vector3.Distance(center, expectedGameplay[joint])).toBeLessThan(1e-5);
        expect(inspected[0].hitCircles![joint]).toBeCloseTo(radii[joint] * METRES_PER_GAME_UNIT, 5);
      }

      // 3) Focus line endpoints match gameplay pelvis, gameplay heading, and gameplay target pelvis.
      const focusMesh = scene.getMeshByName("player-1-focus")!;
      expect(focusMesh.isEnabled()).toBe(true);
      const focusPos = focusMesh.getVerticesData(VertexBuffer.PositionKind)!;
      const expectedPelvis = expectedGameplay[0];
      const expectedYaw = p1.body!.previousPoseYaw + angleDifference(p1.body!.poseYaw, p1.body!.previousPoseYaw) * alpha;
      const dir = heading(expectedYaw);
      const expectedHeadingEnd = expectedPelvis.add(new Vector3(dir.x * 0.65, 0, dir.z * 0.65));
      const expectedTarget = new Vector3();
      interpolatePoint(p2.body!.previousPose[0], p2.body!.pose[0], alpha, expectedTarget);
      expectedTarget.scaleInPlace(METRES_PER_GAME_UNIT);

      expect(Vector3.Distance(new Vector3(focusPos[0], focusPos[1], focusPos[2]), expectedPelvis)).toBeLessThan(1e-5);
      expect(Vector3.Distance(new Vector3(focusPos[3], focusPos[4], focusPos[5]), expectedHeadingEnd)).toBeLessThan(1e-5);
      expect(Vector3.Distance(new Vector3(focusPos[6], focusPos[7], focusPos[8]), expectedPelvis)).toBeLessThan(1e-5);
      expect(Vector3.Distance(new Vector3(focusPos[9], focusPos[10], focusPos[11]), expectedTarget)).toBeLessThan(1e-5);

      // 4) Badge anchor remains cleanly anchored to pelvis/head.
      const anchor = views.badgeAnchor(0)!;
      const expectedHead = expectedGameplay[4];
      expect(Vector3.Distance(
        anchor,
        new Vector3(expectedHead.x, Math.max(expectedHead.y, expectedPelvis.y) + 0.27, expectedHead.z),
      )).toBeLessThan(1e-5);
    } finally {
      views.dispose();
      engine.dispose();
    }
  });
});
