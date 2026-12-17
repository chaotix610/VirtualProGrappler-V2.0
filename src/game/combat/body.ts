/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/body.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Wrestler } from "./Wrestler";
import type { Vec2, Vec3 } from "./geometry";
import { angleDifference, DEGREES, rotate } from "./geometry";
import { Location } from "./location";
import { interpolateQuaternion, multiplyQuaternion } from "./animation";
import type { AnimationPlayer, LocalPoseChannels, PoseQuaternion } from "./animation";

export interface BodyPoseChannels extends LocalPoseChannels {
  readonly pelvisRotation: PoseQuaternion;
}

function lerpPoint(from: Vec3, to: Vec3, progress: number): Vec3 {
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
    z: from.z + (to.z - from.z) * progress,
  };
}

export interface BodySetup {
  readonly position: Vec3;
  readonly yaw: number;
  readonly speed: 1 | 2 | 3;
  readonly movementStyle: number;
}

export interface Run {
  direction: Vec2;
  corner: number | null;
  bits: number;
  ropes: number;
  reboundsLeft: number;
  startedAt: number;
  reboundSide: number;
  turnFrom: number;
  timer: number;
  strongWhip: boolean;
  whipAMark: boolean;
}

/** Spatial state only. Condition/Spirit implementations will supply leg/Special!. */
export class Body {
  readonly position: Vec3;
  previousPosition: Vec3;
  yaw: number;
  previousYaw: number;
  readonly loc = new Location();
  readonly speed: 1 | 2 | 3;
  readonly movementStyle: number;
  leg = 50;
  special = false;
  available = true;
  focus: Wrestler | null = null;
  animation: AnimationPlayer | null = null;
  pose: readonly Vec3[] = [];
  previousPose: readonly Vec3[] = [];
  poseChannels: BodyPoseChannels | undefined;
  previousPoseChannels: BodyPoseChannels | undefined;
  poseYaw: number;
  previousPoseYaw: number;
  private poseStepLimit = 0;
  turnDirection: -1 | 1 | null = null;
  readonly run: Run = {
    direction: { x: 0, z: 0 }, corner: null, bits: 0, ropes: 0,
    reboundsLeft: -1, startedAt: -1, reboundSide: 0, turnFrom: 0, timer: 0, strongWhip: false, whipAMark: false,
  };

  constructor(setup: BodySetup) {
    if (![setup.position.x, setup.position.y, setup.position.z, setup.yaw].every(Number.isFinite)) throw new Error("Nonfinite wrestler transform");
    if (![1,2,3].includes(setup.speed) || !Number.isInteger(setup.movementStyle) || setup.movementStyle < 0 || setup.movementStyle > 6) {
      throw new Error("Unsupported locomotion profile");
    }
    this.position = { ...setup.position };
    this.previousPosition = { ...setup.position };
    this.yaw = this.previousYaw = setup.yaw;
    this.poseYaw = this.previousPoseYaw = setup.yaw;
    this.speed = setup.speed;
    this.movementStyle = setup.movementStyle;
  }

  get joints(): readonly Vec3[] {
    if (!this.animation) throw new Error("Locomotion requires a sampled animation");
    return this.animation.localJoints().map(joint => {
      const v = rotate(joint, this.yaw);
      return { x: this.position.x + v.x, y: this.position.y + v.y, z: this.position.z + v.z };
    });
  }

  get pelvis(): Vec3 { return this.joints[0]; }

  /** Publish both pose representations before presentation reads them. */
  commitPose(snap = false): void {
    if (!this.animation) return;
    let pose = this.joints;
    const local = this.animation.localChannels();
    const halfYaw = this.yaw * DEGREES / 2;
    let channels = local && {
      ...local,
      pelvisRotation: Object.freeze(multiplyQuaternion([0, Math.sin(halfYaw), 0, Math.cos(halfYaw)], local.rotations[0])),
    };
    let poseYaw = this.yaw;
    if (snap) this.poseStepLimit = 0;
    if (this.poseStepLimit && pose.length === this.pose.length) {
      const step = Math.max(...pose.map((joint, index) => {
        const previous = this.pose[index];
        return Math.hypot(joint.x - previous.x, joint.y - previous.y, joint.z - previous.z);
      }));
      if (step <= this.poseStepLimit) this.poseStepLimit = 0;
      else {
        const progress = this.poseStepLimit / step;
        pose = pose.map((joint, index) => lerpPoint(this.pose[index], joint, progress));
        poseYaw = this.poseYaw + angleDifference(this.yaw, this.poseYaw) * progress;
        const before = this.poseChannels, after = channels;
        if (before && after) {
          channels = {
            pelvisRotation: interpolateQuaternion(before.pelvisRotation, after.pelvisRotation, progress),
            rotations: after.rotations.map((rotation, index) => interpolateQuaternion(before.rotations[index], rotation, progress)),
            translations: after.translations.map((translation, index) => lerpPoint(before.translations[index], translation, progress)),
          };
        }
      }
    }
    const seed = snap || !this.pose.length;
    this.previousPose = seed ? pose : this.pose;
    this.previousPoseChannels = seed ? channels : this.poseChannels;
    this.previousPoseYaw = seed ? poseYaw : this.poseYaw;
    this.pose = pose;
    this.poseChannels = channels && Object.freeze(channels);
    this.poseYaw = poseYaw;
  }

  /** Keep the last drawn pose through an immediate state change, then ease into the new clip. */
  preparePoseStepLimit(limit: number): () => void {
    const { pose, poseChannels, poseYaw } = this;
    return () => {
      this.pose = pose;
      this.poseChannels = poseChannels;
      this.poseYaw = poseYaw;
      this.poseStepLimit = pose.length ? limit : 0;
    };
  }

  /** Match a new pose to the previous world pelvis while keeping the surface height. */
  rebasePelvis(endpoint: Vec2): void {
    const pelvis = this.pelvis;
    this.position.x += endpoint.x - pelvis.x;
    this.position.z += endpoint.z - pelvis.z;
  }
}
