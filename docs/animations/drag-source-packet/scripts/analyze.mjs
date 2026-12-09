// Ground drag source packet: finds the drag clips in the unidentified pool and measures them.
//   node docs/animations/drag-source-packet/scripts/analyze.mjs
// Writes ../analysis_results.json. Uses the grapple packet's glb.mjs (which mirrors numericClip).
// 1. Scan every unidentified GLB (and the drag files moved out of the pool) for a member that stays lying while it travels.
// 2. Summarise the 12326–12357 block (four groups of entry, loop and two short pairs).
// 3. Rigid-grip fit per loop: for each yaw, the translation t that best satisfies
//    hand(f) = rotate(receiverJoint(f), yaw) + t over every loop frame (t is the receiver's placement).
// 4. Chain continuity: 12168 → entry → loop → wrap → let-go → free poses, and the let-go pop from each loop frame.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, pathOf, poseDist, JOINTS } from "../../grapple-source-packet/scripts/glb.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "../../../..");
const POOL = path.join(REPO, "assets/animations/unidentified");
// The 24 drag files were found in the pool and moved here on integration (2026-11-25); the scan covers both.
const MOVED = path.join(REPO, "assets/animations/shared/ground/dragging");
const r1 = v => +v.toFixed(1);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
// Torso facing: (left upper arm - right upper arm) x (neck - pelvis); +y = face up when lying.
const facing = fr => unit(cross(sub(fr[11], fr[18]), sub(fr[3], fr[0])));
// Engine rotate convention (geometry.rotate): x' = x c + z s, z' = z c - x s.
const rot = ([x, y, z], yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c + z * s, y, z * c - x * s]; };
const absDist = (a, b) => a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]), 0) / a.length;
const shift = (fr, dx, dz) => fr.map(([x, y, z]) => [x + dx, y, z + dz]);
const clip = id => {
  const direct = path.join(POOL, "unnamed", `unnamed-${id}.glb`);
  return load(fs.existsSync(direct) ? direct : pathOf(id));
};
const relPath = id => path.relative(REPO, clip(id).path);

// 1. Pool scan.
const REF = { stance: load(11737).frames[0], bent: load(12358).frames[0], lyingFaceUp: load(12877).frames[0], lyingFaceDown: load(12878).frames[0] };
const nearest = fr => { const [pose, d] = Object.entries(REF).map(([k, v]) => [k, poseDist(fr, v).mean]).sort((a, b) => a[1] - b[1])[0]; return { pose, meanCm: r1(d) }; };
const files = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".glb")) files.push(p); } };
walk(POOL);
if (fs.existsSync(MOVED)) walk(MOVED);
const summarise = (p, F) => {
  const n = F.length, pel = F.map(f => f[0]);
  let maxFromStart = 0;
  for (const q of pel) maxFromStart = Math.max(maxFromStart, Math.hypot(q[0] - pel[0][0], q[2] - pel[0][2]));
  return {
    path: path.relative(REPO, p), samples: n,
    lyingShare: +(F.filter(f => f[0][1] < 35 && Math.abs(facing(f)[1]) > 0.5).length / n).toFixed(2),
    travelCm: { net: r1(Math.hypot(pel[n - 1][0] - pel[0][0], pel[n - 1][2] - pel[0][2])), max: r1(maxFromStart) },
    poseSeamCm: r1(poseDist(F[0], F[n - 1]).mean), first: nearest(F[0]), last: nearest(F[n - 1]),
  };
};
const scanned = files.map(p => summarise(p, load(p).frames));
const lyingTravellers = scanned.filter(r => r.lyingShare > 0.7 && r.travelCm.max > 40).sort((a, b) => b.travelCm.max - a.travelCm.max);
// A dragged body: lying throughout, travelling, and returning to its own pose (a seamless travelling loop).
const draggedLoops = lyingTravellers.filter(r => r.lyingShare === 1 && r.poseSeamCm < 5);

// 2. The block.
const GROUPS = [
  { key: "faceUpHead", base: 12326 }, { key: "faceUpFeet", base: 12334 },
  { key: "faceDownHead", base: 12342 }, { key: "faceDownFeet", base: 12350 },
];
const PARTS = [["entry", 0], ["loop", 2], ["letGo", 4], ["shortVariant", 6]];
const block = [];
for (let id = 12326; id <= 12357; id++) block.push({ file: id, ...summarise(clip(id).path, clip(id).frames) });

