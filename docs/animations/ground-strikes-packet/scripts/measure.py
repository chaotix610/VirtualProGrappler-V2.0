"""Kinematics for ground strikes (97/98) and their reactions (pure Python + numpy, read-only).

    python3 -I -B docs/animations/ground-strikes-packet/scripts/measure.py <work_dir>

Reads facts.json from work_dir and writes measure.json:

* poses: the four canonical state-49 poses (12520, 12521, 12202, 12227): joint heights, skin top, horizontal extent.
* reactions: 12901-12906, the dive hits 12106-12108, and the two sitting / all-fours quartets 12204/12218/12229/12243
  and 12205/12219/12230/12244: start seam against every pose state 49 can hold, end seam into the loop state 49 plays
  for the end code (recovery.ts / strikePreview.ts lyingPlayback), pelvis and head excursions, the first four updates'
  head and pelvis movement (the hit's push direction) and root travel.
* clips: every family actor clip: root travel to the hit window and to the end, strike-joint reach, side offset and
  height through the window, lowest joint, end pose class and the seam into every candidate next clip.
* contact: every record against the canonical pose of its slot over a grid of distance, facing error and relative
  yaw inside the source's selection range: how often jointStrikeConnects would connect, how far the strike lands from
  the target's torso (the pelvis-chest line, joints 1 to 3;
  every record's part hit is the body or the flying part), and the shift that puts it there.
* push: Locomotion.physics bodyPush (33 + 33 cm, divisor 4) replayed on the attacker and the lying target for the
  whole clip: how far each slides.
* get_up: the B4 formula (timerRules.ts getUpDuration) after one ground strike.
* walls: farthest joint beyond the attacker's start in the facing direction, and the room behind a target that
  keeps the attacker inside the ropes.
"""
from __future__ import annotations

import itertools
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gs_common as gs  # noqa: E402
import numpy as np  # noqa: E402

r, P = gs.r, gs.P
LIE_POSES = (*range(12877, 12901), gs.SIT_UP, gs.SIT_DOWN, gs.LYING_UP, gs.LYING_DOWN)
QUARTET_A = (12204, 12218, 12229, 12243)      # timing rows 20 / 44 / 21 / 45
QUARTET_B = (12205, 12219, 12230, 12244)      # no timing row
NEXT_FILES = (gs.STANCE, 12157, 12171, 12153, 12158, 12877, 12520, 12202)
MODEL = "steve_austin"
DIST = {97: (66.0, 80.0, 100.0, 120.0), 98: (70.0, 90.0, 110.0, 130.0)}
FACE = {97: (-30.0, 0.0, 30.0), 98: (-45.0, 0.0, 45.0)}
TARGET_YAW = tuple(range(0, 360, 30))
BODY = 33.0


def code_pose(code: int) -> int:
    """strikePreview.ts lyingPlayback."""
    return 12877 + code - 20 if 20 <= code <= 43 else {44: 12202, 45: 12227, 46: 12520, 47: 12521}[code]


def poses() -> dict:
    out = {}
    for label, f in gs.CANONICAL.items():
        p, mesh = P(f, 0) * 100, gs.rt.clip_mesh(gs.clip(f), 0) * 100
        out[str(f)] = {"target": label, "pelvis": r(p[0], 1), "head": r(p[gs.HEAD], 1), "chest": r(p[2], 1),
                       "lowest_joint_y": r(p[:, 1].min(), 1), "highest_joint_y": r(p[:, 1].max(), 1),
                       "skin_top_y": r(mesh[:, 1].max(), 1),
                       "torso_skin_top_y": r(mesh[np.isin(gs.clip(f)["mesh"]["jnt"][:, 0], (0, 1, 2))][:, 1].max(), 1),
                       "extent_x": r([mesh[:, 0].min(), mesh[:, 0].max()], 1), "extent_z": r([mesh[:, 2].min(), mesh[:, 2].max()], 1),
                       "back_y": r(gs.back(P(f, 0))[1])}
    return out


def family_poses(fid: int) -> tuple[int, ...]:
    """The 49 poses a reaction can start from: same parity, lying versus sitting."""
    start = P(fid, 0)
    sitting = min(gs.yaw_fit(start, P(q, 0))[0] for q in (gs.SIT_UP, gs.SIT_DOWN)) < 6
    if sitting:
        return (gs.SIT_UP,) if gs.yaw_fit(start, P(gs.SIT_UP, 0))[0] < 6 else (gs.SIT_DOWN,)
    down = gs.back(start)[1] > 0
    return tuple(f for f in LIE_POSES if f not in (gs.SIT_UP, gs.SIT_DOWN) and (gs.back(P(f, 0))[1] > 0) == down)


