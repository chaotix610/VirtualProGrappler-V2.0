import {
  AnimationGroup, LoadAssetContainerAsync, Mesh, PBRMaterial, Quaternion, Texture, TransformNode, Vector3,
} from "@babylonjs/core";
import type { AssetContainer, InstantiatedEntries, Material, Scene } from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { GLTFLoaderAnimationStartMode } from "@babylonjs/loaders/glTF";
import { COMBAT_MODEL_ROOT_SCALE, jointNames, jointParents, modelBoneNames } from "@/data/combat/skeleton";
import type { Body, BodyPoseChannels } from "@/game/combat/body";
import type { AnimationPlayer, PoseQuaternion } from "@/game/combat/animation";
import type { Vec3 } from "@/game/combat/geometry";

/** The skeleton-exact combat scale shared with normalized hit radii (§33 D1, CHAR-D1). */
export const METRES_PER_GAME_UNIT = COMBAT_MODEL_ROOT_SCALE;

/** Default render-only cross-clip offset-decay duration in 30 Hz simulation ticks (DEV-06, BLEND-D1). */
export const DEFAULT_BLEND_TICKS = 3;

const PELVIS_UPRIGHT_MAX_DEG = 45;
const FLIP_GUARD_MIN_DEG = 90;
const RAD_TO_DEG = 180 / Math.PI;

/** Runtime wrestler material polish (Stage 2B): soft specular instead of chalky roughness 1.0/0.9. */
export const WRESTLER_MATERIAL_POLISH = Object.freeze({
  roughness: 0.76,
  samplingMode: Texture.TRILINEAR_SAMPLINGMODE,
  anisotropicFilteringLevel: 4,
});

/**
 * Applies the wrestler material polish to loaded glTF PBR materials. Fully
 * transparent utility materials (AKI Man's hidden neck quad) are skipped, and
 * metallic, alpha mode, alpha cut-off, culling, two-sided lighting and texture
 * wrapping are left as loaded. Trilinear sampling only uses mipmaps that the
 * texture already has. Returns the number of materials changed.
 */
export function polishWrestlerMaterials(materials: readonly Material[]): number {
  let polished = 0;
  for (const material of materials) {
    if (!(material instanceof PBRMaterial) || material.alpha <= 0) continue;
    material.roughness = WRESTLER_MATERIAL_POLISH.roughness;
    const texture = material.albedoTexture;
    if (texture instanceof Texture) {
      texture.updateSamplingMode(WRESTLER_MATERIAL_POLISH.samplingMode);
      texture.anisotropicFilteringLevel = WRESTLER_MATERIAL_POLISH.anisotropicFilteringLevel;
    }
    polished++;
  }
  return polished;
}

/** The scene supplies a URL; headless rigs can pass the same GLB as bytes. */
export async function loadCharacterContainer(
  scene: Scene, source: string | Uint8Array, skipMaterials = false,
): Promise<AssetContainer> {
  if (!scene.useRightHandedSystem) throw new Error("Combat characters require a right-handed scene");
  const container = await LoadAssetContainerAsync(source, scene, {
    pluginExtension: ".glb",
    pluginOptions: { gltf: { animationStartMode: GLTFLoaderAnimationStartMode.NONE, skipMaterials } },
  });
  for (const group of container.animationGroups.splice(0)) {
    group.stop();
    group.dispose();
  }
  if (!skipMaterials) polishWrestlerMaterials(container.materials);
  return container;
}

export function interpolateRotation(
  from: PoseQuaternion, to: PoseQuaternion, alpha: number,
  result: Quaternion, first: Quaternion, second: Quaternion,
): void {
  first.set(...from);
  second.set(...to);
  // Babylon's slerp flips the second quaternion when the dot product is negative.
  Quaternion.SlerpToRef(first, second, alpha, result).normalize();
}

export function interpolatePoint(from: Readonly<Vec3>, to: Readonly<Vec3>, alpha: number, result: Vector3): void {
  result.set(from.x + (to.x - from.x) * alpha, from.y + (to.y - from.y) * alpha, from.z + (to.z - from.z) * alpha);
}

