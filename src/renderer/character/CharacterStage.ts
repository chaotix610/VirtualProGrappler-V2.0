import {
  ArcRotateCamera, Color3, Color4, CreateCylinder, CreateSphere, DirectionalLight, Engine, HemisphericLight,
  LoadAssetContainerAsync, Quaternion, Scene, StandardMaterial, TransformNode, Vector3,
  type AssetContainer, type InstancedMesh,
} from "@babylonjs/core";
import { GLTFLoaderAnimationStartMode } from "@babylonjs/loaders/glTF";
import { resolveAsset } from "@/data/assets";
import { AKI_SKELETON_LINKS } from "@/data/characters/akiRig";
import type { CharacterManifest, CostumeRecipe } from "@/data/characters/characterLook";
import { clipDefinition, clipLoader, type ClipBytes, type ClipDefinition } from "@/data/combat/animations";
import { AnimationPlayer } from "@/game/combat/animation";
import { Body } from "@/game/combat/body";
import { RING } from "@/game/ringConfig";
import { AkiCharacterRig } from "./AkiCharacterRig";

export type StageViewPreset = "front" | "side" | "back" | "head" | "feet" | "ring";
export type { AkiRigDiagnostics, CharacterBuildSummary, CharacterFacts, SlotTilePreview } from "./AkiCharacterRig";

export interface StagePlaybackSnapshot {
  readonly fileId: number | null;
  readonly clipName: string;
  readonly playing: boolean;
  readonly frame: number;
  readonly from: number;
  readonly to: number;
  readonly fps: number;
  readonly loadingClip: boolean;
  readonly clipError: string | null;
}

export interface StageState {
  model: boolean;
  skeleton: boolean;
  textured: boolean;
  rotate: boolean;
  playing: boolean;
  boneScale: number;
  speed: number;
  showRing: boolean;
}

const FPS = 30;
const TARGET_Y = 0.86;
type CameraPose = { alpha: number; beta: number; radius: number; y: number };
type CameraTransition = { from: CameraPose; to: CameraPose; elapsed: number };

const CAMERA_POSES: Record<StageViewPreset, CameraPose> = {
  front: { alpha: Math.PI / 2, beta: 1.45, radius: 3.55, y: TARGET_Y },
  side: { alpha: 0, beta: 1.45, radius: 3.55, y: TARGET_Y },
  back: { alpha: -Math.PI / 2, beta: 1.45, radius: 3.55, y: TARGET_Y },
  head: { alpha: Math.PI / 2, beta: 1.48, radius: 1.12, y: 1.44 },
  feet: { alpha: Math.PI / 2, beta: 1.38, radius: 2.25, y: 0.44 },
  ring: { alpha: Math.PI / 2, beta: 1.28, radius: 12.2, y: 0.35 },
};

interface CharacterStageOptions {
  readonly onPlaybackChange?: (snapshot: StagePlaybackSnapshot) => void;
  readonly clipBytes?: ClipBytes;
}

