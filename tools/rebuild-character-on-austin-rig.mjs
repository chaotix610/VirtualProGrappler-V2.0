#!/usr/bin/env node
/**
 * Development tooling module. Teaching focus: how a character exported on the
 * old AKI rig is rebuilt, reproducibly, on the canonical Steve Austin rig.
 * File: tools/rebuild-character-on-austin-rig.mjs
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
/**
 * Rebuilds a character GLB on Austin's rig (implementation-plan step CHAR-01).
 *
 *   node tools/rebuild-character-on-austin-rig.mjs <source.glb> <output.glb> \
 *     --name akiman --mesh-name AkiMan [--neck-quad] [--template <austin.glb>] [--report <file.json>]
 *
 * The output keeps the template's nodes, skin, inverse binds and every
 * animation byte-for-byte (accessor and buffer data copied unchanged; only
 * indices and offsets move). The source contributes its mesh and textures:
 *
 * - Both rigs bind their mesh in world space (each inverse bind is the inverse
 *   of its joint's bind matrix), and the source rig must match the template's
 *   raw bone offsets. The mesh therefore maps through one matrix: the
 *   template root's transform times the inverse of the source root's. For the
 *   old AKI exports that is a uniform scale of 0.0109667 / 0.022 = 0.498487
 *   and a 180° turn about +Y: (x, y, z) -> (-x, y, -z) * 0.498487.
 * - Weights must be rigid (one joint per vertex); joints are matched by name.
 * - Each primitive's texture is baked into 0–1 UVs: the whole UV tiles it
 *   touches (counts rounded up to powers of two) are resampled at 8× with
 *   bilinear filtering and the source's wrap modes, so the template's nearest
 *   sampler keeps the source's filtered look. Every material copies the
 *   template's first material.
 *
 * After writing, the tool re-reads the output and checks it: the rig is
 * byte-identical to the template, and the mesh skinned in the bind pose and
 * in every keyframe of every template animation matches the source mesh
 * posed the same way and mapped, within 0.001 mm. It exits non-zero
 * otherwise. Output is deterministic for a given Node/zlib version.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const DEFAULT_TEMPLATE = "assets/characters/models/steve_austin.glb";
const GENERATOR = "VPG character rebuild on the Steve Austin rig (tools/rebuild-character-on-austin-rig.mjs)";
const BAKE_SCALE = 8;
const TOLERANCE_MM = 0.001;
const GL = { REPEAT: 10497, MIRRORED_REPEAT: 33648, CLAMP_TO_EDGE: 33071, ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963 };
const COMPONENT = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function fail(message) { throw new Error(message); }
const clone = value => JSON.parse(JSON.stringify(value));
const align4 = n => (n + 3) & ~3;

// ---------------------------------------------------------------- GLB I/O

export function readGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) fail("Not a GLB v2 file");
  let json, bin;
  for (let offset = 12; offset < bytes.byteLength;) {
    const size = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    const body = bytes.subarray(offset + 8, offset + 8 + size);
    if (type === 0x4e4f534a) json = JSON.parse(Buffer.from(body).toString("utf8"));
    else if (type === 0x004e4942) bin = Buffer.from(body);
    offset += 8 + size;
  }
  if (!json || !bin) fail("GLB needs a JSON chunk and an embedded BIN chunk");
  return { json, bin };
}

export function writeGlb(json, bin) {
  const text = Buffer.from(JSON.stringify(json), "utf8");
  const jsonLength = align4(text.length), binLength = align4(bin.length);
  const out = Buffer.alloc(12 + 8 + jsonLength + 8 + binLength);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonLength, 12); out.writeUInt32LE(0x4e4f534a, 16);
  out.fill(0x20, 20, 20 + jsonLength); text.copy(out, 20);
  const binStart = 20 + jsonLength;
  out.writeUInt32LE(binLength, binStart); out.writeUInt32LE(0x004e4942, binStart + 4);
  bin.copy(out, binStart + 8);
  return out;
}

function viewBytes(glb, index) {
  const v = glb.json.bufferViews[index];
  if ((v.buffer ?? 0) !== 0) fail("Only the embedded buffer is supported");
  const start = v.byteOffset ?? 0;
  return glb.bin.subarray(start, start + v.byteLength);
}

const accessorCache = new WeakMap();

/** A tightly packed copy of an accessor's elements, as `count` rows of `width` numbers. Treat as read-only. */
export function readAccessor(glb, index) {
  let cache = accessorCache.get(glb);
  if (!cache) accessorCache.set(glb, cache = new Map());
  if (!cache.has(index)) cache.set(index, decodeAccessor(glb, index));
  return cache.get(index);
}

