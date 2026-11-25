// Step-to-step continuity of the shared pin-cover and pick-up chains (same clip frame): mean / max cm between a
// step's last sample and the next step's first, per member. ~0 means one placement serves the whole chain.
//   node chains.mjs  -> ../chains.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, pathOf } from "../../grapple-source-packet/scripts/glb.mjs";
const here = path.dirname(fileURLToPath(import.meta.url));
const d = (a, b) => { let s = 0, m = 0; a.forEach((p, i) => { const x = Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]); s += x; m = Math.max(m, x); }); return [+(s / a.length).toFixed(1), +m.toFixed(1)]; };
// Pose-only jump under the approved pelvis re-anchoring rule: both frames taken relative to their pelvis (x, z).
const dp = (a, b) => d(a.map(p => [p[0] - a[0][0], p[1], p[2] - a[0][2]]), b.map(p => [p[0] - b[0][0], p[1], p[2] - b[0][2]]));
const name = f => (pathOf(f) ?? "").split("/").pop();
const chains = {};
// Pin covers: approach k steps 1-4 are files base, base+2, base+4, base+6 (actor; target +1).
for (const [k, base] of [[1, 12256], [2, 12266], [3, 12276], [4, 12286]]) chains[`pin approach ${k}`] = [0, 2, 4, 6].map(i => base + i);
// Pick-ups: find steps 1-5 per approach by file name.
const ids = {};
for (let f = 11900; f < 12400; f++) { const n = name(f); const m = n.match(/^picking-up-a-downed-target-approach-(\d)-step-(\d)\.glb$/); if (m) (ids[m[1]] ??= {})[m[2]] = f; }
for (const [k, steps] of Object.entries(ids)) chains[`pick-up approach ${k}`] = Object.keys(steps).sort().map(s => steps[s]);
const out = {};
for (const [chain, files] of Object.entries(chains)) {
  out[chain] = files.map((f, i) => {
    const A = load(f).frames, R = load(f + 1).frames;
    const row = { actor: f, target: f + 1, actorClip: name(f), targetClip: name(f + 1), samples: A.length - 1 };
    if (i > 0) { const pa = load(files[i - 1]).frames, pr = load(files[i - 1] + 1).frames; row.fromPreviousCm = { actor: d(pa[pa.length - 1], A[0]), target: d(pr[pr.length - 1], R[0]) };
      row.poseOnlyWithReanchorCm = { actor: dp(pa[pa.length - 1], A[0]), target: dp(pr[pr.length - 1], R[0]) }; }
    return row;
  });
}
fs.writeFileSync(path.resolve(here, "../chains.json"), JSON.stringify(out, null, 1) + "\n");
for (const [c, rows] of Object.entries(out)) console.log(c, rows.map(r => `${r.actor}${r.fromPreviousCm ? ` [A ${r.fromPreviousCm.actor[0]} T ${r.fromPreviousCm.target[0]}; re-anchored ${r.poseOnlyWithReanchorCm.actor[0]}/${r.poseOnlyWithReanchorCm.target[0]}]` : ""}`).join(" -> "));
