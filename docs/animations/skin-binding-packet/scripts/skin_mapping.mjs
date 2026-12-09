// DEV-04 skin-binding mapping: numeric simulation state -> Austin-rig node transforms.
//
// Pure functions, no dependencies beyond the GLB reader in tools/. DEV-05 ports this into the renderer. Units:
// simulation positions are game units (centimetres); clip GLBs are metres; the character rigs store raw units
// that their root node scales (authored 0.0109667, see RENDER_SCALE below).
//
// The simulation draws wrestler w at
//   world joint = body.position + rotate(localJoint, body.yaw)          (src/game/combat/body.ts)
// where localJoint is the clip's node world position x 100, with root motion pinned to the first sample's pelvis
// x/z (AnimationPlayer.localJoints). A character model reproduces those joints exactly when:
//   wrapper            = T(position / 100) * R_y(yaw)                    (yaw: +Z toward +X, right-handed about +Y)
//   root node          = authored rotation Y180, scale RENDER_SCALE       (authored scale 0.0109667 is 9.67% larger)
//   Pelvis translation = (-x, y, -z) / 0.01 of the clip pelvis, with x/z = first sample's when root motion is on
//   Pelvis rotation    = Y180^-1 * q          (cancels the root's Y180)
//   spine/neck/head    = q, translation t / 0.01
//   upper arms/legs    = q * X180, translation t / 0.01
//   rest of each limb  = X180^-1 * q * X180, translation X180^-1 * t / 0.01
// q and t are the clip node's local rotation and translation at the sample the simulation shows.
import { readAccessor } from "../../../../tools/rebuild-character-on-austin-rig.mjs";

export const AUTHORED_ROOT_SCALE = 0.010966712608933449;
/** Proposed render scale: one raw unit = 1 cm, so the rig matches the clips' skeleton and embedded mesh. */
export const RENDER_SCALE = 0.01;

/** Simulation joint order (catalog skeleton index) -> clip node -> character rig node. */
export const JOINTS = Object.freeze([
  ["pelvis", "Pelvis"], ["lower-abdomen", "LowerAbdomen"], ["upper-body", "UpperBody"], ["neck", "Neck"], ["head", "Head"],
  ["left-lower-leg", "LeftLowerLeg"], ["left-upper-leg", "LeftUpperLeg"], ["left-foot", "LeftFoot"], ["left-hand", "LeftHand"],
  ["left-fingers", "LeftFingers"], ["left-forearm", "LeftForearm"], ["left-upper-arm", "LeftUpperArm"],
  ["right-lower-leg", "RightLowerLeg"], ["right-upper-leg", "RightUpperLeg"], ["right-foot", "RightFoot"],
  ["right-forearm", "RightForearm"], ["right-hand", "RightHand"], ["right-fingers", "RightFingers"], ["right-upper-arm", "RightUpperArm"],
].map(([clip, rig]) => Object.freeze({ clip, rig })));
const RIG_OF = new Map(JOINTS.map(j => [j.clip, j.rig]));
const LIMB_ROOTS = new Set(["LeftUpperArm", "RightUpperArm", "LeftUpperLeg", "RightUpperLeg"]);
const LIMBS = new Set(["LeftForearm", "LeftHand", "LeftFingers", "RightForearm", "RightHand", "RightFingers",
  "LeftLowerLeg", "LeftFoot", "RightLowerLeg", "RightFoot"]);
export const boneClass = rig => rig === "Pelvis" ? "pelvis" : LIMB_ROOTS.has(rig) ? "limb-root" : LIMBS.has(rig) ? "limb" : "spine";

// ------------------------------------------------------------------ quaternions [x, y, z, w] and 4x4 (column-major)
export const qmul = ([x1, y1, z1, w1], [x2, y2, z2, w2]) => [
  w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
  w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
];
const X180 = [1, 0, 0, 0], X180_INV = [-1, 0, 0, 0], Y180_INV = [0, -1, 0, 0];
export const qrot = (q, [vx, vy, vz]) => {
  const [x, y, z, w] = q, tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx];
};
export const yawQuat = deg => { const h = deg * Math.PI / 360; return [0, Math.sin(h), 0, Math.cos(h)]; };
export function trs(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
}
export function mmul(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}
export const mpoint = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

// ------------------------------------------------------------------ clip samples
/** Local TRS of every clip node at baked sample k (30 Hz, LINEAR, one key per sample: no interpolation needed). */
export function clipSample(clip, k) {
  const { json } = clip, animation = json.animations[0];
  const local = json.nodes.map(n => ({ t: n.translation ?? [0, 0, 0], r: n.rotation ?? [0, 0, 0, 1] }));
  for (const channel of animation.channels) {
    const values = readAccessor(clip, animation.samplers[channel.sampler].output), at = Math.min(k, values.count - 1);
    const v = Array.from(values.data.subarray(at * values.width, at * values.width + values.width));
    if (channel.target.path === "translation") local[channel.target.node] = { ...local[channel.target.node], t: v };
    else if (channel.target.path === "rotation") local[channel.target.node] = { ...local[channel.target.node], r: v };
    else throw new Error(`Unexpected clip channel ${channel.target.path}`);
  }
  return new Map(json.nodes.map((n, i) => [n.name, local[i]]));
}

/**
 * Character-rig node TRS for one clip sample. `firstPelvis` is the clip pelvis translation at sample 0; with root
 * motion on, the simulation keeps the pelvis x/z there and carries the travel in body.position instead.
 */
