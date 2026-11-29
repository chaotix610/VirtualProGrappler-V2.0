/**
 * In-browser half of babylon_probe.mjs (RAW arena alignment packet). Served by a temporary Vite dev
 * server so the repository's real modules run unchanged: `loadArena` (src/renderer/ArenaLoader.ts),
 * `arenaById` (src/data/arenas.ts), `CombatCharacterRig` / `loadCharacterContainer`
 * (src/renderer/CombatCharacterRig.ts). Nothing here is imported by the app.
 *
 * window.audit(rightHanded)  - loads RAW into a fresh scene and reports roots, mesh world bounds,
 *                              light cards, the glow layer and ArcRotateCamera placement.
 * window.build(spec)         - right-handed match scene: RAW under the candidate wrappers, both
 *                              skinned wrestlers posed from simulation Body channels, lights, camera.
 * window.frame(preset)       - places the camera and reports landmark projection/occlusion.
 * window.lighting(setup)     - switches lights / glow and returns luminance statistics.
 */
import {
  AbstractMesh, ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Matrix,
  MeshBuilder, Quaternion, Ray, Scene, TransformNode, Vector3,
} from "@babylonjs/core";
import type { Light, LinesMesh, Mesh } from "@babylonjs/core";
import { allArenaMeshes, isLightCard, loadArena } from "@/renderer/ArenaLoader";
import type { LoadedArena } from "@/renderer/ArenaLoader";
import { arenaById } from "@/data/arenas";
import { requireAsset } from "@/data/assets";
import { CombatCharacterRig, loadCharacterContainer } from "@/renderer/CombatCharacterRig";

type V3 = [number, number, number];
interface NodeTRS { position: V3; scaling: V3; rotationQuaternion_xyzw?: number[]; quaternion?: number[] }
interface Frame { pose: V3[]; channels: { pelvisRotation: number[]; rotations: number[][]; translations: V3[] } }
interface BuildSpec {
  groups: Record<string, NodeTRS>;          // ring_platform, ring_turnbuckles, ring_ropes_x, ring_ropes_z, environment
  steps?: { position: V3; quaternion: number[]; scaling: V3 }[];  // B candidates: replaces RING_STEPS_PLACEMENTS
  wrestlers: { model: string; frame: Frame }[];
  walls?: { a: [number, number]; b: [number, number]; y: [number, number]; color: V3 }[];
  overlays?: boolean;
}

const canvas = document.getElementById("c") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
let scene: Scene | null = null;
let loaded: LoadedArena | null = null;
let rigs: CombatCharacterRig[] = [];
let camera: ArcRotateCamera | null = null;
let lights: Light[] = [];
const wrappers = new Map<string, TransformNode>();

const v3 = (v: Vector3) => v.asArray().map(x => Math.round(x * 1e6) / 1e6);
const groupOfRingMesh = (name: string) =>
  ["canvas", "apron-north", "apron-south", "apron-east", "apron-west"].includes(name) ? "ring_platform"
    : name.startsWith("turnbuckle") || name.startsWith("ring-post") ? "ring_turnbuckles"
      : name.startsWith("rope-north") || name.startsWith("rope-south") ? "ring_ropes_x" : "ring_ropes_z";

function freshScene(rightHanded: boolean): Scene {
  for (const rig of rigs) rig.dispose();
  rigs = [];
  scene?.dispose();
  wrappers.clear();
  lights = [];
  scene = new Scene(engine);
  scene.useRightHandedSystem = rightHanded;
  scene.clearColor = new Color4(0.05, 0.05, 0.08, 1);
  camera = new ArcRotateCamera("probe-camera", -Math.PI / 2, 1.1, 14, new Vector3(0, 1, 0), scene);
  return scene;
}

function bounds(meshes: AbstractMesh[]) {
  let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of meshes) {
    if (!m.getTotalVertices?.()) continue;
    m.computeWorldMatrix(true);
    const b = m.getBoundingInfo().boundingBox;
    min = Vector3.Minimize(min, b.minimumWorld);
    max = Vector3.Maximize(max, b.maximumWorld);
  }
  return { min: v3(min), max: v3(max) };
}