/** Splits a world rotation into swing (XZ axis) and twist about world +Y: `q = swing * twist` (BLEND-D2). */
export function swingTwistY(q: Readonly<Quaternion>, swingOut: Quaternion, twistOut: Quaternion): void {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  const qx = len > 0 ? q.x / len : 0;
  const qy = len > 0 ? q.y / len : 0;
  const qz = len > 0 ? q.z / len : 0;
  const qw = len > 0 ? q.w / len : 1;

  const n = Math.hypot(qy, qw);
  if (n > 1e-12) twistOut.set(0, qy / n, 0, qw / n);
  else twistOut.set(0, 0, 0, 1);

  const ty = -twistOut.y;
  const tw = twistOut.w;
  swingOut.set(
    qx * tw - qz * ty,
    qw * ty + qy * tw,
    qz * tw + qx * ty,
    qw * tw - qy * ty,
  ).normalize();
}

/** Sign-agnostic rotation angle in degrees `[0, 180]` of a unit quaternion. */
export function quaternionAngleDeg(q: Readonly<Quaternion>): number {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  const w = len > 0 ? Math.min(1, Math.abs(q.w) / len) : 1;
  return 2 * Math.acos(w) * RAD_TO_DEG;
}

/** Shortest-arc quaternion power `q^t` (`q` and `-q` produce the same rotation). */
export function powerQuaternionToRef(q: Readonly<Quaternion>, t: number, out: Quaternion): void {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len <= 0) {
    out.set(0, 0, 0, 1);
    return;
  }
  const inv = (q.w < 0 ? -1 : 1) / len;
  const x = q.x * inv;
  const y = q.y * inv;
  const z = q.z * inv;
  const w = Math.min(1, Math.max(-1, q.w * inv));
  const angle = Math.acos(w);
  const s = Math.sin(angle);
  if (s < 1e-12) {
    out.set(0, 0, 0, 1);
    return;
  }
  const scale = Math.sin(angle * t) / s;
  out.set(x * scale, y * scale, z * scale, Math.cos(angle * t));
}

function setNormalizedQuaternion(source: PoseQuaternion, out: Quaternion): void {
  out.set(source[0], source[1], source[2], source[3]).normalize();
}

/** Computes `normalize(a * conj(b))` without mutating inputs or allocating. */
function multiplyConjToRef(a: Readonly<Quaternion>, b: Readonly<Quaternion>, out: Quaternion): void {
  const ax = a.x, ay = a.y, az = a.z, aw = a.w;
  const bx = b.x, by = b.y, bz = b.z, bw = b.w;
  out.set(
    -aw * bx + ax * bw - ay * bz + az * by,
    -aw * by + ax * bz + ay * bw - az * bx,
    -aw * bz - ax * by + ay * bx + az * bw,
    aw * bw + ax * bx + ay * by + az * bz,
  ).normalize();
}

export function validateBlendTicks(ticks: number): void {
  if (!Number.isFinite(ticks) || ticks < 0) {
    throw new RangeError(`Blend ticks must be a finite non-negative number (got ${ticks})`);
  }
}

interface ActiveBlend {
  t0: number;
  first: number;
  duration: number;
  usePelvisSwing: boolean;
}

/** A private skeleton and linked joint hierarchy backed by shared model geometry and materials. */
export class CombatCharacterRig {
  readonly joints: readonly TransformNode[];
  readonly meshes: readonly Mesh[];
  private readonly bind: Quaternion[] = [];
  private readonly inverseParentBind: (Quaternion | undefined)[] = [];
  private readonly rotation = new Quaternion();
  private readonly fromRotation = new Quaternion();
  private readonly toRotation = new Quaternion();
  private readonly translation = new Vector3();
  private readonly wrapper: TransformNode;

  // DEV-06 render-only cross-clip pose blend state (never touches simulation).
  private _blendTicks = DEFAULT_BLEND_TICKS;
  private lastBody: Body | null = null;
  private lastTick: number | null = null;
  private lastPlayer: AnimationPlayer | null = null;
  private lastPose: readonly Vec3[] | null = null;
  private hasDispEnd = false;
  private lastDrawBlended = false;
  private active: ActiveBlend | null = null;
  private readonly dispEndPelvis = new Quaternion();
  private readonly dispEndRotations: Quaternion[];
  private readonly dispEndTranslations: Vector3[];
  private readonly pelvisSwingOffset = new Quaternion();
  private readonly rotOffsets: Quaternion[];
  private readonly transOffsets: Vector3[];
  private readonly refPelvis = new Quaternion();
  private readonly basePelvis = new Quaternion();
  private readonly dispPelvis = new Quaternion();
  private readonly swingA = new Quaternion();
  private readonly swingB = new Quaternion();
  private readonly twistA = new Quaternion();
  private readonly twistB = new Quaternion();
  private readonly powered = new Quaternion();
  private readonly combined = new Quaternion();
  private readonly baseRot = new Quaternion();
  private readonly dispRot = new Quaternion();
  private readonly tempQuat = new Quaternion();