function decodeAccessor(glb, index) {
  const a = glb.json.accessors[index];
  if (!a || a.sparse) fail(`Unsupported accessor ${index}`);
  const Type = COMPONENT[a.componentType], width = WIDTH[a.type];
  if (!Type || !width) fail(`Unsupported accessor ${index} type`);
  const v = glb.json.bufferViews[a.bufferView], size = Type.BYTES_PER_ELEMENT;
  const stride = v.byteStride ?? width * size, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new Type(a.count * width), dv = new DataView(glb.bin.buffer, glb.bin.byteOffset, glb.bin.byteLength);
  for (let i = 0; i < a.count; i++) for (let j = 0; j < width; j++) {
    const at = start + i * stride + j * size;
    out[i * width + j] = Type === Float32Array ? dv.getFloat32(at, true) : Type === Uint16Array ? dv.getUint16(at, true) : Type === Uint32Array ? dv.getUint32(at, true) : dv.getUint8(at);
  }
  if (a.normalized) fail(`Normalized accessor ${index} is not expected here`);
  return { data: out, width, count: a.count };
}

// ------------------------------------------------------------ 4×4 matrices
// Column-major, as glTF stores them.

const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

function multiply(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}

function invert(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) fail("Singular matrix");
  const d = 1 / det;
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d,
  ];
}

