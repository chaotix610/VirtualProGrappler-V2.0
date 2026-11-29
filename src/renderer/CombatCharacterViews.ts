import { Color3, MeshBuilder, Vector3, VertexBuffer } from "@babylonjs/core";
import type { AssetContainer, LinesMesh, Scene } from "@babylonjs/core";
import { requireAsset } from "@/data/assets";
import { angleDifference, heading } from "@/game/combat/geometry";
import type { Wrestler } from "@/game/combat/Wrestler";
import {
  CombatCharacterRig, DEFAULT_BLEND_TICKS, interpolatePoint, loadCharacterContainer,
  METRES_PER_GAME_UNIT, validateBlendTicks,
} from "./CombatCharacterRig";

export type CharacterStatus = "loading" | "ready" | "missing-channels" | "error";
export interface CombatOverlays { skeleton: boolean; hitBounds: boolean; focus: boolean }

export interface CombatCharacterViewsOptions {
  /**
   * Draw the gameplay skeleton for a slot that cannot show a skinned pose
   * (default `true`, the development diagnostic). Production scenes pass
   * `false`: a failed model or missing pose channels then throws from
   * `applyPoses` so the host can take its asset-recovery path.
   */
  readonly allowSkeletonFallback?: boolean;
}

export const combatPalette = [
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
  error?: string;
}

const HIT_CIRCLE_SEGMENTS = 24;

/** Imports each model from shared tool-session bytes instead of a second URL request (CHAR-D2). */
export function characterBytesLoader(
  scene: Scene, bytes: (path: string) => Promise<ArrayBuffer>,
): (path: string) => Promise<AssetContainer> {
  return async path => loadCharacterContainer(scene, new Uint8Array(await bytes(path)));
}

function validRadii(radii: readonly number[]): boolean {
  return radii.length === 19 && radii.every(radius => Number.isFinite(radius) && radius >= 0);
}

/** Owns character instances and presentation overlays for a single scene. */
export class CombatCharacterViews {
  private readonly slots = new Map<number, PlayerView>();
  private readonly containers = new Map<string, Promise<AssetContainer>>();
  private readonly readyContainers = new Map<string, AssetContainer>();
  private readonly loaded = new Set<AssetContainer>();
  private disposed = false;
  private _blendTicks = DEFAULT_BLEND_TICKS;
  /** Per-slot game-unit hit radii, independent of any instantiated rig. */
  private readonly radii = new Map<number, readonly number[]>();
  /** Whether a slot without a skinned pose falls back to the gameplay skeleton. */
  readonly allowSkeletonFallback: boolean;
  overlays: CombatOverlays = { skeleton: false, hitBounds: false, focus: false };

  constructor(
    private readonly scene: Scene,
    private readonly parents: readonly number[],
    private readonly onStatus: (index: number, status: CharacterStatus) => void = () => {},
    private readonly loadContainer: (path: string) => Promise<AssetContainer> =
      path => loadCharacterContainer(scene, requireAsset(path)),
    options: CombatCharacterViewsOptions = {},
  ) {
    this.allowSkeletonFallback = options.allowSkeletonFallback ?? true;
  }

  /** The slot's current presentation status, or undefined for an unknown slot. */
  status(index: number): CharacterStatus | undefined { return this.slots.get(index)?.status; }

  /** True when the slot has an instantiated skinned rig. */
  hasRig(index: number): boolean { return Boolean(this.slots.get(index)?.rig); }

  /** The slot's effective hit radii in game units; drawn for skinned and skeleton views alike. */
  setHitRadii(index: number, radii: readonly number[] | undefined): void {
    if (radii === undefined) {
      this.radii.delete(index);
      return;
    }
    if (!validRadii(radii)) throw new RangeError(`P${index + 1} hit radii need nineteen finite non-negative values`);
    this.radii.set(index, radii);
  }

  hitRadii(index: number): readonly number[] | undefined { return this.radii.get(index); }

  /** Configured render-only cross-clip blend duration in simulation ticks (DEV-06, BLEND-D1). */
  get blendTicks(): number { return this._blendTicks; }

  /** Configures render-only cross-clip blend length (`0` disables blending) for all current and future rigs. */
  setBlendTicks(ticks: number): void {
    validateBlendTicks(ticks);
    this._blendTicks = ticks;
    for (const slot of this.slots.values()) slot.rig?.setBlendTicks(ticks);
  }

  /** Clears blend state for one slot or all slots so the next draw is unblended (BLEND-D6). */
  resetBlend(index?: number): void {
    if (index !== undefined) {
      this.slots.get(index)?.rig?.resetBlend();
      return;
    }
    for (const slot of this.slots.values()) slot.rig?.resetBlend();
  }

  /** Imports the model container without touching any slot, for a later atomic commit. */
  async stageModel(path: string): Promise<void> {
    if (this.disposed) throw new Error("Combat scene disposed");
    try {
      await this.getContainer(path);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(detail.includes(path) ? detail : `${path}: ${detail}`, { cause: error });
    }
  }

