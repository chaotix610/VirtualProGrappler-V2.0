import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import catalog from "#data/animations/animations.json";
import { knownAssetPaths, resolveAsset } from "@/data/assets";
import { numericHitRadii } from "@/data/combat/hitRadii";
import { COMBAT_MODEL_ROOT_SCALE } from "@/data/combat/skeleton";

const models = new URL("../../assets/characters/models/", import.meta.url);
const native = new URL("../../assets/animations/shared/standing/stances/standing-movement-style-0.glb", import.meta.url);
// The positional alias mapping in numericHitRadii, in animation catalog order.
const modelBones = [
  "Pelvis", "LowerAbdomen", "UpperBody", "Neck", "Head", "LeftLowerLeg", "LeftUpperLeg", "LeftFoot",
  "LeftHand", "LeftFingers", "LeftForearm", "LeftUpperArm", "RightLowerLeg", "RightUpperLeg", "RightFoot",
  "RightForearm", "RightHand", "RightFingers", "RightUpperArm",
];

const unitScale = [1, 1, 1];
const identityRotation = [0, 0, 0, 1];
const restJoints = [0, 11, 18, 6, 13]; // Pelvis, L/R upper arm, L/R upper leg.
const akiRest = [
  [0, 10.000000953674316, 0],
  [-1, -1.6132849222268352e-23, -7.549790126404332e-08, 5.870373360594011e-14],
  [-1, -1.2192432202704222e-23, -7.549790126404332e-08, 5.482781587138989e-14],
  [1, 7.42828788808576e-23, 7.549790126404332e-08, 9.04981859307756e-15],
  [-1, -2.81786037836994e-23, -7.549790126404332e-08, 3.312665812098053e-15],
];
const wrestlerRest = [
  [0, 10, 0],
  [-1, -1.38577390306424e-22, -7.549790126404332e-08, 6.217248937900877e-14],
  [-1, -6.878402612226229e-23, -7.549790126404332e-08, 6.128431095930864e-14],
  [1, -1.16160916875272e-22, 7.549790126404332e-08, 3.552713678800501e-15],
  [1, -2.0747147830218272e-22, 7.549790126404332e-08, 1.1546319456101628e-14],
];

type ModelRow = [
  id: string, rootName: string, bytes: number, textures: number, materials: number, vertices: number,
  minY: number, maxY: number, height: number, xSpan: number, zSpan: number,
];
// Positions and spans are measured in metres.
const inventory: ModelRow[] = [
  ["aki_man", "akiman", 4110480, 20, 21, 557, -0.965070986, 0.987004433, 1.952075419, 0.701869605, 0.394801773],
  ["al_snow", "alsnow", 6305380, 23, 23, 698, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.394801625],
  ["albert", "albert", 5959188, 23, 23, 699, -0.965070390, 0.976037178, 1.941107568, 0.745736239, 0.405768228],
  ["andre_the_giant", "andrethegiant", 6167292, 23, 23, 701, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.449635090],
  ["big_boss_man", "bigbossman", 6069376, 23, 23, 733, -0.965070390, 0.976037178, 1.941107568, 0.745736239, 0.416734926],
  ["bradshaw", "bradshaw", 6191148, 23, 23, 705, -0.965070390, 0.976037178, 1.941107568, 0.745736239, 0.416734926],
  ["british_bulldog", "britishbulldog", 6185492, 23, 23, 698, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.394801625],
  ["buh_buh_ray_dudley", "buhbuhraydudley", 6245120, 24, 24, 727, -0.965070390, 0.965070459, 1.930140850, 0.745736239, 0.482535224],
  ["bull_buchanan", "bullbuchanan", 6042548, 23, 23, 723, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.394801625],
  ["cactus_jack", "cactusjack", 6492536, 24, 24, 747, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.559302193],
  ["chris_benoit", "chrisbenoit", 6268264, 23, 23, 698, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.394801625],
  ["chris_jericho", "chrisjericho", 6249820, 23, 23, 698, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.394801625],
  ["christian", "christian", 6334968, 23, 23, 697, -0.965070390, 0.976037178, 1.941107568, 0.679935990, 0.394801624],
  ["chyna", "chyna", 6300272, 23, 23, 703, -0.965070389, 0.954103743, 1.919174132, 0.614135699, 0.350934677],
  ["crash", "crash", 6179864, 23, 23, 699, -0.965070390, 0.965070459, 1.930140850, 0.679935990, 0.394801624],
  ["d_lo_brown", "dlobrown", 6008296, 23, 23, 700, -0.965070390, 0.965070459, 1.930140850, 0.723802803, 0.394801625],
  ["d_von_dudley", "dvondudley", 6167072, 23, 23, 708, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.394801625],
  ["dean_malenko", "deanmalenko", 6131312, 23, 23, 698, -0.965070390, 0.976037178, 1.941107568, 0.723802803, 0.394801625],
  ["eddie_guerrero", "eddieguerrero", 6252752, 23, 23, 697, -0.965070390, 0.976037178, 1.941107568, 0.679935990, 0.394801624],
  ["edge", "edge", 6304468, 23, 23, 697, -0.965070390, 0.976037178, 1.941107568, 0.679935990, 0.394801624],
  ["essa_rios", "essarios", 6272724, 23, 23, 697, -0.965070390, 0.976037178, 1.941107568, 0.679935990, 0.394801624],
  ["faarooq", "faarooq", 6183028, 23, 23, 707, -0.965070390, 0.965070459, 1.930140850, 0.723802803, 0.394801625],
  ["steve_austin", "steveaustin", 5864036, 13, 13, 708, -0.965070748, 0.976037417, 1.941108164, 0.723803041, 0.394801700],
];

