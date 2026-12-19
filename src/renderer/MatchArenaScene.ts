import {
  ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight,
  MeshBuilder, Quaternion, Scene, TransformNode, Vector3,
} from "@babylonjs/core";
import type { AbstractEngine, AbstractMesh, AssetContainer, LinesMesh } from "@babylonjs/core";
import type { ArenaData } from "@/data/arenas";
import { ringGeometry } from "@/data/combat/movement";
import { jointParents } from "@/data/combat/skeleton";
import { RING } from "@/game/ringConfig";
import type { Wrestler } from "@/game/combat/Wrestler";
import { allArenaMeshes, disposeArena, isLightCard, loadArena, type LoadedArena, type TextureResolver } from "./ArenaLoader";
import { loadCharacterContainer, METRES_PER_GAME_UNIT } from "./CombatCharacterRig";
import { CombatCharacterViews, type CharacterStatus, type CombatOverlays } from "./CombatCharacterViews";
import { matchArenaPresetFor, matchRingGroup } from "./matchArenaPresets";
import type { MatchArenaGroup, MatchArenaPreset, MatchArenaTransform, MatchCameraMode } from "./matchArenaPresets";

export interface MatchArenaOverlays extends CombatOverlays { floorWalls: boolean }

/** Optional per-slot pose override (e.g. detached slot-235 winner presentation during `ending`). */
export interface MatchPoseOverride {
  readonly wrestler: Wrestler;
  readonly alpha?: number;
}

/** One rendered participant: a slot index and its repository GLB path. Mirrors may share a path. */
export interface MatchArenaSceneParticipant {
  readonly index: number;
  readonly modelPath: string;
}

/**
 * The narrow render input. `MatchDevFixture` and a production launch snapshot
 * both satisfy it structurally. `arenaPath` is a diagnostic label only.
 */
export interface MatchArenaSceneInput {
  readonly arena: ArenaData;
  readonly arenaPath: string;
  readonly participants: readonly MatchArenaSceneParticipant[];
  /** Bundled asset resolver for character models (and the arena unless `resolveTexture` is given). */
  readonly resolveAsset: (path: string) => string | null;
}

export interface MatchArenaSceneOptions {
  readonly signal?: AbortSignal;
  /**
   * Strict arena resolver for models and texture values, e.g. an
   * `acquireImageUrls(...).resolve` lease for `user-image:<sha256>` refs
   * (STAGE-D6). Defaults to the input's `resolveAsset`.
   */
  readonly resolveTexture?: TextureResolver;
  /**
   * Production: a slot that cannot show a valid skin and pose fails instead of
   * falling back to the debug skeleton. Development scenes keep the fallback.
   */
  readonly strictSkins?: boolean;
  readonly onStatus?: (index: number, status: CharacterStatus) => void;
  readonly onResize?: () => void;
  /** Supply a headless engine for inspection. This scene owns its disposal. */
  readonly engine?: AbstractEngine;
  readonly loadCharacter?: (scene: Scene, path: string, signal: AbortSignal) => Promise<AssetContainer>;
  /** Shared tool-session GLB bytes, so the numeric radii and this import share one request (CHAR-D2). */
  readonly modelBytes?: (path: string, signal: AbortSignal) => Promise<ArrayBuffer>;
}

/** Owns the match presentation. The session supplies committed poses and the render clock. */
export class MatchArenaScene {
  private readonly engine: AbstractEngine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly characters: CombatCharacterViews;
  private readonly floorWalls: LinesMesh;
  private readonly resize?: ResizeObserver;
  private readonly controller = new AbortController();
  private readonly preset: MatchArenaPreset;
  private readonly groups = new Map<MatchArenaGroup, TransformNode>();
  private loading?: Promise<void>;
  private arena?: LoadedArena;
  private cameraMode: MatchCameraMode = "default";
  private orbitEnabled = false;
  private ready = false;
  private disposed = false;
  private lastTick?: number;
  private readonly overrideSlots = new Set<number>();
  overlays: MatchArenaOverlays = { skeleton: false, hitBounds: false, focus: false, floorWalls: false };

