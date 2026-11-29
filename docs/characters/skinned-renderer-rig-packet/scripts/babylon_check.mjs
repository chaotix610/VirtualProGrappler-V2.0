// Babylon.js 9.30 (repo node_modules) headless verification of the packet §4 retargeting spec.
//
//   cd docs/characters/skinned-renderer-rig-packet/scripts
//   node babylon_check.mjs <model.glb> <anim-rel-path> [--frames 0,6,12] [--yaw 37] [--pos 0.3,0,-0.2]
//        [--unit 0.01] [--fixture <numpy-fixture.json>] [--naive]
//
// NullEngine with scene.useRightHandedSystem = true, exactly like CombatDebugScene:
// 1. Loads the character GLB and the animation GLB with the real @babylonjs/loaders glTF 2.0 loader
//    (animationStartMode NONE; see packet §6 for why).
// 2. Plays the animation GLB through Babylon's own AnimationGroup (independent of our decoder) at a sim
//    transform (position + yaw, no root-motion extraction).
// 3. Decodes the same clip with retarget_reference.mjs (clips.ts forward kinematics + world rotations), drives the
//    character's glTF joint TransformNodes with form W (and, separately, form L), reads Babylon's CPU-skinned vertices.
// 4. Reports decoder vs Babylon animation joints, character joints vs sim joints, form W vs form L vertices,
//    character vs animation-GLB mesh per-bone nearest-vertex distance and (optionally) Babylon vs numpy vertices.
// Prints one JSON object. Reads only; writes nothing.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FreeCamera, NullEngine, Quaternion, Scene, TransformNode, Vector3 } from "@babylonjs/core";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import "@babylonjs/loaders/glTF/2.0/index.js";
import { JOINTS, MODEL_BONES, PARENT, SkinnedRig, decodeClip, qconj, qmul, qrot, qyaw, simPose } from "./retarget_reference.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../../..");
const CATALOG = JSON.parse(readFileSync(resolve(REPO, "data/animations/animations.json"), "utf8"));
if (CATALOG.skeleton.some((j, i) => j.node !== JOINTS[i] || (j.parent === null ? -1 : JOINTS.indexOf(j.parent)) !== PARENT[i])) {
  throw new Error("retarget_reference.mjs skeleton table differs from data/animations/animations.json");
}

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const MODEL = resolve(process.cwd(), args[0]);
const CLIP = args[1];
const FRAMES = opt("frames", "0,6,12,18,24").split(",").map(Number);
const YAW = Number(opt("yaw", "37"));
const POS = opt("pos", "0.3,0,-0.2").split(",").map(Number);
const UNIT = Number(opt("unit", "0.01"));
const FIXTURE = opt("fixture", null);
const NAIVE = args.includes("--naive");
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Counter-example: rename-only copy of the clip's local rotations onto the model's joint nodes. */
function applyNaive(rig, frame) {
  const qy = qyaw(YAW);
  for (let j = 0; j < 19; j++) {
    const bone = rig.bones[j];
    if (PARENT[j] < 0) {
      const v = qrot(qy, frame[0].p);
      bone.position.copyFromFloats((v[0] + POS[0]) / UNIT, (v[1] + POS[1]) / UNIT, (v[2] + POS[2]) / UNIT);
      bone.rotationQuaternion.copyFromFloats(...qmul(qy, frame[0].q));
    } else bone.rotationQuaternion.copyFromFloats(...qmul(qconj(frame[PARENT[j]].q), frame[j].q));
  }
}

function skinned(container) {
  const out = [], bone = [];
  for (const mesh of container.meshes) {
    if (!mesh.skeleton || !mesh.getTotalVertices()) continue;
    mesh.computeWorldMatrix(true);
    const pos = mesh.getPositionData(true, false), idx = mesh.getVerticesData("matricesIndices"), w = mesh.getVerticesData("matricesWeights");
    const world = mesh.getWorldMatrix();
    // matricesIndices hold the glTF skin-joint index (Bone._index), not the position in skeleton.bones
    const byIndex = new Map(mesh.skeleton.bones.map(b => [b._index, b.name]));
    for (let i = 0; i < pos.length / 3; i++) {
      const v = Vector3.TransformCoordinates(new Vector3(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]), world);
      out.push([v.x, v.y, v.z]);
      let best = 0; for (let k = 1; k < 4; k++) if (w[4 * i + k] > w[4 * i + best]) best = k;
      bone.push(byIndex.get(idx[4 * i + best]));
    }
  }
  return { out, bone };
}

