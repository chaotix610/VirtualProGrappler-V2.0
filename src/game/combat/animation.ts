/**
 * Deterministic combat rule module. Teaching focus: how this part of the 30 Hz wrestling simulation turns explicit state and input into a reproducible result.
 * File: src/game/combat/animation.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Vec3 } from "./geometry";

/** Right-handed glTF rotation in XYZW order. */
export type PoseQuaternion = readonly [number, number, number, number];

export interface LocalPoseChannels {
  readonly rotations: readonly PoseQuaternion[];
  readonly translations: readonly Readonly<Vec3>[];
}

export function multiplyQuaternion(a: PoseQuaternion, b: PoseQuaternion): PoseQuaternion {
  const [x, y, z, w] = a, [X, Y, Z, W] = b;
  return [w*X + x*W + y*Z - z*Y, w*Y - x*Z + y*W + z*X, w*Z + x*Y - y*X + z*W, w*W - x*X - y*Y - z*Z];
}

export function interpolateQuaternion(from: PoseQuaternion, to: PoseQuaternion, progress: number): PoseQuaternion {
  const sameHemisphere = from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + from[3] * to[3] >= 0;
  const weight = sameHemisphere ? progress : -progress;
  const x = from[0] * (1 - progress) + to[0] * weight;
  const y = from[1] * (1 - progress) + to[1] * weight;
  const z = from[2] * (1 - progress) + to[2] * weight;
  const w = from[3] * (1 - progress) + to[3] * weight;
  const length = Math.hypot(x, y, z, w);
  return [x / length, y / length, z / length, w / length];
}

/** Numeric samples supplied by src/data; joint order is catalog skeleton index + 1. */
export interface AnimationClip {
  readonly file: number;
  readonly id: string;
  readonly length: number;
  readonly playedHalfFrames: number;
  readonly endTurn: number;
  readonly endCode: number;
  /** Null/absent for engine exports without a traced location byte. */
  readonly locationCode?: number | null;
  readonly frames: readonly (readonly Vec3[])[];
  /** Clip-local joint rotations and translations (metres), in frame order. */
  readonly localChannels?: readonly LocalPoseChannels[];
}

export interface ClipLibrary { get(file: number): AnimationClip }

export function reversedClip(clip: AnimationClip): AnimationClip {
  const localChannels = clip.localChannels && Object.freeze([...clip.localChannels].reverse().map(sample => Object.freeze({
    rotations: Object.freeze([...sample.rotations]),
    translations: Object.freeze([...sample.translations]),
  })));
  return Object.freeze({
    ...clip,
    id: `${clip.id}:reversed`,
    frames: Object.freeze([...clip.frames].reverse()),
    ...(localChannels && { localChannels }),
  });
}

export class AnimationPlayer {
  elapsed = 0;
  constructor(readonly clip: AnimationClip, readonly loop: boolean, readonly rootMotion: boolean,
    private readonly extractedRoot = { x: 0, z: 0 }) {
    if (!Number.isInteger(clip.length) || clip.length < 1 || clip.frames.length !== clip.playedHalfFrames + 1) {
      throw new Error(`Invalid numeric animation: ${clip.file}`);
    }
  }

  /** Start a new clip authored in the same origin. The body already moved by this root travel. */
  continueWith(clip: AnimationClip): AnimationPlayer {
    const start = this.sample(0)[0], end = this.joints[0];
    return new AnimationPlayer(clip, false, true, {
      x: this.extractedRoot.x + end.x - start.x,
      z: this.extractedRoot.z + end.z - start.z,
    });
  }

  get frame(): number { return this.loop ? this.elapsed % this.clip.length : Math.min(this.elapsed, this.clip.length); }
  get joints(): readonly Vec3[] { return this.sample(this.frame); }
  get done(): boolean { return !this.loop && this.elapsed >= this.clip.length; }

  /** CSV clock; clamp sampling to the GLB endpoint, without time stretching. */
  sample(frame: number): readonly Vec3[] {
    return this.clip.frames[this.sampleIndex(frame)];
  }

  localChannels(frame = this.frame): LocalPoseChannels | undefined {
    return this.clip.localChannels?.[this.sampleIndex(frame)];
  }

  private sampleIndex(frame: number): number {
    return Math.max(0, Math.min(Math.floor(frame), this.clip.playedHalfFrames));
  }

  advance(): Vec3 {
    const previous = this.joints[0];
    this.elapsed++;
    const next = this.joints[0];
    return this.rootMotion ? { x: next.x - previous.x, y: 0, z: next.z - previous.z } : { x: 0, y: 0, z: 0 };
  }

  /** Extracted root travel must not be applied again to the rendered skeleton. */
  localJoints(): readonly Vec3[] {
    const joints = this.joints;
    if (!this.rootMotion) return joints;
    const first = this.clip.frames[0][0], root = joints[0];
    return joints.map(j => ({
      x: j.x - root.x + first.x - this.extractedRoot.x,
      y: j.y,
      z: j.z - root.z + first.z - this.extractedRoot.z,
    }));
  }
}
