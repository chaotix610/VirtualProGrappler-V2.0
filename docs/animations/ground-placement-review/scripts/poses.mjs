// Pose summary per record: actor and receiver pelvis, head, hands and torso facing at the first, middle and last
// sample (clip frame, cm; facing = horizontal direction the chest points, "up"/"down" when lying).
//   node poses.mjs [record|Cn ...]
import { load, JOINTS } from "../../grapple-source-packet/scripts/glb.mjs";
import { pairOf } from "./probe.mjs";
import { fileURLToPath } from "node:url";
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
export function facing(fr) {
  const f = unit(cross(sub(fr[11], fr[18]), sub(fr[3], fr[0])));
  const deg = Math.round(Math.atan2(f[0], f[2]) * 180 / Math.PI);
  return f[1] > 0.7 ? "up" : f[1] < -0.7 ? "down" : `${deg}°`;
}
const r0 = v => v.map(Math.round).join(",");
export function line(fr) {
  return `pel ${r0(fr[0])} head ${r0(fr[4])} hands ${r0(fr[8])}/${r0(fr[16])} feet ${r0(fr[7])}/${r0(fr[14])} face ${facing(fr)}`;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const keys = process.argv.slice(2);
  for (const key of keys) {
    const { A, R, r } = pairOf(key);
    console.log(`${key} ${r.slot} ${r.name}`);
    const n = Math.min(A.length, R.length) - 1;
    for (const f of [0, Math.round(n / 2), n]) console.log(`  f${f} A ${line(A[f])}\n       R ${line(R[f])}`);
  }
}