function fromTrs(t = [0, 0, 0], r = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = r;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

const nodeMatrix = (node, pose) => node.matrix && !pose ? node.matrix
  : fromTrs(pose?.translation ?? node.translation, pose?.rotation ?? node.rotation, pose?.scale ?? node.scale);
const point = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

function parents(json) {
  const out = new Map();
  json.nodes.forEach((n, i) => (n.children ?? []).forEach(c => { if (out.has(c)) fail("Node has two parents"); out.set(c, i); }));
  return out;
}

/** World matrices of every node, with optional per-node TRS overrides (an animation pose). */
function worldMatrices(json, pose = new Map()) {
  const parent = parents(json), out = new Array(json.nodes.length);
  const world = i => out[i] ??= parent.has(i) ? multiply(world(parent.get(i)), nodeMatrix(json.nodes[i], pose.get(i))) : nodeMatrix(json.nodes[i], pose.get(i));
  json.nodes.forEach((_, i) => world(i));
  return out;
}

// ------------------------------------------------------------------- PNG

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

/** 8-bit, non-interlaced grey/RGB/palette/grey-alpha/RGBA PNG -> RGBA pixels. */
export function decodePng(bytes) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((b, i) => bytes[i] === b)) fail("Not a PNG image");
  let width, height, depth, colorType, interlace, palette, alpha;
  const idat = [];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at), type = bytes.toString("latin1", at + 4, at + 8), body = bytes.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; colorType = body[9]; interlace = body[12]; }
    else if (type === "PLTE") palette = body;
    else if (type === "tRNS") alpha = body;
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (depth !== 8 || interlace !== 0 || !channels) fail(`Unsupported PNG (depth ${depth}, colour type ${colorType}, interlace ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * channels, pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[y * stride + x - channels] : 0, b = y ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= channels && y ? pixels[(y - 1) * stride + x - channels] : 0;
      const p = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      if (p === undefined) fail("Bad PNG filter");
      pixels[y * stride + x] = (row[x] + p) & 0xff;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = pixels.subarray(i * channels, (i + 1) * channels);
    const rgb = colorType === 3 ? palette.subarray(s[0] * 3, s[0] * 3 + 3) : channels <= 2 ? [s[0], s[0], s[0]] : s;
    const a = colorType === 3 ? (alpha && s[0] < alpha.length ? alpha[s[0]] : 255) : channels === 2 ? s[1] : channels === 4 ? s[3] : 255;
    rgba[i * 4] = rgb[0]; rgba[i * 4 + 1] = rgb[1]; rgba[i * 4 + 2] = rgb[2]; rgba[i * 4 + 3] = a;
  }
  return { width, height, rgba };
}

/** RGBA pixels -> PNG, choosing each row's filter by the usual minimum-sum heuristic. */
export function encodePng(width, height, rgba) {
  const stride = width * 4, raw = Buffer.alloc(height * (stride + 1)), candidate = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    let best = -1, bestCost = Infinity, bestRow;
    for (let f = 0; f < 5; f++) {
      let cost = 0;
      for (let x = 0; x < stride; x++) {
        const v = rgba[y * stride + x], a = x >= 4 ? rgba[y * stride + x - 4] : 0, b = y ? rgba[(y - 1) * stride + x] : 0;
        const c = x >= 4 && y ? rgba[(y - 1) * stride + x - 4] : 0;
        const out = (v - [0, a, b, (a + b) >> 1, paeth(a, b, c)][f]) & 0xff;
        candidate[x] = out; cost += out < 128 ? out : 256 - out;
      }
      if (cost < bestCost) { bestCost = cost; best = f; bestRow = Buffer.from(candidate); }
    }
    raw[y * (stride + 1)] = best; bestRow.copy(raw, y * (stride + 1) + 1);
  }
  const chunk = (type, body) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---------------------------------------------------------- texture bake

function wrapIndex(i, size, mode) {
  if (mode === GL.CLAMP_TO_EDGE) return Math.min(size - 1, Math.max(0, i));
  if (mode === GL.MIRRORED_REPEAT) { const m = ((i % (2 * size)) + 2 * size) % (2 * size); return m < size ? m : 2 * size - 1 - m; }
  if (mode === GL.REPEAT) return ((i % size) + size) % size;
  return fail(`Unsupported wrap mode ${mode}`);
}

const powerOfTwo = n => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

/**
 * Resamples the UV tiles [u0, u0+tilesU) × [v0, v0+tilesV) of a texture into one
 * image at BAKE_SCALE texels per source texel, bilinearly, with the source's wraps.
 */
function bakeTiles(image, wrapS, wrapT, u0, tilesU, v0, tilesV) {
  const { width: w, height: h, rgba: src } = image;
  const outW = tilesU * w * BAKE_SCALE, outH = tilesV * h * BAKE_SCALE, out = Buffer.alloc(outW * outH * 4);
  const axis = (n, size, start, mode) => Array.from({ length: n }, (_, p) => {
    const s = start * size + (p + 0.5) / BAKE_SCALE - 0.5, i = Math.floor(s);
    return [wrapIndex(i, size, mode), wrapIndex(i + 1, size, mode), s - i];
  });
  const xs = axis(outW, w, u0, wrapS), ys = axis(outH, h, v0, wrapT);
  for (let y = 0; y < outH; y++) {
    const [y0, y1, fy] = ys[y];
    for (let x = 0; x < outW; x++) {
      const [x0, x1, fx] = xs[x];
      for (let c = 0; c < 4; c++) {
        const top = src[(y0 * w + x0) * 4 + c] * (1 - fx) + src[(y0 * w + x1) * 4 + c] * fx;
        const bottom = src[(y1 * w + x0) * 4 + c] * (1 - fx) + src[(y1 * w + x1) * 4 + c] * fx;
        out[(y * outW + x) * 4 + c] = Math.round(top * (1 - fy) + bottom * fy);
      }
    }
  }
  return { width: outW, height: outH, rgba: out };
}

// ------------------------------------------------------------ the rebuild

function skinnedMeshNode(json) {
  const index = json.nodes.findIndex(n => n.mesh !== undefined && n.skin !== undefined);
  if (index < 0 || json.nodes.filter(n => n.mesh !== undefined).length !== 1 || json.skins?.length !== 1) fail("Expected exactly one skinned mesh node and one skin");
  return index;
}

/** The scene root that holds the skinned mesh node; its transform is the character's root. */
function characterRoot(json, meshNode) {
  const parent = parents(json), root = parent.get(meshNode);
  if (root === undefined || parent.has(root) || !json.scenes[json.scene ?? 0].nodes.includes(root)) fail("The skinned mesh must be a child of a scene root");
  const m = json.nodes[meshNode];
  if (m.translation || m.rotation || m.scale || m.matrix) fail("The skinned mesh node must have an identity transform");
  return root;
}

function jointNames(json) { return json.skins[0].joints.map(j => json.nodes[j].name); }

function templateNeckQuad(template, meshNode) {
  const { json } = template;
  const neck = jointNames(json).indexOf("Neck");
  if (neck < 0) fail("The template lacks a Neck joint");
  const positions = [];
  const mesh = json.meshes[json.nodes[meshNode].mesh];
  for (const { attributes } of mesh.primitives) {
    const p = readAccessor(template, attributes.POSITION).data;
    const j = readAccessor(template, attributes.JOINTS_0).data;
    const w = readAccessor(template, attributes.WEIGHTS_0).data;
    for (let vertex = 0; vertex < p.length / 3; vertex++) {
      const offset = vertex * 4;
      if ([0, 1, 2, 3].some(i => j[offset + i] === neck && w[offset + i] === 1)) {
        positions.push(...p.subarray(vertex * 3, vertex * 3 + 3));
      }
    }
  }
  if (positions.length !== 12) fail("Expected four rigid Neck vertices in the template");
  return { positions: new Float32Array(positions), neck };
}

function checkBindSpace(glb, label) {
  const worlds = worldMatrices(glb.json), skin = glb.json.skins[0], ibm = readAccessor(glb, skin.inverseBindMatrices).data;
  skin.joints.forEach((joint, k) => {
    const m = multiply(worlds[joint], Array.from(ibm.subarray(k * 16, k * 16 + 16)));
    if (m.some((v, i) => Math.abs(v - IDENTITY[i]) > 1e-5)) fail(`${label}: joint ${glb.json.nodes[joint].name}'s inverse bind is not the inverse of its bind matrix`);
  });
}

