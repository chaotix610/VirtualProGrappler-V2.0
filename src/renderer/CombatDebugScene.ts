import {
  ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Matrix,
  MeshBuilder, Scene, StandardMaterial, Vector3,
} from "@babylonjs/core";
import type { AssetContainer, LinesMesh } from "@babylonjs/core";
import { requireAsset } from "@/data/assets";
import type { Match } from "@/game/combat/Match";
import type { RingGeometry } from "@/game/combat/geometry";
import { angleDifference, heading } from "@/game/combat/geometry";
import { CombatCharacterRig, interpolatePoint, loadCharacterContainer, METRES_PER_GAME_UNIT } from "./CombatCharacterRig";

export type CharacterStatus = "loading" | "ready" | "missing-channels" | "error";
export interface CombatOverlays { skeleton: boolean; hitBounds: boolean; focus: boolean }

const palette = [
  new Color3(.95, .65, .32), new Color3(.4, .8, 1), new Color3(.65, .95, .55), new Color3(.85, .55, 1),
];

interface PlayerView {
  generation: number;
  path: string;
  rig?: CombatCharacterRig;
  shadersReady: boolean;
  status: CharacterStatus;
  overlays: Partial<Record<keyof CombatOverlays, LinesMesh>>;
  badgeAnchor: Vector3;
  badge?: HTMLElement;
  error?: string;
}

const HIT_CIRCLE_SEGMENTS = 24;

/** A view of committed simulation poses. GLB loads never enter the simulation clock. */
export class CombatDebugScene {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly slots = new Map<number, PlayerView>();
  private readonly containers = new Map<string, Promise<AssetContainer>>();
  private readonly loaded = new Set<AssetContainer>();
  private readonly resize: ResizeObserver;
  private readonly badgePosition = new Vector3();
  private readonly badgeWorld = Matrix.Identity();
  private disposed = false;
  private radii?: readonly number[];
  overlays: CombatOverlays = { skeleton: false, hitBounds: false, focus: true };

  constructor(
    canvas: HTMLCanvasElement, geometry: RingGeometry, private readonly parents: readonly number[],
    private readonly match: () => Match, private readonly onStatus: (slot: number, status: CharacterStatus) => void,
  ) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.clearColor = new Color4(.055, .075, .1, 1);
    this.camera = new ArcRotateCamera("combat-camera", Math.PI / 2, 1.04, 8.5, new Vector3(0, 1.2, 0), this.scene);
    this.camera.lowerRadiusLimit = 4;
    this.camera.upperRadiusLimit = 15;
    this.camera.attachControl(canvas, true);

    const fill = new HemisphericLight("combat-fill", new Vector3(0, 1, 0), this.scene);
    fill.intensity = .55;
    fill.groundColor = new Color3(.35, .35, .35);
    const key = new DirectionalLight("combat-key", new Vector3(.35, -.8, -.6), this.scene);
    key.intensity = 1.6;

