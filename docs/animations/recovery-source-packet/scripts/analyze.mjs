// Package-E headless evidence: recovery clip identities, timing rows, lying-pose selection by end code,
// get-up selection by posture, the kneel chain, stun loops/handoffs and the state-153 candidates.
// Reads only repository GLBs, the catalog and the research CSVs; writes ../analysis_results.json.
// Run from anywhere:  node docs/animations/recovery-source-packet/scripts/analyze.mjs
//
// The decoder is package B's glb.mjs, which mirrors src/data/combat/clips.ts numericClip
// (world joint positions in game units, cm). poseDist(a, b, yaw) compares pelvis-relative poses with b
// turned by `yaw` (engine rotate convention). The next clip continues the previous one when the body's yaw
// changes by exactly that best-fit yaw. Every CSV row with an end turn T fits at yaw = -T (section 4), so the
// engine must apply -T; section 9 checks that with the engine's own root-motion and yaw math.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, pathOf, poseDist, JOINTS } from "../../grapple-source-packet/scripts/glb.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../../..") + "/";
const cat = JSON.parse(fs.readFileSync(REPO + "data/animations/animations.json"));
const fileMap = new Map(JSON.parse(fs.readFileSync(REPO + "data/animations/animation-file-map.json")).animations.map(a => [a.file, a.clipId]));
const r1 = v => Math.round(v * 10) / 10;
const J = n => JOINTS.indexOf(n);
const cache = new Map();
const clip = f => { if (!cache.has(f)) cache.set(f, load(f)); return cache.get(f); };
const csvRows = f => { const [h, ...rows] = fs.readFileSync(REPO + "data/reference/no-mercy/" + f, "utf8").trim().split("\n");
  const H = h.split(","); return rows.map(l => { const c = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(x => x.replace(/,$/, "").replace(/^"|"$/g, "")); return Object.fromEntries(H.map((k, i) => [k, c[i]])); }); };
const engine = new Map(csvRows("nm-engine-animations.csv").map(r => [Number(r.anim_id), r]));
const moveTiming = csvRows("nm-move-timing.csv");
const states = new Map(csvRows("nm-player-states.csv").map(r => [Number(r.state_id), r]));
const fine = (a, b, lo = -180, hi = 180) => { let best = null; for (let y = lo; y < hi; y += 1) { const d = poseDist(a, b, y); if (!best || d.mean < best.mean) best = { yaw: y, mean: d.mean, max: d.max }; } return best; };
const d = (a, b, yaw = 0) => { const x = poseDist(a, b, yaw); return { mean: r1(x.mean), max: r1(x.max) }; };
const maxStep = c => { let m = 0; for (let i = 1; i < c.frames.length; i++) m = Math.max(m, poseDist(c.frames[i - 1], c.frames[i], 0).max); return r1(m); };
const rootTravel = c => { const a = c.frames[0][0], b = c.frames.at(-1)[0]; return [r1(b[0] - a[0]), r1(b[2] - a[2])]; };
const hipYaw = fr => { const l = fr[J("left-upper-leg")], r = fr[J("right-upper-leg")]; return Math.atan2(-(l[2] - r[2]), l[0] - r[0]) * 180 / Math.PI; };
const wrap = a => ((a + 540) % 360) - 180;

const LYING = [...Array.from({ length: 24 }, (_, i) => 12877 + i), 12202, 12227, 12520, 12521]; // poses 1..28
const poseOf = file => LYING.indexOf(file) + 1;
const OTHER_LYING = [12613, 12614, 12244, 12308, 12318, 12620, 12709, 12732];
const GETUP_FROM_LYING = [12153, 12154, 12155, 12156, 12158, 12159, 12160, 12161, 12166, 12203, 12220, 12221, 12222, 12228, 12245, 12246, 12247, 11931, 12162, 12163];
const KNEEL = { down: 12168, hold: 12171, up: 12157, upTravel: 12172, up11932: 11932 };
const STUN = [12556, 12557, 12558, 12559, 12562, 12563];
const ROLL153 = [12135, 12136, 12137, 12138, 12139, 12140, 12204, 12218, 12229, 12243];
const TREE = [12076, 12081, 12079];