  /**
   * Synchronously instantiates a staged container and installs its hit radii
   * together (CHAR-D4). If rig validation throws, the slot's previous rig and
   * hit radii remain untouched.
   */
  commitStagedModel(index: number, path: string, radii: readonly number[]): void {
    if (this.disposed) throw new Error("Combat scene disposed");
    if (!validRadii(radii)) throw new RangeError(`P${index + 1} hit radii need nineteen finite non-negative values`);
    const container = this.readyContainers.get(path);
    if (!container) throw new Error(`${path}: model container is not staged`);
    const rig = CombatCharacterRig.instantiate(container, index);
    rig.setBlendTicks(this._blendTicks);
    let slot = this.slots.get(index);
    if (!slot) {
      slot = { generation: 0, path, shadersReady: false, status: "loading", overlays: {}, badgeAnchor: new Vector3() };
      this.slots.set(index, slot);
    }
    slot.generation++;
    slot.rig?.dispose();
    slot.rig = rig;
    slot.shadersReady = false;
    slot.path = path;
    slot.error = undefined;
    this.radii.set(index, radii);
    this.updateStatus(index, slot, "loading");
  }

  /** Shows the per-slot skeleton fallback for a requested model that could not be prepared. */
  failModel(index: number, path: string, error: unknown): void {
    if (this.disposed) return;
    let slot = this.slots.get(index);
    if (!slot) {
      slot = { generation: 0, path, shadersReady: false, status: "loading", overlays: {}, badgeAnchor: new Vector3() };
      this.slots.set(index, slot);
    }
    slot.generation++;
    slot.rig?.dispose();
    slot.rig = undefined;
    slot.shadersReady = false;
    slot.path = path;
    const detail = error instanceof Error ? error.message : String(error);
    slot.error = detail.includes(path) ? detail : `${path}: ${detail}`;
    this.updateStatus(index, slot, "error");
  }

  async setModel(index: number, path: string): Promise<void> {
    if (this.disposed) return;
    let slot = this.slots.get(index);
    if (!slot) {
      slot = { generation: 0, path, shadersReady: false, status: "loading", overlays: {}, badgeAnchor: new Vector3() };
      this.slots.set(index, slot);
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
      const rig = CombatCharacterRig.instantiate(container, index);
      rig.setBlendTicks(this._blendTicks);
      slot.rig = rig;
    } catch (error) {
      if (this.disposed || generation !== slot.generation) return;
      const detail = error instanceof Error ? error.message : String(error);
      slot.error = detail.includes(path) ? detail : `${path}: ${detail}`;
      this.updateStatus(index, slot, "error");
      throw new Error(slot.error, { cause: error });
    }
  }

  private getContainer(path: string): Promise<AssetContainer> {
    const cached = this.containers.get(path);
    if (cached) return cached;
    const pending = Promise.resolve().then(() => this.loadContainer(path)).then(container => {
      if (this.disposed) {
        container.dispose();
        throw new Error("Combat scene disposed");
      }
      this.loaded.add(container);
      this.readyContainers.set(path, container);
      return container;
    }).catch(error => {
      this.containers.delete(path);
      this.readyContainers.delete(path);
      throw error;
    });
    this.containers.set(path, pending);
    return pending;
  }

