// Pick-up (56/57) source packet: branch structure, endings, pair relations and fitted end turns of the shared pick-up
// chains, decoded with the grapple packet's glb.mjs (which mirrors numericClip). Writes ../analysis_results.json.
//   node docs/animations/pick-up-source-packet/scripts/analyze.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, poseDist } from "../../grapple-source-packet/scripts/glb.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const r1 = v => +v.toFixed(1);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Engine rotate convention (geometry.rotate): x' = x c + z s, z' = z c - x s.
const rot = ([x, y, z], yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c + z * s, y, z * c - x * s]; };
const heading = fr => { const f = cross(sub(fr[11], fr[18]), sub(fr[3], fr[0])); return Math.atan2(f[0], f[2]) * 180 / Math.PI; };
const wrap = d => ((d + 540) % 360) - 180;
const absd = (a, b) => a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]), 0) / a.length;
function fit(a, b) { let best = null; for (let y = -180; y < 180; y++) { const d = poseDist(a, b, y).mean; if (!best || d < best.d) best = { y, d }; } return { yaw: best.y, poseCm: r1(best.d) }; }

const REF = {
  stance: load(11737).frames[0], backToStance: load(12519).frames[0], bent: load(12358).frames[0],
  lyingFaceUp: load(12877).frames[0], lyingFaceDown: load(12878).frames[0], sittingPose25: load(12202).frames[0], kneelingPose26: load(12227).frames[0],
  sittingGetUp12220: load(12220).frames[0], kneelingGetUp12245: load(12245).frames[0],
  dazed12558: load(12558).frames[0], doubledOver12562: load(12562).frames[0],
  lockupActor: load(11905).frames[0], lockupTarget: load(11906).frames[0], backHoldActor: load(11909).frames[0], backHoldTarget: load(11910).frames[0],
};
const nearest = fr => Object.entries(REF).map(([k, v]) => [k, fit(fr, v)]).sort((a, b) => a[1].poseCm - b[1].poseCm).slice(0, 2)
  .map(([pose, f]) => ({ pose, ...f }));

// Approaches: long form steps 1–5 and short form steps 1–3 (actor file; receiver = actor + 1). Placements: the recorded
// step-1 placements (ground placement review, decision 7); short forms 3/4 fitted in this packet (blender_pickup.py).
const APPROACHES = {
  1: { posture: "face up", headOn: "left", long: [12248, 12174, 12178, 12182, 12198], short: [12206, 12210, 12214], placement: [[6, 0, 76], 90], shortPlacement: [[6, 0, 76], 90] },
  2: { posture: "face up", headOn: "right", long: [12250, 12176, 12180, 12184, 12200], short: [12208, 12212, 12216], placement: [[-6, 0, 76], 270], shortPlacement: [[-6, 0, 76], 270] },
  3: { posture: "face down", headOn: "right", long: [12254, 12188, 12192, 12196, 12225], short: [12233, 12237, 12241], placement: [[-23, 0, 75], 90], shortPlacement: [[-31, 0, 99], 90] },
  4: { posture: "face down", headOn: "left", long: [12252, 12186, 12190, 12194, 12223], short: [12231, 12235, 12239], placement: [[22, 0, 76], 270], shortPlacement: [[31, 0, 99], 270] },
};
function join(p, s) {
  const PA = load(p).frames.at(-1), PR = load(p + 1).frames.at(-1), SA = load(s).frames[0], SR = load(s + 1).frames[0];
  const ra = [PR[0][0] - PA[0][0], PR[0][2] - PA[0][2]], rb = [SR[0][0] - SA[0][0], SR[0][2] - SA[0][2]];
  return { poseCm: [r1(poseDist(PA, SA).mean), r1(poseDist(PR, SR).mean)], absoluteCm: [r1(absd(PA, SA)), r1(absd(PR, SR))], pairRelationChangeCm: r1(Math.hypot(ra[0] - rb[0], ra[1] - rb[1])) };
}
function relation(A, R, [t, yaw]) {
  const Rw = R.map(j => { const v = rot(j, yaw); return [v[0] + t[0], v[1], v[2] + t[2]]; });
  const ha = heading(A), d = sub(Rw[0], A[0]), local = rot(d, -ha);
  return { receiverPelvisRightCm: r1(local[0]), receiverPelvisAheadCm: r1(local[2]), receiverFacingRelativeDeg: r1(wrap(heading(Rw) - ha)) };
}
const step = file => { const A = load(file).frames, R = load(file + 1).frames; return { actor: file, receiver: file + 1, samples: [A.length, R.length], A, R }; };