const out = { generated_by: "docs/animations/recovery-source-packet/scripts/analyze.mjs", units: "game units (cm); angles in degrees",
  yaw_convention: "poseDist(a, b, yaw) turns b by yaw (engine rotate). Continuity needs the engine yaw to change by the best-fit yaw; CSV end turns T fit at -T, so the engine applies engineYaw(T) = -T" };

// 1. Identities and timing rows for every reviewed file.
const reviewed = [...LYING, ...OTHER_LYING, ...GETUP_FROM_LYING, ...Object.values(KNEEL), ...STUN, ...ROLL153, ...TREE, 11737];
out.identities = [...new Set(reviewed)].map(file => {
  const p = pathOf(file), buf = fs.readFileSync(p), g = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)));
  const rel = path.relative(REPO + "assets/animations", p), entry = cat.animations.find(a => a.path === rel), e = engine.get(file);
  return { file, catalog_id: entry?.id ?? null, path: rel, asset_extras_file: g.asset.extras.animation_file, animation_extras_file: g.animations[0].extras.file,
    played_half_frames: g.animations[0].extras.played_half_frames, file_map: fileMap.get(file) ?? null,
    engine_csv: e ? { length: Number(e.length_updates), end_code: Number(e.end_code), end_turn_deg: Number(e.end_turn_deg), used_by: e.used_by } : null,
    identical_to: entry?.identical_to?.map(i => i.id) ?? [] };
});
out.state_rows = Object.fromEntries([49, 50, 51, 52, 78, 79, 153].map(s => [s, states.get(s)]));

// 2. Lying poses: each loops, and its CSV end code is its own lying code (poses 1..24).
out.lying_poses = LYING.map((file, i) => { const c = clip(file), e = engine.get(file);
  return { pose: i + 1, code_by_pattern: 20 + i, file, csv_end_code: e ? Number(e.end_code) : null, csv_length: e ? Number(e.length_updates) : null,
    played_half_frames: c.played, first_vs_last: d(c.frames[0], c.frames.at(-1)), largest_in_clip_step: maxStep(c), root_travel_xz: rootTravel(c), pelvis_y: r1(c.frames[0][0][1]) }; });

// 2b. Each pose against the get-up its posture flags select (face up 12153, face down 12158, 44 -> 12220, 45 -> 12245).
const selectedGetUp = code => code === 44 ? 12220 : code === 45 ? 12245 : code % 2 ? 12158 : 12153;
for (const p of out.lying_poses) { const g = selectedGetUp(p.code_by_pattern); p.selected_get_up = g; p.pose_vs_get_up_start = d(clip(p.file).frames[0], clip(g).frames[0]); }

