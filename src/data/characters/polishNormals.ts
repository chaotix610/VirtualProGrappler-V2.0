/**
 * Preset-A shading pass for composed Character Creator wrestlers.
 *
 * This is the runtime port of `polish_wrestler.py --preset A` from the Stage 1
 * shading pilot (docs/characters/wrestler-shading-pilot/). It recomputes only
 * the normals: positions, UVs, joints and weights are copied unchanged, no
 * triangle is added or removed, and every vertex keeps its single rigid bone.
 *
 * All composed parts of one wrestler are processed together:
 *
 * 1. Coincident vertices are merged for topology only, and only when they share
 *    a rigid bone (`mergeDistance`, metres). Vertices of different bones are
 *    never merged, even when they coincide.
 * 2. An edge is hard when it is a boundary or non-manifold edge, when its
 *    dihedral angle exceeds `sharpAngle`, or when it is a UV or part seam and
 *    its angle exceeds `seamSharpAngle`. As in Blender, an edge whose two
 *    faces have opposite winding also separates smooth fans.
 * 3. The faces around each merged vertex are split into smooth fans by the
 *    hard edges. Each fan gets Blender's Weighted Normal (FACE_AREA mode)
 *    normal: the sum of face normals weighted by face area divided by a power
 *    of the modifier weight. At the default weight of 50 that power is 1, so
 *    the result is the plain area-weighted normal (see `weightedNormalBase`).
 * 4. Each part's vertex buffer is rebuilt. A vertex keeps its index, and a copy
 *    is appended only when that vertex's triangles in the part belong to more
 *    than one smooth fan.
 *
 * Plain TypeScript with no renderer imports, so tests and workers can use it.
 */

export interface PolishPartInput {
  /** Metre-space bind positions. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
  readonly jointsUint8: Uint8Array;
  readonly matricesIndices: Float32Array;
  readonly weights: Float32Array;
}

export interface PolishNormalsOptions {
  /** Same-bone merge distance in metres (positions are metre-space). */
  readonly mergeDistance?: number;
  /** Dihedral angle, in degrees, above which an interior edge is hard. */
  readonly sharpAngle?: number;
  /** Dihedral angle, in degrees, above which a UV or part seam is hard. */
  readonly seamSharpAngle?: number;
  /** Blender Weighted Normal `weight` (1-100; 50 means plain face-area weighting). */
  readonly weight?: number;
  /** Blender Weighted Normal `thresh` (absolute face-area difference between weight tiers). */
  readonly thresh?: number;
  /** Largest UV distance at which both faces of an edge count as UV-continuous. */
  readonly uvEpsilon?: number;
  /**
   * Rigid bone indices whose vertices keep their unit-normalized authored
   * normals instead of hard-edge splitting (defaults to hands & fingers, whose
   * small low-poly knuckle prisms look hard-beveled if split at >80°).
   */
  readonly preserveBones?: readonly number[];
}

export interface PolishNormalsStats {
  readonly sourceVertices: number;
  readonly outputVertices: number;
  /** Distinct same-bone positions after the merge (Blender's merged vertex count). */
  readonly mergedVertices: number;
  readonly triangles: number;
  readonly degenerateTriangles: number;
  /** Triangles whose merged vertex set repeats an earlier triangle (kept on their own layer). */
  readonly doubledTriangles: number;
  readonly edges: number;
  readonly hardEdges: number;
  readonly hardEdgesByAngle: number;
  readonly hardEdgesOnSeams: number;
  readonly boundaryEdges: number;
  readonly nonManifoldEdges: number;
  readonly flippedEdges: number;
  readonly uvSeams: number;
  readonly partSeams: number;
  readonly smoothFans: number;
  readonly splitVertices: number;
}

export interface PolishNormalsResult<T extends PolishPartInput> {
  readonly parts: T[];
  readonly stats: PolishNormalsStats;
}

/** Hand & finger bones (`left-hand`, `left-fingers`, `right-hand`, `right-fingers`). */
export const HAND_BONES: readonly number[] = Object.freeze([8, 9, 16, 17]);

/** Preset A from the Stage 1 pilot, with the merge distance in runtime metres. */
export const PRESET_A: Required<PolishNormalsOptions> = Object.freeze({
  mergeDistance: 1e-4,
  sharpAngle: 80,
  seamSharpAngle: 65,
  weight: 50,
  thresh: 0.01,
  uvEpsilon: 1e-6,
  preserveBones: HAND_BONES,
});