const out = { generated: "2026-11-25", approaches: {}, references: {} };
for (const [ap, c] of Object.entries(APPROACHES)) {
  const L = c.long.map(step), S = c.short.map(step);
  const describe = (s, placement) => ({
    actor: s.actor, receiver: s.receiver, samples: s.samples,
    start: { actor: nearest(s.A[0]), receiver: nearest(s.R[0]) }, end: { actor: nearest(s.A.at(-1)), receiver: nearest(s.R.at(-1)) },
    rootTravelCm: [r1(Math.hypot(s.A.at(-1)[0][0] - s.A[0][0][0], s.A.at(-1)[0][2] - s.A[0][0][2])), r1(Math.hypot(s.R.at(-1)[0][0] - s.R[0][0][0], s.R.at(-1)[0][2] - s.R[0][0][2]))],
    endRelation: relation(s.A.at(-1), s.R.at(-1), placement),
  });
  const [s1, s2, s3, s4, s5] = c.long, [f1, f2, f3] = c.short;
  out.approaches[ap] = {
    posture: c.posture, headOnAttackers: c.headOn, placement: c.placement, shortPlacement: c.shortPlacement,
    long: L.map(s => describe(s, c.placement)), short: S.map(s => describe(s, c.shortPlacement)),
    joins: {
      "1->2": join(s1, s2), "2->3": join(s2, s3), "2->4": join(s2, s4), "1->5": join(s1, s5), "3->4 (not a join)": join(s3, s4), "2->5 (not a join)": join(s2, s5),
      "short 1->2": join(f1, f2), "short 1->3": join(f1, f3),
    },
  };
}
for (const [label, a, placement] of [["lock-up 11905/11906", 11905, [[0, 0, 63], 180]], ["back hold 11909/11910", 11909, [[0, 0, 47], 0]]]) {
  out.references[label] = relation(load(a).frames[0], load(a + 1).frames[0], placement);
}
// Fitted end turns (engine sign): each ending's last frame against the next state's first frame.
const NEXT = { stance: REF.backToStance, doubledOver: REF.doubledOver12562, sitting: REF.sittingPose25, kneeling: REF.kneelingPose26, backHoldActor: REF.backHoldActor, backHoldTarget: REF.backHoldTarget };
const endings = [];
for (const c of Object.values(APPROACHES)) {
  const up = c.posture === "face up";
  const [, , s3, s4, s5] = c.long, [, f2, f3] = c.short;
  for (const [file, aNext, rNext] of [[s3, "stance", "stance"], [s4, up ? "doubledOver" : "backHoldActor", up ? "stance" : "backHoldTarget"], [s5, "stance", up ? "sitting" : "kneeling"],
    [f2, "stance", "stance"], [f3, up ? "doubledOver" : "backHoldActor", up ? "stance" : "backHoldTarget"]]) {
    endings.push({ file, next: aNext, ...fit(load(file).frames.at(-1), NEXT[aNext]) });
    endings.push({ file: file + 1, next: rNext, ...fit(load(file + 1).frames.at(-1), NEXT[rNext]) });
  }
}
out.endTurns = endings;
fs.writeFileSync(path.resolve(here, "../analysis_results.json"), JSON.stringify(out, null, 1) + "\n");
for (const [ap, a] of Object.entries(out.approaches)) {
  console.log(`approach ${ap} (${a.posture}, head on the attacker's ${a.headOnAttackers})`);
  for (const [k, j] of Object.entries(a.joins)) console.log(`  ${k.padEnd(18)} pose ${j.poseCm}  abs ${j.absoluteCm}  pair ${j.pairRelationChangeCm}`);
  a.long.forEach((s, i) => console.log(`  step ${i + 1} ${s.actor}: end actor ${s.end.actor[0].pose} ${s.end.actor[0].poseCm}, receiver ${s.end.receiver[0].pose} ${s.end.receiver[0].poseCm}; relation ${JSON.stringify(s.endRelation)}`));
}
console.log("references", JSON.stringify(out.references));