    const ground = MeshBuilder.CreateGround("mat", { width: 4.6, height: 4.6 }, this.scene);
    ground.position.y = geometry.matHeight * METRES_PER_GAME_UNIT;
    const material = new StandardMaterial("mat-color", this.scene);
    material.diffuseColor = new Color3(.16, .23, .29);
    material.specularColor = Color3.Black();
    material.backFaceCulling = false;
    ground.material = material;
    const lines: Vector3[][] = [];
    for (const wall of geometry.walls) {
      for (const height of [wall.yMin, wall.yMax]) {
        lines.push([new Vector3(wall.a.x / 100, height / 100, wall.a.z / 100), new Vector3(wall.b.x / 100, height / 100, wall.b.z / 100)]);
      }
    }
    for (const point of geometry.corners) {
      lines.push([new Vector3(point.x / 100, point.y / 100, point.z / 100), new Vector3(point.x / 100, 2.2, point.z / 100)]);
    }
    const boundary = MeshBuilder.CreateLineSystem("ring-bounds", { lines }, this.scene);
    boundary.color = new Color3(.6, .7, .8);
    this.resize = new ResizeObserver(() => this.engine.resize());
    this.resize.observe(canvas);
  }

  setHitRadii(radii: readonly number[]): void { this.radii = radii; }

  async setModel(index: number, path: string, badge?: HTMLElement): Promise<void> {
    if (this.disposed) return;
    let slot = this.slots.get(index);
    if (!slot) {
      slot = { generation: 0, path, shadersReady: false, status: "loading", overlays: {}, badgeAnchor: new Vector3(), badge };
      this.slots.set(index, slot);
    }
    if (badge) {
      slot.badge = badge;
      badge.style.setProperty("--player-color", palette[index].toHexString());
    }
    const generation = ++slot.generation;
    slot.rig?.dispose();
    slot.rig = undefined;
    slot.shadersReady = false;
    slot.path = path;
    slot.error = undefined;
    this.updateStatus(index, slot, "loading");
    try {
      const container = await this.getContainer(path);
      if (this.disposed || generation !== slot.generation) return;
      slot.rig = CombatCharacterRig.instantiate(container, index);
    } catch (error) {
      if (this.disposed || generation !== slot.generation) return;
      slot.error = error instanceof Error ? error.message : String(error);
      this.updateStatus(index, slot, "error");
    }
  }

  private getContainer(path: string): Promise<AssetContainer> {
    const cached = this.containers.get(path);
    if (cached) return cached;
    const pending = loadCharacterContainer(this.scene, requireAsset(path)).then(container => {
      if (this.disposed) {
        container.dispose();
        throw new Error("Combat scene disposed");
      }
      this.loaded.add(container);
      return container;
    }).catch(error => {
      this.containers.delete(path);
      throw error;
    });
    this.containers.set(path, pending);
    return pending;
  }

  render(alpha: number): void {
    if (this.disposed) return;
    alpha = Math.max(0, Math.min(1, alpha));
    const match = this.match();
    for (const wrestler of match.wrestlers) {
      const body = wrestler.body;
      const index = wrestler.index;
      const slot = this.slots.get(index);
      if (!body?.pose.length || !slot) continue;
      const rig = slot.rig;
      let skinned = false;
      if (rig) {
        const hasPose = rig.applyPose(body, alpha);
        slot.shadersReady ||= rig.meshes.every(mesh => mesh.isReady(true));
        skinned = hasPose && slot.shadersReady;
        rig.setVisible(skinned);
        this.updateStatus(index, slot, !hasPose ? "missing-channels" : skinned ? "ready" : "loading");
      }

      const point = (joint: number): Vector3 => {
        if (skinned) {
          const node = rig!.joints[joint];
          node.computeWorldMatrix(true);
          return node.getAbsolutePosition();
        }
        const current = body.pose[joint];
        const position = new Vector3();
        interpolatePoint(body.previousPose[joint] ?? current, current, alpha, position);
        return position.scaleInPlace(METRES_PER_GAME_UNIT);
      };
      const pelvis = point(0);
      if (slot.badge) {
        const head = body.pose.length > 4 ? point(4) : pelvis;
        slot.badgeAnchor.set(head.x, Math.max(head.y, pelvis.y) + .27, head.z);
      }
      const showSkeleton = this.overlays.skeleton || !skinned;
      if (showSkeleton || this.overlays.hitBounds && this.radii) {
        const points = body.pose.map((_, joint) => point(joint));
        this.drawLines(slot, index, "skeleton", showSkeleton
          ? this.parents.flatMap((parent, joint) => points[parent] && points[joint] ? [[points[parent], points[joint]]] : [])
          : undefined);
        this.drawLines(slot, index, "hitBounds", this.overlays.hitBounds && this.radii
          ? points.map((position, joint) => this.hitCircle(position, this.radii![joint] * METRES_PER_GAME_UNIT))
          : undefined);
      } else {
        this.drawLines(slot, index, "skeleton");
        this.drawLines(slot, index, "hitBounds");
      }

      const target = body.focus?.body;
      const focused = target?.pose[0];
      if (this.overlays.focus) {
        const poseAlpha = skinned && !body.previousPoseChannels ? 1 : alpha;
        const direction = heading(body.previousPoseYaw + angleDifference(body.poseYaw, body.previousPoseYaw) * poseAlpha);
        const targetPoint = new Vector3();
        if (focused) {
          const targetRig = this.slots.get(body.focus!.index)?.rig;
          const targetAlpha = targetRig && target?.poseChannels && !target.previousPoseChannels ? 1 : alpha;
          interpolatePoint(target?.previousPose[0] ?? focused, focused, targetAlpha, targetPoint);
          targetPoint.scaleInPlace(METRES_PER_GAME_UNIT);
        } else targetPoint.copyFrom(pelvis);
        this.drawLines(slot, index, "focus", [[pelvis, pelvis.add(new Vector3(direction.x * .65, 0, direction.z * .65))], [pelvis, targetPoint]]);
      } else this.drawLines(slot, index, "focus");
    }
    this.scene.render();
    this.positionBadges();
  }

  private updateStatus(index: number, slot: PlayerView, status: CharacterStatus): void {
    if (slot.status === status) return;
    slot.status = status;
    this.onStatus(index, status);
  }

  private drawLines(slot: PlayerView, index: number, kind: keyof CombatOverlays, lines?: Vector3[][]): void {
    const mesh = slot.overlays[kind];
    if (!lines?.length) {
      mesh?.setEnabled(false);
      return;
    }
    const vertices = lines.reduce((count, line) => count + line.length, 0);
    if (mesh?.getTotalVertices() === vertices) {
      MeshBuilder.CreateLineSystem("", { lines, instance: mesh }, this.scene);
      mesh.setEnabled(true);
    } else {
      mesh?.dispose();
      const created = MeshBuilder.CreateLineSystem(`player-${index + 1}-${kind}`, { lines, updatable: true }, this.scene);
      created.color = palette[index];
      created.alpha = kind === "hitBounds" ? .6 : 1;
      // Draw the anatomical guides after the opaque skin so their centers stay visible.
      if (kind !== "focus") created.renderingGroupId = 1;
      created.alwaysSelectAsActiveMesh = true;
      slot.overlays[kind] = created;
    }
  }

  private hitCircle(center: Vector3, radius: number): Vector3[] {
    return Array.from({ length: HIT_CIRCLE_SEGMENTS + 1 }, (_, i) => {
      const radians = i * 2 * Math.PI / HIT_CIRCLE_SEGMENTS;
      return new Vector3(center.x + radius * Math.cos(radians), center.y, center.z + radius * Math.sin(radians));
    });
  }

  private positionBadges(): void {
    const viewport = this.camera.viewport.toGlobal(this.engine.getRenderWidth(), this.engine.getRenderHeight());
    // Stagger nearby badges vertically so a close pair still has two readable labels.
    const positioned: { x: number; y: number }[] = [];
    for (const slot of this.slots.values()) {
      if (!slot.badge) continue;
      Vector3.ProjectToRef(slot.badgeAnchor, this.badgeWorld, this.scene.getTransformMatrix(), viewport, this.badgePosition);
      const { x, y, z } = this.badgePosition;
      slot.badge.hidden = z < 0 || z > 1 || x < 0 || y < 0 || x > viewport.width || y > viewport.height;
      if (slot.badge.hidden) continue;
      const adjusted = { x, y };
      while (positioned.some(other => Math.abs(other.x - x) < 35 && Math.abs(other.y - adjusted.y) < 24)) adjusted.y -= 24;
      positioned.push(adjusted);
      slot.badge.style.left = `${100 * adjusted.x / viewport.width}%`;
      slot.badge.style.top = `${100 * adjusted.y / viewport.height}%`;
    }
  }

  /** Expensive instrumentation is only reachable from the development sandbox. */
  developmentReadback() {
    if (!import.meta.env.DEV) return;
    return {
      whenReadyAsync: () => this.scene.whenReadyAsync(),
      render: (alpha: number) => this.render(alpha),
      inspect: (includeBounds = false) => {
        const active = new Set(this.scene.getActiveMeshes().data.slice(0, this.scene.getActiveMeshes().length));
        return [...this.slots.entries()].map(([index, slot]) => {
          const rig = slot.rig;
          return {
            index, path: slot.path, status: slot.status, error: slot.error,
            skeletonId: rig?.skeletonId, animationGroupCount: rig?.animationGroupCount,
            jointIds: rig?.joints.map(node => node.uniqueId) ?? [],
            joints: rig?.joints.map(node => node.getAbsolutePosition().asArray()) ?? [],
            primitiveIds: rig?.meshes.map(mesh => mesh.uniqueId) ?? [],
            activePrimitives: rig?.meshes.filter(mesh => active.has(mesh) && mesh.isVisible).length ?? 0,
            overlays: {
              skeleton: slot.overlays.skeleton?.isEnabled() ?? false,
              hitBounds: slot.overlays.hitBounds?.isEnabled() ?? false,
              focus: slot.overlays.focus?.isEnabled() ?? false,
            },
            bounds: includeBounds && rig ? rig.meshes.map(mesh => {
              mesh.refreshBoundingInfo({ applySkeleton: true });
              const box = mesh.getBoundingInfo().boundingBox;
              return { min: box.minimumWorld.asArray(), max: box.maximumWorld.asArray() };
            }) : undefined,
          };
        });
      },
      characterPixels: async () => {
        const visible = [...this.slots.values()].flatMap(slot => slot.rig?.meshes.filter(mesh => mesh.isVisible) ?? []);
        const read = () => this.engine.readPixels(0, 0, this.engine.getRenderWidth(), this.engine.getRenderHeight());
        const withCharacters = read();
        try {
          for (const mesh of visible) mesh.isVisible = false;
          this.scene.render();
          const background = read();
          const drawn = await withCharacters as Uint8Array;
          const empty = await background as Uint8Array;
          let changed = 0;
          for (let i = 0; i < drawn.length; i += 4) {
            if (drawn[i] !== empty[i] || drawn[i + 1] !== empty[i + 1] || drawn[i + 2] !== empty[i + 2]) changed++;
          }
          return changed;
        } finally {
          for (const mesh of visible) mesh.isVisible = true;
          this.scene.render();
        }
      },
    };
  }

  dispose(): void {
    this.disposed = true;
    this.resize.disconnect();
    for (const slot of this.slots.values()) slot.rig?.dispose();
    for (const container of this.loaded) container.dispose();
    this.containers.clear();
    this.loaded.clear();
    this.scene.dispose();
    this.engine.dispose();
  }
}