// 3. End code -> lying pose: every distinct receiver/actor file ending in 20..47 (move CSV + engine CSV),
//    last frame against every lying candidate's frame 0, at the engine-implied yaw (-end turn) and best yaw.
const enders = new Map();
for (const r of moveTiming) { const code = Number(r.end_code), f = Number(r.anim_file); if (code >= 20 && code <= 47 && !enders.has(f)) enders.set(f, { code, turn: Number(r.end_angle_deg), source: "move-csv" }); }
for (const [f, e] of engine) { const code = Number(e.end_code); if (code >= 20 && code <= 47 && !enders.has(f) && !LYING.includes(f)) enders.set(f, { code, turn: Number(e.end_turn_deg), source: "engine-csv" }); }
const candidates = [...LYING, ...OTHER_LYING].map(f => [f, clip(f).frames[0]]);
const byCode = {};
let decoded = 0, missing = 0;
for (const [file, e] of enders) {
  if (!pathOf(file)) { missing++; continue; }
  decoded++;
  const last = clip(file).frames.at(-1);
  const ranked = candidates.map(([f, f0]) => ({ f, at_turn: poseDist(last, f0, -e.turn).mean })).sort((a, b) => a.at_turn - b.at_turn);
  const expected = LYING[e.code - 20], exp = poseDist(last, clip(expected).frames[0], -e.turn);
  const s = (byCode[e.code] ??= { expected_pose: e.code - 19, expected_file: expected, files: 0, closest_is_expected: 0, closest_other: {}, expected_mean: [], expected_max: [] });
  s.files++; s.expected_mean.push(exp.mean); s.expected_max.push(exp.max);
  if (ranked[0].f === expected) s.closest_is_expected++; else s.closest_other[ranked[0].f] = (s.closest_other[ranked[0].f] ?? 0) + 1;
  cache.delete(file);
}
const stats = v => { const s = [...v].sort((a, b) => a - b); return { median: r1(s[Math.floor(s.length / 2)]), p90: r1(s[Math.floor(s.length * 0.9)] ?? s.at(-1)), max: r1(s.at(-1)) }; };
for (const s of Object.values(byCode)) { s.expected_pose_mean = stats(s.expected_mean); s.expected_pose_max = stats(s.expected_max); delete s.expected_mean; delete s.expected_max; }
const totals = Object.values(byCode).reduce((t, s) => ({ files: t.files + s.files, hit: t.hit + s.closest_is_expected }), { files: 0, hit: 0 });
out.end_code_to_lying_pose = { decoded_files: decoded, files_without_glb: missing, closest_is_expected: totals.hit, of: totals.files, by_code: byCode };

// 4. Get-up clips that start lying: closest lying pose at frame 0; end against the kneel hold (12171) at -end turn.
const hold0 = clip(KNEEL.hold).frames[0];
out.getup_from_lying = GETUP_FROM_LYING.map(file => { const c = clip(file), e = engine.get(file);
  const starts = LYING.map(f => ({ pose: poseOf(f), code: 19 + poseOf(f), ...d(c.frames[0], clip(f).frames[0]) })).sort((a, b) => a.mean - b.mean).slice(0, 4);
  const fit = fine(c.frames.at(-1), hold0);
  const csvTurn = e ? Number(e.end_turn_deg) : null;
  return { file, name: c.name, played_half_frames: c.played, csv: e ? { length: Number(e.length_updates), end_code: Number(e.end_code), end_turn_deg: csvTurn } : null,
    closest_start_poses: starts, end_pelvis_y: r1(c.frames.at(-1)[0][1]),
    end_vs_kneel_hold_at_csv_turn: csvTurn === null ? null : d(c.frames.at(-1), hold0, -csvTurn),
    end_vs_kneel_hold_best: { yaw: fit.yaw, implied_end_turn: wrap(-fit.yaw), mean: r1(fit.mean), max: r1(fit.max) },
    hip_yaw_change: r1(wrap(hipYaw(c.frames.at(-1)) - hipYaw(c.frames[0]))) }; });
// Convention check: CSV end turn against the best-fit implied turn for every row that has one.
out.end_turn_convention_check = out.getup_from_lying.filter(g => g.csv && g.end_vs_kneel_hold_best.mean < 5)
  .map(g => ({ file: g.file, csv_end_turn: g.csv.end_turn_deg, implied: g.end_vs_kneel_hold_best.implied_end_turn }));

// 5. The kneel node: stand -> kneel (12168), hold (12171), kneel -> stand (12157 / 12172 / 11932).
const k = Object.fromEntries(Object.entries(KNEEL).map(([n, f]) => [n, clip(f)]));
out.kneel_chain = {
  hold_loop_first_vs_last: d(k.hold.frames[0], k.hold.frames.at(-1)),
  down_end_vs_up_start: d(k.down.frames.at(-1), k.up.frames[0]),
  hold_vs_up_start: d(k.hold.frames[0], k.up.frames[0]),
  hold_vs_up_travel_start: d(k.hold.frames[0], k.upTravel.frames[0]),
  up_root_travel_xz: rootTravel(k.up), up_travel_root_travel_xz: rootTravel(k.upTravel),
  up_end_vs_stance_11737: d(k.up.frames.at(-1), clip(11737).frames[0]), up_travel_end_vs_stance_11737: d(k.upTravel.frames.at(-1), clip(11737).frames[0]),
  kneel_vs_stance_11737_pelvis_y: [r1(hold0[0][1]), r1(clip(11737).frames[0][0][1])],
  identical_11932_to_12157: d(k.up11932.frames[0], k.up.frames[0]).max === 0 && d(k.up11932.frames.at(-1), k.up.frames.at(-1)).max === 0,
};

