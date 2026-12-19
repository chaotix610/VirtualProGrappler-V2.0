#!/usr/bin/env node
/**
 * Wrestler GLB + Babylon.js 9.30 Contract Verifier
 * File: docs/characters/wrestler-shading-pilot/verify_wrestler_glb.mjs
 *
 * Gates Stage 1 pilot GLBs and the Stage 2 23-wrestler batch export against
 * every hard invariant enforced by hitRadii.ts, CombatCharacterRig.ts,
 * rigAudit.test.ts, hitRadii.test.ts, singlesRoster.test.ts, and skinnedRetarget.test.ts.
 *
 * Usage:
 *   node docs/characters/wrestler-shading-pilot/verify_wrestler_glb.mjs \
 *     --original assets/characters/models/steve_austin.glb \
 *     --candidate path/to/candidate/steve_austin.glb
 *
 *   node docs/characters/wrestler-shading-pilot/verify_wrestler_glb.mjs \
 *     --dir path/to/candidate_models_dir \
 *     [--originals-dir assets/characters/models] \
 *     [--json-out report.json] [--json-only]
 */

import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FreeCamera, Logger, NullEngine, PBRMaterial, Scene, Vector3 } from "@babylonjs/core";
import { createServer } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");

const CANONICAL_ROOT_SCALE = 0.010966712608933449;
const EXPECTED_ANIMATION_COUNT = 119;
const MODEL_BONE_NAMES = [
  "Pelvis", "LowerAbdomen", "UpperBody", "Neck", "Head", "LeftLowerLeg", "LeftUpperLeg",
  "LeftFoot", "LeftHand", "LeftFingers", "LeftForearm", "LeftUpperArm", "RightLowerLeg",
  "RightUpperLeg", "RightFoot", "RightForearm", "RightHand", "RightFingers", "RightUpperArm",
];

