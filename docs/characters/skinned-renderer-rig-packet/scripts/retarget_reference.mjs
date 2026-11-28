// Reference implementation of the packet §4 retarget for Babylon.js 9.x (right-handed scene).
// Pure ES module: runs in Node (babylon_check.mjs, NullEngine) and in the browser (babylon_lighting.mjs).
// It is the verified reference Sol can port to TypeScript; nothing here is wired into src/.
import { Quaternion, TransformNode, Vector3 } from "@babylonjs/core";

// data/animations/animations.json skeleton order (joint i is engine joint i + 1) and parents.
export const JOINTS = ["pelvis", "lower-abdomen", "upper-body", "neck", "head", "left-lower-leg", "left-upper-leg",
  "left-foot", "left-hand", "left-fingers", "left-forearm", "left-upper-arm", "right-lower-leg", "right-upper-leg",
  "right-foot", "right-forearm", "right-hand", "right-fingers", "right-upper-arm"];
export const PARENT = [-1, 0, 1, 2, 3, 6, 0, 5, 10, 8, 11, 2, 13, 0, 12, 18, 15, 16, 2];
// src/data/combat/hitRadii.ts modelBones, same order.
export const MODEL_BONES = ["Pelvis", "LowerAbdomen", "UpperBody", "Neck", "Head", "LeftLowerLeg", "LeftUpperLeg",
  "LeftFoot", "LeftHand", "LeftFingers", "LeftForearm", "LeftUpperArm", "RightLowerLeg", "RightUpperLeg", "RightFoot",
  "RightForearm", "RightHand", "RightFingers", "RightUpperArm"];

// ---- quaternions: glTF [x, y, z, w], Hamilton product (a*b applies b first; same as clips.ts and multiplyToRef)
export const qmul = (a, b) => { const [x, y, z, w] = a, [X, Y, Z, W] = b;
  return [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z]; };
export const qconj = q => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
/** geometry.ts rotate(v, yaw) as a quaternion: right-handed rotation about +Y. */
export const qyaw = deg => [0, Math.sin(deg * Math.PI / 360), 0, Math.cos(deg * Math.PI / 360)];

/** clips.ts numericClip forward kinematics, keeping world rotations and local channels.
 *  Returns frames[f][j] = { p: world metres, q: world quaternion, t: local translation, r: local rotation }. */
export function decodeClip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let gltf, bin;
  for (let off = 12; off < bytes.byteLength;) {
    const size = view.getUint32(off, true), type = view.getUint32(off + 4, true); off += 8;
    if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(off, off + size)));
    if (type === 0x004e4942) bin = new DataView(bytes.buffer, bytes.byteOffset + off, size);
    off += size;
  }
  const acc = i => { const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], st = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? n * 4;
    return Array.from({ length: a.count }, (_, r) => Array.from({ length: n }, (_, c) => bin.getFloat32(st + r * stride + c * 4, true))); };
  const parents = new Map();
  gltf.nodes.forEach((n, i) => (n.children ?? []).forEach(c => parents.set(c, i)));
  const anim = gltf.animations[0];
  const chans = anim.channels.map(ch => ({ ...ch.target, values: acc(anim.samplers[ch.sampler].output) }));
  const count = chans[0].values.length;
  const jointNodes = JOINTS.map(name => gltf.nodes.findIndex(n => n.name === name));
  const frames = [];
  for (let f = 0; f < count; f++) {
    const local = gltf.nodes.map(n => ({ p: n.translation ?? [0, 0, 0], q: n.rotation ?? [0, 0, 0, 1] }));
    for (const c of chans) { if (c.path === "translation") local[c.node].p = c.values[f]; else local[c.node].q = c.values[f]; }
    const world = new Map();
    const at = i => { if (world.has(i)) return world.get(i); let r = local[i]; const p = parents.get(i);
      if (p !== undefined) { const P = at(p), d = qrot(P.q, r.p); r = { p: [P.p[0] + d[0], P.p[1] + d[1], P.p[2] + d[2]], q: qmul(P.q, r.q) }; }
      world.set(i, r); return r; };
    frames.push(jointNodes.map(i => ({ ...at(i), t: local[i].p, r: local[i].q })));
  }
  return frames;
}

