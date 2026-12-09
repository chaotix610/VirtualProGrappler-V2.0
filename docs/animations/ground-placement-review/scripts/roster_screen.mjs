// Headless roster screen for the ground spot check: a capsule body model (each bone a capsule between its joint and
// its child, end joints as spheres) stands in for the skinned meshes, so every roster ground record can be scored at
// many placements without Blender. Scores mirror blender_ground.py's `score` (contact + 2*supported -
// 2*unsupported - 3*core frames) with capsule contact instead of mesh face intersection. Calibrated against the
// review's mesh results on the 26 reviewed records before it is used to rank anything (see ../roster/screen.json).
//   node docs/animations/ground-placement-review/scripts/roster_screen.mjs   -> ../roster/screen.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, JOINTS } from "../../grapple-source-packet/scripts/glb.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const inv = JSON.parse(fs.readFileSync(path.resolve(here, "../roster/roster_inventory.json"), "utf8"));
const mesh = JSON.parse(fs.readFileSync(path.resolve(here, "../mesh_results.json"), "utf8"));
const skeleton = JSON.parse(fs.readFileSync(path.join(REPO, "data/animations/animations.json"), "utf8")).skeleton;
const J = Object.fromEntries(JOINTS.map((n, i) => [n, i]));

// Category placements (receiver relative to actor, cm / deg) and the reversal inverses, as approved (§32).
export const CATEGORY = {
  up_head: [0, 100, 0], down_head: [0, 130, 180], up_feet: [0, 150, 180], down_feet: [0, 140, 0],
  sit_head: [0, 90, 0], sit_feet: [20, 60, 180], kneel_head: [-20, 120, 180], kneel_feet: [0, 100, 0],
};
export function inverse([x, z, yaw]) {
  const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  // receiver->actor: t' = -rotate(t, -yaw), yaw' = -yaw
  return [+(-(x * c - z * s)).toFixed(3) + 0, +(-(x * s + z * c)).toFixed(3) + 0, (360 - yaw) % 360];
}
export const placementFor = r => r.role === "reversal" ? inverse(CATEGORY[r.category]) : CATEGORY[r.category];

// Capsules: [name, from joint, to joint (or null for a sphere), radius cm]. Part names follow blender_ground.py.
const RADIUS = { pelvis: 14, "lower-abdomen": 13, "upper-body": 14, neck: 7, head: 11, "upper-arm": 6, forearm: 5, hand: 4.5, fingers: 3.5, "upper-leg": 8, "lower-leg": 6, foot: 5 };
const radiusOf = n => RADIUS[n] ?? RADIUS[n.replace(/^(left|right)-/, "")];
const children = new Map();
for (const j of skeleton) if (j.parent) (children.get(j.parent) ?? children.set(j.parent, []).get(j.parent)).push(j.node);
export const CAPS = [];
for (const j of skeleton) {
  const kids = (children.get(j.node) ?? []).filter(k => !(j.node === "upper-body" && /arm/.test(k)) && !(j.node === "pelvis" && /leg/.test(k)));
  if (kids.length) for (const k of kids) CAPS.push([j.node, J[j.node], J[k], radiusOf(j.node)]);
  else CAPS.push([j.node, J[j.node], null, radiusOf(j.node)]);
}
const CORE = new Set(["pelvis", "lower-abdomen", "upper-body", "neck", "head"]);
const PARTS = {
  head: new Set(["head", "neck"]), body: new Set(["pelvis", "lower-abdomen", "upper-body"]),
  arms: new Set(["left-upper-arm", "left-forearm", "left-hand", "left-fingers", "right-upper-arm", "right-forearm", "right-hand", "right-fingers"]),
  legs: new Set(["left-upper-leg", "left-lower-leg", "left-foot", "right-upper-leg", "right-lower-leg", "right-foot"]),
};
PARTS.flying = new Set([...PARTS.head, ...PARTS.body, ...PARTS.arms, ...PARTS.legs]);

function segDist(p1, q1, p2, q2) {
  // closest distance between segments p1q1 and p2q2 (Ericson 5.1.9)
  const d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]], d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]], r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
  const a = d1[0] ** 2 + d1[1] ** 2 + d1[2] ** 2, e = d2[0] ** 2 + d2[1] ** 2 + d2[2] ** 2, f = d2[0] * r[0] + d2[1] * r[1] + d2[2] * r[2];
  let s, t;
  if (a < 1e-9 && e < 1e-9) return Math.hypot(...r);
  if (a < 1e-9) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
  else {
    const c = d1[0] * r[0] + d1[1] * r[1] + d1[2] * r[2];
    if (e < 1e-9) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else {
      const b = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2], den = a * e - b * b;
      s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  const x = [p1[0] + d1[0] * s - p2[0] - d2[0] * t, p1[1] + d1[1] * s - p2[1] - d2[1] * t, p1[2] + d1[2] * s - p2[2] - d2[2] * t];
  return Math.hypot(...x);
}
const rot = ([x, y, z], yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c + z * s, y, z * c - x * s]; };
const capsOf = fr => CAPS.map(([name, a, b, rad]) => ({ name, p: fr[a], q: b === null ? fr[a] : fr[b], rad }));

const clipCache = new Map();
export function frames(file) { if (!clipCache.has(file)) clipCache.set(file, load(file).frames); return clipCache.get(file); }