// 6. Standing stuns: loops, wait -> recover handoffs at every waiting phase, and the entry pose from code-3/4 endings.
const s = Object.fromEntries(STUN.map(f => [f, clip(f)]));
out.stun_clips = STUN.map(f => ({ file: f, name: s[f].name, csv: engine.get(f) ? { length: Number(engine.get(f).length_updates), end_code: Number(engine.get(f).end_code) } : null,
  first_vs_last: d(s[f].frames[0], s[f].frames.at(-1)), largest_in_clip_step: maxStep(s[f]), root_travel_xz: rootTravel(s[f]) }));
out.stun_handoffs = {
  dazed_last_to_first: Object.fromEntries([12556, 12557, 12558, 12559].map(a => [a, Object.fromEntries([12556, 12557, 12558, 12559].map(b => [b, d(s[a].frames.at(-1), s[b].frames[0]).mean]))])),
  "12558_phase_to_12559_f0_max": s[12558].frames.map(fr => d(fr, s[12559].frames[0]).max),
  "12562_frame_to_12563_f0": s[12562].frames.map(fr => d(fr, s[12563].frames[0])),
  recover_end_vs_stance_11737: { 12557: d(s[12557].frames.at(-1), clip(11737).frames[0]), 12559: d(s[12559].frames.at(-1), clip(11737).frames[0]), 12563: d(s[12563].frames.at(-1), clip(11737).frames[0]) },
};
// Each ending is compared at its own engine-implied yaw (-end turn), as in section 3.
const entry = (code, cands) => { const files = new Map();
  for (const r of moveTiming) if (Number(r.end_code) === code && !files.has(Number(r.anim_file))) files.set(Number(r.anim_file), Number(r.end_angle_deg));
  for (const [f, e] of engine) if (Number(e.end_code) === code && !STUN.includes(f) && !files.has(f)) files.set(f, Number(e.end_turn_deg));
  const tally = {}, means = {}; let n = 0;
  for (const [f, turn] of files) { if (!pathOf(f)) continue; n++; const last = clip(f).frames.at(-1);
    const best = cands.map(c => ({ c, m: poseDist(last, s[c].frames[0], -turn).mean })).sort((a, b) => a.m - b.m)[0];
    tally[best.c] = (tally[best.c] ?? 0) + 1; (means[best.c] ??= []).push(best.m); }
  return { files: n, closest_start: tally, mean_by_closest: Object.fromEntries(Object.entries(means).map(([c, v]) => [c, r1(v.reduce((a, b) => a + b, 0) / v.length)])) }; };
out.stun_entry = { code_4_dazed: entry(4, [12556, 12557, 12558, 12559]), code_3_doubled_over: entry(3, [12562, 12563, 12556, 12558]) };

// 7. State-153 candidates: start/end pose against the lying poses.
out.state_153_candidates = ROLL153.map(f => { const c = clip(f), e = engine.get(f);
  const near = fr => LYING.map(p => ({ pose: poseOf(p), code: 19 + poseOf(p), mean: r1(poseDist(fr, clip(p).frames[0], 0).mean) })).sort((a, b) => a.mean - b.mean)[0];
  return { file: f, name: c.name, csv: e ? { length: Number(e.length_updates), end_code: Number(e.end_code), used_by: e.used_by } : null,
    start: near(c.frames[0]), end: near(c.frames.at(-1)), root_travel_xz: rootTravel(c) }; });

// 8. Sitting get-ups and lying poses 25..28 without CSV rows: refined end-turn fits for the stand-in.
out.unmapped_stand_in_measurements = {
  getup_kind_6_12220: out.getup_from_lying.find(g => g.file === 12220), getup_kind_7_12245: out.getup_from_lying.find(g => g.file === 12245),
  lying_poses_25_28: out.lying_poses.filter(p => p.pose >= 25),
};

