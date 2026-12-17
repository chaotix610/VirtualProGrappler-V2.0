"""Kinematics for dive reactions, dive landings and automatic dive pins (pure Python + numpy, read-only).

    python3 -I -B docs/animations/dives-and-pins-packet/scripts/measure.py <work_dir>

Reads facts.json and scan.json from work_dir and writes measure.json:

* reactions: the engine clips 12626/12627 (45 dive-hit reaction), 12106/12107/12108 (99 hit while lying),
  12901-12906 (99 hit by a ground attack) and 12105 (76 crouch dodge): start pose against the stance 12519 or the
  canonical lying poses 12520/12521, end posture, pelvis travel and its heading, lowest pelvis/head.
* dive_clips: every turnbuckle/apron dive actor clip: start against the perch 12092 (apron stance 11745 for 271),
  pelvis at t11/t12 and at the end, end posture.
* families: for every lying-target record, each successor file after the actor: continuity from the actor's last
  sample, end pose class, and the closest first frame among all shared/ and unidentified/ GLBs (hand-off search).
* auto_pin: for every ends-in-pin record, the cover clip's end against the four pin holds, the implied target
  placement in the diver's frame (hold placement of 12269 composed with the rigid fit), the offset from VPG's aim
  point, the entry/hold/release continuity, and a relative-yaw sweep of the rebase each anchoring choice needs.
* flight: a replica of Turnbuckle.launch/diving (src/game/combat/turnbuckle.ts) for every in-scope dive against a
  standing (12519) or lying (12520) target placed so the aim joint lies at a given distance: first update the hit
  test connects (Austin's radii), the diver's pelvis height then, and the landing update.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import dv_common as dv  # noqa: E402
import numpy as np  # noqa: E402

r = dv.r
MAT = 90.0          # location.ts MAT_HEIGHT (cm)
GRAVITY = 0.7       # turnbuckle.ts GRAVITY
SWEEP = list(range(0, 360, 15))


def pose_summary(fid: int, start_refs: tuple[int, ...]) -> dict:
    Pc = dv.P(fid)
    a, b = Pc[0], Pc[-1]
    fits = {str(s): r(dv.yaw_fit(a, dv.P(s, 0))) for s in start_refs}
    travel = b[0] - a[0]
    e = dv.engine().get(fid, {})
    return {"file": fid, "glb": dv.glb_index()[fid], "samples": len(Pc), "engine_length": int(e.get("length_updates", 0)) or None,
            "end_code": int(e["end_code"]) if e else None, "engine_end_turn_deg": float(e["end_turn_deg"]) if e else None,
            "start_vs": fits, "start_posture": dv.posture(a), "end_posture": dv.posture(b),
            "end_back_y": r(dv.back(b)[1]), "pelvis_start": r(a[0]), "pelvis_end": r(b[0]),
            "travel_m": r(math.hypot(travel[0], travel[2])), "travel_heading_deg": r(dv.heading_deg(travel), 1),
            "min_pelvis_y": r(Pc[:, 0, 1].min()), "min_head_y": r(Pc[:, dv.HEAD, 1].min()),
            "max_pelvis_y": r(Pc[:, 0, 1].max())}


def reactions() -> dict:
    out = {}
    for f in dv.STANDING_HIT:
        out[str(f)] = pose_summary(f, (dv.STANCE,))
    for f in (*dv.LYING_HIT, *dv.GROUND_HIT):
        out[str(f)] = pose_summary(f, (dv.LYING_UP, dv.LYING_DOWN))
    out[str(dv.CROUCH_DODGE)] = pose_summary(dv.CROUCH_DODGE, (dv.STANCE,) + dv.GUARD)
    return out


def dive_clips(facts: dict) -> dict:
    out = {}
    for rid, rec in facts["records"].items():
        slots = [int(s) for s, v in facts["slots"].items() if any(f"(r{rid})" in k for k in v["reference_moves"])]
        if not any(s in (256, 257, 261, 262, 263, 264, 271) for s in slots):
            continue
        a = rec["actor_file"]
        t = rec["actor_timing"]
        Pc = dv.P(a)
        ref = 11745 if 271 in slots else dv.PERCH
        t11 = t["t11_flight_start"]
        t12 = t["t12_flight_end"]
        out[rid] = {"name": rec["name"], "slots": slots, "actor": a, "samples": len(Pc), "csv_length": t["length"],
                    "start_vs": {str(ref): r(dv.yaw_fit(Pc[0], dv.P(ref, 0)))},
                    "pelvis_t11": r(dv.P(a, t11)[0]), "pelvis_t12": None if t12 == 255 else r(dv.P(a, t12)[0]),
                    "pelvis_end": r(Pc[-1][0]), "end_posture": dv.posture(Pc[-1]), "end_back_y": r(dv.back(Pc[-1])[1]),
                    "end_code": t["end_code"], "end_state": t["end_state"], "engine_end_turn_deg": t["engine_end_turn_deg"],
                    "open_flight": t12 == 255}
    return out


def handoff_pool() -> list[tuple[int, str, np.ndarray]]:
    pool = []
    for fid, path in sorted(dv.glb_index().items()):
        if path.startswith("shared/") or path.startswith("unidentified/"):
            try:
                pool.append((fid, path, dv.rt.decode_clip(path)["P"][0]))
            except Exception:  # noqa: BLE001 - a GLB without a skin is not a pose candidate
                continue
    return pool


def best_handoffs(end, pool, exclude: set[int], n=3) -> list[dict]:
    scored = []
    for fid, path, first in pool:
        if fid in exclude:
            continue
        cm, yaw = dv.yaw_fit(end, first)
        scored.append((round(cm, 3), fid, path, yaw))
    scored.sort()
    return [{"file": fid, "glb": path, "pose_cm": r(cm), "turn_deg": r(yaw, 1)} for cm, fid, path, yaw in scored[:n]]


def classify(pin: bool, k: int, end, start, glb: str) -> str:
    if "identical-to-known/chop" in glb:
        return "unrelated padding (identical to a known chop clip)"
    lateral = math.hypot(end[0][0] - start[0][0], end[0][2] - start[0][2])
    cls = dv.posture(end)
    if cls.startswith("face down on top"):
        return "cover: lies across the target (pin entry)"
    if cls == "on hands and knees":
        return "hit, no pin: rises to hands and knees" if pin else "hit: rises to hands and knees"
    if cls.startswith("lying") and lateral >= 1.0:
        return "rolls off the target and lies beside it"
    if cls.startswith("lying"):
        return "miss: crashes onto the empty mat"
    return cls


def families(facts: dict, scan: dict, pool) -> dict:
    out = {}
    for rid, rec in facts["records"].items():
        if not rec["receiver_is_opponent_clip"] or rec["actor_timing"]["location_code"] != 0:
            continue
        a = rec["actor_file"]
        A_end = dv.P(a, -1)
        rows = []
        for k, s in enumerate(scan["families"][rid]["successors"], 1):
            f = s["file"]
            Pc = dv.P(f)
            cm, yaw = dv.yaw_fit(A_end, Pc[0])
            role = classify(rec["ends_in_pin"], k, Pc[-1], Pc[0], s["glb"])
            row = {"k": k, "file": f, "glb": s["glb"], "samples": len(Pc), "is_record_receiver": s["is_record_receiver"],
                   "timing_names": s["timing_names"], "from_actor_end_pose_cm": r(cm), "from_actor_end_turn_deg": r(yaw, 1),
                   "from_actor_end_world_cm": r(dv.world_dist(A_end, Pc[0])),
                   "pelvis_drop_cm": r((A_end[0][1] - Pc[0][0][1]) * 100, 1),
                   "pelvis_start": r(Pc[0][0]), "pelvis_end": r(Pc[-1][0]), "end_back_y": r(dv.back(Pc[-1])[1]),
                   "end_posture": dv.posture(Pc[-1]), "role": role}
            if "padding" not in role:
                row["handoff"] = best_handoffs(Pc[-1], pool, {f, a})
            rows.append(row)
        out[rid] = {"name": rec["name"], "ends_in_pin": rec["ends_in_pin"], "actor": a,
                    "actor_end_pelvis": r(A_end[0]), "successors": rows}
    return out


def placement(fid: int) -> tuple[list[float], float]:
    p = (dv.catalog_entry(fid) or {}).get("placement")
    if not p:
        raise ValueError(f"no catalog placement for {fid}")
    return p["translation_m"], float(p["yaw_degrees"])


def mat_approach(actor_xz, target_xz, target_yaw: float, face_down=False) -> int:
    """src/game/combat/matSelectors.ts matApproach + geometry.ts sideOf."""
    d = np.array([actor_xz[0] - target_xz[0], 0.0, actor_xz[1] - target_xz[1]])
    local = dv.rot_y(d, -target_yaw)
    sgn = -1 if face_down else 1
    x, z = local[0] * sgn, local[2] * sgn
    sector = (0 if z >= 0 else 2) if abs(z) >= abs(x) else (1 if x >= 0 else 3)
    return (3, 2, 1, 4)[sector]


def auto_pin(facts: dict, fam: dict) -> dict:
    holds = [e + 2 for e in dv.PIN_ENTRIES]
    L = dv.P(dv.LYING_UP, 0)
    out = {"lying_12520_vs_holds": {str(h + 1): r(dv.yaw_fit(dv.P(h + 1, -1), L)) for h in holds}}
    rows = {}
    for rid, rec in facts["records"].items():
        if not rec["ends_in_pin"]:
            continue
        cover = next(s for s in fam[rid]["successors"] if s["k"] == 1)["file"]
        C = dv.P(cover, -1)
        fits = {str(h): r(dv.yaw_fit(C, dv.P(h, -1))) for h in holds}
        best = min(holds, key=lambda h: dv.yaw_fit(C, dv.P(h, -1))[0])
        yaw_h, t_h, resid = dv.rigid_fit(dv.P(best, -1), C)
        pl_t, pl_yaw = placement(best + 1)
        tgt_t, tgt_yaw = dv.compose(t_h, yaw_h, pl_t, pl_yaw)
        T = dv.place(dv.P(best + 1, -1), tgt_t, tgt_yaw)
        aim = rec["dive_aim_joint"] - 1
        # Pelvis rebase at the entry -> hold switch: the hold's actor pose in the cover frame without the fit.
        same_frame_jump = dv.world_dist(C, dv.P(best, 0))
        pel_shift = C[0] - dv.P(best, 0)[0]
        rebased = dv.P(best, 0) + np.array([pel_shift[0], 0.0, pel_shift[2]])
        entry = best - 2
        receiver_entry = entry + 1
        rel_kick = best + 2
        sweep = []
        for theta in SWEEP:
            abd = dv.rot_y(L[aim], theta)
            T_act = np.array([-abd[0], 0.0, -abd[2]])
            act = dv.place(L, T_act, theta)
            req = dv.place(L, tgt_t, tgt_yaw)
            f_yaw = theta - tgt_yaw
            f_pos = T_act - dv.rot_y(np.asarray(tgt_t, float), f_yaw)
            moved_diver = dv.place(C, f_pos, f_yaw)
            # VPG-design variant: launch steers the root so the target's aim joint lands where the cover expects it
            # (T[aim] in the diver frame); only the yaw mismatch is left for the entry blend.
            pos_c = np.array([T[aim][0], 0.0, T[aim][2]]) - np.array([abd[0], 0.0, abd[2]])
            f_pos_c = pos_c - dv.rot_y(np.asarray(tgt_t, float), f_yaw)
            moved_c = dv.place(C, f_pos_c, f_yaw)
            sweep.append({"relative_yaw_deg": theta,
                          "steered_anchor_target_diver_moves_cm": r(dv.world_dist(C, moved_c), 1),
                          "anchor_diver_target_moves_cm": r(dv.world_dist(act, req), 1),
                          "anchor_diver_target_turn_deg": r(dv.wrap(tgt_yaw - theta), 1),
                          "anchor_target_diver_moves_cm": r(dv.world_dist(C, moved_diver), 1),
                          "anchor_target_diver_turn_deg": r(dv.wrap(f_yaw), 1),
                          "vpg_matApproach": mat_approach((0.0, 0.0), (T_act[0], T_act[2]), theta)})
        rows[rid] = {
            "name": rec["name"], "cover_file": cover, "cover_samples": dv.samples(cover),
            "cover_end_vs_holds": fits, "best_hold": best, "best_approach": holds.index(best) + 1,
            "hold_into_cover_frame": {"yaw_deg": r(yaw_h, 1), "translation_m": r(t_h), "residual_cm": r(resid)},
            "target_in_diver_frame": {"translation_m": r(tgt_t), "yaw_deg": r(dv.wrap(tgt_yaw), 1),
                                      "source": f"catalog placement of {best + 1} composed with the fit above"},
            "target_aim_joint_offset_from_diver_root_m": r([T[aim][0], T[aim][2]]),
            "target_aim_joint_offset_from_diver_root_cm": r(math.hypot(T[aim][0], T[aim][2]) * 100, 1),
            "target_vs_12520_at_placement_cm": r(dv.world_dist(T, dv.place(L, tgt_t, tgt_yaw))),
            "cover_end_to_hold_same_frame_cm": r(same_frame_jump),
            "cover_end_to_hold_after_pelvis_rebase_cm": r(dv.world_dist(C, rebased)),
            "pelvis_rebase_m": r([pel_shift[0], 0.0, pel_shift[2]]),
            "receiver_entry": {"file": receiver_entry, "start_vs_12520": r(dv.yaw_fit(dv.P(receiver_entry, 0), L)),
                               "end_vs_hold_receiver": r(dv.yaw_fit(dv.P(receiver_entry, -1), dv.P(best + 1, 0))),
                               "samples": dv.samples(receiver_entry)},
            "hold_loop_seam_cm": {"actor": r(dv.world_dist(dv.P(best, -1), dv.P(best, 0))),
                                  "receiver": r(dv.world_dist(dv.P(best + 1, -1), dv.P(best + 1, 0)))},
            "release": {"kick_out": [rel_kick, rel_kick + 1], "release": [rel_kick + 2, rel_kick + 3],
                        "hold_end_to_kick_out_start_cm": [r(dv.world_dist(dv.P(best, -1), dv.P(rel_kick, 0))),
                                                          r(dv.world_dist(dv.P(best + 1, -1), dv.P(rel_kick + 1, 0)))],
                        "hold_end_to_release_start_cm": [r(dv.world_dist(dv.P(best, -1), dv.P(rel_kick + 2, 0))),
                                                         r(dv.world_dist(dv.P(best + 1, -1), dv.P(rel_kick + 3, 0)))]},
            "sweep": sweep,
            "sweep_summary": {
                "anchor_target_diver_moves_cm": [min(s["anchor_target_diver_moves_cm"] for s in sweep),
                                                 max(s["anchor_target_diver_moves_cm"] for s in sweep),
                                                 r(sum(s["anchor_target_diver_moves_cm"] for s in sweep) / len(sweep), 1)],
                "anchor_diver_target_moves_cm": [min(s["anchor_diver_target_moves_cm"] for s in sweep),
                                                 max(s["anchor_diver_target_moves_cm"] for s in sweep),
                                                 r(sum(s["anchor_diver_target_moves_cm"] for s in sweep) / len(sweep), 1)],
                "steered_anchor_target_diver_moves_cm": [min(s["steered_anchor_target_diver_moves_cm"] for s in sweep),
                                                         max(s["steered_anchor_target_diver_moves_cm"] for s in sweep),
                                                         r(sum(s["steered_anchor_target_diver_moves_cm"] for s in sweep) / len(sweep), 1)],
                "within_30deg_of_ideal": {
                    k: max(s[k] for s in sweep if abs(dv.wrap(s["relative_yaw_deg"] - tgt_yaw)) <= 30.001)
                    for k in ("anchor_target_diver_moves_cm", "steered_anchor_target_diver_moves_cm")},
                "vpg_matApproach_equals_best": sum(1 for s in sweep if s["vpg_matApproach"] == holds.index(best) + 1),
                "sweep_points": len(sweep)},
        }
    out["records"] = rows
    return out


# ----------------------------------------------------------------------------- VPG flight replica

CONTACT_BAND_CM = 25.0   # 'contact': a strike point within 25 cm above the target's highest joint


def flight(rec: dict, target_fid: int, distance_cm: float, radii_a, radii_t, state: int, reverse: bool | None = None,
           apron_root: bool = False) -> dict:
    """Turnbuckle.launch + diving for one dive against a target whose aim joint lies `distance_cm` ahead of the
    diver's root (heading +Z). Returns the first update the hit test connects and the landing update."""
    t = rec["actor_timing"]
    a = rec["actor_file"]
    length = t["length"]
    aim = rec["dive_aim_joint"] - 1
    L = dv.P(target_fid, 0) * 100.0
    # Place the target so its aim joint is distance_cm ahead (+Z) of the diver root, facing the diver (standing)
    # or lying across the line (relative yaw 90, the approach-2 cover's ideal for pins).
    yaw_t = 180.0 if target_fid == dv.STANCE else 90.0
    rel_ = dv.rot_y(L, yaw_t)
    off = np.array([-rel_[aim][0], 0.0, distance_cm - rel_[aim][2]])
    base_t = np.array([0.0, MAT if state != 117 else 0.0, 0.0])
    T = rel_ + off + base_t
    min_reach = 60 if state == 117 else 120 if state == 122 else 100
    travel = min(2 * rec["dive_reach"], max(min_reach, distance_cm))
    landing_code = 2 if state == 117 or t["location_code"] == 2 else 1
    fs, fe = t["t11_flight_start"], t["t12_flight_end"]
    open_ = fe == 255
    base_y = MAT if state != 117 else MAT       # perch base y stays at the ring (code 4) / apron base for 117
    clipP = dv.P(a) * 100.0
    if rec["reverse_facing_0x8"] if reverse is None else reverse:   # launch(): b.yaw = heading + 180 for flag 8
        clipP = dv.rot_y(clipP, 180.0)

    def sample(frame):
        return clipP[max(0, min(frame, len(clipP) - 1))]

    start_h = base_y + sample(fs)[0][1]
    end_h = (0.0 if landing_code == 2 else MAT) + (20.0 if open_ else sample(fe)[0][1])
    if apron_root:      # variant: the root stays on the apron; the clip's own 0.9 m drop carries the body down
        end_h = base_y + sample(fe)[0][1]
    duration = fe - fs + 1
    pos = np.array([0.0, base_y, 0.0])
    age, hit, landed, elapsed, contact, root_landing, clip_end_root = 0, None, False, 0, None, None, None
    track = []
    for update in range(1, 400):
        elapsed += 1
        frame = min(elapsed, length)
        track.append([update, frame, r(float(pos[0]), 2), r(float(pos[1]), 2), r(float(pos[2]), 2)])
        if not landed and elapsed >= fs:
            age += 1
            height = start_h + 3 * age - GRAVITY * age * age / 2 if open_ else \
                start_h + (end_h - start_h) * age / duration + 0.08 * age * (duration - age)
            travel_updates = max(1, length - fs + 1) if open_ else duration
            if age <= travel_updates:
                pos[2] += travel / travel_updates
            joints = sample(frame).copy()
            pos[1] = max(height, end_h) - joints[0][1]
            world = joints + pos
            if hit is None and dv.strike_connects(dv.dive_strike_points(rec["strike_points"][0]), world / 100.0,
                                                  radii_a, T / 100.0, radii_t):
                hit = {"update": update, "flight_age": age, "frame": frame,
                       "diver_pelvis_above_mat_cm": r(world[0][1] - MAT, 1),
                       "diver_pelvis_to_target_aim_cm": r(math.hypot(world[0][0] - T[aim][0], world[0][2] - T[aim][2]), 1)}
            surface = 0.0 if landing_code == 2 else MAT
            if open_ and root_landing is None and frame >= length and height <= surface + joints[0][1]:
                # the held last sample's root back on the landing surface (the frame the outcome clips continue in)
                root_landing = {"update": update, "flight_age": age, "frame": frame,
                                "diver_pelvis_above_surface_cm": r(float(joints[0][1]), 1),
                                "root_vs_surface_cm": r(float(height - joints[0][1] - surface), 1)}
            if open_ and frame == length and clip_end_root is None:
                clip_end_root = r(float(max(height, end_h) - joints[0][1] - (0.0 if landing_code == 2 else MAT)), 1)
            pts = dv.dive_strike_points(rec["strike_points"][0])
            low = min(world[j - 1][1] for j in pts) if pts else 1e9
            if contact is None and hit is not None and low <= T[:, 1].max() + CONTACT_BAND_CM:
                contact = {"update": update, "flight_age": age, "lowest_strike_point_above_target_top_cm":
                           r(low - T[:, 1].max(), 1)}
            landed = height <= end_h if open_ else age >= duration
            if landed:
                land = {"update": update, "flight_age": age, "frame": frame, "root_z_cm": r(pos[2], 1),
                        "diver_pelvis_above_mat_cm": r(world[0][1] - MAT, 1),
                        "root_above_surface_cm": r(float(pos[1] - (0.0 if landing_code == 2 else MAT)), 1)}
        track[-1][2:] = [r(float(pos[0]), 2), r(float(pos[1]), 2), r(float(pos[2]), 2)]
        if frame >= length and landed:
            break
    return {"distance_cm": distance_cm, "travel_cm": travel, "flight_updates": duration if not open_ else None,
            "target_root_cm": r([float(off[0] + base_t[0]), float(base_t[1]), float(off[2] + base_t[2])], 2),
            "target_yaw_deg": yaw_t, "diver_body_yaw_deg": 180.0 if (rec["reverse_facing_0x8"] if reverse is None else reverse) else 0.0,
            "track_update_frame_root_cm": track,
            "hit": hit, "contact": contact, "landing": land if landed else None,
            "open_flight_root_reaches_surface": root_landing,
            "open_flight_root_above_surface_when_clip_ends_cm": clip_end_root, "clip_done_update": max(length, land["update"]) if landed else None}


