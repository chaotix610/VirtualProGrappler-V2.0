"""Measurements for the kick-catch packet (pure Python + numpy; Blender runs between the stages).

    python3 -I measure.py prefit <work_dir>   # coarse placement grid spec for blender_tool.py fit
    python3 -I measure.py refine <work_dir>   # pick the coarse winner, write a fine local grid spec
    python3 -I measure.py final  <work_dir>   # pick and round the placement; seams, reach, audits; Blender specs

Needs facts.json (facts.py) in work_dir; `refine` needs fit_coarse.json and `final` needs fit_fine.json (Blender).

Placement rule (see the packet, section 4): among catch placements whose kicker right shin/foot touches BOTH catcher
hands (left hand/fingers and right hand/fingers) and whose BVH overlap has no other category (kicker shin/foot into
any non-grip catcher part, or any other kicker part into the catcher) on every grid sample, choose the one that
minimises the mean world seam of the member that PairedMoves re-places at follow-up start, averaged over the 23
playable wrestlers' slot 182-185 assignments that already have a catalog placement. The chosen value is rounded to
0.01 m / 0.5 deg and re-validated on all 15 samples by blender_tool.py overlap.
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

import kc_common as kc  # noqa: E402

C, K = kc.CATCHER_FILE, kc.KICKER_FILE
FIT_SAMPLES = [0, 4, 7, 11, 14]
COARSE = {"yaws": np.arange(160.0, 225.01, 2.5), "txs": np.arange(-0.40, 0.2001, 0.025), "tzs": np.arange(0.70, 1.2001, 0.025)}
FINE_HALF = {"yaw": 2.5, "t": 0.025}
FINE_STEP = {"yaw": 0.5, "t": 0.005}
HIGH_SEAM_CM = 10.0


def grid(vals):
    return [round(float(v), 4) for v in vals]


def write_fit_spec(w: Path, name: str, yaws, txs, tzs) -> None:
    arr = {"trisC": kc.bvh_tris(C), "trisC_joint": kc.tri_joint(C), "trisK": kc.bvh_tris(K), "trisK_joint": kc.tri_joint(K)}
    for s in FIT_SAMPLES:
        arr[f"C{s}"] = kc.rt.clip_mesh(kc.clip(C), s).astype(np.float32)
        arr[f"K{s}"] = kc.rt.clip_mesh(kc.clip(K), s).astype(np.float32)
    np.savez_compressed(w / f"{name}.npz", **arr)
    (w / f"{name}.json").write_text(json.dumps({"samples": FIT_SAMPLES, "yaws": grid(yaws), "txs": grid(txs), "tzs": grid(tzs)}))
    print(f"{name}: {len(yaws) * len(txs) * len(tzs)} candidates x {len(FIT_SAMPLES)} samples")


def classify(per) -> dict:
    p = np.asarray(per)
    return {"clean": bool((p[:, 3] == 0).all() and (p[:, 4] == 0).all()),
            "both_hands": bool((p[:, 0] > 0).all() and (p[:, 1] > 0).all()),
            "any_contact": bool((p[:, :3].sum(1) > 0).all())}


# ----------------------------------------------------------------------------- follow-up geometry

def compose(ga, gr):
    """Receiver placement relative to the actor frame from two clip->world transforms (yaw, t)."""
    ya, ta = ga
    yr, tr = gr
    t = kc.rot_y(np.asarray(tr, float) - np.asarray(ta, float), -ya)
    return [float(t[0]), 0.0, float(t[2])], kc.wrap(yr - ya)


def followup_worlds(m: dict, tc, yc, s: int, placement):
    """World joints (catcher frame) of both members at catch sample s and at follow-up sample 0.
    Returns dict with catch/follow-up poses for 'catcher' and 'kicker', and which member PairedMoves re-places."""
    a, rcv = m["actor_file"], m["receiver_file"]
    catch_c = kc.P(C, s)
    catch_k = kc.place(kc.P(K, s), tc, yc)
    if m["kicker_is_actor"]:  # slot 182: the kicker is anchored, the catcher is placed against him
        fu_k = kc.place(kc.P(a, 0), tc, yc)
        fu_c = None if placement is None else kc.place(kc.place(kc.P(rcv, 0), placement[0], placement[1]), tc, yc)
        moved = "catcher"
    else:
        fu_c = kc.P(a, 0)
        fu_k = None if placement is None else kc.place(kc.P(rcv, 0), placement[0], placement[1])
        moved = "kicker"
    return {"catch": {"catcher": catch_c, "kicker": catch_k}, "followup": {"catcher": fu_c, "kicker": fu_k}, "moved": moved}


def continuity_placement(m: dict, tc, yc, s: int = 14):
    """The receiver placement that makes the re-placed member start where the catch left it (rigid fit)."""
    a, rcv = m["actor_file"], m["receiver_file"]
    if m["kicker_is_actor"]:
        yr, tr, res = kc.rigid_fit(kc.P(rcv, 0), kc.P(C, s))           # catcher receiver -> catcher frame
        t, yaw = compose((yc, tc), (yr, tr))                          # relative to the kicker actor
    else:
        yaw, t, res = kc.rigid_fit(kc.P(rcv, 0), kc.place(kc.P(K, s), tc, yc))
    return t, kc.wrap(yaw), res


def family_placement(m: dict, tc, yc):
    """One placement for the whole catch family (packet §5.3): a 183-185 kicker receiver takes the catch placement
    itself; the 182 catcher receiver takes its inverse (the catcher relative to the kicker actor), rounded to
    0.01 m / 0.5 deg like every catalog value."""
    if not m["kicker_is_actor"]:
        return [float(tc[0]), 0.0, float(tc[2])], float(yc)
    t = kc.rot_y(-np.asarray(tc, float), -yc)
    return [round(float(t[0]), 2), 0.0, round(float(t[2]), 2)], round(kc.wrap(-yc) * 2) / 2


def moved_seams(m: dict, tc, yc, placement) -> list[float]:
    out = []
    for s in range(15):
        wv = followup_worlds(m, tc, yc, s, placement)
        mv = wv["moved"]
        out.append(kc.world_dist(wv["catch"][mv], wv["followup"][mv]))
    return out


def placement_of(m: dict):
    p = m["receiver_placement"]
    return None if p is None else (p["translation_m"], p["yaw_degrees"], p["status"])


def followup_masters(facts: dict) -> dict:
    out = {}
    for mid, m in facts["masters"].items():
        if any(s in kc.FOLLOW_SLOTS for s in m["slots"]):
            out[mid] = {**m, "kicker_is_actor": 182 in m["slots"]}
    return out


def mean_moved_seam(fus: dict, uses: list[int], tc, yc, s=14) -> float | None:
    vals = []
    for mid in uses:
        m = fus[str(mid)]
        p = placement_of(m)
        if p is None:
            continue
        wv = followup_worlds(m, tc, yc, s, (p[0], p[1]))
        mv = wv["moved"]
        vals.append(kc.world_dist(wv["catch"][mv], wv["followup"][mv]))
    return float(np.mean(vals)) if vals else None


def playable_uses(facts: dict) -> list[int]:
    return [p["slots"][str(s)] for p in facts["playable"] for s in kc.FOLLOW_SLOTS]


def pick(fit: dict, facts: dict) -> tuple[dict, list[dict]]:
    fus = followup_masters(facts)
    uses = playable_uses(facts)
    cands = []
    for yaw, tx, tz, per in fit["rows"]:
        c = classify(per)
        if c["clean"] and c["both_hands"]:
            cost = mean_moved_seam(fus, uses, [tx, 0.0, tz], yaw)
            cands.append({"yaw": yaw, "t": [tx, 0.0, tz], "cost_cm": cost, "per_sample": per})
    cands.sort(key=lambda c: (c["cost_cm"], abs(kc.wrap(c["yaw"] - 180)), c["t"][0], c["t"][2]))
    if not cands:
        raise SystemExit("no clean two-handed catch placement in the grid")
    return cands[0], cands


# ----------------------------------------------------------------------------- stages

def prefit(w: Path) -> None:
    write_fit_spec(w, "fit_coarse_spec", COARSE["yaws"], COARSE["txs"], COARSE["tzs"])


def refine(w: Path) -> None:
    facts = kc.read_json(w / "facts.json")
    best, cands = pick(kc.read_json(w / "fit_coarse.json"), facts)
    y0, x0, z0 = best["yaw"], best["t"][0], best["t"][2]
    fy = np.arange(y0 - FINE_HALF["yaw"], y0 + FINE_HALF["yaw"] + 1e-6, FINE_STEP["yaw"])
    fx = np.arange(x0 - FINE_HALF["t"], x0 + FINE_HALF["t"] + 1e-6, FINE_STEP["t"])
    fz = np.arange(z0 - FINE_HALF["t"], z0 + FINE_HALF["t"] + 1e-6, FINE_STEP["t"])
    write_fit_spec(w, "fit_fine_spec", fy, fx, fz)
    kc.write_json(w / "coarse_pick.json", {"best": best, "valid_two_hand": len(cands)})


def ridge_summary(fit: dict) -> dict:
    rows = fit["rows"]
    out = {"candidates": len(rows), "clean_with_contact": 0, "clean_two_hand": 0, "two_hand_by_yaw": {},
           "contact_only_one_hand_or_arm_at_180": 0}
    for yaw, tx, tz, per in rows:
        c = classify(per)
        if c["clean"] and c["any_contact"]:
            out["clean_with_contact"] += 1
            if abs(yaw - 180) < 1e-6 and not c["both_hands"]:
                out["contact_only_one_hand_or_arm_at_180"] += 1
        if c["clean"] and c["both_hands"]:
            out["clean_two_hand"] += 1
            out["two_hand_by_yaw"].setdefault(str(yaw), []).append([tx, tz])
    out["two_hand_yaw_range"] = [min(map(float, out["two_hand_by_yaw"])), max(map(float, out["two_hand_by_yaw"]))] if out["two_hand_by_yaw"] else None
    return out


def lookup(fit: dict, yaw, tx, tz):
    for y, x, z, per in fit["rows"]:
        if abs(y - yaw) < 1e-6 and abs(x - tx) < 1e-6 and abs(z - tz) < 1e-6:
            return {"per_sample": per, **classify(per)}
    return None


def clip_descriptor(fid: int) -> dict:
    Pc = kc.P(fid)
    rel = kc.rel(Pc)
    steps = [float(np.linalg.norm(rel[f] - rel[f - 1], axis=1).max() * 100) for f in range(1, len(Pc))]
    return {
        "file": fid, "path": kc.path_of(fid), "samples": int(len(Pc)), "played_half_frames": int(len(Pc) - 1),
        "loop_closure_cm": kc.r(kc.raw_dist(Pc[-1], Pc[0])),
        "max_vs_sample0_cm": kc.r(max(kc.raw_dist(Pc[f], Pc[0]) for f in range(len(Pc)))),
        "max_joint_step_cm": kc.r(max(steps)),
        "root_travel_cm": kc.r((Pc[-1, 0] - Pc[0, 0])[[0, 2]] * 100),
        "pelvis_y_cm": kc.r(Pc[:, 0, 1] * 100, 1),
        "feet_y_cm": {"left": kc.r(Pc[:, kc.LF, 1] * 100, 1), "right": kc.r(Pc[:, kc.RF, 1] * 100, 1)},
        "sample_vs_sample0_cm": kc.r([kc.raw_dist(Pc[f], Pc[0]) for f in range(len(Pc))]),
        "joints_sample0_cm": {n: kc.r(Pc[0, i] * 100, 1) for i, n in enumerate(kc.rt.joints())},
    }


def record170(facts: dict) -> dict:
    out = {"pose_vs_catch": {}, "seams": [], "descriptors": {}}
    for f, ref in ((13577, C), (13578, K)):
        Pc = kc.P(f)
        d = [kc.yaw_fit(Pc[i], kc.P(ref, 0))[0] for i in range(len(Pc))]
        out["pose_vs_catch"][str(f)] = {"vs": ref, "min_cm": kc.r(min(d)), "sample": int(np.argmin(d))}
        out["descriptors"][str(f)] = {"samples": int(len(Pc)), "loop_closure_cm": kc.r(kc.raw_dist(Pc[-1], Pc[0])),
                                      "pelvis_y_cm": [kc.r(Pc[:, 0, 1].min() * 100, 1), kc.r(Pc[:, 0, 1].max() * 100, 1)]}
    for fam in facts["record170"]["families"]:
        pa, pr = (int(x) for x in fam["parent_files"])
        out["seams"].append({"family_base": fam["family_base"], "parent": fam["parent_name"], "parent_files": [pa, pr],
                             "actor_end_to_13577_cm": kc.r(kc.yaw_fit(kc.P(pa, -1), kc.P(13577, 0))[0]),
                             "receiver_end_to_13578_cm": kc.r(kc.yaw_fit(kc.P(pr, -1), kc.P(13578, 0))[0])})
    return out


def guard_entry() -> list[dict]:
    rows = []
    for g, label in kc.GUARD_FILES.items():
        for f in (0, 1, 2):
            gp = kc.P(g, f)
            rows.append({"guard_file": g, "label": label, "guard_sample": f,
                         "posture_cm": kc.r(kc.yaw_fit(kc.P(C, 0), gp)[0]), "raw_cm": kc.r(kc.raw_dist(gp, kc.P(C, 0))),
                         "world_cm_anchor_catcher": kc.r(kc.world_dist(gp, kc.P(C, 0)))})
    return rows


def kick_entry(facts: dict, tc, yc) -> list[dict]:
    radii = kc.normalized_radii()
    austin = radii["steve_austin"]
    extremes = {"chyna": radii["chyna"], "cactus_jack": radii["cactus_jack"]}
    guard = kc.P(11863, 1)
    calib = {"clip": 13116, "target": "standing 11737 (same sample index)", "runtime_max_reach_cm": 147,
             "runtime_contact_sample": 9,
             "python_max_reach_cm": kc.max_reach_cm([13, 14, 15], kc.P(13116, 9), kc.P(kc.STANDING_FILE, 9), austin, austin),
             "source": "tests/combat/strikeClips.test.ts CHAR-D6 'lands Rock's weak-tap Front Kick at 142 cm and misses at 148 cm'"}
    rows = []
    for mid, m in sorted(facts["masters"].items(), key=lambda kv: int(kv[0])):
        if not any(s in kc.KICK_SLOTS for s in m["slots"]):
            continue
        a = m["actor_file"]
        tr = next(t for t in m["timing"] if t["role"] == "attacker")
        w0, w1 = int(tr["window_begin_effective"]), int(tr["window_end_effective"])
        frames = []
        for f in range(w0, w1 + 1):
            kp = kc.P(a, f)
            reach = kc.max_reach_cm(m["strike_points"], kp, guard, austin, austin)
            post, _ = kc.yaw_fit(kc.P(K, 0), kp)
            row = {"sample": f, "max_reach_cm_vs_guard": reach,
                   "reach_extremes_cm": {k: kc.max_reach_cm(m["strike_points"], kp, guard, v, v) for k, v in extremes.items()},
                   "kicker_posture_cm": kc.r(post), "kicker_raw_cm": kc.r(kc.raw_dist(kp, kc.P(K, 0))),
                   "kicking_foot_y_cm": kc.r(kp[kc.RF, 1] * 100, 1), "catch_foot_y_cm": kc.r(kc.P(K, 0)[kc.RF, 1] * 100, 1)}
            for label, d in (("at_max_reach", reach), ("at_body_contact_66cm", 66)):
                if d is None:
                    continue
                before = kc.place(kp, [0, 0, d / 100.0], 180.0)
                after = kc.place(kc.P(K, 0), tc, yc)
                row[label] = {"separation_cm": d,
                              "kicker_root_jump_cm": kc.r(np.linalg.norm(np.asarray(tc)[[0, 2]] - np.array([0, d / 100.0])) * 100),
                              "kicker_yaw_jump_deg": kc.r(kc.wrap(yc - 180.0), 1),
                              "kicker_world_seam_cm": kc.r(kc.world_dist(before, after))}
            frames.append(row)
        rows.append({"master": int(mid), "record": m["record"], "name": m["name"], "actor_file": a, "slots": m["slots"],
                     "strike_points": m["strike_points"], "window": [w0, w1], "frames": frames})
    return [{"calibration": calib}] + rows


def followup_seams(facts: dict, tc, yc) -> dict:
    fus = followup_masters(facts)
    out = {}
    for mid, m in sorted(fus.items(), key=lambda kv: int(kv[0])):
        p = placement_of(m)
        a, rcv = m["actor_file"], m["receiver_file"]
        if m["kicker_is_actor"]:
            post = {"catcher": [kc.yaw_fit(kc.P(C, s), kc.P(rcv, 0))[0] for s in range(15)],
                    "kicker": [kc.yaw_fit(kc.P(K, s), kc.P(a, 0))[0] for s in range(15)]}
        else:
            post = {"catcher": [kc.yaw_fit(kc.P(C, s), kc.P(a, 0))[0] for s in range(15)],
                    "kicker": [kc.yaw_fit(kc.P(K, s), kc.P(rcv, 0))[0] for s in range(15)]}
        cont_t, cont_yaw, cont_res = continuity_placement(m, tc, yc)
        fam_t, fam_yaw = family_placement(m, tc, yc)
        fam = moved_seams(m, tc, yc, (fam_t, fam_yaw))
        anchored = followup_worlds(m, tc, yc, 14, (fam_t, fam_yaw))
        am = "kicker" if m["kicker_is_actor"] else "catcher"
        pelvis = {"moved": [], "anchored": [], "anchored_all_joints": []}
        for cs in range(15):
            wv = followup_worlds(m, tc, yc, cs, (fam_t, fam_yaw))
            mv = wv["moved"]
            pelvis["moved"].append(float(np.linalg.norm(wv["catch"][mv][0] - wv["followup"][mv][0]) * 100))
            pelvis["anchored"].append(float(np.linalg.norm(wv["catch"][am][0] - wv["followup"][am][0]) * 100))
            pelvis["anchored_all_joints"].append(kc.world_dist(wv["catch"][am], wv["followup"][am]))
        row = {"master": int(mid), "record": m["record"], "name": m["name"], "slots": m["slots"],
               "actor_file": a, "receiver_file": rcv, "actor_glb": m["actor_glb"], "receiver_glb": m["receiver_glb"],
               "kicker_is_actor": m["kicker_is_actor"], "link_slot": m["link_slot"], "flags": m["flags"],
               "timing": m["timing"], "timing_present": m["actor_timing_present"] and m["receiver_timing_present"],
               "catalog_placement": None if p is None else {"t": p[0], "yaw": p[1], "status": p[2]},
               "moved_member": "catcher" if m["kicker_is_actor"] else "kicker",
               "posture_seam_cm": {"catcher_s14": kc.r(post["catcher"][14]), "kicker_s14": kc.r(post["kicker"][14]),
                                   "catcher_worst_loop": kc.r(max(post["catcher"])), "kicker_worst_loop": kc.r(max(post["kicker"])),
                                   "catcher_by_sample": kc.r(post["catcher"]), "kicker_by_sample": kc.r(post["kicker"])},
               "continuity_placement": {"t": kc.r(cont_t, 3), "yaw": kc.r(cont_yaw, 1), "fit_residual_cm": kc.r(cont_res)},
               "family_placement": {"t": fam_t, "yaw": fam_yaw, "status": "hypothesis"},
               "with_family_placement": {"moved_world_seam_cm_s14": kc.r(fam[14]), "moved_world_seam_cm_worst_loop": kc.r(max(fam)),
                                         "moved_world_seam_cm_by_catch_sample": kc.r(fam),
                                         "moved_pelvis_cm_by_catch_sample": kc.r(pelvis["moved"]),
                                         "anchored_pelvis_cm_by_catch_sample": kc.r(pelvis["anchored"]),
                                         "anchored_world_seam_cm_by_catch_sample": kc.r(pelvis["anchored_all_joints"])},
               "anchored_member": am,
               "anchored_world_seam_cm_s14": kc.r(kc.world_dist(anchored["catch"][am], anchored["followup"][am]))}
        if p is not None:
            seams, jumps = [], []
            for s in range(15):
                wv = followup_worlds(m, tc, yc, s, (p[0], p[1]))
                mv = wv["moved"]
                seams.append(kc.world_dist(wv["catch"][mv], wv["followup"][mv]))
            mv_root_catch = kc.place(np.zeros((1, 3)), tc, yc)[0] if not m["kicker_is_actor"] else np.zeros(3)
            if m["kicker_is_actor"]:
                new_root = kc.place(kc.place(np.zeros((1, 3)), p[0], p[1]), tc, yc)[0]
                yaw_new = kc.wrap(yc + p[1])
                yaw_old = 0.0
            else:
                new_root = np.asarray(p[0], float)
                yaw_new, yaw_old = kc.wrap(p[1]), kc.wrap(yc)
            row["with_catalog_placement"] = {
                "moved_world_seam_cm_s14": kc.r(seams[14]), "moved_world_seam_cm_worst_loop": kc.r(max(seams)),
                "moved_root_jump_cm": kc.r(np.linalg.norm((new_root - mv_root_catch)[[0, 2]]) * 100),
                "moved_yaw_jump_deg": kc.r(kc.wrap(yaw_new - yaw_old), 1),
                "delta_vs_continuity": {"t_cm": kc.r((np.asarray(p[0]) - np.asarray(cont_t))[[0, 2]] * 100, 1),
                                        "yaw_deg": kc.r(kc.wrap(p[1] - cont_yaw), 1)},
            }
        out[mid] = row
    return out


def hold_continuations(facts: dict, seams: dict) -> list[dict]:
    """Follow-ups that end in a hold (submission flag) continue with record + 1 (MOVE-SYSTEM §6.4, moveEndings.ts).
    The continuation's receiver needs its own placement (mat.prepareHold reports a gap without one); measure the
    parent-end -> continuation-start seam when both use the family placement."""
    by_record: dict[int, dict] = {}
    for a in kc.catalog():
        for mv in a.get("moves") or []:
            by_record.setdefault(int(mv["record"]), {})[mv["role"]] = a
    by_file = {v: k for k, v in kc.file_paths().items()}
    out = []
    for mid, row in sorted(seams.items(), key=lambda kv: int(kv[0])):
        if "submission" not in row["flags"]:
            continue
        nxt = by_record.get(int(row["record"]) + 1, {})
        ca, cr = nxt.get("actor"), nxt.get("target")
        if not ca or not cr:
            out.append({"master": int(mid), "record": row["record"], "continuation": None})
            continue
        fa, fr = by_file[ca["path"]], by_file[cr["path"]]
        t, yaw = row["family_placement"]["t"], row["family_placement"]["yaw"]
        out.append({"master": int(mid), "record": row["record"], "continuation_record": int(row["record"]) + 1,
                    "files": [fa, fr], "ids": [ca["id"], cr["id"]], "catalog_placement": cr.get("placement"),
                    "family_placement": {"t": t, "yaw": yaw},
                    "actor_end_to_start_cm": kc.r(kc.world_dist(kc.P(row["actor_file"], -1), kc.P(fa, 0))),
                    "receiver_end_to_start_cm": kc.r(kc.world_dist(kc.place(kc.P(row["receiver_file"], -1), t, yaw),
                                                                   kc.place(kc.P(fr, 0), t, yaw)))})
    return out


def roster_audit(facts: dict, entry: list[dict], seams: dict) -> dict:
    kick = {str(r["master"]): r for r in entry if "master" in r}
    playable_ids = {p["id"]: p for p in facts["playable"]}
    rows, flags = [], []
    for wid, w in facts["wrestlers"].items():
        row = {"id": wid, "rosterIndex": w["rosterIndex"], "playable_as": sorted(p for p, v in playable_ids.items() if v["moveset_from"] == wid),
               "slots": {}}
        for s in (174, 175, 182, 183, 184, 185):
            mid = w["slots"][str(s)]
            if mid is None:
                row["slots"][str(s)] = None
                flags.append({"wrestler": wid, "slot": s, "issue": "empty slot"})
                continue
            m = facts["masters"][str(mid)]
            entry_row = {"master": mid, "record": m["record"], "name": m["name"], "files": [m["actor_file"], m["receiver_file"]],
                         "timing": m["actor_timing_present"] and m["receiver_timing_present"]}
            if s in kc.KICK_SLOTS:
                k = kick[str(mid)]
                entry_row["window"] = k["window"]
                entry_row["max_reach_cm"] = max(f["max_reach_cm_vs_guard"] or 0 for f in k["frames"])
                entry_row["kicker_posture_cm_min"] = min(f["kicker_posture_cm"] for f in k["frames"])
            else:
                sm = seams[str(mid)]
                cp = sm["catalog_placement"]
                entry_row["placement"] = None if cp is None else cp["status"]
                entry_row["posture_seam_cm_s14"] = [sm["posture_seam_cm"]["catcher_s14"], sm["posture_seam_cm"]["kicker_s14"]]
                entry_row["family_moved_world_seam_cm_s14"] = sm["with_family_placement"]["moved_world_seam_cm_s14"]
                if cp is None:
                    flags.append({"wrestler": wid, "slot": s, "master": mid, "receiver_file": m["receiver_file"],
                                  "issue": "missing receiver placement"})
                else:
                    wc = sm["with_catalog_placement"]
                    entry_row["moved_world_seam_cm_s14"] = wc["moved_world_seam_cm_s14"]
                    if wc["moved_world_seam_cm_s14"] > HIGH_SEAM_CM:
                        flags.append({"wrestler": wid, "slot": s, "master": mid, "receiver_file": m["receiver_file"],
                                      "issue": f"high start seam {wc['moved_world_seam_cm_s14']} cm ({cp['status']})"})
                    if cp["status"] == "hypothesis":
                        flags.append({"wrestler": wid, "slot": s, "master": mid, "receiver_file": m["receiver_file"],
                                      "issue": "hypothesis placement"})
            if not entry_row["timing"]:
                flags.append({"wrestler": wid, "slot": s, "master": mid, "issue": "missing timing"})
            row["slots"][str(s)] = entry_row
        rows.append(row)
    def summarize(ids):
        sub = [f for f in flags if f["wrestler"] in ids]
        by_issue = {}
        for f in sub:
            key = f["issue"].split(" (")[0] if f["issue"].startswith("high start seam") else f["issue"]
            key = "high start seam" if key.startswith("high start seam") else key
            by_issue.setdefault(key, set()).add(f["wrestler"])
        return {k: sorted(v) for k, v in sorted(by_issue.items())}
    playable_sources = sorted({p["moveset_from"] for p in facts["playable"]})
    return {"rows": rows, "flags": flags, "summary_64": summarize(set(facts["wrestlers"])),
            "summary_23_by_moveset_source": summarize(set(playable_sources))}


def final(w: Path) -> None:
    facts = kc.read_json(w / "facts.json")
    coarse = kc.read_json(w / "fit_coarse.json")
    fine = kc.read_json(w / "fit_fine.json")
    best, cands = pick(fine, facts)
    t_round = [round(best["t"][0], 2), 0.0, round(best["t"][2], 2)]
    yaw_round = round(best["yaw"] * 2) / 2
    tc, yc = t_round, yaw_round
    fus = followup_masters(facts)
    uses = playable_uses(facts)
    # Reference placements reported for comparison.
    likely = {mid: placement_of(m) for mid, m in fus.items() if placement_of(m)}
    implied = {}
    for mid, m in fus.items():
        p = placement_of(m)
        if p is None:
            continue
        a, rcv = m["actor_file"], m["receiver_file"]
        if m["kicker_is_actor"]:
            kw, cw = kc.P(a, 0), kc.place(kc.P(rcv, 0), p[0], p[1])
        else:
            cw, kw = kc.P(a, 0), kc.place(kc.P(rcv, 0), p[0], p[1])
        yc_, tc_, _ = kc.rigid_fit(kc.P(C, 14), cw)
        yk_, tk_, _ = kc.rigid_fit(kc.P(K, 14), kw)
        t_, y_ = compose((yc_, tc_), (yk_, tk_))
        implied[mid] = {"name": m["name"], "status": p[2], "catalog": {"t": p[0], "yaw": p[1]},
                        "implied_catch": {"t": kc.r(t_, 3), "yaw": kc.r(kc.wrap(y_), 1)},
                        "grid": lookup(coarse, round(round(kc.wrap(y_) % 360 / 2.5) * 2.5, 4),
                                       round(round(t_[0] / 0.025) * 0.025, 4), round(round(t_[2] / 0.025) * 0.025, 4))}
    reference_points = {
        "yaw180_likely_cluster": {"t": [0.1, 0.0, 1.1], "yaw": 180.0},
        "yaw180_foot_in_torso": {"t": [0.0, 0.0, 1.0], "yaw": 180.0},
        "yaw180_right_side": {"t": [-0.175, 0.0, 1.0], "yaw": 180.0},
        "ridge_lowest_yaw": None,
    }
    for k, v in reference_points.items():
        if v:
            v["grid"] = lookup(coarse, v["yaw"], v["t"][0], v["t"][2])
            v["mean_moved_seam_cm"] = kc.r(mean_moved_seam(fus, uses, v["t"], v["yaw"]))
    two = [(y, x, z) for y, x, z, per in coarse["rows"] if classify(per)["clean"] and classify(per)["both_hands"]]
    if two:
        y, x, z = min(two, key=lambda c: (abs(c[0] - 180), c[2]))
        reference_points["ridge_lowest_yaw"] = {"t": [x, 0.0, z], "yaw": y, "grid": lookup(coarse, y, x, z),
                                                "mean_moved_seam_cm": kc.r(mean_moved_seam(fus, uses, [x, 0, z], y))}
    # Contact metrics at the recommended placement.
    Kp = kc.place(kc.P(K), tc, yc)
    Cp = kc.P(C)
    contact = []
    for s in range(15):
        contact.append({"sample": s,
                        "ankle_to_left_fingers_cm": kc.r(np.linalg.norm(Kp[s, kc.RF] - Cp[s, kc.LFI]) * 100),
                        "ankle_to_right_fingers_cm": kc.r(np.linalg.norm(Kp[s, kc.RF] - Cp[s, kc.RFI]) * 100),
                        "shin_to_left_hand_cm": kc.r(kc.seg_point_dist(Cp[s, kc.LH], Kp[s, kc.RLL], Kp[s, kc.RF]) * 100),
                        "shin_to_right_hand_cm": kc.r(kc.seg_point_dist(Cp[s, kc.RH], Kp[s, kc.RLL], Kp[s, kc.RF]) * 100),
                        "pelvis_distance_cm": kc.r(np.linalg.norm((Kp[s, 0] - Cp[s, 0])[[0, 2]]) * 100),
                        "kicker_support_foot_y_cm": kc.r(Kp[s, kc.LF, 1] * 100, 1),
                        "catcher_feet_y_cm": [kc.r(Cp[s, kc.LF, 1] * 100, 1), kc.r(Cp[s, kc.RF, 1] * 100, 1)]})
    entry = kick_entry(facts, tc, yc)
    seams = followup_seams(facts, tc, yc)
    audit = roster_audit(facts, entry, seams)
    result = {
        "fit": {"rule": __doc__.split("Placement rule")[1].split("\n\"\"\"")[0].strip(),
                "coarse": {"grid": {k: [float(v[0]), float(v[-1]), float(v[1] - v[0])] for k, v in COARSE.items()},
                           "ridge": ridge_summary(coarse)},
                "fine": {"rows": len(fine["rows"]), "valid_two_hand": len(cands),
                         "best": {"t": kc.r(best["t"], 4), "yaw": best["yaw"], "mean_moved_seam_cm": kc.r(best["cost_cm"])}},
                "recommended": {"t": t_round, "yaw": yaw_round, "mean_moved_seam_cm": kc.r(mean_moved_seam(fus, uses, tc, yc)),
                                "status": "hypothesis"},
                "reference_points": reference_points, "implied_by_followup_placements": implied},
        "clips": {str(C): clip_descriptor(C), str(K): clip_descriptor(K),
                  "pair_loop_wrap_cm": {"catcher": kc.r(kc.raw_dist(kc.P(C, 14), kc.P(C, 0))),
                                        "kicker": kc.r(kc.raw_dist(kc.P(K, 14), kc.P(K, 0)))}},
        "contact_at_recommended": contact,
        "record170": record170(facts),
        "guard_entry": guard_entry(),
        "kick_entry": entry,
        "followups": seams,
        "hold_continuations": hold_continuations(facts, seams),
        "audit": audit,
    }
    kc.write_json(w / "measure.json", result)
    write_validation_spec(w, tc, yc, seams)
    print(f"final: recommended {t_round} / {yaw_round} deg (fine best {kc.r(best['t'], 4)} / {best['yaw']}), "
          f"{len(cands)} valid fine candidates, {len(audit['flags'])} audit flags")


def write_validation_spec(w: Path, tc, yc, seams: dict) -> None:
    """Overlap spec: the catch pair on all 15 samples at the recommended placement; every follow-up's first sample
    at its catalog, family and continuity placements (catcher body first, kicker body second)."""
    S = kc.Spec("validate")
    for s in range(15):
        S.tile("catch", f"catch_s{s:02d}", "top", f"catch sample {s}",
               [S.body(f"c{s}", C, s), S.body(f"k{s}", K, s, tc, yc, kc.KICKER_C)])
    for mid, row in seams.items():
        a, rcv = row["actor_file"], row["receiver_file"]
        variants = [("family", row["family_placement"]["t"], row["family_placement"]["yaw"]),
                    ("continuity", row["continuity_placement"]["t"], row["continuity_placement"]["yaw"])]
        if row["catalog_placement"]:
            variants.insert(0, ("catalog", row["catalog_placement"]["t"], row["catalog_placement"]["yaw"]))
        for label, t, yaw in variants:
            if row["kicker_is_actor"]:
                # Slot 182: the kicker actor stays at tc/yc; the catcher receiver is placed against him.
                kb = S.body(f"fk{mid}{label}", a, 0, tc, yc, kc.KICKER_C)
                cverts = kc.place(kc.place(kc.rt.clip_mesh(kc.clip(rcv), 0), t, yaw), tc, yc)
                S.arrays[f"fc{mid}{label}"] = np.asarray(cverts, np.float32)
                cb = {"key": f"fc{mid}{label}", "tris": S.tris(rcv), "color": list(kc.CATCHER_C), "wire": False,
                      "file": rcv, "sample": 0}
            else:
                cb = S.body(f"fc{mid}{label}", a, 0)
                kb = S.body(f"fk{mid}{label}", rcv, 0, t, yaw, kc.KICKER_C)
            S.tile("followups", f"fu_{mid}_{label}", "top", f"{row['name']} {label}", [cb, kb])
    S.write(w)


MOVE_STEP = 2


def write_moves_spec(w: Path, seams: dict) -> None:
    """Whole-move overlap spec: every follow-up pair over its played samples (every MOVE_STEP-th sample and the last;
    the shorter clip holds its final sample) at its catalog, family and continuity placements. The catcher
    role is always the first body: for 183-185 the actor at the origin; for 182 the receiver placed against the
    kicker actor at the origin."""
    S = kc.Spec("moves")
    for mid, row in seams.items():
        a, rcv = row["actor_file"], row["receiver_file"]
        n = max(kc.clip(a)["samples"], kc.clip(rcv)["samples"])
        samples = sorted(set(range(0, n, MOVE_STEP)) | {n - 1})
        variants = [("family", row["family_placement"]["t"], row["family_placement"]["yaw"]),
                    ("continuity", row["continuity_placement"]["t"], row["continuity_placement"]["yaw"])]
        if row["catalog_placement"]:
            variants.insert(0, ("catalog", row["catalog_placement"]["t"], row["catalog_placement"]["yaw"]))
        for label, t, yaw in variants:
            for s in samples:
                if row["kicker_is_actor"]:
                    cb = S.body(f"m{mid}{label}{s}c", rcv, s, t, yaw)
                    kb = S.body(f"m{mid}{label}{s}k", a, s, color=kc.KICKER_C)
                else:
                    cb = S.body(f"m{mid}{label}{s}c", a, s)
                    kb = S.body(f"m{mid}{label}{s}k", rcv, s, t, yaw, kc.KICKER_C)
                S.tile(f"{mid}_{label}", f"{mid}__{label}__{s:03d}", "top", f"{row['name']} {label} s{s}", [cb, kb])
    S.write(w)


def main():
    stage, w = sys.argv[1], Path(sys.argv[2])
    if stage == "moves":
        write_moves_spec(w, kc.read_json(w / "measure.json")["followups"])
        return
    {"prefit": prefit, "refine": refine, "final": final}[stage](w)


if __name__ == "__main__":
    main()
