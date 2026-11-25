// Pose summary for the shared mat pairs (actor file a, target a+1): first / middle / last sample.
//   node shared_poses.mjs 12358 12360 ...
import { load } from "../../grapple-source-packet/scripts/glb.mjs";
import { line } from "./poses.mjs";
for (const a of process.argv.slice(2).map(Number)) {
  const A = load(a).frames, R = load(a + 1).frames, n = Math.min(A.length, R.length) - 1;
  console.log(`${a}/${a + 1} ${load(a).path.split("/").pop()} (${n})`);
  for (const f of [0, Math.round(n / 2), n]) console.log(`  f${f} A ${line(A[f])}\n       R ${line(R[f])}`);
}