def flights(facts: dict) -> dict:
    radii = dv.normalized_radii()["steve_austin"]
    out = {}
    for rid, rec in facts["records"].items():
        slots = [int(s) for s, v in facts["slots"].items() if any(f"(r{rid})" in k for k in v["reference_moves"])]
        lying = rec["receiver_is_opponent_clip"]
        state = 117 if 271 in slots else 123 if lying and any(s in (261, 262) for s in slots) else \
            122 if any(s in (263, 264) for s in slots) and not any(s in (256, 257, 261, 262) for s in slots) else \
            123 if lying else 121
        if not any(s in (256, 257, 261, 262, 263, 264, 271) for s in slots):
            continue
        target = dv.LYING_UP if lying else dv.STANCE
        rows = [flight(rec, target, d, radii, radii, state) for d in (100, 150, 200)]
        extra = {}
        if state == 117:
            # Slots 269-271 reverse the strike direction (MOVE-SYSTEM.md section 10.2) and both 271 clips travel -Z:
            # the same flight with the diver turned 180 degrees, as launch() does for record flag 8.
            extra["runs_reversed"] = [flight(rec, target, d, radii, radii, state, True) for d in (100, 150, 200)]
            extra["runs_reversed_apron_root"] = [flight(rec, target, d, radii, radii, state, True, True)
                                                 for d in (100, 150, 200)]
            last = dv.P(rec["actor_file"], -1)[0][1] * 100.0
            extra["clip_end_pelvis_above_floor_cm"] = {"vpg_landing_code_2": r(float(last), 1),
                                                       "root_kept_on_apron": r(float(last + MAT), 1)}
        out[rid] = {"name": rec["name"], "slots": slots, "state_modelled": state, "target": target, **extra,
                    "aim_joint": rec["dive_aim_joint_name"], "reach_cm": 2 * rec["dive_reach"],
                    "open_flight": rec["open_flight_t12_255"], "runs": rows}
    return out


def main() -> None:
    work = Path(sys.argv[1])
    facts = dv.read_json(work / "facts.json")
    scan = dv.read_json(work / "scan.json")
    pool = handoff_pool()
    fam = families(facts, scan, pool)
    data = {"reactions": reactions(), "dive_clips": dive_clips(facts), "families": fam,
            "auto_pin": auto_pin(facts, fam), "flight": flights(facts), "handoff_pool_size": len(pool)}
    dv.write_json(work / "measure.json", data)
    ap = data["auto_pin"]["records"]
    print(f"measure: {len(data['dive_clips'])} dive clips, {len(fam)} landing families, pool {len(pool)}; covers -> "
          + ", ".join(f"{k}:{v['best_hold']}@{v['cover_end_vs_holds'][str(v['best_hold'])][0]}cm" for k, v in ap.items()))


if __name__ == "__main__":
    main()