def reaction(fid: int) -> dict:
    p, e = P(fid) * 100, gs.engine().get(fid)
    n = len(p) - 1
    length = int(e["length_updates"]) if e else n
    starts = {str(q): r(gs.world_dist(P(q, 0), P(fid, 0)), 1) for q in family_poses(fid)}
    if e:
        code, inferred = int(e["end_code"]), False
    else:   # nearest state-49 pose for the end
        best = min((gs.yaw_fit(P(fid, -1), P(code_pose(c), 0))[0], c) for c in (20, 21, 44, 45))
        code, inferred = best[1], True
    loop = code_pose(code)
    head, pel = p[:, gs.HEAD], p[:, 0]
    motion = np.linalg.norm(p - p[0], axis=-1).mean(1)
    k = min(4, n)
    push = head[: k + 1] - head[0]
    j = int(np.argmax(np.abs(push).max(1)))
    return {"file": fid, "name": e["anvil_name"] if e else None, "length": length, "samples": n + 1, "end_code": code,
            "end_code_inferred_from_pose": inferred, "timing_row": bool(e),
            "start_seams_cm": starts, "start_seam_canonical_cm": min(starts.values()), "start_seam_worst_cm": max(starts.values()),
            "end_loop": loop, "end_seam_cm": r(gs.world_dist(P(fid, -1), P(loop, 0)), 1),
            "end_seam_yaw_fit": r(gs.yaw_fit(P(fid, -1), P(loop, 0)), 1),
            "root_travel_cm": r(float(np.hypot(pel[-1, 0] - pel[0, 0], pel[-1, 2] - pel[0, 2])), 1),
            "pelvis_start_y": r(pel[0, 1], 1), "pelvis_peak_y": r(pel[:, 1].max(), 1), "pelvis_peak_update": int(pel[:, 1].argmax()),
            "head_peak_rise": r((head[:, 1] - head[0, 1]).max(), 1),
            "first_4_updates_head_move_xyz": r(push[j], 1), "first_4_updates_pelvis_dy": r((pel[: k + 1, 1] - pel[0, 1])[int(np.argmax(np.abs(pel[: k + 1, 1] - pel[0, 1])))], 1),
            "peak_motion_cm": r(motion.max(), 1), "peak_motion_update": int(motion.argmax()),
            "mean_joint_speed_first_4": r(float(np.linalg.norm(np.diff(p[: k + 1], axis=0), axis=-1).mean()), 1),
            "end_posture": gs.posture(P(fid, -1))}


def strike_centroid(p, points) -> np.ndarray:
    return p[..., [j - 1 for j in points], :].mean(-2)


def best_next(seams: dict, t: dict) -> dict:
    """The continuation GS-D8 plays for the end code, and what is left of its turn after the engine's end turn."""
    nxt = 12153 if t["end_code"] in (20, 46) else 12157 if t["end_code"] == 2 else gs.STANCE
    cm, yaw = seams[str(nxt)]
    return {"file": nxt, "pose_cm": cm, "turn_left_after_end_turn_deg": r(gs.wrap(yaw - t["engine_end_turn_deg"]), 1),
            "vpg_today_stance_pose_cm": seams[str(gs.STANCE)][0]}