const DEGREES = Math.PI / 180;
const SHRT_MAX = 32767;

/**
 * The exponent base of Blender's Weighted Normal modifier
 * (`MOD_weighted_normal.cc`): the UI weight is divided by 50, values above 1
 * are stretched by `(w - 1) * 25` when that exceeds 1, and the ends of the
 * range map to `SHRT_MAX` and `1 / SHRT_MAX`. A face in weight tier `rank`
 * contributes `value / base ** rank`, so at the default weight 50 every face
 * contributes exactly its area.
 */
export function weightedNormalBase(weight: number): number {
  if (weight === 100) return SHRT_MAX;
  if (weight === 1) return 1 / SHRT_MAX;
  const base = weight / 50;
  return (base - 1) * 25 > 1 ? (base - 1) * 25 : base;
}

function find(parent: Int32Array, index: number): number {
  while (parent[index] !== index) {
    parent[index] = parent[parent[index]];
    index = parent[index];
  }
  return index;
}

function union(parent: Int32Array, a: number, b: number): void {
  const rootA = find(parent, a);
  const rootB = find(parent, b);
  // The lower corner id wins, which keeps the result independent of edge order.
  if (rootA < rootB) parent[rootB] = rootA;
  else if (rootB < rootA) parent[rootA] = rootB;
}

/** The weight slot carrying the vertex's rigid bone (the largest weight). */
function rigidBone(joints: Uint8Array, weights: Float32Array, vertex: number): number {
  let best = 0;
  for (let slot = 1; slot < 4; slot++) {
    if (weights[vertex * 4 + slot] > weights[vertex * 4 + best]) best = slot;
  }
  return joints[vertex * 4 + best];
}

