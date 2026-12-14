"""Carry (states 89/90) clip measurements for every move family whose records carry 0x0800 / 0x1000.

    python3 -I docs/animations/handling-states-packet/scripts/carry.py <work_dir>

Needs glb_index.json in work_dir. Each family has three phases, all decoded from the repository GLBs:
part 1 (the record's own pair, the lift), the continuation (master + 1, repeat_flag 1, the carry loop) and the
arrival finish (continuation files + 2 / + 3: uncatalogued, referenced by no master). Receivers are placed at the
catalog front-grapple placement [0, 0, 0.63] / 180 deg; each phase is measured in its own clip frame and the seams
compare consecutive phases. Speeds are cm per 30 Hz update (= engine units).

Per family it reports: the start against the approved front lock-up, the reversal-frame (t9) state of the lift,
the part-1 end (root travel, facing, carried placement in the actor's frame), both seams (pose and root offset),
the loop (closure, travel, placement drift, the stance-foot slip that gives the implied carry direction and speed),
the finish (start offset, contact point of the carried wrestler's neck, end postures, travel and turns) and the
alternative finish pair where one exists. It also measures the reversal variants' swap seams at t9.
Writes carry.json in work_dir.
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hs_common as h  # noqa: E402

FAMILIES = [
    {"key": "oklahoma_slam", "record": 158, "part1": 13829, "loop": 13831, "finish": 13833, "alt": 13491,
     "reversals": [13293, 13295]},
    {"key": "rope_drop_clothesline", "record": 188, "part1": 13475, "loop": 13477, "finish": 13479, "alt": 13483,
     "reversals": [13293, 13295]},
    {"key": "running_knee_strike", "record": 190, "part1": 13465, "loop": 13467, "finish": 13469, "alt": 13473,
     "reversals": [13461, 13463]},
    {"key": "somersault_kick", "record": 206, "part1": 13485, "loop": 13487, "finish": 13489, "alt": None,
     "reversals": [13461, 13463]},
    {"key": "sumo_attack_02", "record": 335, "part1": 14121, "loop": 14123, "finish": 14125, "alt": None,
     "reversals": []},
    {"key": "praying_rope_walk", "record": 727, "part1": 16847, "loop": 16849, "finish": 16851, "alt": None,
     "reversals": []},
]
T, YAW = h.MOVE_PLACEMENT


def pair(a, t=T, yaw=YAW):
    A = h.P(a)
    R = h.place(h.P(a + 1), t, yaw)
    return A, R


def handoff(A_prev, R_prev, f_prev, A_next):
    """The previous phase's receiver at sample f_prev, re-based onto the next phase's actor frame 0 (the actor's
    pelvis xz and facing carried over, as an end-of-clip root re-base would), in the next clip's frame."""
    d = h.wrap(h.facing(A_next[0]) - h.facing(A_prev[f_prev]))
    q = R_prev[f_prev] - np.array([A_prev[f_prev, 0, 0], 0.0, A_prev[f_prev, 0, 2]])
    return h.rot_y(q, d) + np.array([A_next[0, 0, 0], 0.0, A_next[0, 0, 2]])


def fit_placement(raw0, target):
    """Best receiver placement (x, z, yaw) so place(raw0) matches target joints: yaw scan + centroid alignment."""
    def err(yaw):
        q = h.rot_y(raw0, yaw)
        dd = (target - q).mean(0)
        dd[1] = 0.0
        return float(np.linalg.norm(q + dd - target, axis=1).mean() * 100), dd
    best = min(((err(y)[0], y) for y in np.arange(-180.0, 180.0, 0.5)))
    yaw = min(((err(y)[0], y) for y in np.arange(best[1] - 0.5, best[1] + 0.5, 0.02)))[1]
    e, dd = err(yaw)
    return {"t_m": [round(float(dd[0]), 3), 0.0, round(float(dd[2]), 3)], "yaw_deg": round(h.wrap(float(yaw)), 2),
            "residual_cm": round(e, 2)}


def carried(A, R, f):
    """Receiver pelvis and relative yaw in the actor's frame at sample f."""
    fa = h.facing(A[f])
    q = h.in_frame(R[f, h.PELVIS], A[f, h.PELVIS], fa)
    return {"offset_cm": h.vec(q), "relative_yaw_deg": h.r1(h.wrap(h.facing(R[f]) - fa)), "actor_facing_deg": h.r1(fa)}


