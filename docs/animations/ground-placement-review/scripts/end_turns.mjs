// End turns on continued moves (decision log §§35–36). Two checks, headless, from the repository GLBs:
// 1. Semantics: for every master clip with a sizeable end turn that ends back in stance (end code 1), is the end turn
//    the clip's final facing (chest direction, engine yaw: positive turns +Z toward +X)? If so, `yaw += endTurn` at a
//    clip end re-aligns the base so the next clip, authored facing +Z, faces where the body already faces.
// 2. Continued moves: for each roster move whose part 1 or loop carries an end turn, the pose jump from part 1's last
//    frame into the loop's first and across the loop seam, with and without the turn (pelvis-aligned, mean / max cm).
//   node docs/animations/ground-placement-review/scripts/end_turns.mjs   -> ../roster/end_turns.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "../../grapple-source-packet/scripts/glb.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const inv = JSON.parse(fs.readFileSync(path.resolve(here, "../roster/roster_inventory.json"), "utf8"));
const rot = ([x, y, z], yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c + z * s, y, z * c - x * s]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const wrap = d => ((d % 360) + 540) % 360 - 180;
/** Chest facing in engine yaw (deg), or null when the torso is lying (chest within 45° of vertical). */
function facing(fr) {
  const f = cross(sub(fr[11], fr[18]), sub(fr[3], fr[0])), l = Math.hypot(...f);
  if (Math.abs(f[1] / l) > 0.7) return null;
  return Math.atan2(f[0], f[2]) * 180 / Math.PI;
}
function poseJump(a, b, yaw = 0) {
  const bb = b.map(p => rot(p, yaw)), off = [a[0][0] - bb[0][0], 0, a[0][2] - bb[0][2]];
  let s = 0, m = 0;
  a.forEach((p, i) => { const d = Math.hypot(p[0] - bb[i][0] - off[0], p[1] - bb[i][1], p[2] - bb[i][2] - off[2]); s += d; m = Math.max(m, d); });
  return [+(s / a.length).toFixed(1), +m.toFixed(1)];
}
const cache = new Map(); const F = f => { if (!cache.has(f)) cache.set(f, load(f).frames); return cache.get(f); };

// 1. Semantics over stance-ending clips.
const STANCE = 11737, stanceFacing = facing(F(STANCE)[0]);
const semantics = [];
for (const c of inv.turnedClips.filter(c => c.endCode === 1)) {
  let fr; try { fr = F(c.file); } catch { continue; }
  const end = facing(fr[fr.length - 1]), start = facing(fr[0]);
  if (end === null || start === null) continue;
  semantics.push({ file: c.file, role: c.role, record: c.record, endTurn: c.endTurn, finalFacing: +end.toFixed(1), startFacing: +start.toFixed(1),
    residual: +wrap(end - stanceFacing - c.endTurn).toFixed(1) });
}
const res = semantics.map(s => Math.abs(s.residual)).sort((a, b) => a - b), q = p => res[Math.min(res.length - 1, Math.floor(p * res.length))];
const summary = { clips: semantics.length, stanceFacing: +stanceFacing.toFixed(1), medianResidualDeg: q(0.5), p90ResidualDeg: q(0.9),
  within20: res.filter(r => r <= 20).length, within45: res.filter(r => r <= 45).length };

// 2. Continued moves with end turns.
const continued = inv.turnedContinuations.map(t => {
  const [a, r, ca, cr] = t.files.map(F), [tA, tR, tCA, tCR] = t.endTurns;
  const member = (p1, loop, turn, loopTurn) => ({
    endTurn: turn, part1FinalFacing: facing(p1[p1.length - 1]) === null ? "lying" : +facing(p1[p1.length - 1]).toFixed(1),
    intoLoop: { unturned: poseJump(p1[p1.length - 1], loop[0]), turned: poseJump(p1[p1.length - 1], loop[0], turn) },
    loopSeam: { unturned: poseJump(loop[loop.length - 1], loop[0]), turned: poseJump(loop[loop.length - 1], loop[0], loopTurn) },
  });
  return { record: t.record, name: t.name, slot: t.slot, ending: t.ending, user: t.user, files: t.files,
    actor: member(a, ca, tA, tCA), receiver: member(r, cr, tR, tCR) };
});
fs.writeFileSync(path.resolve(here, "../roster/end_turns.json"), JSON.stringify({ generated_by: "docs/animations/ground-placement-review/scripts/end_turns.mjs",
  semantics: { summary, clips: semantics }, continued }, null, 1) + "\n");
console.log("semantics", JSON.stringify(summary));
for (const c of continued) for (const role of ["actor", "receiver"]) {
  const m = c[role]; if (!m.endTurn) continue;
  console.log(String(c.record).padEnd(5), c.name.padEnd(24), c.ending.padEnd(7), role.padEnd(8), "turn", m.endTurn, "final facing", m.part1FinalFacing,
    "| into loop unturned", m.intoLoop.unturned.join("/"), "turned", m.intoLoop.turned.join("/"), "| seam unturned", m.loopSeam.unturned.join("/"), "turned", m.loopSeam.turned.join("/"));
}
