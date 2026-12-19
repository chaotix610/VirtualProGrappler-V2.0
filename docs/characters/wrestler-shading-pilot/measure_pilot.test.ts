/**
 * Wrestler shading pilot: hit-radii and bind-pose measurements (Stage 1).
 *
 * Not part of the unit suite (vitest.config.ts only includes tests/**). Run:
 *   npx vitest run --config docs/characters/wrestler-shading-pilot/vitest.pilot.config.ts
 *
 * Env:
 *   PILOT_GLBS  JSON file: [{ "id": "steve_austin", "label": "A", "path": "..." }, ...]
 *               (default: the three originals and exports/<id>.glb)
 *   PILOT_OUT   output JSON (default: /tmp/vpg-pilot-measure.json)
 *
 * Uses the game's own numericHitRadii (raw, and normalized at rootScale 0.01)
 * and repeats the rig audit's skinned bind-pose bounds (metres).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { numericHitRadii } from "@/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE, jointNames, modelBoneNames } from "@/data/combat/skeleton";

interface Entry { id: string; label: string; path: string }
interface Node { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[]; mesh?: number; skin?: number }

const pilot = "docs/characters/wrestler-shading-pilot";
const ids = ["steve_austin", "aki_man", "cactus_jack"];
const entries: Entry[] = process.env.PILOT_GLBS
  ? JSON.parse(readFileSync(process.env.PILOT_GLBS, "utf8"))
  : ids.flatMap(id => [
    { id, label: "original", path: `assets/characters/models/${id}.glb` },
    { id, label: "export", path: `${pilot}/exports/${id}.glb` },
  ]);

function parse(bytes: Buffer) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const view = new DataView(buffer);
  const jsonLength = view.getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const bin = new DataView(buffer, 20 + jsonLength + 8, view.getUint32(20 + jsonLength, true));
  return { buffer, doc, bin };
}

function compose(node: Node): number[] {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return [
    sx * (1 - 2 * (y * y + z * z)), sx * 2 * (x * y + w * z), sx * 2 * (x * z - w * y), 0,
    sy * 2 * (x * y - w * z), sy * (1 - 2 * (x * x + z * z)), sy * 2 * (y * z + w * x), 0,
    sz * 2 * (x * z + w * y), sz * 2 * (y * z - w * x), sz * (1 - 2 * (x * x + y * y)), 0,
    ...(node.translation ?? [0, 0, 0]), 1,
  ];
}

const mul = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, i) => {
  const r = i % 4, c = i - r;
  return a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3];
});

function accessor(doc: any, bin: DataView, index: number): number[][] {
  const a = doc.accessors[index], v = doc.bufferViews[a.bufferView];
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type as string]!;
  const size = a.componentType === 5126 ? 4 : a.componentType === 5123 ? 2 : 1;
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, j) => {
    const at = start + (i * width + j) * size;
    return size === 4 ? bin.getFloat32(at, true) : size === 2 ? bin.getUint16(at, true) : bin.getUint8(at);
  }));
}

/** The rig audit's skinned bind pose: [minY, maxY, height, xSpan, zSpan] and per-joint bounds. */
function bindPose(doc: any, bin: DataView) {
  const nodes: Node[] = doc.nodes, parents = new Map<number, number>();
  nodes.forEach((n, i) => (n.children ?? []).forEach(c => parents.set(c, i)));
  const world = (i: number): number[] => {
    const p = parents.get(i);
    return p === undefined ? compose(nodes[i]) : mul(world(p), compose(nodes[i]));
  };
  const skin = doc.skins[0], inverse = accessor(doc, bin, skin.inverseBindMatrices);
  const matrices = skin.joints.map((j: number, i: number) => mul(world(j), inverse[i]));
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const joints = skin.joints.map(() => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], count: 0 }));
  let vertices = 0, triangles = 0, multi = 0;
  for (const prim of doc.meshes[0].primitives) {
    const p = accessor(doc, bin, prim.attributes.POSITION), j = accessor(doc, bin, prim.attributes.JOINTS_0);
    const w = accessor(doc, bin, prim.attributes.WEIGHTS_0);
    triangles += doc.accessors[prim.indices].count / 3;
    p.forEach((pos, i) => {
      const slots = w[i].map((x, k) => x > 0 ? k : -1).filter(k => k >= 0);
      if (slots.length !== 1 || w[i][slots[0]] !== 1) multi++;
      const joint = j[i][slots[0]], m = matrices[joint];
      const q = [0, 1, 2].map(r => m[r] * pos[0] + m[4 + r] * pos[1] + m[8 + r] * pos[2] + m[12 + r]);
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], q[a]); max[a] = Math.max(max[a], q[a]);
        joints[joint].min[a] = Math.min(joints[joint].min[a], q[a]); joints[joint].max[a] = Math.max(joints[joint].max[a], q[a]);
      }
      joints[joint].count++;
      vertices++;
    });
  }
  return {
    vertices, triangles, multi_vg: multi,
    dimensions: [min[1], max[1], max[1] - min[1], max[0] - min[0], max[2] - min[2]],
    jointBounds: joints.map((b: { min: number[]; max: number[]; count: number }, i: number) => ({
      joint: doc.nodes[skin.joints[i]].name, vertices: b.count, min: b.min, max: b.max,
    })),
  };
}

it("measures pilot GLBs", () => {
  const results = entries.map(({ id, label, path }) => {
    const { buffer, doc, bin } = parse(readFileSync(path));
    return {
      id, label, path, bytes: buffer.byteLength,
      hitRadiiRaw: numericHitRadii(buffer),
      hitRadiiNormalized: numericHitRadii(buffer, { rootScale: COMBAT_MODEL_ROOT_SCALE }),
      ...bindPose(doc, bin),
    };
  });
  const out = process.env.PILOT_OUT ?? "/tmp/vpg-pilot-measure.json";
  writeFileSync(out, JSON.stringify({ rootScale: COMBAT_MODEL_ROOT_SCALE, jointNames, modelBoneNames, results }, null, 2));
});