export class CharacterStage {
  readonly state: StageState = {
    model: true, skeleton: false, textured: true, rotate: false, playing: true,
    boneScale: 1, speed: 1, showRing: false,
  };
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly rig: AkiCharacterRig;
  private readonly resizeObserver: ResizeObserver;
  private readonly loadClip: ReturnType<typeof clipLoader>;
  private readonly body = new Body({ position: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 2, movementStyle: 0 });
  private readonly ringRoot: TransformNode;
  private readonly marks: InstancedMesh[];
  private readonly sticks: InstancedMesh[];
  private readonly stickDirection = new Vector3();
  private readonly up = Vector3.Up();
  private ringContainer: AssetContainer | undefined;
  private ringPending: Promise<void> | undefined;
  private ringError: Error | undefined;
  private selectedFile: number | null = null;
  private definition: ClipDefinition | undefined;
  private loadingClip = false;
  private clipError: string | null = null;
  private clipTicket = 0;
  private alpha = 0;
  private elapsedSinceEmit = 0;
  private preset: StageViewPreset = "front";
  private cameraTransition: CameraTransition | undefined;
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    manifest: CharacterManifest,
    private readonly options: CharacterStageOptions = {},
  ) {
    this.loadClip = clipLoader(options.clipBytes);
    this.engine = new Engine(canvas, true, { alpha: true, premultipliedAlpha: false, stencil: true });
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.clearColor = new Color4(0, 0, 0, 0);
    this.rig = new AkiCharacterRig(this.scene, manifest);
    this.groundRestPose();

    const { alpha, beta, radius, y } = CAMERA_POSES.front;
    this.camera = new ArcRotateCamera("creator-camera", alpha, beta, radius, new Vector3(0, y, 0), this.scene);
    this.camera.minZ = 0.05;
    this.camera.fov = 0.62;
    this.camera.lowerRadiusLimit = 0.7;
    this.camera.upperRadiusLimit = 22;
    this.camera.lowerBetaLimit = 0.15;
    this.camera.upperBetaLimit = Math.PI / 2 + 0.25;
    this.camera.wheelDeltaPercentage = 0.012;
    this.camera.pinchDeltaPercentage = 0.012;
    this.camera.attachControl(canvas, true);
    this.camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput");
    canvas.addEventListener("pointerdown", this.cancelCameraMotion);
    canvas.addEventListener("wheel", this.cancelCameraMotion);

    const fill = new HemisphericLight("creator-fill", this.up, this.scene);
    fill.intensity = 0.62;
    fill.groundColor.set(0.2, 0.16, 0.26);
    const key = new DirectionalLight("creator-key", new Vector3(0.4, -1.15, -0.8), this.scene);
    key.intensity = 1.25;
    // Cool back light from behind the wrestler toward the front camera.
    const rim = new DirectionalLight("creator-rim", new Vector3(-0.35, -0.5, 0.8), this.scene);
    rim.intensity = 0.48;
    rim.diffuse.set(0.88, 0.93, 1);
    this.ringRoot = new TransformNode("creator-ring", this.scene);
    this.ringRoot.setEnabled(false);

    const overlayMaterial = new StandardMaterial("creator-skeleton", this.scene);
    overlayMaterial.disableLighting = true;
    overlayMaterial.emissiveColor = new Color3(0.72, 1, 0.45);
    const stick = CreateCylinder("aki-stick", { diameter: 1, height: 1, tessellation: 8 }, this.scene);
    const joint = CreateSphere("aki-joint", { diameter: 1, segments: 6 }, this.scene);
    for (const source of [stick, joint]) {
      source.material = overlayMaterial;
      source.renderingGroupId = 1;
      source.isVisible = false;
      source.isPickable = false;
    }
    this.sticks = AKI_SKELETON_LINKS.map(({ from, to }) => stick.createInstance(`aki-stick-${from}-${to}`));
    for (const mesh of this.sticks) mesh.rotationQuaternion = Quaternion.Identity();
    this.marks = this.rig.joints.map(node => joint.createInstance(`aki-joint-${node.name}`));
    for (const mesh of [...this.sticks, ...this.marks]) {
      mesh.isVisible = false;
      mesh.isPickable = false;
    }
    this.scene.setRenderingAutoClearDepthStencil(1, true);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.engine.runRenderLoop(() => {
      this.tick(Math.min(this.engine.getDeltaTime() / 1000, 0.1));
      this.scene.render();
    });
  }

  async build(recipe: CostumeRecipe, heightScale = this.rig.heightScaleValue) {
    this.setHeightScale(heightScale);
    const summary = await this.rig.build(recipe);
    if (summary && !this.body.animation) this.groundRestPose();
    return summary;
  }

  setHeightScale(scale: number): void {
    this.rig.setHeightScale(scale);
    if (!this.body.animation) this.groundRestPose();
    this.camera.target.y = this.cameraPose(this.preset).y;
  }

  private groundRestPose(): void {
    this.rig.rootNode.position.y = -this.rig.restSoleY * this.rig.heightScaleValue;
  }

  setOption<K extends keyof StageState>(key: K, value: StageState[K]): void {
    if ((key === "speed" || key === "boneScale") && (!Number.isFinite(value) || Number(value) <= 0)) {
      throw new Error(`Invalid stage ${key}`);
    }
    if (key === "showRing") {
      this.setShowRing(Boolean(value));
      return;
    }
    this.state[key] = value;
    if (key === "model" || key === "textured") {
      this.rig.setAppearance({ visible: this.state.model, textured: this.state.textured });
    }
    if (key === "playing" || key === "speed") this.emitPlayback();
  }

  setPlaying(playing: boolean): void { this.setOption("playing", playing); }

  setShowRing(enabled: boolean): void {
    const changed = this.state.showRing !== enabled;
    this.state.showRing = enabled;
    this.ringRoot.setEnabled(enabled);
    if (enabled) this.ensurePreviewRing();
    if (changed) this.view(enabled ? "ring" : "front");
  }

  get previewRingError(): Error | undefined { return this.ringError; }

  private ensurePreviewRing(): void {
    if (this.ringPending || this.ringContainer) return;
    this.ringError = undefined;
    this.ringPending = this.loadPreviewRing().catch(error => {
      if (!this.disposed) this.ringError = error instanceof Error ? error : new Error(String(error));
    }).finally(() => { this.ringPending = undefined; });
  }

  private async loadPreviewRing(): Promise<void> {
    const url = resolveAsset(RING.file);
    if (!url) throw new Error(`Missing creator preview ring: ${RING.file}`);
    const container = await LoadAssetContainerAsync(url, this.scene, {
      pluginExtension: ".glb",
      pluginOptions: { gltf: { animationStartMode: GLTFLoaderAnimationStartMode.NONE } },
    });
    try {
      if (this.disposed) return;
      const canvas = container.meshes.find(mesh => mesh.name === "canvas" && mesh.getTotalVertices() > 0);
      if (!canvas) throw new Error(`Preview ring has no canvas: ${RING.file}`);
      container.addAllToScene();
      for (const root of container.rootNodes) root.parent = this.ringRoot;
      for (const mesh of container.meshes) mesh.isPickable = false;
      canvas.computeWorldMatrix(true);
      const { minimumWorld, maximumWorld } = canvas.getBoundingInfo().boundingBox;
      this.ringRoot.position.set(
        -(minimumWorld.x + maximumWorld.x) / 2, -maximumWorld.y,
        -(minimumWorld.z + maximumWorld.z) / 2,
      );
      this.ringContainer = container;
    } finally {
      if (this.ringContainer !== container) container.dispose();
    }
  }

  async setAnimation(fileId: number | null): Promise<void> {
    if (this.disposed) return;
    const ticket = ++this.clipTicket;
    this.selectedFile = fileId;
    this.definition = undefined;
    this.clipError = null;
    this.loadingClip = fileId !== null;
    this.body.animation = null;
    if (fileId === null) {
      this.rig.resetToRestPose();
      this.groundRestPose();
      this.emitPlayback();
      return;
    }

    this.emitPlayback();
    try {
      this.definition = clipDefinition(fileId);
      const clip = await this.loadClip(fileId);
      if (ticket !== this.clipTicket) return;
      this.body.animation = new AnimationPlayer(clip, true, false);
      this.rig.rootNode.position.y = 0;
      this.setFrame(0);
    } catch (error) {
      if (ticket !== this.clipTicket) return;
      this.clipError = error instanceof Error ? error.message : String(error);
      this.rig.resetToRestPose();
      this.groundRestPose();
    }
    if (ticket !== this.clipTicket) return;
    this.loadingClip = false;
    this.emitPlayback();
  }

  replayAnimation(): void {
    if (!this.body.animation) return;
    this.state.playing = true;
    this.setFrame(0);
    this.emitPlayback();
  }

  seek(frame: number): void {
    const player = this.body.animation;
    if (!player || !Number.isFinite(frame)) return;
    this.state.playing = false;
    this.setFrame(Math.min(player.clip.length - 1, Math.max(0, frame)));
    this.emitPlayback();
  }

  private setFrame(frame: number): void {
    const player = this.body.animation!;
    player.elapsed = Math.floor(frame);
    this.body.commitPose(true);
    player.advance();
    this.body.commitPose();
    this.alpha = frame % 1;
    this.rig.applyPose(this.body, this.alpha);
  }

  private emitPlayback(): void {
    const player = this.body.animation;
    const length = player?.clip.length ?? 0;
    const frame = player ? (player.frame + length - 1) % length + this.alpha : 0;
    this.options.onPlaybackChange?.({
      fileId: this.selectedFile, clipName: this.definition?.id ?? (this.selectedFile === null ? "AKI Rest Pose" : String(this.selectedFile)),
      playing: Boolean(player && this.state.playing), frame, from: 0, to: Math.max(0, length - 1),
      fps: FPS, loadingClip: this.loadingClip, clipError: this.clipError,
    });
  }

  private cameraPose(preset: StageViewPreset): CameraPose {
    const pose = CAMERA_POSES[preset];
    const heightScale = this.rig.heightScaleValue;
    if (preset === "head") return { ...pose, y: this.rig.jointWorldPosition(4).y + 0.05 * heightScale };
    return preset === "ring" ? pose : { ...pose, y: pose.y * heightScale };
  }

  view(preset: StageViewPreset, { immediate = false }: { immediate?: boolean } = {}): void {
    this.preset = preset;
    if (preset !== "ring") this.state.rotate = false;
    const to = this.cameraPose(preset);
    if (immediate) {
      this.cameraTransition = undefined;
      this.writeCamera(to);
      return;
    }
    const { alpha, beta, radius, target } = this.camera;
    const from = { alpha, beta, radius, y: target.y };
    const turn = Math.atan2(Math.sin(to.alpha - alpha), Math.cos(to.alpha - alpha));
    this.cameraTransition = { from, to: { ...to, alpha: alpha + turn }, elapsed: 0 };
  }

  private readonly cancelCameraMotion = (): void => {
    this.cameraTransition = undefined;
    this.state.rotate = false;
  };

  nudgeCamera(deltaAlpha: number, deltaBeta: number, zoomFactor = 1): void {
    this.cancelCameraMotion();
    this.camera.alpha += deltaAlpha;
    this.camera.beta = Math.min(this.camera.upperBetaLimit!, Math.max(this.camera.lowerBetaLimit!, this.camera.beta + deltaBeta));
    this.camera.radius = Math.min(this.camera.upperRadiusLimit!, Math.max(this.camera.lowerRadiusLimit!, this.camera.radius * zoomFactor));
  }

  orbit(deltaAlpha: number, deltaBeta: number): void { this.nudgeCamera(deltaAlpha, deltaBeta); }
  zoom(factor: number): void { this.nudgeCamera(0, 0, factor); }

  private writeCamera({ alpha, beta, radius, y }: CameraPose): void {
    this.camera.alpha = alpha;
    this.camera.beta = beta;
    this.camera.radius = radius;
    this.camera.target.y = y;
  }

  private tick(dt: number): void {
    const transition = this.cameraTransition;
    if (transition) {
      transition.elapsed += dt;
      const t = Math.min(1, transition.elapsed / 0.32);
      const easing = 1 - (1 - t) ** 3;
      const blend = (key: keyof CameraPose) => transition.from[key] + (transition.to[key] - transition.from[key]) * easing;
      this.writeCamera({ alpha: blend("alpha"), beta: blend("beta"), radius: blend("radius"), y: blend("y") });
      if (t === 1) this.cameraTransition = undefined;
    } else if (this.state.rotate) {
      this.camera.alpha += dt * 0.45;
    }

    const player = this.body.animation;
    if (player && this.state.playing) {
      const progress = this.alpha + dt * FPS * this.state.speed;
      const steps = Math.floor(progress);
      if (steps > 1) {
        // After a delayed render, commit just the preceding tick and the current one.
        player.elapsed = (player.elapsed + steps - 1) % player.clip.length;
        this.body.commitPose(true);
      }
      if (steps > 0) {
        player.advance();
        this.body.commitPose();
      }
      this.alpha = progress - steps;
      this.rig.applyPose(this.body, this.alpha);
      this.elapsedSinceEmit += dt;
      if (this.elapsedSinceEmit >= 0.06) {
        this.elapsedSinceEmit = 0;
        this.emitPlayback();
      }
    }
    this.drawOverlay();
  }

  private drawOverlay(): void {
    const show = this.state.skeleton;
    const width = 0.014 * this.state.boneScale * this.rig.heightScaleValue;
    this.marks.forEach((mesh, index) => {
      mesh.isVisible = show;
      if (!show) return;
      mesh.position.copyFrom(this.rig.jointWorldPosition(index));
      mesh.scaling.setAll(width * 1.75);
    });
    this.sticks.forEach((mesh, index) => {
      mesh.isVisible = show;
      if (!show) return;
      const { from, to } = AKI_SKELETON_LINKS[index];
      const start = this.marks[from].position;
      const end = this.marks[to].position;
      end.subtractToRef(start, this.stickDirection);
      const length = this.stickDirection.length();
      mesh.position.copyFrom(start).addInPlace(end).scaleInPlace(0.5);
      mesh.scaling.set(width, length, width);
      if (length > 1e-6) {
        this.stickDirection.scaleInPlace(1 / length);
        Quaternion.FromUnitVectorsToRef(this.up, this.stickDirection, mesh.rotationQuaternion!);
      }
    });
  }

  resize(): void { if (!this.disposed) this.engine.resize(); }
  facts() { return this.rig.facts(); }
  diagnostics() { return this.rig.diagnostics(); }
  tilePictures() { return this.rig.tilePictures(); }
  exportGlb(name: string) { return this.rig.exportGlb(name); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clipTicket++;
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("pointerdown", this.cancelCameraMotion);
    this.canvas.removeEventListener("wheel", this.cancelCameraMotion);
    this.engine.stopRenderLoop();
    this.rig.dispose();
    this.ringContainer?.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