(window as any).audit = async (rightHanded: boolean) => {
  const s = freshScene(rightHanded);
  new HemisphericLight("probe-light", new Vector3(0, 1, 0), s);
  const arena = arenaById("raw");
  if (!arena) throw new Error("raw arena missing");
  const t0 = performance.now();
  loaded = await loadArena(s, arena);
  const loadMs = performance.now() - t0;
  const groups: Record<string, AbstractMesh[]> = { ring: loaded.ring, steps: loaded.steps, arena: loaded.arena, ceiling: loaded.ceiling };
  const roots = Object.entries(groups).flatMap(([group, list]) => list.filter(m => m.name === "__root__").map(m => ({
    group, position: v3(m.position), scaling: v3(m.scaling),
    rotationQuaternion: m.rotationQuaternion ? [m.rotationQuaternion.x, m.rotationQuaternion.y, m.rotationQuaternion.z, m.rotationQuaternion.w].map(x => Math.round(x * 1e6) / 1e6) : null,
    determinant: Math.round(m.computeWorldMatrix(true).determinant() * 1e6) / 1e6,
  })));
  const meshes = Object.entries(groups).flatMap(([group, list]) => list.filter(m => m.getTotalVertices() > 0).map(m => {
    m.computeWorldMatrix(true);
    const b = m.getBoundingInfo().boundingBox;
    return { group, name: m.name, parent: m.parent?.name ?? null, billboard: m.billboardMode, lightCard: isLightCard(m),
      material: m.material?.name ?? null, min: v3(b.minimumWorld), max: v3(b.maximumWorld) };
  }));
  // Billboards resolve against the active camera at render time.
  s.activeCamera = camera;
  camera!.setTarget(new Vector3(0, 2, 0));
  camera!.alpha = -Math.PI / 2; camera!.beta = 1.2; camera!.radius = 16;
  await s.whenReadyAsync();
  s.render();
  const cards = loaded.ceiling.concat(loaded.arena).filter(m => m.billboardMode !== 0).slice(0, 6).map(m => {
    const w = m.getWorldMatrix();
    const up = Vector3.TransformNormal(new Vector3(0, 1, 0), w).normalize();
    const toCamera = camera!.position.subtract(w.getTranslation()).normalize();
    const normal = Vector3.TransformNormal(new Vector3(0, 0, 1), w).normalize();
    return { name: m.name, parent: m.parent?.name ?? null, worldTranslation: v3(w.getTranslation()), worldUp: v3(up),
      normalDotToCamera: Math.round(Vector3.Dot(normal, toCamera) * 1e4) / 1e4 };
  });
  const cams = [Math.PI / 2, -Math.PI / 2].map(alpha => {
    const c = new ArcRotateCamera("cam-test", alpha, 1.0, 10, new Vector3(0, 1, 0), s);
    c.computeWorldMatrix(true);
    const out = { alpha, beta: 1.0, radius: 10, position: v3(c.position) };
    c.dispose();
    return out;
  });
  const glow = s.getGlowLayerByName("lightCardBloom");
  return {
    rightHanded, loadMs: Math.round(loadMs), roots, meshCounts: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])),
    warnings: loaded.warnings, meshes, billboardCards: cards, arcRotateCameras: cams,
    glowLayer: glow ? { name: glow.name, intensity: glow.intensity, kernel: (glow as any)._options?.blurKernelSize ?? null } : null,
    groupBounds: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, bounds(v)])),
  };
};

function wrapper(name: string, trs: NodeTRS): TransformNode {
  const node = new TransformNode(`match-${name}`, scene!);
  node.position.set(...trs.position);
  node.scaling.set(...trs.scaling);
  const q = trs.rotationQuaternion_xyzw ?? trs.quaternion ?? [0, 0, 0, 1];
  node.rotationQuaternion = new Quaternion(q[0], q[1], q[2], q[3]);
  wrappers.set(name, node);
  return node;
}

/** The match-scene adjustment under test: parent the loaded RAW meshes to per-group wrappers. */
function applyWrappers(spec: BuildSpec): Record<string, number> {
  const counts: Record<string, number> = {};
  const nodes = Object.fromEntries(Object.entries(spec.groups).map(([k, v]) => [k, wrapper(k, v)]));
  const parent = (mesh: AbstractMesh, group: string) => { mesh.parent = nodes[group]; counts[group] = (counts[group] ?? 0) + 1; };
  for (const mesh of loaded!.ring) if (mesh.name !== "__root__") parent(mesh, groupOfRingMesh(mesh.name));
  if (spec.steps) {
    const steps = loaded!.steps.filter(m => m.name === "ring-steps");
    steps.forEach((mesh, i) => {
      const t = spec.steps![i];
      mesh.position.set(...t.position);
      mesh.rotationQuaternion = new Quaternion(t.quaternion[0], t.quaternion[1], t.quaternion[2], t.quaternion[3]);
      mesh.scaling.set(...t.scaling);
      counts.steps = (counts.steps ?? 0) + 1;
    });
  } else {
    for (const mesh of loaded!.steps) if (!mesh.parent) parent(mesh, "environment");
  }
  // Roots (__root__) and the light cards ArenaLoader detached for billboarding (parent null).
  for (const mesh of [...loaded!.arena, ...loaded!.ceiling]) if (!mesh.parent) parent(mesh, "environment");
  return counts;
}