interface Node {
  name?: string;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  skin?: number;
  mesh?: number;
}

interface Document {
  asset: { version: string };
  buffers: { uri?: string; byteLength: number }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean; sparse?: unknown }[];
  scene: number;
  scenes: { nodes: number[] }[];
  nodes: Node[];
  skins: { joints: number[]; inverseBindMatrices: number }[];
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
  textures?: unknown[];
  materials?: unknown[];
  animations?: unknown[];
}

async function readGlb(path: URL) {
  const bytes = await readFile(path);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const view = new DataView(buffer);
  // These exports use one JSON chunk followed by one embedded BIN chunk.
  expect(buffer.byteLength).toBeGreaterThanOrEqual(28);
  expect(view.getUint32(0, true)).toBe(0x46546c67);
  expect(view.getUint32(4, true)).toBe(2);
  expect(view.getUint32(8, true)).toBe(buffer.byteLength);
  const jsonLength = view.getUint32(12, true);
  expect(jsonLength % 4).toBe(0);
  expect(view.getUint32(16, true)).toBe(0x4e4f534a);
  const binHeader = 20 + jsonLength;
  expect(binHeader + 8).toBeLessThanOrEqual(buffer.byteLength);
  const binLength = view.getUint32(binHeader, true);
  expect(binLength % 4).toBe(0);
  expect(view.getUint32(binHeader + 4, true)).toBe(0x004e4942);
  expect(binHeader + 8 + binLength).toBe(buffer.byteLength);
  const json = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(buffer, 20, jsonLength));
  const document: Document = JSON.parse(json);
  expect(document.asset.version).toBe("2.0");
  expect(document.buffers).toHaveLength(1);
  const embedded = document.buffers[0];
  expect(embedded.uri).toBeUndefined();
  expect(embedded.byteLength).toBeGreaterThanOrEqual(binLength - 3);
  expect(embedded.byteLength).toBeLessThanOrEqual(binLength);
  for (const block of document.bufferViews) {
    expect(block.buffer).toBe(0);
    const offset = block.byteOffset ?? 0;
    expect(offset).toBeGreaterThanOrEqual(0);
    expect(block.byteLength).toBeGreaterThan(0);
    expect(offset + block.byteLength).toBeLessThanOrEqual(embedded.byteLength);
  }
  return { document, buffer, bin: new DataView(buffer, binHeader + 8, binLength) };
}

type Glb = Awaited<ReturnType<typeof readGlb>>;

function parentIndices(nodes: readonly Node[]): ReadonlyMap<number, number> {
  const parents = new Map<number, number>();
  nodes.forEach((node, index) => {
    for (const child of node.children ?? []) {
      expect(nodes[child]).toBeDefined();
      expect(parents.has(child)).toBe(false);
      parents.set(child, index);
    }
  });
  for (let index = 0; index < nodes.length; index++) {
    const visited = new Set<number>();
    for (let current: number | undefined = index; current !== undefined; current = parents.get(current)) {
      if (visited.has(current)) throw new Error(`Cycle in node hierarchy at ${nodes[current].name}`);
      visited.add(current);
    }
  }
  return parents;
}

