// Package G (mat) evidence: decodes the shared pin, rollover and pick-up clips and the preview roster's
// ground moves with the grapple packet's glb.mjs (which mirrors numericClip), and writes
// ../analysis_results.json.
//   node docs/animations/mat-source-packet/scripts/analyze.mjs
// Needs ../inventory.json (run the packet's inventory check first).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, pathOf, poseDist } from "../../grapple-source-packet/scripts/glb.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const inventory = JSON.parse(fs.readFileSync(path.resolve(here, "../inventory.json"), "utf8"));
const round = (v, d = 1) => +v.toFixed(d);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
// Torso facing: (left upper arm - right upper arm) x (neck - pelvis). +y = face up when lying.
const facing = fr => unit(cross(sub(fr[11], fr[18]), sub(fr[3], fr[0])));
const spine = fr => unit(sub(fr[3], fr[0]));
const REF = {
  stance: load(11737).frames[0],
  bent: load(12358).frames[0], // first frame of "rolling the target over, approach 1"
  lyingFaceUp: load(12877).frames[0],
  lyingFaceDown: load(12878).frames[0],
};
function nearest(fr) {
  return Object.entries(REF).map(([k, v]) => [k, poseDist(fr, v).mean]).sort((a, b) => a[1] - b[1]).slice(0, 2)
    .map(([k, d]) => ({ pose: k, meanCm: round(d) }));
}
function describe(fr) {
  const f = facing(fr), s = spine(fr);
  return {
    pelvis: fr[0].map(v => round(v, 0)), head: fr[4].map(v => round(v, 0)),
    spine: s.map(v => round(v, 2)), facing: f.map(v => round(v, 2)),
    lying: fr[0][1] < 30 ? (f[1] > 0.5 ? "face up" : f[1] < -0.5 ? "face down" : "side") : null,
    nearest: nearest(fr),
  };
}
function clipSummary(file) {
  const c = load(file), F = c.frames, a = F[0], z = F[F.length - 1];
  return {
    file, clip: path.basename(c.path, ".glb"), name: c.name, playedHalfFrames: c.played,
    first: describe(a), last: describe(z),
    pelvisTravelCm: round(Math.hypot(z[0][0] - a[0][0], z[0][2] - a[0][2])),
    loopSeamMeanCm: round(poseDist(a, z).mean),
  };
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const existing = files => files.filter(f => pathOf(f));

// 1. Shared clips: pin covers (approaches 1-4, steps 1-4, extras), rollovers, pick-up step 1.
const pinFiles = existing([11977, ...range(12256, 12303), 12305, 12311, 12321]);
const rollFiles = range(12358, 12373);
const pickStep1 = [12248, 12249, 12250, 12251, 12252, 12253, 12254, 12255];
const shared = {
  pin: pinFiles.map(clipSummary),
  rollover: rollFiles.map(clipSummary),
  pickUpStep1: pickStep1.map(clipSummary),
};

// 2. Preview ground moves: actor's first pose against the bent pose; receiver's first pose against the lying poses.
const turn180 = p => [-p[0], p[1], -p[2]];
function grip(A, R, flip) {
  const n = Math.min(A.length, R.length), d = [];
  for (let f = Math.floor(n / 2); f < n; f++) {
    let m = Infinity;
    for (const i of [8, 16]) for (const p of R[f]) { const q = flip ? turn180(p) : p; m = Math.min(m, Math.hypot(A[f][i][0] - q[0], A[f][i][1] - q[1], A[f][i][2] - q[2])); }
    d.push(m);
  }
  d.sort((x, y) => x - y);
  return d[Math.floor(d.length / 2)];
}
const seen = new Set(), groundMoves = [];
for (const p of inventory.preview) for (const s of p.slots) {
  if (!s.record || seen.has(s.record)) continue;
  seen.add(s.record);
  const A = load(s.actor.file).frames, R = load(s.receiver.file).frames;
  const g0 = grip(A, R, false), g180 = grip(A, R, true);
  groundMoves.push({
    slot: s.slot, record: s.record, name: s.name, ending: s.ending, actor: s.actor.file, receiver: s.receiver.file,
    catalogPlacement: s.receiver.placement,
    actorFirst: describe(A[0]), receiverFirst: describe(R[0]),
    actorFirstVsBentCm: round(poseDist(A[0], REF.bent).mean),
    gripSecondHalfMedianCm: { yaw0: round(g0), yaw180: round(g180) },
  });
}

const out = {
  generated_by: "docs/animations/mat-source-packet/scripts/analyze.mjs",
  method: "Joint positions in cm from the GLBs (glb.mjs mirrors src/data/combat/clips.ts numericClip). Pose distances are pelvis-relative means over the 19 joints. 'bent' is the first frame of 12358. Grip is the median, over the second half of the move, of the nearest distance from either actor hand to any receiver joint, with the receiver at translation 0 and yaw 0 or 180.",
  references: Object.fromEntries(Object.entries(REF).map(([k, v]) => [k, describe(v)])),
  shared,
  groundMoves,
};
fs.writeFileSync(path.resolve(here, "../analysis_results.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`pin ${shared.pin.length}, rollover ${shared.rollover.length}, pick-up ${shared.pickUpStep1.length}, ground moves ${groundMoves.length}`);
