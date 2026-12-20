"""Measurements for the missing 1v1 moves packet, part 1, and the Blender job specs.

    python3 -I -B m1_measure.py <work_dir>  (reads facts.json and engine.json; writes measure.json, ring_*.npz/json,
                                             contact_*.npz/json and blender_jobs.txt)

217 recovering attack: entry seams against every get-up phase sample (79 = first clip then 12157), exit seams for the
  HEAD 48 return and the CS-D9 kneel rise, strike reach at the hit window, and the engine probe's hit bands with the
  effective distance (target pelvis at the entry update minus the actor's start), entry and exit steps.
218 apron attack into the ring (219, 220, 221 controls): strike joints at the window in ring terms (radial from the
  ring centre, height above the mat against the three rope tiers), the body's deepest rope-plane crossing, 11745
  seams, the engine probe's hit band by the target's actual pelvis radial, guard and lateral results.
225 walking style: loop seams, root travel, forward speed implied by the planted foot's slip, cadence, the nearest
  in-match walk cycle (phase-aligned pose distance) and the 11737 seams.
270 second-rope attack: climb segmentation, sole height on the middle rope, the corner distance implied by the feet
  on the two corner ropes, flight offsets, end seams; a Python replica of Turnbuckle.launch/diving (closed flight,
  jointStrikeConnects) checked against all engine probe runs, then the proposed aim-compensated launch with the
  pelvis rebased at the end.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import m1_common as m  # noqa: E402

ct, wp, rt = m.ct, m.wp, m.rt
r = m.r
J = rt.J
FEET = (J("left-foot"), J("right-foot"))


def bearing(x: float, z: float) -> float:
    return math.degrees(math.atan2(x, z))


def adiff(a: float, b: float) -> float:
    return (a - b + 180.0) % 360.0 - 180.0


def turn_toward(ref: float, desired: float, clamp: float) -> float:
    return ref + max(-clamp, min(clamp, adiff(desired, ref)))


def heading(deg: float) -> np.ndarray:
    h = math.radians(deg)
    return np.array([math.sin(h), math.cos(h)])


def rigid(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.linalg.norm(a - b, axis=1).mean() * 100)


def mean_band(values):
    v = [x for x in values if x is not None]
    return [r(min(v), 1), r(max(v), 1)] if v else None


# ------------------------------------------------------------------------------------------------ 217

def m217(facts: dict, engine: dict) -> dict:
    kr = [m.played(m.KNEEL_RISE, f) for f in range(m.samples(m.KNEEL_RISE))]
    first = {k: m.played(f, m.samples(f) - 1) for k, f in m.GETUP_FIRST.items()}
    stance0 = m.played(m.STANCE, 0, False)
    lying = {20: m.played(m.LYING_FACE_UP, 0, False), 21: m.played(m.LYING_FACE_DOWN, 0, False)}
    clips = []
    for row in facts["files"]["217"]:
        fid, t = row["file"], row["timing"]
        n = m.samples(fid)
        p0, pl = m.played(fid, 0), m.played(fid, n - 1)
        curve = [rigid(k, p0) for k in kr]
        best = int(np.argmin(curve))
        sp = row["strike_points"]
        w0, w1 = t["window"]
        win = [f for f in range(max(0, w0), min(n, w1 + 1))]
        reach = [m.played(fid, f)[[j - 1 for j in sp]] for f in win]
        travel = m.P(fid, n - 1)[0] - m.P(fid, 0)[0]
        end_code = t["end_code"]
        nxt = m.rot_y(stance0, t["end_turn"])
        exits = {"head_48_stance": m.seam(pl, nxt)}
        if end_code == 2:
            exits["kneel_rise_12157"] = m.seam(pl, m.rot_y(m.played(m.KNEEL_RISE, 0), t["end_turn"]))
        if 20 <= end_code <= 47:
            face = 21 if end_code % 2 else 20
            exits["lying_49"] = m.seam(pl, m.rot_y(lying[face], t["end_turn"]))
        clips.append({
            "file": fid, "name": row["name"], "record": row["record"], "masters": row["masters"], "samples": n,
            "window": t["window"], "t3_t4": [t["t3"], t["t4"]], "end_code": end_code, "end_turn": r(t["end_turn"], 1),
            "strike_points": sp,
            "pelvis_y_m": [r(p0[0, 1], 3), r(pl[0, 1], 3)],
            "travel_m": [r(travel[0], 3), r(travel[2], 3)],
            "reach_at_window_m": {"forward_max": r(max(float(x[:, 2].max()) for x in reach), 3) if reach else None,
                                  "height_range": [r(min(float(x[:, 1].min()) for x in reach), 3),
                                                   r(max(float(x[:, 1].max()) for x in reach), 3)] if reach else None},
            "entry": {
                **{f"after_{k}": m.seam(g, p0) for k, g in first.items()},
                "kneel_rise_f0": m.seam(kr[0], p0), "kneel_rise_last": m.seam(kr[-1], p0),
                "kneel_rise_best": {"frame": best, "rigid_cm": r(curve[best], 1)},
                "kneel_rise_curve_cm": [r(c, 1) for c in curve],
                "stance_12519": m.seam(stance0, p0),
            },
            "exit": exits,
        })
    # Engine probe: effective distance = target pelvis z at the entry update - actor start z (actor faces +Z).
    runs = []
    for run in engine["runs217"]:
        if run["errors"]:
            continue
        eff = (run["target_pre"]["pel"][2] - run["start"]["p"][2]) if run.get("target_pre") else None
        runs.append({"master": run["master"], "entry": run["entry"], "facing": run["facing"], "nominal": run["distance"],
                     "effective": r(eff, 1), "hit": run["hit"], "target_states": run["target_states"],
                     "entry_step": run["entry_step"], "exit_step": run["exit_step"], "end": run["end"]})
    bands = {}
    for mid in sorted({x["master"] for x in runs}):
        for entry in ("phase1", "kneel", "standing"):
            for fac in ("toward", "away"):
                rows = [x for x in runs if x["master"] == mid and x["entry"] == entry and x["facing"] == fac]
                if not rows:
                    continue
                hits = [x for x in rows if x["hit"]]
                bands[f"{mid}:{entry}:{fac}"] = {
                    "runs": len(rows), "hits": len(hits),
                    "effective_hit_cm": mean_band([x["effective"] for x in hits]),
                    "effective_miss_beyond_cm": mean_band([x["effective"] for x in rows if not x["hit"]
                                                            and hits and x["effective"] > max(h["effective"] for h in hits)]),
                    "reactions": sorted({s for x in hits for s in x["target_states"] if s not in (1, 48)}),
                    "entry_step_cm": [r(np.mean([x["entry_step"][0] for x in rows]), 1), r(max(x["entry_step"][1] for x in rows), 1)],
                    "exit_step_cm": [r(np.mean([x["exit_step"][0] for x in rows if x["exit_step"]]), 1),
                                     r(max(x["exit_step"][1] for x in rows if x["exit_step"]), 1)],
                    "end_states": sorted({x["end"]["state"] for x in rows}),
                }
    return {"clips": clips, "engine_bands": bands, "kneel_rise_samples": len(kr)}


# ------------------------------------------------------------------------------------------------ 218

def m218(facts: dict, engine: dict) -> dict:
    tiers = facts["ring"]["rope_tiers_above_mat"]
    plane = facts["ring"]["rope_planes_abs"][0]
    apron0 = m.played(m.APRON_STANCE, 0, False)
    clips = []
    for slot in ("218", "219", "220", "221"):
        for row in facts["files"][slot]:
            fid, t = row["file"], row["timing"]
            n = m.samples(fid)
            sp = row["strike_points"]
            w0, w1 = t["window"]
            win = list(range(max(0, w0), min(n, w1 + 1)))
            # 218/220/221 face the ring (+Z clip = toward the ring centre); world radial = 2.65 - z. 219 kicks backward.
            strikes = []
            for f in win:
                p = m.played(fid, f)
                for j in sp:
                    q = p[j - 1]
                    h = float(q[1])
                    gap = ("below bottom" if h < tiers[0][0] else "bottom-middle" if h < tiers[1][0] else
                           "middle-top" if h < tiers[2][0] else "above top")
                    strikes.append({"frame": f, "joint": j, "radial_m": r(m.APRON_RADIAL - q[2], 3),
                                    "lateral_m": r(q[0], 3), "height_m": r(h, 3), "rope_gap": gap})
            deepest = min((m.APRON_RADIAL - float(m.played(fid, f)[:, 2].max()), f) for f in range(n))
            travel = m.P(fid, n - 1)[0] - m.P(fid, 0)[0]
            clips.append({
                "slot": int(slot), "file": fid, "name": row["name"], "record": row["record"], "masters": row["masters"],
                "samples": n, "window": t["window"], "end_code": t["end_code"], "end_turn": r(t["end_turn"], 1),
                "location": t["location"], "strike_points": sp, "facing_f0_deg": r(m.facing(m.P(fid, 0)), 1),
                "pelvis_y_m": [r(m.P(fid, 0)[0, 1], 3), r(m.P(fid, n - 1)[0, 1], 3)],
                "travel_m": [r(travel[0], 3), r(travel[2], 3)],
                "strikes_at_window": strikes,
                "deepest_joint_radial_m": {"radial": r(deepest[0], 3), "frame": deepest[1],
                                           "crosses_rope_plane": bool(deepest[0] < plane)},
                "entry_from_11745": m.seam(apron0, m.played(fid, 0)),
                "exit_to_11745": m.seam(m.played(fid, n - 1), m.rot_y(apron0, t["end_turn"])),
            })
    bands = {}
    for run in engine["runsApron"]:
        if run["errors"]:
            continue
        key = f"{run['slot']}:{run['master']}:{run['facing']}:{'guard' if run['guard'] else 'open'}:{run['lateral']}"
        snap = run["contact"] or run["closest_at"]
        radial = abs(snap["target"]["pel"][2]) if snap else None
        b = bands.setdefault(key, {"runs": 0, "hits": [], "misses": [], "reactions": set(), "actor_states": set()})
        b["runs"] += 1
        (b["hits"] if run["hit"] else b["misses"]).append(radial)
        b["reactions"] |= {s for s in run["target_states"] if s not in (1, 48)}
        b["actor_states"] |= set(run["actor_states"])
    out = {}
    for k, b in bands.items():
        out[k] = {"runs": b["runs"], "hit_count": len(b["hits"]), "hit_target_radial_cm": mean_band(b["hits"]),
                  "miss_target_radial_cm": mean_band(b["misses"]), "reactions": sorted(b["reactions"]),
                  "actor_states": sorted(b["actor_states"])}
    return {"clips": clips, "engine_bands": out, "rope_plane_m": plane, "rope_tiers_above_mat_m": tiers}


# ------------------------------------------------------------------------------------------------ 225

def cycle_measures(fid: int) -> dict:
    P = m.P(fid)
    n = len(P)
    feet = P[:, FEET, :]
    low = np.argmin(feet[:, :, 1], axis=1)
    vz = []
    for f in range(1, n):
        k = low[f]
        if low[f - 1] == k and feet[f, k, 1] < feet[:, :, 1].min() + 0.03:
            vz.append(-(feet[f, k, 2] - feet[f - 1, k, 2]))
    pel = P[:, 0]
    loop = rigid(m.played(fid, n - 1), m.played(fid, 0))
    return {"samples": n, "loop_seam_cm": r(loop, 1),
            "root_travel_m": [r(pel[-1, 0] - pel[0, 0], 3), r(pel[-1, 2] - pel[0, 2], 3)],
            "pelvis_y_m": [r(pel[:, 1].min(), 3), r(pel[:, 1].max(), 3)],
            "planted_slip_cm_per_update": r(float(np.median(vz)) * 100 if vz else 0.0, 2),
            "planted_samples": len(vz), "facing_f0_deg": r(m.facing(P[0]), 1)}


def resample(fid: int, k: int = 32) -> np.ndarray:
    P = m.P(fid)
    n = len(P)
    idx = np.linspace(0, n - 1, k, endpoint=False)
    out = []
    for x in idx:
        a = int(math.floor(x))
        b = min(a + 1, n - 1)
        q = P[a] + (P[b] - P[a]) * (x - a)
        q = q - np.array([q[0, 0], 0.0, q[0, 2]])
        out.append(q)
    return np.stack(out)


def phase_distance(a: np.ndarray, b: np.ndarray) -> tuple[float, int]:
    best = (1e9, 0)
    for s in range(len(b)):
        d = float(np.linalg.norm(a - np.roll(b, -s, axis=0), axis=2).mean() * 100)
        best = min(best, (d, s))
    return best


def m225(facts: dict) -> dict:
    walks = {s: resample(f) for s, f in m.MATCH_WALKS.items()}
    walk_meas = {str(s): cycle_measures(f) | {"file": f} for s, f in m.MATCH_WALKS.items()}
    stance = m.played(m.CYCLE_STANCE, 0, False)
    clips = []
    for row in facts["files"]["225"]:
        fid, t = row["file"], row["timing"]
        meas = cycle_measures(fid)
        a = resample(fid)
        near = sorted((phase_distance(a, w)[0], s) for s, w in walks.items())
        run_d = phase_distance(a, resample(m.MATCH_RUN))[0]
        clips.append({"file": fid, "name": row["name"], "record": row["record"], "masters": row["masters"],
                      "end_code": t["end_code"], "repeat": t["repeat"], "window": t["window"], **meas,
                      "nearest_match_walk": {"style": near[0][1], "file": m.MATCH_WALKS[near[0][1]], "pose_cm": r(near[0][0], 1)},
                      "match_walk_distances_cm": {str(s): r(d, 1) for d, s in sorted(near, key=lambda x: x[1])},
                      "match_run_11839_pose_cm": r(run_d, 1),
                      "entry_from_11737": m.seam(stance, m.played(fid, 0)),
                      "exit_to_11737": m.seam(m.played(fid, meas["samples"] - 1), stance)})
    return {"clips": clips, "match_walks": walk_meas}


# ------------------------------------------------------------------------------------------------ 270

def corner_fit(p: np.ndarray) -> float:
    """Corner distance d (clip frame, corner at (0, d) on +Z) implied by both feet on the two corner ropes
    (|x| = d - z for a rope leaving the corner at 45 degrees)."""
    return float(np.mean([p[j, 2] + abs(p[j, 0]) for j in FEET]))


def m270_clips(facts: dict, engine: dict) -> list[dict]:
    out = []
    mid_top = facts["ring"]["rope_tiers_above_mat"][1][1]
    for row in facts["files"]["270"]:
        fid, t = row["file"], row["timing"]
        P = m.P(fid)
        n = len(P)
        fy = P[:, FEET, 1]
        rest = fy[0].mean()
        onset = next((f for f in range(n) if fy[f].max() > rest + 0.05), None)
        up = [f for f in range(t["t11"]) if fy[f].min() > 0.55]
        perch = [f for f in up if np.ptp(fy[max(0, f - 2):f + 3].min(axis=1)) < 0.03] or up
        sole = [float(fy[f].mean() - m.SOLE) for f in perch]
        d = [corner_fit(P[f]) for f in perch]
        fac = [adiff(m.facing(P[f]), 0) for f in perch]
        sp = row["strike_points"]
        rec = engine["records"][str(row["record"])]
        dive_pts = dive_strike_points(sp[0])
        w0, w1 = t["window"]
        cent = lambda f: P[min(f, n - 1)][[j - 1 for j in dive_pts]].mean(0)  # noqa: E731
        end_seams = {}
        last = P[-1]
        stance0 = m.played(m.STANCE, 0, False)
        nxt = {2: ("kneel_rise_12157", m.played(m.KNEEL_RISE, 0)), 13: ("stance_12519", stance0),
               20: ("lying_12520", m.played(m.LYING_FACE_UP, 0, False)), 21: ("lying_12521", m.played(m.LYING_FACE_DOWN, 0, False))}
        code = t["end_code"]
        if code in nxt:
            name, q = nxt[code]
            q = m.rot_y(q, t["end_turn"])
            shift = np.array([last[0, 0] - q[0, 0], 0.0, last[0, 2] - q[0, 2]])
            end_seams[f"{name}_rebased"] = m.seam(last, q + shift)
            end_seams[f"{name}_at_root"] = m.seam(last, q)
            if code == 2:
                end_seams["stance_12519_rebased"] = m.seam(last, m.rot_y(stance0, t["end_turn"]) +
                                                           np.array([last[0, 0] - stance0[0, 0], 0, last[0, 2] - stance0[0, 2]]))
        out.append({
            "file": fid, "name": row["name"], "record": row["record"], "masters": row["masters"], "samples": n,
            "t11_t12": [t["t11"], t["t12"]], "window": t["window"], "end_code": code, "end_turn": r(t["end_turn"], 1),
            "flags": rec["flags"], "dive_reach": rec["diveReach"], "dive_aim_joint": rec["diveAimJoint"],
            "base_damage": rec["baseDamage"], "dive_miss_spirit": rec["diveMissSpirit"], "ends_in_pin": rec["endsInPin"],
            "strike_points": sp, "dive_strike_points": dive_pts,
            "climb_onset_frame": onset, "on_rope_frames": [perch[0], perch[-1]] if perch else None,
            "sole_above_mat_m": [r(min(sole), 3), r(max(sole), 3)] if sole else None,
            "middle_rope_top_above_mat_m": mid_top,
            "corner_distance_fit_m": [r(min(d), 3), r(max(d), 3), r(float(np.mean(d)), 3)] if d else None,
            "perch_facing_deg": [r(min(fac), 1), r(max(fac), 1)] if fac else None,
            "faces_ring_on_rope": bool(fac and abs(np.mean(fac)) > 90),
            "pelvis_m": {"t11": r(P[t["t11"]][0], 3), "t12": r(P[min(t["t12"], n - 1)][0], 3), "end": r(last[0], 3)},
            "strike_centroid_m": {"t11": r(cent(t["t11"]), 3), "t12": r(cent(t["t12"]), 3), "window": r(cent(w0), 3)},
            "end_seams": end_seams,
        })
    return out


def dive_strike_points(lst: int) -> list[int]:
    """src/game/combat/strikeGeometry.ts diveStrikePoints."""
    table = [((1,), [1, 2, 7, 14]), ((2,), [2, 1, 3]), ((3,), [3, 2, 5]), ((4, 5), [5, 3]), ((6, 7, 8), [8, 6, 7]),
             ((9, 10, 11, 12), [9, 11, 12]), ((13, 14, 15), [15, 13, 14]), ((16, 17, 18, 19), [17, 16, 19])]
    for keys, pts in table:
        if lst in keys:
            return pts
    return [lst]


def connects(points, A, rA, T, rT) -> bool:
    floor = T[:, 1].min()
    for j in points:
        p = A[j - 1]
        if p[1] < floor or p[1] > floor + 180:
            continue
        for t in (1, 5):
            # geometry.ts distance() is horizontal: the test is a vertical cylinder, gated by height above.
            if math.hypot(p[0] - T[t - 1][0], p[2] - T[t - 1][2]) <= rA[j - 1] + rT[t - 1]:
                return True
    return False


def simulate(fid: int, timing: dict, stand: np.ndarray, aim: np.ndarray, target_j, radii, reach: int,
             proposed: dict | None = None, min_travel: float = 100.0, reference: float = 225.0, clamp: float = 20.0):
    """Turnbuckle.launch + diving for a closed flight, numbers in cm. proposed = {offset: clip-frame xz cm} steers the
    travel so rotate(offset, bodyYaw) lands on the aim (DV-D7 pattern) with travel clamped to [min_travel, max]."""
    P = m.P(fid) * 100.0
    n = len(P)
    t11, t12 = timing["t11"], timing["t12"]
    yaw = turn_toward(reference, bearing(aim[0] - stand[0], aim[2] - stand[2]), clamp)
    body = yaw + 180.0
    max_travel = 2 * reach * 1.0
    travel_yaw = yaw
    travel = min(max_travel, max(min_travel, math.hypot(aim[0] - stand[0], aim[2] - stand[2])))
    steer_clamped = abs(adiff(bearing(aim[0] - stand[0], aim[2] - stand[2]), reference)) > clamp + 0.01
    raw_travel = math.hypot(aim[0] - stand[0], aim[2] - stand[2])
    if proposed is not None:
        o = m.rot_y(np.array([proposed["x"], 0.0, proposed["z"]]), body)
        end = aim - o
        desired = bearing(end[0] - stand[0], end[2] - stand[2])
        steer_clamped = abs(adiff(desired, reference)) > clamp + 0.01
        travel_yaw = turn_toward(reference, desired, clamp)
        raw_travel = math.hypot(end[0] - stand[0], end[2] - stand[2])
        travel = min(max_travel, max(min_travel, raw_travel))
    d = heading(travel_yaw)
    dur = t12 - t11 + 1
    sh = 90.0 + P[t11, 0, 1]
    eh = 90.0 + P[min(t12, n - 1), 0, 1]
    pos = np.array([stand[0], 90.0, stand[2]])
    hit, at_window = None, None
    w0 = timing.get("w0", t12)
    for e in range(1, n):
        f = min(e, n - 1)
        if e >= t11 and e - t11 + 1 <= dur:
            age = e - t11 + 1
            h = sh + (eh - sh) * age / dur + 0.08 * age * (dur - age)
            pos[0] += d[0] * travel / dur
            pos[2] += d[1] * travel / dur
            pos[1] = max(h, eh) - P[f, 0, 1]
            A = pos + m.rot_y(P[f], body)
            T = target_j(e) if callable(target_j) else target_j
            if hit is None and connects(points_cache[fid], A, radii[0], T, radii[1]):
                hit = e
        if e == w0:
            at_window = (pos + m.rot_y(P[f], body))[[j - 1 for j in points_cache[fid]]].mean(0)
    last = pos + m.rot_y(P[-1], body)
    return {"yaw": yaw, "travel": travel, "hit": hit,
            "reachable": bool(not steer_clamped and min_travel <= raw_travel <= max_travel), "final_p": pos.copy(), "last_pelvis": last[0],
            "last_centroid": at_window if at_window is not None else last[[j - 1 for j in points_cache[fid]]].mean(0)}


points_cache: dict[int, list[int]] = {}


def reach_band(rows: list[dict], reach: int) -> dict:
    """Rows whose steered launch is not clamped (heading within the +-20 degree clamp, travel within [min, max]): the
    strike centroid can land on the aim joint. Compares the proposed landing error with HEAD's on the same rows."""
    ok = [x for x in rows if x["reachable"] and not x["side"]]
    return {"reachable_runs": len(ok), "reachable_along_cm": mean_band([x["along"] for x in ok]),
            "centroid_error_reachable_cm": mean_band([x["centroid_error_cm"] for x in ok]),
            "head_centroid_error_same_runs_cm": mean_band([x["head_centroid_error_cm"] for x in ok])}


