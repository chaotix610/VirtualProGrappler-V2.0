// Derived continuation placements for every roster ground hold/pin (decision 2's rule, approved 2026-11-24), from each
// part 1's category placement. The engine re-anchors the actor at the continuation start (mat.ts reanchorContinuation)
// and places the receiver from him by the continuation's placement. Since decision log §36 it applies no part-1 end
// turn at that handoff (pairedMoves.ts continuesInLoop): a loop continues its move's clip frame. So with part-1
// placement (t1, y1) and clip pelvis samples a(n), r(n), ca(0), cr(0):
//   t_c = t1 + rot(r(n) - cr(0), y1) - (a(n) - ca(0)),   y_c = y1                (continuations.mjs's formula)
// The receiver's pelvis then continues exactly; the "pose jump" columns are what is left (per joint, pelvis-aligned,
// mean / max cm). `part1EndTurns` records the turns the engine now defers to the release.
//   node docs/animations/ground-placement-review/scripts/roster_continuations.mjs   -> ../roster/continuations.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "../../grapple-source-packet/scripts/glb.mjs";
import { placementFor } from "./roster_screen.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const inv = JSON.parse(fs.readFileSync(path.resolve(here, "../roster/roster_inventory.json"), "utf8"));
const rot = ([x, y, z], yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c + z * s, y, z * c - x * s]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = y => { const v = ((y % 360) + 360) % 360; return Math.abs(v - 360) < 0.5 || Math.abs(v) < 0.5 ? 0 : +v.toFixed(1); };
/** Pose-only jump: frame b (turned by yaw) against frame a, pelvises aligned horizontally. */
function poseJump(a, b, yaw = 0) {
  const bb = b.map(p => rot(p, yaw)), off = [a[0][0] - bb[0][0], 0, a[0][2] - bb[0][2]];
  let s = 0, m = 0;
  a.forEach((p, i) => { const d = Math.hypot(p[0] - bb[i][0] - off[0], p[1] - bb[i][1], p[2] - bb[i][2] - off[2]); s += d; m = Math.max(m, d); });
  return { meanCm: +(s / a.length).toFixed(1), maxCm: +m.toFixed(1) };
}
const frames = new Map(); const F = f => { if (!frames.has(f)) frames.set(f, load(f).frames); return frames.get(f); };

const out = [];
for (const r of inv.records) {
  const c = r.continuation; if (!c) continue;
  const [px, pz, y1] = placementFor(r), t1 = [px, 0, pz];
  const A = F(r.actor.file), R = F(r.receiver.file), CA = F(c.actor.file), CR = F(c.receiver.file);
  const an = A[A.length - 1], rn = R[R.length - 1], tA = r.actor.endTurn, tR = r.receiver.endTurn;
  const yc = y1;
  const tc = sub(add(t1, rot(sub(rn[0], CR[0][0]), y1)), sub(an[0], CA[0][0]));
  out.push({
    record: r.record, name: r.name, category: r.category, reviewed: r.reviewed, continuation: c.record, files: [c.actor.file, c.receiver.file],
    receiverPath: c.receiver.path, currentPlacement: c.receiver.placement, part1Placement: { translation_m: t1.map(v => v / 100), yaw_degrees: y1 },
    part1EndTurns: { actor: tA, receiver: tR },
    derivedContinuationPlacement: { translation_m: [tc[0], 0, tc[2]].map(v => +(v / 100).toFixed(2) + 0), yaw_degrees: norm(yc) },
    // Pose-only jumps under the rule: each member's loop frame 0 against his last part-1 frame (no turn at the handoff).
    rulePoseJumpCm: { actor: poseJump(an, CA[0]), receiver: poseJump(rn, CR[0]) },
    part1PelvisTravelCm: { actor: sub(an[0], A[0][0]).map(Math.round), receiver: sub(rn[0], R[0][0]).map(Math.round) },
  });
}
fs.writeFileSync(path.resolve(here, "../roster/continuations.json"), JSON.stringify(out, null, 1) + "\n");
for (const o of out) {
  const cur = o.currentPlacement, d = o.derivedContinuationPlacement;
  const same = cur && cur.status === "hypothesis" ? Math.hypot(cur.translation_m[0] - d.translation_m[0], cur.translation_m[2] - d.translation_m[2]) * 100 : null;
  console.log(o.reviewed ? "*" : " ", o.category.padEnd(10), String(o.record).padEnd(5), o.name.slice(0, 22).padEnd(22), "cont", String(o.continuation).padEnd(5), o.files[1],
    "derived", JSON.stringify(d.translation_m), d.yaw_degrees, "| pose jump A", o.rulePoseJumpCm.actor.meanCm, "/", o.rulePoseJumpCm.actor.maxCm, "R", o.rulePoseJumpCm.receiver.meanCm, "/", o.rulePoseJumpCm.receiver.maxCm,
    same === null ? "" : `| vs catalog ${same.toFixed(1)} cm`);
}