def clip_row(rec: dict) -> dict:
    f, t = rec["actor_file"], rec["timing"]
    p = P(f) * 100
    b, e = t["hit_window"]
    n = len(p) - 1
    w = [min(u, n) for u in range(b, e + 1)]
    pts = gs.strike_joints(rec)
    c = strike_centroid(p, pts)
    low = p[w][:, [j - 1 for j in pts], 1].min()
    best = w[int(np.argmin(c[w][:, 1]))]
    mesh = gs.rt.clip_mesh(gs.clip(f), best) * 100
    mj = gs.clip(f)["mesh"]["jnt"][:, 0]
    skin_low = mesh[np.isin(mj, [j - 1 for j in pts])][:, 1].min()
    end = P(f, -1)
    seams = {str(q): r(gs.yaw_fit(end, P(q, 0)), 1) for q in NEXT_FILES}
    pelvis = p[:, 0]
    return {"name": rec["name"], "category": rec["category"], "file": f, "length": t["length"], "samples": n + 1,
            "window": [b, e], "strike_joints": pts, "end_code": t["end_code"], "end_turn": t["engine_end_turn_deg"],
            "start_vs_stance": r(gs.yaw_fit(gs.P(gs.STANCE, 0), P(f, 0)), 1),
            "root_at_window_begin": r([pelvis[w[0]][0] - pelvis[0][0], pelvis[w[0]][2] - pelvis[0][2]], 1),
            "root_at_end": r([pelvis[-1][0] - pelvis[0][0], pelvis[-1][2] - pelvis[0][2]], 1),
            "root_max_forward": r((pelvis[:, 2] - pelvis[0, 2]).max(), 1),
            "strike_at_window_begin": r(c[w[0]], 1), "strike_at_window_end": r(c[w[-1]], 1),
            "strike_lowest_joint_in_window": r(low, 1), "strike_lowest_skin_in_window": r(skin_low, 1), "lowest_update": best,
            "strike_path_in_window_cm": r(float(np.linalg.norm(np.diff(c[w], axis=0), axis=1).sum()), 1) if len(w) > 1 else 0.0,
            "best_next": best_next(seams, t), "end_pelvis_y": r(pelvis[-1, 1], 1), "end_posture": gs.posture(end), "end_seams": seams,
            "end_pelvis_to_strike": r([pelvis[-1][0] - c[best][0], pelvis[-1][2] - c[best][2]], 1),
            "forward_extent": r(p[:, :, 2].max(), 1), "side_extent": r([p[:, :, 0].min(), p[:, :, 0].max()], 1)}


def nearest_on_segment(a, b, q) -> np.ndarray:
    d = b - a
    k = float(np.clip(np.dot(q - a, d) / max(1e-9, np.dot(d, d)), 0, 1))
    return a + d * k


def target_top(label: str) -> float:
    """Highest torso / head skin of the canonical target pose (cm)."""
    f = gs.CANONICAL[label]
    mesh, j = gs.rt.clip_mesh(gs.clip(f), 0) * 100, gs.clip(f)["mesh"]["jnt"][:, 0]
    return float(mesh[np.isin(j, (0, 1, 2, 3, 4))][:, 1].max())


def contact_row(rec: dict, radii, lowest_skin: float, top: dict) -> dict:
    """Attacker at the origin facing +Z; the target's pelvis at distance d on the facing-error bearing."""
    state = 97 if rec["category"] != 66 else 98
    t = rec["timing"]
    p = P(rec["actor_file"])
    p = p - np.array([p[0, 0, 0], 0, p[0, 0, 2]])     # pelvis starts over the root, as in the stance
    b, e = t["hit_window"]
    w = [min(u, len(p) - 1) for u in range(b, e + 1)]
    pts = gs.strike_joints(rec)
    labels = {65: ("face up", "face down"), 66: ("face up", "face down", "sitting, face up", "sitting, face down"),
              67: ("sitting, face up",), 68: ("sitting, face down",)}[rec["category"]]
    out = {}
    for label in labels:
        base = P(gs.CANONICAL[label], 0)
        n = joint_hits = 0
        gaps, to_line, to_pelvis = [], [], []
        # 98's runner keeps running into range, so its selection distance is the whole approach; 97 starts at rest.
        for d, err, yaw in itertools.product(DIST[state], FACE[state], TARGET_YAW):
            q = gs.rot_y(base, yaw)
            q = q - np.array([q[0, 0], 0, q[0, 2]]) + gs.rot_y(np.array([0, 0, d / 100]), err)
            n += 1
            joint_hits += any(gs.joint_strike_connects(pts, p[u], radii, q, radii) for u in w)
            s_free = strike_centroid(p[w[0]], pts) * 100
            turned = gs.rot_y(p[w[0]], err)            # design: the attacker first turns onto the target
            s = strike_centroid(turned, pts) * 100
            chest, pel = q[2] * 100, q[0] * 100
            hz = lambda v: np.array([v[0], v[2]])  # noqa: E731
            gaps.append(np.linalg.norm(hz(s_free) - nearest_on_segment(hz(pel), hz(chest), hz(s_free))))
            to_line.append(np.linalg.norm(hz(s) - nearest_on_segment(hz(pel), hz(chest), hz(s))))
            to_pelvis.append(np.linalg.norm(hz(s) - hz(pel)))
        pc = lambda v: {"p50": r(np.percentile(v, 50), 1), "p90": r(np.percentile(v, 90), 1), "max": r(max(v), 1)}  # noqa: E731
        out[label] = {"placements": n, "joint_test_connects": joint_hits, "joint_test_share": r(joint_hits / n, 3),
                      "strike_to_torso_no_steer_cm": pc(gaps),
                      "within_25cm_no_steer_share": r(sum(g <= 25 for g in gaps) / n, 3),
                      "steer_shift_to_torso_cm": pc(to_line), "steer_shift_to_pelvis_cm": pc(to_pelvis),
                      "steer_cm_per_update_max": r(max(to_line) / max(1, b), 2),
                      "left_over_after_cap_cm_max": r(max(0.0, max(to_line) - gs.STEER_CAP_CM * b), 1),
                      "strike_skin_above_torso_top_cm": r(lowest_skin - top[label], 1)}
    return out


