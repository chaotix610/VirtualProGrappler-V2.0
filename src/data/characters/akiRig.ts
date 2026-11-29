import { COMBAT_MODEL_ROOT_SCALE, jointNames, jointParents, modelBoneNames } from "../combat/skeleton";

export type Vec3 = readonly [number, number, number];
type Quaternion = readonly [number, number, number, number];

export interface AkiBoneSpec {
  readonly name: string;
  readonly parent: string | null;
  readonly joint: Vec3;
}

export interface AkiBoneLayout {
  readonly jointIndex: number;
  readonly name: string;
  readonly akiName: string;
  readonly parentIndex: number;
  readonly worldHeadAki: Vec3;
  readonly localTranslationAki: Vec3;
  readonly localRotation: Quaternion;
}

export interface AkiRigLayout {
  readonly bones: readonly AkiBoneLayout[];
  readonly scale: number;
  readonly inverseBindMatrices: Float32Array;
}

export const AKI_SKELETON_LINKS = Object.freeze(jointParents.flatMap((from, to) =>
  from < 0 ? [] : [Object.freeze({ from, to })],
));

const REST_ROTATION = Object.freeze([0, 0, 0, 1] as const);

/** The manifest supplies bind heads. The combat catalog supplies the complete playable hierarchy. */
export function computeAkiRigLayout(skeleton: {
  readonly bones: readonly AkiBoneSpec[];
  readonly boneOrder: readonly string[];
}): AkiRigLayout {
  const { boneOrder } = skeleton;
  const count = jointNames.length;
  const specs = new Map(skeleton.bones.map(bone => [bone.name, bone]));
  if (boneOrder.length !== count || skeleton.bones.length !== count ||
      !jointNames.every((name, index) => name.replaceAll("-", "_") === boneOrder[index])) {
    throw new Error("Creator skeleton joint order does not match the combat skeleton");
  }
  const heads = boneOrder.map(name => {
    const head = specs.get(name)?.joint;
    if (!head || head.length !== 3 || !head.every(Number.isFinite)) throw new Error(`Invalid AKI bind head for ${name}`);
    return Object.freeze([...head] as [number, number, number]);
  });

  const scale = COMBAT_MODEL_ROOT_SCALE;
  const inverseScale = 1 / scale;
  const inverseBindMatrices = new Float32Array(count * 16);
  const bones = heads.map((worldHeadAki, jointIndex): AkiBoneLayout => {
    const parentIndex = jointParents[jointIndex];
    const [x, y, z] = worldHeadAki;
    const [px, py, pz] = parentIndex < 0 ? [0, 0, 0] : heads[parentIndex];
    // T(-head) * S(1 / scale), mapping metre mesh vertices to AKI joint-local units.
    inverseBindMatrices.set([
      inverseScale, 0, 0, 0,
      0, inverseScale, 0, 0,
      0, 0, inverseScale, 0,
      -x, -y, -z, 1,
    ], jointIndex * 16);
    return Object.freeze({
      jointIndex, name: modelBoneNames[jointIndex], akiName: boneOrder[jointIndex], parentIndex,
      worldHeadAki, localTranslationAki: Object.freeze([x - px, y - py, z - pz] as const),
      localRotation: REST_ROTATION,
    });
  });
  return { bones: Object.freeze(bones), scale, inverseBindMatrices };
}

export interface ModularMeshSkinInput {
  readonly positions: ArrayLike<number>;
  readonly normals: ArrayLike<number>;
  readonly partBone: number;
  readonly influence: number;
  readonly seams: Readonly<Record<number, readonly [number, number] | undefined>>;
}

export interface SkinnedAkiMeshData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly matricesIndices: Float32Array;
  readonly matricesWeights: Float32Array;
  readonly jointsUint8: Uint8Array;
}

export function skinModularMeshToAki(input: ModularMeshSkinInput): SkinnedAkiMeshData {
  const { positions: source, normals: sourceNormals, partBone, influence, seams } = input;
  const count = source.length / 3;
  if (!Number.isInteger(count) || sourceNormals.length !== source.length) throw new Error("Invalid modular mesh geometry");
  const positions = new Float32Array(source.length);
  const normals = new Float32Array(sourceNormals.length);
  const matricesIndices = new Float32Array(count * 4);
  const matricesWeights = new Float32Array(count * 4);
  const jointsUint8 = new Uint8Array(count * 4);
  const runs = seams[partBone] ?? [partBone, partBone];
  if (![partBone, ...runs].every(bone => Number.isInteger(bone) && bone >= 0 && bone < jointNames.length)) {
    throw new Error(`Invalid AKI seam bones for part ${partBone}`);
  }
  const first = influence >> 4;
  const second = influence & 15;

  for (let index = 0; index < count; index++) {
    const joint = index < first ? runs[0] : index < first + second ? runs[1] : partBone;
    matricesIndices[index * 4] = jointsUint8[index * 4] = joint;
    matricesWeights[index * 4] = 1;
    const offset = index * 3;
    const magnitude = Math.hypot(sourceNormals[offset], sourceNormals[offset + 1], sourceNormals[offset + 2]);
    const normalScale = magnitude > 0 && Math.abs(magnitude - 1) > 1e-6 ? 1 / magnitude : 1;
    for (let axis = 0; axis < 3; axis++) {
      positions[offset + axis] = source[offset + axis] * COMBAT_MODEL_ROOT_SCALE;
      normals[offset + axis] = sourceNormals[offset + axis] * normalScale;
    }
  }
  return { positions, normals, matricesIndices, matricesWeights, jointsUint8 };
}