function perBoneNN(a, b) {
  const key = n => { const k = MODEL_BONES.indexOf(n); return k >= 0 ? k : JOINTS.indexOf(n); };
  let worst = 0;
  for (let j = 0; j < 19; j++) {
    const A = a.out.filter((_, i) => key(a.bone[i]) === j), B = b.out.filter((_, i) => key(b.bone[i]) === j);
    if (!A.length || !B.length) continue;
    for (const [X, Y] of [[A, B], [B, A]]) for (const v of X) worst = Math.max(worst, Math.min(...Y.map(u => dist(u, v))));
  }
  return worst;
}

const engine = new NullEngine();
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
new FreeCamera("cam", new Vector3(0, 1, -5), scene);
const load = async path => { const c = await LoadAssetContainerAsync(new Uint8Array(readFileSync(path)), scene,
  { pluginExtension: ".glb", pluginOptions: { gltf: { skipMaterials: true, animationStartMode: 0 } } }); c.addAllToScene(); return c; };
const model = await load(MODEL);
const anim = await load(resolve(REPO, "assets/animations", CLIP));
for (const g of model.animationGroups) g.dispose();          // the roster GLBs embed 119 unrelated groups
const rig = new SkinnedRig(model, UNIT);
const animWrapper = new TransformNode("anim-sim", scene);
anim.rootNodes[0].parent = animWrapper;
animWrapper.position = Vector3.FromArray(POS);
animWrapper.rotationQuaternion = Quaternion.FromArray(qyaw(YAW));
const group = anim.animationGroups[0];
const fps = group.targetedAnimations[0].animation.framePerSecond;
group.start(false, 1.0); group.pause();
const decoded = decodeClip(new Uint8Array(readFileSync(resolve(REPO, "assets/animations", CLIP))));
const animTN = Object.fromEntries(anim.transformNodes.map(t => [t.name, t]));
const fixture = FIXTURE ? JSON.parse(readFileSync(FIXTURE, "utf8")) : null;

const report = { model: args[0], clip: CLIP, yaw: YAW, position: POS, unit_m: UNIT, babylon: "9.30.0 NullEngine, useRightHandedSystem",
  wrapper: { yaw_deg: -rig.facing, scale: rig.scale }, frames: [], naive: NAIVE };
for (const f of FRAMES) {
  group.goToFrame(f * fps / 30); scene.render();
  const frame = decoded[Math.min(f, decoded.length - 1)];
  const { P, Q } = simPose(frame, POS, YAW);
  let decoderVsBabylon = 0, decoderRotVsBabylon = 0;
  JOINTS.forEach((name, j) => {
    const node = animTN[name]; node.computeWorldMatrix(true);
    const s = new Vector3(), r = new Quaternion(), t = new Vector3(); node.getWorldMatrix().decompose(s, r, t);
    decoderVsBabylon = Math.max(decoderVsBabylon, dist([t.x, t.y, t.z], P[j]));
    const sgn = Math.sign(r.x * Q[j][0] + r.y * Q[j][1] + r.z * Q[j][2] + r.w * Q[j][3]) || 1;
    decoderRotVsBabylon = Math.max(decoderRotVsBabylon, ...[r.x, r.y, r.z, r.w].map((c, k) => Math.abs(sgn * c - Q[j][k])));
  });
  let formL = null;
  if (!NAIVE) { rig.applyLocal(P[0], Q[0], frame); scene.render(); formL = skinned(model); }
  if (NAIVE) applyNaive(rig, frame); else rig.applyWorld(P, Q);
  scene.render();
  let jointErr = 0;
  rig.bones.forEach((b, j) => { b.computeWorldMatrix(true); jointErr = Math.max(jointErr, dist(b.getAbsolutePosition().asArray(), P[j])); });
  const charV = skinned(model), animV = skinned(anim);
  const row = { frame: f, decoder_vs_babylon_anim_joint_m: decoderVsBabylon, decoder_vs_babylon_anim_quat_component: decoderRotVsBabylon,
    char_joint_vs_sim_m: jointErr, char_vs_anim_mesh_per_bone_nn_m: perBoneNN(charV, animV),
    char_min_y_m: Math.min(...charV.out.map(v => v[1])), anim_min_y_m: Math.min(...animV.out.map(v => v[1])) };
  if (formL) row.form_W_vs_form_L_vertex_m = Math.max(...formL.out.map((v, i) => dist(v, charV.out[i])));
  const fx = fixture?.frames?.[String(f)];
  if (fx) row.babylon_vs_numpy_vertex_m = Math.max(...fx.map((v, i) => dist(v, charV.out[i])));
  report.frames.push(row);
}
report.max = Object.fromEntries(Object.keys(report.frames[0]).filter(k => k !== "frame").map(k => [k, Math.max(...report.frames.map(r => r[k] ?? -Infinity))]));
console.log(JSON.stringify(report, null, 1));
engine.dispose();