// 3. Grip fits.
const HANDS = [JOINTS.indexOf("left-hand"), JOINTS.indexOf("right-hand")];
function gripFit(actorFile, receiverFile, yaws) {
  const A = clip(actorFile).frames, R = clip(receiverFile).frames, n = Math.min(A.length, R.length), rows = [];
  for (const hand of HANDS) for (let j = 0; j < JOINTS.length; j++) for (const yaw of yaws) {
    const d = A.slice(0, n).map((a, f) => sub(a[hand], rot(R[f][j], yaw)));
    const t = [0, 1, 2].map(k => d.reduce((s, v) => s + v[k], 0) / n);
    const res = Math.sqrt(d.reduce((s, v) => s + (v[0] - t[0]) ** 2 + (v[1] - t[1]) ** 2 + (v[2] - t[2]) ** 2, 0) / n);
    rows.push({ hand: JOINTS[hand], joint: JOINTS[j], yaw, translationCm: t.map(v => Math.round(v)), residualCm: r1(res) });
  }
  return rows.sort((a, b) => a.residualCm - b.residualCm);
}

// 4. Chain continuity.
const setupEnd = load(12168).frames.at(-1);
const groups = {};
for (const g of GROUPS) {
  const files = Object.fromEntries(PARTS.map(([part, off]) => [part, { actor: g.base + off, receiver: g.base + off + 1 }]));
  const free = gripFit(files.loop.actor, files.loop.receiver, Array.from({ length: 72 }, (_, i) => i * 5)).slice(0, 5);
  const aligned = gripFit(files.loop.actor, files.loop.receiver, [free[0].yaw < 90 || free[0].yaw > 270 ? 0 : 180]).slice(0, 5);
  const chain = {};
  for (const [role, k] of [["actor", 0], ["receiver", 1]]) {
    const E = clip(g.base + k).frames, O = clip(g.base + 2 + k).frames, S = clip(g.base + 4 + k).frames, V = clip(g.base + 6 + k).frames;
    const travel = [O.at(-1)[0][0] - O[0][0][0], O.at(-1)[0][2] - O[0][0][2]];
    const free0 = role === "actor" ? setupEnd : load(g.key.startsWith("faceUp") ? 12877 : 12878).frames[0];
    const pops = O.slice(0, -1).map(f => r1(poseDist(f, S[0]).mean));
    chain[role] = {
      samples: { entry: E.length, loop: O.length, letGo: S.length, shortVariant: V.length },
      freeToEntryStartPoseCm: r1(poseDist(free0, E[0]).mean),
      entryEndToLoopStartCm: { pose: r1(poseDist(E.at(-1), O[0]).mean), absolute: r1(absDist(E.at(-1), O[0])) },
      loopTravelCm: travel.map(r1),
      loopWrapWithTravelCm: r1(absDist(O.at(-1), shift(O[0], travel[0], travel[1]))),
      letGoAuthoredAt: absDist(O[0], S[0]) < absDist(O.at(-1), S[0]) ? "loop start" : "loop end",
      letGoPopFromLoopFramePoseCm: { atWrap: pops[0], worst: Math.max(...pops), perFrame: pops },
      letGoEndToFreePoseCm: r1(poseDist(S.at(-1), free0).mean),
      shortVariantVsLetGo: { sameSamples: V.length === S.length, meanAbsoluteCm: r1(V.slice(0, Math.min(V.length, S.length)).reduce((s, f, i) => s + absDist(f, S[i]), 0) / Math.min(V.length, S.length)) },
    };
  }
  groups[g.key] = {
    files: Object.fromEntries(Object.entries(files).map(([part, f]) => [part, { ...f, actorPath: relPath(f.actor), receiverPath: relPath(f.receiver) }])),
    gripFitFreeYaw: free, gripFitAlignedYaw: aligned, chain,
  };
}

const out = {
  generated: "2026-11-25", pool: [path.relative(REPO, POOL), path.relative(REPO, MOVED)], scannedFiles: scanned.length,
  lyingTravellers, draggedLoops, block, groups,
};
fs.writeFileSync(path.resolve(here, "../analysis_results.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`scanned ${scanned.length}; lying travellers ${lyingTravellers.length}; seamless dragged loops: ${draggedLoops.map(r => path.basename(r.path)).join(", ")}`);
for (const [k, g] of Object.entries(groups)) {
  const a = g.gripFitAlignedYaw[0];
  console.log(k.padEnd(13), `loop ${g.files.loop.actor}/${g.files.loop.receiver}`, `${a.hand}→${a.joint} yaw ${a.yaw} t ${a.translationCm} res ${a.residualCm}`,
    `| entry→loop ${g.chain.actor.entryEndToLoopStartCm.absolute}/${g.chain.receiver.entryEndToLoopStartCm.absolute}`,
    `| wrap ${g.chain.actor.loopWrapWithTravelCm}/${g.chain.receiver.loopWrapWithTravelCm}`,
    `| let-go pop wrap ${g.chain.actor.letGoPopFromLoopFramePoseCm.atWrap}/${g.chain.receiver.letGoPopFromLoopFramePoseCm.atWrap} worst ${g.chain.actor.letGoPopFromLoopFramePoseCm.worst}/${g.chain.receiver.letGoPopFromLoopFramePoseCm.worst}`);
}