/** Per-frame capsule sets for a pair, sampled every `step` frames over the longer clip (shorter clip holds its end). */
export function prepare(actorFile, receiverFile, step = 2) {
  const A = frames(actorFile), R = frames(receiverFile), n = Math.max(A.length, R.length);
  const fs_ = []; for (let f = 0; f < n; f += step) fs_.push(f); if (fs_[fs_.length - 1] !== n - 1) fs_.push(n - 1);
  const R0 = capsOf(R[0]);
  const base = R0.map(c => Math.min(c.p[1], c.q[1]) - c.rad);
  return fs_.map(f => {
    const a = capsOf(A[Math.min(f, A.length - 1)]), r = capsOf(R[Math.min(f, R.length - 1)]);
    const lifted = new Set(r.filter((c, i) => Math.min(c.p[1], c.q[1]) - c.rad - base[i] > 20).map(c => c.name));
    return { f, a, r, lifted };
  });
}

/** Score one placement [x, z, yaw] (receiver relative to actor, cm / deg). Returns [score, contact, sup, unsup, core]. */
export function score(prep, [x, z, yaw], used = "flying", hit = "flying", touch = 2, deep = 5) {
  let contact = 0, sup = 0, unsup = 0, core = 0;
  const U = PARTS[used] ?? PARTS.flying, H = PARTS[hit] ?? PARTS.flying;
  for (const { a, r, lifted } of prep) {
    const rr = r.map(c => ({ ...c, p: add(rot(c.p, yaw), x, z), q: add(rot(c.q, yaw), x, z) }));
    let isContact = false, isCore = false; const touched = new Set();
    for (const ca of a) for (const cr of rr) {
      const gap = segDist(ca.p, ca.q, cr.p, cr.q) - ca.rad - cr.rad;
      if (gap < touch) {
        touched.add(cr.name);
        if (U.has(ca.name) && H.has(cr.name)) isContact = true;
        if (CORE.has(ca.name) && CORE.has(cr.name) && gap < -deep) isCore = true;
      }
    }
    contact += isContact; core += isCore;
    if (lifted.size) { if ([...lifted].some(n => touched.has(n))) sup++; else unsup++; }
  }
  return [contact + 2 * sup - 2 * unsup - 3 * core, contact, sup, unsup, core];
}
const add = (p, x, z) => [p[0] + x, p[1], p[2] + z];

/** Frame-0 receiver posture summary in its clip frame: pelvis (x, z), pelvis height, head direction from the pelvis. */
export function startPose(file) {
  const fr = frames(file)[0], p = fr[J.pelvis], h = fr[J.head];
  return { pelvis: [Math.round(p[0]), Math.round(p[1]), Math.round(p[2])], headDir: Math.round(Math.atan2(h[0] - p[0], h[2] - p[2]) * 180 / Math.PI), headRise: Math.round(h[1] - p[1]) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const YAWS = [0, 90, 180, 270], XS = [-40, -20, 0, 20, 40], ZS = Array.from({ length: 19 }, (_, i) => -160 + 20 * i);
  const out = { generated_by: "docs/animations/ground-placement-review/scripts/roster_screen.mjs",
    model: { radii_cm: RADIUS, touch_cm: 2, core_depth_cm: 5, lift_cm: 20, step: 2, grid: { yaws: YAWS, x_cm: XS, z_cm: ZS } }, records: [] };
  const t0 = Date.now();
  for (const r of inv.records) {
    const prep = prepare(r.actor.file, r.receiver.file);
    const cat = placementFor(r);
    const used = r.role === "reversal" ? "flying" : r.partUsed, hit = r.role === "reversal" ? "flying" : r.partHit;
    const rows = [];
    for (const yaw of YAWS) for (const x of XS) for (const z of ZS) rows.push([score(prep, [x, z, yaw], used, hit), [x, z, yaw]]);
    rows.sort((p, q) => q[0][0] - p[0][0] || (Math.abs(p[1][0]) + Math.abs(p[1][1])) - (Math.abs(q[1][0]) + Math.abs(q[1][1])));
    const atCat = score(prep, cat, used, hit), at00 = score(prep, [0, 0, 0], used, hit);
    const best = rows[0];
    const bestAtCatYaw = rows.find(row => row[1][2] === cat[2]);
    const rank = 1 + rows.filter(row => row[0][0] > atCat[0]).length;
    const m = mesh.records["R" + r.record];
    out.records.push({
      record: r.record, name: r.name, category: r.category, role: r.role, reviewed: r.reviewed, frames: prep.length, used, hit,
      receiverStart: startPose(r.receiver.file), actorStart: startPose(r.actor.file),
      category_placement: cat, at_category: atCat, at_0_0: at00, rank_of_category: rank, of: rows.length,
      best: { placement: best[1], score: best[0] }, best_at_category_yaw: { placement: bestAtCatYaw[1], score: bestAtCatYaw[0] },
      top5: rows.slice(0, 5).map(row => [row[1], row[0][0]]),
      mesh: m ? { at_category: m.score, at_0_0: m.catalog_0_0.score } : null,
    });
    process.stderr.write(`${r.record} ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
  }
  fs.writeFileSync(path.resolve(here, "../roster/screen.json"), JSON.stringify(out, null, 1) + "\n");
}