  constructor(
    private readonly canvas: HTMLCanvasElement | null,
    private readonly fixture: MatchArenaSceneInput,
    private readonly options: MatchArenaSceneOptions = {},
  ) {
    const preset = matchArenaPresetFor(fixture.arena);
    if (!preset) throw new Error(`${fixture.arenaPath}: no approved match arena preset`);
    if (!canvas && !options.engine) throw new Error("Match scene needs a canvas or engine");
    const indices = fixture.participants.map(({ index }) => index);
    if (!indices.length || new Set(indices).size !== indices.length ||
        indices.some(index => !Number.isInteger(index) || index < 0)) {
      throw new Error(`${fixture.arenaPath}: match participants need distinct non-negative slot indices`);
    }
    if (fixture.participants.some(({ modelPath }) => typeof modelPath !== "string" || !modelPath)) {
      throw new Error(`${fixture.arenaPath}: every match participant needs a model path`);
    }
    options.signal?.throwIfAborted();
    this.preset = preset;
    this.engine = options.engine ?? new Engine(canvas!, true);
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.clearColor = new Color4(0.05, 0.05, 0.08, 1);
    this.scene.imageProcessingConfiguration.exposure = preset.lighting.exposure;
    this.scene.imageProcessingConfiguration.contrast = preset.lighting.contrast;
    this.characters = new CombatCharacterViews(this.scene, jointParents, options.onStatus, path =>
      options.loadCharacter?.(this.scene, path, this.controller.signal) ?? this.loadCharacter(path),
    { allowSkeletonFallback: !options.strictSkins });

    this.camera = new ArcRotateCamera("match-camera", 0, 0, 1, Vector3.Zero(), this.scene);
    this.camera.minZ = preset.minZ;
    [this.camera.lowerBetaLimit, this.camera.upperBetaLimit] = preset.orbit.beta;
    [this.camera.lowerRadiusLimit, this.camera.upperRadiusLimit] = preset.orbit.radius;
    this.setCameraPreset("default");

    const lines = ringGeometry.ringside!.walls.flatMap(wall => {
      const point = (x: number, y: number, z: number) => new Vector3(x, y, z).scaleInPlace(METRES_PER_GAME_UNIT);
      return [[point(wall.a.x, wall.yMin, wall.a.z), point(wall.b.x, wall.yMin, wall.b.z),
        point(wall.b.x, wall.yMax, wall.b.z), point(wall.a.x, wall.yMax, wall.a.z), point(wall.a.x, wall.yMin, wall.a.z)]];
    });
    this.floorWalls = MeshBuilder.CreateLineSystem("match-floor-walls", { lines }, this.scene);
    this.floorWalls.color = new Color3(.4, .85, 1);
    this.floorWalls.isPickable = false;
    this.floorWalls.renderingGroupId = 1;
    this.floorWalls.setEnabled(false);
    if (canvas) {
      this.resize = new ResizeObserver(() => {
        this.engine.resize();
        this.fitCamera();
        options.onResize?.();
      });
      this.resize.observe(canvas);
    }
    options.signal?.addEventListener("abort", this.abort, { once: true });
  }

  /** Resolves once all arena textures, skins and scene shaders are ready. */
  load(): Promise<void> {
    return this.loading ??= this.prepare().catch(error => {
      this.dispose();
      throw error;
    });
  }

  /** The stage-keyed preset in use (`B2`, `B2-RR` or `B2-NITRO`). */
  get presetId(): MatchArenaPreset["id"] { return this.preset.id; }
  get stage(): MatchArenaPreset["stage"] { return this.preset.stage; }
  get lightingPresetId(): MatchArenaPreset["lighting"]["id"] { return this.preset.lighting.id; }

  setHitRadii(index: number, radii: readonly number[] | undefined): void { this.characters.setHitRadii(index, radii); }

  /**
   * Applies the initial committed poses while a loading screen still covers
   * the canvas and requires every participant to show a ready skin. Call it
   * before the first tick; blend history is cleared afterwards so the first
   * rendered pose is exact. With `strictSkins`, a slot without a valid skin
   * and pose rejects instead of falling back to the skeleton.
   */
  async verifyInitialPose(wrestlers: readonly Wrestler[]): Promise<void> {
    await this.load();
    const { signal } = this.controller;
    const byIndex = new Map(wrestlers.map(wrestler => [wrestler.index, wrestler]));
    const participants = this.fixture.participants.map(({ index, modelPath }) => {
      const wrestler = byIndex.get(index);
      if (!wrestler?.body?.pose.length) throw new Error(`P${index + 1} ${modelPath}: no committed pose to render`);
      return { index, modelPath, wrestler };
    });
    const apply = () => {
      signal.throwIfAborted();
      this.characters.applyPoses(participants.map(({ wrestler }) => wrestler), 1);
      return participants.filter(({ index }) => this.characters.status(index) !== "ready");
    };
    if (apply().length) {
      await this.scene.whenReadyAsync();
      const pending = apply();
      if (pending.length) {
        const [{ index, modelPath }] = pending;
        throw new Error(`P${index + 1} ${modelPath}: skinned model is not ready (${this.characters.status(index) ?? "missing"})`);
      }
    }
    this.resetBlend();
  }