/** Recomputes Preset-A normals for every part of one composed wrestler. */
export function polishNormals<T extends PolishPartInput>(
  parts: readonly T[],
  options: PolishNormalsOptions = {},
): PolishNormalsResult<T> {
  const {
    mergeDistance, sharpAngle, seamSharpAngle, weight, thresh, uvEpsilon, preserveBones,
  } = { ...PRESET_A, ...options };
  const preserved = new Set(preserveBones);
  const sharpCos = Math.cos(sharpAngle * DEGREES);
  const seamCos = Math.cos(seamSharpAngle * DEGREES);

  // Global vertex and face numbering across all parts.
  const vertexBase: number[] = [];
  const faceBase: number[] = [];
  let vertexCount = 0;
  let faceCount = 0;
  for (const part of parts) {
    const vertices = part.positions.length / 3;
    if (!Number.isInteger(vertices) || part.normals.length !== vertices * 3 || part.uvs.length !== vertices * 2 ||
        part.jointsUint8.length !== vertices * 4 || part.matricesIndices.length !== vertices * 4 ||
        part.weights.length !== vertices * 4 || part.indices.length % 3) {
      throw new Error("Invalid part geometry for normal polishing");
    }
    vertexBase.push(vertexCount);
    faceBase.push(faceCount);
    vertexCount += vertices;
    faceCount += part.indices.length / 3;
  }

  const position = new Float64Array(vertexCount * 3);
  const bone = new Int32Array(vertexCount);
  parts.forEach((part, p) => {
    const base = vertexBase[p];
    const vertices = part.positions.length / 3;
    for (let v = 0; v < vertices; v++) {
      const g = base + v;
      position[g * 3] = part.positions[v * 3];
      position[g * 3 + 1] = part.positions[v * 3 + 1];
      position[g * 3 + 2] = part.positions[v * 3 + 2];
      bone[g] = rigidBone(part.jointsUint8, part.weights, v);
    }
  });

  // 1. Same-bone merge. A sort-and-sweep finds every pair within the merge
  // distance; the greedy pass then follows input order like the pilot's KD-tree.
  const order = Array.from({ length: vertexCount }, (_, index) => index);
  order.sort((a, b) => bone[a] - bone[b] || position[a * 3] - position[b * 3] || a - b);
  const neighbours = new Map<number, number[]>();
  const limit = mergeDistance * mergeDistance;
  for (let s = 0; s < vertexCount; s++) {
    const i = order[s];
    for (let t = s + 1; t < vertexCount; t++) {
      const j = order[t];
      if (bone[j] !== bone[i] || position[j * 3] - position[i * 3] > mergeDistance) break;
      const dx = position[j * 3] - position[i * 3];
      const dy = position[j * 3 + 1] - position[i * 3 + 1];
      const dz = position[j * 3 + 2] - position[i * 3 + 2];
      if (dx * dx + dy * dy + dz * dz > limit) continue;
      (neighbours.get(i) ?? neighbours.set(i, []).get(i)!).push(j);
      (neighbours.get(j) ?? neighbours.set(j, []).get(j)!).push(i);
    }
  }
  const canon = new Int32Array(vertexCount).fill(-1);
  let mergedVertices = 0;
  for (let i = 0; i < vertexCount; i++) {
    if (canon[i] >= 0) continue;
    canon[i] = i;
    mergedVertices++;
    for (const j of neighbours.get(i) ?? []) if (canon[j] < 0) canon[j] = i;
  }

  // 2. Faces on merged nodes. A face whose merged vertex set repeats an earlier
  // face's goes to the next layer (the pilot's doubled faces), so the two never
  // share vertices. node = canonical vertex + layer * vertexCount.
  const faceNodes = new Float64Array(faceCount * 3);
  const faceVertex = new Int32Array(faceCount * 3);
  const facePart = new Int32Array(faceCount);
  const faceNormal = new Float64Array(faceCount * 3);
  const faceArea = new Float64Array(faceCount);
  const valid = new Uint8Array(faceCount);
  // Numeric keys while they stay exact doubles; strings for implausibly large meshes.
  const exactKeys = vertexCount < 200_000;
  const layers = new Map<number | string, number>();
  let degenerateTriangles = 0;
  let doubledTriangles = 0;
  let maxLayer = 0;
  parts.forEach((part, p) => {
    const base = vertexBase[p];
    for (let t = 0; t < part.indices.length / 3; t++) {
      const f = faceBase[p] + t;
      facePart[f] = p;
      const g0 = base + part.indices[t * 3];
      const g1 = base + part.indices[t * 3 + 1];
      const g2 = base + part.indices[t * 3 + 2];
      faceVertex[f * 3] = g0;
      faceVertex[f * 3 + 1] = g1;
      faceVertex[f * 3 + 2] = g2;
      const c0 = canon[g0];
      const c1 = canon[g1];
      const c2 = canon[g2];
      const ax = position[c1 * 3] - position[c0 * 3];
      const ay = position[c1 * 3 + 1] - position[c0 * 3 + 1];
      const az = position[c1 * 3 + 2] - position[c0 * 3 + 2];
      const bx = position[c2 * 3] - position[c0 * 3];
      const by = position[c2 * 3 + 1] - position[c0 * 3 + 1];
      const bz = position[c2 * 3 + 2] - position[c0 * 3 + 2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const length = Math.hypot(nx, ny, nz);
      if (c0 === c1 || c1 === c2 || c0 === c2 || !(length > 0)) {
        degenerateTriangles++;
        continue;
      }
      const lo = Math.min(c0, c1, c2);
      const hi = Math.max(c0, c1, c2);
      const mid = c0 + c1 + c2 - lo - hi;
      const sorted = exactKeys ? (lo * vertexCount + mid) * vertexCount + hi : `${lo},${mid},${hi}`;
      const layer = layers.get(sorted) ?? 0;
      layers.set(sorted, layer + 1);
      maxLayer = Math.max(maxLayer, layer);
      if (layer) doubledTriangles++;
      faceNodes[f * 3] = c0 + layer * vertexCount;
      faceNodes[f * 3 + 1] = c1 + layer * vertexCount;
      faceNodes[f * 3 + 2] = c2 + layer * vertexCount;
      faceNormal[f * 3] = nx / length;
      faceNormal[f * 3 + 1] = ny / length;
      faceNormal[f * 3 + 2] = nz / length;
      faceArea[f] = length / 2;
      valid[f] = 1;
    }
  });

  // 3. Edges, hard-edge marking and smooth fans. Half-edge h = 3f + k runs from
  // corner k to corner (k + 1) % 3. Corner unions join the faces of each smooth
  // edge around both of its end nodes.
  const nodeCount = vertexCount * (maxLayer + 1);
  const exactEdgeKeys = nodeCount < 90_000_000;
  const edges = new Map<number | string, number[]>();
  for (let f = 0; f < faceCount; f++) {
    if (!valid[f]) continue;
    for (let k = 0; k < 3; k++) {
      const a = faceNodes[f * 3 + k];
      const b = faceNodes[f * 3 + (k + 1) % 3];
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = exactEdgeKeys ? lo * nodeCount + hi : `${lo},${hi}`;
      (edges.get(key) ?? edges.set(key, []).get(key)!).push(f * 3 + k);
    }
  }
  const corners = new Int32Array(faceCount * 3);
  for (let c = 0; c < corners.length; c++) corners[c] = c;
  const uvAt = (f: number, k: number, axis: number) => {
    const g = faceVertex[f * 3 + k];
    const p = facePart[f];
    return parts[p].uvs[(g - vertexBase[p]) * 2 + axis];
  };
  const uvContinuous = (f0: number, k0: number, f1: number, k1: number) =>
    Math.hypot(uvAt(f0, k0, 0) - uvAt(f1, k1, 0), uvAt(f0, k0, 1) - uvAt(f1, k1, 1)) <= uvEpsilon;
  let hardEdges = 0;
  let hardEdgesByAngle = 0;
  let hardEdgesOnSeams = 0;
  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  let flippedEdges = 0;
  let uvSeams = 0;
  let partSeams = 0;
  for (const halves of edges.values()) {
    if (halves.length !== 2) {
      if (halves.length < 2) boundaryEdges++;
      else nonManifoldEdges++;
      continue;
    }
    const [h0, h1] = halves;
    const f0 = Math.floor(h0 / 3);
    const f1 = Math.floor(h1 / 3);
    const a0 = h0 % 3;
    const b0 = (a0 + 1) % 3;
    const s1 = h1 % 3;
    const e1 = (s1 + 1) % 3;
    if (preserved.has(bone[faceVertex[f0 * 3 + a0]]) && preserved.has(bone[faceVertex[f0 * 3 + b0]])) continue;
    // Consistent winding runs the shared edge in opposite directions.
    const flipped = faceNodes[f0 * 3 + a0] === faceNodes[f1 * 3 + s1];
    const a1 = flipped ? s1 : e1;
    const b1 = flipped ? e1 : s1;
    const cos = faceNormal[f0 * 3] * faceNormal[f1 * 3] + faceNormal[f0 * 3 + 1] * faceNormal[f1 * 3 + 1] +
      faceNormal[f0 * 3 + 2] * faceNormal[f1 * 3 + 2];
    const partSeam = facePart[f0] !== facePart[f1];
    const uvSeam = !uvContinuous(f0, a0, f1, a1) || !uvContinuous(f0, b0, f1, b1);
    partSeams += Number(partSeam);
    uvSeams += Number(uvSeam);
    const byAngle = cos < sharpCos;
    const onSeam = !byAngle && (partSeam || uvSeam) && cos < seamCos;
    hardEdgesByAngle += Number(byAngle);
    hardEdgesOnSeams += Number(onSeam);
    hardEdges += Number(byAngle || onSeam);
    flippedEdges += Number(flipped);
    if (byAngle || onSeam || flipped) continue;
    union(corners, f0 * 3 + a0, f1 * 3 + a1);
    union(corners, f0 * 3 + b0, f1 * 3 + b1);
  }

  // 4. Weighted Normals (FACE_AREA): faces in decreasing area order; each fan
  // moves to the next weight tier when the area differs from its current tier
  // value by more than `thresh`.
  const base = weightedNormalBase(weight);
  const faceOrder = Array.from({ length: faceCount }, (_, index) => index)
    .filter(f => valid[f])
    .sort((a, b) => faceArea[b] - faceArea[a] || a - b);
  const fanNormal = new Float64Array(faceCount * 9);
  const fanValue = new Float64Array(faceCount * 3);
  const fanRank = new Int32Array(faceCount * 3);
  let smoothFans = 0;
  for (const f of faceOrder) {
    const value = faceArea[f];
    for (let k = 0; k < 3; k++) {
      const root = find(corners, f * 3 + k);
      if (root === f * 3 + k) smoothFans++;
      if (fanValue[root] === 0) fanValue[root] = value;
      if (Math.abs(fanValue[root] - value) > thresh) {
        fanRank[root]++;
        fanValue[root] = value;
      }
      const scale = value / base ** fanRank[root];
      fanNormal[root * 3] += faceNormal[f * 3] * scale;
      fanNormal[root * 3 + 1] += faceNormal[f * 3 + 1] * scale;
      fanNormal[root * 3 + 2] += faceNormal[f * 3 + 2] * scale;
    }
  }
  for (const f of faceOrder) {
    for (let k = 0; k < 3; k++) {
      const root = f * 3 + k;
      if (find(corners, root) !== root) continue;
      const length = Math.hypot(fanNormal[root * 3], fanNormal[root * 3 + 1], fanNormal[root * 3 + 2]);
      for (let axis = 0; axis < 3; axis++) {
        // A fan whose weighted faces cancel falls back to its first face's normal.
        fanNormal[root * 3 + axis] = length > 1e-12 ? fanNormal[root * 3 + axis] / length : faceNormal[f * 3 + axis];
      }
    }
  }

  // 5. Rebuild each part. A vertex keeps its slot for the first fan that uses it;
  // a further fan on the same part gets an appended copy.
  let outputVertices = 0;
  let splitVertices = 0;
  const output = parts.map((part, p) => {
    const vertices = part.positions.length / 3;
    const slotFan = new Int32Array(vertices).fill(-1);
    const copies = new Map<number, number>();
    const copySource: number[] = [];
    const copyFan: number[] = [];
    const remapped = new Uint32Array(part.indices.length);
    const partVertexBase = vertexBase[p];
    for (let t = 0; t < part.indices.length / 3; t++) {
      const f = faceBase[p] + t;
      for (let k = 0; k < 3; k++) {
        const v = part.indices[t * 3 + k];
        if (!valid[f] || preserved.has(bone[partVertexBase + v])) {
          remapped[t * 3 + k] = v;
          continue;
        }
        const fan = find(corners, f * 3 + k);
        if (slotFan[v] < 0) slotFan[v] = fan;
        if (slotFan[v] === fan) {
          remapped[t * 3 + k] = v;
          continue;
        }
        const key = v * faceCount * 3 + fan;
        let copy = copies.get(key);
        if (copy === undefined) {
          copy = vertices + copySource.length;
          copies.set(key, copy);
          copySource.push(v);
          copyFan.push(fan);
        }
        remapped[t * 3 + k] = copy;
      }
    }

    const total = vertices + copySource.length;
    outputVertices += total;
    splitVertices += copySource.length;
    const positions = new Float32Array(total * 3);
    const normals = new Float32Array(total * 3);
    const uvs = new Float32Array(total * 2);
    const jointsUint8 = new Uint8Array(total * 4);
    const matricesIndices = new Float32Array(total * 4);
    const weights = new Float32Array(total * 4);
    positions.set(part.positions);
    uvs.set(part.uvs);
    jointsUint8.set(part.jointsUint8);
    matricesIndices.set(part.matricesIndices);
    weights.set(part.weights);
    const writeNormal = (target: number, fan: number, source: number) => {
      if (fan >= 0) {
        normals[target * 3] = fanNormal[fan * 3];
        normals[target * 3 + 1] = fanNormal[fan * 3 + 1];
        normals[target * 3 + 2] = fanNormal[fan * 3 + 2];
        return;
      }
      // Vertices outside every valid triangle keep their (unit) source normal.
      const x = part.normals[source * 3];
      const y = part.normals[source * 3 + 1];
      const z = part.normals[source * 3 + 2];
      const length = Math.hypot(x, y, z);
      normals[target * 3] = length > 0 ? x / length : 0;
      normals[target * 3 + 1] = length > 0 ? y / length : 1;
      normals[target * 3 + 2] = length > 0 ? z / length : 0;
    };
    for (let v = 0; v < vertices; v++) writeNormal(v, preserved.has(bone[partVertexBase + v]) ? -1 : slotFan[v], v);
    copySource.forEach((source, index) => {
      const target = vertices + index;
      positions.set(part.positions.subarray(source * 3, source * 3 + 3), target * 3);
      uvs.set(part.uvs.subarray(source * 2, source * 2 + 2), target * 2);
      jointsUint8.set(part.jointsUint8.subarray(source * 4, source * 4 + 4), target * 4);
      matricesIndices.set(part.matricesIndices.subarray(source * 4, source * 4 + 4), target * 4);
      weights.set(part.weights.subarray(source * 4, source * 4 + 4), target * 4);
      writeNormal(target, copyFan[index], source);
    });
    const indices = part.indices instanceof Uint16Array && total <= 0x10000
      ? Uint16Array.from(remapped) : remapped;
    return { ...part, positions, normals, uvs, indices, jointsUint8, matricesIndices, weights };
  });

  return {
    parts: output,
    stats: {
      sourceVertices: vertexCount, outputVertices, mergedVertices, triangles: faceCount,
      degenerateTriangles, doubledTriangles, edges: edges.size, hardEdges, hardEdgesByAngle,
      hardEdgesOnSeams, boundaryEdges, nonManifoldEdges, flippedEdges, uvSeams, partSeams,
      smoothFans, splitVertices,
    },
  };
}