def foot_slip(C, facing_deg):
    """Implied ground speed from planted-foot slip in an in-place cycle (cm/upd) and its direction (actor frame).

    A foot is planted when its height is within 3 cm of that foot's lowest sample. Its pelvis-relative horizontal
    velocity while planted is minus the body's ground velocity, so its mean, negated, is the implied travel."""
    out = []
    for foot in (h.LF, h.RF):
        y = C[:, foot, 1]
        planted = y <= y.min() + 0.03
        r = h.rot_y(h.rel(C)[:, foot], -facing_deg)
        v = np.diff(r[:, [0, 2]], axis=0)
        mask = planted[1:] & planted[:-1]
        if mask.sum() >= 2:
            out.append(-v[mask].mean(0))
    if not out:
        return {"speed_cm_per_update": 0.0, "direction_actor_frame": [0.0, 0.0], "planted_samples": 0}
    v = np.mean(out, 0) * 100
    sp = float(np.linalg.norm(v))
    excursion = np.ptp(h.rot_y(h.rel(C)[:, [h.LF, h.RF]], -facing_deg)[:, :, 2], axis=0) * 100
    return {"speed_cm_per_update": round(sp, 2),
            "direction_actor_frame": [round(float(v[0] / (sp + 1e-9)), 2), round(float(v[1] / (sp + 1e-9)), 2)],
            "foot_forward_excursion_cm": [round(float(x), 1) for x in excursion]}


def neck_contact(A, R):
    """First sample where the carried wrestler's falling neck stops (vertical speed > -0.3 cm/upd after < -1.5)."""
    y = R[:, h.NECK, 1]
    vy = np.diff(y) * 100
    falling = False
    for f in range(1, len(vy)):
        if vy[f - 1] < -1.5:
            falling = True
        elif falling and vy[f] > -0.3:
            fa = h.facing(A[0])
            q = h.in_frame(R[f, h.NECK], A[0, h.PELVIS], fa)
            return {"sample": f, "neck_in_actor_start_frame_cm": h.vec(q),
                    "neck_height_above_surface_m": round(float(R[f, h.NECK, 1]), 3)}
    return None


REST = {"stance_11737": 11737, "ready_12519": 12519, "dazed_12556": 12556, "doubled_over_12562": 12562,
        "stuck_code7_12056": 12056, "stuck_code8_12057": 12057, "corner_lean_12148": 12148, "lying_side_12885": 12885}


def rest_match(p):
    d = {k: h.pose_cm_yawfree(p, h.P(v)[0]) for k, v in REST.items()}
    k = min(d, key=d.get)
    return [k, h.r1(d[k])]


STUCK_BACK_TO_POST = 12056   # stuck in the corner, code 7: back to the post, facing the ring
IMPACT = 12050               # stuck-in-the-corner hit
POST_RADIUS_M = 0.566        # cornerRadii[1]: locomotion.ts anchors a stuck wrestler at corner - outward * 56.6 cm


def destination(A3, R3):
    """Where the pair stands when the finish starts (loop placement), in the actor's finish-start frame.

    The receiver's pelvis and heading relative to the actor give the arrival geometry. If some finish sample of the
    receiver is within 8 cm (yaw-free) of the code-7 stuck pose 12056, the receiver has its back to a corner there:
    the post is put POST_RADIUS_M behind it at that sample, and the post's distance from the actor's pelvis at finish
    start is the corner trigger distance. post_m is the same point in the finish clips' own frame (for the sheet)."""
    fa, o = h.facing(A3[0]), A3[0, h.PELVIS]
    out = {"receiver_pelvis_cm": h.vec(h.in_frame(R3[0, h.PELVIS], o, fa)),
           "receiver_heading_rel_deg": h.r1(h.wrap(h.facing(R3[0]) - fa)),
           "receiver_start_vs_impact_12050_cm": h.r1(h.pose_cm_yawfree(R3[0], h.P(IMPACT)[0]))}
    d = [h.pose_cm_yawfree(R3[k], h.P(STUCK_BACK_TO_POST)[0]) for k in range(len(R3))]
    k = int(np.argmin(d))
    if d[k] <= 8.0:
        f = np.radians(h.facing(R3[k]))
        post = R3[k, h.PELVIS] - np.array([np.sin(f), 0.0, np.cos(f)]) * POST_RADIUS_M
        q = h.in_frame(post, o, fa)
        out["corner"] = {"receiver_back_to_post_sample": k, "pose_vs_12056_cm": h.r1(d[k]),
                         "receiver_heading_rel_deg": h.r1(h.wrap(h.facing(R3[k]) - fa)),
                         "receiver_moved_since_start_cm": h.r1(np.linalg.norm((R3[k, 0] - R3[0, 0])[[0, 2]]) * 100),
                         "post_cm": h.vec(q), "post_m": [round(float(post[0]), 3), round(float(post[2]), 3)],
                         "actor_to_post_m": round(float(np.hypot(q[0], q[2])), 3)}
    return out