/** Template accessors/views from the inverse binds onward (the rig and animations), checked to be self-contained. */
function templateTail(template) {
  const { json } = template, firstAccessor = json.skins[0].inverseBindMatrices, firstView = json.accessors[firstAccessor].bufferView;
  json.accessors.forEach((a, i) => { if ((i >= firstAccessor) !== (a.bufferView >= firstView)) fail("Template rig/animation data is not stored after its mesh data"); });
  for (const animation of json.animations ?? []) for (const s of animation.samplers) if (s.input < firstAccessor || s.output < firstAccessor) fail("Template animation uses mesh accessors");
  for (const image of json.images ?? []) if (image.bufferView >= firstView) fail("Template image stored among rig data");
  const views = json.bufferViews.slice(firstView), start = views[0].byteOffset ?? 0;
  if (start % 4 || views.some(v => (v.byteOffset ?? 0) < start)) fail("Unexpected template buffer layout");
  return { firstAccessor, firstView, start };
}

export function rebuild(sourceBytes, templateBytes, { name, meshName, neckQuad = false }) {
  const source = readGlb(sourceBytes), template = readGlb(templateBytes);
  const sMesh = skinnedMeshNode(source.json), tMesh = skinnedMeshNode(template.json);
  const sRoot = characterRoot(source.json, sMesh), tRoot = characterRoot(template.json, tMesh);
  const tNames = jointNames(template.json), sNames = jointNames(source.json);
  if (new Set(tNames).size !== tNames.length || sNames.length !== tNames.length || sNames.some(n => !tNames.includes(n))) fail("Source and template skins name different joints");
  const jointMap = sNames.map(n => tNames.indexOf(n));
  // The raw rigs must agree below their roots, or one mesh map cannot fit every bone.
  let rigDeviation = 0;
  tNames.forEach((n, k) => {
    const t = template.json.nodes[template.json.skins[0].joints[k]], s = source.json.nodes[source.json.skins[0].joints[sNames.indexOf(n)]];
    const mt = nodeMatrix(t), ms = nodeMatrix(s);
    for (let i = 0; i < 16; i++) rigDeviation = Math.max(rigDeviation, Math.abs(mt[i] - ms[i]));
  });
  if (rigDeviation > 1e-3) fail(`Source rig differs from the template's raw rig (max element deviation ${rigDeviation})`);
  checkBindSpace(source, "source"); checkBindSpace(template, "template");

  const map = multiply(nodeMatrix(template.json.nodes[tRoot]), invert(nodeMatrix(source.json.nodes[sRoot])));
  const scale = Math.cbrt(map[0] * (map[5] * map[10] - map[9] * map[6]) - map[4] * (map[1] * map[10] - map[9] * map[2]) + map[8] * (map[1] * map[6] - map[5] * map[2]));
  const rotation = map.map((v, i) => (i % 4 < 3 && i < 12 ? v / scale : 0));
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) {
    const dot = rotation[c * 4] * rotation[r * 4] + rotation[c * 4 + 1] * rotation[r * 4 + 1] + rotation[c * 4 + 2] * rotation[r * 4 + 2];
    if (Math.abs(dot - (c === r ? 1 : 0)) > 1e-6 || !(scale > 0)) fail("The root-to-root map is not a uniform scale and rotation");
  }

  const tail = templateTail(template), prototype = template.json.materials[0];
  const strip = m => JSON.stringify({ ...m, name: undefined, pbrMetallicRoughness: { ...m.pbrMetallicRoughness, baseColorTexture: undefined } });
  if (template.json.materials.some(m => strip(m) !== strip(prototype)) || template.json.samplers.length !== 1) fail("Template materials/samplers are not uniform");

  const accessors = [], bufferViews = [], images = [], textures = [], materials = [], primitives = [], chunks = [];
  let length = 0;
  const addView = (bytes, target) => {
    const byteOffset = align4(length);
    if (byteOffset > length) chunks.push(Buffer.alloc(byteOffset - length));
    chunks.push(bytes); length = byteOffset + bytes.length;
    bufferViews.push({ buffer: 0, byteLength: bytes.length, byteOffset, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  };
  const addAccessor = (typed, componentType, type, target, extra = {}) => {
    const bufferView = addView(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), target);
    accessors.push({ bufferView, componentType, count: typed.length / WIDTH[type], type, ...extra });
    return accessors.length - 1;
  };
  const bakes = [];
  for (const primitive of source.json.meshes[source.json.nodes[sMesh].mesh].primitives) {
    if ((primitive.mode ?? 4) !== 4 || primitive.indices === undefined || primitive.targets) fail("Only indexed triangle primitives without morph targets are supported");
    const a = primitive.attributes;
    const P = readAccessor(source, a.POSITION).data, N = readAccessor(source, a.NORMAL).data, UV = readAccessor(source, a.TEXCOORD_0).data;
    const J = readAccessor(source, a.JOINTS_0).data, W = readAccessor(source, a.WEIGHTS_0).data, I = readAccessor(source, primitive.indices).data;
    const count = P.length / 3, positions = new Float32Array(count * 3), normals = new Float32Array(count * 3);
    const joints = new Uint8Array(count * 4), weights = new Float32Array(W), uvs = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const influences = [0, 1, 2, 3].filter(k => W[i * 4 + k] > 0);
      if (influences.length !== 1 || Math.abs(W[i * 4 + influences[0]] - 1) > 1e-6) fail("Only rigid (single-joint) skin weights are supported");
      positions.set(point(map, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), i * 3);
      const n = point(rotation, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), len = Math.hypot(...n) || 1;
      normals.set(n.map(v => v / len), i * 3);
      for (let k = 0; k < 4; k++) joints[i * 4 + k] = W[i * 4 + k] > 0 ? jointMap[J[i * 4 + k]] : 0;
    }
    // Texture: bake the touched UV tiles into one 0–1 image.
    const material = source.json.materials[primitive.material], info = material?.pbrMetallicRoughness?.baseColorTexture;
    if (!info || (info.texCoord ?? 0) !== 0) fail("Every primitive needs a base-colour texture on TEXCOORD_0");
    const texture = source.json.textures[info.index], sampler = source.json.samplers?.[texture.sampler] ?? {};
    const image = source.json.images[texture.source];
    if (image.mimeType !== "image/png") fail("Only PNG source textures are supported");
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (let i = 0; i < count; i++) { uMin = Math.min(uMin, UV[i * 2]); uMax = Math.max(uMax, UV[i * 2]); vMin = Math.min(vMin, UV[i * 2 + 1]); vMax = Math.max(vMax, UV[i * 2 + 1]); }
    const u0 = Math.floor(uMin), v0 = Math.floor(vMin);
    const tilesU = powerOfTwo(Math.max(1, Math.ceil(uMax) - u0)), tilesV = powerOfTwo(Math.max(1, Math.ceil(vMax) - v0));
    for (let i = 0; i < count; i++) { uvs[i * 2] = (UV[i * 2] - u0) / tilesU; uvs[i * 2 + 1] = (UV[i * 2 + 1] - v0) / tilesV; }
    const decoded = decodePng(viewBytes(source, image.bufferView));
    const baked = bakeTiles(decoded, sampler.wrapS ?? GL.REPEAT, sampler.wrapT ?? GL.REPEAT, u0, tilesU, v0, tilesV);
    bakes.push({ primitive: primitives.length, source: [decoded.width, decoded.height], tiles: [u0, tilesU, v0, tilesV], output: [baked.width, baked.height] });

    const min = [0, 1, 2].map(c => Math.min(...Array.from({ length: count }, (_, i) => positions[i * 3 + c])));
    const max = [0, 1, 2].map(c => Math.max(...Array.from({ length: count }, (_, i) => positions[i * 3 + c])));
    if (I.some(i => i >= count) || count > 65535) fail("Index out of range for 16-bit indices");
    const attributes = {
      POSITION: addAccessor(positions, 5126, "VEC3", GL.ARRAY_BUFFER, { max, min }),
      NORMAL: addAccessor(normals, 5126, "VEC3", GL.ARRAY_BUFFER),
      TEXCOORD_0: addAccessor(uvs, 5126, "VEC2", GL.ARRAY_BUFFER),
      JOINTS_0: addAccessor(joints, 5121, "VEC4", GL.ARRAY_BUFFER),
      WEIGHTS_0: addAccessor(weights, 5126, "VEC4", GL.ARRAY_BUFFER),
    };
    const indices = addAccessor(new Uint16Array(I), 5123, "SCALAR", GL.ELEMENT_ARRAY_BUFFER);
    const n = primitives.length;
    images.push({ bufferView: addView(encodePng(baked.width, baked.height, baked.rgba)), mimeType: "image/png", name: `Image_${n}` });
    textures.push({ sampler: 0, source: n });
    const copy = clone(prototype); copy.name = `Material_${n}`; copy.pbrMetallicRoughness.baseColorTexture = { index: n };
    materials.push(copy);
    primitives.push({ attributes, indices, material: n });
  }

  if (neckQuad) {
    const { positions, neck } = templateNeckQuad(template, tMesh);
    const min = [0, 1, 2].map(i => Math.min(positions[i], positions[i + 3], positions[i + 6], positions[i + 9]));
    const max = [0, 1, 2].map(i => Math.max(positions[i], positions[i + 3], positions[i + 6], positions[i + 9]));
    const attributes = {
      POSITION: addAccessor(positions, 5126, "VEC3", GL.ARRAY_BUFFER, { min, max }),
      NORMAL: addAccessor(new Float32Array([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]), 5126, "VEC3", GL.ARRAY_BUFFER),
      JOINTS_0: addAccessor(new Uint8Array([neck, 0, 0, 0, neck, 0, 0, 0, neck, 0, 0, 0, neck, 0, 0, 0]), 5121, "VEC4", GL.ARRAY_BUFFER),
      WEIGHTS_0: addAccessor(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 5126, "VEC4", GL.ARRAY_BUFFER),
    };
    const indices = addAccessor(new Uint16Array([0, 1, 2, 0, 2, 3]), 5123, "SCALAR", GL.ELEMENT_ARRAY_BUFFER);
    primitives.push({ attributes, indices, material: materials.length });
    materials.push({ name: "Hidden Neck quad", alphaMode: "MASK", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0] } });
  }

  // Template rig and animations: bytes copied unchanged, indices and offsets shifted.
  const tailStart = align4(length);
  if (tailStart > length) chunks.push(Buffer.alloc(tailStart - length));
  chunks.push(template.bin.subarray(tail.start)); length = tailStart + template.bin.length - tail.start;
  const accessorShift = accessors.length - tail.firstAccessor, viewShift = bufferViews.length - tail.firstView, byteShift = tailStart - tail.start;
  for (const v of template.json.bufferViews.slice(tail.firstView)) bufferViews.push({ ...clone(v), byteOffset: (v.byteOffset ?? 0) + byteShift });
  for (const a of template.json.accessors.slice(tail.firstAccessor)) accessors.push({ ...clone(a), bufferView: a.bufferView + viewShift });
  const animations = clone(template.json.animations ?? []);
  for (const animation of animations) for (const s of animation.samplers) { s.input += accessorShift; s.output += accessorShift; }
  const nodes = clone(template.json.nodes);
  nodes[tRoot].name = name; nodes[tMesh].name = `${name}_mesh`;
  const skin = { ...clone(template.json.skins[0]), inverseBindMatrices: template.json.skins[0].inverseBindMatrices + accessorShift, name };

  const json = {
    asset: { generator: GENERATOR, version: "2.0" },
    scene: template.json.scene ?? 0, scenes: clone(template.json.scenes), nodes, animations, materials,
    meshes: [{ name: meshName, primitives }], textures, images, skins: [skin], accessors, bufferViews,
    samplers: clone(template.json.samplers), buffers: [{ byteLength: length }],
  };
  const output = writeGlb(json, Buffer.concat(chunks, length));
  return { output, info: { scale, map, bakes, rigDeviation } };
}