function inspectRig(document: Document, jointNames: readonly string[]) {
  const { nodes, skins, scenes, scene } = document;
  expect(skins).toHaveLength(1);
  const skin = skins[0];
  const roots = scenes[scene].nodes;
  const parents = parentIndices(nodes);
  expect(roots).toEqual(nodes.flatMap((_, index) => parents.has(index) ? [] : [index]));
  const nameToIndex = new Map(skin.joints.map(index => [nodes[index].name, index]));
  expect(skin.joints).toHaveLength(19);
  expect([...nameToIndex.keys()].sort()).toEqual([...jointNames].sort());
  expect(catalog.skeleton.map(joint => joint.index)).toEqual(jointNames.map((_, index) => index));
  const expectedParents = catalog.skeleton.map(joint => catalog.skeleton.findIndex(parent => parent.node === joint.parent));
  const jointIndices = jointNames.map(name => nameToIndex.get(name)!);
  const actualParents = jointIndices.map(index => jointIndices.indexOf(parents.get(index) ?? -1));
  expect(actualParents).toEqual(expectedParents);
  expect(parents.get(jointIndices[0])).toBe(roots[0]);
  const rest = restJoints.map((index, i) => {
    const joint = nodes[jointIndices[index]];
    expect(joint.matrix).toBeUndefined();
    return i === 0 ? joint.translation : joint.rotation ?? identityRotation;
  });
  return { skin, roots, parents, rest };
}

function readAccessor({ document, bin }: Glb, index: number, type: string, width: number, componentTypes: readonly number[]) {
  const accessor = document.accessors[index];
  expect(accessor).toBeDefined();
  expect(accessor.type).toBe(type);
  expect(accessor.sparse).toBeUndefined();
  expect(accessor.normalized ?? false).toBe(false);
  expect(accessor.count).toBeGreaterThan(0);
  expect(componentTypes).toContain(accessor.componentType);
  const block = document.bufferViews[accessor.bufferView];
  const componentSize = accessor.componentType === 5126 ? 4 : accessor.componentType === 5123 ? 2 : 1;
  const stride = block.byteStride ?? width * componentSize;
  const offset = accessor.byteOffset ?? 0;
  const start = (block.byteOffset ?? 0) + offset;
  expect(start % componentSize).toBe(0);
  expect(stride % componentSize).toBe(0);
  expect(offset).toBeGreaterThanOrEqual(0);
  expect(stride).toBeGreaterThanOrEqual(width * componentSize);
  expect(offset + (accessor.count - 1) * stride + width * componentSize).toBeLessThanOrEqual(block.byteLength);
  const read = componentSize === 4 ? (at: number) => bin.getFloat32(at, true)
    : componentSize === 2 ? (at: number) => bin.getUint16(at, true) : (at: number) => bin.getUint8(at);
  const data = Array.from({ length: accessor.count }, (_, row) =>
    Array.from({ length: width }, (_, col) => read(start + row * stride + col * componentSize)),
  );
  expect(data.every(row => row.every(Number.isFinite))).toBe(true);
  return data;
}

// glTF uses column vectors and column-major matrices. Translation is in indices 12–14.
function compose(node: Node): readonly number[] {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? identityRotation;
  const [sx, sy, sz] = node.scale ?? unitScale;
  return [
    sx * (1 - 2 * (y * y + z * z)), sx * 2 * (x * y + w * z), sx * 2 * (x * z - w * y), 0,
    sy * 2 * (x * y - w * z), sy * (1 - 2 * (x * x + z * z)), sy * 2 * (y * z + w * x), 0,
    sz * 2 * (x * z + w * y), sz * 2 * (y * z - w * x), sz * (1 - 2 * (x * x + y * y)), 0,
    ...(node.translation ?? [0, 0, 0]), 1,
  ];
}

function transformRow(matrix: readonly number[], column: readonly number[], row: number): number {
  return column.reduce((sum, value, index) => sum + matrix[row + 4 * index] * value, 0);
}

function multiply(left: readonly number[], right: readonly number[]): number[] {
  return Array.from({ length: 16 }, (_, i) => {
    const columnStart = i - (i % 4);
    return transformRow(left, right.slice(columnStart, columnStart + 4), i % 4);
  });
}

