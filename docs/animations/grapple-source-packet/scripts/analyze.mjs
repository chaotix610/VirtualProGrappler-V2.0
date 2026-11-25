// Package-B headless evidence: identities, loopability, handoffs, release candidates and the
// source front-grapple placement survey. Reads only repository GLBs and the catalog; writes
// ../analysis_results.json. Run from anywhere:  node docs/animations/grapple-source-packet/scripts/analyze.mjs
//
// glb.mjs mirrors src/data/combat/clips.ts numericClip (world joint positions in game units, cm).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, pathOf, poseDist, bestYaw, JOINTS } from "./glb.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../../..") + "/";
const cat = JSON.parse(fs.readFileSync(REPO + "data/animations/animations.json"));
const byId = new Map(cat.animations.map(a => [a.id, a]));
const r1 = v => Math.round(v * 10) / 10;
const J = n => JOINTS.indexOf(n);

// AnimationPlayer.localJoints: extracted root travel is removed and the first frame's root restored.
const local = (clip, f, rootMotion) => {
  const fr = clip.frames[f], r = fr[0], r0 = clip.frames[0][0];
  return rootMotion ? fr.map(([x, y, z]) => [x - r[0] + r0[0], y, z - r[2] + r0[2]]) : fr;
};
const jump = (a, b) => {
  let max = 0, sum = 0, joint = "";
  a.forEach((p, i) => { const d = Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]); sum += d; if (d > max) { max = d; joint = JOINTS[i]; } });
  return { max: r1(max), mean: r1(sum / a.length), joint };
};
const maxStep = (clip, rootMotion) => {
  let m = 0;
  for (let f = 1; f < clip.frames.length; f++) m = Math.max(m, jump(local(clip, f - 1, rootMotion), local(clip, f, rootMotion)).max);
  return r1(m);
};
const closest = (fr, clip, frames = clip.frames.length) => {
  let best = null;
  for (let i = 0; i < frames; i++) { const d = poseDist(fr, clip.frames[i]); if (!best || d.mean < best.mean) best = { frame: i, mean: r1(d.mean), max: r1(d.max) }; }
  return best;
};
const hipYaw = fr => { const l = fr[J("left-upper-leg")], r = fr[J("right-upper-leg")]; return Math.atan2(-(l[2] - r[2]), l[0] - r[0]) * 180 / Math.PI; };

const out = { generated_by: "docs/animations/grapple-source-packet/scripts/analyze.mjs", units: "game units (cm) unless named _m" };

// 1. Identities: embedded asset.extras.animation_file and animation extras.file for every reviewed file.
const reviewed = [11737, 11892, 11893, 11905, 11906, 11907, 11908, 11921, 11922, 11929, 11930, 11935, 11936, 11937, 11938, 11939, 11940];
out.identities = reviewed.map(file => {
  const p = pathOf(file), buf = fs.readFileSync(p), g = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)));
  const rel = path.relative(REPO + "assets/animations", p), entry = cat.animations.find(a => a.path === rel);
  return { file, path: rel, catalog_id: entry?.id ?? null, asset_extras_file: g.asset.extras.animation_file,
    animation_extras_file: g.animations[0].extras.file, name: g.animations[0].name,
    played_half_frames: g.animations[0].extras.played_half_frames, identical_to: entry?.identical_to?.map(i => i.id) ?? [] };
});

// 2. Timing-source search: no row in either research timing table.
const csv = f => fs.readFileSync(REPO + "data/reference/no-mercy/" + f, "utf8").split("\n");
const engineIds = new Set(csv("nm-engine-animations.csv").slice(1).map(l => Number(l.split(",")[0])));
const timingFiles = new Set(csv("nm-move-timing.csv").slice(1).map(l => Number(l.split(",")[4])));
out.timing_rows = Object.fromEntries([11892, 11893, 11905, 11906, 11907, 11908].map(f => [f, { engine_csv: engineIds.has(f), move_timing_csv: timingFiles.has(f) }]));

const LA = load(11905), LT = load(11906), RA = load(11907), RT = load(11908), W = load(11892), S = load(11893), ST = load(11737);

// 3. Loop check and root travel.
out.lockup_loop = [LA, LT].map(c => {
  const d = poseDist(c.frames[0], c.frames.at(-1)), a = c.frames[0][0], b = c.frames.at(-1)[0];
  let wander = 0; for (const fr of c.frames) wander = Math.max(wander, Math.hypot(fr[0][0] - a[0], fr[0][2] - a[2]));
  return { file: c.file, played_half_frames: c.played, first_vs_last_max: r1(d.max), first_vs_last_mean: r1(d.mean),
    largest_in_clip_step: maxStep(c, false), net_root_travel_xz: [r1(b[0] - a[0]), r1(b[2] - a[2])], max_root_wander_xz: r1(wander) };
});

