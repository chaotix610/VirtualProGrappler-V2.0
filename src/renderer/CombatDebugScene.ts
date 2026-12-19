import {
  ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Matrix,
  MeshBuilder, Scene, StandardMaterial, Vector3,
} from "@babylonjs/core";
import type { Match } from "@/game/combat/Match";
import type { RingGeometry } from "@/game/combat/geometry";
import { METRES_PER_GAME_UNIT } from "./CombatCharacterRig";
import {
  characterBytesLoader, CombatCharacterViews, combatPalette, type CharacterStatus, type CombatOverlays,
} from "./CombatCharacterViews";

export type { CharacterStatus, CombatOverlays } from "./CombatCharacterViews";

/** A view of committed simulation poses. GLB loads never enter the simulation clock. */
export class CombatDebugScene {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly characters: CombatCharacterViews;
  private readonly badges = new Map<number, HTMLElement>();
  private readonly resize: ResizeObserver;
  private readonly badgePosition = new Vector3();
  private readonly badgeWorld = Matrix.Identity();
  private lastMatch?: Match;
  private disposed = false;
  get overlays(): CombatOverlays { return this.characters.overlays; }
  set overlays(value: CombatOverlays) { this.characters.overlays = value; }
  get blendTicks(): number { return this.characters.blendTicks; }

  constructor(
    canvas: HTMLCanvasElement, geometry: RingGeometry, parents: readonly number[],
    private readonly match: () => Match, onStatus: (slot: number, status: CharacterStatus) => void,
    /** Shared tool-session GLB bytes; without it each scene fetches model URLs itself. */
    modelBytes?: (path: string) => Promise<ArrayBuffer>,
  ) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.characters = new CombatCharacterViews(this.scene, parents, onStatus,
      modelBytes && characterBytesLoader(this.scene, modelBytes));
    this.overlays.focus = true;
    this.scene.clearColor = new Color4(.055, .075, .1, 1);
    this.camera = new ArcRotateCamera("combat-camera", Math.PI / 2, 1.04, 8.5, new Vector3(0, 1.2, 0), this.scene);
    this.camera.lowerRadiusLimit = 4;
    this.camera.upperRadiusLimit = 15;
    this.camera.attachControl(canvas, true);

    const fill = new HemisphericLight("combat-fill", new Vector3(0, 1, 0), this.scene);
    fill.intensity = .55;
    fill.groundColor = new Color3(.24, .24, .26);
    const key = new DirectionalLight("combat-key", new Vector3(.35, -.8, -.6), this.scene);
    key.intensity = 1.6;
    // Cool back light toward the +Z camera; the mat and ring lines keep their old lighting.
    const rim = new DirectionalLight("combat-rim", new Vector3(-.35, -.45, .82), this.scene);
    rim.intensity = .5;
    rim.diffuse = new Color3(.88, .93, 1);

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
    rim.excludedMeshes.push(ground, boundary);
    this.resize = new ResizeObserver(() => this.engine.resize());
    this.resize.observe(canvas);
  }

  setHitRadii(index: number, radii: readonly number[] | undefined): void { this.characters.setHitRadii(index, radii); }
  setBlendTicks(ticks: number): void { this.characters.setBlendTicks(ticks); }
  resetBlend(index?: number): void { this.characters.resetBlend(index); }

  /** Imports a model for a later atomic swap; the slot keeps its current rig meanwhile. */
  stageModel(path: string): Promise<void> {
    return this.disposed ? Promise.reject(new Error("Combat scene disposed")) : this.characters.stageModel(path);
  }

  /** Synchronously commits a staged rig and its hit radii together (CHAR-D4). */
  commitStagedModel(index: number, path: string, radii: readonly number[], badge?: HTMLElement): void {
    if (this.disposed) throw new Error("Combat scene disposed");
    this.characters.commitStagedModel(index, path, radii);
    if (badge) {
      this.badges.set(index, badge);
      badge.style.setProperty("--player-color", combatPalette[index].toHexString());
    }
  }

  /** Shows the slot's skeleton fallback and names the failed requested model. */
  failModel(index: number, path: string, error: unknown): void {
    if (!this.disposed) this.characters.failModel(index, path, error);
  }

  async setModel(index: number, path: string, badge?: HTMLElement): Promise<void> {
    if (this.disposed) return;
    if (badge) {
      this.badges.set(index, badge);
      badge.style.setProperty("--player-color", combatPalette[index].toHexString());
    }
    // The sandbox reports a model error through its status UI and keeps the wire rig.
    await this.characters.setModel(index, path).catch(() => {});
  }

  render(alpha: number): void {
    if (this.disposed) return;
    const match = this.match();
    if (this.lastMatch && this.lastMatch !== match) this.characters.resetBlend();
    this.lastMatch = match;
    this.characters.applyPoses(match.wrestlers, alpha, match.tick);
    this.scene.render();
    this.positionBadges();
  }

  private positionBadges(): void {
    const viewport = this.camera.viewport.toGlobal(this.engine.getRenderWidth(), this.engine.getRenderHeight());
    // Stagger nearby badges vertically so a close pair still has two readable labels.
    const positioned: { x: number; y: number }[] = [];
    for (const [index, badge] of this.badges) {
      const anchor = this.characters.badgeAnchor(index);
      if (!anchor) continue;
      Vector3.ProjectToRef(anchor, this.badgeWorld, this.scene.getTransformMatrix(), viewport, this.badgePosition);
      const { x, y, z } = this.badgePosition;
      badge.hidden = z < 0 || z > 1 || x < 0 || y < 0 || x > viewport.width || y > viewport.height;
      if (badge.hidden) continue;
      const adjusted = { x, y };
      while (positioned.some(other => Math.abs(other.x - x) < 35 && Math.abs(other.y - adjusted.y) < 24)) adjusted.y -= 24;
      positioned.push(adjusted);
      badge.style.left = `${100 * adjusted.x / viewport.width}%`;
      badge.style.top = `${100 * adjusted.y / viewport.height}%`;
    }
  }

  /** Expensive instrumentation is only reachable from the development sandbox. */
  developmentReadback() {
    if (!import.meta.env.DEV) return;
    return {
      whenReadyAsync: () => this.scene.whenReadyAsync(),
      render: (alpha: number) => this.render(alpha),
      inspect: (includeBounds = false) => this.characters.inspect(includeBounds),
      blendTicks: () => this.blendTicks,
      setBlendTicks: (ticks: number) => this.setBlendTicks(ticks),
      resetBlend: (index?: number) => this.resetBlend(index),
      characterPixels: async () => {
        const visible = this.characters.primitiveMeshes().filter(mesh => mesh.isVisible);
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
    this.characters.dispose();
    this.badges.clear();
    this.scene.dispose();
    this.engine.dispose();
  }
}
