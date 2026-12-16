"""Geometry, seam and timing measurements for the state-104 roll-away candidates (pure Python + numpy).

    python3 -I -B docs/animations/dazed-counter-packet/scripts/measure.py <work_dir>

For each candidate (11887 Roll #1, the slot-208 Roll 15320 and Cartwheel 15321, the crouch dodge 12105):
* identity of motion: pelvis height, root travel (pelvis xz in the clip frame, the quantity AnimationPlayer.advance
  extracts), travel bearing, hips facing, lowest joint and lowest reference-mesh vertex per frame (floor clearance;
  the clip frame's floor is y = 0, i.e. the canvas at +0.90 m in the ring);
* the engine end turn (CSV rule) against the measured yaw that maps the next state's pose onto the last frame;
* engine-faithful seams. A source pose is drawn the way its player draws it (dazed 12556 and doubled-over 12562
  without root motion; stagger reactions with root motion, so the pelvis stays at its first-frame xz). Entering 104
  at the same body position draws 11887 frame 0 at yaw Y + delta. Seams are reported for delta = 0 (keep yaw), the
  best yaw about the body origin, and the best rigid yaw + xz shift. End seams draw the last frame (root motion,
  so pelvis xz at its first-frame offset) against 12519 (state 48, no root motion) and 11737 frame 0 (state 1) at
  Y + endTurn;
* the rotation that maps 15320 onto 11887 (all frames at once, about the clip origin) and its residual.
Also the dazed grab-escape seams (dazed-family poses to 11858/11878/11905/11906 frame 0) as posture fits.
Writes measure.json.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402

import dc_common as c  # noqa: E402

# Player root-motion flags as the runtime plays each source (strikePreview.ts stunPlayback, reactions.ts play()).
ROOT_MOTION = {12556: False, 12558: False, 12562: False, 12543: True, 12544: True, 12541: True, 12545: True,
               12867: True}
MOVE_CSV_TURN = {15320: -160.0, 15321: -199.7}   # timing.ts: 360 - deg when deg >= 180, else -deg (160.0, 199.7)


def local_pose(P, k, root_motion):
    """AnimationPlayer.localJoints at frame k (joints relative to the body position before rotation)."""
    p = np.asarray(P[min(k, len(P) - 1)], float).copy()
    if root_motion:
        d = p[0] - P[0][0]
        p[:, 0] -= d[0]
        p[:, 2] -= d[2]
    return p


def yaw_about_origin(src, dst) -> float:
    """Best yaw (deg) with rot_y(src, yaw) ~ dst about the body origin (xz least squares)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    num = float((D[:, 0] * S[:, 2] - D[:, 2] * S[:, 0]).sum())
    den = float((D[:, 0] * S[:, 0] + D[:, 2] * S[:, 2]).sum())
    return math.degrees(math.atan2(num, den))


