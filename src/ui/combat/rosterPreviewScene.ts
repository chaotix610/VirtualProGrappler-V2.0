import { ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Scene, Vector3, type AbstractEngine } from "@babylonjs/core";

export function openRosterPreviewScene(canvas: HTMLCanvasElement): Scene | null {
  let engine: Engine;
  try {
    engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false }, true);
  } catch {
    return null;
  }
  try {
    return createRosterPreviewScene(engine);
  } catch (error) {
    engine.dispose();
    throw error;
  }
}

/** Configure the small roster viewport and its privately owned engine. */
export function createRosterPreviewScene(engine: AbstractEngine): Scene {
  // Keep Babylon's BRDF lookup in RGBD so the material shader decodes it.
  // The preview needs no float render targets, and Babylon's asynchronous
  // conversion can outlive an unmounted preview and use a disposed program.
  const caps = engine.getCaps();
  caps.textureHalfFloatRender = false;
  caps.textureFloatRender = false;

  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(0.06, 0.065, 0.08, 1);
  // The wrestler faces +Z (simulation yaw 0); the camera looks back from +Z.
  const camera = new ArcRotateCamera("roster-preview-camera", Math.PI / 2, 1.38, 3.6, new Vector3(0, 0.95, 0), scene);
  camera.minZ = 0.05;
  camera.fov = 0.7;
  const fill = new HemisphericLight("roster-preview-fill", Vector3.Up(), scene);
  fill.intensity = 0.58;
  fill.groundColor = new Color3(0.22, 0.22, 0.25);
  const key = new DirectionalLight("roster-preview-key", new Vector3(-0.35, -0.8, -0.6), scene);
  key.intensity = 1.4;
  // Cool back light from behind the wrestler toward the +Z camera.
  const rim = new DirectionalLight("roster-preview-rim", new Vector3(0.35, -0.45, 0.82), scene);
  rim.intensity = 0.52;
  rim.diffuse = new Color3(0.88, 0.93, 1);
  return scene;
}