# End code -> the clip the runtime holds for it (strikePreview.ts lyingPlayback / stun playback; reactionRules
# endState): lying 20-43 -> 12877 + (code - 20), 44-47 -> 12202/12227/12520/12521; 0 -> 12519 (48 back to stance),
# 3 -> 12562 (51 doubled over), 4 -> 12556 (50 dazed), 7 / 8 -> 12056 / 12057 (24 stuck in the corner).
END_CODE_CLIPS = {**{c: 12877 + c - 20 for c in range(20, 44)},
                  **{44 + i: f for i, f in enumerate((12202, 12227, 12520, 12521))},
                  0: 12519, 3: 12562, 4: 12556, 7: 12056, 8: 12057}


def end_state(code: int) -> int:
    if 20 <= code <= 47:
        return 49
    return 48 if code in (0, 1, 2, 13, 49) else {3: 51, 4: 50, 7: 24, 8: 24, 10: 52}.get(code, 1)


def end_code_match(p):
    """Nearest end-code clip (yaw-free) to a final pose: [code, clip, cm, state]."""
    d = {c: h.pose_cm_yawfree(p, h.P(f)[0]) for c, f in END_CODE_CLIPS.items()}
    c = min(d, key=d.get)
    return {"code": c, "clip": END_CODE_CLIPS[c], "cm": h.r1(d[c]), "state": end_state(c)}


def phase_summary(A, R):
    """Each half measured to its own last sample (the halves of a finish can differ in length)."""
    fa0, fa1 = h.facing(A[0]), h.facing(A[-1])
    return {
        "samples": [int(len(A)), int(len(R))],
        "actor_root_travel_cm": h.vec(h.rot_y(A[-1, 0] - A[0, 0], -fa0)),
        "actor_turn_deg": h.r1(h.wrap(fa1 - fa0)),
        "receiver_root_travel_actor_frame_cm": h.vec(h.rot_y(R[-1, 0] - R[0, 0], -fa0)),
        "receiver_turn_deg": h.r1(h.wrap(h.facing(R[-1]) - h.facing(R[0]))),
        "pelvis_y_m": {"actor": [round(float(A[0, 0, 1]), 2), round(float(A[-1, 0, 1]), 2)],
                       "receiver": [round(float(R[0, 0, 1]), 2), round(float(R[-1, 0, 1]), 2),
                                    round(float(R[:, 0, 1].min()), 2), round(float(R[:, 0, 1].max()), 2)]},
        "end_posture": {"actor": h.posture(A[-1]), "receiver": h.posture(R[-1])},
        "end_nearest_rest_pose": {"actor": rest_match(A[-1]), "receiver": rest_match(R[-1])},
        "end_vs_stance_cm": {"actor": h.r1(h.pose_cm_yawfree(A[-1], h.P(h.STANCE)[0])),
                             "receiver": h.r1(h.pose_cm_yawfree(R[-1], h.P(h.STANCE)[0]))},
    }


def seam(A0, R0, A1, R1):
    """Pose and root jump from the last sample of one phase to the first of the next (each in its clip frame)."""
    return {"pose_cm": [h.r1(h.pose_cm(A0[-1], A1[0])), h.r1(h.pose_cm(R0[-1], R1[0]))],
            "actor_root_offset_cm": h.vec((A0[-1, 0] - A1[0, 0])[[0, 2]]),
            "receiver_root_offset_cm": h.vec((R0[-1, 0] - R1[0, 0])[[0, 2]]),
            "carried_placement_change_cm": h.r1(np.linalg.norm(
                np.subtract(carried(A0, R0, len(A0) - 1)["offset_cm"], carried(A1, R1, 0)["offset_cm"]))),
            "actor_facing_change_deg": h.r1(h.wrap(h.facing(A1[0]) - h.facing(A0[-1])))}


