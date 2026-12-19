/**
 * Character Creator Preset-A parity: polishNormals.ts against Blender 5.0.1.
 *
 * Not part of the unit suite (vitest.config.ts only includes tests/**). Use
 * run_caw_parity.sh, which runs:
 *   CAW_PARITY_STAGE=export  -> <work>/<id>_source.glb (composed, source normals)
 *   Blender caw_parity_driver.py -> <work>/<id>_blenderA.glb
 *   CAW_PARITY_STAGE=compare -> caw_parity_metrics.json and the unit-test fixture
 *
 * Env: CAW_PARITY_WORK (default /tmp/vpg-caw-parity), CAW_PARITY_IDS
 * (comma-separated, default the five wrestlers below), CAW_PARITY_FIXTURE
 * (wrestler whose Blender normals become tests/characters/fixtures/...).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { it } from "vitest";
import { buildAkiCharacterGlb } from "@/data/characters/akiGlbExport";
import { computeAkiRigLayout } from "@/data/characters/akiRig";
import { CharacterLookBook, type CharacterManifest, type WrestlerDocument } from "@/data/characters/characterLook";
import { polishNormals } from "@/data/characters/polishNormals";
import { CharacterComposer, encodeCreatorPng } from "@/renderer/character/CharacterComposer";

const dir = "docs/characters/wrestler-shading-pilot/caw-parity";
const work = process.env.CAW_PARITY_WORK ?? "/tmp/vpg-caw-parity";
const ids = (process.env.CAW_PARITY_IDS ?? "the-rock,steve-austin,undertaker,kane,default").split(",");
const fixtureId = process.env.CAW_PARITY_FIXTURE ?? "the-rock";
const creatorBytes = (path: string) => readFile(`assets/characters/creator/${path}`);
const creatorJson = async <T>(path: string): Promise<T> => JSON.parse((await creatorBytes(path)).toString("utf8"));

async function sourceParts(manifest: CharacterManifest, id: string) {
  const wrestler = await creatorJson<WrestlerDocument>(`wrestlers/${id}.json`);
  const recipe = new CharacterLookBook(manifest).recipe(wrestler.look.costumes[0]);
  const composer = new CharacterComposer(manifest, creatorBytes, { polishNormals: false });
  const { parts, problems } = await composer.buildParts(recipe);
  if (problems.length) throw new Error(problems.join("; "));
  return parts;
}

interface Primitive { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array }

function readGlbPrimitives(bytes: Buffer): Primitive[] {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const view = new DataView(buffer);
  const jsonLength = view.getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const binStart = 20 + jsonLength + 8;
  const read = (index: number) => {
    const accessor = doc.accessors[index];
    const bufferView = doc.bufferViews[accessor.bufferView];
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type as string]!;
    const offset = binStart + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const count = accessor.count * width;
    if (accessor.componentType === 5126) return new Float32Array(buffer.slice(offset, offset + count * 4));
    if (accessor.componentType === 5123) return Uint32Array.from(new Uint16Array(buffer.slice(offset, offset + count * 2)));
    if (accessor.componentType === 5125) return new Uint32Array(buffer.slice(offset, offset + count * 4));
    throw new Error(`Unexpected component type ${accessor.componentType}`);
  };
  return doc.meshes[0].primitives.map((primitive: { attributes: Record<string, number>; indices: number }) => ({
    positions: read(primitive.attributes.POSITION) as Float32Array,
    normals: read(primitive.attributes.NORMAL) as Float32Array,
    uvs: read(primitive.attributes.TEXCOORD_0) as Float32Array,
    indices: read(primitive.indices) as Uint32Array,
  }));
}

const angle = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number) => {
  const la = Math.hypot(a[i], a[i + 1], a[i + 2]);
  const lb = Math.hypot(b[j], b[j + 1], b[j + 2]);
  const dot = (a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2]) / (la * lb);
  return Math.acos(Math.min(1, Math.max(-1, dot))) * 180 / Math.PI;
};

function summary(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    corners: sorted.length,
    meanDeg: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    medianDeg: at(0.5), p95Deg: at(0.95), p99Deg: at(0.99), maxDeg: sorted[sorted.length - 1],
    over0_1Deg: sorted.filter(value => value > 0.1).length,
    over1Deg: sorted.filter(value => value > 1).length,
    over5Deg: sorted.filter(value => value > 5).length,
  };
}

it("Character Creator Preset-A parity", { timeout: 120_000 }, async () => {
  const manifest = await creatorJson<CharacterManifest>("manifest.json");
  mkdirSync(work, { recursive: true });
  if (process.env.CAW_PARITY_STAGE === "export") {
    for (const id of ids) {
      const parts = await sourceParts(manifest, id);
      const encoded = await Promise.all(parts.map(async part => ({
        ...part, pngBytes: await encodeCreatorPng(part.rgba, part.width, part.height),
      })));
      writeFileSync(`${work}/${id}_source.glb`, buildAkiCharacterGlb(computeAkiRigLayout(manifest.skeleton), encoded, { name: id }));
    }
    return;
  }

  const rows: Record<string, unknown> = {};
  for (const id of ids) {
    const source = await sourceParts(manifest, id);
    const { parts, stats } = polishNormals(source);
    const blender = readGlbPrimitives(readFileSync(`${work}/${id}_blenderA.glb`));
    const blenderMetrics = JSON.parse(readFileSync(`${work}/${id}_blenderA.json`, "utf8")).blender;
    if (blender.length !== parts.length) throw new Error(`${id}: primitive count differs`);
    const toBlender: number[] = [];
    const sourceToBlender: number[] = [];
    let positionMismatch = 0;
    let uvMismatch = 0;
    let blenderVertices = 0;
    const fixtureParts: unknown[] = [];
    parts.forEach((part, p) => {
      const b = blender[p];
      blenderVertices += b.positions.length / 3;
      if (b.indices.length !== part.indices.length) throw new Error(`${id}: triangle count differs on ${part.name}`);
      const quantized = new Int16Array(part.indices.length * 3);
      for (let corner = 0; corner < part.indices.length; corner++) {
        const vt = part.indices[corner];
        const vb = b.indices[corner];
        const vs = source[p].indices[corner];
        for (let axis = 0; axis < 3; axis++) positionMismatch += Number(part.positions[vt * 3 + axis] !== b.positions[vb * 3 + axis]);
        for (let axis = 0; axis < 2; axis++) uvMismatch += Number(part.uvs[vt * 2 + axis] !== b.uvs[vb * 2 + axis]);
        toBlender.push(angle(part.normals, vt * 3, b.normals, vb * 3));
        sourceToBlender.push(angle(source[p].normals, vs * 3, b.normals, vb * 3));
        for (let axis = 0; axis < 3; axis++) quantized[corner * 3 + axis] = Math.round(b.normals[vb * 3 + axis] * 32767);
      }
      fixtureParts.push({
        slot: part.slot, name: part.name, triangles: part.indices.length / 3,
        normals: Buffer.from(quantized.buffer).toString("base64"),
      });
    });
    rows[id] = {
      triangles: stats.triangles,
      typescript: { vertices: stats.outputVertices, mergedVertices: stats.mergedVertices, hardEdges: stats.hardEdges },
      blender: {
        vertices: blenderVertices, mergedVertices: blenderMetrics.merged_vertices, hardEdges: blenderMetrics.hard_edges,
        hardEdgesByAngle: blenderMetrics.hard_edges_by_angle, hardEdgesOnSeams: blenderMetrics.hard_edges_on_seams,
      },
      positionMismatches: positionMismatch, uvMismatches: uvMismatch,
      typescriptVsBlender: summary(toBlender),
      sourceNormalsVsBlender: summary(sourceToBlender),
    };
    if (id === fixtureId) {
      writeFileSync(`tests/characters/fixtures/${id}.blender-preset-a.normals.json`, `${JSON.stringify({
        wrestler: id, costume: 0,
        generator: "docs/characters/wrestler-shading-pilot/polish_wrestler.py --preset A, Blender 5.0.1 headless, via caw-parity/caw_parity_driver.py",
        encoding: "per part: triangle-corner normals in index order, int16 little-endian, value / 32767",
        parts: fixtureParts,
      }, null, 1)}\n`);
    }
  }
  writeFileSync(`${dir}/caw_parity_metrics.json`, `${JSON.stringify(rows, null, 2)}\n`);
  console.info(JSON.stringify(rows, null, 2));
});