// 9. End-turn sign: replay the engine's handoff (root motion into the base, yaw += turn, next clip frame 0) with
//    the CSV turn and its negation; then survey move-CSV clips that end near the stance.
const rotY = (v, yaw) => { const r = yaw * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r); return [v[0] * c + v[2] * sn, v[1], v[2] * c - v[0] * sn]; };
const engineHandoff = (a, b, turn) => {
  const A = clip(a), B = clip(b), r0 = A.frames[0][0], rl = A.frames.at(-1)[0], base = [rl[0] - r0[0], 0, rl[2] - r0[2]];
  const before = A.frames.at(-1).map(([x, y, z]) => [x - rl[0] + r0[0] + base[0], y, z - rl[2] + r0[2] + base[2]]);
  const after = B.frames[0].map(j => { const v = rotY(j, turn); return [v[0] + base[0], v[1], v[2] + base[2]]; });
  return r1(Math.max(...before.map((p, i) => Math.hypot(p[0] - after[i][0], p[1] - after[i][1], p[2] - after[i][2]))));
};
out.end_turn_sign = {
  engine_handoffs_to_12157: [12154, 12155, 12156, 12161, 12166].map(f => { const t = Number(engine.get(f).end_turn_deg);
    return { file: f, csv_end_turn: t, max_joint_jump_csv_sign: engineHandoff(f, KNEEL.up, t), max_joint_jump_negated: engineHandoff(f, KNEEL.up, -t) }; }),
  sitting_getup_12220_to_12157: { at_plus_110: engineHandoff(12220, KNEEL.up, 110), at_minus_110: engineHandoff(12220, KNEEL.up, -110) },
};
{ const st = clip(11737).frames[0], seen = new Set(); let n = 0, neg = 0, pos = 0; const wrap180 = v => ((v + 540) % 360) - 180;
  for (const r of moveTiming) { const f = Number(r.anim_file), code = Number(r.end_code), a = Number(r.end_angle_deg);
    if (![0, 1, 2].includes(code) || a === 0 || Math.abs(Math.abs(a) - 180) < 1 || Math.abs(wrap180(a)) < 20 || seen.has(f) || !pathOf(f)) continue;
    seen.add(f); const last = clip(f).frames.at(-1); let best = null;
    for (let y = -180; y < 180; y += 2) { const m = poseDist(last, st, y).mean; if (!best || m < best.m) best = { y, m }; }
    cache.delete(f); if (best.m > 20) continue; n++;
    if (Math.abs(wrap180(best.y + a)) < 15) neg++; else if (Math.abs(wrap180(best.y - a)) < 15) pos++;
    if (n >= 80) break; }
  out.end_turn_sign.move_csv_survey = { sampled_clips_ending_near_stance: n, fit_matches_negated_csv: neg, fit_matches_csv_sign: pos, neither_within_15deg: n - neg - pos }; }

fs.writeFileSync(path.resolve(HERE, "../analysis_results.json"), JSON.stringify(out, null, 1) + "\n");
console.log("wrote analysis_results.json:", Object.keys(out).join(", "));
console.log("end code -> pose:", JSON.stringify({ hit: totals.hit, of: totals.files, decoded, missing }));
console.log("convention:", JSON.stringify(out.end_turn_convention_check));
console.log("kneel chain:", JSON.stringify(out.kneel_chain));
console.log("stun entry:", JSON.stringify(out.stun_entry));
console.log("end-turn sign:", JSON.stringify(out.end_turn_sign));
for (const g of out.getup_from_lying) console.log(g.file, g.name, "start", g.closest_start_poses.slice(0, 2).map(p => `p${p.pose}/c${p.code}:${p.mean}`).join(" "), "kneel", JSON.stringify(g.end_vs_kneel_hold_best), "csv", JSON.stringify(g.end_vs_kneel_hold_at_csv_turn));