// ------------------------------------------------------------ verification

export function sampleChannel(glb, sampler, time) {
  const times = readAccessor(glb, sampler.input).data, values = readAccessor(glb, sampler.output), width = values.width;
  const at = k => Array.from(values.data.subarray(k * width, k * width + width));
  if (sampler.interpolation === "CUBICSPLINE") fail("Cubic-spline animation sampling is not implemented");
  if (time <= times[0]) return at(0);
  if (time >= times[times.length - 1]) return at(times.length - 1);
  let k = 0; while (times[k + 1] < time) k++;
  if (sampler.interpolation === "STEP") return at(k);
  const f = (time - times[k]) / (times[k + 1] - times[k]), a = at(k), b = at(k + 1);
  if (width !== 4) return a.map((v, i) => v + (b[i] - v) * f);
  const dot = a.reduce((s, v, i) => s + v * b[i], 0), sign = dot < 0 ? -1 : 1;
  const q = a.map((v, i) => v + (sign * b[i] - v) * f), len = Math.hypot(...q);
  return q.map(v => v / len);
}

/** Every keyframe pose of every animation, as node-name -> TRS overrides. */
function animationPoses(glb) {
  const poses = [];
  for (const animation of glb.json.animations ?? []) {
    const times = [...new Set(animation.samplers.flatMap(s => Array.from(readAccessor(glb, s.input).data)))].sort((a, b) => a - b);
    for (const time of times) {
      const pose = new Map();
      for (const channel of animation.channels) {
        const nodeName = glb.json.nodes[channel.target.node].name;
        const trs = pose.get(nodeName) ?? {}; trs[channel.target.path] = sampleChannel(glb, animation.samplers[channel.sampler], time); pose.set(nodeName, trs);
      }
      poses.push({ animation: animation.name, time, pose });
    }
  }
  return poses;
}

