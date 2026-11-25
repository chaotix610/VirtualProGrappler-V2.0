// Continuation handoffs (hold loop / pin continuation after part 1), in each member's own clip frame.
// "same-frame" = |C(0) - P1(last)| per joint (mean / max cm): ~0 means the continuation is authored in part 1's
// absolute frame, so it continues at part 1's placement from part 1's starting base.
// "engine now" = the actor's jump in the current engine: the base carries part 1's pelvis travel and the loop
// plays without root motion from it, so the jump is |travel + C(0) - P1(last)|.
//   node continuations.mjs  -> ../continuations.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "../../grapple-source-packet/scripts/glb.mjs";
const here = path.dirname(fileURLToPath(import.meta.url));
const inv = JSON.parse(fs.readFileSync(path.resolve(here, "../inventory.json"), "utf8"));
const stats = (a, b, off = [0, 0, 0]) => { let s = 0, m = 0; a.forEach((p, i) => { const d = Math.hypot(p[0] + off[0] - b[i][0], p[1] - b[i][1], p[2] + off[2] - b[i][2]); s += d; m = Math.max(m, d); }); return { meanCm: +(s / a.length).toFixed(1), maxCm: +m.toFixed(1) }; };
const mesh = JSON.parse(fs.readFileSync(path.resolve(here, "../mesh_results.json"), "utf8"));
const P1 = rec => mesh.records["R" + rec]?.placement ?? null;
const rot = ([x, y, z], yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c + z * s, y, z * c - x * s]; };
// Proposed rule: at a continuation start each member's base is re-anchored so his first continuation pelvis (x, z)
// lands on his last part-1 pelvis; yaw unchanged. The receiver placement that the same rule implies (actor frame):
//   t_c = t_1 + rotate(pR(n) - pCR(0), yaw_1) - (pA(n) - pCA(0)),  yaw_c = yaw_1   (part-1 end turns are 0 here)
function derived(p1, an, rn, ca0, cr0) {
  if (!p1) return null;
  const t1 = p1.translation_m.map(v => v * 100), y = p1.yaw_degrees;
  const dr = rot([rn[0][0] - cr0[0][0], 0, rn[0][2] - cr0[0][2]], y), da = [an[0][0] - ca0[0][0], 0, an[0][2] - ca0[0][2]];
  return { translation_m: [t1[0] + dr[0] - da[0], 0, t1[2] + dr[2] - da[2]].map(v => +(v / 100).toFixed(2) + 0), yaw_degrees: y };
}
const out = [];
for (const r of [...inv.records, ...(inv.otherContinuations ?? []).map(o => ({ ...o, other: true }))]) {
  const c = r.continuation; if (!c) continue;
  const A = load(r.actor.file).frames, R = load(r.receiver.file).frames, CA = load(c.actor.file).frames, CR = load(c.receiver.file).frames;
  const an = A[A.length - 1], rn = R[R.length - 1];
  const tA = [an[0][0] - A[0][0][0], 0, an[0][2] - A[0][0][2]], tR = [rn[0][0] - R[0][0][0], 0, rn[0][2] - R[0][0][2]];
  out.push({
    record: r.record, name: r.name, slot: r.slot, group: r.other ? "other preview hold" : "ground", continuation: c.record, files: [c.actor.file, c.receiver.file], loopSamples: CA.length - 1,
    actorSameFrame: stats(CA[0], an), receiverSameFrame: stats(CR[0], rn),
    part1PelvisTravelCm: { actor: tA.map(v => Math.round(v)), receiver: tR.map(v => Math.round(v)) },
    actorJumpEngineNow: stats(CA[0], an, tA),
    loopSeam: { actor: stats(CA[0], CA[CA.length - 1]), receiver: stats(CR[0], CR[CR.length - 1]) },
    rulePoseJumpCm: { actor: stats(CA[0], an, [an[0][0] - CA[0][0][0], 0, an[0][2] - CA[0][0][2]]), receiver: stats(CR[0], rn, [rn[0][0] - CR[0][0][0], 0, rn[0][2] - CR[0][0][2]]) },
    part1Placement: r.other ? null : P1(r.record),
    derivedContinuationPlacement: r.other ? null : derived(P1(r.record), an, rn, CA[0], CR[0]),
  });
}
fs.writeFileSync(path.resolve(here, "../continuations.json"), JSON.stringify(out, null, 1) + "\n");
for (const o of out) console.log(o.group === "ground" ? "G" : "O", o.slot, o.record, o.name.padEnd(22), "cont", o.continuation, "same-frame A", o.actorSameFrame.meanCm, "R", o.receiverSameFrame.meanCm, "| A travel", o.part1PelvisTravelCm.actor.join(","), "engine-now A jump", o.actorJumpEngineNow.meanCm, "| seam", o.loopSeam.actor.meanCm, o.loopSeam.receiver.meanCm, "| rule pose jump", o.rulePoseJumpCm.actor.meanCm, o.rulePoseJumpCm.receiver.meanCm, o.derivedContinuationPlacement ? "| derived " + JSON.stringify(o.derivedContinuationPlacement) : "");
