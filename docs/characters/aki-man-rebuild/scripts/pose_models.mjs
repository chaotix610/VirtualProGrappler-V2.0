// CHAR-01 contact-sheet poses. Writes scratch copies of Austin, the rebuilt AKI Man and the legacy 2x AKI export, each
// with one four-key STEP animation "contact_poses" on the 19 skin joints (0 s rest, 1 s strike, 2 s grapple, 3 s get-up).
// Every model gets the same raw node values, so Blender only imports and renders; meshes and skins are untouched.
//   node docs/characters/aki-man-rebuild/scripts/pose_models.mjs <output directory> <legacy GLB> <rebuilt GLB>
//
// Strike and grapple are Austin's embedded animations, sampled. The get-up converts the shared numeric clip
// (12153, metres, identity rest rotations) to the rig's raw node values: Pelvis = Y180 * q, upper arms/legs = q * X180,
// the rest of each limb = X180^-1 * q * X180, Pelvis translation = clip / 0.01 with x/z left at 0 (root motion).
// Those conventions reproduce Austin's embedded austin_punch from the austin-punch clip exactly at its first and last
// keys; the two differ mid-swing (up to 0.16 per quaternion component), which DEV-04 owns.
import fs from "node:fs";
import path from "node:path";
import { readGlb, writeGlb, readAccessor, sampleChannel } from "../../../../tools/rebuild-character-on-austin-rig.mjs";

const [out, legacy, rebuilt] = process.argv.slice(2);
if (!out || !legacy || !rebuilt) throw new Error("Usage: node pose_models.mjs <output directory> <legacy GLB> <rebuilt GLB>");

const MODELS = {
  austin: "assets/characters/models/steve_austin.glb",
  akiman: rebuilt,
  legacy,
};
const POSES = [
  { name: "rest" },
  { name: "strike", animation: "austin_punch", time: 0.5 },
  { name: "grapple", animation: "suplex", time: 1.5 },
  { name: "get-up", clip: "assets/animations/shared/ground/getting-up/getting-up-kind-1.glb", time: 0.5 },
];

const qmul = ([x1, y1, z1, w1], [x2, y2, z2, w2]) => [
  w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
  w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
];
const X180 = [1, 0, 0, 0], X180_INV = [-1, 0, 0, 0], Y180 = [0, 1, 0, 0];
const LIMB_ROOTS = new Set(["LeftUpperArm", "RightUpperArm", "LeftUpperLeg", "RightUpperLeg"]);
const rigName = clipName => clipName.split("-").map(s => s[0].toUpperCase() + s.slice(1)).join("");

const template = readGlb(fs.readFileSync(MODELS.austin));
const jointNames = template.json.skins[0].joints.map(j => template.json.nodes[j].name);
const rest = Object.fromEntries(jointNames.map(name => {
  const n = template.json.nodes.find(node => node.name === name);
  return [name, { translation: n.translation ?? [0, 0, 0], rotation: n.rotation ?? [0, 0, 0, 1], scale: n.scale ?? [1, 1, 1] }];
}));

function embeddedPose(animationName, time) {
  const animation = template.json.animations.find(a => a.name === animationName);
  const pose = structuredClone(rest);
  for (const channel of animation.channels) {
    const name = template.json.nodes[channel.target.node].name;
    if (pose[name]) pose[name][channel.target.path] = sampleChannel(template, animation.samplers[channel.sampler], time);
  }
  return pose;
}

function clipPose(file, time) {
  const clip = readGlb(fs.readFileSync(file)), animation = clip.json.animations[0], pose = structuredClone(rest);
  for (const channel of animation.channels) {
    const name = rigName(clip.json.nodes[channel.target.node].name), value = sampleChannel(clip, animation.samplers[channel.sampler], time);
    if (channel.target.path === "rotation") {
      const limb = /Arm|Forearm|Hand|Fingers|Leg|Foot/.test(name);
      pose[name].rotation = name === "Pelvis" ? qmul(Y180, value) : LIMB_ROOTS.has(name) ? qmul(value, X180) : limb ? qmul(qmul(X180_INV, value), X180) : value;
    } else if (channel.target.path === "translation" && name === "Pelvis") {
      pose[name].translation = [0, value[1] / 0.01, 0];
    }
  }
  return pose;
}

const poses = POSES.map(p => p.clip ? clipPose(p.clip, p.time) : p.animation ? embeddedPose(p.animation, p.time) : structuredClone(rest));

function withContactPoses(file) {
  const glb = readGlb(fs.readFileSync(file)), json = structuredClone(glb.json), chunks = [glb.bin];
  let length = glb.bin.length;
  const add = (values, type, extra = {}) => {
    const pad = (4 - (length % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); length += pad; }
    const bytes = Buffer.from(new Float32Array(values.flat()).buffer);
    json.bufferViews.push({ buffer: 0, byteLength: bytes.length, byteOffset: length });
    chunks.push(bytes); length += bytes.length;
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5126, count: values.length, type, ...extra });
    return json.accessors.length - 1;
  };
  const input = add(POSES.map((_, i) => [i]), "SCALAR", { min: [0], max: [POSES.length - 1] });
  const samplers = [], channels = [];
  for (const name of jointNames) {
    const node = json.nodes.findIndex(n => n.name === name);
    for (const [p, type] of [["translation", "VEC3"], ["rotation", "VEC4"], ["scale", "VEC3"]]) {
      samplers.push({ input, interpolation: "STEP", output: add(poses.map(pose => pose[name][p]), type) });
      channels.push({ sampler: samplers.length - 1, target: { node, path: p } });
    }
  }
  json.animations = [{ name: "contact_poses", channels, samplers }];
  json.buffers = [{ byteLength: length }];
  return writeGlb(json, Buffer.concat(chunks, length));
}

fs.mkdirSync(out, { recursive: true });
for (const [id, file] of Object.entries(MODELS)) fs.writeFileSync(path.join(out, `${id}_posed.glb`), withContactPoses(file));
console.log(JSON.stringify({ out, poses: POSES }, null, 1));
