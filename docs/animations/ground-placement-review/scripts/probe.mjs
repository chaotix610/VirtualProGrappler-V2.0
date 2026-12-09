// Joint probe for one paired clip at one placement (engine cm, receiver relative to actor).
//   node probe.mjs <record|Cn> <yaw> <tx cm> <tz cm> [frames...]       nearest receiver joint to key actor joints
//   node probe.mjs <record|Cn> solve <yaw,...> f:actorJoint:receiverJoint[:gapCm] ...
// "solve" fits the translation that brings each listed actor joint onto its receiver joint (least squares in
// the horizontal plane; the gap is ignored in the fit and reported), for each listed yaw.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, JOINTS } from "../../grapple-source-packet/scripts/glb.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const inv = JSON.parse(fs.readFileSync(path.resolve(here, "../inventory.json"), "utf8"));
export const rot = ([x, y, z], yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c + z * s, y, z * c - x * s]; };
const J = n => { const i = JOINTS.indexOf(n); if (i < 0) throw new Error("joint " + n); return i; };
const KEY = ["pelvis", "head", "left-hand", "right-hand", "left-lower-leg", "right-lower-leg", "left-foot", "right-foot"];
const CORE = [0, 1, 2, 3, 4];
export function pairOf(key) {
  for (const r of inv.records) {
    if (String(r.record) === key) return { A: load(r.actor.file).frames, R: load(r.receiver.file).frames, r };
    if (r.continuation && "C" + r.continuation.record === key) return { A: load(r.continuation.actor.file).frames, R: load(r.continuation.receiver.file).frames, r };
  }
  throw new Error("no pair " + key);
}
export const place = (p, yaw, t) => { const q = rot(p, yaw); return [q[0] + t[0], q[1], q[2] + t[2]]; };
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function describe(A, R, yaw, t, frames) {
  const n = Math.min(A.length, R.length) - 1;
  const out = [];
  for (const f0 of frames) {
    const f = Math.min(f0, n), fa = A[Math.min(f0, A.length - 1)], fr = R[Math.min(f0, R.length - 1)].map(p => place(p, yaw, t));
    const parts = KEY.map(k => { const a = fa[J(k)]; let best = [Infinity, ""]; fr.forEach((p, j) => { const d = d3(a, p); if (d < best[0]) best = [d, JOINTS[j]]; }); return `${k.replace("left-", "L").replace("right-", "R").replace("lower-leg", "knee")}>${best[1].replace("left-", "L").replace("right-", "R").replace("lower-leg", "knee")} ${Math.round(best[0])}`; });
    let core = Infinity; for (const i of CORE) for (const j of CORE) core = Math.min(core, d3(fa[i], fr[j]));
    out.push(`f${f0}: core ${Math.round(core)} | ${parts.join(", ")}`);
  }
  return out;
}

export function solve(A, R, yaw, cons) {
  const t = [0, 0, 0];
  for (const c of cons) { const a = A[Math.min(c.f, A.length - 1)][J(c.a)], r = rot(R[Math.min(c.f, R.length - 1)][J(c.r)], yaw); t[0] += (a[0] - r[0]) / cons.length; t[2] += (a[2] - r[2]) / cons.length; }
  const res = cons.map(c => Math.round(d3(A[Math.min(c.f, A.length - 1)][J(c.a)], place(R[Math.min(c.f, R.length - 1)][J(c.r)], yaw, t))));
  return { yaw, t: t.map(Math.round), residualCm: res };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [key, mode, ...rest] = process.argv.slice(2);
  const { A, R, r } = pairOf(key);
  console.log(`${key} ${r.name} actor ${A.length - 1} / receiver ${R.length - 1} samples`);
  if (mode === "solve") {
    const yaws = rest[0].split(",").map(Number);
    const cons = rest.slice(1).map(s => { const [f, a, rr, g] = s.split(":"); return { f: +f, a, r: rr, gap: +(g ?? 0) }; });
    for (const yaw of yaws) console.log(JSON.stringify(solve(A, R, yaw, cons)));
  } else {
    const [tx, tz, ...fs] = rest.map(Number);
    const n = Math.min(A.length, R.length) - 1;
    const frames = fs.length ? fs : [0, Math.round(n / 4), Math.round(n / 2), Math.round(3 * n / 4), n];
    for (const line of describe(A, R, +mode, [tx, 0, tz], frames)) console.log(line);
  }
}