// ---------------------------------------------------------------------------
// CLI Argument Parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {
    original: null,
    candidate: null,
    dir: null,
    originalsDir: path.join(REPO_ROOT, "assets/characters/models"),
    jsonOut: null,
    jsonOnly: false,
    maxRadiiDeltaCm: 0.001,
    maxDimDeltaM: 1e-5,
    maxUvDelta: 1e-4,
    allowImageReencode: false,
    allowSamplerChange: false,
    allowMaterialPropChange: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
      return argv[++i];
    };
    if (flag === "--original") args.original = path.resolve(next());
    else if (flag === "--candidate") args.candidate = path.resolve(next());
    else if (flag === "--dir") args.dir = path.resolve(next());
    else if (flag === "--originals-dir") args.originalsDir = path.resolve(next());
    else if (flag === "--json-out") args.jsonOut = path.resolve(next());
    else if (flag === "--json-only") args.jsonOnly = true;
    else if (flag === "--max-radii-delta-cm") args.maxRadiiDeltaCm = Number(next());
    else if (flag === "--max-dim-delta-m") args.maxDimDeltaM = Number(next());
    else if (flag === "--max-uv-delta") args.maxUvDelta = Number(next());
    else if (flag === "--allow-image-reencode") args.allowImageReencode = true;
    else if (flag === "--allow-sampler-change") args.allowSamplerChange = true;
    else if (flag === "--allow-material-prop-change") args.allowMaterialPropChange = true;
    else if (flag === "-h" || flag === "--help") {
      console.log(`Usage:
  verify_wrestler_glb.mjs --original <orig.glb> --candidate <cand.glb> [options]
  verify_wrestler_glb.mjs --dir <candidate_dir> [--originals-dir <dir>] [options]

Options:
  --json-out <file>            Write full JSON report to file
  --json-only                  Print only JSON to stdout (suppress human summary)
  --max-radii-delta-cm <num>   Max allowed per-joint hit-radius delta in cm (default: 0.001)
  --max-dim-delta-m <num>      Max allowed bind-pose dimension delta in m (default: 1e-5)
  --max-uv-delta <num>         Max allowed UV range drift (default: 1e-4)
  --allow-image-reencode       Do not fail on embedded PNG byte hash mismatch (still checks count)
  --allow-sampler-change       Do not fail if texture sampler filters change
  --allow-material-prop-change Do not fail if material PBR factors (e.g., roughness) change`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${flag}`);
    }
  }
  if (!args.dir && (!args.original || !args.candidate)) {
    throw new Error("Provide either (--original <path> --candidate <path>) or --dir <candidate_dir>");
  }
  if (args.dir && (args.original || args.candidate)) {
    throw new Error("Cannot combine --dir with --original/--candidate");
  }
  return args;
}

// ---------------------------------------------------------------------------
// Low-level glTF 2.0 GLB Parsing & Math
// ---------------------------------------------------------------------------

const COMP_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function parseGlbStrict(buf) {
  const errors = [];
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const view = new DataView(ab);
  if (ab.byteLength < 28) {
    return { valid: false, errors: [`GLB too small (${ab.byteLength} bytes)`] };
  }
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const headerLen = view.getUint32(8, true);
  if (magic !== 0x46546c67) errors.push(`Bad GLB magic 0x${magic.toString(16)}`);
  if (version !== 2) errors.push(`Unsupported GLB version ${version}`);
  if (headerLen !== ab.byteLength) errors.push(`Header length ${headerLen} !== file byteLength ${ab.byteLength}`);

  const jsonLength = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (jsonLength % 4 !== 0) errors.push(`JSON chunk length ${jsonLength} not 4-byte aligned`);
  if (jsonType !== 0x4e4f534a) errors.push(`First chunk is not JSON (0x${jsonType.toString(16)})`);
  const binHeader = 20 + jsonLength;
  if (binHeader + 8 > ab.byteLength) {
    errors.push("Missing BIN chunk header");
    return { valid: false, errors };
  }
  const binLength = view.getUint32(binHeader, true);
  const binType = view.getUint32(binHeader + 4, true);
  if (binLength % 4 !== 0) errors.push(`BIN chunk length ${binLength} not 4-byte aligned`);
  if (binType !== 0x004e4942) errors.push(`Second chunk is not BIN (0x${binType.toString(16)})`);
  if (binHeader + 8 + binLength !== ab.byteLength) {
    errors.push(`Trailing or truncated bytes: 20+${jsonLength}+8+${binLength} !== ${ab.byteLength}`);
  }
  if (errors.length) return { valid: false, errors };

  let doc;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(ab, 20, jsonLength));
    doc = JSON.parse(text);
  } catch (e) {
    return { valid: false, errors: [`Invalid UTF-8/JSON chunk: ${e.message}`] };
  }

  if (doc.asset?.version !== "2.0") errors.push(`asset.version is ${doc.asset?.version}, expected "2.0"`);
  if (!Array.isArray(doc.buffers) || doc.buffers.length !== 1) errors.push(`Expected exactly 1 buffer, got ${doc.buffers?.length}`);
  else {
    const emb = doc.buffers[0];
    if (emb.uri !== undefined) errors.push("Buffer must be embedded (uri must be undefined)");
    if (emb.byteLength > binLength || emb.byteLength < binLength - 3) {
      errors.push(`Buffer byteLength ${emb.byteLength} inconsistent with BIN chunk ${binLength}`);
    }
    for (const [i, bv] of (doc.bufferViews ?? []).entries()) {
      const off = bv.byteOffset ?? 0;
      if (bv.buffer !== 0 || off < 0 || bv.byteLength <= 0 || off + bv.byteLength > emb.byteLength) {
        errors.push(`bufferView[${i}] out of bounds`);
      }
    }
  }

  const bin = new DataView(ab, binHeader + 8, binLength);
  const binBytes = new Uint8Array(ab, binHeader + 8, binLength);
  return { valid: errors.length === 0, errors, ab, doc, bin, binBytes, jsonLength, binLength };
}

function readAccessor(glb, index) {
  const a = glb.doc.accessors?.[index];
  if (!a || a.sparse) throw new Error(`Invalid or sparse accessor ${index}`);
  const v = glb.doc.bufferViews?.[a.bufferView];
  const size = COMP_SIZE[a.componentType];
  const width = TYPE_WIDTH[a.type];
  if (!v || !size || !width) throw new Error(`Unsupported accessor ${index}`);
  const stride = v.byteStride ?? width * size;
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new Array(a.count);
  for (let i = 0; i < a.count; i++) {
    const row = new Array(width);
    for (let j = 0; j < width; j++) {
      const off = start + i * stride + j * size;
      let val;
      if (a.componentType === 5126) val = glb.bin.getFloat32(off, true);
      else if (a.componentType === 5125) val = glb.bin.getUint32(off, true);
      else if (a.componentType === 5123) val = glb.bin.getUint16(off, true);
      else if (a.componentType === 5122) val = glb.bin.getInt16(off, true);
      else if (a.componentType === 5121) val = glb.bin.getUint8(off);
      else val = glb.bin.getInt8(off);
      if (a.normalized && a.componentType !== 5126) {
        val /= a.componentType === 5123 ? 65535 : 255;
      }
      row[j] = val;
    }
    out[i] = width === 1 ? row[0] : row;
  }
  return out;
}

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  const out = new Array(16);
  for (let i = 0; i < 16; i++) {
    const r = i % 4, c = Math.floor(i / 4);
    out[i] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}
function nodeMatrix(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [px, py, pz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    px, py, pz, 1,
  ];
}

function parentMap(nodes) {
  const parents = new Map();
  nodes.forEach((n, i) => {
    for (const c of n.children ?? []) parents.set(c, i);
  });
  return parents;
}

function angleDeg(n1, n2) {
  const l1 = Math.hypot(n1[0], n1[1], n1[2]);
  const l2 = Math.hypot(n2[0], n2[1], n2[2]);
  if (l1 < 1e-12 || l2 < 1e-12) return 0;
  const dot = Math.max(-1, Math.min(1, (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]) / (l1 * l2)));
  return Math.acos(dot) * (180 / Math.PI);
}

function faceNormal(a, b, c) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz);
  return len > 1e-12 ? [nx / len, ny / len, nz / len] : null;
}

function quantKey(v, scale = 1e4) {
  return `${Math.round(v[0] * scale)},${Math.round(v[1] * scale)},${Math.round(v[2] * scale)}`;
}

// ---------------------------------------------------------------------------
// Feature Extractors
// ---------------------------------------------------------------------------

function extractRigMetadata(glb, expectedParents) {
  const { nodes = [], skins = [], scenes = [], scene = 0 } = glb.doc;
  const parents = parentMap(nodes);
  const roots = scenes[scene]?.nodes ?? [];
  const rootNames = roots.map(idx => nodes[idx]?.name ?? null);
  const rootNode = nodes[roots[0]];
  const skin = skins[0];
  const skinJointNames = skin ? skin.joints.map(idx => nodes[idx]?.name ?? null) : [];
  const nameToNodeIdx = new Map(skin ? skin.joints.map(idx => [nodes[idx]?.name, idx]) : []);
  const orderedJointNodes = MODEL_BONE_NAMES.map(name => nameToNodeIdx.get(name));
  const all19Present = Boolean(skin && skin.joints.length === 19 && orderedJointNodes.every(i => i !== undefined));
  const actualParents = all19Present
    ? orderedJointNodes.map(idx => orderedJointNodes.indexOf(parents.get(idx) ?? -1))
    : null;
  const hierarchyMatches = Boolean(all19Present && actualParents.every((p, i) => p === expectedParents[i]));
  const pelvisParentIsRoot0 = Boolean(all19Present && parents.get(orderedJointNodes[0]) === roots[0]);

  const boneRestByName = new Map();
  if (skin) {
    for (const jIdx of skin.joints) {
      const n = nodes[jIdx];
      boneRestByName.set(n.name, {
        translation: n.translation ?? [0, 0, 0],
        rotation: n.rotation ?? [0, 0, 0, 1],
        scale: n.scale ?? [1, 1, 1],
        hasMatrix: n.matrix !== undefined,
      });
    }
  }

  const ibm = skin?.inverseBindMatrices !== undefined ? readAccessor(glb, skin.inverseBindMatrices) : null;
  let ibmBytes = null;
  if (skin?.inverseBindMatrices !== undefined) {
    const acc = glb.doc.accessors[skin.inverseBindMatrices];
    const bv = glb.doc.bufferViews[acc.bufferView];
    const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    ibmBytes = glb.binBytes.subarray(start, start + acc.count * 64);
  }

  return {
    skinCount: skins.length,
    rootIndices: roots,
    rootNames,
    rootNode: rootNode ? {
      name: rootNode.name ?? null,
      translation: rootNode.translation ?? [0, 0, 0],
      rotation: rootNode.rotation ?? [0, 0, 0, 1],
      scale: rootNode.scale ?? [1, 1, 1],
      hasMatrix: rootNode.matrix !== undefined,
    } : null,
    skinJointNames,
    all19Present,
    hierarchyMatches,
    pelvisParentIsRoot0,
    boneRestByName,
    ibm,
    ibmBytes,
    parents,
  };
}

function measureBindPoseAndRigidity(glb, parents) {
  const { nodes = [], skins = [], meshes = [] } = glb.doc;
  const worlds = new Map();
  function world(idx) {
    if (worlds.has(idx)) return worlds.get(idx);
    const p = parents.get(idx);
    const m = p === undefined ? nodeMatrix(nodes[idx]) : multiply(world(p), nodeMatrix(nodes[idx]));
    worlds.set(idx, m);
    return m;
  }

  const skinnedNodes = nodes.filter(n => n.mesh !== undefined);
  const skin = skins[0];
  const invBinds = skin?.inverseBindMatrices !== undefined
    ? readAccessor(glb, skin.inverseBindMatrices)
    : (skin?.joints ?? []).map(() => identity());
  const skinMatrices = (skin?.joints ?? []).map((jIdx, i) => multiply(world(jIdx), invBinds[i]));

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let totalVerts = 0;
  let nonRigidVertices = 0;
  let firstNonRigid = null;

  for (const node of skinnedNodes) {
    if (node.skin === undefined) continue;
    const mesh = meshes[node.mesh];
    for (const [pIdx, prim] of mesh.primitives.entries()) {
      const pos = readAccessor(glb, prim.attributes.POSITION);
      const jts = readAccessor(glb, prim.attributes.JOINTS_0);
      const wts = readAccessor(glb, prim.attributes.WEIGHTS_0);
      for (let i = 0; i < pos.length; i++) {
        const w = wts[i];
        const nz = [];
        for (let k = 0; k < 4; k++) if (w[k] > 0) nz.push(k);
        const isRigid = !w.some(v => v < 0) && nz.length === 1 && Math.abs(w[nz[0]] - 1) <= 1e-6;
        if (!isRigid) {
          nonRigidVertices++;
          if (!firstNonRigid) firstNonRigid = { primitive: pIdx, vertex: i, weights: w };
        }
        const [x, y, z] = pos[i];
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < 4; k++) {
          if (w[k] === 0) continue;
          const m = skinMatrices[jts[i][k]];
          sx += w[k] * (m[0] * x + m[4] * y + m[8] * z + m[12]);
          sy += w[k] * (m[1] * x + m[5] * y + m[9] * z + m[13]);
          sz += w[k] * (m[2] * x + m[6] * y + m[10] * z + m[14]);
        }
        if (sx < min[0]) min[0] = sx;
        if (sx > max[0]) max[0] = sx;
        if (sy < min[1]) min[1] = sy;
        if (sy > max[1]) max[1] = sy;
        if (sz < min[2]) min[2] = sz;
        if (sz > max[2]) max[2] = sz;
        totalVerts++;
      }
    }
  }

  return {
    skinnedNodeCount: skinnedNodes.length,
    rigid: nonRigidVertices === 0 && totalVerts > 0,
    nonRigidVertices,
    firstNonRigid,
    skinnedVertices: totalVerts,
    dimensions: {
      minY: min[1],
      maxY: max[1],
      height: max[1] - min[1],
      xSpan: max[0] - min[0],
      zSpan: max[2] - min[2],
    },
  };
}

function analyzeGeometryAndNormals(glb) {
  const meshes = glb.doc.meshes ?? [];
  let primitiveCount = 0;
  let vertexCount = 0;
  let triangleCount = 0;
  let degenerateTriangles = 0;
  let normalMissingPrims = 0;
  let normalMinLen = Infinity;
  let normalMaxLen = 0;
  let nonUnitNormals = 0;
  let badNormals = 0;
  let flatTriangles = 0;
  let smoothTriangles = 0;
  let uvMinU = Infinity, uvMaxU = -Infinity, uvMinV = Infinity, uvMaxV = -Infinity;
  let uvFinite = true;
  const primHasUv = [];

  const globalPosMap = new Map();
  const edgeMap = new Map();
  let withinPrimSharedPosClusters = 0;
  let withinPrimIdenticalNormals = 0;
  let withinPrimDivergentNormals = 0;

  for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
    for (let pIdx = 0; pIdx < meshes[mIdx].primitives.length; pIdx++) {
      const prim = meshes[mIdx].primitives[pIdx];
      primitiveCount++;
      const pos = readAccessor(glb, prim.attributes.POSITION);
      const norm = prim.attributes.NORMAL !== undefined ? readAccessor(glb, prim.attributes.NORMAL) : null;
      const uv = prim.attributes.TEXCOORD_0 !== undefined ? readAccessor(glb, prim.attributes.TEXCOORD_0) : null;
      const idx = prim.indices !== undefined ? readAccessor(glb, prim.indices) : null;
      primHasUv.push(Boolean(uv));
      if (!norm) normalMissingPrims++;

      vertexCount += pos.length;
      const triIndices = idx ?? Array.from({ length: pos.length }, (_, i) => i);
      const triCount = Math.floor(triIndices.length / 3);
      triangleCount += triCount;

      if (norm) {
        for (const n of norm) {
          if (!n.every(Number.isFinite)) { badNormals++; continue; }
          const len = Math.hypot(n[0], n[1], n[2]);
          if (len < 1e-6) { badNormals++; continue; }
          if (len < normalMinLen) normalMinLen = len;
          if (len > normalMaxLen) normalMaxLen = len;
          if (Math.abs(len - 1) > 1e-3) nonUnitNormals++;
        }
      }
      if (uv) {
        for (const t of uv) {
          if (!t.every(Number.isFinite)) { uvFinite = false; continue; }
          if (t[0] < uvMinU) uvMinU = t[0];
          if (t[0] > uvMaxU) uvMaxU = t[0];
          if (t[1] < uvMinV) uvMinV = t[1];
          if (t[1] > uvMaxV) uvMaxV = t[1];
        }
      }

      for (let t = 0; t < triCount; t++) {
        const i0 = triIndices[t * 3], i1 = triIndices[t * 3 + 1], i2 = triIndices[t * 3 + 2];
        const fn = faceNormal(pos[i0], pos[i1], pos[i2]);
        if (!fn) { degenerateTriangles++; continue; }
        if (norm) {
          const dMax = Math.max(angleDeg(norm[i0], norm[i1]), angleDeg(norm[i1], norm[i2]), angleDeg(norm[i0], norm[i2]));
          if (dMax < 1.0) flatTriangles++;
          else smoothTriangles++;

          const ids = [i0, i1, i2];
          const keys = ids.map(i => quantKey(pos[i]));
          for (let e = 0; e < 3; e++) {
            const a = keys[e], b = keys[(e + 1) % 3];
            const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
            if (!edgeMap.has(ek)) edgeMap.set(ek, []);
            edgeMap.get(ek).push({ fn, a, b, na: norm[ids[e]], nb: norm[ids[(e + 1) % 3]] });
          }
        }
      }

      const primPosMap = new Map();
      for (let i = 0; i < pos.length; i++) {
        const key = quantKey(pos[i]);
        const n = norm ? norm[i] : null;
        if (!primPosMap.has(key)) primPosMap.set(key, []);
        primPosMap.get(key).push(n);
        if (!globalPosMap.has(key)) globalPosMap.set(key, []);
        globalPosMap.get(key).push(n);
      }
      for (const cluster of primPosMap.values()) {
        if (cluster.length <= 1) continue;
        withinPrimSharedPosClusters++;
        if (!norm) continue;
        let maxAng = 0;
        for (let a = 0; a < cluster.length; a++) {
          for (let b = a + 1; b < cluster.length; b++) {
            const ang = angleDeg(cluster[a], cluster[b]);
            if (ang > maxAng) maxAng = ang;
          }
        }
        if (maxAng > 1.0) withinPrimDivergentNormals++;
        else withinPrimIdenticalNormals++;
      }
    }
  }

  let globalSharedPosClusters = 0, globalIdenticalNormals = 0, globalDivergentNormals = 0;
  for (const cluster of globalPosMap.values()) {
    if (cluster.length <= 1) continue;
    globalSharedPosClusters++;
    let maxAng = 0;
    for (let a = 0; a < cluster.length; a++) {
      for (let b = a + 1; b < cluster.length; b++) {
        if (cluster[a] && cluster[b]) {
          const ang = angleDeg(cluster[a], cluster[b]);
          if (ang > maxAng) maxAng = ang;
        }
      }
    }
    if (maxAng > 1.0) globalDivergentNormals++;
    else globalIdenticalNormals++;
  }

  let interiorEdges = 0, sharpEdges45 = 0, sharpEdges45HardSplit = 0, sharpEdges60 = 0, sharpEdges60HardSplit = 0;
  for (const tris of edgeMap.values()) {
    if (tris.length !== 2) continue;
    interiorEdges++;
    const [t1, t2] = tris;
    const dih = angleDeg(t1.fn, t2.fn);
    const n1a = t1.na;
    const n2a = t1.a === t2.a ? t2.na : t2.nb;
    const hardSplit = angleDeg(n1a, n2a) > 1.0;
    if (dih >= 45) { sharpEdges45++; if (hardSplit) sharpEdges45HardSplit++; }
    if (dih >= 60) { sharpEdges60++; if (hardSplit) sharpEdges60HardSplit++; }
  }

  return {
    meshCount: meshes.length,
    primitiveCount,
    vertexCount,
    triangleCount,
    degenerateTriangles,
    uniquePositionCountGlobal: globalPosMap.size,
    normals: {
      presentOnAllPrimitives: normalMissingPrims === 0,
      minLength: Number.isFinite(normalMinLen) ? normalMinLen : null,
      maxLength: normalMaxLen,
      nonUnitCount: nonUnitNormals,
      nanOrZeroCount: badNormals,
      flatTriangles,
      smoothTriangles,
      smoothTrianglePct: Number((100 * smoothTriangles / Math.max(1, flatTriangles + smoothTriangles)).toFixed(2)),
      withinPrimSharedPosClusters,
      withinPrimIdenticalNormals,
      withinPrimDivergentNormals,
      globalSharedPosClusters,
      globalIdenticalNormals,
      globalDivergentNormals,
      interiorEdges,
      sharpEdges45,
      sharpEdges45HardSplit,
      sharpEdges60,
      sharpEdges60HardSplit,
    },
    uvs: {
      finite: uvFinite,
      primHasUv,
      minU: uvMinU,
      maxU: uvMaxU,
      minV: uvMinV,
      maxV: uvMaxV,
    },
  };
}

function extractImageFingerprints(glb) {
  return (glb.doc.images ?? []).map((img, i) => {
    if (img.bufferView === undefined) return { index: i, mimeType: img.mimeType ?? null, byteLength: 0, sha256: null };
    const bv = glb.doc.bufferViews[img.bufferView];
    const slice = glb.binBytes.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    return {
      index: i,
      mimeType: img.mimeType ?? null,
      byteLength: bv.byteLength,
      sha256: createHash("sha256").update(slice).digest("hex"),
    };
  });
}

function extractAnimationSummary(glb) {
  const anims = glb.doc.animations ?? [];
  return {
    count: anims.length,
    names: anims.map(a => a.name ?? null),
    perAnim: anims.map(a => ({
      name: a.name ?? null,
      channels: (a.channels ?? []).length,
      samplers: (a.samplers ?? []).length,
    })),
    totalChannels: anims.reduce((s, a) => s + (a.channels ?? []).length, 0),
    totalSamplers: anims.reduce((s, a) => s + (a.samplers ?? []).length, 0),
  };
}

// ---------------------------------------------------------------------------
// Real Babylon.js 9.30 NullEngine Verification
// ---------------------------------------------------------------------------

async function verifyBabylonRuntime(candBuf, runtime, standingClip) {
  const engine = new NullEngine({
    renderWidth: 640, renderHeight: 480, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 4,
  });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  new FreeCamera("verify-cam", new Vector3(0, 2, 5), scene);

  let container = null;
  let rig = null;
  try {
    container = await runtime.loadCharacterContainer(scene, new Uint8Array(candBuf), false);
    const loadedMaterials = container.materials.length;
    const loadedTextures = container.textures.length;
    const residualAnimGroups = container.animationGroups.length;
    const pbrMats = container.materials.filter(m => m instanceof PBRMaterial);
    const loadedRoughnessValues = [...new Set(pbrMats.map(m => Number((m.roughness ?? 1).toFixed(4))))].sort((a, b) => a - b);
    const loadedMetallicValues = [...new Set(pbrMats.map(m => Number((m.metallic ?? 0).toFixed(4))))].sort((a, b) => a - b);
    const loadedSamplingModes = [...new Set(pbrMats.map(m => m.albedoTexture?.samplingMode).filter(v => v !== undefined))].sort((a, b) => a - b);

    rig = runtime.CombatCharacterRig.instantiate(container, 0);
    const skeleton = rig.meshes[0]?.skeleton ?? null;
    const allMeshesShareSkeleton = Boolean(skeleton && rig.meshes.every(m => m.skeleton === skeleton));

    const body = new runtime.Body({ position: { x: 0, y: 90, z: 0 }, yaw: 35, speed: 2, movementStyle: 0 });
    body.animation = new runtime.AnimationPlayer(standingClip, true, true);

    const sampleFrames = [0, 10, 20];
    let maxJointErrorM = 0;
    let totalSampledVertices = 0;
    let nonFiniteVertices = 0;
    const worldMin = [Infinity, Infinity, Infinity];
    const worldMax = [-Infinity, -Infinity, -Infinity];

    for (const frame of sampleFrames) {
      body.animation.elapsed = frame;
      body.commitPose(frame === 0);
      const applied = rig.applyPose(body, 1, frame);
      if (!applied) throw new Error(`applyPose returned false on standing clip 11737 frame ${frame}`);

      for (const [jIdx, node] of rig.joints.entries()) {
        node.computeWorldMatrix(true);
        const pos = node.getAbsolutePosition();
        const expected = body.pose[jIdx];
        const err = Math.hypot(pos.x - expected.x / 100, pos.y - expected.y / 100, pos.z - expected.z / 100);
        if (err > maxJointErrorM) maxJointErrorM = err;
      }

      skeleton.prepare(true);
      let frameVerts = 0;
      const tmp = new Vector3();
      for (const mesh of rig.meshes) {
        mesh.computeWorldMatrix(true);
        const data = mesh.getPositionData(true, true);
        if (!data || !data.length) throw new Error(`Missing CPU-skinned vertex data on ${mesh.name}`);
        const world = mesh.getWorldMatrix();
        for (let i = 0; i < data.length; i += 3) {
          Vector3.TransformCoordinatesFromFloatsToRef(data[i], data[i + 1], data[i + 2], world, tmp);
          if (!Number.isFinite(tmp.x) || !Number.isFinite(tmp.y) || !Number.isFinite(tmp.z)) {
            nonFiniteVertices++;
          } else if (frame === 0) {
            if (tmp.x < worldMin[0]) worldMin[0] = tmp.x;
            if (tmp.x > worldMax[0]) worldMax[0] = tmp.x;
            if (tmp.y < worldMin[1]) worldMin[1] = tmp.y;
            if (tmp.y > worldMax[1]) worldMax[1] = tmp.y;
            if (tmp.z < worldMin[2]) worldMin[2] = tmp.z;
            if (tmp.z > worldMax[2]) worldMax[2] = tmp.z;
          }
          frameVerts++;
        }
      }
      if (frame === 0) totalSampledVertices = frameVerts;
    }

    const passed =
      residualAnimGroups === 0 &&
      rig.animationGroupCount === 0 &&
      rig.joints.length === 19 &&
      rig.meshes.length > 0 &&
      allMeshesShareSkeleton &&
      maxJointErrorM <= 0.001 &&
      nonFiniteVertices === 0 &&
      totalSampledVertices > 0;

    return {
      pass: passed,
      error: null,
      loadedMaterials,
      loadedTextures,
      loadedRoughnessValues,
      loadedMetallicValues,
      loadedSamplingModes,
      instantiatedPrimitiveMeshes: rig.meshes.length,
      jointCount: rig.joints.length,
      residualAnimationGroups: residualAnimGroups,
      rigAnimationGroupCount: rig.animationGroupCount,
      allMeshesShareSkeleton,
      poseClipFile: standingClip.file,
      sampledFrames: sampleFrames,
      maxJointErrorM: Number(maxJointErrorM.toExponential(3)),
      transformedVertexCountPerFrame: totalSampledVertices,
      nonFiniteVertices,
      posedFrame0BoundsMetres: {
        min: worldMin.map(v => Number(v.toFixed(4))),
        max: worldMax.map(v => Number(v.toFixed(4))),
        height: Number((worldMax[1] - worldMin[1]).toFixed(4)),
      },
    };
  } catch (err) {
    return {
      pass: false,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    rig?.dispose();
    container?.dispose();
    scene.dispose();
    engine.dispose();
  }
}

// ---------------------------------------------------------------------------
// Pair Verification
// ---------------------------------------------------------------------------

async function verifyPair(origPath, candPath, options, runtime, standingClip) {
  const [origRaw, candRaw] = await Promise.all([readFile(origPath), readFile(candPath)]);
  const origGlb = parseGlbStrict(origRaw);
  const candGlb = parseGlbStrict(candRaw);

  const checks = {};
  const failures = [];
  const warnings = [];
  const record = (name, pass, details, failureMsg) => {
    checks[name] = { pass, ...details };
    if (!pass) failures.push(failureMsg ?? `${name} failed`);
  };

  // 1. glTF 2.0 Binary Validity & Byte-Size Delta
  const deltaBytes = candRaw.byteLength - origRaw.byteLength;
  const deltaPct = Number((100 * deltaBytes / Math.max(1, origRaw.byteLength)).toFixed(3));
  record("1_glb_binary_validity", origGlb.valid && candGlb.valid, {
    originalValid: origGlb.valid,
    candidateValid: candGlb.valid,
    candidateErrors: candGlb.errors,
    originalBytes: origRaw.byteLength,
    candidateBytes: candRaw.byteLength,
    deltaBytes,
    deltaPct,
    candidateGenerator: candGlb.doc?.asset?.generator ?? null,
  }, `GLB binary invalid: ${candGlb.errors.join("; ")}`);

  if (!origGlb.valid || !candGlb.valid) {
    return {
      original: origPath,
      candidate: candPath,
      pass: false,
      failures,
      warnings,
      checks,
    };
  }

  // 2. Root Nodes, TRS, 19-Bone Order, Hierarchy, Rest Poses & Inverse Binds
  const origRig = extractRigMetadata(origGlb, runtime.jointParents);
  const candRig = extractRigMetadata(candGlb, runtime.jointParents);

  const rootNamesMatch = JSON.stringify(origRig.rootNames) === JSON.stringify(candRig.rootNames);
  const rootTransOk = candRig.rootNode && candRig.rootNode.translation.every(v => Math.abs(v) <= 1e-9);
  const rootScaleOk = candRig.rootNode && candRig.rootNode.scale.every(v => Math.abs(v - CANONICAL_ROOT_SCALE) <= 1e-9);
  const rootRot = candRig.rootNode?.rotation ?? [0, 0, 0, 1];
  const rootRotOk =
    Math.abs(rootRot[0]) <= 1e-6 &&
    Math.abs(Math.abs(rootRot[1]) - 1) <= 1e-6 &&
    Math.abs(rootRot[2]) <= 1e-6 &&
    Math.abs(rootRot[3]) <= 1e-6;
  const boneOrderMatch = JSON.stringify(origRig.skinJointNames) === JSON.stringify(candRig.skinJointNames);

  let maxRestTransDelta = 0, maxRestRotDelta = 0, maxRestScaleDelta = 0;
  for (const name of MODEL_BONE_NAMES) {
    const o = origRig.boneRestByName.get(name);
    const c = candRig.boneRestByName.get(name);
    if (!o || !c) { maxRestTransDelta = Infinity; continue; }
    for (let k = 0; k < 3; k++) {
      maxRestTransDelta = Math.max(maxRestTransDelta, Math.abs(o.translation[k] - c.translation[k]));
      maxRestScaleDelta = Math.max(maxRestScaleDelta, Math.abs(o.scale[k] - c.scale[k]));
    }
    // Sign-invariant quaternion diff
    const dot = o.rotation[0] * c.rotation[0] + o.rotation[1] * c.rotation[1] + o.rotation[2] * c.rotation[2] + o.rotation[3] * c.rotation[3];
    const sign = dot < 0 ? -1 : 1;
    for (let k = 0; k < 4; k++) {
      maxRestRotDelta = Math.max(maxRestRotDelta, Math.abs(o.rotation[k] - sign * c.rotation[k]));
    }
  }

  let maxIbmDelta = 0;
  let ibmByteExact = false;
  if (origRig.ibm && candRig.ibm && origRig.ibm.length === candRig.ibm.length) {
    for (let j = 0; j < origRig.ibm.length; j++) {
      for (let k = 0; k < 16; k++) {
        maxIbmDelta = Math.max(maxIbmDelta, Math.abs(origRig.ibm[j][k] - candRig.ibm[j][k]));
      }
    }
    ibmByteExact = Boolean(
      origRig.ibmBytes && candRig.ibmBytes &&
      origRig.ibmBytes.length === candRig.ibmBytes.length &&
      origRig.ibmBytes.every((b, i) => b === candRig.ibmBytes[i]),
    );
  } else {
    maxIbmDelta = Infinity;
  }

  const rigPass =
    candRig.skinCount === 1 &&
    rootNamesMatch &&
    !candRig.rootNode?.hasMatrix &&
    rootTransOk &&
    rootScaleOk &&
    rootRotOk &&
    candRig.all19Present &&
    candRig.hierarchyMatches &&
    candRig.pelvisParentIsRoot0 &&
    boneOrderMatch &&
    maxRestTransDelta <= 1e-5 &&
    maxRestRotDelta <= 1e-5 &&
    maxRestScaleDelta <= 1e-6 &&
    maxIbmDelta <= 1e-5;

  record("2_rig_roots_bones_ibm", rigPass, {
    rootNames: candRig.rootNames,
    expectedRootNames: origRig.rootNames,
    rootNamesMatch,
    rootScale: candRig.rootNode?.scale ?? null,
    rootScaleOk,
    rootRotation: rootRot,
    rootRotOk,
    skinCount: candRig.skinCount,
    all19BonesPresent: candRig.all19Present,
    hierarchyMatchesCatalog: candRig.hierarchyMatches,
    pelvisParentIsRoot0: candRig.pelvisParentIsRoot0,
    boneOrderMatchesOriginal: boneOrderMatch,
    maxRestTransDelta: Number(maxRestTransDelta.toExponential(3)),
    maxRestRotDelta: Number(maxRestRotDelta.toExponential(3)),
    maxRestScaleDelta: Number(maxRestScaleDelta.toExponential(3)),
    maxIbmDelta: Number(maxIbmDelta.toExponential(3)),
    ibmByteExact,
  }, "Root hierarchy, 19-bone order, rest pose, or inverse-bind matrices drifted from contract");

  // 3. 119 Embedded Animations Preserved
  const origAnim = extractAnimationSummary(origGlb);
  const candAnim = extractAnimationSummary(candGlb);
  const animNamesMatch = JSON.stringify(origAnim.names) === JSON.stringify(candAnim.names);
  const animCountsMatch =
    candAnim.count === EXPECTED_ANIMATION_COUNT &&
    candAnim.count === origAnim.count &&
    candAnim.totalChannels === origAnim.totalChannels &&
    candAnim.totalSamplers === origAnim.totalSamplers;
  const perAnimMismatch = [];
  if (origAnim.count === candAnim.count) {
    for (let i = 0; i < origAnim.count; i++) {
      const o = origAnim.perAnim[i], c = candAnim.perAnim[i];
      if (o.name !== c.name || o.channels !== c.channels || o.samplers !== c.samplers) {
        perAnimMismatch.push({ index: i, original: o, candidate: c });
      }
    }
  }
  const animPass = animCountsMatch && animNamesMatch && perAnimMismatch.length === 0;
  record("3_animations_119", animPass, {
    originalCount: origAnim.count,
    candidateCount: candAnim.count,
    namesExactMatch: animNamesMatch,
    originalTotalChannels: origAnim.totalChannels,
    candidateTotalChannels: candAnim.totalChannels,
    originalTotalSamplers: origAnim.totalSamplers,
    candidateTotalSamplers: candAnim.totalSamplers,
    perAnimMismatchCount: perAnimMismatch.length,
    firstMismatches: perAnimMismatch.slice(0, 5),
  }, `Animation mismatch: count=${candAnim.count} (expected ${EXPECTED_ANIMATION_COUNT}), mismatches=${perAnimMismatch.length}`);

  // 4. Materials, Textures & Embedded Image Byte Parity
  const origMats = origGlb.doc.materials ?? [];
  const candMats = candGlb.doc.materials ?? [];
  const origTexs = origGlb.doc.textures ?? [];
  const candTexs = candGlb.doc.textures ?? [];
  const origImgs = extractImageFingerprints(origGlb);
  const candImgs = extractImageFingerprints(candGlb);
  const origImgBytes = origImgs.reduce((s, x) => s + x.byteLength, 0);
  const candImgBytes = candImgs.reduce((s, x) => s + x.byteLength, 0);
  const imageByteMismatches = [];
  if (origImgs.length === candImgs.length) {
    for (let i = 0; i < origImgs.length; i++) {
      if (origImgs[i].sha256 !== candImgs[i].sha256 || origImgs[i].byteLength !== candImgs[i].byteLength) {
        imageByteMismatches.push({
          index: i,
          origBytes: origImgs[i].byteLength,
          candBytes: candImgs[i].byteLength,
        });
      }
    }
  }
  const materialPropDiffs = [];
  const criticalMaterialDiffs = [];
  if (origMats.length === candMats.length) {
    for (let i = 0; i < origMats.length; i++) {
      const o = origMats[i], c = candMats[i];
      const oAlpha = o.alphaMode ?? "OPAQUE", cAlpha = c.alphaMode ?? "OPAQUE";
      const oDs = Boolean(o.doubleSided), cDs = Boolean(c.doubleSided);
      const oMet = o.pbrMetallicRoughness?.metallicFactor ?? 1;
      const cMet = c.pbrMetallicRoughness?.metallicFactor ?? 1;
      const oRgh = o.pbrMetallicRoughness?.roughnessFactor ?? 1;
      const cRgh = c.pbrMetallicRoughness?.roughnessFactor ?? 1;
      if (oAlpha !== cAlpha || oDs !== cDs) {
        criticalMaterialDiffs.push({ index: i, name: c.name, oAlpha, cAlpha, oDs, cDs });
      }
      if (Math.abs(oMet - cMet) > 1e-6 || Math.abs(oRgh - cRgh) > 1e-6) {
        materialPropDiffs.push({ index: i, name: c.name, oMet, cMet, oRgh, cRgh });
      }
    }
  }
  const samplersMatch = JSON.stringify(origGlb.doc.samplers ?? []) === JSON.stringify(candGlb.doc.samplers ?? []);
  if (!samplersMatch && options.allowSamplerChange) {
    warnings.push("Texture samplers changed (allowed via --allow-sampler-change)");
  }
  if (materialPropDiffs.length && options.allowMaterialPropChange) {
    warnings.push(`${materialPropDiffs.length} material PBR factor(s) changed (allowed via --allow-material-prop-change)`);
  }
  const matCountMatch = origMats.length === candMats.length;
  const texCountMatch = origTexs.length === candTexs.length;
  const imgCountMatch = origImgs.length === candImgs.length;
  const imgBytesOk = imgCountMatch && (options.allowImageReencode || imageByteMismatches.length === 0);
  const samplersOk = options.allowSamplerChange || samplersMatch;
  const matPropsOk = criticalMaterialDiffs.length === 0 && (options.allowMaterialPropChange || materialPropDiffs.length === 0);
  const matTexPass = matCountMatch && texCountMatch && imgBytesOk && samplersOk && matPropsOk;
  record("4_materials_textures_images", matTexPass, {
    originalMaterialCount: origMats.length,
    candidateMaterialCount: candMats.length,
    originalTextureCount: origTexs.length,
    candidateTextureCount: candTexs.length,
    originalImageCount: origImgs.length,
    candidateImageCount: candImgs.length,
    originalImageBytes: origImgBytes,
    candidateImageBytes: candImgBytes,
    imageByteDelta: candImgBytes - origImgBytes,
    imageByteParityExact: imgCountMatch && imageByteMismatches.length === 0,
    imageByteMismatchCount: imageByteMismatches.length,
    samplersExactMatch: samplersMatch,
    candidateSamplers: candGlb.doc.samplers ?? [],
    criticalMaterialDiffCount: criticalMaterialDiffs.length,
    pbrFactorDiffCount: materialPropDiffs.length,
    pbrFactorDiffsSample: materialPropDiffs.slice(0, 5),
  }, `Material/texture/image contract failed (mats ${candMats.length}/${origMats.length}, texs ${candTexs.length}/${origTexs.length}, imgMismatches=${imageByteMismatches.length}, samplersMatch=${samplersMatch}, criticalMatDiffs=${criticalMaterialDiffs.length}, pbrDiffs=${materialPropDiffs.length})`);

  // 5. 100% Rigid Skin Weights + Real numericHitRadii Call
  const origBind = measureBindPoseAndRigidity(origGlb, origRig.parents);
  const candBind = measureBindPoseAndRigidity(candGlb, candRig.parents);
  let origRadii = null, candRadii = null, radiiError = null;
  try {
    origRadii = runtime.numericHitRadii(origGlb.ab, { rootScale: runtime.COMBAT_MODEL_ROOT_SCALE });
  } catch (e) {
    radiiError = `Original numericHitRadii failed: ${e.message}`;
  }
  try {
    candRadii = runtime.numericHitRadii(candGlb.ab, { rootScale: runtime.COMBAT_MODEL_ROOT_SCALE });
  } catch (e) {
    radiiError = e instanceof Error ? e.message : String(e);
  }
  const rigidPass = candBind.rigid && candBind.skinnedNodeCount === 1 && !radiiError && candRadii !== null;
  record("5_rigid_skin_weights", rigidPass, {
    skinnedNodeCount: candBind.skinnedNodeCount,
    rigid: candBind.rigid,
    nonRigidVertices: candBind.nonRigidVertices,
    firstNonRigid: candBind.firstNonRigid,
    numericHitRadiiSucceeded: Boolean(candRadii && !radiiError),
    numericHitRadiiError: radiiError,
  }, `Rigid skinning check failed: ${radiiError ?? `${candBind.nonRigidVertices} non-rigid vertices`}`);

  // 6. Per-Joint Hit Radii Delta & Bind-Pose Dimension Delta
  let maxAbsRadiiDeltaCm = Infinity;
  let maxRelRadiiDeltaPct = Infinity;
  let worstRadiiJoint = null;
  const perJointDeltas = [];
  if (origRadii && candRadii) {
    maxAbsRadiiDeltaCm = 0;
    maxRelRadiiDeltaPct = 0;
    for (let j = 0; j < origRadii.length; j++) {
      const o = origRadii[j], c = candRadii[j];
      const absD = Math.abs(c - o);
      const relPct = o > 0 ? (100 * absD / o) : (c === 0 ? 0 : 100);
      if (absD > maxAbsRadiiDeltaCm) {
        maxAbsRadiiDeltaCm = absD;
        worstRadiiJoint = MODEL_BONE_NAMES[j];
      }
      if (relPct > maxRelRadiiDeltaPct) maxRelRadiiDeltaPct = relPct;
      perJointDeltas.push({
        joint: j,
        bone: MODEL_BONE_NAMES[j],
        originalCm: Number(o.toFixed(6)),
        candidateCm: Number(c.toFixed(6)),
        deltaCm: Number((c - o).toFixed(6)),
        relDeltaPct: Number(relPct.toFixed(4)),
      });
    }
  }
  const dimKeys = ["minY", "maxY", "height", "xSpan", "zSpan"];
  const dimDeltas = {};
  let maxAbsDimDeltaM = 0;
  for (const k of dimKeys) {
    const d = candBind.dimensions[k] - origBind.dimensions[k];
    dimDeltas[k] = {
      originalM: Number(origBind.dimensions[k].toFixed(9)),
      candidateM: Number(candBind.dimensions[k].toFixed(9)),
      deltaM: Number(d.toFixed(9)),
    };
    maxAbsDimDeltaM = Math.max(maxAbsDimDeltaM, Math.abs(d));
  }
  const boundsPass =
    maxAbsRadiiDeltaCm <= options.maxRadiiDeltaCm &&
    maxAbsDimDeltaM <= options.maxDimDeltaM;
  record("6_hit_radii_and_bind_bounds", boundsPass, {
    maxAllowedRadiiDeltaCm: options.maxRadiiDeltaCm,
    maxAbsRadiiDeltaCm: Number.isFinite(maxAbsRadiiDeltaCm) ? Number(maxAbsRadiiDeltaCm.toFixed(6)) : null,
    maxRelRadiiDeltaPct: Number.isFinite(maxRelRadiiDeltaPct) ? Number(maxRelRadiiDeltaPct.toFixed(4)) : null,
    worstRadiiJoint,
    maxAllowedDimDeltaM: options.maxDimDeltaM,
    maxAbsDimDeltaM: Number(maxAbsDimDeltaM.toFixed(9)),
    bindPoseDimensions: dimDeltas,
    perJointHitRadii: perJointDeltas,
  }, `Hit radii or bind bounds exceeded tolerance (maxRadiiDelta=${maxAbsRadiiDeltaCm.toFixed(4)}cm, maxDimDelta=${maxAbsDimDeltaM.toFixed(6)}m)`);

  // 7. Geometry, Normal Quality & UV Integrity
  const origGeom = analyzeGeometryAndNormals(origGlb);
  const candGeom = analyzeGeometryAndNormals(candGlb);
  const vertDeltaPct = Number((100 * (candGeom.vertexCount - origGeom.vertexCount) / Math.max(1, origGeom.vertexCount)).toFixed(2));
  const triDeltaPct = Number((100 * (candGeom.triangleCount - origGeom.triangleCount) / Math.max(1, origGeom.triangleCount)).toFixed(2));
  const primCountMatch = origGeom.primitiveCount === candGeom.primitiveCount;
  const uvPresenceMatch = JSON.stringify(origGeom.uvs.primHasUv) === JSON.stringify(candGeom.uvs.primHasUv);
  const uvMinUDiff = Math.abs(candGeom.uvs.minU - origGeom.uvs.minU);
  const uvMaxUDiff = Math.abs(candGeom.uvs.maxU - origGeom.uvs.maxU);
  const uvMinVDiff = Math.abs(candGeom.uvs.minV - origGeom.uvs.minV);
  const uvMaxVDiff = Math.abs(candGeom.uvs.maxV - origGeom.uvs.maxV);
  const maxUvDrift = Math.max(uvMinUDiff, uvMaxUDiff, uvMinVDiff, uvMaxVDiff);

  const normalsValid =
    candGeom.normals.presentOnAllPrimitives &&
    candGeom.normals.nanOrZeroCount === 0 &&
    candGeom.normals.nonUnitCount === 0;
  const uvsValid = candGeom.uvs.finite && uvPresenceMatch && maxUvDrift <= options.maxUvDelta;
  const geomPass = candGeom.meshCount === 1 && primCountMatch && normalsValid && uvsValid;
  record("7_geometry_normals_uvs", geomPass, {
    meshCount: candGeom.meshCount,
    originalPrimitiveCount: origGeom.primitiveCount,
    candidatePrimitiveCount: candGeom.primitiveCount,
    primitiveCountMatches: primCountMatch,
    originalVertexCount: origGeom.vertexCount,
    candidateVertexCount: candGeom.vertexCount,
    vertexDeltaPct: vertDeltaPct,
    originalTriangleCount: origGeom.triangleCount,
    candidateTriangleCount: candGeom.triangleCount,
    triangleDeltaPct: triDeltaPct,
    degenerateTriangles: candGeom.degenerateTriangles,
    originalUniquePositions: origGeom.uniquePositionCountGlobal,
    candidateUniquePositions: candGeom.uniquePositionCountGlobal,
    normals: {
      valid: normalsValid,
      original: origGeom.normals,
      candidate: candGeom.normals,
    },
    uvs: {
      valid: uvsValid,
      finite: candGeom.uvs.finite,
      primPresenceMatches: uvPresenceMatch,
      originalRange: {
        minU: Number(origGeom.uvs.minU.toFixed(6)),
        maxU: Number(origGeom.uvs.maxU.toFixed(6)),
        minV: Number(origGeom.uvs.minV.toFixed(6)),
        maxV: Number(origGeom.uvs.maxV.toFixed(6)),
      },
      candidateRange: {
        minU: Number(candGeom.uvs.minU.toFixed(6)),
        maxU: Number(candGeom.uvs.maxU.toFixed(6)),
        minV: Number(candGeom.uvs.minV.toFixed(6)),
        maxV: Number(candGeom.uvs.maxV.toFixed(6)),
      },
      maxUvRangeDrift: Number(maxUvDrift.toFixed(6)),
      maxAllowedUvDrift: options.maxUvDelta,
    },
  }, `Geometry/normal/UV check failed (primMatch=${primCountMatch}, normalsValid=${normalsValid}, uvsValid=${uvsValid}, maxUvDrift=${maxUvDrift.toFixed(5)})`);

  // 8. Real Babylon.js 9.30 NullEngine Verification
  const babylon = await verifyBabylonRuntime(candRaw, runtime, standingClip);
  record("8_babylon_nullengine_runtime", babylon.pass, babylon, `Babylon NullEngine check failed: ${babylon.error ?? "runtime invariant violated"}`);

  return {
    original: path.relative(REPO_ROOT, origPath),
    candidate: path.relative(REPO_ROOT, candPath),
    pass: failures.length === 0,
    failures,
    warnings,
    checks,
  };
}

// ---------------------------------------------------------------------------
// Human Summary Printer
// ---------------------------------------------------------------------------

function printHumanSummary(report) {
  for (const r of report.results) {
    const status = r.pass ? "PASS" : "FAIL";
    console.log(`\n=== [${status}] ${r.candidate} (vs ${r.original}) ===`);
    for (const [key, val] of Object.entries(r.checks)) {
      const tag = val.pass ? "OK  " : "FAIL";
      if (key === "1_glb_binary_validity") {
        console.log(`  [${tag}] GLB binary: ${val.candidateBytes} B (delta ${val.deltaBytes >= 0 ? "+" : ""}${val.deltaBytes} B / ${val.deltaPct}%)`);
      } else if (key === "2_rig_roots_bones_ibm") {
        console.log(`  [${tag}] Rig/IBM: roots=${JSON.stringify(val.rootNames)} 19-bones=${val.all19BonesPresent} order=${val.boneOrderMatchesOriginal} maxRestTrans=${val.maxRestTransDelta} maxIbm=${val.maxIbmDelta} ibmExact=${val.ibmByteExact}`);
      } else if (key === "3_animations_119") {
        console.log(`  [${tag}] Animations: ${val.candidateCount}/${val.originalCount} namesMatch=${val.namesExactMatch} channels=${val.candidateTotalChannels} samplers=${val.candidateTotalSamplers}`);
      } else if (key === "4_materials_textures_images") {
        console.log(`  [${tag}] Mats/Tex/Img: mats=${val.candidateMaterialCount}/${val.originalMaterialCount} texs=${val.candidateTextureCount}/${val.originalTextureCount} imgByteParity=${val.imageByteParityExact} (delta ${val.imageByteDelta} B) samplersMatch=${val.samplersExactMatch}`);
      } else if (key === "5_rigid_skin_weights") {
        console.log(`  [${tag}] Rigid skinning: rigid=${val.rigid} nonRigidVerts=${val.nonRigidVertices} numericHitRadii=${val.numericHitRadiiSucceeded}`);
      } else if (key === "6_hit_radii_and_bind_bounds") {
        console.log(`  [${tag}] HitRadii/Bounds: maxRadiiDelta=${val.maxAbsRadiiDeltaCm} cm (${val.worstRadiiJoint ?? "none"}, ${val.maxRelRadiiDeltaPct}%) maxDimDelta=${val.maxAbsDimDeltaM} m`);
      } else if (key === "7_geometry_normals_uvs") {
        const cn = val.normals.candidate;
        console.log(`  [${tag}] Geometry/Normals/UVs: prims=${val.candidatePrimitiveCount} verts=${val.candidateVertexCount} (${val.vertexDeltaPct >= 0 ? "+" : ""}${val.vertexDeltaPct}%) tris=${val.candidateTriangleCount} (${val.triangleDeltaPct >= 0 ? "+" : ""}${val.triangleDeltaPct}%) smooth=${cn.smoothTrianglePct}% sharp60Split=${cn.sharpEdges60HardSplit}/${cn.sharpEdges60} uvDrift=${val.uvs.maxUvRangeDrift}`);
      } else if (key === "8_babylon_nullengine_runtime") {
        console.log(`  [${tag}] Babylon 9.30 NullEngine: meshes=${val.instantiatedPrimitiveMeshes} joints=${val.jointCount} maxJointErr=${val.maxJointErrorM} m verts=${val.transformedVertexCountPerFrame} nonFinite=${val.nonFiniteVertices}`);
      }
    }
    if (r.warnings.length) {
      for (const w of r.warnings) console.log(`  [WARN] ${w}`);
    }
    if (r.failures.length) {
      for (const f of r.failures) console.log(`  [ERR ] ${f}`);
    }
  }
  console.log(`\nSUMMARY: ${report.passedCount}/${report.totalCount} passed (overall: ${report.overallPass ? "PASS" : "FAIL"})`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv.slice(2));
  Logger.LogLevels = options.jsonOnly ? Logger.NoneLogLevel : Logger.ErrorLogLevel;
  const pairs = [];
  if (options.dir) {
    const entries = (await readdir(options.dir)).filter(f => /\.glb$/i.test(f)).sort();
    if (!entries.length) throw new Error(`No .glb files found in ${options.dir}`);
    for (const file of entries) {
      pairs.push({
        original: path.join(options.originalsDir, file),
        candidate: path.join(options.dir, file),
      });
    }
  } else {
    pairs.push({ original: options.original, candidate: options.candidate });
  }

  // Load real production TypeScript modules via Vite SSR (zero drift from app code)
  const vite = await createServer({
    root: REPO_ROOT,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const [
      hitRadiiMod,
      rigMod,
      skeletonMod,
      animDefMod,
      clipsMod,
      animPlayerMod,
      bodyMod,
    ] = await Promise.all([
      vite.ssrLoadModule("/src/data/combat/hitRadii.ts"),
      vite.ssrLoadModule("/src/renderer/CombatCharacterRig.ts"),
      vite.ssrLoadModule("/src/data/combat/skeleton.ts"),
      vite.ssrLoadModule("/src/data/combat/animations.ts"),
      vite.ssrLoadModule("/src/data/combat/clips.ts"),
      vite.ssrLoadModule("/src/game/combat/animation.ts"),
      vite.ssrLoadModule("/src/game/combat/body.ts"),
    ]);

    const runtime = {
      numericHitRadii: hitRadiiMod.numericHitRadii,
      CombatCharacterRig: rigMod.CombatCharacterRig,
      loadCharacterContainer: rigMod.loadCharacterContainer,
      COMBAT_MODEL_ROOT_SCALE: skeletonMod.COMBAT_MODEL_ROOT_SCALE,
      jointNames: skeletonMod.jointNames,
      jointParents: skeletonMod.jointParents,
      AnimationPlayer: animPlayerMod.AnimationPlayer,
      Body: bodyMod.Body,
    };

    const clipDef = animDefMod.clipDefinition(11737);
    const clipBytes = await readFile(path.join(REPO_ROOT, clipDef.path));
    const standingClip = clipsMod.numericClip(
      clipBytes.buffer.slice(clipBytes.byteOffset, clipBytes.byteOffset + clipBytes.byteLength),
      clipDef,
      runtime.jointNames,
    );

    const results = [];
    for (const { original, candidate } of pairs) {
      results.push(await verifyPair(original, candidate, options, runtime, standingClip));
    }

    const passedCount = results.filter(r => r.pass).length;
    const report = {
      verifier: "verify_wrestler_glb.mjs",
      verifiedAt: new Date().toISOString(),
      totalCount: results.length,
      passedCount,
      failedCount: results.length - passedCount,
      overallPass: passedCount === results.length,
      results,
    };

    if (options.jsonOut) {
      await writeFile(options.jsonOut, JSON.stringify(report, null, 2) + "\n", "utf8");
    }
    if (options.jsonOnly) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printHumanSummary(report);
      console.log("\n--- JSON SUMMARY ---");
      console.log(JSON.stringify({
        overallPass: report.overallPass,
        passedCount: report.passedCount,
        totalCount: report.totalCount,
        results: report.results.map(r => ({
          original: r.original,
          candidate: r.candidate,
          pass: r.pass,
          failures: r.failures,
          warnings: r.warnings,
          checkStatus: Object.fromEntries(Object.entries(r.checks).map(([k, v]) => [k, v.pass])),
        })),
      }, null, 2));
    }
    process.exitCode = report.overallPass ? 0 : 1;
  } finally {
    await vite.close();
  }
}

main().catch(err => {
  console.error("Verifier fatal error:", err);
  process.exit(1);
});
