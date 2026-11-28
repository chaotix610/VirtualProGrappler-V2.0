import {
  AnimationGroup, LoadAssetContainerAsync, Mesh, Quaternion, TransformNode, Vector3,
} from "@babylonjs/core";
import type { AssetContainer, InstantiatedEntries, Scene } from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { GLTFLoaderAnimationStartMode } from "@babylonjs/loaders/glTF";
import { COMBAT_MODEL_ROOT_SCALE, jointNames, jointParents, modelBoneNames } from "@/data/combat/skeleton";
import type { Body } from "@/game/combat/body";
import type { PoseQuaternion } from "@/game/combat/animation";
import type { Vec3 } from "@/game/combat/geometry";

/** The skeleton-exact combat scale shared with normalized hit radii (§33 D1, CHAR-D1). */
export const METRES_PER_GAME_UNIT = COMBAT_MODEL_ROOT_SCALE;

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

  setVisible(visible: boolean): void {
    for (const mesh of this.meshes) mesh.isVisible = visible;
  }

  applyPose(body: Body, alpha: number): boolean {
    const current = body.poseChannels;
    if (!current) return false;
    const previous = body.previousPoseChannels ?? current;
    const previousPelvis = body.previousPoseChannels ? body.previousPose[0] : body.pose[0];
    const [pelvis] = this.joints;

    // Form L. The pelvis is already in game units, which the wrapper maps to metres.
    interpolatePoint(previousPelvis, body.pose[0], alpha, pelvis.position);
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
    return true;
  }

  private slerp(from: PoseQuaternion, to: PoseQuaternion, alpha: number): void {
    interpolateRotation(from, to, alpha, this.rotation, this.fromRotation, this.toRotation);
  }

  dispose(): void {
    this.entries.dispose();
    this.wrapper.dispose();
  }
}
