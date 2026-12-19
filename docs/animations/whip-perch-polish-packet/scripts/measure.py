"""Joint-level measurements and Blender job specs for the whip-throw / perch-grab polish packet.

    python3 -I -B measure.py <work_dir>   (reads facts.json, engine_census.json; writes measure.json, sweep_*.npz/.json)

* whip: per throw (the 14 gated throws and the 11 allow-listed controls) the catch window, the throw's key samples
  (0, peak lift, impact, last), the CT placement and its CT metrics, and the census contacts of the real
  `connectCatch` (actor pelvis / yaw and runner pelvis at every in-window contact) that place.py turns into the CT-D2
  receiver entry snap for any candidate placement;
* sweeps: Blender BVH jobs on steve_austin.glb / aki_man.glb Form L meshes in both pairings: a refinement grid around
  each gated throw's CT placement (x +-0.32 m, d +-0.24 m, yaw +-20 deg, d >= -0.10 m) and the full-frame track of all 25 throws;
* continuations: the six hold/pin continuations (3133, 3203, 3243, 3253, 3363, 3483) - the last drawn opener sample
  observed by the engine, the CS-D1 rebase model, the fitted receiver placement (continuity with the opener receiver's
  last drawn pose, CS-D2 rule), loop-wrap seams and facing drift, and the stance / lying release pose gaps;
* perch: the receivers' first samples against the stable perch 12092, the attackers' against stance 12519, and the
  authored ends (code, turn, pose gap to the state-48 / state-49 pose).
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
import wp_common as wp  # noqa: E402

ct = wp.ct
CT_ANALYSIS = wp.REPO / "docs/animations/chained-counters-tb-packet/analysis.json"
CONTINUATIONS = {3132: 3133, 3202: 3203, 3242: 3243, 3252: 3253, 3362: 3363, 3482: 3483}
GRID_X = np.round(np.arange(-0.32, 0.321, 0.04), 3)
GRID_DZ = np.round(np.arange(-0.24, 0.241, 0.04), 3)
GRID_YAW = (160.0, 165.0, 170.0, 175.0, 180.0, 185.0, 190.0, 195.0, 200.0)


def pose_cm(a, b) -> float:
    return wp.joint_dist(wp.rel(a), wp.rel(b))


def end_pose_file(code: int) -> int | None:
    if 20 <= code <= 47:
        return ct.lying_pose_file(code)
    if code == 2:
        return wp.KNEEL_RISE
    if code in (0, 1, 13, 49):
        return wp.STANCE
    return None


def sampled(n: int) -> list[int]:
    idx = list(range(0, n, 2))
    if idx[-1] != n - 1:
        idx.append(n - 1)
    return idx


def key_frames(a: int, b: int, hold: bool) -> dict:
    n = min(wp.samples(a), wp.samples(b))
    py = ct.P(b)[:n, 0, 1]
    peak = int(np.argmax(py))
    if hold:
        impact = n - 1
    else:
        final = float(py[n - 1])
        after = [f for f in range(peak, n) if py[f] <= final + 0.10]
        impact = after[0] if after else n - 1
    return {"frames": n, "f0": 0, "peak": peak, "impact": impact, "last": n - 1,
            "receiver_pelvis_y_cm": {"f0": wp.r(py[0] * 100, 1), "peak": wp.r(py[peak] * 100, 1), "last": wp.r(py[n - 1] * 100, 1)}}


def placement_of(rows: dict, receiver: int) -> dict:
    e = ct.catalog_entry(receiver)
    p = e["placement"]
    ctrow = rows.get(receiver, {})
    return {"translation_m": p["translation_m"], "yaw_degrees": p["yaw_degrees"], "status": p["status"],
            "ct_confidence": ctrow.get("confidence"), "ct_metrics": ctrow.get("chosen")}


def census_contacts(engine: dict, master: int) -> dict:
    """Every in-window contact the real connectCatch saw for this throw, plus what HEAD did with it."""
    runs = [r for r in engine["runs"] if r["master"] == master and not r["id"].startswith("full:")]
    contacts, entered = [], 0
    for r in runs:
        if r["outcome"].get("entered"):
            entered += 1
        for c in r["contacts"]:
            if c["contact"]:
                contacts.append({"run": r["id"], "tick": c["tick"], "frame": c["frame"], "ok": c["ok"],
                                 "actor_pelvis": c["actor_pelvis"], "actor_yaw": c["actor_yaw"],
                                 "runner_pelvis": c["runner_pelvis"], "runner_yaw": c["runner_yaw"]})
    return {"runs": len(runs), "entered": entered, "runs_with_contact": len({c["run"] for c in contacts}), "contacts": contacts}


def last_drawn_sample(engine: dict, master: int, file: int) -> dict:
    """The opener's last sample drawn in 91/92 before its ending (observed), and the clip's sample count."""
    seen = []
    for r in engine["runs"]:
        if r["master"] != master or not r["outcome"].get("entered"):
            continue
        frames = [f for f in r["frames"] if f["a"]["s"] == 91 and f["a"]["f"] == file]
        if frames:
            seen.append(max(f["a"]["fr"] for f in frames))
    return {"observed": sorted(set(seen)), "samples": wp.samples(file)}


def whip(facts: dict, engine: dict, ct_rows: dict) -> tuple[list[dict], dict]:
    inv = {row["throw"]: row for row in engine["inventory"]}
    out = []
    for m in sorted(inv):
        row = inv[m]
        a, b = ct.master_files(m)
        catch = ct.master_files(m - 2)[0]
        ta, tb, tc = ct.timing(a), ct.timing(b), ct.timing(catch)
        end = row["ending"]
        hold = end.get("kind") in ("hold", "pin")
        held_slot = row["owners"][0]["slot"] in (88, 92)
        out.append({
            "master": m, "catch_master": m - 2, "record": row["record"], "name": wp.master_name(m), "gated": m in wp.GATED_THROWS,
            "low": m in wp.LOW_THROWS, "actor": a, "receiver": b, "catch": catch, "owners": row["owners"],
            "slots": sorted({o["slot"] for o in row["owners"]}), "ending": end,
            "catch_window": {"t3": tc["t3"], "t4": tc["t4"], "length": tc["length"],
                             "updates_after_press": tc["t3"] + (8 if held_slot else 0), "late": tc["t3"] >= wp.LATE_WINDOW_T3},
            "throw": {"actor_samples": wp.samples(a), "receiver_samples": wp.samples(b), "actor_end": [ta["end_code"], ta["end_turn"]],
                      "receiver_end": [tb["end_code"], tb["end_turn"]]},
            "key": key_frames(a, b, hold),
            "head_placement": placement_of(ct_rows, b),
            "first_poses_m": {"actor_pelvis": wp.r(ct.P(a, 0)[0], 4), "receiver_pelvis": wp.r(ct.P(b, 0)[0], 4)},
            "census": census_contacts(engine, m),
            "last_drawn": last_drawn_sample(engine, m, a),
        })
    return out, inv


# ------------------------------------------------------------------------------------------------ continuations

def continuation_fit(parent: int, child: int, last: int) -> dict:
    """CS-D1 + CS-D3 model in the opener actor's frame (root 0, yaw 0): the continuation actor starts with its first
    pelvis on the opener's last drawn pelvis (XZ) and the opener's facing; its receiver placement is the rigid fit that
    puts the continuation receiver's first pose on the opener receiver's last drawn pose (opener at its own
    placement)."""
    pa, pb = ct.master_files(parent)
    ca, cb = ct.master_files(child)
    pp = ct.catalog_entry(pb)["placement"]
    t_o, y_o = np.array(pp["translation_m"], float), float(pp["yaw_degrees"])
    A_last, R_last = ct.P(pa, last), wp.rot_y(ct.P(pb, last), y_o) + t_o
    C_A0, C_R0 = ct.P(ca, 0), ct.P(cb, 0)
    root_c = np.array([A_last[0, 0] - C_A0[0, 0], 0.0, A_last[0, 2] - C_A0[0, 2]])
    target = R_last - root_c            # opener receiver's last pose in the continuation actor's root frame
    t, yaw, resid = ct.rigid_fit(C_R0, target)
    actor_step = wp.joint_dist(C_A0 + root_c, A_last)
    actor_pose = pose_cm(C_A0, A_last)
    out = {"parent": parent, "child": child, "files": {"opener": [pa, pb], "continuation": [ca, cb]},
           "opener_last_sample": last, "opener_receiver_placement": {"translation_m": pp["translation_m"], "yaw_degrees": y_o, "status": pp["status"]},
           "fit": {"translation_m": wp.r([t[0], 0.0, t[2]], 3), "yaw_degrees": wp.r(wp.wrap(yaw), 2), "residual_cm": wp.r(resid, 2)},
           "actor_step_cm_rebased": wp.r(actor_step, 2), "actor_pose_cm": wp.r(actor_pose, 2)}
    e = ct.catalog_entry(cb)
    cat = (e or {}).get("placement")
    out["catalog"] = cat
    if cat and "translation_m" in cat:
        placed = wp.rot_y(C_R0, cat["yaw_degrees"]) + np.array(cat["translation_m"], float)
        out["receiver_step_cm_catalog_rebased"] = wp.r(wp.joint_dist(placed, target), 2)
    # HEAD without a listed edge: no rebase, the actor plays at the opener root turned by the end turn (0 here).
    turn = ct.timing(pa)["end_turn"]
    A_head = wp.rot_y(C_A0, turn)
    out["head_no_edge"] = {"end_turn": turn, "actor_step_cm": wp.r(wp.joint_dist(A_head, A_last), 2),
                           "actor_pelvis_jump_cm": wp.r(float(np.linalg.norm((A_head[0] - A_last[0])[[0, 2]]) * 100), 2)}
    if cat and "translation_m" in cat:
        R_head = wp.rot_y(wp.rot_y(C_R0, cat["yaw_degrees"]) + np.array(cat["translation_m"], float), turn)
        out["head_no_edge"]["receiver_step_cm"] = wp.r(wp.joint_dist(R_head, R_last), 2)
    return out


def loop_wrap(fid: int) -> dict:
    P = ct.P(fid)
    n = len(P)
    t = ct.timing(fid)
    yaw_first, yaw_last = ct.facing(P[0]), ct.facing(P[-1])
    return {"file": fid, "samples": n, "length": t["length"], "end_turn": t["end_turn"],
            "wrap_mean_joint_cm": wp.r(wp.joint_dist(P[-1], P[0]), 2),
            "wrap_pelvis_cm": wp.r(float(np.linalg.norm(P[-1, 0] - P[0, 0]) * 100), 2),
            "facing_drift_deg": wp.r(wp.wrap(yaw_last - yaw_first), 2),
            "max_step_cm": wp.r(max(wp.joint_dist(P[i + 1], P[i]) for i in range(n - 1)), 2)}


def release_gap(fid: int, pose_file: int) -> dict:
    """Pelvis-aligned, best-yaw pose gap from each loop sample to the release pose (CS-D4 eases it at 20 cm/update)."""
    P, Q = ct.P(fid), ct.P(pose_file, 0)
    gaps = [ct.yaw_fit(P[i], Q)[0] for i in range(len(P))]
    raw = [pose_cm(P[i], Q) for i in range(len(P))]
    return {"pose_file": pose_file, "best_yaw_gap_cm": wp.r([min(gaps), float(np.median(gaps)), max(gaps)], 1),
            "same_yaw_gap_cm": wp.r([min(raw), float(np.median(raw)), max(raw)], 1)}


def continuations(whips: list[dict]) -> list[dict]:
    by = {w["master"]: w for w in whips}
    out = []
    for parent, child in CONTINUATIONS.items():
        w = by[parent]
        obs = w["last_drawn"]["observed"]
        last = max(obs) if obs else w["throw"]["actor_samples"] - 1
        row = continuation_fit(parent, child, last)
        row["opener_last_sample_observed"] = obs
        ca, cb = ct.master_files(child)
        row["loops"] = {"actor": loop_wrap(ca), "receiver": loop_wrap(cb)}
        row["release"] = {"actor_to_stance": release_gap(ca, wp.STANCE), "receiver_to_lying_12877": release_gap(cb, 12877)}
        row["name"] = w["name"]
        row["record"] = int(ct.masters()[child]["damage_record"])
        out.append(row)
    return out


def regular_choke_lift_edge() -> dict:
    """The existing CS-D1 edge 13805 -> 13807 (ground-grapple Two Handed Choke Lift) the 13808 catalog row rests on."""
    master = next(int(k) for k, m in ct.masters().items() if m["attacker_anim_file"] == "13805")
    last = wp.samples(13805) - 1
    row = continuation_fit(master, 3203, last)
    row["name"] = wp.master_name(master)
    return row


# ------------------------------------------------------------------------------------------------ perch

def perch() -> list[dict]:
    out = []
    for m in (4240, 4230, 4250):
        a, b = ct.master_files(m)
        ta, tb = ct.timing(a), ct.timing(b)
        A, B = ct.P(a), ct.P(b)
        perch0 = ct.P(wp.PERCH, 0)
        fit, yaw = ct.yaw_fit(B[0], perch0)
        rows = {}
        for role, P, t in (("actor", A, ta), ("receiver", B, tb)):
            code, turn = t["end_code"], t["end_turn"]
            pf = end_pose_file(code)
            last = wp.rot_y(P[-1], turn)
            gap = pose_cm(wp.rot_y(P[-1], 0), ct.P(pf, 0)) if pf else None
            gap_turn = pose_cm(last, wp.rot_y(ct.P(pf, 0), turn)) if pf else None
            rows[role] = {"file": a if role == "actor" else b, "samples": len(P), "length": t["length"], "end_code": code,
                          "end_turn": turn, "csv_end_angle": t["csv_end_angle"], "end_pose_file": pf,
                          "end_pose_gap_cm": wp.r(gap, 2) if gap is not None else None,
                          "best_yaw_end_gap_cm": wp.r(ct.yaw_fit(P[-1], ct.P(pf, 0))[0], 2) if pf else None,
                          "end_pelvis_y_cm": wp.r(P[-1, 0, 1] * 100, 1), "peak_pelvis_y_cm": wp.r(P[:, 0, 1].max() * 100, 1)}
        rec = int(ct.masters()[m]["damage_record"])
        out.append({"master": m, "record": rec, "name": wp.master_name(m), "slot": wp.PERCH_SLOT[m],
                    "flags": ct.records()[rec]["flags_set"], "reversal_variant_row": ct.variants().get(rec),
                    "receiver_first_vs_perch_cm": wp.r(fit, 2), "receiver_first_vs_perch_yaw": wp.r(yaw, 2),
                    "actor_first_vs_stance_cm": wp.r(pose_cm(A[0], ct.P(wp.STANCE, 0)), 2),
                    "placement": ct.catalog_entry(b)["placement"], "ends": rows})
    return out


# ------------------------------------------------------------------------------------------------ Blender jobs

def sweep_specs(work: Path, whips: list[dict]) -> list[str]:
    """One npz/json per throw: both pairings' Form L meshes on the sampled frames, the grid (gated) or the HEAD placement
    over every frame (track, all 25)."""
    names = []
    for w in whips:
        a, b, m = w["actor"], w["receiver"], w["master"]
        n = w["key"]["frames"]
        p = w["head_placement"]
        d0, y0, x0 = p["translation_m"][2], p["yaw_degrees"], p["translation_m"][0]
        arrays = {}
        for name in wp.MODELS:
            arrays[f"tris_{name}"] = wp.tris(name)
            arrays[f"tj_{name}"] = wp.tri_joint(name)
            arrays[f"vj_{name}"] = wp.vert_joint(name)
        frames_all = list(range(n))
        for name in wp.MODELS:
            arrays[f"A_{name}"] = wp.body_track(name, a, frames_all)
            arrays[f"R_{name}"] = wp.body_track(name, b, frames_all)
        jobs = [{"id": f"track_{m}", "kind": "track", "frames": frames_all, "placements": [[x0, d0, y0]],
                 "leg_grip": m in wp.LEG_GRIP}]
        if w["gated"]:
            grid = [[float(x), float(round(max(-0.10, d0 + dz), 3)), float(y)] for y in GRID_YAW for x in GRID_X for dz in GRID_DZ]
            uniq = []
            for g in grid:
                if g not in uniq:
                    uniq.append(g)
            jobs.append({"id": f"grid_{m}", "kind": "grid", "frames": sampled(n), "placements": uniq, "leg_grip": m in wp.LEG_GRIP})
        np.savez_compressed(work / f"sweep_w{m}.npz", **arrays)
        wp.write_json(work / f"sweep_w{m}.json", {"jobs": jobs, "pairings": [list(p) for p in wp.PAIRINGS]})
        names.append(f"w{m}")
    return names


def main():
    work = Path(sys.argv[1])
    facts = wp.read_json(work / "facts.json")
    engine = wp.read_json(work / "engine_census.json")
    ct_an = wp.read_json(CT_ANALYSIS)
    ct_rows = {row["receiver"]: row for row in ct_an["measured"]["placements"] if row.get("kind") == "whip"}
    whips, _ = whip(facts, engine, ct_rows)
    conts = continuations(whips)
    sweeps = sweep_specs(work, whips)
    wp.write_json(work / "measure.json", {"whip": whips, "continuations": conts, "choke_lift_regular_edge": regular_choke_lift_edge(),
                                          "perch": perch(), "sweeps": sweeps,
                                          "grid": {"x": GRID_X.tolist(), "dz": GRID_DZ.tolist(), "yaw": list(GRID_YAW)}})
    print(f"measure: {len(whips)} throws, {len(conts)} continuations, {len(sweeps)} sweep specs")


if __name__ == "__main__":
    main()