function measureBindPose(glb: Glb, { parents, skin }: ReturnType<typeof inspectRig>) {
  const { nodes, meshes } = glb.document;
  function world(index: number): readonly number[] {
    const local = compose(nodes[index]);
    const parent = parents.get(index);
    return parent === undefined ? local : multiply(world(parent), local);
  }
  const inverseBind = readAccessor(glb, skin.inverseBindMatrices, "MAT4", 16, [5126]);
  expect(inverseBind).toHaveLength(skin.joints.length);
  const skinMatrices = skin.joints.map((joint, i) => multiply(world(joint), inverseBind[i]));
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let vertices = 0, rigid = true;
  const skinned = nodes.filter(node => node.mesh !== undefined);
  expect(skinned).toHaveLength(1);
  expect(skinned[0].skin).toBe(0);
  for (const { attributes } of meshes[skinned[0].mesh!].primitives) {
    const positions = readAccessor(glb, attributes.POSITION, "VEC3", 3, [5126]);
    const sets = Object.keys(attributes).filter(key => /^(JOINTS|WEIGHTS)_\d+$/.test(key));
    expect(sets.sort()).toEqual(["JOINTS_0", "WEIGHTS_0"]);
    const joints = readAccessor(glb, attributes.JOINTS_0, "VEC4", 4, [5121, 5123]);
    const weights = readAccessor(glb, attributes.WEIGHTS_0, "VEC4", 4, [5126]);
    expect(joints).toHaveLength(positions.length);
    expect(weights).toHaveLength(positions.length);
    for (const [index, position] of positions.entries()) {
      const influence = weights[index];
      if (influence.some(weight => weight < 0) || Math.abs(influence.reduce((sum, weight) => sum + weight, 0) - 1) > 1e-6) {
        throw new Error(`Invalid skin weights on vertex ${vertices}`);
      }
      rigid &&= influence.filter(weight => weight === 0).length === 3 && influence.includes(1);
      const vertex = [...position, 1];
      const skinnedPosition = [0, 0, 0];
      for (const [slot, weight] of influence.entries()) {
        const matrix = skinMatrices[joints[index][slot]];
        if (!matrix) throw new Error(`Invalid skin joint index on vertex ${vertices}`);
        if (weight === 0) continue;
        // In scene space, meshGlobal * inverse(meshGlobal) cancels.
        for (let axis = 0; axis < 3; axis++) skinnedPosition[axis] += weight * transformRow(matrix, vertex, axis);
      }
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], skinnedPosition[axis]);
        max[axis] = Math.max(max[axis], skinnedPosition[axis]);
      }
      vertices++;
    }
  }
  expect(vertices).toBeGreaterThan(0);
  return { rigid, vertices, dimensions: [min[1], max[1], max[1] - min[1], max[0] - min[0], max[2] - min[2]] };
}