def m270_engine(facts: dict, engine: dict, clips: list[dict]) -> dict:
    radii = [np.asarray(engine["radii"]["steve_austin"], float), np.asarray(engine["radii"]["aki_man"], float)]
    by_file = {c["file"]: c for c in clips}
    master_file = {mid: c["file"] for c in clips for mid in c["masters"]}
    corner = np.array([230.0, 230.0])
    dist = lambda p: ((corner[0] - p[0]) + (corner[1] - p[2])) / math.sqrt(2)  # noqa: E731
    replica_ok, replica_runs, head_rows, prop_rows = 0, 0, [], []
    offsets = {}
    for c in clips:
        fid = c["file"]
        points_cache[fid] = c["dive_strike_points"]
        # Aim offset: the dive strike points' centroid at the first window sample, clip frame (cm).
        P = m.P(fid) * 100.0
        w0 = c["window"][0]
        q = P[min(w0, len(P) - 1)][[j - 1 for j in c["dive_strike_points"]]].mean(0)
        offsets[fid] = {"x": r(float(q[0]), 1), "z": r(float(q[2]), 1), "frame": w0}
    for run in engine["runs270"]:
        if run["errors"]:
            continue
        fid = master_file[run["master"]]
        c = by_file[fid]
        t = {"t11": c["t11_t12"][0], "t12": c["t11_t12"][1], "w0": c["window"][0]}
        stand = np.asarray(run["start"]["p"], float)
        tj = np.asarray(run["target_start"]["j"], float)
        aim = tj[c["dive_aim_joint"] - 1]
        seq = [tj] + [np.asarray(f["tj"], float) for f in run["frames"]]
        live = lambda e, seq=seq: seq[min(e - 1, len(seq) - 1)]  # noqa: E731  (joints after update e-1)
        head = simulate(fid, t, stand, aim, live, radii, c["dive_reach"])
        still = simulate(fid, t, stand, aim, tj, radii, c["dive_reach"])
        replica_runs += 1
        probe_travel = math.hypot(run["final"]["p"][0] - stand[0], run["final"]["p"][2] - stand[2])
        push = max(float(np.linalg.norm((s_[0] - tj[0])[[0, 2]])) for s_ in seq[:max(1, (run["hit_tick"] if run["hit"] else len(seq)))])
        ok = abs(head["travel"] - probe_travel) < 1.0 and (head["hit"] == (run["hit_tick"] if run["hit"] else None))
        replica_ok += ok
        last123 = [f for f in run["frames"] if f["s"] == 123][-1]
        aim_d = dist(aim)
        head_rows.append({"master": run["master"], "file": fid, "along": run["along"], "lie": run["lie"], "side": run["side"],
                          "hit": run["hit"], "hit_tick": run["hit_tick"], "travel": r(probe_travel, 1),
                          "drawn_landing_pelvis_from_corner": r(dist(last123["pel"]), 1), "aim_from_corner": r(aim_d, 1),
                          "overshoot_cm": r(dist(last123["pel"]) - aim_d, 1),
                          "exit_pop_cm": r(math.hypot(last123["pel"][0] - run["final"]["pel"][0],
                                                      last123["pel"][2] - run["final"]["pel"][2]), 1),
                          "end_state": run["end"]["state"], "replica_match": bool(ok),
                          "target_push_before_hit_cm": r(push, 1), "static_target_hit_tick": still["hit"]})
        for mt in (0.0, 100.0):
            prop = simulate(fid, t, stand, aim, tj, radii, c["dive_reach"], proposed=offsets[fid], min_travel=mt)
            prop_rows.append({"master": run["master"], "file": fid, "along": run["along"], "lie": run["lie"],
                              "side": run["side"], "min_travel": mt, "hit": prop["hit"] is not None, "hit_tick": prop["hit"],
                              "travel": r(prop["travel"], 1), "reachable": prop["reachable"],
                              "centroid_error_cm": r(float(np.linalg.norm((prop["last_centroid"] - aim)[[0, 2]])), 1),
                              "head_centroid_error_cm": r(float(np.linalg.norm((head["last_centroid"] - aim)[[0, 2]])), 1)})
    summary = {}
    for c in clips:
        for mid in c["masters"]:
            rows = [x for x in head_rows if x["master"] == mid and not x["side"]]
            pr = {mt: [x for x in prop_rows if x["master"] == mid and not x["side"] and x["min_travel"] == mt] for mt in (0.0, 100.0)}
            summary[str(mid)] = {
                "file": c["file"], "name": c["name"],
                "head": {"hits": f"{sum(x['hit'] for x in rows)}/{len(rows)}",
                         "hit_along_cm": mean_band([x["along"] for x in rows if x["hit"]]),
                         "travel_cm": mean_band([x["travel"] for x in rows]),
                         "overshoot_cm": mean_band([x["overshoot_cm"] for x in rows]),
                         "exit_pop_cm": mean_band([x["exit_pop_cm"] for x in rows]),
                         "end_states": sorted({x["end_state"] for x in rows}),
                         "centroid_error_cm": mean_band([x["head_centroid_error_cm"] for x in pr[0.0]])},
                **{f"proposed_min{int(mt)}": {
                    "hits": f"{sum(x['hit'] for x in pr[mt])}/{len(pr[mt])}",
                    "hit_along_cm": mean_band([x["along"] for x in pr[mt] if x["hit"]]),
                    "miss_along_cm": mean_band([x["along"] for x in pr[mt] if not x["hit"]]),
                    "travel_cm": mean_band([x["travel"] for x in pr[mt]]),
                    "centroid_error_cm": mean_band([x["centroid_error_cm"] for x in pr[mt]]),
                    **reach_band(pr[mt], c["dive_reach"])}
                   for mt in (0.0, 100.0)},
            }
    return {"replica": {"runs": replica_runs, "matched": replica_ok}, "aim_offsets_cm": {str(k): v for k, v in offsets.items()},
            "summary": summary, "head_rows": head_rows, "proposed_rows": prop_rows}