  get blendTicks(): number { return this.characters.blendTicks; }
  setBlendTicks(ticks: number): void { this.characters.setBlendTicks(ticks); }
  resetBlend(index?: number): void {
    this.characters.resetBlend(index);
    if (index === undefined) {
      this.lastTick = undefined;
      this.overrideSlots.clear();
    } else {
      this.overrideSlots.delete(index);
    }
  }

  setCameraPreset(mode: MatchCameraMode): void {
    this.cameraMode = mode;
    const { target, alpha, beta, radius } = this.preset.camera[mode];
    const camera = this.camera;
    camera.setTarget(new Vector3(...target));
    Object.assign(camera, {
      alpha, beta, radius,
      inertialAlphaOffset: 0, inertialBetaOffset: 0, inertialRadiusOffset: 0,
      inertialPanningX: 0, inertialPanningY: 0,
    });
    this.fitCamera();
  }

  setOrbitEnabled(enabled: boolean): void {
    if (this.disposed || enabled === this.orbitEnabled) return;
    this.orbitEnabled = enabled;
    if (enabled && this.canvas) this.camera.attachControl(this.canvas, true);
    if (!enabled) {
      this.camera.detachControl();
      this.setCameraPreset(this.cameraMode);
    }
  }

  render(
    wrestlers: readonly Wrestler[],
    alpha: number,
    poseOverrides?: ReadonlyMap<number, MatchPoseOverride>,
    tick?: number,
  ): void {
    if (!this.ready || this.disposed) return;
    if (tick !== undefined && this.lastTick !== undefined && tick < this.lastTick) {
      this.characters.resetBlend();
      this.overrideSlots.clear();
    }
    this.lastTick = tick;
    this.characters.overlays = this.overlays;
    const hasOverrides = Boolean(poseOverrides && poseOverrides.size > 0);
    for (const previousIndex of [...this.overrideSlots]) {
      if (!poseOverrides?.has(previousIndex)) {
        this.characters.resetBlend(previousIndex);
        this.overrideSlots.delete(previousIndex);
      }
    }
    const effective = hasOverrides
      ? wrestlers.map(w => {
        const override = poseOverrides!.get(w.index);
        if (override) {
          if (!this.overrideSlots.has(w.index)) {
            this.characters.resetBlend(w.index);
            this.overrideSlots.add(w.index);
          }
          return { wrestler: override.wrestler, alpha: override.alpha ?? alpha, overridden: true };
        }
        return { wrestler: w, alpha, overridden: false };
      })
      : null;
    if (!effective) {
      this.characters.applyPoses(wrestlers, alpha, tick);
    } else {
      const regular = effective.filter(entry => !entry.overridden).map(entry => entry.wrestler);
      if (regular.length) this.characters.applyPoses(regular, alpha, tick);
      for (const entry of effective) {
        if (entry.overridden) this.characters.applyPoses([entry.wrestler], entry.alpha);
      }
    }
    if (!this.orbitEnabled) {
      const base = this.preset.camera[this.cameraMode].radius;
      const ringEdge = ringGeometry.ringside!.apron.radial * METRES_PER_GAME_UNIT;
      const reachList = effective ?? wrestlers.map(wrestler => ({ wrestler, alpha }));
      const reach = Math.max(ringEdge, ...reachList.map(({ wrestler: { body }, alpha: a }) => {
        const current = body?.pose[0];
        if (!current) return 0;
        const previous = body.previousPose[0] ?? current;
        const x = previous.x + (current.x - previous.x) * a;
        const z = previous.z + (current.z - previous.z) * a;
        return Math.max(Math.abs(x), Math.abs(z)) * METRES_PER_GAME_UNIT;
      }));
      this.camera.radius = Math.min(this.preset.orbit.radius[1], base + (reach - ringEdge) * 1.75);
    }
    this.floorWalls.setEnabled(this.overlays.floorWalls);
    this.scene.render();
  }

