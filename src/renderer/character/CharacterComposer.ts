import { buildAkiCharacterGlb, type AkiGlbOptions, type AkiGlbPart } from "@/data/characters/akiGlbExport";
import { computeAkiRigLayout, skinModularMeshToAki } from "@/data/characters/akiRig";
import {
  composeHdSlots, decodeIndexedPng, decodePngRgba, filesForPlan, paletteBytes, pictureOf, tileRgba,
  type CharacterManifest, type ComposedTile, type CostumePlan, type CostumeRecipe,
  type HdPicturePayload, type PicturePayload,
} from "@/data/characters/characterLook";
import { creatorAssetUrl } from "@/data/characters/creatorAssets";
import { polishNormals, type PolishNormalsStats } from "@/data/characters/polishNormals";

export type CreatorAssetBytes = (relativePath: string) => Promise<ArrayBuffer | Uint8Array>;
export type CreatorPngEncoder = (rgba: Uint8ClampedArray, width: number, height: number) => Promise<Uint8Array>;

export interface CharacterComposerOptions {
  /**
   * Recompute normals with the Preset-A shading pass (`polishNormals`) after
   * skinning. On by default; turn it off only to compare against the source
   * normals.
   */
  readonly polishNormals?: boolean;
}

interface PartGeometry {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
}

export interface ComposedSlotResult {
  readonly tiles: Readonly<Record<number, ComposedTile & { rgba: Uint8ClampedArray }>>;
  readonly problems: readonly string[];
}

export interface ComposedCharacterPart extends Omit<AkiGlbPart, "pngBytes"> {
  readonly slot: number;
  readonly model: number;
  readonly source: number;
  readonly width: number;
  readonly height: number;
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly rgba: Uint8ClampedArray;
  readonly matricesIndices: Float32Array;
}

async function fetchCreatorBytes(path: string): Promise<ArrayBuffer> {
  const response = await fetch(creatorAssetUrl(path));
  if (!response.ok) throw new Error(`Cannot load creator asset ${path}: ${response.status}`);
  return response.arrayBuffer();
}

interface PartGlb {
  nodes: { name: string; mesh: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; mode?: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; count: number; componentType: number; type: string; sparse?: unknown }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
}

