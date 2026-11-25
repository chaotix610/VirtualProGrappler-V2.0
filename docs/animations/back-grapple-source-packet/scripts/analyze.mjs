// Back-grapple source packet: headless evidence. Reads only repository GLBs, the catalog and this packet's
// inventory.json (from inventory.check.test.ts); writes ../analysis_results.json.
//   node docs/animations/back-grapple-source-packet/scripts/analyze.mjs
//
// Decoding reuses the grapple packet's glb.mjs, which mirrors src/data/combat/clips.ts numericClip
// (world joint positions in game units, cm). Handoffs follow the engine exactly: a move plays with root
// motion (MOVEMENT §5.3), so world joint = base + rotate(sample, yaw) with the base following the pelvis;
// the clip end adds the end turn (already in engine sign in inventory.json); PairedMoves.prepare re-places
// the receiver at actor base + rotate(placement, actor yaw).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load, pathOf, poseDist, JOINTS } from "../../grapple-source-packet/scripts/glb.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../../..") + "/";
const OUT = path.resolve(HERE, "../analysis_results.json");
const cat = JSON.parse(fs.readFileSync(REPO + "data/animations/animations.json"));
const inv = JSON.parse(fs.readFileSync(path.resolve(HERE, "../inventory.json")));
const r1 = v => Math.round(v * 10) / 10;
const J = n => JOINTS.indexOf(n);
const cache = new Map();
const clip = f => { if (!cache.has(f)) cache.set(f, load(f)); return cache.get(f); };
const fileOfPath = p => { const buf = fs.readFileSync(REPO + "assets/animations/" + p); const n = buf.readUInt32LE(12); return JSON.parse(buf.subarray(20, 20 + n)).asset.extras.animation_file; };