def rigid_xz(src, dst):
    """Best yaw + xz shift mapping src onto dst (centroid least squares). Returns (yaw, [tx, tz], cm)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    cs, cd = S.mean(0), D.mean(0)
    s, d = S - cs, D - cd
    num = float((d[:, 0] * s[:, 2] - d[:, 2] * s[:, 0]).sum())
    den = float((d[:, 0] * s[:, 0] + d[:, 2] * s[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    t = cd - c.rot_y(cs, yaw)
    t[1] = 0.0
    return yaw, [float(t[0]), float(t[2])], c.world_dist(c.rot_y(S, yaw) + t, D)


def summary(values) -> dict:
    v = np.asarray(values, float)
    return {"min": round(float(v.min()), 2), "median": round(float(np.median(v)), 2), "max": round(float(v.max()), 2)}


def motion(fid: int) -> dict:
    Pc = c.P(fid).astype(float)
    V = c.clip_vertices(fid)
    pel = Pc[:, 0]
    travel = pel[-1] - pel[0]
    low_v = V[:, :, 1].min(1)
    fac = c.unwrapped_facing(Pc)
    eng = c.engine_rows().get(fid)
    end_turn = c.engine_end_turn(fid) if eng is not None else MOVE_CSV_TURN.get(fid)
    fits = {}
    for label, ref in c.DESTINATIONS.items():
        R = c.P(ref)
        cands = [c.yaw_fit(Pc[-1], q) + (k,) for k, q in enumerate(R)]
        cm_, yaw, k = min(cands)
        fits[label] = {"cm": round(cm_, 2), "yaw_deg": round(yaw, 1), "ref_frame": int(k),
                       "yaw_minus_engine_end_turn_deg": None if end_turn is None else round(c.wrap(yaw - end_turn), 1)}
    low = np.flatnonzero(pel[:, 1] < 0.5)
    return {
        "samples": int(len(Pc)), "played_half_frames": int(len(Pc) - 1),
        "engine_csv": None if eng is None else {k: eng[k] for k in ("length_updates", "end_code", "end_code_next_state",
                                                                     "end_turn_units", "end_turn_deg", "travel_x",
                                                                     "travel_y", "travel_z_forward",
                                                                     "travel_horizontal_m", "used_by")},
        "engine_end_turn_deg": None if end_turn is None else round(end_turn, 2),
        "pelvis_y_m": c.r(pel[:, 1], 3),
        "pelvis_xz_m": c.r(pel[:, [0, 2]], 3),
        "root_travel_m": {"lateral_x": round(float(travel[0]), 3), "forward_z": round(float(travel[2]), 3),
                          "vertical_y": round(float(travel[1]), 3),
                          "horizontal": round(float(np.hypot(travel[0], travel[2])), 3),
                          "bearing_deg": round(c.bearing(travel[0], travel[2]), 1)},
        "max_radial_from_start_m": round(float(np.hypot(*(pel[:, [0, 2]] - pel[0, [0, 2]]).T).max()), 3),
        "body_extent_from_pelvis_m": round(float(np.linalg.norm((Pc - Pc[:, :1])[:, :, [0, 2]], axis=-1).max()), 3),
        "hips_facing_deg": c.r(fac, 1),
        "hips_turn_deg": round(float(fac[-1] - fac[0]), 1),
        "lowest_joint_y_m": round(float(Pc[:, :, 1].min()), 3),
        "lowest_vertex_y_m_per_frame": c.r(low_v, 3),
        "lowest_vertex_y_m": round(float(low_v.min()), 3),
        "frames_below_floor_1cm": [int(f) for f in np.flatnonzero(low_v < -0.01)],
        "low_frames_pelvis_below_0.5m": [int(low[0]), int(low[-1])] if len(low) else None,
        "end_pose_fits": fits,
    }


def start_seams(fid: int, sources: dict) -> dict:
    C0 = c.P(fid, 0).astype(float)
    out = {}
    for label, files in sources.items():
        rows = []
        for sf in files:
            Ps = c.P(sf).astype(float)
            rm = ROOT_MOTION.get(sf, False)
            for k in range(len(Ps)):
                S = local_pose(Ps, k, rm)
                keep = c.world_dist(C0, S)
                yaw = yaw_about_origin(C0, S)
                turned = c.world_dist(c.rot_y(C0, yaw), S)
                ryaw, shift, rig = rigid_xz(C0, S)
                post, pyaw = c.yaw_fit(S, C0)
                rows.append((sf, k, keep, yaw, turned, ryaw, shift, rig, post, pyaw))
        arr = np.array([[x[2], x[3], x[4], x[5], x[7], x[8]] for x in rows])
        best = min(rows, key=lambda x: x[4])
        held = [x for x in rows if x[1] == len(c.P(x[0])) - 1]
        out[label] = {
            "frames": len(rows),
            "keep_yaw_cm": summary(arr[:, 0]),
            "best_yaw_about_origin_deg": summary(arr[:, 1]),
            "best_yaw_cm": summary(arr[:, 2]),
            "rigid_yaw_shift_cm": summary(arr[:, 4]),
            "posture_cm": summary(arr[:, 5]),
            "best_frame": {"file": best[0], "frame": best[1], "keep_yaw_cm": round(best[2], 2),
                           "yaw_deg": round(best[3], 1), "best_yaw_cm": round(best[4], 2),
                           "rigid_yaw_deg": round(best[5], 1), "rigid_shift_m": c.r(best[6], 3),
                           "rigid_cm": round(best[7], 2)},
            "last_frame": [{"file": x[0], "frame": x[1], "keep_yaw_cm": round(x[2], 2), "yaw_deg": round(x[3], 1),
                            "best_yaw_cm": round(x[4], 2)} for x in held],
        }
    return out


def end_seams(fid: int, end_turn: float) -> dict:
    Pc = c.P(fid).astype(float)
    last = local_pose(Pc, len(Pc) - 1, True)
    out = {}
    for label, ref in c.DESTINATIONS.items():
        R = c.P(ref, 0).astype(float)
        engine = c.world_dist(c.rot_y(R, end_turn), last)
        yaw = yaw_about_origin(R, last)
        best = c.world_dist(c.rot_y(R, yaw), last)
        ryaw, shift, rig = rigid_xz(R, last)
        out[label] = {"engine_end_turn_cm": round(engine, 2), "best_yaw_about_origin_deg": round(yaw, 1),
                      "best_yaw_cm": round(best, 2), "rigid_yaw_deg": round(ryaw, 1), "rigid_shift_m": c.r(shift, 3),
                      "rigid_cm": round(rig, 2),
                      "pelvis_offset_m": c.r((c.rot_y(R, end_turn)[0] - last[0])[[0, 2]], 3)}
    return out


def rotation_relation(a: int, b: int) -> dict:
    """Single yaw about the clip origin (all frames, all joints) with rot_y(P_b, yaw) ~ P_a."""
    A, B = c.P(a).astype(float), c.P(b).astype(float)
    n = min(len(A), len(B))
    A, B = A[:n].reshape(-1, 3), B[:n].reshape(-1, 3)
    yaw = yaw_about_origin(B, A)
    resid = np.linalg.norm(c.rot_y(B, yaw) - A, axis=-1)
    ryaw, shift, rig = rigid_xz(B, A)
    return {"yaw_deg": round(yaw, 2), "mean_cm": round(float(resid.mean() * 100), 2),
            "max_cm": round(float(resid.max() * 100), 2), "rigid_yaw_deg": round(ryaw, 2),
            "rigid_shift_m": c.r(shift, 3), "rigid_mean_cm": round(rig, 2),
            "unrotated_mean_cm": round(float(np.linalg.norm(B - A, axis=-1).mean() * 100), 2)}


def grab_escape() -> dict:
    out = {}
    for label, files in c.SOURCES.items():
        poses = [local_pose(c.P(sf), k, ROOT_MOTION.get(sf, False)) for sf in files for k in range(len(c.P(sf)))]
        row = {}
        for glabel, gf in c.GRAB_ESCAPE.items():
            G = c.P(gf, 0)
            d = [c.yaw_fit(G, p)[0] for p in poses]
            row[glabel] = summary(d)
        out[label] = row
    return out


def main():
    out_dir = Path(sys.argv[1])
    res = {"motion": {}, "start_seams": {}, "end_seams": {}}
    for fid in c.CANDIDATES:
        m = motion(fid)
        res["motion"][str(fid)] = m
        res["start_seams"][str(fid)] = start_seams(fid, c.SOURCES)
        if m["engine_end_turn_deg"] is not None:
            res["end_seams"][str(fid)] = end_seams(fid, m["engine_end_turn_deg"])
    res["rotation_15320_to_11887"] = rotation_relation(11887, 15320)
    res["grab_escape_posture_cm"] = grab_escape()
    # The 11887 start pose against the run cycle (15320 is played from a run).
    C0 = c.P(11887, 0)
    res["start_pose_vs_run"] = {str(f): summary([c.yaw_fit(C0, q)[0] for q in c.P(f)])
                                for f in (11835, 11836, 11839, 11840, 11841, 11842)}
    # Roll direction relative to a strike from directly behind (the striker on the target's -Z side).
    t = res["motion"]["11887"]["root_travel_m"]
    turn = res["motion"]["11887"]["engine_end_turn_deg"]
    res["roll_direction"] = {
        "travel_bearing_in_clip_deg": t["bearing_deg"],
        "keep_yaw_offset_from_directly_away_deg": t["bearing_deg"],
        "yaw_to_roll_directly_away_deg": round(-t["bearing_deg"], 1),
        "end_yaw_minus_bearing_back_to_start_deg": round(c.wrap(turn - (t["bearing_deg"] + 180.0)), 1),
        "note": "With the body yaw kept, the roll travels this many degrees to the wrestler's left of straight ahead; "
                "a strike from behind arrives along the body facing, so straight ahead is directly away. The end yaw "
                "(start yaw + engine end turn) faces back along the travel path, towards the striker, within "
                "end_yaw_minus_bearing_back_to_start_deg.",
    }
    c.write_json(out_dir / "measure.json", res)
    m = res["motion"]["11887"]
    print(f"measure: 11887 travel {m['root_travel_m']}, engine end turn {m['engine_end_turn_deg']}, "
          f"end fits {m['end_pose_fits']}, rotation 15320->11887 {res['rotation_15320_to_11887']}")


if __name__ == "__main__":
    main()
