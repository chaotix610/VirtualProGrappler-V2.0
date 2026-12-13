"""Identity survey for the back-hold Run option (states 127/128) among the unreviewed lock-up family clips.

    python3 -I docs/animations/back-hold-run-option-packet/scripts/survey.py <out_dir>

Pure Python + numpy; reads only the repository GLBs through the rig packet decoder (rig_tools.decode_clip) and
never writes a GLB. Conventions: metres, +Y up, clips face +Z, engine yaw = rotate() in geometry.ts.

For each candidate pair (actor file a, receiver a + 1) it reports:
* start fit: the actor's frame 0 against a hold actor (pelvis-relative mean joint distance and pelvis offset), and the
  receiver placement (x, z, yaw about +Y, in the actor frame) that best continues the hold receiver from its approved
  placement, with the residual;
* loop closure (last sample vs frame 0, pelvis-relative, both halves) and per-update pelvis root travel (forward = +Z
  of the clip, lateral = X), against MOVEMENT §3.5's 1.5 u/upd back-hold Run speed;
* pair spacing over the clip (actor-to-receiver pelvis distance min/max) and the receiver's heading relative to the
  actor at start and end (hip-normal bearing);
* end pose: pelvis-relative distance of each half's final sample to the hold's frame 0 (a return to 81/82, the
  static setter targets of state 127) and to the standing stance 11737, plus final pelvis heights.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "docs" / "characters" / "skinned-renderer-rig-packet" / "scripts"))
import rig_tools as rt  # noqa: E402

CANDIDATES = [11929, 11933, 11935, 11937, 11939, 11941, 11943, 11945, 11947, 11949]
HOLDS = {
    "back": {"actor": 11909, "receiver": 11910, "t": [0.0, 0.0, 0.47], "yaw": 0.0},
    "back_corner": {"actor": 11917, "receiver": 11918, "t": [0.0, 0.0, 0.38], "yaw": 0.0},
    "front": {"actor": 11905, "receiver": 11906, "t": [0.0, 0.0, 0.74], "yaw": 180.0},
}
STANCE = 11737
LH, RH, NECK, PELVIS = rt.J("left-upper-leg"), rt.J("right-upper-leg"), rt.J("neck"), 0


def rot_y(v, deg):
    h = math.radians(deg)
    c, s = math.cos(h), math.sin(h)
    v = np.asarray(v, float)
    return np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1)


_CLIPS: dict = {}


def clip(fid):
    if fid not in _CLIPS:
        _CLIPS[fid] = rt.decode_clip(rt.path_of(fid))
    return _CLIPS[fid]


def P(fid, f=None):
    c = clip(fid)["P"]
    return c if f is None else c[min(f, len(c) - 1)]


def rel(p):
    return p - p[PELVIS]


def pose_dist(a, b):
    """Mean joint distance (cm) after removing each pelvis position (posture + yaw, not location)."""
    return float(np.linalg.norm(rel(a) - rel(b), axis=1).mean() * 100)


def facing(p):
    """Bearing (deg, engine sign) of hips x spine, calibrated like tests/combat/animations.test.ts facing()."""
    hips = p[LH] - p[RH]
    spine = p[NECK] - p[PELVIS]
    n = np.array([hips[1] * spine[2] - hips[2] * spine[1], 0.0, hips[0] * spine[1] - hips[1] * spine[0]])
    return math.degrees(math.atan2(n[0], n[2]))


def wrap(d):
    return (d + 180.0) % 360.0 - 180.0


def place(p, t, yaw):
    return rot_y(p, yaw) + np.asarray(t, float)


def fit_receiver(cand_r0, target_r0):
    """Best (x, z, yaw) so place(cand_r0) matches target_r0 (world joints), by yaw scan + centroid alignment."""
    best = None
    for yaw in np.arange(-180.0, 180.0, 0.5):
        q = rot_y(cand_r0, yaw)
        d = (target_r0 - q).mean(0)
        d[1] = 0.0
        err = float(np.linalg.norm(q + d - target_r0, axis=1).mean() * 100)
        if best is None or err < best[0]:
            best = (err, float(yaw), d)
    err, yaw, d = best
    for yaw2 in np.arange(yaw - 0.5, yaw + 0.5, 0.02):
        q = rot_y(cand_r0, yaw2)
        d2 = (target_r0 - q).mean(0)
        d2[1] = 0.0
        e2 = float(np.linalg.norm(q + d2 - target_r0, axis=1).mean() * 100)
        if e2 < err:
            err, yaw, d = e2, float(yaw2), d2
    return {"t_m": [round(float(d[0]), 3), 0.0, round(float(d[2]), 3)], "yaw_deg": round(wrap(yaw), 2),
            "residual_cm": round(err, 2)}


def survey_pair(a):
    r = a + 1
    A, R = P(a), P(r)
    n = min(len(A), len(R))
    out = {"actor": a, "receiver": r, "paths": [clip(a)["path"], clip(r)["path"]],
           "samples": [len(A), len(R)], "time_ok": [clip(a)["time_ok"], clip(r)["time_ok"]]}
    # Start fits against each hold.
    fits = {}
    for name, h in HOLDS.items():
        ha0, hr0 = P(h["actor"], 0), place(P(h["receiver"], 0), h["t"], h["yaw"])
        rfit = fit_receiver(R[0], hr0)
        fits[name] = {
            "actor_pose_cm": round(pose_dist(A[0], ha0), 2),
            "actor_pelvis_offset_cm": round(float(np.linalg.norm((A[0, 0] - ha0[0])[[0, 2]]) * 100), 2),
            "receiver_fit": rfit,
            "receiver_pose_cm": round(pose_dist(R[0], P(h["receiver"], 0)), 2),
        }
    out["start_fit"] = fits
    # Loop closure and travel.
    for C, key, hold_key in ((A, "actor_half", "actor"), (R, "receiver_half", "receiver")):
        travel = C[-1, 0] - C[0, 0]
        steps = np.linalg.norm(np.diff(C[:, 0, :][:, [0, 2]], axis=0), axis=1) * 100
        out[key] = {
            "loop_closure_cm": round(pose_dist(C[-1], C[0]), 2),
            "loop_pelvis_xz_cm": round(float(np.linalg.norm(travel[[0, 2]]) * 100), 2),
            "travel_cm": [round(float(travel[0] * 100), 1), round(float(travel[1] * 100), 1), round(float(travel[2] * 100), 1)],
            "mean_step_cm_per_update": round(float(steps.mean()), 2),
            "max_step_cm": round(float(steps.max()), 2),
            "pelvis_y_cm": [round(float(C[0, 0, 1] * 100), 1), round(float(C[-1, 0, 1] * 100), 1)],
            "facing_deg": [round(facing(C[0]), 1), round(facing(C[-1]), 1)],
            "end_vs_hold_cm": {name: round(pose_dist(C[-1], P(h[hold_key], 0)), 2) for name, h in HOLDS.items()},
            "end_vs_stance_cm": round(pose_dist(C[-1], P(STANCE, 0)), 2),
        }
    gap = np.linalg.norm((A[:n, 0] - R[:n, 0])[:, [0, 2]], axis=1) * 100
    out["pair_spacing_cm"] = {"start": round(float(gap[0]), 1), "min": round(float(gap.min()), 1),
                              "max": round(float(gap.max()), 1), "end": round(float(gap[-1]), 1)}
    out["receiver_relative_facing_deg"] = [round(wrap(facing(R[0]) - facing(A[0])), 1),
                                           round(wrap(facing(R[n - 1]) - facing(A[n - 1])), 1)]
    return out


def main():
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = [survey_pair(a) for a in CANDIDATES]
    holds = {}
    for name, h in HOLDS.items():
        A, R = P(h["actor"]), place(P(h["receiver"]), h["t"], h["yaw"])
        holds[name] = {"files": [h["actor"], h["receiver"]], "placement": {"t_m": h["t"], "yaw_deg": h["yaw"]},
                       "pelvis_spacing_cm": round(float(np.linalg.norm((A[0, 0] - R[0, 0])[[0, 2]]) * 100), 1),
                       "actor_facing_deg": round(facing(A[0]), 1), "receiver_facing_deg": round(facing(R[0]), 1)}
    (out_dir / "survey.json").write_text(json.dumps({"holds": holds, "candidates": rows}, indent=1))
    print("pair         n    | back-hold start: A pose/off, R fit (x,z,yaw) resid | A loop/travel(x,y,z)/step | R loop/travel | gap s/min/max/end | R rel face s/e | end A:hold/stance R:hold/stance | A,R pelvis y end")
    for r in rows:
        bf, a, b = r["start_fit"]["back"], r["actor_half"], r["receiver_half"]
        rf = bf["receiver_fit"]
        g = r["pair_spacing_cm"]
        print(f"{r['actor']}/{r['receiver']} {r['samples'][0]:4d} | {bf['actor_pose_cm']:5.1f}/{bf['actor_pelvis_offset_cm']:4.1f} "
              f"({rf['t_m'][0]:+.2f},{rf['t_m'][2]:+.2f},{rf['yaw_deg']:+6.1f}) {rf['residual_cm']:5.1f} | "
              f"{a['loop_closure_cm']:5.1f}/{a['travel_cm']}/{a['mean_step_cm_per_update']:.2f} | "
              f"{b['loop_closure_cm']:5.1f}/{b['travel_cm']} | {g['start']:.0f}/{g['min']:.0f}/{g['max']:.0f}/{g['end']:.0f} | "
              f"{r['receiver_relative_facing_deg'][0]:+.0f}/{r['receiver_relative_facing_deg'][1]:+.0f} | "
              f"{a['end_vs_hold_cm']['back']:.1f}/{a['end_vs_stance_cm']:.1f} {b['end_vs_hold_cm']['back']:.1f}/{b['end_vs_stance_cm']:.1f} | "
              f"{a['pelvis_y_cm'][1]:.0f},{b['pelvis_y_cm'][1]:.0f}")
    print(json.dumps(holds))


if __name__ == "__main__":
    main()