export function rigPose(sample, { rootMotion, firstPelvis }) {
  const pose = new Map();
  for (const { clip, rig } of JOINTS) {
    const node = sample.get(clip);
    if (!node) throw new Error(`Clip lacks joint ${clip}`);
    let { t, r: q } = node;
    if (rig === "Pelvis" && rootMotion) t = [firstPelvis[0], t[1], firstPelvis[2]];
    const cls = boneClass(rig);
    const rotation = cls === "pelvis" ? qmul(Y180_INV, q) : cls === "limb-root" ? qmul(q, X180) : cls === "limb" ? qmul(qmul(X180_INV, q), X180) : q;
    // Children of a limb root or limb sit in that bone's turned frame (X180); everything else shares the clip frame.
    const parentTurned = cls === "limb";
    const raw = cls === "pelvis" ? [-t[0], t[1], -t[2]] : parentTurned ? [t[0], -t[1], -t[2]] : t;
    pose.set(rig, { translation: raw.map(v => v / 0.01), rotation });
  }
  return pose;
}

export const wrapperMatrix = (positionUnits, yawDeg) => trs(positionUnits.map(v => v / 100), yawQuat(yawDeg));

// ------------------------------------------------------------------ character rig evaluation
/** World matrices (metres) of every model node under `wrapper`, with the root's scale replaced by `rootScale`. */
export function modelWorlds(model, pose, wrapper, rootScale) {
  const { json } = model, parents = new Map();
  json.nodes.forEach((n, i) => (n.children ?? []).forEach(c => parents.set(c, i)));
  const worlds = new Array(json.nodes.length);
  const at = i => {
    if (worlds[i]) return worlds[i];
    const n = json.nodes[i], p = pose.get(n.name), parent = parents.get(i);
    let local;
    if (parent === undefined) local = trs(n.translation, n.rotation, rootScale === undefined ? n.scale : [rootScale, rootScale, rootScale]);
    else local = trs(p?.translation ?? n.translation, p?.rotation ?? n.rotation, p ? [1, 1, 1] : n.scale);
    return (worlds[i] = mmul(parent === undefined ? wrapper : at(parent), local));
  };
  json.nodes.forEach((_, i) => at(i));
  return worlds;
}

/** The 19 rig joints' world positions in game units, simulation order. */
export function modelJoints(model, worlds) {
  const index = new Map(model.json.nodes.map((n, i) => [n.name, i]));
  return JOINTS.map(({ rig }) => worlds[index.get(rig)].slice(12, 15).map(v => v * 100));
}

/** Skinned vertex positions (game units) and each vertex's rig joint name. Rigid weights only. */
export function skinnedVertices(model, worlds) {
  const { json } = model, meshNode = json.nodes.find(n => n.mesh !== undefined && n.skin !== undefined);
  const skin = json.skins[meshNode.skin], ibm = readAccessor(model, skin.inverseBindMatrices).data;
  const mats = skin.joints.map((j, k) => mmul(worlds[j], Array.from(ibm.subarray(k * 16, k * 16 + 16))));
  const out = [];
  for (const primitive of json.meshes[meshNode.mesh].primitives) {
    const P = readAccessor(model, primitive.attributes.POSITION).data, J = readAccessor(model, primitive.attributes.JOINTS_0).data;
    const W = readAccessor(model, primitive.attributes.WEIGHTS_0).data;
    for (let i = 0; i < P.length / 3; i++) {
      const k = [0, 1, 2, 3].filter(c => W[i * 4 + c] > 0);
      if (k.length !== 1) throw new Error("Blended weights are outside this packet's rigid-skin check");
      const joint = skin.joints[J[i * 4 + k[0]]];
      out.push({ p: mpoint(mats[J[i * 4 + k[0]]], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).map(v => v * 100), joint: json.nodes[joint].name });
    }
  }
  return out;
}

/** The clip's own embedded mesh, skinned by its own nodes at sample k and placed like the simulation places joints. */
export function clipMeshVertices(clip, sample, { rootMotion, firstPelvis }, positionUnits, yawDeg) {
  const { json } = clip, parents = new Map();
  json.nodes.forEach((n, i) => (n.children ?? []).forEach(c => parents.set(c, i)));
  const worlds = new Array(json.nodes.length);
  const at = i => {
    if (worlds[i]) return worlds[i];
    const n = json.nodes[i], s = sample.get(n.name), parent = parents.get(i);
    return (worlds[i] = mmul(parent === undefined ? trs() : at(parent), trs(s?.t ?? n.translation, s?.r ?? n.rotation)));
  };
  json.nodes.forEach((_, i) => at(i));
  const pelvis = worlds[json.nodes.findIndex(n => n.name === "pelvis")];
  const shift = rootMotion ? [firstPelvis[0] - pelvis[12], 0, firstPelvis[2] - pelvis[14]] : [0, 0, 0];
  const place = mmul(wrapperMatrix(positionUnits, yawDeg), trs(shift));
  const meshNode = json.nodes.find(n => n.mesh !== undefined && n.skin !== undefined);
  const skin = json.skins[meshNode.skin], ibm = readAccessor(clip, skin.inverseBindMatrices).data;
  const mats = skin.joints.map((j, k) => mmul(place, mmul(worlds[j], Array.from(ibm.subarray(k * 16, k * 16 + 16)))));
  const out = [];
  for (const primitive of json.meshes[meshNode.mesh].primitives) {
    const P = readAccessor(clip, primitive.attributes.POSITION).data, J = readAccessor(clip, primitive.attributes.JOINTS_0).data;
    const W = readAccessor(clip, primitive.attributes.WEIGHTS_0).data;
    for (let i = 0; i < P.length / 3; i++) {
      const k = [0, 1, 2, 3].find(c => W[i * 4 + c] > 0);
      out.push({ p: mpoint(mats[J[i * 4 + k]], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).map(v => v * 100), joint: RIG_OF.get(json.nodes[skin.joints[J[i * 4 + k]]].name) });
    }
  }
  return out;
}