  developmentReadback() {
    if (!import.meta.env.DEV) return;
    const transform = (node: TransformNode) => ({
      position: node.position.asArray(), scaling: node.scaling.asArray(),
      rotationQuaternion: node.rotationQuaternion?.asArray() ?? null,
    });
    const world = (mesh: AbstractMesh) => {
      mesh.computeWorldMatrix(true);
      const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
      return { name: mesh.name, parent: mesh.parent?.name ?? null, position: mesh.getAbsolutePosition().asArray(),
        bounds: { min: minimumWorld.asArray(), max: maximumWorld.asArray() } };
    };
    return {
      whenReadyAsync: () => this.load(),
      inspect: (includeBounds = false) => this.characters.inspect(includeBounds),
      blendTicks: () => this.characters.blendTicks,
      setBlendTicks: (ticks: number) => this.setBlendTicks(ticks),
      resetBlend: (index?: number) => this.resetBlend(index),
      inspectArena: () => ({
        ready: this.ready, rightHanded: this.scene.useRightHandedSystem,
        preset: this.preset.id, stage: this.preset.stage, lightingPreset: this.preset.lighting.id,
        counts: this.arena && { ring: this.arena.ring.length, steps: this.arena.steps.length,
          arena: this.arena.arena.length, ceiling: this.arena.ceiling.length },
        wrappers: Object.fromEntries([...this.groups].map(([name, node]) => [name, transform(node)])),
        groupChildren: Object.fromEntries([...this.groups].map(([name, node]) => [name, node.getChildren().length])),
        steps: this.arena?.steps.filter(mesh => mesh.name === "ring-steps").map(mesh => ({ ...transform(mesh), bounds: world(mesh).bounds })) ?? [],
        landmarks: this.arena ? allArenaMeshes(this.arena).filter(mesh => mesh.getTotalVertices() > 0).map(world) : [],
        lights: this.scene.lights.map(light => ({
          name: light.name, intensity: light.intensity,
          direction: light instanceof DirectionalLight || light instanceof HemisphericLight ? light.direction.asArray() : null,
          diffuse: light.diffuse.asArray(),
          groundColor: light instanceof HemisphericLight ? light.groundColor.asArray() : null,
          includedMeshes: light.includedOnlyMeshes.map(mesh => mesh.uniqueId),
        })),
        bloom: Boolean(this.scene.getGlowLayerByName(this.preset.lighting.bloom)),
        floorWalls: this.floorWalls.isEnabled(),
        camera: {
          mode: this.cameraMode, orbitEnabled: this.orbitEnabled, alpha: this.camera.alpha,
          beta: this.camera.beta, radius: this.camera.radius, fov: this.camera.fov,
          minZ: this.camera.minZ, target: this.camera.target.asArray(),
          position: this.camera.position.asArray(),
          orbitRadius: [this.camera.lowerRadiusLimit, this.camera.upperRadiusLimit],
        },
      }),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    this.controller.abort();
    this.options.signal?.removeEventListener("abort", this.abort);
    this.resize?.disconnect();
    this.camera.detachControl();
    this.characters.dispose();
    if (this.arena) disposeArena(this.arena);
    this.scene.dispose();
    this.engine.dispose();
  }

  private readonly abort = () => this.dispose();

  private fitCamera(): void {
    const aspect = this.engine.getAspectRatio(this.camera);
    const scale = aspect > 0 ? Math.max(1, this.preset.framingAspect / aspect) : 1;
    this.camera.fov = 2 * Math.atan(scale * Math.tan(this.preset.fov / 2));
  }

  private async prepare(): Promise<void> {
    const { signal } = this.controller;
    signal.throwIfAborted();
    let rejectAbort!: (reason: unknown) => void;
    const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
    const onAbort = () => rejectAbort(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      await Promise.race([aborted, this.loadContent()]);
      this.ready = true;
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  private async loadContent(): Promise<void> {
    const { signal } = this.controller;
    const load = loadArena(this.scene, this.fixture.arena, this.options.resolveTexture ?? this.fixture.resolveAsset, {
      strict: true, staticLightCards: true, signal,
    }).then(arena => {
      if (signal.aborted) {
        disposeArena(arena);
        signal.throwIfAborted();
      }
      this.arena = arena;
      this.applyAlignment(arena);
      return arena;
    });
    const [arena] = await Promise.all([
      load, ...this.fixture.participants.map(({ index, modelPath }) => this.characters.setModel(index, modelPath)),
    ]);
    signal.throwIfAborted();
    if (this.options.strictSkins) {
      for (const { index, modelPath } of this.fixture.participants) {
        if (!this.characters.hasRig(index)) throw new Error(`P${index + 1} ${modelPath}: skinned model did not load`);
      }
    }
    this.addLights(arena);
    await this.scene.whenReadyAsync();
  }

  private async loadCharacter(path: string): Promise<AssetContainer> {
    const { signal } = this.controller;
    signal.throwIfAborted();
    const buffer = await (this.options.modelBytes?.(path, signal) ?? this.fetchCharacter(path, signal));
    signal.throwIfAborted();
    return loadCharacterContainer(this.scene, new Uint8Array(buffer));
  }

  private async fetchCharacter(path: string, signal: AbortSignal): Promise<ArrayBuffer> {
    const url = this.fixture.resolveAsset(path);
    if (!url) throw new Error("required character model is missing");
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.arrayBuffer();
  }

  private applyAlignment(arena: LoadedArena): void {
    const apply = (node: TransformNode, transform: MatchArenaTransform) => {
      node.position.set(...transform.position);
      node.scaling.set(...transform.scaling);
      node.rotationQuaternion = new Quaternion(...transform.rotationQuaternion).normalize();
    };
    for (const name of Object.keys(this.preset.groups) as MatchArenaGroup[]) {
      const node = new TransformNode(`match-${name}`, this.scene);
      apply(node, this.preset.groups[name]);
      this.groups.set(name, node);
    }
    // In the RH scene the ring's glTF loader root is identity. The authored
    // local TRS stays intact when its individual meshes get their B2 parents.
    for (const mesh of arena.ring) {
      if (mesh.name === "__root__") continue;
      const group = matchRingGroup(mesh.name);
      if (!group) throw new Error(`${RING.file}: no B2 group for ${mesh.name}`);
      mesh.parent = this.groups.get(group)!;
    }
    const steps = arena.steps.filter(mesh => mesh.name === "ring-steps");
    this.preset.steps.forEach((placement, index) => apply(steps[index], placement));
    // STAGE-D4: each load's roots and detached billboards follow the wrapper of
    // the load they came from. Stage flares go with the stage-keyed environment;
    // the shared ceiling and its glows keep the stage-invariant ceiling group.
    const billboards = this.preset.detachedBillboards;
    for (const mesh of arena.arena) {
      if (!mesh.parent) mesh.parent = this.groups.get(isLightCard(mesh) ? billboards.arena : "environment")!;
    }
    for (const mesh of arena.ceiling) {
      if (!mesh.parent) mesh.parent = this.groups.get(isLightCard(mesh) ? billboards.ceiling : "ceiling")!;
    }
  }

  private addLights(arena: LoadedArena): void {
    const lighting = this.preset.lighting;
    const ambient = new HemisphericLight("arena-fill", Vector3.Up(), this.scene);
    ambient.intensity = lighting.arenaFill;
    ambient.includedOnlyMeshes = allArenaMeshes(arena).filter(mesh => mesh.getTotalVertices() > 0);

    const primitives = this.characters.primitiveMeshes();
    const fill = new HemisphericLight("wrestler-fill", Vector3.Up(), this.scene);
    fill.intensity = lighting.wrestlerFill;
    fill.groundColor = new Color3(...lighting.wrestlerGround);
    fill.includedOnlyMeshes = primitives;
    const key = new DirectionalLight("wrestler-key", new Vector3(...lighting.wrestlerKeyDirection), this.scene);
    key.intensity = lighting.wrestlerKey;
    key.includedOnlyMeshes = primitives;
    const rim = new DirectionalLight("wrestler-rim", new Vector3(...lighting.wrestlerRimDirection), this.scene);
    rim.intensity = lighting.wrestlerRim;
    rim.diffuse = new Color3(...lighting.wrestlerRimColor);
    rim.includedOnlyMeshes = primitives;
  }
}
