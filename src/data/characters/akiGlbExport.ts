import { COMBAT_MODEL_ROOT_SCALE } from "../combat/skeleton";
import type { AkiRigLayout } from "./akiRig";
import type { WrapMode } from "./characterLook";

export interface AkiGlbPart {
  readonly name: string;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
  readonly jointsUint8: Uint8Array;
  readonly weights: Float32Array;
  readonly pngBytes: Uint8Array;
  readonly wrapU: WrapMode;
  readonly wrapV: WrapMode;
}

export interface AkiGlbOptions {
  readonly name?: string;
  readonly rootScale?: number;
}

const GLTF_WRAP: Record<WrapMode, number> = { clamp: 33071, mirror: 33648, repeat: 10497 };
/** LINEAR magnification; LINEAR_MIPMAP_LINEAR (trilinear) minification, so loaders build mipmaps. */
const MAG_FILTER_LINEAR = 9729;
const MIN_FILTER_LINEAR_MIPMAP_LINEAR = 9987;
/** Preset-A material: matte skin and cloth with a soft specular lobe (Stage 2B, down from 0.9). */
export const AKI_GLB_ROUGHNESS = 0.76;
const FLOAT = 5126;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const align4 = (length: number) => Math.ceil(length / 4) * 4;

function positionBounds(positions: Float32Array) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < positions.length; index++) {
    const axis = index % 3;
    min[axis] = Math.min(min[axis], positions[index]);
    max[axis] = Math.max(max[axis], positions[index]);
  }
  return { min, max };
}

/** Packages metre-space parts and the native AKI-unit joint hierarchy into a combat-ready GLB. */
export function buildAkiCharacterGlb(
  rig: AkiRigLayout,
  parts: readonly AkiGlbPart[],
  { name = "aki-character", rootScale = COMBAT_MODEL_ROOT_SCALE }: AkiGlbOptions = {},
): Uint8Array<ArrayBuffer> {
  if (!Number.isFinite(rootScale) || rootScale <= 0) throw new Error("Invalid AKI armature scale");
  if (!parts.length) throw new Error("Cannot export a character with no dressed parts");

  const bufferViews: { buffer: number; byteOffset: number; byteLength: number; target?: number }[] = [];
  const buffers: Uint8Array[] = [];
  const accessors: object[] = [];
  const samplers: object[] = [];
  const samplerIndices = new Map<string, number>();
  let binLength = 0;

  function bufferView(data: ArrayBufferView, target?: number): number {
    const byteOffset = binLength;
    buffers.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    binLength = align4(binLength + data.byteLength);
    return bufferViews.push({ buffer: 0, byteOffset, byteLength: data.byteLength, target }) - 1;
  }

  function accessor(
    data: ArrayBufferView, componentType: number, count: number, type: string,
    target?: number, bounds?: ReturnType<typeof positionBounds>,
  ): number {
    return accessors.push({ bufferView: bufferView(data, target), componentType, count, type, ...bounds }) - 1;
  }

  function sampler(wrapU: WrapMode, wrapV: WrapMode): number {
    const key = `${wrapU}:${wrapV}`;
    const existing = samplerIndices.get(key);
    if (existing !== undefined) return existing;
    const index = samplers.push({
      magFilter: MAG_FILTER_LINEAR, minFilter: MIN_FILTER_LINEAR_MIPMAP_LINEAR,
      wrapS: GLTF_WRAP[wrapU], wrapT: GLTF_WRAP[wrapV],
    }) - 1;
    samplerIndices.set(key, index);
    return index;
  }

  const inverseBindMatrices = accessor(rig.inverseBindMatrices, FLOAT, rig.bones.length, "MAT4");
  const primitives = parts.map((part, material) => {
    const vertices = part.positions.length / 3;
    if (!vertices || !Number.isInteger(vertices) || part.normals.length !== vertices * 3 ||
        part.uvs.length !== vertices * 2 || part.jointsUint8.length !== vertices * 4 ||
        part.weights.length !== vertices * 4 || !part.indices.length || part.indices.length % 3 ||
        !part.pngBytes.length) {
      throw new Error(`Invalid GLB attributes for part ${part.name}`);
    }
    return {
      attributes: {
        POSITION: accessor(part.positions, FLOAT, vertices, "VEC3", ARRAY_BUFFER, positionBounds(part.positions)),
        NORMAL: accessor(part.normals, FLOAT, vertices, "VEC3", ARRAY_BUFFER),
        TEXCOORD_0: accessor(part.uvs, FLOAT, vertices, "VEC2", ARRAY_BUFFER),
        JOINTS_0: accessor(part.jointsUint8, 5121, vertices, "VEC4", ARRAY_BUFFER),
        WEIGHTS_0: accessor(part.weights, FLOAT, vertices, "VEC4", ARRAY_BUFFER),
      },
      indices: accessor(part.indices, part.indices instanceof Uint32Array ? 5125 : 5123, part.indices.length, "SCALAR", ELEMENT_ARRAY_BUFFER),
      material,
    };
  });

  const nodes: {
    name: string; children?: number[]; translation?: readonly number[]; rotation?: readonly number[];
    scale?: number[]; mesh?: number; skin?: number;
  }[] = rig.bones.map(bone => ({
    name: bone.name, translation: bone.localTranslationAki, rotation: bone.localRotation,
  }));
  for (const { jointIndex, parentIndex } of rig.bones) {
    if (parentIndex >= 0) (nodes[parentIndex].children ??= []).push(jointIndex);
  }
  const meshNodeIndex = nodes.push({ name: `${name}_mesh`, mesh: 0, skin: 0 }) - 1;
  const armatureIndex = nodes.push({
    name: "Armature", rotation: [0, 0, 0, 1], scale: [rootScale, rootScale, rootScale],
    children: [meshNodeIndex, 0],
  }) - 1;

  const document = {
    asset: { version: "2.0", generator: "Virtual Pro Grappler AKI Character Creator" },
    scene: 0,
    scenes: [{ nodes: [armatureIndex] }],
    nodes,
    skins: [{ name: "AKI", skeleton: 0, inverseBindMatrices, joints: rig.bones.map(bone => bone.jointIndex) }],
    meshes: [{ name, primitives }],
    materials: parts.map((part, index) => ({
      name: `${part.name}_mat`, doubleSided: true, alphaMode: "MASK", alphaCutoff: 0.5,
      pbrMetallicRoughness: { baseColorTexture: { index }, metallicFactor: 0, roughnessFactor: AKI_GLB_ROUGHNESS },
    })),
    textures: parts.map((part, source) => ({ source, sampler: sampler(part.wrapU, part.wrapV) })),
    images: parts.map(part => ({ name: `${part.name}_tex`, mimeType: "image/png", bufferView: bufferView(part.pngBytes) })),
    samplers,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binLength }],
  };

  const json = new TextEncoder().encode(JSON.stringify(document));
  const jsonLength = align4(json.byteLength);
  const binChunk = 20 + jsonLength;
  const out = new Uint8Array(binChunk + 8 + binLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  out.fill(0x20, 20 + json.byteLength, binChunk);
  view.setUint32(binChunk, binLength, true);
  view.setUint32(binChunk + 4, 0x004e4942, true);
  buffers.forEach((buffer, index) => out.set(buffer, binChunk + 8 + bufferViews[index].byteOffset));
  return out;
}
