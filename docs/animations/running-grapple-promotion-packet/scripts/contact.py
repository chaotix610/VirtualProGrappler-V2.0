"""Connect ranges under the approved 50 cm RG-D4 bound, the CPU press envelope, and ending seams.

Imported by promote.py. Joint-level (clip skeleton) geometry, the same as the engine's grab and entry tests:

* grab test: frontLockup.ts grabContacts (either hand within BODY_RADIUS * 0.8 + reach / 2 of the target's pelvis,
  upper body or head, horizontal; pelvis gap <= 96 cm; target within 80 degrees of the runner's yaw); the running-
  grapple packet's measure.grab_contact, unchanged.
* entry test: standingCounters.ts standingPairEntry with horizontalLimit 50 (grapples.ts connectRunning): the -1A
  actor's sample-0 pelvis lands on the runner's drawn pelvis, the receiver goes to the placement, and its sample-0
  pelvis must be within 50 cm (horizontal) and 15 cm (vertical) of the target's pelvis.
* first contact decides: Grapples.advanceRunning stops testing once attempt.contacted is set, and connectRunning sets
  it before the preflight, so a grab whose entry fails is a miss even if a later window sample would have passed.
  The connect range below therefore takes, for a static target, the first window sample whose grab passes.

The target is stance 12519 sample 0 standing on the runner's heading line (x = 0 of the attempt frame), facing the
runner (front families) or away (back families), its pelvis D cm ahead of the runner's pelvis at the first window
sample t3. Body collision keeps D >= about 62 cm in play (running-grapple packet section 4), so "body contact" is
D = 62 .. 95 cm.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import numpy as np  # noqa: E402

c = g.c
sys.path.insert(0, str(g.OLD))
from measure import grab_contact  # noqa: E402

SNAP_H, SNAP_V = 0.50, 0.15
BODY_CONTACT = (62, 95)
COLLIDE_M = 0.62
PRESS_P = range(60, 341, 2)
PRESS_THETA = range(-30, 31, 2)


def target_pose(pelvis_xz, yaw: float) -> np.ndarray:
    """Stance 12519 sample 0 whose pelvis stands at pelvis_xz (horizontal), facing yaw."""
    stance = c.P(c.STANCE, 0)
    s0 = c.rot_y(stance[c.PELVIS] * np.array([1, 0, 1]), yaw)
    return c.place(stance, np.array([pelvis_xz[0], 0.0, pelvis_xz[1]]) - s0, yaw)


def entry(S_k: np.ndarray, actor: int, receiver: int, t, yaw: float, tgt: np.ndarray) -> tuple[bool, float, float]:
    """standingPairEntry for one runner pose S_k (attempt joints, already offset) and target pose."""
    A0, R0 = c.P(actor, 0), c.P(receiver, 0)
    root = np.array([S_k[0, 0] - A0[0, 0], 0.0, S_k[0, 2] - A0[0, 2]])
    placed = c.place(R0, root + np.asarray(t, float), yaw)[c.PELVIS]
    h = c.horiz(tgt[c.PELVIS] - placed)
    v = abs(float(tgt[c.PELVIS, 1] - placed[1]))
    return h <= SNAP_H and v <= SNAP_V, h, v


def connect_range(f: dict, t, yaw: float) -> dict:
    S = c.P(f["start"])
    k0, k1 = f["window"]
    win = [k for k in range(k0, k1 + 1)]
    tgt_yaw = 180.0 if f["side"] == "front" else 0.0
    grab_d, ok_d, snaps, first_fail = [], [], {}, []
    for d in range(0, 201):
        z0 = S[k0, c.PELVIS, 2] + d / 100.0
        tgt = target_pose((0.0, z0), tgt_yaw)
        for k in win:
            if grab_contact(S[k], tgt):
                grab_d.append(d)
                good, h, v = entry(S[k], f["actor"], f["receiver"], t, yaw, tgt)
                snaps[d] = [k, round(h * 100, 1), round(v * 100, 1)]
                if good:
                    ok_d.append(d)
                else:
                    first_fail.append(d)
                break
    body = [d for d in range(BODY_CONTACT[0], BODY_CONTACT[1] + 1)]
    grab_body = [d for d in body if d in set(grab_d)]
    ok_body = [d for d in body if d in set(ok_d)]
    return {"grab_d_cm": spans(grab_d), "connect_d_cm": spans(ok_d), "entry_fails_d_cm": spans(first_fail),
            "body_contact_grab_cm": spans(grab_body), "body_contact_connect_cm": spans(ok_body),
            "body_contact_clean": len(grab_body) > 0 and grab_body == ok_body,
            "body_contact_grab_share": round(len(grab_body) / len(body), 3),
            "snap_at_62_cm": snaps.get(62), "snap_at_80_cm": snaps.get(80), "snap_at_95_cm": snaps.get(95)}


def spans(values: list[int], step: int = 1) -> list[list[int]]:
    out: list[list[int]] = []
    for v in sorted(set(values)):
        if out and v == out[-1][1] + step:
            out[-1][1] = v
        else:
            out.append([v, v])
    return out


def press_envelope(f: dict, t, yaw: float) -> dict:
    """Static standing target at press distance P (pelvis gap, cm) and bearing error theta (deg) from the runner's
    heading when the attempt starts. The attempt clip carries the runner (root motion); body collision holds the
    pelvises COLLIDE_M apart (the push persists). Connect = the first window sample whose grab passes also passes the
    entry test."""
    S = c.P(f["start"])
    k0, k1 = f["window"]
    tgt_yaw = 180.0 if f["side"] == "front" else 0.0
    base = S[0, c.PELVIS][[0, 2]]
    grid = {}
    for th in PRESS_THETA:
        row = []
        for P in PRESS_P:
            tp = base + P / 100.0 * np.array([math.sin(math.radians(th)), math.cos(math.radians(th))])
            tgt = target_pose(tp, tgt_yaw)
            o = np.zeros(2)
            result = False
            for k in range(0, k1 + 1):
                p = S[k, c.PELVIS][[0, 2]] + o
                dv = p - tp
                dist = float(np.hypot(*dv))
                if dist < COLLIDE_M:
                    o = o + dv / max(dist, 1e-6) * (COLLIDE_M - dist)
                if k < k0:
                    continue
                Sk = S[k] + np.array([o[0], 0.0, o[1]])
                if grab_contact(Sk, tgt):
                    result = entry(Sk, f["actor"], f["receiver"], t, yaw, tgt)[0]
                    break
            row.append(bool(result))
        grid[th] = row
    by_theta = {str(th): spans([P for P, ok in zip(PRESS_P, grid[th]) if ok], 2) for th in PRESS_THETA}
    bands = {}
    for limit in (0, 4, 8, 12):
        ok = [P for i, P in enumerate(PRESS_P) if all(grid[th][i] for th in PRESS_THETA if abs(th) <= limit)]
        bands[str(limit)] = spans(ok, 2)
    return {"p_cm_by_theta": by_theta, "p_cm_all_theta_within": bands,
            "travel_to_window_cm": [round(float(np.hypot(*(S[k, c.PELVIS][[0, 2]] - base))) * 100, 1) for k in (k0, k1)]}


# ----------------------------------------------------------------------------- endings

def end_seam(fid: int, code: int, turn: float, target_file: int, models=g.MODELS) -> dict:
    """Last sample of fid against target_file sample 0 turned by the engine end turn, pelvises aligned: joint mean (cm)
    and, on each character mesh, mean / max vertex displacement (cm). Also the best-fit yaw distance."""
    E = c.P(fid, -1)
    T = c.P(target_file, 0)
    joint = c.joint_dist(c.rot_y(c.rel(T), turn), c.rel(E))
    fit, fit_yaw = c.yaw_fit(E, T)
    out = {"file": fid, "end_code": code, "engine_turn": turn, "next_file": target_file,
           "joint_cm_engine_turn": round(joint, 1), "joint_cm_best_yaw": round(fit, 1), "best_yaw": round(fit_yaw, 1),
           "pelvis_height_cm": [round(float(E[0, 1]) * 100, 1), round(float(T[0, 1]) * 100, 1)]}
    for name in models:
        ch = g.character(name)
        ve = ch.pose(fid, c.samples(fid) - 1)
        vt = ch.pose(target_file, 0)
        ve = ve - np.array([E[0, 0], 0.0, E[0, 2]])
        vt = c.rot_y(vt - np.array([T[0, 0], 0.0, T[0, 2]]), turn)
        ve[:, 1] -= E[0, 1]
        vt[:, 1] -= T[0, 1]
        d = np.linalg.norm(ve - vt, axis=1) * 100
        out[name] = {"vertex_mean_cm": round(float(d.mean()), 1), "vertex_max_cm": round(float(d.max()), 1)}
    return out