// Engine geometry (src/game/combat/geometry.ts).
const D = Math.PI / 180;
const rotate = ([x, y, z], yaw) => { const s = Math.sin(yaw * D), c = Math.cos(yaw * D); return [x * c + z * s, y, z * c - x * s]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const world = (frame, base, yaw) => frame.map(j => add(base, rotate(j, yaw)));
const jump = (A, B) => { let max = 0, sum = 0, joint = ""; A.forEach((p, i) => { const d = Math.hypot(p[0] - B[i][0], p[1] - B[i][1], p[2] - B[i][2]); sum += d; if (d > max) { max = d; joint = JOINTS[i]; } }); return { max: r1(max), mean: r1(sum / A.length), joint }; };
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
// Facing from the hips, in engine yaw (0 = +Z): forward is perpendicular to the left→right hip line.
const facing = fr => { const l = fr[J("left-upper-leg")], r = fr[J("right-upper-leg")]; const vx = r[0] - l[0], vz = r[2] - l[2]; return Math.atan2(-vz, vx) / D; };
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
const local = (c, f) => { const fr = c.frames[f], r = fr[0], r0 = c.frames[0][0]; return fr.map(([x, y, z]) => [x - r[0] + r0[0], y, z - r[2] + r0[2]]); };
const maxStep = c => { let m = 0; for (let f = 1; f < c.frames.length; f++) m = Math.max(m, jump(local(c, f - 1), local(c, f)).max); return r1(m); };
const lastFrame = (c, length) => Math.min(length - 1, c.played);

const out = { generated_by: "docs/animations/back-grapple-source-packet/scripts/analyze.mjs", units: "game units (cm) unless named _m; yaw in degrees, engine sign" };

// 1. Identities: both embedded fields for every candidate file.
const header = f => { const p = pathOf(f); if (!p) return { file: f, path: null }; const buf = fs.readFileSync(p); const n = buf.readUInt32LE(12); const g = JSON.parse(buf.subarray(20, 20 + n)); return { file: f, path: p.replace(REPO, ""), asset_file: g.asset?.extras?.animation_file ?? null, animation_file: g.animations?.[0]?.extras?.file ?? null, name: g.animations?.[0]?.name ?? null, played: buf ? null : null }; };
const lockupFiles = [...Array.from({ length: 36 }, (_, i) => 11905 + i), 12438];
const counterFiles = Array.from({ length: 24 }, (_, i) => 14751 + i).filter(f => f < 14755 || f > 14760);
out.identities = [...lockupFiles, ...counterFiles].map(header).map(h => h.path ? { ...h, played: clip(h.file).played } : h);

// 2. Survey: every placed back-grapple pair (catalog raw 16 / 0) at its placement.
const backPairs = cat.animations.filter(a => a.directory === "moves/grappling/back-grapple" && a.role === "target" && a.placement?.raw && a.pair?.actor_path)
  .map(a => ({ receiver: fileOfPath(a.path), actor: fileOfPath(a.pair.actor_path), id: a.id, raw: a.placement.raw }));
const BACK = [0, 0, 16];
const survey = backPairs.map(p => {
  const A = clip(p.actor).frames[0], R = clip(p.receiver).frames[0];
  const Rw = world(R, BACK, 0);
  return { ...p, pelvis_separation: r1(hd(A[0], Rw[0])), receiver_ahead: r1(Rw[0][2] - A[0][2]), receiver_facing_vs_actor: r1(wrap(facing(R) - facing(A))) };
});
const stats = xs => { const s = [...xs].sort((a, b) => a - b); return { min: s[0], median: s[Math.floor(s.length / 2)], max: s.at(-1) }; };
out.back_placement_survey = {
  pairs: survey.length, raw_constants: [...new Set(backPairs.map(p => JSON.stringify(p.raw)))],
  pelvis_separation: stats(survey.map(s => s.pelvis_separation)), receiver_ahead: stats(survey.map(s => s.receiver_ahead)),
  receiver_facing_vs_actor: stats(survey.map(s => s.receiver_facing_vs_actor)),
};

// 3. Which shared clip pair is the back hold? Score each lock-up pair frame against all back-move starts.
const lockupPairs = [];
for (const h of out.identities.filter(h => h.path && /lock-up|unidentified|grappling/.test(h.path))) {
  if (/actor/.test(h.path)) { const t = out.identities.find(o => o.path === h.path.replace("-actor", "-target")); if (t) lockupPairs.push({ actor: h.file, receiver: t.file, name: h.name }); }
}
lockupPairs.push({ actor: 11935, receiver: 11936, name: "Unnamed 11935/11936" }, { actor: 11939, receiver: 11940, name: "Lock-up 11939/11940" });
const startScore = (pair, f) => {
  const A = clip(pair.actor).frames, R = clip(pair.receiver).frames;
  if (f > Math.min(A.length, R.length) - 1) return null;
  let within3 = 0, within5 = 0; const means = [];
  for (const p of backPairs) {
    const a = poseDist(A[f], clip(p.actor).frames[0]).mean, r = poseDist(R[f], clip(p.receiver).frames[0]).mean;
    means.push(Math.max(a, r)); if (a < 5 && r < 5) within5++; if (a < 3 && r < 3) within3++;
  }
  return { frame: f, within3, within5, median_worse_half: r1(stats(means).median) };
};
out.back_hold_candidates = lockupPairs.map(pair => {
  const n = Math.min(clip(pair.actor).frames.length, clip(pair.receiver).frames.length);
  const scores = Array.from({ length: n }, (_, f) => startScore(pair, f)).filter(Boolean);
  const best = scores.reduce((a, b) => (b.within5 > a.within5 || (b.within5 === a.within5 && b.median_worse_half < a.median_worse_half) ? b : a));
  return { ...pair, played: [clip(pair.actor).played, clip(pair.receiver).played], best_start_frame: best, frame0: scores[0] };
}).sort((a, b) => b.best_start_frame.within5 - a.best_start_frame.within5 || a.best_start_frame.median_worse_half - b.best_start_frame.median_worse_half);

// 4. Loop and root travel. The hold is the best-scoring candidate whose halves both loop in place.
const loopInfo = f => { const c = clip(f), first = c.frames[0], last = c.frames.at(-1); let wander = 0; for (const fr of c.frames) wander = Math.max(wander, hd(fr[0], first[0])); return { file: f, played: c.played, last_vs_first: jump(last, first), pelvis_wander: r1(wander), largest_step: maxStep(c), root_travel: r1(hd(last[0], first[0])) }; };
out.loop_check = out.back_hold_candidates.slice(0, 6).flatMap(c => [loopInfo(c.actor), loopInfo(c.receiver)]);
const loops = f => { const l = loopInfo(f); return l.last_vs_first.max < 5 && l.root_travel < 5; };
const hold = out.back_hold_candidates.find(c => loops(c.actor) && loops(c.receiver));
out.hold = { actor: hold.actor, receiver: hold.receiver, name: hold.name, loop_frame: 0 };
const H = { actor: clip(hold.actor).frames[0], receiver: clip(hold.receiver).frames[0] };

// Fit a receiver placement (actor base fixed) so the receiver's world pose best matches a target pose.
const fit = (receiverSample, targetWorld, actorBase = [0, 0, 0], actorYaw = 0, around = [0, 0, 0]) => {
  let best = null;
  for (let x = around[0] - 30; x <= around[0] + 30; x += 1) for (let z = around[2] - 60; z <= around[2] + 60; z += 1) for (let yaw = -20; yaw <= 20; yaw += 2.5) {
    const w = world(receiverSample, add(actorBase, rotate([x, 0, z], actorYaw)), actorYaw + yaw);
    const d = jump(w, targetWorld).mean;
    if (!best || d < best.mean) best = { translation: [x, 0, z], yaw, mean: r1(d) };
  }
  return best;
};

// 5. Hold placement: the receiver placement at which the loop's first pose matches the first poses of the back
// moves that start in it (those moves sit at the recovered raw 16 / 0). The actor's base never moves.
const startsInHold = backPairs.filter(p => poseDist(clip(p.actor).frames[0], H.actor).mean < 5 && poseDist(clip(p.receiver).frames[0], H.receiver).mean < 5);
const perMove = startsInHold.map(p => ({ id: p.id, ...fit(H.receiver, world(clip(p.receiver).frames[0], BACK, 0), [0, 0, 0], 0, [0, 0, 40]) }));
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const P = [median(perMove.map(m => m.translation[0])), 0, median(perMove.map(m => m.translation[2]))];
const PY = median(perMove.map(m => m.yaw));
const holdW = { actor: world(H.actor, [0, 0, 0], 0), receiver: world(H.receiver, P, PY) };
const toMoves = (placement, yaw) => startsInHold.map(p => ({ actor: jump(holdW.actor, world(clip(p.actor).frames[0], [0, 0, 0], 0)).max, receiver: jump(world(H.receiver, placement, yaw), world(clip(p.receiver).frames[0], BACK, 0)).max }));
const summarize = rows => ({ actor_max: stats(rows.map(r => r.actor)), receiver_max: stats(rows.map(r => r.receiver)) });
out.hold_placement = {
  moves_starting_in_hold: startsInHold.length,
  per_move_fit: { x: stats(perMove.map(m => m.translation[0])), z: stats(perMove.map(m => m.translation[2])), yaw: stats(perMove.map(m => m.yaw)), mean_residual: stats(perMove.map(m => m.mean)) },
  recommended: { translation: P, yaw: PY },
  hold_to_move_start_jump_at_recommended: summarize(toMoves(P, PY)),
  hold_to_move_start_jump_at_raw_16_0: summarize(toMoves(BACK, 0)),
  pelvis_separation_at_recommended: r1(hd(holdW.actor[0], holdW.receiver[0])),
  receiver_export_pelvis: H.receiver[0].map(r1), back_move_receiver_export_pelvis_median: [0, 1, 2].map(i => r1(median(startsInHold.map(p => clip(p.receiver).frames[0][0][i])))),
};

// 6. Release candidates: start in the hold pose and end upright and apart. Each pair's receiver placement is
// fitted to continue the hold at its recommended placement.
out.release_candidates = lockupPairs.filter(p => p.actor !== hold.actor).map(p => {
  const A = clip(p.actor), R = clip(p.receiver);
  const q = fit(R.frames[0], holdW.receiver, [0, 0, 0], 0, P);
  const endA = world(A.frames.at(-1), [0, 0, 0], 0), endR = world(R.frames.at(-1), q.translation, q.yaw);
  return { ...p, played: [A.played, R.played], start_vs_hold_pose: { actor: r1(poseDist(A.frames[0], H.actor).mean), receiver: r1(poseDist(R.frames[0], H.receiver).mean) },
    fitted_placement: q, actor_start_jump: jump(holdW.actor, world(A.frames[0], [0, 0, 0], 0)), receiver_start_jump: jump(holdW.receiver, world(R.frames[0], q.translation, q.yaw)),
    end_pelvis_height: [r1(A.frames.at(-1)[0][1]), r1(R.frames.at(-1)[0][1])], end_separation: r1(hd(endA[0], endR[0])),
    root_travel: [r1(hd(A.frames.at(-1)[0], A.frames[0][0])), r1(hd(R.frames.at(-1)[0], R.frames[0][0]))],
    end_turn_from_hips: [r1(wrap(facing(A.frames.at(-1)) - facing(A.frames[0]))), r1(wrap(facing(R.frames.at(-1)) - facing(R.frames[0])))],
    end_receiver_facing_vs_actor: r1(wrap(facing(R.frames.at(-1)) + q.yaw - facing(A.frames.at(-1)))) };
}).sort((a, b) => Math.max(a.start_vs_hold_pose.actor, a.start_vs_hold_pose.receiver) - Math.max(b.start_vs_hold_pose.actor, b.start_vs_hold_pose.receiver));

// 7. Back counters 84/85: the defender (in front, base P) becomes the counter's actor without moving; fit the
// counter receiver's placement so the grabber continues his hold pose.
const counters = [[14763, 14764], [14767, 14768], [14761, 14762], [14769, 14770], [14751, 14752], [14765, 14766], [14771, 14772], [14773, 14774]];
out.back_counter_fits = counters.map(([a, r]) => {
  const A0 = clip(a).frames[0], R0 = clip(r).frames[0];
  // Counter receiver placement Q relative to the counter actor (defender) base P, yaw PY.
  const q = fit(R0, holdW.actor, P, PY, [0, 0, -50]);
  return { actor: a, receiver: r, name: clip(a).name, played: [clip(a).played, clip(r).played],
    start_vs_hold_pose: { actor_vs_front: r1(poseDist(A0, H.receiver).mean), receiver_vs_behind: r1(poseDist(R0, H.actor).mean) },
    actor_start_jump: jump(holdW.receiver, world(A0, P, PY)), fitted_placement: q,
    receiver_start_jump: jump(holdW.actor, world(R0, add(P, rotate(q.translation, PY)), PY + q.yaw)) };
});

// 8. Linked back grapples: the end of each linking front reversal versus the start of each back move it can reach.
const links = inv.links_into_back_chain_preview;
const linkPairs = [...new Map(links.map(l => [`${l.actor.file}/${l.receiver.file}`, l])).values()];
const backMoves = new Map();
for (const p of inv.preview) for (const s of p.slots) if (s.slot >= 73 && s.slot <= 81 && s.actor) backMoves.set(`${s.actor.file}/${s.receiver.file}`, s);
out.linked_handoffs = linkPairs.map(l => {
  const A = clip(l.actor.file), R = clip(l.receiver.file);
  const la = lastFrame(A, l.actor.length), lr = lastFrame(R, l.receiver.length);
  const pl = l.receiver.placement; const P = [pl.translation_m[0] * 100, 0, pl.translation_m[2] * 100];
  // Start: actor at the origin facing +Z, receiver at the link move's own placement.
  const baseA0 = [0, 0, 0], yawA0 = 0, baseR0 = P, yawR0 = pl.yaw;
  const endA = world(A.frames[la], baseA0, yawA0), endR = world(R.frames[lr], baseR0, yawR0);
  const baseA = add(baseA0, rotate([A.frames[la][0][0] - A.frames[0][0][0], 0, A.frames[la][0][2] - A.frames[0][0][2]], yawA0));
  const baseR = add(baseR0, rotate([R.frames[lr][0][0] - R.frames[0][0][0], 0, R.frames[lr][0][2] - R.frames[0][0][2]], yawR0));
  const yawA = yawA0 + l.actor.endTurn, yawR = yawR0 + l.receiver.endTurn;
  // Where the receiver's base sits in the actor's frame at the end, versus the back placement (0, 0, 16), yaw 0.
  const rel = rotate([baseR[0] - baseA[0], 0, baseR[2] - baseA[2]], -yawA);
  const targets = [...backMoves.values()].map(s => {
    const a0 = clip(s.actor.file).frames[0], r0 = clip(s.receiver.file).frames[0];
    const nextA = world(a0, baseA, yawA), nextR = world(r0, add(baseA, rotate(BACK, yawA)), yawA);
    // Variant: shift the actor's base so his pelvis stays put, then place the receiver at the back placement.
    const shift = [endA[0][0] - nextA[0][0], 0, endA[0][2] - nextA[0][2]];
    const contA = world(a0, add(baseA, shift), yawA), contR = world(r0, add(add(baseA, shift), rotate(BACK, yawA)), yawA);
    return { slot_example: s.slot, record: s.record, name: s.name, actor: s.actor.file, receiver: s.receiver.file,
      actor_jump: jump(endA, nextA), receiver_jump: jump(endR, nextR), receiver_pelvis_jump: r1(hd(endR[0], nextR[0])),
      with_actor_pelvis_continuity: { actor_jump: jump(endA, contA), receiver_jump: jump(endR, contR), receiver_pelvis_jump: r1(hd(endR[0], contR[0])) } };
  });
  return { link_example: `${l.profile}:${l.slot}`, record: l.record, name: l.name, actor: l.actor.file, receiver: l.receiver.file,
    end_frames: [la, lr], end_turns: [l.actor.endTurn, l.receiver.endTurn], end_codes: [l.actor.endCode, l.receiver.endCode],
    receiver_base_in_actor_frame_at_end: rel.map(r1), receiver_yaw_vs_actor_at_end: r1(wrap(yawR - yawA)),
    replacement: { distance: r1(Math.hypot(rel[0] - BACK[0], rel[2] - BACK[2])), yaw_change: r1(wrap(0 - (yawR - yawA))) },
    largest_in_clip_step: [maxStep(A), maxStep(R)], to_back_moves: targets };
});

// 9. Context: the existing, approved front-reversal swap at t9 for the same reversals (milestone 7), under the
// same engine model. The defender keeps his base and plays the reversal's actor half; the attacker is re-placed.
const timing = fs.readFileSync(REPO + "data/reference/no-mercy/nm-move-timing.csv", "utf8").split("\n").map(l => l.split(","));
const t9 = f => { const r = timing.find(c => c[4] === String(f)); return r ? Number(r[19]) : 0; };
out.existing_t9_swaps = [["headlock-takedown", 13445, 13446], ["hip-throw", 13357, 13358], ["standing-clothesline", 13383, 13384], ["shoulder-breaker-thrust", 13945, 13946], ["choke-takedown", 13815, 13816]].map(([base, ra, rr]) => {
  const a = fileOfPath(`moves/grappling/front-grapple/${base}.glb`), r = fileOfPath(`moves/grappling/front-grapple/${base}-target.glb`);
  const k = Math.max(1, t9(a)), A = clip(a), R = clip(r), RA = clip(ra), RR = clip(rr), F = [0, 0, 63];
  const bDef = add(F, rotate([R.frames[k][0][0] - R.frames[0][0][0], 0, R.frames[k][0][2] - R.frames[0][0][2]], 180));
  return { base_move: base, files: [a, r], reversal: [ra, rr], t9: k,
    defender_jump: jump(world(R.frames[k], F, 180), world(RA.frames[0], bDef, 180)),
    attacker_jump: jump(world(A.frames[k], [0, 0, 0], 0), world(RR.frames[0], add(bDef, rotate(F, 180)), 0)),
    reversal_export_pelvis: [RA.frames[0][0].map(r1), RR.frames[0][0].map(r1)] };
});

// 10. End turns for the recommended release, by matching each final pose to the standing stance (11737 f0).
const stance = clip(11737).frames[0];
const turnTo = (fr) => { let best = null; for (let y = -180; y < 180; y += 1) { const d = poseDist(fr, stance, y).mean; if (!best || d < best.mean) best = { yaw: y, mean: r1(d) }; } return best; };
out.release_end_turns = out.release_candidates.slice(0, 3).map(c => ({ actor: c.actor, receiver: c.receiver,
  actor_final_vs_stance: turnTo(clip(c.actor).frames.at(-1)), receiver_final_vs_stance: turnTo(clip(c.receiver).frames.at(-1)),
  actor_start_vs_stance: turnTo(clip(c.actor).frames[0]), receiver_start_vs_stance: turnTo(clip(c.receiver).frames[0]) }));

// 11. Grab from behind, joint-based: how far ahead of the grabber's pelvis his hands reach on the window frames,
// and where a target standing with his back turned (11737, facing away) has his back joints.
const HANDS = ["left-hand", "left-fingers", "right-hand", "right-fingers"].map(J), BACKJ = ["pelvis", "lower-abdomen", "upper-body", "neck"].map(n => J(n)).filter(i => i >= 0);
out.back_grab_reach = [[11892, [13, 14]], [11893, [20, 21]]].flatMap(([f, frames]) => frames.map(k => {
  const fr = clip(f).frames[k], p = fr[0];
  const reach = Math.max(...HANDS.map(i => fr[i][2] - p[2]));
  // Target facing away (yaw 0) at distance d ahead: the nearest back joint sits at d + (its z relative to the target pelvis).
  const backOffset = Math.min(...BACKJ.map(i => stance[i][2] - stance[0][2]));
  return { file: f, frame: k, hands_ahead_of_pelvis: r1(reach), target_back_joint_offset: r1(backOffset), hands_meet_back_at_pelvis_distance: r1(reach - backOffset) };
}));

fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
console.log("wrote", OUT);