  static instantiate(container: AssetContainer, slot: number): CombatCharacterRig {
    // Keep bone names intact for explicit alias mapping. Babylon gives every clone a unique ID.
    const entries = container.instantiateModelsToScene(name => name, false, {
      doNotInstantiate: true,
      predicate: entry => !(entry instanceof AnimationGroup),
    });
    try {
      return new CombatCharacterRig(entries, slot);
    } catch (error) {
      entries.dispose();
      throw error;
    }
  }

  private constructor(private readonly entries: InstantiatedEntries, slot: number) {
    const [skeleton] = entries.skeletons;
    if (entries.skeletons.length !== 1) throw new Error("Expected exactly one character skeleton");
    const bones = skeleton.bones.filter(bone => bone.getIndex() >= 0);
    const byName = new Map(bones.map(bone => [bone.name, bone]));
    const joints = jointNames.map((name, index) => (byName.get(modelBoneNames[index]) ?? byName.get(name))?.getTransformNode());
    if (bones.length !== jointNames.length || joints.some(node => !node) || new Set(joints).size !== jointNames.length) {
      throw new Error("Expected 19 independent linked character joints");
    }
    this.joints = joints as TransformNode[];
    this.dispEndRotations = this.joints.map(() => new Quaternion());
    this.dispEndTranslations = this.joints.map(() => new Vector3());
    this.rotOffsets = this.joints.map(() => new Quaternion());
    this.transOffsets = this.joints.map(() => new Vector3());
    const [pelvis] = this.joints;
    const root = pelvis.parent;
    const loaderRoot = entries.rootNodes.find(node => node.name === "__root__");
    if (!(root instanceof TransformNode) || !(loaderRoot instanceof TransformNode) || root.parent !== loaderRoot) {
      throw new Error("Unexpected glTF character root hierarchy");
    }
    const rootRotation = root.rotationQuaternion ?? Quaternion.Identity();
    const { x: scale, y, z } = root.scaling;
    if (Math.abs(rootRotation.x) > 1e-6 || Math.abs(rootRotation.z) > 1e-6 ||
        scale <= 0 || Math.abs(scale - y) > 1e-9 || Math.abs(scale - z) > 1e-9) {
      throw new Error("Character root must use yaw and uniform positive scale");
    }
    const meshes = loaderRoot.getChildMeshes().filter(
      (mesh): mesh is Mesh => mesh instanceof Mesh && mesh.skeleton === skeleton && mesh.getTotalVertices() > 0,
    );
    if (!meshes.length) throw new Error("Character skeleton has no skinned primitives");
    this.meshes = meshes;

    const bind = (joint: number): Quaternion => {
      if (this.bind[joint]) return this.bind[joint];
      const node = this.joints[joint];
      const parent = jointParents[joint];
      if (parent >= 0 && node.parent !== this.joints[parent]) throw new Error(`Unexpected parent of ${node.name}`);
      const rest = (node.rotationQuaternion ??= Quaternion.Identity()).clone().normalize();
      const parentBind = parent < 0 ? undefined : bind(parent);
      this.inverseParentBind[joint] = parentBind?.conjugate();
      return this.bind[joint] = parentBind ? parentBind.multiply(rest).normalize() : rest;
    };
    for (let joint = 0; joint < this.joints.length; joint++) bind(joint);

    const yaw = 2 * Math.atan2(rootRotation.y, rootRotation.w);
    this.wrapper = new TransformNode(`player-${slot + 1}-normalization`, loaderRoot.getScene());
    this.wrapper.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), -yaw);
    this.wrapper.scaling.setAll(METRES_PER_GAME_UNIT / scale);
    loaderRoot.parent = this.wrapper;
    for (const mesh of meshes) {
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.isVisible = false;
    }
  }

  get skeletonId(): number { return this.entries.skeletons[0].uniqueId; }
  get animationGroupCount(): number { return this.entries.animationGroups.length; }
  get blendTicks(): number { return this._blendTicks; }
  get isBlending(): boolean { return this.lastDrawBlended; }

  /** Configures render-only cross-clip blend length in simulation ticks (`0` disables blending). */
  setBlendTicks(ticks: number): void {
    validateBlendTicks(ticks);
    this._blendTicks = ticks;
    if (ticks <= 1) {
      this.active = null;
      this.lastDrawBlended = false;
    }
  }

  /** Clears all blend history so the next pose draws unblended (BLEND-D6). */
  resetBlend(): void {
    this.lastBody = null;
    this.lastTick = null;
    this.lastPlayer = null;
    this.lastPose = null;
    this.hasDispEnd = false;
    this.lastDrawBlended = false;
    this.active = null;
  }

  setVisible(visible: boolean): void {
    for (const mesh of this.meshes) mesh.isVisible = visible;
  }

  applyPose(body: Body, alpha: number, tick?: number): boolean {
    const current = body.poseChannels;
    if (!current) {
      this.resetBlend();
      return false;
    }
    const a = Math.max(0, Math.min(1, alpha));
    const previous = body.previousPoseChannels ?? current;
    const previousPelvis = body.previousPoseChannels ? body.previousPose[0] : body.pose[0];
    if (!body.animation) {
      this.resetBlend();
      this.writeUnblended(previousPelvis, body.pose[0], previous, current, a);
      return true;
    }

    const effectiveTick = this.advanceBlendState(body, current, tick);
    if (!this.active || this._blendTicks <= 1) {
      this.lastDrawBlended = false;
      this.writeUnblended(previousPelvis, body.pose[0], previous, current, a);
      return true;
    }
    this.writeBlended(previousPelvis, body.pose[0], previous, current, a, effectiveTick);
    return true;
  }

  private advanceBlendState(body: Body, current: BodyPoseChannels, tick?: number): number {
    const player = body.animation!;
    // BLEND-D6: first frame, new Body instance (match reset), or tick regression clears blend state.
    if (!this.hasDispEnd || body !== this.lastBody || (tick !== undefined && tick < this.lastTick!)) {
      const startTick = tick ?? 0;
      this.active = null;
      this.lastBody = body;
      this.lastTick = startTick;
      this.lastPlayer = player;
      this.lastPose = body.pose;
      this.captureCurrentAsDispEnd(current);
      return startTick;
    }

    // Same simulation tick: re-evaluate at the new alpha without mutating committed tick history.
    if (tick !== undefined && tick === this.lastTick) {
      if (body.pose !== this.lastPose) {
        // Out-of-band pose commit during pause without advancing the simulation tick.
        this.active = null;
        this.lastPlayer = player;
        this.lastPose = body.pose;
        this.captureCurrentAsDispEnd(current);
      } else if (this._blendTicks <= 1) {
        this.captureCurrentAsDispEnd(current);
      }
      return tick;
    }
    if (tick === undefined && body.pose === this.lastPose) {
      if (this._blendTicks <= 1) this.captureCurrentAsDispEnd(current);
      return this.lastTick!;
    }

    // New committed tick observed.
    const k = tick ?? (this.lastTick! + 1);
    const contiguous = k === this.lastTick! + 1;
    // BLEND-D4: commitPose(true) replaces previousPose inside the tick, so previousPose !== lastPose.
    const committed = body.pose !== this.lastPose;
    const snapped = !contiguous || (committed && body.previousPose !== this.lastPose);
    // BLEND-D3: trigger only on an AnimationPlayer reference change between committed ticks.
    const switchClip = player !== this.lastPlayer;

    if (snapped || this._blendTicks <= 1) {
      this.active = null;
    } else if (switchClip) {
      if (!this.startBlend(k, current)) this.active = null;
    } else if (this.active && (k - 1) - this.active.t0 >= this.active.duration) {
      this.active = null;
    }

    this.lastTick = k;
    this.lastPlayer = player;
    this.lastPose = body.pose;
    this.updateDispEnd(k, current);
    return k;
  }

  private startBlend(k: number, current: BodyPoseChannels): boolean {
    setNormalizedQuaternion(current.pelvisRotation, this.basePelvis);
    multiplyConjToRef(this.dispEndPelvis, this.basePelvis, this.tempQuat);
    const pelvisChangeDeg = quaternionAngleDeg(this.tempQuat);
    swingTwistY(this.dispEndPelvis, this.swingA, this.twistA);
    swingTwistY(this.basePelvis, this.swingB, this.twistB);
    const upright =
      quaternionAngleDeg(this.swingA) < PELVIS_UPRIGHT_MAX_DEG &&
      quaternionAngleDeg(this.swingB) < PELVIS_UPRIGHT_MAX_DEG;
    // BLEND-D5: posture-flip guard skips blending non-upright > 90° pelvis turns.
    if (pelvisChangeDeg > FLIP_GUARD_MIN_DEG && !upright) return false;

    if (upright) multiplyConjToRef(this.swingA, this.swingB, this.pelvisSwingOffset);
    else this.pelvisSwingOffset.set(0, 0, 0, 1);

    for (let joint = 1; joint < this.joints.length; joint++) {
      setNormalizedQuaternion(current.rotations[joint], this.tempQuat);
      multiplyConjToRef(this.dispEndRotations[joint], this.tempQuat, this.rotOffsets[joint]);
      const sT = this.dispEndTranslations[joint];
      const cT = current.translations[joint];
      this.transOffsets[joint].set(sT.x - cT.x, sT.y - cT.y, sT.z - cT.z);
    }
    this.active = { t0: k - 1, first: k, duration: this._blendTicks, usePelvisSwing: upright };
    return true;
  }

  private computePelvisWithOffset(
    basePelvis: Readonly<Quaternion>,
    refPelvis: Readonly<Quaternion>,
    decay: number,
    usePelvisSwing: boolean,
    out: Quaternion,
  ): void {
    if (!usePelvisSwing) {
      out.copyFrom(refPelvis);
      return;
    }
    swingTwistY(basePelvis, this.swingA, this.twistA);
    swingTwistY(refPelvis, this.swingB, this.twistB);
    powerQuaternionToRef(this.pelvisSwingOffset, decay, this.powered);
    this.powered.multiplyToRef(this.swingA, this.combined);
    swingTwistY(this.combined, this.swingA, this.twistA);
    this.swingA.multiplyToRef(this.twistB, out).normalize();
  }

  private captureCurrentAsDispEnd(current: BodyPoseChannels): void {
    setNormalizedQuaternion(current.pelvisRotation, this.dispEndPelvis);
    for (let joint = 1; joint < this.joints.length; joint++) {
      setNormalizedQuaternion(current.rotations[joint], this.dispEndRotations[joint]);
      const cT = current.translations[joint];
      this.dispEndTranslations[joint].set(cT.x, cT.y, cT.z);
    }
    this.hasDispEnd = true;
  }

  private updateDispEnd(k: number, current: BodyPoseChannels): void {
    const active = this.active;
    const decay = active ? Math.max(0, Math.min(1, 1 - (k - active.t0) / active.duration)) : 0;
    if (!active || decay <= 0) {
      this.captureCurrentAsDispEnd(current);
      return;
    }
    setNormalizedQuaternion(current.pelvisRotation, this.refPelvis);
    this.computePelvisWithOffset(this.refPelvis, this.refPelvis, decay, active.usePelvisSwing, this.dispEndPelvis);
    for (let joint = 1; joint < this.joints.length; joint++) {
      setNormalizedQuaternion(current.rotations[joint], this.baseRot);
      powerQuaternionToRef(this.rotOffsets[joint], decay, this.powered);
      this.powered.multiplyToRef(this.baseRot, this.dispEndRotations[joint]).normalize();
      const cT = current.translations[joint];
      const dT = this.transOffsets[joint];
      this.dispEndTranslations[joint].set(cT.x + dT.x * decay, cT.y + dT.y * decay, cT.z + dT.z * decay);
    }
    this.hasDispEnd = true;
  }

  private writeUnblended(
    previousPelvis: Readonly<Vec3>,
    currentPelvis: Readonly<Vec3>,
    previous: BodyPoseChannels,
    current: BodyPoseChannels,
    alpha: number,
  ): void {
    const [pelvis] = this.joints;
    // Form L. The pelvis is already in game units, which the wrapper maps to metres.
    interpolatePoint(previousPelvis, currentPelvis, alpha, pelvis.position);
    this.slerp(previous.pelvisRotation, current.pelvisRotation, alpha);
    this.rotation.multiplyToRef(this.bind[0], pelvis.rotationQuaternion!);
    for (let joint = 1; joint < this.joints.length; joint++) {
      const node = this.joints[joint];
      const inverse = this.inverseParentBind[joint]!;
      const scale = this.joints[jointParents[joint]].scaling;
      interpolatePoint(previous.translations[joint], current.translations[joint], alpha, this.translation);
      this.translation.rotateByQuaternionToRef(inverse, node.position);
      node.position.scaleInPlace(1 / METRES_PER_GAME_UNIT).divideInPlace(scale);
      this.slerp(previous.rotations[joint], current.rotations[joint], alpha);
      inverse.multiplyToRef(this.rotation, node.rotationQuaternion!);
      node.rotationQuaternion!.multiplyInPlace(this.bind[joint]);
    }
  }

  private writeBlended(
    previousPelvis: Readonly<Vec3>,
    currentPelvis: Readonly<Vec3>,
    previous: BodyPoseChannels,
    current: BodyPoseChannels,
    alpha: number,
    k: number,
  ): void {
    const active = this.active!;
    const tau = k - 1 + alpha;
    const w = Math.max(0, Math.min(1, (tau - active.t0) / active.duration));
    const decay = 1 - w;
    if (decay <= 0) {
      this.lastDrawBlended = false;
      this.writeUnblended(previousPelvis, currentPelvis, previous, current, alpha);
      return;
    }
    this.lastDrawBlended = true;
    const holdIncoming = k === active.first;
    const [pelvis] = this.joints;

    // BLEND-D2: pelvis world position is always today's exact lerp of Body.pose[0].
    interpolatePoint(previousPelvis, currentPelvis, alpha, pelvis.position);
    interpolateRotation(
      previous.pelvisRotation, current.pelvisRotation, alpha,
      this.refPelvis, this.fromRotation, this.toRotation,
    );
    if (active.usePelvisSwing) {
      if (holdIncoming) setNormalizedQuaternion(current.pelvisRotation, this.basePelvis);
      else this.basePelvis.copyFrom(this.refPelvis);
      this.computePelvisWithOffset(this.basePelvis, this.refPelvis, decay, true, this.dispPelvis);
    } else {
      this.dispPelvis.copyFrom(this.refPelvis);
    }
    this.dispPelvis.multiplyToRef(this.bind[0], pelvis.rotationQuaternion!);

    for (let joint = 1; joint < this.joints.length; joint++) {
      const node = this.joints[joint];
      const inverse = this.inverseParentBind[joint]!;
      const scale = this.joints[jointParents[joint]].scaling;
      const cT = current.translations[joint];
      if (holdIncoming) {
        this.translation.set(cT.x, cT.y, cT.z);
        setNormalizedQuaternion(current.rotations[joint], this.baseRot);
      } else {
        interpolatePoint(previous.translations[joint], cT, alpha, this.translation);
        interpolateRotation(
          previous.rotations[joint], current.rotations[joint], alpha,
          this.baseRot, this.fromRotation, this.toRotation,
        );
      }
      const dT = this.transOffsets[joint];
      this.translation.addInPlaceFromFloats(dT.x * decay, dT.y * decay, dT.z * decay);
      this.translation.rotateByQuaternionToRef(inverse, node.position);
      node.position.scaleInPlace(1 / METRES_PER_GAME_UNIT).divideInPlace(scale);

      powerQuaternionToRef(this.rotOffsets[joint], decay, this.powered);
      this.powered.multiplyToRef(this.baseRot, this.dispRot).normalize();
      inverse.multiplyToRef(this.dispRot, node.rotationQuaternion!);
      node.rotationQuaternion!.multiplyInPlace(this.bind[joint]);
    }
  }

  private slerp(from: PoseQuaternion, to: PoseQuaternion, alpha: number): void {
    interpolateRotation(from, to, alpha, this.rotation, this.fromRotation, this.toRotation);
  }

  dispose(): void {
    this.entries.dispose();
    this.wrapper.dispose();
  }
}