describe("checked-in combat character rig audit", () => {
  it("matches the 23-model inventory and the four sandbox wrestlers' availability", async () => {
    const files = (await readdir(models)).filter(file => /\.glb$/i.test(file)).sort();
    expect(files).toEqual(inventory.map(([id]) => `${id}.glb`));
    const stems = files.map(file => file.replace(/\.glb$/i, "").replace(/[^a-z0-9]/gi, "").toLowerCase());
    expect(stems).toContain("akiman");
    expect(stems).toContain("steveaustin");
    expect(stems.filter(stem => /^(?:the)?(?:rock|undertaker|kane)$/.test(stem))).toEqual([]);
  });

  it("matches the catalog's names, joint order and parents in the native standing rig", async () => {
    const glb = await readGlb(native);
    const nativeNames = catalog.skeleton.map(joint => joint.node);
    const rig = inspectRig(glb.document, nativeNames);
    const { nodes, animations } = glb.document;
    expect(rig.roots.map(index => nodes[index].name)).toEqual(["steve-austin-armature", "steve-austin-mesh"]);
    expect(nodes[rig.roots[0]]).toEqual({ name: "steve-austin-armature", children: [rig.skin.joints[0]] });
    expect(rig.skin.joints.map(index => nodes[index].name)).toEqual(nativeNames);
    expect(animations).toHaveLength(1);
    expect(rig.rest).toEqual([[0, 0.98, 0], identityRotation, identityRotation, identityRotation, identityRotation]);
    const bind = measureBindPose(glb, rig);
    expect(bind.rigid).toBe(true);
    expect(bind.vertices).toBe(698);
    [-0.000000001, 1.769999957, 1.769999958, 0.660000029, 0.359999999].forEach((value, i) => {
      expect(bind.dimensions[i]).toBeCloseTo(value, 8);
    });
  });

  it.each(inventory)("checks %s's exact rest metadata, rigid skin and measured bounds", async (
    id, rootName, size, textures, materials, vertices, ...dimensions
  ) => {
    const glb = await readGlb(new URL(`${id}.glb`, models));
    const { document, buffer } = glb;
    const rig = inspectRig(document, modelBones);
    const root = document.nodes[rig.roots[0]];
    expect(rig.roots.map(index => document.nodes[index].name)).toEqual([rootName, "root_motion"]);
    expect(root.matrix).toBeUndefined();
    expect(root.translation ?? [0, 0, 0]).toEqual([0, 0, 0]);
    expect(root.scale).toEqual(Array(3).fill(0.010966712608933449));
    expect(root.rotation ?? identityRotation).toEqual([0, 1, 0, 6.123234262925839e-17]);
    expect(rig.rest).toEqual(wrestlerRest);
    expect(buffer.byteLength).toBe(size);
    expect(document.textures).toHaveLength(textures);
    expect(document.materials).toHaveLength(materials);
    expect(document.animations ?? []).toHaveLength(119);

    const bind = measureBindPose(glb, rig);
    expect(bind.rigid).toBe(true);
    expect(bind.vertices).toBe(vertices);
    dimensions.forEach((value, i) => expect(bind.dimensions[i]).toBeCloseTo(value, 8));
    const radii = numericHitRadii(buffer);
    expect(radii).toHaveLength(19);
    expect(radii.every(radius => Number.isFinite(radius) && radius >= 0)).toBe(true);
    expect(radii.some(radius => radius > 0)).toBe(true);
    // CHAR-D1/D7: every roster rig yields a usable normalized vector.
    const normalized = numericHitRadii(buffer, { rootScale: COMBAT_MODEL_ROOT_SCALE });
    expect(normalized.every(radius => Number.isFinite(radius) && radius > 0)).toBe(true);
    expect(normalized[3]).toBeCloseTo(5, 4);
    expect(normalized[0]).toBeGreaterThanOrEqual(32.4);
    expect(normalized[0]).toBeLessThanOrEqual(66.4);
    normalized.forEach((radius, joint) => expect(radius).toBeCloseTo(radii[joint] * 0.01 / 0.010966712608933449, 6));
  });

  it("accepts the measured normalized pelvis extrema of Chyna and Cactus Jack (CHAR-D7)", async () => {
    const pelvis = new Map(await Promise.all(inventory.map(async ([id]) => {
      const { buffer } = await readGlb(new URL(`${id}.glb`, models));
      return [id, numericHitRadii(buffer, { rootScale: COMBAT_MODEL_ROOT_SCALE })[0]] as const;
    })));
    const ordered = [...pelvis].sort((a, b) => a[1] - b[1]);
    expect(ordered[0][0]).toBe("chyna");
    expect(ordered[0][1]).toBeCloseTo(32.5, 4);
    expect(ordered.at(-1)![0]).toBe("cactus_jack");
    expect(ordered.at(-1)![1]).toBeCloseTo(66.3, 4);
    expect(pelvis.get("buh_buh_ray_dudley")).toBeCloseTo(57.2, 4);
    expect(pelvis.get("andre_the_giant")).toBeCloseTo(50.7, 4);
    expect(pelvis.get("steve_austin")).toBeCloseTo(41.6, 4);
  }, 30_000);

  it("retains the legacy 2x AKI Man export intact as historical regression evidence (CHAR-D5)", async () => {
    const glb = await readGlb(new URL("legacy/aki_man_2x.glb", models));
    const { document, buffer } = glb;
    const rig = inspectRig(document, modelBones);
    const root = document.nodes[rig.roots[0]];
    expect(rig.roots.map(index => document.nodes[index].name)).toEqual(["aki-man"]);
    expect(root.matrix).toBeUndefined();
    expect(root.translation ?? [0, 0, 0]).toEqual([0, 0, 0]);
    expect(root.scale).toEqual(Array(3).fill(0.02199999988079071));
    expect(root.rotation ?? identityRotation).toEqual(identityRotation);
    expect(rig.rest).toEqual(akiRest);
    expect(buffer.byteLength).toBe(94792);
    expect(createHash("sha256").update(new Uint8Array(buffer)).digest("hex"))
      .toBe("5ebd18f227fba1ce360451274f2887f5bd7e8ff228014412c710bbeeb8120be3");
    // Test-only: the runtime asset registry never bundles the historical export.
    expect(resolveAsset("assets/characters/models/legacy/aki_man_2x.glb")).toBeNull();
    expect(knownAssetPaths().filter(path => path.startsWith("assets/characters/models/legacy/"))).toEqual([]);
    expect(document.textures).toHaveLength(20);
    expect(document.materials).toHaveLength(20);
    expect(document.animations ?? []).toHaveLength(0);

    const bind = measureBindPose(glb, rig);
    expect(bind.rigid).toBe(true);
    expect(bind.vertices).toBe(652);
    [-1.936000762, 1.980000687, 3.916001449, 1.408000060, 0.792000148].forEach((value, i) => {
      expect(bind.dimensions[i]).toBeCloseTo(value, 8);
    });
  });
});
