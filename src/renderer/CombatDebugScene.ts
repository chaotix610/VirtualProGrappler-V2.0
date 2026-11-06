/**
 * Babylon.js renderer module. Teaching focus: how domain state and asset definitions become a scene while the simulation remains renderer-independent.
 * File: src/renderer/CombatDebugScene.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import { ArcRotateCamera, Color3, Color4, Engine, HemisphericLight, MeshBuilder, Scene, StandardMaterial, Vector3 } from "@babylonjs/core";
import type { LinesMesh } from "@babylonjs/core";
import type { Match } from "@/game/combat/Match";
import type { RingGeometry, Vec3 } from "@/game/combat/geometry";
import { angleDifference, heading } from "@/game/combat/geometry";

/** A view of numeric simulation poses; this scene never advances gameplay. */
export class CombatDebugScene {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly players = new Map<number, LinesMesh>();
  private readonly resize: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, geometry: RingGeometry, private readonly parents: readonly number[], private readonly match: () => Match) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.clearColor = new Color4(.055,.075,.1,1);
    const camera = new ArcRotateCamera("combat-camera", -Math.PI/2, 1.04, 8.5, new Vector3(0,1.2,0), this.scene);
    camera.lowerRadiusLimit = 4; camera.upperRadiusLimit = 15;
    camera.attachControl(canvas,true);
    new HemisphericLight("combat-light", new Vector3(0,1,0), this.scene);
    const ground = MeshBuilder.CreateGround("mat", { width: 4.6, height: 4.6 }, this.scene);
    ground.position.y = geometry.matHeight / 100;
    const material = new StandardMaterial("mat-color",this.scene);
    material.diffuseColor = new Color3(.16,.23,.29); material.specularColor = Color3.Black(); material.backFaceCulling=false;
    ground.material = material;
    const lines: Vector3[][] = [];
    for (const wall of geometry.walls) {
      for (const height of [wall.yMin,wall.yMax]) lines.push([new Vector3(wall.a.x/100,height/100,wall.a.z/100), new Vector3(wall.b.x/100,height/100,wall.b.z/100)]);
    }
    for (const point of geometry.corners) lines.push([new Vector3(point.x/100,point.y/100,point.z/100),new Vector3(point.x/100,2.2,point.z/100)]);
    const boundary = MeshBuilder.CreateLineSystem("ring-bounds",{ lines },this.scene);
    boundary.color = new Color3(.6,.7,.8);
    this.resize = new ResizeObserver(() => this.engine.resize());
    this.resize.observe(canvas);
  }

  render(alpha: number): void {
    const match = this.match();
    for (const wrestler of match.wrestlers) {
      const b = wrestler.body;
      if (!b || !b.pose.length) continue;
      const point = (joint: number): Vector3 => {
        const current = b.pose[joint], previous = b.previousPose[joint] ?? current;
        return this.interpolate(previous,current,alpha);
      };
      const lines = this.parents.flatMap((parent,joint) => parent < 0 ? [] : [[point(parent),point(joint)]]);
      const pelvis = point(0);
      const direction = heading(b.previousYaw+angleDifference(b.yaw,b.previousYaw)*alpha);
      lines.push([pelvis.clone(),pelvis.add(new Vector3(direction.x*.65,0,direction.z*.65))]);
      const target = b.focus?.body;
      const focused = target?.pose[0];
      const targetPoint = focused ? this.interpolate(target!.previousPose[0] ?? focused,focused,alpha) : pelvis.clone();
      lines.push([pelvis.clone(),targetPoint]);
      const instance = this.players.get(wrestler.index);
      if (instance) MeshBuilder.CreateLineSystem("",{ lines,instance },this.scene);
      else {
        const mesh = MeshBuilder.CreateLineSystem(`player-${wrestler.index}`,{ lines,updatable:true },this.scene);
        mesh.color = [new Color3(.95,.65,.32),new Color3(.4,.8,1),new Color3(.65,.95,.55),new Color3(.85,.55,1)][wrestler.index%4];
        this.players.set(wrestler.index,mesh);
      }
    }
    this.scene.render();
  }

  dispose(): void { this.resize.disconnect(); this.scene.dispose(); this.engine.dispose(); }

  private interpolate(previous: Vec3, current: Vec3, alpha: number): Vector3 {
    return new Vector3((previous.x+(current.x-previous.x)*alpha)/100,(previous.y+(current.y-previous.y)*alpha)/100,(previous.z+(current.z-previous.z)*alpha)/100);
  }
}
