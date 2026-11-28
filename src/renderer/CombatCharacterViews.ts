import { Color3, MeshBuilder, Vector3 } from "@babylonjs/core";
import type { AssetContainer, LinesMesh, Scene } from "@babylonjs/core";
import { requireAsset } from "@/data/assets";
import { angleDifference, heading } from "@/game/combat/geometry";
import type { Wrestler } from "@/game/combat/Wrestler";
import { CombatCharacterRig, interpolatePoint, loadCharacterContainer, METRES_PER_GAME_UNIT } from "./CombatCharacterRig";

export type CharacterStatus = "loading" | "ready" | "missing-channels" | "error";
export interface CombatOverlays { skeleton: boolean; hitBounds: boolean; focus: boolean }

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

/** Owns character instances and presentation overlays for a single scene. */
export class CombatCharacterViews {
  private readonly slots = new Map<number, PlayerView>();
  private readonly containers = new Map<string, Promise<AssetContainer>>();
  private readonly loaded = new Set<AssetContainer>();
  private disposed = false;
  private radii?: readonly number[];
  overlays: CombatOverlays = { skeleton: false, hitBounds: false, focus: false };

  constructor(
    private readonly scene: Scene,
    private readonly parents: readonly number[],
    private readonly onStatus: (index: number, status: CharacterStatus) => void = () => {},
    private readonly loadContainer: (path: string) => Promise<AssetContainer> =
      path => loadCharacterContainer(scene, requireAsset(path)),
  ) {}

  setHitRadii(radii: readonly number[]): void { this.radii = radii; }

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
      slot.rig = CombatCharacterRig.instantiate(container, index);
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
      return container;
    }).catch(error => {
      this.containers.delete(path);
      throw error;
    });
    this.containers.set(path, pending);
    return pending;
  }

  applyPoses(wrestlers: readonly Wrestler[], alpha: number): void {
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
      const head = body.pose.length > 4 ? point(4) : pelvis;
      slot.badgeAnchor.set(head.x, Math.max(head.y, pelvis.y) + .27, head.z);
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
    this.containers.clear();
    this.loaded.clear();
  }
}