function skinned(glb, poseByName) {
  const { json } = glb, pose = new Map();
  if (poseByName) json.nodes.forEach((n, i) => { if (poseByName.has(n.name)) pose.set(i, poseByName.get(n.name)); });
  const worlds = worldMatrices(json, pose), skin = json.skins[0], ibm = readAccessor(glb, skin.inverseBindMatrices).data;
  const matrices = skin.joints.map((j, k) => multiply(worlds[j], Array.from(ibm.subarray(k * 16, k * 16 + 16))));
  const out = [];
  for (const primitive of json.meshes[json.nodes[skinnedMeshNode(json)].mesh].primitives) {
    const P = readAccessor(glb, primitive.attributes.POSITION).data, J = readAccessor(glb, primitive.attributes.JOINTS_0).data, W = readAccessor(glb, primitive.attributes.WEIGHTS_0).data;
    for (let i = 0; i < P.length / 3; i++) {
      const k = [0, 1, 2, 3].find(c => W[i * 4 + c] > 0);
      out.push(point(matrices[J[i * 4 + k]], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
    }
  }
  return { vertices: out, joints: skin.joints.map(j => worlds[j].slice(12, 15)) };
}

const maxDistanceMm = (a, b, transform = IDENTITY) => a.reduce((m, p, i) => Math.max(m, Math.hypot(...point(transform, ...b[i]).map((v, c) => v - p[c])) * 1000), 0);

export function verify(outputBytes, sourceBytes, templateBytes, map, neckQuad = false) {
  const out = readGlb(outputBytes), source = readGlb(sourceBytes), template = readGlb(templateBytes);
  const tMesh = skinnedMeshNode(template.json), tRoot = characterRoot(template.json, tMesh);
  const named = nodes => nodes.map((n, i) => (i === tMesh || i === tRoot ? { ...n, name: undefined } : n));
  const samplerBytes = (glb, animation) => animation.samplers.flatMap(s => [s.input, s.output].map(i => {
    const a = glb.json.accessors[i]; return [JSON.stringify({ ...a, bufferView: undefined }), viewBytes(glb, a.bufferView).toString("base64")];
  }));
  const rig = {
    nodes: JSON.stringify(named(out.json.nodes)) === JSON.stringify(named(template.json.nodes)),
    skinJoints: JSON.stringify(out.json.skins[0].joints) === JSON.stringify(template.json.skins[0].joints),
    inverseBinds: viewBytes(out, out.json.accessors[out.json.skins[0].inverseBindMatrices].bufferView).equals(viewBytes(template, template.json.accessors[template.json.skins[0].inverseBindMatrices].bufferView)),
    animations: out.json.animations.length === template.json.animations.length && out.json.animations.every((a, i) => {
      const t = template.json.animations[i];
      return a.name === t.name && JSON.stringify(a.channels) === JSON.stringify(t.channels)
        && a.samplers.every((s, k) => s.interpolation === t.samplers[k].interpolation)
        && JSON.stringify(samplerBytes(out, a)) === JSON.stringify(samplerBytes(template, t));
    }),
    scenes: JSON.stringify(out.json.scenes) === JSON.stringify(template.json.scenes),
    samplers: JSON.stringify(out.json.samplers) === JSON.stringify(template.json.samplers),
  };
  const outputBind = skinned(out).vertices, sourceBind = skinned(source).vertices;
  const countMatches = outputBind.length === sourceBind.length + (neckQuad ? 4 : 0);
  const bind = maxDistanceMm(outputBind.slice(0, sourceBind.length), sourceBind, map);
  let pose = 0, joint = 0, worst = null;
  const poses = animationPoses(template);
  for (const { animation, time, pose: p } of poses) {
    const o = skinned(out, p), e = maxDistanceMm(o.vertices.slice(0, sourceBind.length), skinned(source, p).vertices, map);
    if (e > pose) { pose = e; worst = { animation, time }; }
    joint = Math.max(joint, maxDistanceMm(o.joints, skinned(template, p).joints));
  }
  const generator = out.json.asset.generator ?? "";
  const ok = countMatches && Object.values(rig).every(Boolean) && bind < TOLERANCE_MM && pose < TOLERANCE_MM && joint < TOLERANCE_MM && !/local reference only/i.test(generator);
  return { ok, rig, bindErrorMm: bind, poseErrorMm: pose, worstPose: worst, jointErrorVsTemplateMm: joint, posesChecked: poses.length, generator };
}

// ---------------------------------------------------------------- command

function parseArgs(argv) {
  const positional = [], options = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--neck-quad") options.neckQuad = true;
    else if (argv[i].startsWith("--")) options[argv[i].slice(2)] = argv[++i];
    else positional.push(argv[i]);
  }
  if (positional.length !== 2 || !options.name || !options["mesh-name"]) {
    console.error("Usage: node tools/rebuild-character-on-austin-rig.mjs <source.glb> <output.glb> --name <rootname> --mesh-name <MeshName> [--neck-quad] [--template <glb>] [--report <json>]");
    process.exit(2);
  }
  return { source: positional[0], output: positional[1], template: options.template ?? DEFAULT_TEMPLATE, name: options.name, meshName: options["mesh-name"], neckQuad: options.neckQuad, report: options.report };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const sourceBytes = fs.readFileSync(args.source), templateBytes = fs.readFileSync(args.template);
  if (path.resolve(args.source) === path.resolve(args.output)) fail("Write to a different file; keep the source");
  const { output, info } = rebuild(sourceBytes, templateBytes, args);
  const check = verify(output, sourceBytes, templateBytes, info.map, args.neckQuad);
  const sha256 = b => crypto.createHash("sha256").update(b).digest("hex");
  const report = {
    source: args.source, template: args.template, output: args.output,
    sha256: { source: sha256(sourceBytes), template: sha256(templateBytes), output: sha256(output) },
    bytes: output.length, meshScale: info.scale, rootToRootMap: info.map.map(v => Math.abs(v) < 1e-15 ? 0 : v),
    sourceRigMaxDeviation: info.rigDeviation, textureBakes: info.bakes, ...check,
  };
  const text = JSON.stringify(report, null, 2);
  if (args.report) fs.writeFileSync(args.report, `${text}\n`);
  console.log(text);
  if (!check.ok) { console.error("Verification failed; output not written."); process.exit(1); }
  fs.mkdirSync(path.dirname(args.output), { recursive: true });
  fs.writeFileSync(args.output, output);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
