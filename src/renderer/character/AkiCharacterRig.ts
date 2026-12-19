import {
  Bone, Color3, Material, Matrix, Mesh, Quaternion, RawTexture, Skeleton, StandardMaterial,
  Texture, TransformNode, Vector3, VertexData, type Scene,
} from "@babylonjs/core";
import { buildAkiCharacterGlb, type AkiGlbOptions } from "@/data/characters/akiGlbExport";
import { computeAkiRigLayout, type AkiRigLayout } from "@/data/characters/akiRig";
import type { CharacterManifest, CostumeRecipe, WrapMode } from "@/data/characters/characterLook";
import type { Body } from "@/game/combat/body";
import { interpolatePoint, interpolateRotation } from "../CombatCharacterRig";
import { CharacterComposer, encodeCreatorPng, type ComposedCharacterPart } from "./CharacterComposer";

export interface SlotTilePreview {
  readonly slot: number;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  readonly source: number;
  readonly model: number;
}

export interface CharacterBuildSummary {
  readonly parts: number;
  readonly swaps: readonly string[];
  readonly problems: readonly string[];
}

export interface CharacterFacts {
  readonly meshes: number;
  readonly vertices: number;
  readonly faces: number;
  readonly bones: 19;
}

export interface AkiRigDiagnostics {
  readonly rigName: "AKI Rig (19-Bone)";
  readonly totalBones: 19;
  /** Metres per AKI unit, before stage height scaling. */
  readonly scale: number;
  /** Metre-space bind-pose sole before the stage positions the model. */
  readonly soleY: number;
  readonly heightScale: number;
  readonly pelvisWorldY: number;
  readonly headWorldY: number;
  readonly footWorldY: number;
}

interface RenderedPart {
  readonly data: ComposedCharacterPart;
  readonly mesh: Mesh;
  readonly material: StandardMaterial;
  readonly texture: RawTexture;
}

const WRAP_MODE: Readonly<Record<WrapMode, number>> = {
  mirror: Texture.MIRROR_ADDRESSMODE,
  repeat: Texture.WRAP_ADDRESSMODE,
  clamp: Texture.CLAMP_ADDRESSMODE,
};
const TEXTURED_COLOR = Color3.White();
const CLAY_COLOR = new Color3(0.84, 0.82, 0.8);

export class AkiCharacterRig {
  readonly rootNode: TransformNode;
  readonly layout: AkiRigLayout;
  readonly joints: readonly TransformNode[];
  readonly skeleton: Skeleton;
  private readonly composer: CharacterComposer;
  private readonly firstRotation = new Quaternion();
  private readonly secondRotation = new Quaternion();
  private parts: RenderedPart[] = [];
  private buildTicket = 0;
  private disposed = false;
  private visible = true;
  private textured = true;
  private soleY: number;

  constructor(
    private readonly scene: Scene,
    manifest: CharacterManifest,
    { composer = new CharacterComposer(manifest) }: { composer?: CharacterComposer } = {},
  ) {
    scene.useRightHandedSystem = true;
    this.composer = composer;
    this.layout = computeAkiRigLayout(manifest.skeleton);
    this.soleY = manifest.skeleton.floor * this.layout.scale;
    this.rootNode = new TransformNode("aki-preview", scene);
    this.skeleton = new Skeleton("AKI", "aki-creator", scene);

    const nodes = this.layout.bones.map(bone => {
      const node = new TransformNode(bone.name, scene);
      node.position.set(...bone.localTranslationAki).scaleInPlace(this.layout.scale);
      node.rotationQuaternion = Quaternion.Identity();
      return node;
    });
    this.joints = nodes;

    const bones: Bone[] = [];
    const createBone = (index: number): Bone => {
      if (bones[index]) return bones[index];
      const { name, parentIndex } = this.layout.bones[index];
      const parent = parentIndex < 0 ? null : createBone(parentIndex);
      const node = this.joints[index];
      node.parent = parentIndex < 0 ? this.rootNode : this.joints[parentIndex];
      const bind = Matrix.Translation(node.position.x, node.position.y, node.position.z);
      // Babylon computes parent matrices in creation order and writes them by explicit skin index.
      const bone = new Bone(name, this.skeleton, parent, bind, undefined, undefined, index);
      bone.linkTransformNode(node);
      return bones[index] = bone;
    };
    this.layout.bones.forEach(({ jointIndex }) => createBone(jointIndex));
  }