/** Engine Body.joints (root motion off) plus the world rotations the renderer needs: q_yaw * Q_clip. */
export function simPose(frame, position = [0, 0, 0], yaw = 0) {
  const qy = qyaw(yaw);
  return { P: frame.map(({ p }) => { const v = qrot(qy, p); return [v[0] + position[0], v[1] + position[1], v[2] + position[2]]; }),
           Q: frame.map(({ q }) => qmul(qy, q)) };
}

/** One character GLB loaded into an AssetContainer, normalized and driven by the §4 retarget. */
export class SkinnedRig {
  constructor(container, unit = 0.01) {
    const tn = Object.fromEntries(container.transformNodes.map(t => [t.name, t]));
    this.bones = MODEL_BONES.map((name, j) => tn[name] ?? tn[JOINTS[j]]);
    if (this.bones.some(b => !b)) throw new Error("model is not on the 19-joint rig");
    const root = this.bones[0].parent;                         // model root N ("steveaustin", "aki-man", ...)
    const qN = root.rotationQuaternion ?? Quaternion.Identity();
    if (Math.abs(qN.x) > 1e-6 || Math.abs(qN.z) > 1e-6 || Math.abs(root.scaling.x - root.scaling.y) > 1e-9) throw new Error("unsupported model root");
    this.facing = 2 * Math.atan2(qN.y, qN.w) * 180 / Math.PI;  // Austin rig 180, legacy AKI rig 0
    this.scale = unit / root.scaling.x;                        // skeleton-exact: 1 model unit = 1 cm
    this.unit = unit;
    this.wrapper = new TransformNode(`vpg-normalize-${root.name}`, root.getScene());
    container.rootNodes[0].parent = this.wrapper;              // __root__ is identity in a right-handed scene
    this.wrapper.rotationQuaternion = Quaternion.FromArray(qyaw(-this.facing));
    this.wrapper.scaling.setAll(this.scale);
    this.B = [];                                               // B_c(j): authored rest rotations, Pelvis down
    const bind = j => this.B[j] ??= (PARENT[j] < 0 ? this.bones[j].rotationQuaternion.asArray()
      : qmul(bind(PARENT[j]), this.bones[j].rotationQuaternion.asArray()));
    for (let j = 0; j < 19; j++) bind(j);
    this.restScale = this.bones.map(b => [b.scaling.x, b.scaling.y, b.scaling.z]);
  }

  /** Form W. P: 19 world joint positions (metres, sim frame); Q: 19 world joint rotations (sim frame). */
  applyWorld(P, Q) {
    const Qc = Q.map((q, j) => qmul(q, this.B[j]));
    for (let j = 0; j < 19; j++) {
      const bone = this.bones[j], p = PARENT[j];
      if (p < 0) {
        bone.position.copyFromFloats(P[j][0] / this.unit, P[j][1] / this.unit, P[j][2] / this.unit);
        bone.rotationQuaternion.copyFromFloats(...Qc[j]);
      } else {
        const inv = qconj(Qc[p]), d = qrot(inv, [P[j][0] - P[p][0], P[j][1] - P[p][1], P[j][2] - P[p][2]]), s = this.restScale[p];
        bone.position.copyFromFloats(d[0] / this.unit / s[0], d[1] / this.unit / s[1], d[2] / this.unit / s[2]);
        bone.rotationQuaternion.copyFromFloats(...qmul(inv, Qc[j]));
      }
    }
  }

  /** Form L. pelvisP / pelvisQ: sim-frame world pelvis; local[j] = { t, r } clip-local channels (for interpolation). */
  applyLocal(pelvisP, pelvisQ, local) {
    for (let j = 0; j < 19; j++) {
      const bone = this.bones[j], p = PARENT[j];
      if (p < 0) {
        bone.position.copyFromFloats(pelvisP[0] / this.unit, pelvisP[1] / this.unit, pelvisP[2] / this.unit);
        bone.rotationQuaternion.copyFromFloats(...qmul(pelvisQ, this.B[0]));
      } else {
        const inv = qconj(this.B[p]), d = qrot(inv, local[j].t), s = this.restScale[p];
        bone.position.copyFromFloats(d[0] / this.unit / s[0], d[1] / this.unit / s[1], d[2] / this.unit / s[2]);
        bone.rotationQuaternion.copyFromFloats(...qmul(qmul(inv, local[j].r), this.B[j]));
      }
    }
  }
}