def followers(poses, pose, limit_cm=8.0, top=6):
    """Every GLB whose frame 0 is within limit_cm of `pose` (pelvis-relative), from scan.py's scan_poses.npz."""
    first = poses["first"]
    d = np.linalg.norm(h.rel(first) - h.rel(pose)[None], axis=-1).mean(-1) * 100
    order = np.argsort(d)[:top]
    return [[int(poses["ids"][i]), round(float(d[i]), 2)] for i in order if d[i] <= limit_cm]


def timing_rows():
    rows = {}
    with open(h.REPO / "data/reference/no-mercy/nm-move-timing.csv", newline="") as fh:
        for r in csv.DictReader(fh):
            rows[int(r["anim_file"])] = r
    return rows


def main():
    work = Path(sys.argv[1])
    h.load_index(work)
    timing = timing_rows()
    poses = np.load(work / "scan_poses.npz")
    la, lr, lt, lyaw = h.FRONT_LOCKUP
    LA, LR = h.P(la), h.place(h.P(lr), lt, lyaw)
    out = []
    for fam in FAMILIES:
        a1, a2, a3 = fam["part1"], fam["loop"], fam["finish"]
        A1, R1 = pair(a1)
        A1n = h.P(a1)
        n1 = min(len(A1n), len(R1))
        A2 = h.P(a2)
        loop_fit = fit_placement(h.P(a2 + 1)[0], handoff(A1, R1, n1 - 1, A2))
        LT, LY = loop_fit["t_m"], loop_fit["yaw_deg"]
        A2, R2 = pair(a2, LT, LY)
        A3 = h.P(a3)
        finish_fit = fit_placement(h.P(a3 + 1)[0], handoff(A2, R2, len(A2) - 1, A3))
        A3, R3 = pair(a3, LT, LY)
        t9 = int(timing[a1]["t9_reversal_frame_effective"] or 1)
        n1 = min(len(A1), len(R1))
        fa_loop = h.facing(A2[0])
        rec = {
            "key": fam["key"], "record": fam["record"],
            "files": {"part1": [a1, a1 + 1], "loop": [a2, a2 + 1], "finish": [a3, a3 + 1],
                      "alt_finish": [fam["alt"], fam["alt"] + 1] if fam["alt"] else None},
            "timing_half_frames": {"part1": int(timing[a1]["length_half_frames"]),
                                   "loop": int(timing[a2]["length_half_frames"]),
                                   "loop_repeat_flag": int(timing[a2]["repeat_flag"] or 0),
                                   "t9_reversal_frame": t9, "part1_end_code": int(timing[a1]["end_code"]),
                                   "part1_end_angle_deg": float(timing[a1]["end_angle_deg"]),
                                   "t0_high": [timing[a1]["t0_high"], timing[a2]["t0_high"]]},
            "placements": {"part1_catalog": {"t_m": T, "yaw_deg": YAW},
                           "loop_fit_from_part1_end": loop_fit, "finish_fit_from_loop_end": finish_fit,
                           "catalog_vs_loop_fit_cm": h.r1(np.linalg.norm(np.subtract(T, LT)) * 100),
                           "finish_fit_vs_loop_fit_cm": h.r1(np.linalg.norm(np.subtract(finish_fit["t_m"], LT)) * 100),
                           "finish_fit_vs_loop_fit_yaw_deg": h.r1(h.wrap(finish_fit["yaw_deg"] - LY))},
            "start_vs_front_lockup": {
                "actor_pose_cm": h.r1(h.pose_cm(A1[0], LA[0])), "receiver_pose_cm": h.r1(h.pose_cm(R1[0], LR[0])),
                "receiver_pelvis_offset_cm": h.r1(np.linalg.norm((R1[0, 0] - LR[0, 0])[[0, 2]]) * 100)},
            "at_t9": {"receiver_pelvis_rise_cm": h.r1((R1[min(t9, n1 - 1), 0, 1] - R1[0, 0, 1]) * 100),
                      "receiver_pelvis_rise_at_end_cm": h.r1((R1[n1 - 1, 0, 1] - R1[0, 0, 1]) * 100),
                      "fraction_of_part1": round(t9 / (n1 - 1), 2)},
            "part1": {**phase_summary(A1, R1), "carried_at_end": carried(A1, R1, n1 - 1)},
            "seam_part1_to_loop": seam(A1[:n1], R1[:n1], A2, R2),
            "loop": {**phase_summary(A2, R2),
                     "closure_cm": [h.r1(h.pose_cm(A2[-1], A2[0])), h.r1(h.pose_cm(R2[-1], R2[0]))],
                     "carried_drift_max_cm": h.r1(max(np.linalg.norm(np.subtract(carried(A2, R2, f)["offset_cm"],
                                                                                 carried(A2, R2, 0)["offset_cm"]))
                                                      for f in range(min(len(A2), len(R2))))),
                     "carried": carried(A2, R2, 0),
                     "actor_foot_slip": foot_slip(A2, fa_loop),
                     "receiver_foot_slip": foot_slip(R2, fa_loop)},
            "seam_loop_to_finish": seam(A2, R2, A3, R3),
            "finish": {**phase_summary(A3, R3), "neck_contact": neck_contact(A3, R3),
                       "destination": destination(A3, R3),
                       "end_codes": {"actor": end_code_match(A3[-1]), "receiver": end_code_match(R3[-1])},
                       "receiver_max_reach_actor_frame_cm": h.vec(
                           h.in_frame(R3.reshape(-1, 3), A3[0, h.PELVIS], h.facing(A3[0])).max(0)),
                       "receiver_min_reach_actor_frame_cm": h.vec(
                           h.in_frame(R3.reshape(-1, 3), A3[0, h.PELVIS], h.facing(A3[0])).min(0)),
                       "catalogued": False},
        }
        if fam["alt"]:
            B3, S3 = pair(fam["alt"], LT, LY)
            m = min(len(A3), len(B3), len(R3), len(S3))
            rec["alt_finish"] = {**phase_summary(B3, S3), "seam_from_loop": seam(A2, R2, B3, S3),
                                 "end_codes": {"actor": end_code_match(B3[-1]), "receiver": end_code_match(S3[-1])},
                                 "neck_contact": neck_contact(B3, S3),
                                 "mean_pose_difference_vs_finish_cm": [
                                     h.r1(np.mean([h.pose_cm(A3[f], B3[f]) for f in range(m)])),
                                     h.r1(np.mean([h.pose_cm(R3[f], S3[f]) for f in range(m)]))]}
        revs = []
        for rv in fam["reversals"]:
            RA, RR = h.P(rv), h.place(h.P(rv + 1), T, YAW)
            f = min(t9, n1 - 1)
            revs.append({"files": [rv, rv + 1],
                         "start_vs_front_lockup_cm": [h.r1(h.pose_cm(RA[0], LA[0])), h.r1(h.pose_cm(RR[0], LR[0]))],
                         # At the swap the attacker takes the reversal's receiver half and the defender its actor half.
                         "swap_seam_at_t9_cm": {"attacker_to_reversal_receiver": h.r1(h.pose_cm(A1[f], RR[0])),
                                                "defender_to_reversal_actor": h.r1(h.pose_cm(R1[f], RA[0]))},
                         "samples": [int(len(RA)), int(len(RR))]})
        rec["reversal_swaps"] = revs
        # Exhaustive continuation search over all GLB frame-0 poses (scan.py).
        rec["glbs_starting_at"] = {
            "part1_end": [followers(poses, h.P(a1)[-1]), followers(poses, h.P(a1 + 1)[-1])],
            "loop_end": [followers(poses, h.P(a2)[-1]), followers(poses, h.P(a2 + 1)[-1])],
            "finish_end": [followers(poses, h.P(a3)[-1]), followers(poses, h.P(a3 + 1)[-1])]}
        out.append(rec)
        lp = rec["loop"]["actor_foot_slip"]
        print(f"{fam['key']}: start {rec['start_vs_front_lockup']['actor_pose_cm']}/{rec['start_vs_front_lockup']['receiver_pose_cm']} cm, "
              f"t9 {t9} rise {rec['at_t9']['receiver_pelvis_rise_cm']} cm, seams {rec['seam_part1_to_loop']['pose_cm']} / "
              f"{rec['seam_loop_to_finish']['pose_cm']} cm, loop slip {lp['speed_cm_per_update']} cm/upd dir {lp['direction_actor_frame']}, "
              f"contact {rec['finish']['neck_contact']}, end {rec['finish']['end_posture']}")
    (work / "carry.json").write_text(json.dumps({"placement": {"t_m": T, "yaw_deg": YAW}, "families": out}, indent=1))


if __name__ == "__main__":
    main()