(window as any).build = async (spec: BuildSpec) => {
  const s = freshScene(true);
  loaded = await loadArena(s, arenaById("raw")!);
  const counts = applyWrappers(spec);
  for (const [slot, w] of spec.wrestlers.entries()) {
    const container = await loadCharacterContainer(s, requireAsset(w.model));
    const rig = CombatCharacterRig.instantiate(container, slot);
    const pose = w.frame.pose.map(([x, y, z]) => ({ x, y, z }));
    const body = {
      pose, previousPose: pose, previousPoseChannels: undefined,
      poseChannels: {
        pelvisRotation: w.frame.channels.pelvisRotation, rotations: w.frame.channels.rotations,
        translations: w.frame.channels.translations.map(([x, y, z]) => ({ x, y, z })),
      },
    };
    if (!rig.applyPose(body as any, 1)) throw new Error("pose rejected");
    rig.setVisible(true);
    rigs.push(rig);
  }
  if (spec.walls?.length) {
    for (const [i, wall] of spec.walls.entries()) {
      const lines = MeshBuilder.CreateLineSystem(`sim-wall-${i}`, { lines: [
        [new Vector3(wall.a[0], wall.y[0], wall.a[1]), new Vector3(wall.b[0], wall.y[0], wall.b[1])],
        [new Vector3(wall.a[0], wall.y[1], wall.a[1]), new Vector3(wall.b[0], wall.y[1], wall.b[1])],
        [new Vector3(wall.a[0], wall.y[0], wall.a[1]), new Vector3(wall.a[0], wall.y[1], wall.a[1])],
      ] }, s) as LinesMesh;
      lines.color = new Color3(...wall.color);
      lines.renderingGroupId = 1;
      lines.isPickable = false;
    }
  }
  await s.whenReadyAsync();
  const probe = (name: string) => s.meshes.filter(m => m.name === name);
  return {
    counts, warnings: loaded.warnings,
    world: {
      canvas: bounds(probe("canvas")), ropeNorthTop: bounds(probe("rope-north-top")), postNW: bounds(probe("ring-post-nw")),
      padNWTop: bounds(probe("turnbuckle-pad-nw-top")), steps: loaded.steps.filter(m => m.name === "ring-steps").map(m => bounds([m])),
      barricade: bounds(probe("ringside_barricade")), floor: bounds(probe("floor_ringside")), stage: bounds(probe("stage")),
      centerScreen: bounds(probe("center_screen")), ceilingTruss: bounds(probe("ceiling_truss_lower")),
      glow01: (() => { const m = probe("glow_01")[0]; return m ? v3(m.getAbsolutePosition()) : null; })(),
      wrestlerJoints: rigs.map(rig => rig.joints.map(node => { node.computeWorldMatrix(true); return v3(node.getAbsolutePosition()); })),
    },
  };
};

const characterMeshes = () => rigs.flatMap(r => r.meshes as Mesh[]);

(window as any).frame = (preset: { alpha: number; beta: number; radius: number; target: V3; fov?: number; points?: Record<string, V3> }) => {
  const s = scene!;
  const c = camera!;
  c.lowerRadiusLimit = c.upperRadiusLimit = null; c.lowerBetaLimit = 0.01; c.upperBetaLimit = Math.PI - 0.01;
  // setTarget() rebuilds alpha/beta/radius from the current position, so it must come first.
  c.setTarget(new Vector3(...preset.target));
  c.alpha = preset.alpha; c.beta = preset.beta; c.radius = preset.radius;
  c.fov = preset.fov ?? 0.8; c.minZ = 0.1; c.maxZ = 400;
  s.activeCamera = c;
  c.computeWorldMatrix(true);
  s.render();
  const w = engine.getRenderWidth(), h = engine.getRenderHeight();
  const transform = s.getTransformMatrix();
  const viewport = c.viewport.toGlobal(w, h);
  const project = (p: Vector3) => {
    const q = Vector3.Project(p, Matrix.IdentityReadOnly, transform, viewport);
    return [Math.round(q.x / w * 1e4) / 1e4, Math.round(q.y / h * 1e4) / 1e4, Math.round(q.z * 1e4) / 1e4];
  };
  const pickable = (m: AbstractMesh) => m.isEnabled() && m.isVisible && !isLightCard(m) && !(m as any).color && m.getTotalVertices() > 0;
  const occluded = (p: Vector3, ignore: Set<AbstractMesh>) => {
    const dir = p.subtract(c.position);
    const len = dir.length();
    const hit = s.pickWithRay(new Ray(c.position, dir.normalize(), len), m => pickable(m) && !ignore.has(m));
    return hit?.hit && hit.distance < len - 0.02 ? hit.pickedMesh?.name ?? true : false;
  };
  const report: Record<string, unknown> = { cameraPosition: v3(c.position) };
  const chars = new Set<AbstractMesh>(characterMeshes());
  rigs.forEach((rig, i) => {
    // Skinned-mesh bounding boxes do not follow the posed joints (packet §7 gotcha), so frame on the joints.
    const joints = rig.joints.map(node => { node.computeWorldMatrix(true); return node.getAbsolutePosition().clone(); });
    const lo = joints.reduce((a, b) => Vector3.Minimize(a, b)).subtractFromFloats(0.15, 0.15, 0.15);
    const hi = joints.reduce((a, b) => Vector3.Maximize(a, b)).addInPlaceFromFloats(0.15, 0.2, 0.15);
    const corners = [0, 1].flatMap(xi => [0, 1].flatMap(yi => [0, 1].map(zi => new Vector3(xi ? hi.x : lo.x, yi ? hi.y : lo.y, zi ? hi.z : lo.z))));
    const head = joints[4].add(new Vector3(0, 0.1, 0));
    const feet = Vector3.Center(joints[7], joints[14]);
    report[`wrestler${i + 1}`] = { box: [v3(lo), v3(hi)], boxScreen: corners.map(project), head: project(head), feet: project(feet),
      headOccludedBy: occluded(head, chars), feetOccludedBy: occluded(feet, chars) };
  });
  for (const [name, p] of Object.entries(preset.points ?? {})) {
    const v = new Vector3(...p);
    report[name] = { screen: project(v), occludedBy: occluded(v, chars) };
  }
  return report;
};