// 4. Grab attempt contact window -> lock-up actor start.
out.grab_to_lockup = [[W, [12, 13, 14, 15, 22]], [S, [19, 20, 21, 22, 34]]].flatMap(([c, fs]) => fs.map(f => ({
  file: c.file, frame: f, to_11905_f0: jump(local(c, f, true), local(LA, 0, false)),
  closest_11905_frame: closest(c.frames[f], LA, 31).frame, grabber_pelvis_travel_z: r1(c.frames[f][0][2] - c.frames[0][0][2]) })));
out.receiver_snap_standing_to_11906_f0 = jump(ST.frames[0], LT.frames[0]);

// 5. Release candidates: start pose against the lock-up loop, end pose against standing.
const candidates = [11898, 11907, 11908, 11909, 11910, 11921, 11922, 11923, 11924, 11929, 11930, 11935, 11936, 11937, 11938, 11939, 11940, 12438];
out.release_candidates = candidates.map(file => {
  const c = load(file), s = c.frames[0], e = c.frames.at(-1), st = bestYaw(e, ST.frames[0]);
  return { file, name: c.name, played_half_frames: c.played,
    start_closest_11905: closest(s, LA, 31), start_closest_11906: closest(s, LT, 31),
    end_closest_11905: closest(e, LA, 31), end_closest_11906: closest(e, LT, 31),
    end_vs_standing_mean: r1(st.mean), root_travel_xz: [r1(e[0][0] - s[0][0]), r1(e[0][2] - s[0][2])],
    pelvis_y: [r1(s[0][1]), r1(e[0][1])] };
});

// 6. Lock-up -> release handoff by loop phase (no re-placement at release in Grapples.beginRelease).
out.lockup_to_release = Array.from({ length: 30 }, (_, k) => ({ phase: k,
  actor: jump(local(LA, k, false), local(RA, 0, true)), target: jump(local(LT, k, false), local(RT, 0, true)) }));
out.lockup_phase_vs_frame0_worst = [LA, LT].map(c => {
  let w = { max: 0 }, at = 0; for (let k = 0; k < 30; k++) { const j = jump(c.frames[k], c.frames[0]); if (j.max > w.max) { w = j; at = k; } }
  return { file: c.file, worst: w, phase: at };
});
out.in_clip_steps = { 11905: maxStep(LA, false), 11906: maxStep(LT, false), 11907: maxStep(RA, true), 11908: maxStep(RT, true) };
const stance = hipYaw(ST.frames[0]);
out.facing_hip_yaw_vs_standing = Object.fromEntries([RA, RT, W, S, LA, LT].map(c => [c.file,
  { first: r1(hipYaw(c.frames[0]) - stance), last: r1(hipYaw(c.frames.at(-1)) - stance) }]));

// 7. Source front-grapple placement survey: move pairs with raw placement whose halves start in the lock-up loop.
const survey = [];
for (const t of cat.animations) {
  if (t.role !== "target" || !t.placement?.raw || !t.pair?.actor_id) continue;
  const a = byId.get(t.pair.actor_id); if (!a) continue;
  const A = load(REPO + "assets/animations/" + a.path), T = load(REPO + "assets/animations/" + t.path);
  const sa = closest(A.frames[0], LA, 30), stt = closest(T.frames[0], LT, 30);
  if (sa.mean >= 5 || stt.mean >= 5) continue;
  const pa = A.frames[0][0], pt = T.frames[0][0], d = t.placement.raw.distance_units, turn = t.placement.raw.turn_units;
  survey.push({ target: t.id, actor_start_mean: sa.mean, target_start_mean: stt.mean, raw: t.placement.raw,
    pelvis_separation_at_raw: r1(Math.hypot(-pt[0] - pa[0], (d - pt[2]) - pa[2])), turn });
}
const hist = {}; for (const s of survey) { const k = `${s.raw.distance_units}/${s.raw.turn_units}`; hist[k] = (hist[k] ?? 0) + 1; }
const seps = survey.map(s => s.pelvis_separation_at_raw).sort((a, b) => a - b);
const allRaw = {}; for (const a of cat.animations) if (a.placement?.raw) { const k = `${a.placement.raw.distance_units}/${a.placement.raw.turn_units}`; allRaw[k] = (allRaw[k] ?? 0) + 1; }
out.front_grapple_placement_survey = { pairs_starting_in_lockup_pose: survey.length, raw_placement_histogram: hist,
  catalog_raw_placement_values: allRaw, pelvis_separation_at_raw: { min: seps[0], median: seps[Math.floor(seps.length / 2)], max: seps.at(-1) },
  sample: survey.slice(0, 12) };

fs.writeFileSync(path.resolve(HERE, "../analysis_results.json"), JSON.stringify(out, null, 1) + "\n");
console.log("wrote analysis_results.json:", Object.keys(out).join(", "));
console.log("lock-up loop:", JSON.stringify(out.lockup_loop));
console.log("front-grapple survey:", JSON.stringify({ n: survey.length, hist, seps: out.front_grapple_placement_survey.pelvis_separation_at_raw }));