  get heightScaleValue(): number { return this.rootNode.scaling.y; }
  get restSoleY(): number { return this.soleY; }

  getBoneNode(name: string): TransformNode | undefined {
    const index = this.layout.bones.findIndex(bone => bone.name === name || bone.akiName === name);
    return this.joints[index];
  }

  resetToRestPose(): void {
    for (const bone of this.layout.bones) {
      const node = this.joints[bone.jointIndex];
      node.position.set(...bone.localTranslationAki).scaleInPlace(this.layout.scale);
      node.rotationQuaternion!.set(...bone.localRotation);
    }
  }

  /** Form L channels are local metres with identity bind rotations on every AKI joint. */
  applyPose(body: Body, alpha = 1): boolean {
    const pose = body.poseChannels;
    if (!pose) return false;
    const previous = body.previousPoseChannels ?? pose;
    const pelvis = this.joints[0];
    interpolatePoint(body.previousPose[0] ?? body.pose[0], body.pose[0], alpha, pelvis.position);
    pelvis.position.scaleInPlace(this.layout.scale);
    interpolateRotation(previous.pelvisRotation, pose.pelvisRotation, alpha, pelvis.rotationQuaternion!,
      this.firstRotation, this.secondRotation);
    for (let index = 1; index < this.joints.length; index++) {
      const node = this.joints[index];
      interpolatePoint(previous.translations[index], pose.translations[index], alpha, node.position);
      interpolateRotation(previous.rotations[index], pose.rotations[index], alpha, node.rotationQuaternion!,
        this.firstRotation, this.secondRotation);
    }
    return true;
  }

  setHeightScale(scale: number): void {
    if (!Number.isFinite(scale) || scale <= 0) throw new Error("Invalid character height scale");
    this.rootNode.scaling.setAll(scale);
  }

  setAppearance({ visible = this.visible, textured = this.textured }: { visible?: boolean; textured?: boolean }): void {
    if (visible === this.visible && textured === this.textured) return;
    this.visible = visible;
    this.textured = textured;
    for (const part of this.parts) this.updateAppearance(part);
  }

  private updateAppearance({ mesh, material, texture }: RenderedPart): void {
    mesh.isVisible = this.visible;
    material.diffuseTexture = this.textured ? texture : null;
    material.diffuseColor.copyFrom(this.textured ? TEXTURED_COLOR : CLAY_COLOR);
  }

