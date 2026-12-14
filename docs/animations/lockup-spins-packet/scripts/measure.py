"""Pose, placement, seam, turn, travel and clearance measurements for the lock-up spin candidates.

    python3 -I docs/animations/lockup-spins-packet/scripts/measure.py <out_dir>

For every pair in common.PAIRS (actor file a, receiver file a + 1):

* start / end fits: each half's frame 0 and final sample against every hold half (front, back, front corner, back
  corner; best loop frame) and the single poses (dazed 50, stance 48, standing 1), yaw-fitted and pelvis-relative;
* role mapping: the hold (and which file plays which hold role) that both halves start from and end in;
* placement: the receiver placement (t, yaw) implied by the start arrangement and by the end arrangement, each from
  rigid fits of the two halves onto the approved hold pair, plus the residual seam of each member;
* seams: frame-0 seam into the spin from the starting hold (at its best and worst loop frame) and the final-frame
  seam into the next hold, both pair-fitted (one rigid transform for the whole next hold) and actor-anchored (the
  new hold actor keeps his pose and the receiver is re-placed at the approved placement, as frontLockupPosition does);
* end turns (engine yaw): per half against the hold half or stance it ends in, and the facing rotation over the clip;
* travel: pelvis root travel per half and pair midpoint drift, pair spacing over the clip, closest joints;
* clearance: lowest skinned-mesh vertex above the floor per half, and the horizontal reach of both meshes beyond the
  starting hold's own footprint in 16 directions (how much farther toward a rope the spin reaches than the hold).
Writes measure.json.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import common as cm  # noqa: E402
from common import HOLDS, PAIRS, SINGLES, P, r  # noqa: E402

DIRS = np.radians(np.arange(0, 360, 22.5))


def hold_world(name: str, f_actor: int | None = None, f_receiver: int | None = None):
    h = HOLDS[name]
    A = P(h["actor"]) if f_actor is None else P(h["actor"], f_actor)
    R = cm.place(P(h["receiver"]) if f_receiver is None else P(h["receiver"], f_receiver), h["t"], h["yaw"])
    return A, R


# Start-only references: the grab-contact frames of the weak / strong attempts and the 108/109 grab-counter pair.
EXTRA = {"grab_weak_contact_11892": (11892, (13, 14)), "grab_strong_contact_11893": (11893, (20, 21)),
         "grab_countered_11859": 11859, "countering_grab_11858": 11858}


def ref_fits(pose, extra=False) -> list:
    rows = []
    for name, h in HOLDS.items():
        for role in ("actor", "receiver"):
            C = P(h[role])
            best = min((cm.yaw_fit(pose, C[k]) + (k,) for k in range(len(C))), key=lambda x: x[0])
            f0 = cm.yaw_fit(pose, C[0])
            rows.append({"ref": f"{name}.{role}", "file": h[role], "cm": r(f0[0]), "yaw": r(f0[1], 1),
                         "best_loop_frame": best[2], "best_cm": r(best[0]), "best_yaw": r(best[1], 1)})
    for name, fid in {**SINGLES, **(EXTRA if extra else {})}.items():
        C = P(fid) if not isinstance(fid, tuple) else P(fid[0])[list(fid[1])]
        fid = fid if not isinstance(fid, tuple) else fid[0]
        best = min((cm.yaw_fit(pose, C[k]) + (k,) for k in range(len(C))), key=lambda x: x[0])
        f0 = cm.yaw_fit(pose, C[0])
        rows.append({"ref": name, "file": fid, "cm": r(f0[0]), "yaw": r(f0[1], 1), "best_loop_frame": best[2],
                     "best_cm": r(best[0]), "best_yaw": r(best[1], 1)})
    rows.sort(key=lambda x: x["best_cm"])
    return rows


def role_mapping(pa, pr):
    """Hold and file-to-role mapping that best explains the two poses (sum of best-loop-frame fits)."""
    best = None
    for name, h in HOLDS.items():
        Ca, Cr = P(h["actor"]), P(h["receiver"])
        da = min(cm.yaw_fit(pa, c)[0] for c in Ca)
        dr = min(cm.yaw_fit(pr, c)[0] for c in Cr)
        sa = min(cm.yaw_fit(pa, c)[0] for c in Cr)
        sr = min(cm.yaw_fit(pr, c)[0] for c in Ca)
        for swapped, cost, parts in ((False, da + dr, (da, dr)), (True, sa + sr, (sa, sr))):
            if best is None or cost < best["cost_cm"]:
                best = {"hold": name, "swapped": swapped, "cost_cm": cost, "actor_file_cm": parts[0],
                        "receiver_file_cm": parts[1]}
    best["meaning"] = (f"actor file plays {best['hold']}.{'receiver' if best['swapped'] else 'actor'}, "
                       f"receiver file plays {best['hold']}.{'actor' if best['swapped'] else 'receiver'}")
    return {k: (r(v) if isinstance(v, float) else v) for k, v in best.items()}


def solve(pa, pr, hold: str, swapped: bool, frames=None):
    """Placement of the receiver file relative to the actor file that puts (pa, pr) onto the hold pair.
    frames: (actor-role frame, receiver-role frame) of the hold loop, or None = frame 0."""
    fa, fr = frames or (0, 0)
    HA, HR = hold_world(hold, fa, fr)
    ta, tr = (HR, HA) if swapped else (HA, HR)
    ya, xa, ea = cm.rigid_fit(pa, ta)
    yr, xr, er = cm.rigid_fit(pr, tr)
    t, yaw = cm.compose_placement((ya, xa), (yr, xr))
    return {"t_m": r(t, 3), "yaw_deg": r(yaw, 1), "actor_file_residual_cm": r(ea), "receiver_file_residual_cm": r(er),
            "actor_file_to_hold": {"yaw_deg": r(ya, 1), "t_m": r(xa, 3)}}


def pair_world(a: int, b: int, t, yaw):
    return P(a), cm.place(P(b), t, yaw)


def pair_fit_next_hold(A_end, R_end, hold: str, swapped: bool):
    """One rigid transform for the whole next hold (frame 0), fitted to both final poses; plus the
    actor-anchored variant where the new hold actor alone is fitted and the receiver jumps to the placement."""
    HA, HR = hold_world(hold, 0, 0)
    src = np.concatenate([HR, HA]) if swapped else np.concatenate([HA, HR])
    dst = np.concatenate([A_end, R_end])
    yaw, t, _ = cm.rigid_fit(src, dst)
    HAw, HRw = cm.place(HA, t, yaw), cm.place(HR, t, yaw)
    ta, tr = (HRw, HAw) if swapped else (HAw, HRw)
    pair_fit = {"hold_yaw_in_actor_file_frame": r(yaw, 1), "hold_origin_in_actor_file_frame_m": r(t, 3),
                "actor_file_seam_cm": r(cm.world_dist(A_end, ta)), "receiver_file_seam_cm": r(cm.world_dist(R_end, tr)),
                "actor_file_pelvis_jump_cm": r(np.linalg.norm((A_end[0] - ta[0])[[0, 2]]) * 100),
                "receiver_file_pelvis_jump_cm": r(np.linalg.norm((R_end[0] - tr[0])[[0, 2]]) * 100)}
    # Actor-anchored: whoever becomes the next hold's actor keeps his pose; the other is re-placed.
    new_actor_end, new_recv_end = (R_end, A_end) if swapped else (A_end, R_end)
    ya, xa, ea = cm.rigid_fit(HA, new_actor_end)
    HRw2 = cm.place(HR, xa, ya)
    anchored = {"new_hold_actor": "receiver file" if swapped else "actor file", "new_actor_seam_cm": r(ea),
                "new_receiver_seam_cm": r(cm.world_dist(new_recv_end, HRw2)),
                "new_receiver_pelvis_jump_cm": r(np.linalg.norm((new_recv_end[0] - HRw2[0])[[0, 2]]) * 100),
                "new_receiver_yaw_change_deg": r(cm.wrap(cm.facing(HRw2) - cm.facing(new_recv_end)), 1)}
    return pair_fit, anchored


def start_seams(pa0, pr0, hold: str, swapped: bool, t, yaw):
    """World seam between the starting hold (each loop frame, approved placement, aligned by one rigid fit of the
    hold pair onto the spin's frame 0) and the spin's frame 0 at placement (t, yaw)."""
    Rw = cm.place(pr0, t, yaw)
    h = HOLDS[hold]
    n = min(len(P(h["actor"])), len(P(h["receiver"])))
    rows = []
    for k in range(n):
        HA, HR = hold_world(hold, k, k)
        src = np.concatenate([HR, HA]) if swapped else np.concatenate([HA, HR])
        y, tt, _ = cm.rigid_fit(src, np.concatenate([pa0, Rw]))
        HAw, HRw = cm.place(HA, tt, y), cm.place(HR, tt, y)
        ta, tr = (HRw, HAw) if swapped else (HAw, HRw)
        rows.append((k, cm.world_dist(pa0, ta), cm.world_dist(Rw, tr)))
    best = min(rows, key=lambda x: x[1] + x[2])
    worst = max(rows, key=lambda x: x[1] + x[2])
    f0 = rows[0]
    return {"loop_frames": n, "frame0": {"actor_file_cm": r(f0[1]), "receiver_file_cm": r(f0[2])},
            "best": {"loop_frame": best[0], "actor_file_cm": r(best[1]), "receiver_file_cm": r(best[2])},
            "worst": {"loop_frame": worst[0], "actor_file_cm": r(worst[1]), "receiver_file_cm": r(worst[2])}}


def mesh_frames(fid: int):
    c = cm.clip(fid)
    return [cm.rt.clip_mesh(c, f) for f in range(c["samples"])]


def clearance(a: int, b: int, t, yaw, hold: str):
    """Floor clearance per half and the horizontal reach beyond the starting hold footprint."""
    Ma, Mb = mesh_frames(a), [cm.place(m, t, yaw) for m in mesh_frames(b)]
    n = min(len(Ma), len(Mb))
    floor = {}
    for key, M in (("actor_file", Ma), ("receiver_file", Mb)):
        low = np.array([m[:, 1].min() for m in M]) * 100
        floor[key] = {"lowest_vertex_cm_min": r(low.min()), "frame": int(low.argmin()), "lowest_vertex_cm_max": r(low.max())}
    mid = (P(a, 0)[0] + cm.place(P(b, 0), t, yaw)[0]) / 2
    u = np.stack([np.sin(DIRS), np.cos(DIRS)], 1)  # engine bearing: x = sin, z = cos
    spin = np.zeros(len(DIRS))
    for f in range(n):
        v = np.concatenate([Ma[f], Mb[f]])[:, [0, 2]] - mid[[0, 2]]
        spin = np.maximum(spin, (v @ u.T).max(0))
    # The starting hold's own footprint, all loop frames, aligned to the spin's frame 0 by one rigid pair fit.
    h = HOLDS[hold]
    Ha = [cm.rt.clip_mesh(cm.clip(h["actor"]), f) for f in range(cm.clip(h["actor"])["samples"])]
    Hr = [cm.place(cm.rt.clip_mesh(cm.clip(h["receiver"]), f), h["t"], h["yaw"]) for f in range(cm.clip(h["receiver"])["samples"])]
    return floor, spin, Ha, Hr, mid, u


def footprint(Ha, Hr, yaw, t, mid, u):
    out = np.zeros(len(DIRS))
    for f in range(min(len(Ha), len(Hr))):
        v = cm.place(np.concatenate([Ha[f], Hr[f]]), t, yaw)[:, [0, 2]] - mid[[0, 2]]
        out = np.maximum(out, (v @ u.T).max(0))
    return out


def survey(name: str, a: int, b: int) -> dict:
    A, B = P(a), P(b)
    n = min(len(A), len(B))
    ex_a, ex_b = cm.glb_extras(a), cm.glb_extras(b)
    out = {"pair": name, "actor_file": a, "receiver_file": b, "paths": [cm.rt.path_of(a), cm.rt.path_of(b)],
           "samples": [len(A), len(B)], "played_half_frames": [ex_a.get("played_half_frames"), ex_b.get("played_half_frames")],
           "duration_s": [r(ex_a.get("played_half_frames", len(A) - 1) / 30.0), r(ex_b.get("played_half_frames", len(B) - 1) / 30.0)]}
    halves = {}
    for key, C in (("actor_file", A), ("receiver_file", B)):
        fac = cm.unwrapped_facing(C)
        travel = C[-1, 0] - C[0, 0]
        path = np.linalg.norm(np.diff(C[:, 0][:, [0, 2]], axis=0), axis=1).sum()
        halves[key] = {
            "start_top": ref_fits(C[0], True)[:6], "end_top": ref_fits(C[-1])[:4],
            "facing_deg": {"start": r(fac[0], 1), "end": r(fac[-1], 1), "net_rotation": r(fac[-1] - fac[0], 1)},
            "pelvis_travel_m": r(travel, 3), "pelvis_travel_xz_m": r(np.linalg.norm(travel[[0, 2]]), 3),
            "pelvis_path_xz_m": r(path, 3), "pelvis_y_m": r([C[0, 0, 1], C[:, 0, 1].min(), C[-1, 0, 1]], 3),
            "loop_closure_cm": r(cm.raw_dist(C[-1], C[0])),
        }
    out["halves"] = halves
    out["start_roles"] = role_mapping(A[0], B[0])
    out["end_roles"] = role_mapping(A[-1], B[-1])
    sh, ss = out["start_roles"]["hold"], out["start_roles"]["swapped"]
    eh, es = out["end_roles"]["hold"], out["end_roles"]["swapped"]
    out["placement_from_start"] = solve(A[0], B[0], sh, ss)
    out["placement_from_end"] = solve(A[-1], B[-1], eh, es)
    # End-turns relative to the hold half each file ends as (engine yaw; the next state's pose rotated by it).
    out["end_turns_deg"] = {}
    for key, C, role in (("actor_file", A, "receiver" if es else "actor"), ("receiver_file", B, "actor" if es else "receiver")):
        cmv, yaw = cm.yaw_fit(C[-1], P(HOLDS[eh][role], 0))
        s_cm, s_yaw = cm.yaw_fit(C[-1], P(12519, 0))
        out["end_turns_deg"][key] = {"next": f"{eh}.{role}", "fit_cm": r(cmv), "end_turn": r(yaw, 1),
                                     "vs_stance_12519": {"fit_cm": r(s_cm), "end_turn": r(s_yaw, 1)}}
    # Seams and spacing at the end-consistent placement (the placement that lands both in the next hold).
    t, yaw = out["placement_from_end"]["t_m"], out["placement_from_end"]["yaw_deg"]
    Aw, Bw = pair_world(a, b, t, yaw)
    out["start_seam_at_end_placement"] = start_seams(Aw[0], P(b, 0), sh, ss, t, yaw)
    pf, anch = pair_fit_next_hold(Aw[n - 1], Bw[n - 1], eh, es)
    out["end_seam"] = {"pair_fit": pf, "actor_anchored": anch}
    ts, ys = out["placement_from_start"]["t_m"], out["placement_from_start"]["yaw_deg"]
    Aw2, Bw2 = pair_world(a, b, ts, ys)
    pf2, anch2 = pair_fit_next_hold(Aw2[n - 1], Bw2[n - 1], eh, es)
    out["end_seam_at_start_placement"] = {"pair_fit": pf2, "actor_anchored": anch2}
    # Alternative start role mapping (the other file plays the hold actor) at the end placement.
    out["start_seam_alt_roles"] = start_seams(Aw[0], P(b, 0), sh, not ss, t, yaw)
    # Compromise: blend the start and end placements (lambda 0 = start, 1 = end) and keep the worst member seam low.
    scan = []
    for lam in np.linspace(0.0, 1.0, 21):
        tl = [ts[i] + (t[i] - ts[i]) * lam for i in range(3)]
        yl = ys + cm.wrap(yaw - ys) * lam
        st = start_seams(P(a, 0), P(b, 0), sh, ss, tl, yl)["best"]
        Al, Bl = pair_world(a, b, tl, yl)
        en = pair_fit_next_hold(Al[n - 1], Bl[n - 1], eh, es)[0]
        worst = max(st["actor_file_cm"], st["receiver_file_cm"], en["actor_file_seam_cm"], en["receiver_file_seam_cm"])
        scan.append({"lambda": r(lam), "t_m": r(tl, 3), "yaw_deg": r(yl, 1), "start_cm": [st["actor_file_cm"], st["receiver_file_cm"]],
                     "end_cm": [en["actor_file_seam_cm"], en["receiver_file_seam_cm"]], "worst_cm": r(worst)})
    out["placement_scan"] = scan
    out["placement_compromise"] = min(scan, key=lambda x: x["worst_cm"])
    gap = np.linalg.norm((Aw[:n, 0] - Bw[:n, 0])[:, [0, 2]], axis=1) * 100
    closest = np.array([np.linalg.norm(Aw[f][:, None] - Bw[f][None], axis=-1).min() for f in range(n)]) * 100
    midp = (Aw[:n, 0] + Bw[:n, 0]) / 2
    out["pair"] = {"pelvis_spacing_cm": {"start": r(gap[0], 1), "min": r(gap.min(), 1), "max": r(gap.max(), 1), "end": r(gap[-1], 1)},
                   "closest_joints_cm_min": r(closest.min(), 1), "midpoint_drift_m": r((midp[-1] - midp[0])[[0, 2]], 3),
                   "midpoint_drift_xz_m": r(np.linalg.norm((midp[-1] - midp[0])[[0, 2]]), 3)}
    floor, spin, Ha, Hr, mid, u = clearance(a, b, t, yaw, sh)
    # Align the starting hold footprint with the spin's frame 0 (pair fit of hold frame 0 onto the spin frame 0).
    HA, HR = hold_world(sh, 0, 0)
    src = np.concatenate([HR, HA]) if ss else np.concatenate([HA, HR])
    hy, ht, _ = cm.rigid_fit(src, np.concatenate([Aw[0], Bw[0]]))
    hold_fp = footprint(Ha, Hr, hy, ht, mid, u)
    extra = spin - hold_fp
    # Direction expressed relative to the actor file's starting facing (0 = where the actor file faces).
    face0 = cm.facing(Aw[0])
    out["clearance"] = {
        "floor": floor,
        "reach_from_start_midpoint_m": {"max": r(spin.max(), 3)},
        "starting_hold_reach_m": {"max": r(hold_fp.max(), 3)},
        "extra_reach_beyond_hold_m": {"max": r(extra.max(), 3),
                                      "bearing_rel_actor_facing_deg": r(cm.wrap(np.degrees(DIRS[int(extra.argmax())]) - face0), 1),
                                      "by_bearing": {str(int(cm.wrap(np.degrees(d) - face0))): r(e, 3) for d, e in zip(DIRS, extra)}},
    }
    return out


def main():
    out_dir = Path(sys.argv[1])
    rows = {name: survey(name, a, b) for name, (a, b) in PAIRS.items()}
    holds = {}
    for name, h in HOLDS.items():
        A, R = hold_world(name, 0, 0)
        holds[name] = {**h, "pelvis_spacing_cm": r(np.linalg.norm((A[0] - R[0])[[0, 2]]) * 100, 1),
                       "loop_closure_cm": [r(cm.raw_dist(P(h["actor"], -1), P(h["actor"], 0))),
                                           r(cm.raw_dist(P(h["receiver"], -1), P(h["receiver"], 0)))]}
    baseline = {}
    for fid in (11905, 11906, 11909, 11910, 11913, 11914, 11917, 11918, 12519, 12556, 11737):
        low = np.array([cm.rt.clip_mesh(cm.clip(fid), f)[:, 1].min() for f in range(cm.clip(fid)["samples"])]) * 100
        baseline[str(fid)] = {"lowest_vertex_cm_min": r(low.min()), "lowest_vertex_cm_max": r(low.max())}
    cm.write_json(out_dir / "measure.json", {"holds": holds, "floor_baseline": baseline, "pairs": rows})
    print("floor baseline", baseline)
    for name, o in rows.items():
        print(f"== {name} {o['actor_file']}/{o['receiver_file']} samples {o['samples']} hf {o['played_half_frames']}")
        for key, h in o["halves"].items():
            s, e = h["start_top"][0], h["end_top"][0]
            print(f"  {key}: start {s['ref']} {s['best_cm']} cm (f{s['best_loop_frame']}, yaw {s['best_yaw']}) "
                  f"end {e['ref']} {e['cm']} cm yaw {e['yaw']} | facing {h['facing_deg']} travel {h['pelvis_travel_xz_m']} m")
        print("  start roles", o["start_roles"]["meaning"], o["start_roles"]["cost_cm"],
              "| end roles", o["end_roles"]["meaning"], o["end_roles"]["cost_cm"])
        print("  placement start", o["placement_from_start"], "\n  placement end", o["placement_from_end"])
        print("  end turns", o["end_turns_deg"])
        print("  start seam", o["start_seam_at_end_placement"])
        print("  end seam", o["end_seam"], "\n  end seam @start placement", o["end_seam_at_start_placement"])
        print("  pair", o["pair"])
        print("  start seam alt roles", o["start_seam_alt_roles"]["best"], "| compromise", o["placement_compromise"])
        print("  start top", [(x["ref"], x["best_cm"]) for x in o["halves"]["actor_file"]["start_top"]],
              [(x["ref"], x["best_cm"]) for x in o["halves"]["receiver_file"]["start_top"]])
        c = o["clearance"]
        print("  floor", c["floor"], "reach", c["reach_from_start_midpoint_m"], c["starting_hold_reach_m"],
              "extra", c["extra_reach_beyond_hold_m"]["max"], c["extra_reach_beyond_hold_m"]["bearing_rel_actor_facing_deg"])


if __name__ == "__main__":
    main()
