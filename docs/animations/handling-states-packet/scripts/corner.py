"""Corner handling states 58/59 and 60/61: candidate identity, exits and a pairing calibration (Python + numpy).

    python3 -I docs/animations/handling-states-packet/scripts/corner.py <work_dir>

Needs glb_index.json (glb_index.py). Candidates are the uncatalogued family 12061-12073: actor halves that start in
the 12519 stance and receiver halves that start in a stuck-in-the-corner pose (scan.py finds them among all GLBs).

describe() gives each clip's nearest rest pose at its first and last sample (yaw-free), its root travel, turn and
posture. end_vs_lockup compares each clip's last sample with the first sample of the three lock-up loops the runtime
plays (front 11905/11906, corner front 11913/11914, corner back 11917/11918; strikePreview.ts): states 58-61 all list
81/82 (lock-up) as their only setter targets in the state table.

Pairing: a facing sweep places the receiver at t = (0, 0, d) with its yaw set by its start code (code 7, back to the
post: 180; code 8, facing the post: 0) and picks the d with the most hand-contact samples whose bodies keep CORE_M
apart. It is calibrated first on four pairs with approved placements; none of the four approved distances falls in
its band (errors 9-18 cm), so its candidate placements are reported as UNVERIFIED and not used by the spec. The post
sits 56.6 cm (cornerRadii[1]) behind a code-7 receiver and in front of a code-8 receiver (locomotion.ts
enterPositionalStun); actor_post_clearance_cm is the actor's closest joint to it. Writes corner.json in work_dir.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hs_common as h  # noqa: E402

ACTORS = [12066, 12068, 12070, 12072]
RECEIVERS = [12061, 12065, 12067, 12069, 12071, 12073]
CONTROLS = [  # known pairs: (actor, receiver, approved translation m, yaw deg)
    {"name": "front lock-up", "actor": 11905, "receiver": 11906, "t": [0.0, 0.0, 0.74], "yaw": 180.0},
    {"name": "corner front lock-up", "actor": 11913, "receiver": 11914, "t": [0.0, 0.0, 0.70], "yaw": 180.0},
    {"name": "Rope Drop Clothesline lift", "actor": 13475, "receiver": 13476, "t": [0.0, 0.0, 0.63], "yaw": 180.0},
    {"name": "corner whip start kind 2", "actor": 11991, "receiver": 11992, "t": [0.0, 0.0, 0.70], "yaw": 180.0},
]
HANDS = [h.rt.J("left-hand"), h.rt.J("right-hand")]
FINGERS = [h.rt.J("left-fingers"), h.rt.J("right-fingers")]
CONTACT_M, CORE_M = 0.06, 0.15
POST_RADIUS_M = 0.566
STUCK = {7: 12056, 8: 12057}
REST = {"ready_12519": 12519, "stance_11737": 11737, "dazed_12556": 12556, "doubled_over_12562": 12562,
        "stuck_code7_12056": 12056, "stuck_code8_12057": 12057, "corner_lean_12148": 12148,
        "corner_back_hold_target_11918": 11918, "corner_front_hold_target_11914": 11914}
LOCKUP_STARTS = {"front_actor_11905": 11905, "front_target_11906": 11906, "corner_front_actor_11913": 11913,
                 "corner_front_target_11914": 11914, "corner_back_actor_11917": 11917,
                 "corner_back_target_11918": 11918}


def sweep(a, r, yaw):
    """Facing placement t = (0, 0, d), receiver yaw fixed. For each d (0.30-1.30 m) count the samples where an actor
    hand is within CONTACT_M of any receiver joint, rejecting any d where the two cores (pelvis to head) come closer
    than CORE_M. Returns the d with the most contact samples (ties: the smallest d)."""
    A, R = h.P(a), h.P(r)
    n = min(len(A), len(R))
    A, R = A[:n], R[:n]
    Rr = h.rot_y(R, yaw)
    hands = A[:, HANDS + FINGERS]
    core = [0, 1, 2, 3, 4]
    rows = []
    for d in np.arange(0.30, 1.301, 0.01):
        Rw = Rr + np.array([0.0, 0.0, d])
        hand_gap = np.linalg.norm(hands[:, :, None] - Rw[:, None], axis=-1).min(axis=(1, 2))
        core_gap = np.linalg.norm(A[:, core][:, :, None] - Rw[:, core][:, None], axis=-1).min()
        rows.append((float(d), int((hand_gap < CONTACT_M).sum()), float(core_gap)))
    ok = [r_ for r_ in rows if r_[2] >= CORE_M]
    if not ok:
        return {"pair": [a, r], "yaw_deg": yaw, "feasible": False,
                "max_core_gap_cm": h.r1(max(r_[2] for r_ in rows) * 100)}
    best = max(ok, key=lambda r_: (r_[1], -r_[0]))
    band = [r_[0] for r_ in ok if r_[1] >= best[1] - 1]
    Rw = Rr + np.array([0.0, 0.0, best[0]])
    return {"pair": [a, r], "samples": [int(len(h.P(a))), int(len(h.P(r)))], "yaw_deg": yaw, "feasible": True,
            "d_m": round(best[0], 2), "contact_samples": best[1], "contact_fraction": round(best[1] / n, 2),
            "d_band_m": [round(min(band), 2), round(max(band), 2)], "min_core_gap_cm": h.r1(best[2] * 100),
            "_Rw": Rw, "_A": A}


def corner_post(receiver_file, Rw0, code):
    """Post position (world xz, m) for a receiver placed at Rw0 (its frame-0 joints) in a stuck pose of `code`."""
    f = np.radians(h.facing(Rw0))
    forward = np.array([np.sin(f), 0.0, np.cos(f)])
    base = np.array([Rw0[0, 0], 0.0, Rw0[0, 2]])
    return base + forward * (POST_RADIUS_M if code == 8 else -POST_RADIUS_M)


def describe(fid):
    P = h.P(fid)
    d0 = {k: h.r1(h.pose_cm_yawfree(P[0], h.P(v)[0])) for k, v in REST.items()}
    d1 = {k: h.r1(h.pose_cm_yawfree(P[-1], h.P(v)[0])) for k, v in REST.items()}
    k0, k1 = min(d0, key=d0.get), min(d1, key=d1.get)
    fa0 = h.facing(P[0])
    dl = {k: h.r1(h.pose_cm_yawfree(P[-1], h.P(v)[0])) for k, v in LOCKUP_STARTS.items()}
    kl = min(dl, key=dl.get)
    return {"file": fid, "samples": int(len(P)), "start": [k0, d0[k0]], "end": [k1, d1[k1]],
            "end_vs_lockup": {"nearest": [kl, dl[kl]], "all_cm": dl},
            "root_travel_cm": h.vec(h.rot_y(P[-1, 0] - P[0, 0], -fa0)[[0, 2]]),
            "turn_deg": h.r1(h.wrap(h.facing(P[-1]) - fa0)), "end_posture": h.posture(P[-1]),
            "pelvis_y_m": [round(float(P[0, 0, 1]), 2), round(float(P[:, 0, 1].min()), 2), round(float(P[-1, 0, 1]), 2)]}


def main():
    work = Path(sys.argv[1])
    h.load_index(work)
    controls = []
    for c in CONTROLS:
        fit = sweep(c["actor"], c["receiver"], c["yaw"])
        fit.pop("_Rw", None), fit.pop("_A", None)
        controls.append({**c, "fit": fit, "d_error_cm": h.r1(abs(fit.get("d_m", 99) - c["t"][2]) * 100),
                         "approved_d_in_band": bool(fit.get("feasible") and fit["d_band_m"][0] - 0.005 <= c["t"][2]
                                                    <= fit["d_band_m"][1] + 0.005)})
    clips = {f: describe(f) for f in ACTORS + RECEIVERS}
    pairs = []
    for a in ACTORS:
        for r in RECEIVERS:
            code = 7 if clips[r]["start"][0] == "stuck_code7_12056" else 8
            for yaw, label in ((180.0 if code == 7 else 0.0, "code yaw"), (0.0 if code == 7 else 180.0, "opposite yaw")):
                fit = sweep(a, r, yaw)
                fit["yaw_rule"], fit["receiver_start_code"] = label, code
                fit["sequential"] = r == a + 1
                if fit.get("feasible"):
                    post = corner_post(r, fit["_Rw"][0], code)
                    A = fit["_A"]
                    fit["actor_post_clearance_cm"] = h.r1(np.linalg.norm(A[:, :, [0, 2]] - post[[0, 2]], axis=-1).min() * 100)
                fit.pop("_Rw", None), fit.pop("_A", None)
                pairs.append(fit)
    result = {"method": {"placement": "t = (0, 0, d), yaw by start code (7: 180, 8: 0)", "d_range_m": [0.30, 1.30],
                         "contact_m": CONTACT_M, "core_m": CORE_M, "post_radius_m": POST_RADIUS_M},
              "controls": controls, "clips": clips, "pairs": pairs}
    (work / "corner.json").write_text(json.dumps(result, indent=1))
    for c in controls:
        f = c["fit"]
        print(f"control {c['name']}: d {f.get('d_m')} band {f.get('d_band_m')} approved {c['t'][2]} "
              f"in band {c['approved_d_in_band']} contact {f.get('contact_fraction')}")
    for f, c in clips.items():
        print(f"clip {f}: start {c['start']} end {c['end']} nearest lock-up start {c['end_vs_lockup']['nearest']} "
              f"turn {c['turn_deg']}")
    for p in pairs:
        if p["yaw_rule"] == "code yaw":
            print(p["pair"], "seq" if p["sequential"] else "   ", p["receiver_start_code"], p.get("feasible"), p.get("d_m"),
                  p.get("d_band_m"), p.get("contact_fraction"), p.get("min_core_gap_cm"), p.get("actor_post_clearance_cm"))


if __name__ == "__main__":
    main()