  private renderPart(data: ComposedCharacterPart): RenderedPart {
    const mesh = new Mesh(`aki-${data.slot}-${data.name}`, this.scene);
    const material = new StandardMaterial(`${mesh.name}-material`, this.scene);
    let texture: RawTexture | undefined;
    try {
      const vertices = new VertexData();
      vertices.positions = data.positions;
      vertices.normals = data.normals;
      vertices.uvs = data.uvs;
      vertices.indices = data.indices;
      vertices.matricesIndices = data.matricesIndices;
      vertices.matricesWeights = data.weights;
      vertices.applyToMesh(mesh);
      mesh.parent = this.rootNode;
      mesh.skeleton = this.skeleton;
      mesh.sideOrientation = Material.CounterClockWiseSideOrientation;
      mesh.numBoneInfluencers = 1;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.isPickable = false;

      // Mipmapped trilinear sampling, like the compiled match GLB's sampler.
      texture = RawTexture.CreateRGBATexture(Uint8Array.from(data.rgba), data.width, data.height,
        this.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
      texture.anisotropicFilteringLevel = 4;
      texture.wrapU = WRAP_MODE[data.wrapU];
      texture.wrapV = WRAP_MODE[data.wrapV];
      texture.hasAlpha = true;

      material.backFaceCulling = false;
      material.twoSidedLighting = true;
      material.transparencyMode = Material.MATERIAL_ALPHATEST;
      material.alphaCutOff = 0.5;
      // A soft, tight highlight so the Preset-A normals and hard edges read in the creator.
      material.specularColor.set(0.14, 0.14, 0.14);
      material.specularPower = 32;
      mesh.material = material;

      const part = { data, mesh, material, texture };
      this.updateAppearance(part);
      return part;
    } catch (error) {
      mesh.dispose();
      material.dispose();
      texture?.dispose();
      throw error;
    }
  }

  async build(recipe: CostumeRecipe): Promise<CharacterBuildSummary | null> {
    if (this.disposed) return null;
    const ticket = ++this.buildTicket;
    const result = await this.composer.buildParts(recipe).catch(error => {
      if (ticket !== this.buildTicket) return null;
      throw error;
    });
    if (!result || ticket !== this.buildTicket) return null;

    const next: RenderedPart[] = [];
    let sole = Infinity;
    try {
      for (const part of result.parts) {
        next.push(this.renderPart(part));
        // Foot slots keep the floor anchored even when the costume includes long props.
        if (part.slot === 8 || part.slot === 15) {
          for (let y = 1; y < part.positions.length; y += 3) sole = Math.min(sole, part.positions[y]);
        }
      }
    } catch (error) {
      this.disposeParts(next);
      throw error;
    }
    this.disposeParts(this.parts);
    this.parts = next;
    if (Number.isFinite(sole)) this.soleY = sole;
    return { parts: next.length, problems: result.problems, swaps: recipe.swaps.map(({ swap }) => swap) };
  }

  tilePictures(): readonly SlotTilePreview[] {
    return this.parts.map(({ data: { slot, name, width, height, rgba, source, model } }) =>
      ({ slot, name, width, height, rgba, source, model }));
  }

  facts(): CharacterFacts {
    let vertices = 0;
    let faces = 0;
    for (const { data } of this.parts) {
      vertices += data.positions.length / 3;
      faces += data.indices.length / 3;
    }
    return { meshes: this.parts.length, vertices, faces, bones: 19 };
  }

  jointWorldPosition(index: number): Vector3 {
    const node = this.joints[index];
    node.computeWorldMatrix(true);
    return node.getAbsolutePosition();
  }

  diagnostics(): AkiRigDiagnostics {
    return {
      rigName: "AKI Rig (19-Bone)", totalBones: 19, scale: this.layout.scale, soleY: this.soleY,
      heightScale: this.heightScaleValue,
      pelvisWorldY: this.jointWorldPosition(0).y,
      headWorldY: this.jointWorldPosition(4).y,
      footWorldY: Math.min(this.jointWorldPosition(7).y, this.jointWorldPosition(14).y),
    };
  }

  async exportGlb(name: string, options: Omit<AkiGlbOptions, "name"> = {}): Promise<Uint8Array<ArrayBuffer>> {
    const parts = await Promise.all(this.parts.map(async ({ data }) => ({
      ...data, pngBytes: await encodeCreatorPng(data.rgba, data.width, data.height),
    })));
    return buildAkiCharacterGlb(this.layout, parts, { ...options, name });
  }

  private disposeParts(parts: readonly RenderedPart[]): void {
    for (const { mesh, material, texture } of parts) {
      mesh.dispose();
      material.dispose();
      texture.dispose();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.buildTicket++;
    this.disposeParts(this.parts);
    this.parts = [];
    this.skeleton.dispose();
    this.rootNode.dispose();
  }
}