/** Reads the creator library's untransformed, unskinned meshes by node name. */
export function readCreatorPartGlb(bytes: ArrayBuffer | Uint8Array): ReadonlyMap<string, PartGeometry> {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u32 = (offset: number) => view.getUint32(offset, true);
  if (data.length < 20 || u32(0) !== 0x46546c67 || u32(4) !== 2 || u32(8) !== data.length) {
    throw new Error("Invalid creator part GLB");
  }

  let gltf: PartGlb | undefined;
  let binary: DataView | undefined;
  for (let offset = 12; offset < data.length;) {
    if (offset + 8 > data.length) throw new Error("Truncated creator part GLB header");
    const length = u32(offset);
    const type = u32(offset + 4);
    offset += 8;
    if (offset + length > data.length) throw new Error("Truncated creator part GLB chunk");
    if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(data.subarray(offset, offset + length)));
    if (type === 0x004e4942) binary = new DataView(data.buffer, data.byteOffset + offset, length);
    offset += length;
  }
  if (!gltf || !binary) throw new Error("Creator part GLB needs JSON and embedded geometry");
  const document = gltf;
  const bin = binary;

  function readAccessor(index: number, type: "VEC3" | "VEC2"): Float32Array;
  function readAccessor(index: number, type: "SCALAR"): Uint16Array | Uint32Array;
  function readAccessor(index: number, type: string): Float32Array | Uint16Array | Uint32Array {
    const accessor = document.accessors[index];
    const buffer = accessor && document.bufferViews[accessor.bufferView];
    if (!accessor || !buffer || accessor.sparse || accessor.type !== type || buffer.buffer !== 0 ||
        !Number.isSafeInteger(accessor.count) || accessor.count < 1) throw new Error(`Invalid creator accessor ${index}`);

    const width = type === "VEC3" ? 3 : type === "VEC2" ? 2 : 1;
    const component = accessor.componentType;
    const float = width > 1 && component === 5126;
    const indexBytes = width === 1 && component === 5121 ? 1 :
      width === 1 && component === 5123 ? 2 : width === 1 && component === 5125 ? 4 : 0;
    if (!float && !indexBytes) throw new Error(`Unsupported creator component type ${component}`);
    const size = float ? 4 : indexBytes;
    const stride = buffer.byteStride ?? width * size;
    const start = (buffer.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const end = (buffer.byteOffset ?? 0) + buffer.byteLength;
    if ((buffer.byteOffset ?? 0) < 0 || (accessor.byteOffset ?? 0) < 0 || end > bin.byteLength ||
        stride < width * size || start + (accessor.count - 1) * stride + width * size > end) {
      throw new Error(`Out-of-bounds creator accessor ${index}`);
    }
    const output = float ? new Float32Array(accessor.count * width) :
      indexBytes === 4 ? new Uint32Array(accessor.count) : new Uint16Array(accessor.count);
    for (let vertex = 0; vertex < accessor.count; vertex++) {
      for (let axis = 0; axis < width; axis++) {
        const offset = start + vertex * stride + axis * size;
        const value = float ? bin.getFloat32(offset, true) : size === 4 ? bin.getUint32(offset, true) :
          size === 2 ? bin.getUint16(offset, true) : bin.getUint8(offset);
        if (!Number.isFinite(value)) throw new Error(`Nonfinite creator accessor ${index}`);
        output[vertex * width + axis] = value;
      }
    }
    return output;
  }

  const parts = new Map<string, PartGeometry>();
  for (const node of document.nodes) {
    const primitives = document.meshes[node.mesh]?.primitives;
    const primitive = primitives?.[0];
    if (primitives?.length !== 1 || !primitive || (primitive.mode ?? 4) !== 4 || parts.has(node.name)) {
      throw new Error(`Invalid creator mesh node ${node.name}`);
    }

    const positions = readAccessor(primitive.attributes.POSITION, "VEC3");
    const normals = readAccessor(primitive.attributes.NORMAL, "VEC3");
    const uvs = readAccessor(primitive.attributes.TEXCOORD_0, "VEC2");
    const indices = readAccessor(primitive.indices, "SCALAR");
    const vertices = positions.length / 3;
    if (normals.length !== positions.length || uvs.length !== vertices * 2 ||
        indices.length % 3 || indices.some(index => index >= vertices)) {
      throw new Error(`Invalid creator mesh geometry ${node.name}`);
    }
    parts.set(node.name, { positions, normals, uvs, indices });
  }
  return parts;
}