# ------------------------------------------------------------------------------------------------ Blender jobs

PART_KIND = {"post": "post", "pad": "pad", "bolt": "bolt", "canvas": "canvas", "apron": "apron"}


def part_kind(p: dict) -> str:
    if p["kind"] == "rope":
        return "rope_" + p["name"].split("-")[-1]
    return p["kind"]


def body_frames(model: str, fid: int, frames, root, yaw, root_motion=True) -> np.ndarray:
    out = []
    for f in frames:
        v, _ = wp.form_l(model, fid, f, (0.0, 0.0, 0.0), 0.0)
        if root_motion:
            d = m.P(fid, f)[0] - m.P(fid, 0)[0]
            v = v - np.array([d[0], 0.0, d[2]])
        out.append(m.rot_y(v, yaw) + np.asarray(root, float))
    return np.stack(out).astype(np.float32)


def ring_jobs(work: Path, clips270: list[dict], clips218: list[dict]) -> list[str]:
    names = []
    parts = [p for p in wp.ring_parts() if p["kind"] != "apron" or "north" in p["name"] or "west" in p["name"]]
    keep = [p for p in parts if not (p["kind"] in ("post", "pad", "bolt") and "-nw" not in p["name"])]
    arrays = {f"pv{i}": p["verts"].astype(np.float32) for i, p in enumerate(keep)}
    arrays |= {f"pt{i}": p["tris"] for i, p in enumerate(keep)}
    meta = [{"name": p["name"], "kind": part_kind(p), "verts": f"pv{i}", "tris": f"pt{i}",
             "closed": p["kind"] in ("post", "pad")} for i, p in enumerate(keep)]
    model = m.ACTOR_M
    arrays["tris_a"], arrays["vj_a"], arrays["tj_a"] = wp.tris(model), wp.vert_joint(model), wp.tri_joint(model)
    body_meta = {"role": "actor", "model": model, "tris": "tris_a", "vj": "vj_a", "tj": "tj_a", "feet": list(FEET)}
    # 270: every clip at stand distances d and yaw offsets, corner 0 (+x+z, outward bearing 45), frames 0..t12 step 2.
    cp = m.corner_point(0)
    out = 45.0
    variants = [(d, 0.0) for d in (0.45, 0.50, 0.566, 0.62, 0.66, 0.70)] + [(0.566, y) for y in (-20.0, -10.0, 10.0, 20.0)]
    for c in clips270:
        fid = c["file"]
        frames = list(range(0, c["t11_t12"][1] + 1, 2))
        jobs = []
        arr = dict(arrays)
        for k, (d, dy) in enumerate(variants):
            root = np.array([cp[0] - d * math.sin(math.radians(out)), m.MAT_Y, cp[1] - d * math.cos(math.radians(out))])
            key = f"b{k}"
            arr[key] = body_frames(model, fid, frames, root, out + dy, root_motion=False)
            jobs.append({"id": f"{fid}:d{d}:y{dy:+.0f}", "bodies": [body_meta | {"verts": key}],
                         "parts": [p["name"] for p in meta]})
        name = f"ring_{fid}"
        np.savez_compressed(work / f"{name}.npz", **arr)
        m.write_json(work / f"{name}.json", {"parts": meta, "jobs": jobs, "frames": frames, "variants": variants})
        names.append(name)
    # 218 / 219 / 220 / 221 on the north apron (+Z side, x = 0), facing the ring (yaw 180), every sample.
    arr = dict(arrays)
    jobs = []
    for k, c in enumerate(clips218):
        fid = c["file"]
        frames = list(range(m.samples(fid)))
        key = f"b{k}"
        arr[key] = body_frames(model, fid, frames, (0.0, m.MAT_Y, m.APRON_RADIAL), 180.0)
        jobs.append({"id": f"{c['slot']}:{fid}", "bodies": [body_meta | {"verts": key}],
                     "parts": [p["name"] for p in meta if p["kind"].startswith("rope") or p["kind"] == "apron"]})
    np.savez_compressed(work / "ring_apron.npz", **arr)
    m.write_json(work / "ring_apron.json", {"parts": meta, "jobs": jobs})
    names.append("ring_apron")
    return names