async function pixels(): Promise<Uint8Array> {
  return (await engine.readPixels(0, 0, engine.getRenderWidth(), engine.getRenderHeight())) as Uint8Array;
}

(window as any).lighting = async (setup: { name: string; key?: V3; glow?: boolean; overlays?: boolean }) => {
  const s = scene!;
  for (const l of lights) l.dispose();
  lights = [];
  const chars = characterMeshes();
  const arena = loaded ? allArenaMeshes(loaded) : [];
  const keyDir = new Vector3(...(setup.key ?? [0.35, -0.8, -0.6]));
  const setupB = (only?: AbstractMesh[]) => {
    const fill = new HemisphericLight(`fill-${setup.name}`, new Vector3(0, 1, 0), s);
    fill.intensity = 0.55; fill.groundColor = new Color3(0.35, 0.35, 0.35);
    const key = new DirectionalLight(`key-${setup.name}`, keyDir, s);
    key.intensity = 1.6;
    if (only) { fill.includedOnlyMeshes = only; key.includedOnlyMeshes = only; }
    lights.push(fill, key);
  };
  const arenaHemi = (only?: AbstractMesh[]) => {
    const hemi = new HemisphericLight(`arena-${setup.name}`, new Vector3(0, 1, 0), s);
    hemi.intensity = 1.0;
    if (only) hemi.includedOnlyMeshes = only;
    lights.push(hemi);
  };
  if (setup.name === "arena-viewer") arenaHemi();
  else if (setup.name === "setup-b-all") setupB();
  else if (setup.name === "split") { arenaHemi(arena); setupB(chars); }
  else throw new Error(setup.name);
  const glow = s.getGlowLayerByName("lightCardBloom");
  if (glow) glow.isEnabled = setup.glow !== false;
  await s.whenReadyAsync();
  s.render(); s.render();
  const full = await pixels();
  for (const m of chars) m.isVisible = false;
  s.render();
  const empty = await pixels();
  for (const m of chars) m.isVisible = true;
  s.render();
  const luma = (p: Uint8Array, i: number) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];
  let n = 0, sum = 0, dark = 0, clipped = 0, all = 0, allClipped = 0;
  for (let i = 0; i < full.length; i += 4) {
    const y = luma(full, i);
    all += y;
    if (y >= 250) allClipped++;
    if (full[i] !== empty[i] || full[i + 1] !== empty[i + 1] || full[i + 2] !== empty[i + 2]) {
      n++; sum += y; if (y < 40) dark++; if (y >= 250) clipped++;
    }
  }
  const px = full.length / 4;
  return { setup: setup.name, glow: setup.glow !== false, characterPixels: n, characterLumaMean: n ? Math.round(sum / n * 10) / 10 : null,
    characterBelow40: n ? Math.round(dark / n * 1000) / 10 : null, characterClipped: n ? Math.round(clipped / n * 1000) / 10 : null,
    frameLumaMean: Math.round(all / px * 10) / 10, frameClippedPct: Math.round(allClipped / px * 1000) / 10 };
};

(window as any).ready = true;