function cached<K, V>(cache: Map<K, Promise<V>>, key: K, load: () => Promise<V>): Promise<V> {
  let pending = cache.get(key);
  if (!pending) {
    pending = Promise.resolve().then(load).catch(error => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
  }
  return pending;
}

/** Lazily loads asset data and composes dressed AKI slots without a renderer. */
export class CharacterComposer {
  private readonly pictures = new Map<number, Promise<PicturePayload>>();
  private readonly hdPictures = new Map<number, Promise<HdPicturePayload | undefined>>();
  private readonly palettes = new Map<string, Promise<Map<number, Uint8Array>>>();
  private readonly geometry = new Map<string, Promise<ReadonlyMap<string, PartGeometry>>>();

  private readonly polish: boolean;

  constructor(
    private readonly manifest: CharacterManifest,
    private readonly fetchBytes: CreatorAssetBytes = fetchCreatorBytes,
    { polishNormals: polish = true }: CharacterComposerOptions = {},
  ) {
    this.polish = polish;
  }

  private loadPalettes(): Promise<Map<number, Uint8Array>> {
    return cached(this.palettes, this.manifest.palettes, async () => {
      const bytes = await this.fetchBytes(this.manifest.palettes);
      const { palettes } = JSON.parse(new TextDecoder().decode(bytes)) as { palettes: Record<string, string> };
      return new Map(Object.entries(palettes).map(([id, hex]) => [Number(id), paletteBytes(hex)]));
    });
  }

  private loadPicture(id: number): Promise<PicturePayload> {
    return cached(this.pictures, id, async () => {
      const entry = this.manifest.pictures[id];
      if (!entry) throw new Error(`Picture ${id} is missing from the creator manifest`);
      const bytes = await this.fetchBytes(entry.src);
      return pictureOf(entry, await decodeIndexedPng(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)));
    });
  }

  private loadHdPicture(id: number): Promise<HdPicturePayload | undefined> {
    const entry = this.manifest.pictures[id];
    const hdMeta = entry?.hd;
    if (!hdMeta) return Promise.resolve(undefined);
    return cached(this.hdPictures, id, async () => {
      const bytes = await this.fetchBytes(hdMeta.src);
      const decoded = await decodePngRgba(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      return {
        width: decoded.width,
        height: decoded.height,
        rgba: decoded.rgba,
        baseSkin: hdMeta.baseSkin,
        baseHair: hdMeta.baseHair,
        baseColours: hdMeta.baseColours,
      };
    });
  }

  async compose(plan: CostumePlan): Promise<ComposedSlotResult> {
    const needed = filesForPlan(this.manifest, plan);
    const problems = new Set<string>();
    const loaded = new Map<number, PicturePayload>();
    const hdLoaded = new Map<number, HdPicturePayload>();
    const [palettes] = await Promise.all([
      this.loadPalettes(),
      Promise.all(needed.pictures.map(async id => {
        const [picRes, hdRes] = await Promise.allSettled([this.loadPicture(id), this.loadHdPicture(id)]);
        if (picRes.status === "fulfilled") loaded.set(id, picRes.value);
        else problems.add(picRes.reason instanceof Error ? picRes.reason.message : String(picRes.reason));
        if (hdRes.status === "fulfilled" && hdRes.value) hdLoaded.set(id, hdRes.value);
        else if (hdRes.status === "rejected") problems.add(hdRes.reason instanceof Error ? hdRes.reason.message : String(hdRes.reason));
      })),
    ]);

    const empty: PicturePayload = { width: 0, height: 0, eightBit: true, payload: new Uint8Array() };
    const tiles = composeHdSlots(
      this.manifest,
      plan,
      {
        picture: id => loaded.get(id) ?? empty,
        tryPalette: id => palettes.get(id),
        palette: id => {
          const palette = palettes.get(id);
          if (palette) return palette;
          problems.add(`Palette ${id} is missing from ${this.manifest.palettes}`);
          return new Uint8Array();
        },
      },
      { hdPicture: id => hdLoaded.get(id) },
    );
    return {
      tiles: Object.fromEntries(Object.entries(tiles).map(([slot, tile]) => [slot, { ...tile, rgba: tile.rgba ?? tileRgba(tile) }])),
      problems: [...problems].sort(),
    };
  }

  async buildParts(recipe: CostumeRecipe): Promise<{
    parts: ComposedCharacterPart[]; problems: readonly string[]; shading?: PolishNormalsStats;
  }> {
    const geometry = Promise.all(recipe.dressed.map(async ({ slot, bone, model }) => {
      const entry = this.manifest.models[model];
      if (!entry) throw new Error(`Model ${model} for slot ${slot} is missing from the creator manifest`);
      const collection = await cached(this.geometry, entry.src, async () => readCreatorPartGlb(await this.fetchBytes(entry.src)));
      const geometry = collection.get(entry.node);
      if (!geometry) throw new Error(`Missing node ${entry.node} in ${entry.src}`);
      return { slot, bone, model, entry, geometry };
    }));
    const [{ tiles, problems }, dressed] = await Promise.all([this.compose(recipe.plan), geometry]);
    const parts = dressed.map(({ slot, bone, model, entry, geometry }): ComposedCharacterPart => {
      const tile = tiles[slot];
      const pw = tile?.pixelWidth ?? tile?.width ?? 0;
      const ph = tile?.pixelHeight ?? tile?.height ?? 0;
      if (!pw || !ph) throw new Error(`Missing composed texture for slot ${slot}: ${problems.join("; ")}`);
      const { positions, normals, jointsUint8, matricesIndices, matricesWeights } = skinModularMeshToAki({
        positions: geometry.positions, normals: geometry.normals, partBone: bone,
        influence: entry.influence, seams: this.manifest.skeleton.seams,
      });
      // The creator GLBs store UVs in logical N64 texels. The two-tile offset preserves mirror parity.
      const uvs = geometry.uvs.map((value, index) => 2 + value / (index % 2 ? tile.height : tile.width));
      const [wrapU, wrapV] = this.manifest.pictures[tile.source]?.wrap ?? ["repeat", "repeat"];
      return {
        slot, model, source: tile.source, name: this.manifest.slots.names[slot] ?? `slot_${slot}`,
        positions, normals, indices: geometry.indices, uvs, jointsUint8, matricesIndices, weights: matricesWeights,
        width: pw, height: ph, logicalWidth: tile.width, logicalHeight: tile.height,
        rgba: tile.rgba, wrapU, wrapV,
      };
    });
    if (!this.polish) return { parts, problems };
    // Every part now has its rigid bone, so the shading pass can merge same-bone
    // vertices across parts. It changes normals only (and appends vertex copies
    // where a vertex needs two normals); the manifest seam runs stay untouched.
    const { parts: polished, stats } = polishNormals(parts);
    return { parts: polished, problems, shading: stats };
  }
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

function pngChunk(type: string, bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(bytes.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, bytes.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(bytes, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 8 + bytes.length)) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  view.setUint32(8 + bytes.length, crc ^ 0xffffffff);
  return chunk;
}

async function encodeHeadlessPng(rgba: Uint8ClampedArray, width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6], 8); // 8-bit RGBA
  const rowLength = width * 4;
  const rows = new Uint8Array((rowLength + 1) * height);
  for (let row = 0; row < height; row++) {
    rows.set(rgba.subarray(rowLength * row, rowLength * (row + 1)), (rowLength + 1) * row + 1);
  }
  const compressed = new Blob([rows]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Blob([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", new Uint8Array(await new Response(compressed).arrayBuffer())),
    pngChunk("IEND", new Uint8Array()),
  ]).arrayBuffer());
}