def contact_jobs(work: Path, engine: dict, s217: dict, s270: dict) -> list[str]:
    """Engine snapshots at the first connecting update: mesh gap between the attacker and the target (Blender)."""
    pairs, arrays = [], {}
    A, R = m.ACTOR_M, m.RECEIVER_M
    arrays["tris_a"], arrays["tris_r"] = wp.tris(A), wp.tris(R)
    arrays["vj_a"], arrays["tj_a"] = wp.vert_joint(A), wp.tri_joint(A)

    def add(pid, a_snap, t_snap, points):
        va, ra = wp.engine_body(A, a_snap)
        vt, rr = wp.engine_body(R, t_snap)
        k = len(pairs)
        arrays[f"a{k}"], arrays[f"t{k}"] = va.astype(np.float32), vt.astype(np.float32)
        pairs.append({"id": pid, "a": f"a{k}", "t": f"t{k}", "points": points, "resid_cm": [r(ra, 2), r(rr, 2)]})

    clip_of = {mid: c for c in s217["clips"] for mid in c["masters"]}
    for mid, c in clip_of.items():
        entry = "standing" if c["entry"]["stance_12519"]["rigid_cm"] < c["entry"]["kneel_rise_f0"]["rigid_cm"] else "kneel"
        runs = [x for x in engine["runs217"] if x["master"] == mid and x["entry"] == entry and x["facing"] == "toward"
                and x["hit"] and x["contact"] and not x["errors"]]
        if not runs:
            continue
        eff = lambda x: x["target_pre"]["pel"][2] - x["start"]["p"][2]  # noqa: E731
        runs.sort(key=eff)
        for tag, run in (("mid", runs[len(runs) // 2]), ("edge", runs[-1])):
            add(f"217:{mid}:{entry}:{tag}:{r(eff(run), 0)}", run["contact"]["actor"], run["contact"]["target"],
                c["strike_points"])
    for run in engine["runsApron"]:
        if run["slot"] == 218 and run["facing"] == "toward" and not run["guard"] and run["lateral"] == 0 and run["hit"] \
                and run["depth"] in (160, 195):
            add(f"218:{run['master']}:{run['depth']}", run["contact"]["actor"], run["contact"]["target"],
                [int(x) for x in m.strike_points(m.masters_by_record_inv(run["master"]))])
    for run in engine["runs270"]:
        if run["side"] == 0 and run["lie"] == "across" and run["along"] in (150, 250) and run["hit"]:
            fid = next(c["file"] for c in s270 if run["master"] in c["masters"])
            pts = next(c["dive_strike_points"] for c in s270 if c["file"] == fid)
            add(f"270:{run['master']}:{run['along']}", run["hit_at"]["actor"], run["hit_at"]["target"], pts)
    np.savez_compressed(work / "contact.npz", **arrays)
    m.write_json(work / "contact.json", {"pairs": pairs})
    return ["contact"]


def master_record(mid: int) -> int:
    return int(ct.masters()[mid]["damage_record"])


m.masters_by_record_inv = master_record


def main() -> None:
    work = Path(sys.argv[1])
    facts = m.read_json(work / "facts.json")
    engine = json.loads((work / "engine.json").read_text())
    s217 = m217(facts, engine)
    s218 = m218(facts, engine)
    s225 = m225(facts)
    c270 = m270_clips(facts, engine)
    e270 = m270_engine(facts, engine, c270)
    rings = ring_jobs(work, c270, s218["clips"])
    contacts = contact_jobs(work, engine, s217, c270)
    (work / "blender_jobs.txt").write_text("\n".join([f"ring {n}" for n in rings] + [f"contact {n}" for n in contacts]) + "\n")
    m.write_json(work / "measure.json", {"217": s217, "218": s218, "225": s225, "270": {"clips": c270, "engine": e270}})
    print(f"measure: 270 replica {e270['replica']['matched']}/{e270['replica']['runs']}; jobs {len(rings)} ring + contact")


if __name__ == "__main__":
    main()
