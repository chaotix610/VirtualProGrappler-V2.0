/**
 * In-browser half of babylon_probe.mjs (multi-stage arena alignment packet). Served by a temporary Vite dev server so
 * the repository's real modules run unchanged: `loadArena` (strict, static light cards: MatchArenaScene's options),
 * `arenaById`, `CombatCharacterRig`, `matchRingGroup`, `MATCH_STEPS`, `RAW_MATCH_ARENA_PRESET`. Nothing here is imported
 * by the app.
 *
 * window.build(spec)      - right-handed match scene: an arena under the proposed stage-keyed wrappers (ring groups B2,
 *                           environment per stage, stage-invariant ceiling), both skinned wrestlers posed from sim Body
 *                           channels, optional sim-wall overlay, split lighting D exactly as MatchArenaScene.addLights.
 * window.frame(preset)    - places the ArcRotateCamera and reports wrestler / landmark projection and occlusion.
 * window.lighting(setup)  - switches lights / glow and returns luminance statistics.
 * window.userImage(path)  - registers a bundled PNG as an imported image; returns its `user-image:<sha256>` ref.
 */
import {
  AbstractMesh, ArcRotateCamera, Color3, Color4, DirectionalLight, Engine, HemisphericLight, Matrix, MeshBuilder, Quaternion,
  Ray, Scene, TransformNode, Vector3,
} from "@babylonjs/core";
import type { Light, LinesMesh, Mesh } from "@babylonjs/core";
import { allArenaMeshes, isLightCard, loadArena } from "@/renderer/ArenaLoader";
import type { LoadedArena } from "@/renderer/ArenaLoader";
import { arenaById, type ArenaData } from "@/data/arenas";
import { requireAsset, resolveAsset } from "@/data/assets";
import { isUserImageRef, userImageId, userImageRef } from "@/data/save/images";
import { CombatCharacterRig, loadCharacterContainer } from "@/renderer/CombatCharacterRig";
import { MATCH_STEPS, matchRingGroup, RAW_MATCH_ARENA_PRESET } from "@/renderer/matchArenaPresets";

type V3 = [number, number, number];
interface TRS { position: V3; scaling: V3; rotationQuaternion: number[] }
interface Frame { pose: V3[]; channels: { pelvisRotation: number[]; rotations: number[][]; translations: V3[] } }
interface BuildSpec {
  arena: string | ArenaData;
  environment: TRS;
  ceiling: TRS;
  wrestlers: { model: string; frame: Frame }[];
  walls?: { a: [number, number]; b: [number, number]; y: [number, number]; color: V3 }[];
}

const canvas = document.getElementById("c") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
let scene: Scene | null = null;
let loaded: LoadedArena | null = null;
let rigs: CombatCharacterRig[] = [];
let camera: ArcRotateCamera | null = null;
let lights: Light[] = [];
const userImages = new Map<string, string>();
const round = (x: number, d = 6) => Math.round(x * 10 ** d) / 10 ** d;
const v3 = (v: Vector3) => v.asArray().map(x => round(x));

const resolver = (value: string): string | null => {
  if (!isUserImageRef(value)) return resolveAsset(value);
  const id = userImageId(value);
  return id ? userImages.get(id) ?? null : null;
};

(window as any).userImage = async (path: string) => {
  const blob = await (await fetch(requireAsset(path))).blob();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  const id = [...digest].map(b => b.toString(16).padStart(2, "0")).join("");
  userImages.set(id, URL.createObjectURL(blob));
  return userImageRef(id);
};

