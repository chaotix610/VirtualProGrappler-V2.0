/**
 * Combat data adapter. Teaching focus: how authored JSON, research CSV, and animation evidence become typed facts consumed by the runtime.
 * File: src/data/combat/clips.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { multiplyQuaternion } from "@/game/combat/animation";
import type { AnimationClip, LocalPoseChannels, PoseQuaternion } from "@/game/combat/animation";
import type { Vec3 } from "@/game/combat/geometry";

interface GltfNode { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }
interface Gltf {
  nodes: GltfNode[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; sparse?: unknown }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  animations: { samplers: { input: number; output: number; interpolation?: string }[]; channels: { sampler: number; target: { node: number; path: string } }[] }[];
}
interface Transform { p: Vec3; q: PoseQuaternion }

function rotate(v: Vec3, q: PoseQuaternion): Vec3 {
  const [x,y,z,w] = q;
  const tx = 2*(y*v.z-z*v.y), ty = 2*(z*v.x-x*v.z), tz = 2*(x*v.y-y*v.x);
  return { x: v.x+w*tx+y*tz-z*ty, y: v.y+w*ty+z*tx-x*tz, z: v.z+w*tz+x*ty-y*tx };
}

/** Decode only this project's baked 30 Hz skeletal GLBs; reject unsupported data. */
export function numericClip(buffer: ArrayBuffer, metadata: Omit<AnimationClip, "frames" | "localChannels">, jointNames: readonly string[]): AnimationClip {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== buffer.byteLength) {
    throw new Error("Invalid GLB v2 header");
  }
  let gltf: Gltf | undefined, binary: DataView | undefined;
  for (let offset = 12; offset < buffer.byteLength;) {
    if (offset + 8 > buffer.byteLength) throw new Error("Truncated GLB chunk");
    const size = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + size > buffer.byteLength) throw new Error("Truncated GLB payload");
    if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, offset, size))) as Gltf;
    if (type === 0x004e4942) binary = new DataView(buffer, offset, size);
    offset += size;
  }
  if (!gltf || !binary || gltf.animations.length !== 1) throw new Error("Expected one embedded skeletal animation");
  const document = gltf, bin = binary;
  const accessor = (index: number, expected: string): number[][] => {
    const item = document.accessors[index];
    if (!item || item.type !== expected || item.componentType !== 5126 || item.sparse) throw new Error(`Unsupported animation accessor ${index}`);
    const block = document.bufferViews[item.bufferView];
    if (!block || block.buffer !== 0) throw new Error("Animation must use embedded buffer 0");
    const components = expected === "SCALAR" ? 1 : expected === "VEC3" ? 3 : 4;
    const stride = block.byteStride ?? components * 4;
    const first = (block.byteOffset ?? 0) + (item.byteOffset ?? 0);
    if (stride < components * 4 || first + Math.max(0, item.count - 1) * stride + components * 4 > bin.byteLength) throw new Error("Animation accessor out of bounds");
    return Array.from({ length: item.count }, (_, row) => Array.from({ length: components }, (_, col) => {
      const value = bin.getFloat32(first + row * stride + col * 4, true);
      if (!Number.isFinite(value)) throw new Error("Nonfinite animation sample");
      return value;
    }));
  };
  const parents = new Map<number, number>();
  document.nodes.forEach((node, index) => {
    if (node.matrix || node.scale?.some(value => value !== 1)) throw new Error("Skeletal GLB matrices/scaling need an explicit decoder");
    for (const child of node.children ?? []) {
      if (parents.has(child)) throw new Error("A skeleton node cannot have two parents");
      parents.set(child, index);
    }
  });
  const jointNodes = jointNames.map(name => {
    const matches = document.nodes.map((node, index) => node.name === name ? index : -1).filter(index => index >= 0);
    if (matches.length !== 1) throw new Error(`Missing/ambiguous skeleton node: ${name}`);
    return matches[0];
  });
  const animation = document.animations[0];
  const channels = animation.channels.map(channel => {
    const sampler = animation.samplers[channel.sampler];
    if (!sampler || (sampler.interpolation ?? "LINEAR") !== "LINEAR" || !["translation", "rotation"].includes(channel.target.path)) {
      throw new Error("Only baked linear translation/rotation channels are supported");
    }
    const times = accessor(sampler.input, "SCALAR");
    const values = accessor(sampler.output, channel.target.path === "rotation" ? "VEC4" : "VEC3");
    if (times.length !== metadata.playedHalfFrames + 1 || values.length !== times.length || times.some((time, frame) => Math.abs(time[0] - frame / 30) > 0.00001)) {
      throw new Error(`Clip ${metadata.file} is not baked at the catalog's 30 Hz samples`);
    }
    return { ...channel.target, values };
  });
  const localChannels: LocalPoseChannels[] = [];
  const frames = Array.from({ length: metadata.playedHalfFrames + 1 }, (_, frame) => {
    const local: Transform[] = document.nodes.map(node => ({
      p: { x: node.translation?.[0] ?? 0, y: node.translation?.[1] ?? 0, z: node.translation?.[2] ?? 0 },
      q: (node.rotation ?? [0,0,0,1]) as unknown as PoseQuaternion,
    }));
    for (const channel of channels) {
      const sample = channel.values[frame];
      if (channel.path === "translation") local[channel.node].p = { x: sample[0], y: sample[1], z: sample[2] };
      else local[channel.node].q = sample as unknown as PoseQuaternion;
    }
    const world = new Map<number, Transform>(), visiting = new Set<number>();
    const at = (index: number): Transform => {
      const cached = world.get(index);
      if (cached) return cached;
      if (visiting.has(index) || !local[index]) throw new Error("Invalid skeleton hierarchy");
      visiting.add(index);
      const parentIndex = parents.get(index);
      let result = local[index];
      if (parentIndex !== undefined) {
        const parent = at(parentIndex), p = rotate(result.p, parent.q);
        result = { p: { x: parent.p.x+p.x, y: parent.p.y+p.y, z: parent.p.z+p.z }, q: multiplyQuaternion(parent.q, result.q) };
      }
      visiting.delete(index);
      world.set(index, result);
      return result;
    };
    const rotations = jointNodes.map(index => {
      const q = local[index].q;
      if (q.length !== 4 || !(Math.abs(Math.hypot(...q) - 1) < 0.00001)) {
        throw new Error(`Clip ${metadata.file} has a non-unit joint rotation`);
      }
      return Object.freeze(q);
    });
    localChannels.push(Object.freeze({
      rotations: Object.freeze(rotations),
      translations: Object.freeze(jointNodes.map(index => Object.freeze(local[index].p))),
    }));
    // Metres -> game units happens once for the simulation positions.
    return Object.freeze(jointNodes.map(index => {
      const { p } = at(index);
      return Object.freeze({ x: p.x * 100, y: p.y * 100, z: p.z * 100 });
    }));
  });
  return Object.freeze({ ...metadata, frames: Object.freeze(frames), localChannels: Object.freeze(localChannels) });
}