  applyPoses(wrestlers: readonly Wrestler[], alpha: number, tick?: number): void {
    if (this.disposed) return;
    alpha = Math.max(0, Math.min(1, alpha));
    for (const wrestler of wrestlers) {
      const body = wrestler.body;
      const index = wrestler.index;
      const slot = this.slots.get(index);
      if (!body?.pose.length || !slot) continue;
      const rig = slot.rig;
      let skinned = false;
      if (rig) {
        const hasPose = rig.applyPose(body, alpha, tick);
        slot.shadersReady ||= rig.meshes.every(mesh => mesh.isReady(true));
        skinned = hasPose && slot.shadersReady;
        if (!skinned) rig.resetBlend();
        rig.setVisible(skinned);
        this.updateStatus(index, slot, !hasPose ? "missing-channels" : skinned ? "ready" : "loading");
        if (!hasPose && !this.allowSkeletonFallback) {
          throw new Error(`P${index + 1} ${slot.path}: skinned pose channels are missing`);
        }
      } else if (slot.status === "error" && !this.allowSkeletonFallback) {
        throw new Error(slot.error ?? `P${index + 1} ${slot.path}: skinned model is unavailable`);
      }

      // BLEND-D7: overlays always draw gameplay truth from Body.pose, never the blended rig joints.
      const gameplayPoint = (joint: number): Vector3 => {
        const current = body.pose[joint];
        const position = new Vector3();
        interpolatePoint(body.previousPose[joint] ?? current, current, alpha, position);
        return position.scaleInPlace(METRES_PER_GAME_UNIT);
      };
      const pelvis = gameplayPoint(0);
      const head = body.pose.length > 4 ? gameplayPoint(4) : pelvis;
      slot.badgeAnchor.set(head.x, Math.max(head.y, pelvis.y) + .27, head.z);
      const showSkeleton = this.overlays.skeleton || (!skinned && this.allowSkeletonFallback);
      const radii = this.overlays.hitBounds ? this.radii.get(index) : undefined;
      if (showSkeleton || radii) {
        const points = body.pose.map((_, joint) => gameplayPoint(joint));
        this.drawLines(slot, index, "skeleton", showSkeleton
          ? this.parents.flatMap((parent, joint) => points[parent] && points[joint] ? [[points[parent], points[joint]]] : [])
          : undefined);
        // Game centimetres become world metres only at this presentation boundary.
        this.drawLines(slot, index, "hitBounds", radii
          ? points.map((position, joint) => this.hitCircle(position, radii[joint] * METRES_PER_GAME_UNIT))
          : undefined);
      } else {
        this.drawLines(slot, index, "skeleton");
        this.drawLines(slot, index, "hitBounds");
      }

      const target = body.focus?.body;
      const focused = target?.pose[0];
      if (this.overlays.focus) {
        const direction = heading(body.previousPoseYaw + angleDifference(body.poseYaw, body.previousPoseYaw) * alpha);
        const targetPoint = new Vector3();
        if (focused) {
          interpolatePoint(target?.previousPose[0] ?? focused, focused, alpha, targetPoint);
          targetPoint.scaleInPlace(METRES_PER_GAME_UNIT);
        } else targetPoint.copyFrom(pelvis);
        this.drawLines(slot, index, "focus", [[pelvis, pelvis.add(new Vector3(direction.x * .65, 0, direction.z * .65))], [pelvis, targetPoint]]);
      } else this.drawLines(slot, index, "focus");
    }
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
      created.color = combatPalette[index];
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

  /** World-space radius of each drawn hit circle, measured from the overlay's own vertices. */
  private drawnHitCircles(slot: PlayerView): number[] | null {
    const mesh = slot.overlays.hitBounds;
    if (!mesh?.isEnabled()) return null;
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!positions) return null;
    const world = mesh.computeWorldMatrix(true);
    const points = Array.from({ length: positions.length / 3 }, (_, i) =>
      Vector3.TransformCoordinatesFromFloatsToRef(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2], world, new Vector3()));
    const stride = HIT_CIRCLE_SEGMENTS + 1;
    return Array.from({ length: Math.floor(points.length / stride) }, (_, circle) => {
      const ring = points.slice(circle * stride, circle * stride + HIT_CIRCLE_SEGMENTS);
      const center = ring.reduce((sum, point) => sum.addInPlace(point), new Vector3()).scaleInPlace(1 / ring.length);
      return Vector3.Distance(ring[0], center);
    });
  }

  badgeAnchor(index: number): Vector3 | undefined { return this.slots.get(index)?.badgeAnchor; }

  primitiveMeshes() {
    return [...this.slots.values()].flatMap(slot => slot.rig?.meshes ?? []);
  }

  inspect(includeBounds = false) {
    const active = new Set(this.scene.getActiveMeshes().data.slice(0, this.scene.getActiveMeshes().length));
    return [...this.slots.entries()].map(([index, slot]) => {
      const rig = slot.rig;
      return {
        index, path: slot.path, status: slot.status, error: slot.error,
        skeletonId: rig?.skeletonId, animationGroupCount: rig?.animationGroupCount,
        blending: rig?.isBlending ?? false,
        blendTicks: rig?.blendTicks ?? this._blendTicks,
        jointIds: rig?.joints.map(node => node.uniqueId) ?? [],
        joints: rig?.joints.map(node => {
          node.computeWorldMatrix(true);
          return node.getAbsolutePosition().asArray();
        }) ?? [],
        primitiveIds: rig?.meshes.map(mesh => mesh.uniqueId) ?? [],
        activePrimitives: rig?.meshes.filter(mesh => active.has(mesh) && mesh.isVisible).length ?? 0,
        overlays: {
          skeleton: slot.overlays.skeleton?.isEnabled() ?? false,
          hitBounds: slot.overlays.hitBounds?.isEnabled() ?? false,
          focus: slot.overlays.focus?.isEnabled() ?? false,
        },
        /** The slot's effective game-unit vector, present with or without a rig. */
        hitRadii: this.radii.get(index) ?? null,
        /** Drawn circle radii in world metres (`hitRadii × 0.01`) while Hit Bounds is shown. */
        hitCircles: this.drawnHitCircles(slot),
        bounds: includeBounds && rig ? rig.meshes.map(mesh => {
          mesh.refreshBoundingInfo({ applySkeleton: true });
          const box = mesh.getBoundingInfo().boundingBox;
          return { min: box.minimumWorld.asArray(), max: box.maximumWorld.asArray() };
        }) : undefined,
      };
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const slot of this.slots.values()) {
      slot.rig?.dispose();
      for (const overlay of Object.values(slot.overlays)) overlay.dispose();
    }
    for (const container of this.loaded) container.dispose();
    this.slots.clear();
    this.radii.clear();
    this.containers.clear();
    this.readyContainers.clear();
    this.loaded.clear();
  }
}