def body_push(d: float, divisor: float) -> float:
    """collision.ts bodyPush for one other body: (66 - d) / divisor, capped at 7.5 when the step reaches 15."""
    if d >= 2 * BODY:
        return 0.0
    step = (2 * BODY - d) / divisor
    return 7.5 if step >= 15 else step


def push_row(rec: dict) -> dict:
    """Both wrestlers, one push each per update, steered so the strike lands on the target's pelvis."""
    p = P(rec["actor_file"])[:, 0] * 100
    n, length = len(p) - 1, rec["timing"]["length"]
    b = min(rec["timing"]["hit_window"][0], n)
    s = strike_centroid(P(rec["actor_file"], b) * 100, gs.strike_joints(rec))
    tgt = np.array([s[0], s[2]])
    a = np.array([p[0, 0], p[0, 2]])
    prev, start_t, moved = p[0], tgt.copy(), np.zeros(2)
    for u in range(1, length + 1):
        cur = p[min(u, n)]
        a = a + np.array([cur[0] - prev[0], cur[2] - prev[2]])
        prev = cur
        for who in (0, 1):
            v = a - tgt
            d = float(np.linalg.norm(v))
            k = body_push(d, 4)
            if k and d > 1e-6:
                if who == 0:
                    a, moved = a + v / d * k, moved + v / d * k
                else:
                    tgt = tgt - v / d * k
    return {"attacker_slide_cm": r(float(np.linalg.norm(moved)), 1), "target_slide_cm": r(float(np.linalg.norm(tgt - start_t)), 1)}


def get_up_rows() -> list[dict]:
    rows = []
    for health, spirit in ((255, 50), (180, 50), (120, 40), (60, 30), (20, 10)):
        row = {"health": health, "spirit": spirit}
        for dmg, label in ((40, "knockdown_T40_K1"),):
            row[label] = max(0, math.floor(3 * dmg + 180 - (health + spirit) / 2 - 80))
        for dmg in (2, 4, 10):
            row[f"ground_T{dmg}_K2"] = max(0, math.floor(3 * dmg + 180 - (health + spirit) / 2 - 160))
            row[f"ground_T{dmg}_K1"] = max(0, math.floor(3 * dmg + 180 - (health + spirit) / 2 - 80))
        rows.append(row)
    return rows


def main() -> None:
    out = Path(sys.argv[1])
    facts = gs.read_json(out / "facts.json")
    radii = gs.normalized_radii()[MODEL]
    recs = facts["records"]
    clips = {rid: clip_row(rec) for rid, rec in recs.items()}
    top = {label: target_top(label) for label in gs.CANONICAL}
    contact = {rid: contact_row(rec, radii, clips[rid]["strike_lowest_skin_in_window"], top) for rid, rec in recs.items()}
    push = {rid: push_row(rec) for rid, rec in recs.items()}
    reactions = {str(f): reaction(f) for f in (*gs.REACTIONS, *gs.DIVE_LYING, *QUARTET_A, *QUARTET_B)}
    data = {"model_radii": MODEL, "grid": {"distance_cm": {str(k): v for k, v in DIST.items()},
                                           "facing_error_deg": {str(k): v for k, v in FACE.items()}, "target_yaw_deg": list(TARGET_YAW)},
            "poses": poses(), "reactions": reactions, "clips": clips, "contact": contact, "push": push, "get_up": get_up_rows()}
    gs.write_json(out / "measure.json", data)
    print(f"measure: {len(clips)} clips, {len(reactions)} reaction clips, {sum(len(v) for v in contact.values())} contact sweeps")


if __name__ == "__main__":
    main()