function freshScene(): Scene {
  for (const rig of rigs) rig.dispose();
  rigs = [];
  scene?.dispose();
  lights = [];
  scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(0.05, 0.05, 0.08, 1);
  camera = new ArcRotateCamera("probe-camera", -Math.PI / 2, 1.24, 11, new Vector3(0, 1.8, 1.5), scene);
  camera.minZ = 0.1;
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

/** MatchArenaScene.applyAlignment with stage-keyed environment and a stage-invariant ceiling group. */
function applyAlignment(l: LoadedArena, spec: BuildSpec) {
  const node = (name: string, t: TRS) => {
    const n = new TransformNode(`match-${name}`, scene!);
    n.position.set(...t.position);
    n.scaling.set(...t.scaling);
    n.rotationQuaternion = new Quaternion(...(t.rotationQuaternion as [number, number, number, number])).normalize();
    return n;
  };
  const groups = new Map<string, TransformNode>();
  for (const [name, t] of Object.entries(RAW_MATCH_ARENA_PRESET.groups)) {
    groups.set(name, node(name, name === "environment" ? spec.environment : t as unknown as TRS));
  }
  groups.set("ceiling", node("ceiling", spec.ceiling));
  const counts: Record<string, number> = {};
  for (const mesh of l.ring) {
    if (mesh.name === "__root__") continue;
    const g = matchRingGroup(mesh.name);
    if (!g) throw new Error(`no B2 group for ${mesh.name}`);
    mesh.parent = groups.get(g)!;
    counts[g] = (counts[g] ?? 0) + 1;
  }
  const steps = l.steps.filter(m => m.name === "ring-steps");
  MATCH_STEPS.forEach((p, i) => {
    steps[i].position.set(...p.position);
    steps[i].scaling.set(...p.scaling);
    steps[i].rotationQuaternion = new Quaternion(...p.rotationQuaternion).normalize();
  });
  for (const [list, group] of [[l.arena, "environment"], [l.ceiling, "ceiling"]] as const) {
    for (const mesh of list) if (!mesh.parent) { mesh.parent = groups.get(group)!; counts[group] = (counts[group] ?? 0) + 1; }
  }
  return counts;
}

(window as any).build = async (spec: BuildSpec) => {
  const s = freshScene();
  const arena = typeof spec.arena === "string" ? arenaById(spec.arena) : spec.arena;
  if (!arena) throw new Error(`arena missing: ${spec.arena}`);
  const t0 = performance.now();
  loaded = await loadArena(s, arena, resolver, { strict: true, staticLightCards: true });
  const loadMs = Math.round(performance.now() - t0);
  const counts = applyAlignment(loaded, spec);
  for (const [slot, w] of spec.wrestlers.entries()) {
    const container = await loadCharacterContainer(s, requireAsset(w.model));
    const rig = CombatCharacterRig.instantiate(container, slot);
    const pose = w.frame.pose.map(([x, y, z]) => ({ x, y, z }));
    const body = {
      pose, previousPose: pose, previousPoseChannels: undefined,
      poseChannels: { pelvisRotation: w.frame.channels.pelvisRotation, rotations: w.frame.channels.rotations,
        translations: w.frame.channels.translations.map(([x, y, z]) => ({ x, y, z })) },
    };
    if (!rig.applyPose(body as any, 1)) throw new Error("pose rejected");
    rig.setVisible(true);
    rigs.push(rig);
  }
  for (const [i, wall] of (spec.walls ?? []).entries()) {
    const lines = MeshBuilder.CreateLineSystem(`sim-wall-${i}`, { lines: [
      [new Vector3(wall.a[0], wall.y[0], wall.a[1]), new Vector3(wall.b[0], wall.y[0], wall.b[1])],
      [new Vector3(wall.a[0], wall.y[1], wall.a[1]), new Vector3(wall.b[0], wall.y[1], wall.b[1])],
      [new Vector3(wall.a[0], wall.y[0], wall.a[1]), new Vector3(wall.a[0], wall.y[1], wall.a[1])],
    ] }, s) as LinesMesh;
    lines.color = new Color3(...wall.color);
    lines.renderingGroupId = 1;
    lines.isPickable = false;
  }
  await lighting({ name: "split" });
  await s.whenReadyAsync();
  const probe = (name: string) => allArenaMeshes(loaded!).filter(m => m.name === name);
  return {
    arena: arena.id, stage: arena.stage, loadMs, counts, warnings: loaded.warnings,
    meshCounts: { ring: loaded.ring.length, steps: loaded.steps.length, arena: loaded.arena.length, ceiling: loaded.ceiling.length },
    lightCards: allArenaMeshes(loaded).filter(isLightCard).length,
    world: { floor: bounds(probe("floor_ringside")), barricade: bounds(probe("ringside_barricade")), canvas: bounds(probe("canvas")),
      stage: bounds(loaded.arena.filter(m => m.getTotalVertices() > 0 && !isLightCard(m) && !["floor_ringside", "floor_ringside_corners",
        "floor_ringside_entrance", "ringside_barricade", "crowd", "outer_walls"].includes(m.name))) },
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
  c.fov = preset.fov ?? 0.8; c.minZ = 0.1;
  s.activeCamera = c;
  c.computeWorldMatrix(true);
  s.render();
  const w = engine.getRenderWidth(), h = engine.getRenderHeight();
  const transform = s.getTransformMatrix();
  const viewport = c.viewport.toGlobal(w, h);
  const project = (p: Vector3) => {
    const q = Vector3.Project(p, Matrix.IdentityReadOnly, transform, viewport);
    return [round(q.x / w, 4), round(q.y / h, 4), round(q.z, 4)];
  };
  const pickable = (m: AbstractMesh) => m.isEnabled() && m.isVisible && !isLightCard(m) && !(m as any).color && m.getTotalVertices() > 0;
  const occluded = (p: Vector3, ignore: Set<AbstractMesh>) => {
    const dir = p.subtract(c.position);
    const len = dir.length();
    const hit = s.pickWithRay(new Ray(c.position, dir.normalize(), len), m => pickable(m) && !ignore.has(m));
    return hit?.hit && hit.distance < len - 0.03 ? hit.pickedMesh?.name ?? true : false;
  };
  const report: Record<string, unknown> = { cameraPosition: v3(c.position) };
  const chars = new Set<AbstractMesh>(characterMeshes());
  rigs.forEach((rig, i) => {
    const joints = rig.joints.map(node => { node.computeWorldMatrix(true); return node.getAbsolutePosition().clone(); });
    const head = joints[4].add(new Vector3(0, 0.1, 0));
    const feet = Vector3.Center(joints[7], joints[14]);
    report[`wrestler${i + 1}`] = { head: project(head), feet: project(feet), headOccludedBy: occluded(head, chars), feetOccludedBy: occluded(feet, chars) };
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

/** Lighting setups: "arena-viewer" (hemispheric 1.0 on everything) or "split" (D, exactly MatchArenaScene.addLights). */
async function lighting(setup: { name: string; glow?: boolean; stats?: boolean }) {
  const s = scene!;
  for (const l of lights) l.dispose();
  lights = [];
  const chars = characterMeshes();
  const arena = loaded ? allArenaMeshes(loaded).filter(m => m.getTotalVertices() > 0) : [];
  const L = RAW_MATCH_ARENA_PRESET.lighting;
  if (setup.name === "arena-viewer") {
    const hemi = new HemisphericLight("arena-viewer", new Vector3(0, 1, 0), s);
    hemi.intensity = 1.0;
    lights.push(hemi);
  } else if (setup.name === "split") {
    const ambient = new HemisphericLight("arena-fill", Vector3.Up(), s);
    ambient.intensity = L.arenaFill;
    ambient.includedOnlyMeshes = arena;
    const fill = new HemisphericLight("wrestler-fill", Vector3.Up(), s);
    fill.intensity = L.wrestlerFill;
    fill.groundColor = new Color3(...L.wrestlerGround);
    fill.includedOnlyMeshes = chars;
    const key = new DirectionalLight("wrestler-key", new Vector3(...L.wrestlerKeyDirection), s);
    key.intensity = L.wrestlerKey;
    key.includedOnlyMeshes = chars;
    lights.push(ambient, fill, key);
  } else throw new Error(setup.name);
  const glow = s.getGlowLayerByName(L.bloom);
  if (glow) glow.isEnabled = setup.glow !== false;
  if (!setup.stats) return null;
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
  return { setup: setup.name, glow: setup.glow !== false, characterPixels: n, characterLumaMean: n ? round(sum / n, 1) : null,
    characterBelow40: n ? round(dark / n * 100, 1) : null, characterClipped: n ? round(clipped / n * 100, 1) : null,
    frameLumaMean: round(all / px, 1), frameClippedPct: round(allClipped / px * 100, 1) };
}
(window as any).lighting = lighting;
(window as any).ready = true;
