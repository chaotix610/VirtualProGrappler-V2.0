"""Placement priors, BVH scan specs, continuity-derived continuation placements, seams and clearance.

    python3 -I -B measure.py prefit <work_dir>   # enum.json -> scan_spec.{npz,json}
    python3 -I -B measure.py final  <work_dir>   # + scan.json, engine_probe.json -> stage1.json, cont_spec.{npz,json}
    python3 -I -B measure.py finish <work_dir>   # + cont_scan.json -> measure.json

Method (docs/animations/ground-grapples-packet.md §4):

1. Approach classes. Every opener starts from the same two poses (actor = the end of the 12168 kneel, receiver =
   the lying/sitting loop it was in), so the start transform is a property of the approach class (posture x
   head/feet). Yaw follows the receiver's body axis (the actor faces along the body from the approached end).
   Package G's visually reviewed `likely` placements fix the class distance where one exists; the reviewed pins and
   rollovers that start from the same kneel corroborate it.
2. BVH windows. For every opener and reversal, blender_tool.py scans the receiver along the class axis (yaw prior
   and +-10 deg, lateral -0.2..0.2 m, distance prior -0.5..+0.5 m, 10 samples) and counts BVH overlap triangle pairs
   (core = torso/head through torso/head; limb = all other contacts). The window is the set of on-axis distances
   whose contact fraction (samples with any overlap) is >= 80 % of the scan maximum and whose core overlap is within
   10 pairs of the minimum over those contact-feasible distances. The class prior is kept when it lies in the window, otherwise the nearest window
   distance is taken. Classes without a reviewed prior use the median of their moves' window centres.
3. Continuations. Continuation clips are authored in their opener's origin. With the GG-D2 re-base (the
   continuation actor's frame-0 pelvis placed on the opener actor's last drawn pelvis), the receiver placement that
   makes the receiver continuous is a closed-form rigid fit of the continuation receiver's frame 0 onto the
   opener receiver's last drawn pose. The current engine (no re-base) is modelled too, and validated against the
   engine probe (engine_probe.test.ts).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import gg_common as g  # noqa: E402

N_SAMPLES = 10
ROPE_M = 2.30
CORE_ALLOW = 10.0
CONTACT_RATIO = 0.8
SEVERE_OPENER = 25.0
SEVERE_CONT = 60.0

# Approach classes: yaw prior from the body axis; distance prior from Package G likely reviews.
CLASSES = {
    ("head", "face_up"): {"yaw": 0.0, "tz": 1.00, "ground_verified": "Head Pound 15910 [0,0,1.00]/0",
                          "corroboration": ["pin approach 1 12257 [0,0,0.96]/0", "rollover approach 1 12367 [0,0,1.15]/0"]},
    ("head", "face_down"): {"yaw": 180.0, "tz": 1.10, "ground_verified": "Sitting Reverse Armbar 15976 [0,0,1.10]/180",
                            "corroboration": ["rollover approach 1 12359 [0,0,1.15]/180"]},
    ("feet", "face_up"): {"yaw": 180.0, "tz": 1.40, "ground_verified": "Groin Knee Drop 16423 [0,0,1.40]/180",
                          "corroboration": ["pin approach 3 12277 [0,0,1.42]/180", "rollover approach 3 12371 [0,0,1.15]/180"]},
    ("feet", "face_down"): {"yaw": 0.0, "tz": 1.15, "ground_verified": None,
                            "corroboration": ["rollover approach 3 12363 [0,0,1.15]/0"]},
    ("head", "all_fours"): {"yaw": 180.0, "tz": 1.10, "ground_verified": "Mahistrol Cradle 16134 [0,0,1.10]/180",
                            "corroboration": []},
    ("feet", "all_fours"): {"yaw": 0.0, "tz": None, "ground_verified": None, "corroboration": []},
    ("head", "sitting"): {"yaw": 0.0, "tz": None, "ground_verified": None, "corroboration": []},
    ("feet", "sitting"): {"yaw": 180.0, "tz": None, "ground_verified": None, "corroboration": []},
}
CALIBRATION = [  # actor, receiver, yaw, tz, label (Package G likely placements starting from the same kneel)
    (15909, 15910, 0.0, 1.00, "Head Pound"), (15975, 15976, 180.0, 1.10, "Sitting Reverse Armbar"),
    (16422, 16423, 180.0, 1.40, "Groin Knee Drop"), (16133, 16134, 180.0, 1.10, "Mahistrol Cradle (246)"),
    (12256, 12257, 0.0, 0.96, "pin approach 1 entry"), (12276, 12277, 180.0, 1.42, "pin approach 3 entry"),
    (12358, 12359, 180.0, 1.15, "rollover face-down approach 1"), (12362, 12363, 0.0, 1.15, "rollover face-down approach 3"),
    (12366, 12367, 0.0, 1.15, "rollover face-up approach 1"), (12370, 12371, 180.0, 1.15, "rollover face-up approach 3"),
]


def played(fid: int) -> int:
    """Last drawn sample: the move completes when length - frame < 2 (PairedMoves.update), clamped to the GLB."""
    t = g.timing_summary(fid)
    n = g.clip(fid)["samples"] - 1
    return max(0, min((t["length_half_frames"] if t else n) - 1, n))


def samples(a: int, b: int) -> list[int]:
    n = min(played(a), played(b))
    return sorted({int(round(v)) for v in np.linspace(0, n, N_SAMPLES)})


def invert(yaw: float, t) -> tuple[float, list[float]]:
    """Placement of the opener's actor in its receiver's frame (the reversal's view of the same start)."""
    tt = -g.rot_y(np.asarray(t, float), -yaw)
    return g.wrap(-yaw), [float(tt[0]), 0.0, float(tt[2])]


def rigid(src, dst) -> tuple[float, np.ndarray, float]:
    """Best yaw + horizontal translation with place(src, t, yaw) ~ dst; (yaw, t, mean joint residual cm)."""
    S, D = np.asarray(src, float), np.asarray(dst, float)
    cs, cd = S.mean(0), D.mean(0)
    s, d = S - cs, D - cd
    num = float((d[:, 0] * s[:, 2] - d[:, 2] * s[:, 0]).sum())
    den = float((d[:, 0] * s[:, 0] + d[:, 2] * s[:, 2]).sum())
    yaw = math.degrees(math.atan2(num, den))
    t = cd - g.rot_y(cs, yaw)
    t[1] = 0.0
    return yaw, t, g.world_dist(g.place(S, t, yaw), D)


def max_step(a, b) -> float:
    return float(np.linalg.norm(np.asarray(a) - np.asarray(b), axis=-1).max() * 100)


def opener_items(enum: dict) -> list[dict]:
    items = []
    for m in enum["moves"]:
        if not m["playable_wrestlers"]:
            continue
        cls = (m["approach"]["end"], m["approach"]["posture"])
        items.append({"key": f"m{m['master']}", "master": m["master"], "name": m["name"], "slots": m["slots"],
                      "family": m["family"], "class": cls, "actor": m["actor"]["file"],
                      "receiver": m["receiver"]["file"], "reversal": m["family"] == "reversal",
                      "reviewed": m["reviewed_opener"], "kind": m["ending"]["kind"],
                      "continuation": m["continuation"]})
    return items


def candidates_for(yaw0: float, tz0: float | None) -> list[list[float]]:
    if tz0 is None:
        tzs = np.round(np.arange(0.20, 1.901, 0.05), 3)
    else:
        tzs = np.round(np.arange(tz0 - 0.5, tz0 + 0.501, 0.05), 3)
    out = [[yaw0, float(tx), float(tz)] for tx in (-0.2, -0.1, 0.0, 0.1, 0.2) for tz in tzs]
    out += [[yaw0 + dy, 0.0, float(tz)] for dy in (-10.0, 10.0) for tz in tzs]
    return out


def to_spec(yaw, tx, tz, reversal):
    """Opener-equivalent candidate -> the placement the pair actually uses."""
    if not reversal:
        return [yaw, tx, tz]
    y, t = invert(yaw, [tx, 0.0, tz])
    return [y, t[0], t[2]]


def add_pair(arr: dict, key: str, a: int, b: int, S: list[int]) -> None:
    arr[key + "_A"] = np.stack([g.mesh(a, s) for s in S]).astype(np.float32)
    arr[key + "_B"] = np.stack([g.mesh(b, s) for s in S]).astype(np.float32)
    arr[key + "_ta"], arr[key + "_tb"] = g.tris(a), g.tris(b)
    arr[key + "_ja"], arr[key + "_jb"] = g.tri_joint(a), g.tri_joint(b)


def continuation_model(a, r, ca, cr, yaw_o, t_o) -> dict:
    """Opener end -> continuation frame 0 under the current engine and under the GG-D2 re-base."""
    La, Lr = played(a), played(r)
    ta, tr = g.timing_summary(a), g.timing_summary(r)
    turn_a = ta["end_turn_deg"]
    A_end = g.P(a, La)
    B_end = g.place(g.P(r, Lr), t_o, yaw_o)
    A0c, B0c = g.P(ca, 0), g.P(cr, 0)
    # Current engine: body position = origin + horizontal root travel, yaw += end turn, clip drawn at the body.
    dpel = A_end[0] - g.P(a, 0)[0]
    dpel[1] = 0.0
    A_cur = g.place(A0c, dpel, turn_a)
    # GG-D2 re-base: continuation frame-0 pelvis lands on the opener's last drawn pelvis.
    first = g.rot_y(A0c[0], turn_a)
    d = np.array([A_end[0][0] - first[0], 0.0, A_end[0][2] - first[2]])
    A_reb = g.place(A0c, d, turn_a)
    # Receiver placement (relative to the actor body at d, yaw turn_a) that continues the receiver.
    target = g.rot_y(B_end - d, -turn_a)
    yaw_c, t_c, res = rigid(B0c, target)
    yaw_c = g.wrap(yaw_c)
    B_reb = g.place(g.place(B0c, t_c, yaw_c), d, turn_a)
    # Current engine with the receiver placed relative to the jumped actor using the same placement.
    B_cur_same = g.place(g.place(B0c, t_c, yaw_c), dpel, turn_a)
    # Reusing the opener placement instead of the derived one (re-based actor).
    B_reb_opener = g.place(g.place(B0c, t_o, yaw_o), d, turn_a)
    return {
        "opener_last_samples": [La, Lr], "opener_actor_end_turn_deg": turn_a,
        "opener_receiver_end_turn_deg": tr["end_turn_deg"],
        "authored_actor_seam_cm": g.world_dist(A_end, A0c), "actor_root_travel_m": [dpel[0], dpel[2]],
        "current_engine": {"actor_mean_cm": g.world_dist(A_end, A_cur), "actor_max_step_cm": max_step(A_end, A_cur),
                           "receiver_mean_cm": g.world_dist(B_end, B_cur_same), "receiver_max_step_cm": max_step(B_end, B_cur_same)},
        "rebased": {"rebase_offset_m": [d[0], d[2]], "actor_mean_cm": g.world_dist(A_end, A_reb),
                    "actor_max_step_cm": max_step(A_end, A_reb), "receiver_mean_cm": g.world_dist(B_end, B_reb),
                    "receiver_max_step_cm": max_step(B_end, B_reb),
                    "receiver_mean_cm_if_opener_placement_reused": g.world_dist(B_end, B_reb_opener)},
        "derived_placement": {"translation_m": [float(t_c[0]), 0.0, float(t_c[2])], "yaw_degrees": yaw_c,
                              "rigid_residual_cm": res},
    }


def prefit(work: Path) -> None:
    enum = g.read_json(work / "enum.json")
    arr, pairs = {}, []
    for it in opener_items(enum):
        cls = CLASSES[it["class"]]
        S = samples(it["actor"], it["receiver"])
        add_pair(arr, it["key"], it["actor"], it["receiver"], S)
        cands = [to_spec(y, x, z, it["reversal"]) for y, x, z in candidates_for(cls["yaw"], cls["tz"])]
        pairs.append({"key": it["key"], "samples": S, "candidates": cands})
    for a, b, yaw, tz, label in CALIBRATION:
        key = f"cal{b}"
        S = samples(a, b)
        add_pair(arr, key, a, b, S)
        pairs.append({"key": key, "samples": S, "candidates": candidates_for(yaw, tz)})
    np.savez_compressed(work / "scan_spec.npz", **arr)
    (work / "scan_spec.json").write_text(json.dumps({"pairs": pairs}))
    print(f"prefit: {len(pairs)} pairs, {sum(len(p['candidates']) for p in pairs)} candidates")


def profile(rows, yaw0, reversal):
    """On-axis (tx = 0, yaw prior) metrics by opener-equivalent distance."""
    out = {}
    for yaw, tx, tz, per in rows:
        if reversal:
            y, t = invert(yaw, [tx, 0.0, tz])
            yaw, tx, tz = y, t[0], t[2]
        if abs(g.wrap(yaw - yaw0)) > 1e-6 or abs(tx) > 1e-6:
            continue
        per = np.asarray(per, float)
        out[round(tz, 3)] = {"core": float(per[:, 0].mean()), "limb": float(per[:, 1].mean()),
                             "contact": float((per.sum(1) > 0).mean())}
    return dict(sorted(out.items()))


def at_head_ok(actor_p0, receiver_p0_placed, want_head: bool) -> bool:
    """Mat.resolveAtHead at the move's first sample: actor pelvis nearer the receiver's head (or feet)."""
    pel = actor_p0[g.PELVIS]
    head = receiver_p0_placed[g.HEAD]
    feet = 0.5 * (receiver_p0_placed[g.LF] + receiver_p0_placed[g.RF])
    dh = math.hypot(pel[0] - head[0], pel[2] - head[2])
    df = math.hypot(pel[0] - feet[0], pel[2] - feet[2])
    return (dh < df) == want_head


def contact_core_min(prof: dict) -> float:
    """Lowest core overlap among the contact-feasible distances (contact >= CONTACT_RATIO x the scan maximum)."""
    cmax = max(v["contact"] for v in prof.values())
    return min(v["core"] for v in prof.values() if v["contact"] >= CONTACT_RATIO * cmax - 1e-9)


def window(prof: dict) -> list[float]:
    cmax = max(v["contact"] for v in prof.values())
    cmin = contact_core_min(prof)
    return [tz for tz, v in prof.items() if v["contact"] >= CONTACT_RATIO * cmax - 1e-9 and v["core"] <= cmin + CORE_ALLOW]


def centre_of_largest_run(win: list[float]) -> float | None:
    if not win:
        return None
    runs, cur = [], [win[0]]
    for z in win[1:]:
        if abs(z - cur[-1] - 0.05) < 1e-6:
            cur.append(z)
        else:
            runs.append(cur)
            cur = [z]
    runs.append(cur)
    best = max(runs, key=lambda r: (len(r), -r[0]))
    return round(round((best[0] + best[-1]) / 2 / 0.05) * 0.05, 3)


def nearest(win: list[float], tz: float) -> float:
    return min(win, key=lambda z: (abs(z - tz), z))


def metrics_at(rows, yaw, tx, tz, reversal):
    want = to_spec(yaw, tx, tz, reversal)
    for y, x, z, per in rows:
        if abs(g.wrap(y - want[0])) < 1e-3 and abs(x - want[1]) < 1e-3 and abs(z - want[2]) < 1e-3:
            per = np.asarray(per, float)
            return {"core": float(per[:, 0].mean()), "limb": float(per[:, 1].mean()),
                    "contact": float((per.sum(1) > 0).mean()), "per_sample": per.astype(int).tolist()}
    return None


def footprint(fids_and_places, receiver_root) -> dict:
    """Max horizontal distance (m) of any vertex of the listed bodies from the anchored receiver root."""
    rr = np.asarray(receiver_root, float)
    R = 0.0
    for fid, yaw, t in fids_and_places:
        c = g.clip(fid)
        for s in range(0, c["samples"], 2):
            V = g.place(g.mesh(fid, s)[::3], t, yaw)
            d = np.hypot(V[:, 0] - rr[0], V[:, 2] - rr[2]).max()
            R = max(R, float(d))
    inner = max(0.0, 2 * ROPE_M - 2 * R)
    return {"radius_m": R, "anchor_max_offset_from_centre_m": ROPE_M - R,
            "rope_clear_area_fraction": (inner / (2 * ROPE_M)) ** 2}


def final(work: Path) -> None:
    enum = g.read_json(work / "enum.json")
    scan = {p["key"]: p for p in g.read_json(work / "scan.json")["pairs"]}
    items = opener_items(enum)

    # Calibration: the window rule on Package G likely placements.
    calibration = []
    for a, b, yaw, tz, label in CALIBRATION:
        prof = profile(scan[f"cal{b}"]["rows"], yaw, False)
        win = window(prof)
        calibration.append({"label": label, "actor": a, "receiver": b, "verified": [yaw, tz],
                            "window_m": [min(win), max(win)] if win else None, "verified_in_window": any(abs(z - tz) < 0.026 for z in win),
                            "at_verified": prof.get(round(tz, 3)) or prof[min(prof, key=lambda z: abs(z - tz))]})

    # Per-move windows, class consensus for classes without a reviewed distance.
    for it in items:
        cls = CLASSES[it["class"]]
        it["profile"] = profile(scan[it["key"]]["rows"], cls["yaw"], it["reversal"])
        it["window"] = window(it["profile"])
        it["preferred"] = centre_of_largest_run(it["window"])
    class_prior = {}
    for cls, spec in CLASSES.items():
        if spec["tz"] is not None:
            class_prior[cls] = {"tz": spec["tz"], "source": "Package G review"}
            continue
        prefs = sorted(it["preferred"] for it in items if it["class"] == cls and not it["reversal"] and it["preferred"] is not None)
        if prefs:
            med = prefs[len(prefs) // 2] if len(prefs) % 2 else 0.5 * (prefs[len(prefs) // 2 - 1] + prefs[len(prefs) // 2])
            class_prior[cls] = {"tz": round(round(med / 0.05) * 0.05, 3), "source": f"median window centre of {len(prefs)} openers"}
        else:
            class_prior[cls] = {"tz": None, "source": "none"}

    moves = []
    for it in items:
        cls = CLASSES[it["class"]]
        yaw0 = cls["yaw"]
        prior = class_prior[it["class"]]["tz"]
        rows = scan[it["key"]]["rows"]
        win = it["window"]
        flags = []
        if prior is None or not win:
            chosen = it["preferred"] if it["preferred"] is not None else (prior or 1.0)
            in_win = False
        elif any(abs(z - prior) < 1e-6 for z in win):
            chosen, in_win = prior, True
        else:
            chosen, in_win = nearest(win, prior), False
        if not win:
            flags.append("no on-axis BVH window")
        at = metrics_at(rows, yaw0, 0.0, chosen, it["reversal"])
        prior_m = metrics_at(rows, yaw0, 0.0, prior, it["reversal"]) if prior is not None else None
        cmin = contact_core_min(it["profile"])
        severe = at["core"] > SEVERE_OPENER and cmin > SEVERE_OPENER
        if severe:
            flags.append(f"unavoidable core overlap ({at['core']:.0f} pairs mean; minimum {cmin:.0f} over the "
                         f"contact-feasible distances)")
        yaw, t = (yaw0, [0.0, 0.0, chosen])
        if it["reversal"]:
            yaw, t = invert(yaw0, [0.0, 0.0, chosen])
        verified_class = cls["ground_verified"] is not None
        status = "likely" if (verified_class and in_win and not severe) else "hypothesis"
        if it["reviewed"]:
            status = "likely"
        # Seams for the opener start.
        post = g.POSTURE_FILES[it["class"][1]]
        if it["reversal"]:
            lying, kneel = it["actor"], it["receiver"]
        else:
            lying, kneel = it["receiver"], it["actor"]
        anchored_seam = {"mean_cm": g.world_dist(g.P(post, 0), g.P(lying, 0)), "max_step_cm": max_step(g.P(post, 0), g.P(lying, 0))}
        kneel_pose = {"pose_cm": g.pose_dist(g.P(g.KNEEL_FILE, -1), g.P(kneel, 0)),
                      "pose_after_yaw_cm": g.yaw_fit(g.P(g.KNEEL_FILE, -1), g.P(kneel, 0))[0]}
        A0 = g.P(it["actor"], 0)
        B0 = g.place(g.P(it["receiver"], 0), t, yaw)
        pel = math.hypot(A0[0][0] - B0[0][0], A0[0][2] - B0[0][2])
        if it["reversal"]:
            head_ok = at_head_ok(B0, A0, it["class"][0] == "head")
        else:
            head_ok = at_head_ok(A0, B0, it["class"][0] == "head")
        entry = {"anchor": "actor (the lying defender) stays; the kneeling attacker is moved" if it["reversal"]
                 else "receiver stays; the kneeling actor is moved (Mat.alignPair anchorReceiver)",
                 "anchored_posture_file": post, "anchored_seam": anchored_seam, "kneel_pose_seam": kneel_pose,
                 "start_pelvis_distance_cm": pel * 100, "within_ground_range_100cm": pel * 100 < 100,
                 "at_head_rule_consistent": head_ok}
        # End poses.
        ta, tr = g.timing_summary(it["actor"]), g.timing_summary(it["receiver"])
        end = {"actor_end_code": ta["end_code"], "receiver_end_code": tr["end_code"],
               "actor_end_turn_deg": ta["end_turn_deg"], "receiver_end_turn_deg": tr["end_turn_deg"],
               "actor_last_vs_stance_pose_cm": g.yaw_fit(g.P(g.STANCE_FILE, 0), g.P(it["actor"], played(it["actor"])))[0]}
        rec_end = g.P(it["receiver"], played(it["receiver"]))
        end["receiver_last_best_lying_match"] = min(
            ({"posture": k, "pose_after_yaw_cm": g.yaw_fit(g.P(f, 0), rec_end)[0]} for k, f in g.POSTURE_FILES.items()),
            key=lambda v: v["pose_after_yaw_cm"])
        # Clearance: the anchored body's root is the anchor (receiver for openers, actor for reversals).
        if it["reversal"]:
            fp = footprint([(it["actor"], 0.0, [0, 0, 0]), (it["receiver"], yaw, t)], [0, 0, 0])
        else:
            parts = [(it["actor"], 0.0, [0, 0, 0]), (it["receiver"], yaw, t)]
            fp = footprint(parts, t)
        if fp["radius_m"] >= ROPE_M:
            flags.append(f"footprint radius {fp['radius_m']:.2f} m >= rope half-width {ROPE_M:.2f} m: crosses a rope "
                         "line from any anchor position")
        move = {"key": it["key"], "master": it["master"], "name": it["name"], "slots": it["slots"],
                "family": it["family"], "kind": it["kind"], "class": list(it["class"]), "actor": it["actor"],
                "receiver": it["receiver"], "reviewed_package_g": it["reviewed"],
                "class_prior_tz": prior, "window_tz": [min(win), max(win)] if win else None, "window": win,
                "prior_in_window": in_win, "chosen_tz": chosen,
                "placement": {"translation_m": [round(t[0], 2), 0.0, round(t[2], 2)], "yaw_degrees": round(g.wrap(yaw), 1)},
                "status": status, "flags": flags, "bvh_at_placement": at, "bvh_at_prior": prior_m,
                "bvh_contact_feasible_core_min": cmin, "profile": it["profile"], "entry": entry, "end": end, "clearance": fp,
                "continuation": None}
        if it["continuation"]:
            c = it["continuation"]
            ca, cr = c["actor"]["file"], c["receiver"]["file"]
            cm = continuation_model(it["actor"], it["receiver"], ca, cr, yaw, t)
            dp = cm["derived_placement"]
            ty = round(dp["yaw_degrees"], 1)
            tt = [round(dp["translation_m"][0], 2), 0.0, round(dp["translation_m"][2], 2)]
            ct = g.timing_summary(ca)
            cfp = footprint([(it["actor"], 0.0, [0, 0, 0]), (it["receiver"], yaw, t),
                             (ca, cm["opener_actor_end_turn_deg"], [cm["rebased"]["rebase_offset_m"][0], 0, cm["rebased"]["rebase_offset_m"][1]]),
                             (cr, g.wrap(cm["opener_actor_end_turn_deg"] + ty),
                              list(g.rot_y(np.asarray(tt, float), cm["opener_actor_end_turn_deg"]) +
                                   np.array([cm["rebased"]["rebase_offset_m"][0], 0, cm["rebased"]["rebase_offset_m"][1]])))], t)
            cstatus = "likely" if (status == "likely" and dp["rigid_residual_cm"] <= 5.0) else "hypothesis"
            if c["reviewed"]:
                cstatus = "likely"
            move["continuation"] = {"master": c["master"], "slot": c["slot"], "actor": ca, "receiver": cr,
                                    "reviewed_package_g": c["reviewed"], "model": cm,
                                    "placement": {"translation_m": tt, "yaw_degrees": ty}, "status": cstatus,
                                    "loop_end_turn_deg": [ct["end_turn_deg"], g.timing_summary(cr)["end_turn_deg"]],
                                    "loop_closure_cm": [g.world_dist(g.P(ca, 0), g.P(ca, played(ca) + 1)),
                                                        g.world_dist(g.P(cr, 0), g.P(cr, played(cr) + 1))],
                                    "clearance": cfp,
                                    "catalog_placement": c["receiver"]["placement"]}
        moves.append(move)

    # Engine probe vs the Python model (reviewed holds and pins, current engine).
    probe = g.read_json(work / "engine_probe.json")
    pv = []
    for case in probe["cases"]:
        frames = case["frames"]
        steps = []
        for i in range(1, len(frames)):
            before = tuple((w["state"], w["file"]) for w in frames[i - 1])
            after = tuple((w["state"], w["file"]) for w in frames[i])
            if before != after:
                st = [max_step(np.asarray(frames[i - 1][k]["joints"]) / 100, np.asarray(frames[i][k]["joints"]) / 100)
                      for k in range(2)]
                steps.append({"update": i, "from": [list(x) for x in before], "to": [list(x) for x in after],
                              "max_joint_step_cm": st})
        model = None
        mv = next((m for m in moves if m["slots"] and case["slot"] in m["slots"] and m["reviewed_package_g"]
                   and m["actor"] in {f[0][1] for f in [[(w["state"], w["file"]) for w in fr] for fr in frames]}), None)
        if mv and mv["continuation"]:
            model = mv["continuation"]["model"]["current_engine"]
        pv.append({"slot": case["slot"], "owner": case["owner"], "yaw": case["yaw"], "handoff": case["handoff"],
                   "transitions": steps, "python_current_engine_model": model})

    # Continuation BVH audit spec: the loop pair in its own relative frame around the derived placement.
    arr, pairs = {}, []
    for m in moves:
        c = m["continuation"]
        if not c:
            continue
        key = f"c{c['master']}"
        S = sorted({int(round(v)) for v in np.linspace(0, min(played(c['actor']), played(c['receiver'])), N_SAMPLES)})
        add_pair(arr, key, c["actor"], c["receiver"], S)
        y0, (x0, _, z0) = c["placement"]["yaw_degrees"], c["placement"]["translation_m"]
        cands = [[y0, round(x0 + dx, 3), round(z0 + dz, 3)] for dx in (-0.1, -0.05, 0.0, 0.05, 0.1)
                 for dz in (-0.1, -0.05, 0.0, 0.05, 0.1)]
        cands.append([m["placement"]["yaw_degrees"], m["placement"]["translation_m"][0], m["placement"]["translation_m"][2]])
        cp = c["catalog_placement"]
        if cp and cp["status"] == "likely":
            cands.append([cp["yaw_degrees"], cp["translation_m"][0], cp["translation_m"][2]])
        pairs.append({"key": key, "samples": S, "candidates": cands})
    np.savez_compressed(work / "cont_spec.npz", **arr)
    (work / "cont_spec.json").write_text(json.dumps({"pairs": pairs}))

    g.write_json(work / "stage1.json", {"classes": {f"{k[0]}/{k[1]}": {**v, "prior": class_prior[k]} for k, v in CLASSES.items()},
                                         "calibration": calibration, "moves": moves, "probe": pv,
                                         "probe_certificates": probe["certificates"],
                                         "rule": {"core_allow_pairs": CORE_ALLOW, "contact_ratio": CONTACT_RATIO,
                                                  "severe_opener_core_pairs": SEVERE_OPENER,
                                                  "severe_continuation_core_pairs": SEVERE_CONT,
                                                  "samples_per_pair": N_SAMPLES}})
    n_l = sum(1 for m in moves if m["status"] == "likely")
    print(f"final: {len(moves)} openers ({n_l} likely), "
          f"{sum(1 for m in moves if m['continuation'])} continuations, calibration in-window "
          f"{sum(1 for c in calibration if c['verified_in_window'])}/{len(calibration)}")


def finish(work: Path) -> None:
    data = g.read_json(work / "stage1.json")
    scan = {p["key"]: p for p in g.read_json(work / "cont_scan.json")["pairs"]}
    for m in data["moves"]:
        c = m["continuation"]
        if not c:
            continue
        rows = scan[f"c{c['master']}"]["rows"]

        def at(yaw, x, z):
            for y_, x_, z_, per in rows:
                if abs(g.wrap(y_ - yaw)) < 1e-3 and abs(x_ - x) < 1e-3 and abs(z_ - z) < 1e-3:
                    per = np.asarray(per, float)
                    return {"core": float(per[:, 0].mean()), "limb": float(per[:, 1].mean()),
                            "contact": float((per.sum(1) > 0).mean())}
            return None
        p = c["placement"]
        c["bvh_at_placement"] = at(p["yaw_degrees"], p["translation_m"][0], p["translation_m"][2])
        c["bvh_at_opener_placement"] = at(m["placement"]["yaw_degrees"], m["placement"]["translation_m"][0],
                                          m["placement"]["translation_m"][2])
        cp = c["catalog_placement"]
        c["bvh_at_catalog_likely"] = at(cp["yaw_degrees"], cp["translation_m"][0], cp["translation_m"][2]) \
            if cp and cp["status"] == "likely" else None
        grid = []
        for y_, x_, z_, per in rows:
            per = np.asarray(per, float)
            grid.append(float(per[:, 0].mean()))
        c["bvh_local_core_min"] = min(grid)
        flags = []
        if c["bvh_at_placement"]["core"] > SEVERE_CONT and min(grid) > SEVERE_CONT:
            flags.append(f"unavoidable core overlap ({c['bvh_at_placement']['core']:.0f} pairs mean)")
            if not c["reviewed_package_g"]:
                c["status"] = "hypothesis"
        if c["bvh_at_placement"]["contact"] < 0.5:
            flags.append("loop contact in fewer than half the samples")
        c["flags"] = flags
    g.write_json(work / "measure.json", data)
    n = sum(1 for m in data["moves"] if m["continuation"])
    nl = sum(1 for m in data["moves"] if m["continuation"] and m["continuation"]["status"] == "likely")
    print(f"finish: {n} continuations ({nl} likely)")


if __name__ == "__main__":
    {"prefit": prefit, "final": final, "finish": finish}[sys.argv[1]](Path(sys.argv[2]))