export const encodeCreatorPng: CreatorPngEncoder = async (rgba, width, height) => {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (context) {
      context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
      return new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
    }
  } else if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context) {
      context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
      if (blob) return new Uint8Array(await blob.arrayBuffer());
    }
  }
  return encodeHeadlessPng(rgba, width, height);
};

export interface CompileModularCharacterOptions extends AkiGlbOptions {
  readonly fetchBytes?: CreatorAssetBytes;
  readonly encodePng?: CreatorPngEncoder;
}

const browserComposers = new WeakMap<CharacterManifest, CharacterComposer>();

/** Compiles a recipe to the ArrayBuffer expected by CombatModelResources and numericHitRadii. */
export async function compileModularCharacterGlb(
  manifest: CharacterManifest,
  recipe: CostumeRecipe,
  { fetchBytes, encodePng = encodeCreatorPng, ...options }: CompileModularCharacterOptions = {},
): Promise<ArrayBuffer> {
  let composer = fetchBytes ? new CharacterComposer(manifest, fetchBytes) : browserComposers.get(manifest);
  if (!composer) {
    composer = new CharacterComposer(manifest);
    browserComposers.set(manifest, composer);
  }
  const { parts, problems } = await composer.buildParts(recipe);
  if (problems.length) throw new Error(problems.join("; "));
  const encoded = await Promise.all(parts.map(async part => ({
    ...part, pngBytes: await encodePng(part.rgba, part.width, part.height),
  })));
  return buildAkiCharacterGlb(computeAkiRigLayout(manifest.skeleton), encoded, options).buffer;
}
