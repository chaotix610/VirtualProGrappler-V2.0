"""Placements, seams, BVH sweep specs and the objective likely/hypothesis rules for the 71 remaining ground receivers.

    python3 -I -B measure.py fit  <work_dir>   # enum.json -> static seams + round-1 sweep specs (openers, reversals)
    python3 -I -B measure.py cont <work_dir>   # round-1 contact -> opener distance -> continuity fits + round-2 specs
    python3 -I -B measure.py read <work_dir>   # round-2 contact -> measure.json, proposed.json (the spec's contract)

Method (ground-grapples and continuation-seams packets, unchanged):
* Opener: the receiver is swept along +Z at the class yaw (CLASS, matRules.groundClassPlacement as integrated) over
  0.20 .. 1.90 m, 24 samples from frame 0 to the last drawn frame; Blender BVH overlap, torso depth and the actor's
  hand/forearm/foot/shin gaps (blender_tool.py of the continuation-seams packet, run headless).
* Continuation: GG-D2 hand-off. The actor loop starts on the opener's drawn pelvis (Mat.prepareHold rebase); its yaw
  keeps the opener's end turn unless the edge is listed in pairedHandoffs (CS-D3 undo). The receiver placement is the
  closed-form rigid fit of the continuation's first receiver pose onto the opener receiver's last drawn pose
  (common.continuity_placement), checked for contact over the whole loop.
* Reversal-folder masters 12100-12130 (slots 252-255): their clips share one authored frame (role-swapped frame 0
  poses coincide at identity), so identity is the measured placement; a 3-DOF grid around it checks contact.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from gm_common import *  # noqa: E402,F403

SAMPLES = LOOP_SAMPLES = 24  # CS packet: 24 samples for openers and continuation loops
REV_GRID = [[y, x, z] for y in (-10.0, -5.0, 0.0, 5.0, 10.0) for x in (-0.1, 0.0, 0.1) for z in (-0.1, 0.0, 0.1)]
SHARED_FRAME = {12100: 12110, 12120: 12130}  # role-swapped pairs authored in one frame
# Objective rules (every one must hold for `likely`; the first failing rule is recorded as the reason).
RULES = {
    "O1": "opener contact at the catalog distance: limb within 3 cm in >= 60 % of samples and torso depth <= 10 cm",
    "O2": "start snap |catalog z - class z| <= 0.20 m (RNC 246 precedent, GG packet: 1.30 m against class 1.10 m)",
    "O3": "kneel 12168 last pose -> actor frame 0 <= 15 cm and class lying loop -> receiver frame 0 <= 10 cm "
          "(pelvis-relative mean joint distance after best yaw)",
    "C1": "continuation loop contact at the fitted placement: limb within 3 cm in 100 % of samples, depth <= 10 cm",
    "C2": "hand-off seams under the GG-D2 rebase: actor and receiver <= 10 cm (world mean joint distance)",
    "C3": "every opener the continuation rests on is `likely` (giant159-kc / continuation-seams status rule)",
    "R1": "reversal-folder pair: shared-frame residual <= 5 cm and identity contact as O1",
    "F1": "file identity, actor path and timing rows present for both members",
}
LIMB_O, LIMB_C, DEPTH, SNAP, ENTRY_A, ENTRY_R, SEAM = 60.0, 100.0, 10.0, 0.20, 15.0, 10.0, 10.0


def lerp(lo, hi, n):
    return sorted({int(round(v)) for v in np.linspace(lo, hi, n)})


def end_state(code: int) -> int:
    """moveEndings.endState (actor/receiver end code -> numeric state)."""
    if 20 <= code <= 47:
        return 49
    return {0: 48, 1: 48, 2: 48, 13: 48, 49: 48, 3: 51, 4: 50, 7: 24, 8: 24, 10: 52}.get(code, 1)


def best_lying(fid, f):
    pm = posture_match(fid, f)
    k = min(POSTURE, key=lambda n: pm[n])
    return k, pm[k], pm


def timing_row(fid):
    t = c.timing(fid)
    return {"length": t["length"], "played": t["played"], "end_code": t["endCode"], "end_state": end_state(t["endCode"]),
            "end_turn_deg": round(t["endTurn"], 2), "source": t["source"]}


def opener_placement(u, z=None):
    if u["slot"] in NOT_PLAYED:
        return [0.0, 0.0, 0.0], 0.0
    z0, y0 = CLASS[SLOT_CLASS[u["slot"]]]
    return [0.0, 0.0, z0 if z is None else z], y0


def part2(pa, pr, ca, cr, ot, oy, turn_kept):
    """GG-D2 hand-off from the opener (actor at the origin, yaw 0) into the continuation loop."""
    last = last_of(pa, pr)
    A, R = P(pa, last), c.place(P(pr, last), ot, oy)
    ya = c.timing(pa)["endTurn"] if turn_kept else 0.0
    b = cs.base(A, P(ca, 0), ya)
    t, yaw, res = c.continuity_placement(cr, R, b, ya)
    rt, ry = c.rounded(t, yaw)
    return {"t": rt, "yaw": ry, "fit": {"t": [round(v, 4) for v in t], "yaw": round(yaw, 2), "residual_cm": round(res, 2)},
            "actor_yaw_deg": round(ya, 2), "rebase": [round(float(v), 4) for v in b],
            "actor_seam_cm": round(c.world_dist(c.place(P(ca, 0), b, ya), A), 2),
            "receiver_seam_cm": round(c.world_dist(placed(cr, 0, b, ya, rt, ry), R), 2)}


def registered(ca, pa):
    src = (REPO / "src/data/combat/pairedHandoffs.ts").read_text()
    return f"[{ca}," in src and str(pa) in src.split(f"[{ca},", 1)[1].split("])]", 1)[0]


def contact(row):
    """Contact summary of one sweep candidate (continuation-seams packet measure.contact)."""
    per = row[3]
    G = np.array([p[3] for p in per])
    return {"yaw": row[0], "tx": row[1], "tz": row[2],
            "both_hands_pct": round(float(np.mean(G[:, :2].max(1) <= JOINTS3) * 100), 1),
            "one_hand_pct": round(float(np.mean(G[:, :2].min(1) <= JOINTS3) * 100), 1),
            "limb_pct": round(float(np.mean(G.min(1) <= JOINTS3) * 100), 1), "min_gap_cm": round(float(G.min()), 2),
            "max_pairs": int(max(p[0] for p in per)), "max_torso_pairs": int(max(p[1] for p in per)),
            "max_depth_cm": round(float(max(p[2] for p in per)), 2),
            "mean_depth_cm": round(float(np.mean([p[2] for p in per])), 2)}


def sweep_out(w, name):
    return {(r[0], r[1], r[2]): contact(r) for r in read_json(w / f"{name}_out.json")["rows"]}


def at(table, yaw, tx, tz):
    return table[min(table, key=lambda k: abs(c.wrap(k[0] - yaw)) + abs(k[1] - tx) + abs(k[2] - tz))]


def passes(ct, limb):
    return ct["limb_pct"] >= limb and ct["max_depth_cm"] <= DEPTH


# ----------------------------------------------------------------------------- stage 1

def unit_static(u):
    pa, pr = u["files"]
    ot, oy = opener_placement(u)
    last = last_of(pa, pr)
    row = {"master": u["master"], "name": u["name"], "slot": u["slot"], "kind": u["kind"], "flags": u["flags"],
           "class": u["class"], "files": [pa, pr], "last_frame": last,
           "timing": {str(pa): timing_row(pa), str(pr): timing_row(pr)},
           "class_placement": {"t": ot, "yaw": oy}}
    if u["slot"] not in NOT_PLAYED:
        cls = SLOT_CLASS[u["slot"]]
        row["entry"] = {"kneel_to_actor_cm": round(c.yaw_fit(P(KNEEL, -1), P(pa, 0))[0], 2),
                        "posture_loop": POSTURE[cls[1]],
                        "loop_to_receiver_cm": round(c.yaw_fit(P(POSTURE[cls[1]], 0), P(pr, 0))[0], 2)}
    else:
        mate = SHARED_FRAME.get(u["master"]) or next(k for k, v in SHARED_FRAME.items() if v == u["master"])
        ma = c.masters()[mate]
        fa, fr = int(ma["attacker_anim_file"]), int(ma["receiver_anim_file"])
        row["shared_frame"] = {"mate_master": mate, "mate_files": [fa, fr],
                               "actor0_vs_mate_receiver0_cm": round(c.world_dist(P(pa, 0), P(fr, 0)), 2),
                               "receiver0_vs_mate_actor0_cm": round(c.world_dist(P(pr, 0), P(fa, 0)), 2),
                               "start_vs_kneel_cm": round(c.yaw_fit(P(KNEEL, -1), P(pa, 0))[0], 2),
                               "receiver_start_best_lying": best_lying(pr, 0)[:2]}
    # Release ends: where each member lands, and the rise it plays next.
    if u["kind"] == "release":
        La, Lr = last_of(pa), last_of(pr)
        k, d, _ = best_lying(pr, Lr)
        row["release_end"] = {
            "actor_end_state": end_state(c.timing(pa)["endCode"]),
            "actor_last_vs_stance_cm": round(c.yaw_fit(P(STANCE, 0), P(pa, La))[0], 2),
            "actor_last_vs_kneel_rise_cm": round(c.yaw_fit(P(KNEEL_RISE, 0), P(pa, La))[0], 2),
            "actor_last_best_lying": list(best_lying(pa, La)[:2]),
            "receiver_end_state": end_state(c.timing(pr)["endCode"]), "receiver_last_best_lying": [k, round(d, 2)]}
    bodies = [c.place(P(pa)[:last + 1], [0, 0, 0], 0.0), c.place(P(pr)[:last + 1], ot, oy)]
    anchor = c.place(P(pr, 0), ot, oy)[0]
    row["reach_m"] = round(footprint(bodies, last, anchor), 3)
    if u.get("continuation_files"):
        ca, cr = u["continuation_files"]
        tl = c.timing(ca)
        row["continuation"] = {"files": [ca, cr], "timing": {str(ca): timing_row(ca), str(cr): timing_row(cr)},
                               "opener_end_turn_deg": round(c.timing(pa)["endTurn"], 2),
                               "edge_registered": registered(ca, pa),
                               "loop_closure_cm": [round(c.world_dist(P(f, last_of(f)), P(f, 0)), 2) for f in (ca, cr)],
                               "loop_rise": {"kneel_rise_min_cm": round(min(c.yaw_fit(P(KNEEL_RISE, 0), P(ca, f))[0]
                                                                            for f in range(0, tl["length"], 2)), 2),
                                             "receiver_best_lying": list(best_lying(cr, 0)[:2])}}
    return row


def fit(w: Path) -> None:
    enum = read_json(w / "enum.json")
    units = [unit_static(u) for u in enum["units"]]
    names = []
    for u, s in zip(enum["units"], units):
        pa, pr = u["files"]
        name = f"op{u['master']}"
        samples = lerp(0, s["last_frame"], SAMPLES)
        if u["slot"] in NOT_PLAYED:
            cands = REV_GRID
        else:
            _, y0 = opener_placement(u)
            cands = [[y0, 0.0, z] for z in GRID]
        cs.sweep_spec(w, name, pa, pr, samples, cands)
        names.append(name)
    write_json(w / "measure_fit.json", {"rules": RULES, "units": units})
    (w / "sweeps1.txt").write_text("\n".join(names) + "\n")
    print(f"fit: {len(units)} units, {len(names)} round-1 sweeps")


# ----------------------------------------------------------------------------- stage 2

WINDOW = [round(0.05 * k, 2) for k in range(-4, 5)]  # class distance +- 0.20 m (O2)
WIDE = [[y, x, round(0.1 * k, 1)] for y in (0.0, 180.0) for x in (-0.4, -0.2, 0.0, 0.2, 0.4) for k in range(-4, 20)]


def window(u):
    if u["slot"] in NOT_PLAYED:
        return [0.0]
    z0 = CLASS[SLOT_CLASS[u["slot"]]][0]
    return [round(z0 + d, 2) for d in WINDOW if 0.2 <= z0 + d <= 1.9]


def reviewed_z(u):
    """Distance of an opener receiver that is already `likely` (Armbar 01 15738, Eye Gouge 15900), else None."""
    p = c.placement(u["files"][1])
    return round(float(p[0][2]), 2) if p and p[2] == "likely" else None


def turn_mode(s):
    co = s["continuation"]
    return "undone" if co["edge_registered"] or abs(co["opener_end_turn_deg"]) >= 0.05 else "kept"


def cont(w: Path) -> None:
    """Continuity fits at every opener distance of the window, round-2 loop sweeps, and wide opener sweeps where no
    distance of the window passes O1."""
    enum = read_json(w / "enum.json")
    m = read_json(w / "measure_fit.json")
    names, plan = [], {}
    for u, s in zip(enum["units"], m["units"]):
        table = sweep_out(w, f"op{u['master']}")
        if u["slot"] not in NOT_PLAYED and not any(passes(at(table, opener_placement(u, z)[1], 0.0, z), LIMB_O) for z in window(u)):
            pa, pr = u["files"]
            cs.sweep_spec(w, f"wide{u['master']}", pa, pr, lerp(0, s["last_frame"], SAMPLES), WIDE)
            names.append(f"wide{u['master']}")
        if not u.get("continuation_files"):
            continue
        pa, pr = u["files"]
        ca, cr = u["continuation_files"]
        mode = turn_mode(s)
        s["continuation"]["mode"] = mode
        fits = {}
        for z in window(u):
            ot, oy = opener_placement(u, z)
            fits[str(z)] = part2(pa, pr, ca, cr, ot, oy, mode == "kept")
            plan.setdefault(cr, {"ca": ca, "cands": []})["cands"].append([fits[str(z)]["yaw"], *fits[str(z)]["t"][::2]])
        s["continuation"]["fits"] = fits
        now = c.placement(cr)
        if now and now[2] == "likely":  # reviewed continuation row: also sweep the row itself
            plan[cr]["cands"].append([c.norm_yaw(now[1]), round(now[0][0], 2), round(now[0][2], 2)])
    for cr, p in sorted(plan.items()):
        ca = p["ca"]
        cands = [list(x) for x in dict.fromkeys(tuple(v) for v in p["cands"])]
        cs.sweep_spec(w, f"cont{cr}", ca, cr, lerp(0, last_of(ca, cr), LOOP_SAMPLES), cands)
        names.append(f"cont{cr}")
    write_json(w / "measure_fit.json", m)
    (w / "sweeps2.txt").write_text("\n".join(names) + "\n")
    print(f"cont: {len(names)} round-2 sweeps")


# ----------------------------------------------------------------------------- stage 3

def seam_with(pa, pr, ca, cr, ot, oy, kept, t, yaw):
    """Receiver hand-off seam (cm) when the edge uses a given continuation placement (shared catalog row)."""
    last = last_of(pa, pr)
    A, R = P(pa, last), c.place(P(pr, last), ot, oy)
    ya = c.timing(pa)["endTurn"] if kept else 0.0
    b = cs.base(A, P(ca, 0), ya)
    return round(c.world_dist(placed(cr, 0, b, ya, t, yaw), R), 2)


def choose(u, s, otab, ctab):
    """Opener distance: (1) nearest the reviewed distance / class distance where the opener (O1) and, for a hold, its
    continuation loop (C1, C2) both pass; (2) else nearest where the opener passes; (3) else best opener contact in the
    window. A reviewed opener keeps its distance unless (1) finds a distance for the pair."""
    zs = window(u)
    z_ref = reviewed_z(u)
    z0 = 0.0 if u["slot"] in NOT_PLAYED else CLASS[SLOT_CLASS[u["slot"]]][0]
    yaw = opener_placement(u)[1]
    o = {z: at(otab, yaw, 0.0, z) for z in zs}
    cc = {}
    if ctab is not None:
        for z in zs:
            g = s["continuation"]["fits"][str(z)]
            cc[z] = at(ctab, g["yaw"], g["t"][0], g["t"][2])
    ok_c = {z: (ctab is None) or (passes(cc[z], LIMB_C) and max(s["continuation"]["fits"][str(z)]["actor_seam_cm"],
                                                                s["continuation"]["fits"][str(z)]["receiver_seam_cm"]) <= SEAM)
            for z in zs}
    ref = z0 if z_ref is None else z_ref
    near = lambda pool: min(pool, key=lambda z: (abs(z - ref), z))  # noqa: E731
    both = [z for z in zs if passes(o[z], LIMB_O) and ok_c[z]]
    if z_ref is not None:
        if ok_c.get(z_ref):
            return z_ref, "reviewed distance (pair passes)", o, cc
        if both:
            return near(both), "reviewed opener moves: nearest distance where the pair passes", o, cc
        return z_ref, "reviewed distance kept (no distance passes for the pair)", o, cc
    if both:
        return near(both), "class" if near(both) == z0 else "nearest distance where the pair passes", o, cc
    only = [z for z in zs if passes(o[z], LIMB_O)]
    if only:
        return near(only), "nearest distance where the opener passes (continuation fails)", o, cc
    best = min(zs, key=lambda z: (violation(o[z]), abs(z - ref), z))
    return best, "smallest O1 violation in the window (no distance passes)", o, cc


def violation(ct):
    """How far a candidate misses O1: depth above 10 cm plus the limb shortfall below 60 % (10 % ~ 1 cm)."""
    return round(max(0.0, ct["max_depth_cm"] - DEPTH) + max(0.0, LIMB_O - ct["limb_pct"]) / 10, 3)


def same_row(a_t, a_y, b_t, b_y):
    return abs(a_t[0] - b_t[0]) <= 0.005 and abs(a_t[2] - b_t[2]) <= 0.005 and abs(c.wrap(a_y - b_y)) <= 0.25


def read(w: Path) -> None:
    enum = read_json(w / "enum.json")
    m = read_json(w / "measure_fit.json")
    rec = {r["file"]: r for r in enum["receivers"]}
    names2 = set((w / "sweeps2.txt").read_text().split())
    status, placements, reasons, fitted, units = {}, {}, {}, [], []
    for u, s in zip(enum["units"], m["units"]):
        pa, pr = u["files"]
        otab = sweep_out(w, f"op{u['master']}")
        hold = bool(u.get("continuation_files"))
        ctab = sweep_out(w, f"cont{u['continuation_files'][1]}") if hold else None
        z, why, o, cc = choose(u, s, otab, ctab)
        ot, oy = opener_placement(u, z)
        ct = at(otab, oy, ot[0], ot[2])
        s["opener_choice"] = {"z": z, "why": why, "class_z": None if u["slot"] in NOT_PLAYED else CLASS[SLOT_CLASS[u["slot"]]][0],
                              "reviewed_z": reviewed_z(u)}
        s["opener_contact"] = ct
        s["opener_curve"] = [[k[2], v["limb_pct"], v["one_hand_pct"], v["both_hands_pct"], v["max_depth_cm"]]
                             for k, v in sorted(otab.items(), key=lambda kv: kv[0][2])] if u["slot"] not in NOT_PLAYED else None
        if u["slot"] in NOT_PLAYED:
            ranked = sorted(otab.values(), key=lambda v: (not passes(v, LIMB_O), abs(v["yaw"]) / 5 + (abs(v["tx"]) + abs(v["tz"])) * 10,
                                                          v["yaw"], v["tx"], v["tz"]))
            s["grid_best"] = ranked[:3]
            s["grid_passing"] = sum(passes(v, LIMB_O) for v in otab.values())
        if f"wide{u['master']}" in names2:
            wt = sweep_out(w, f"wide{u['master']}")
            s["wide"] = {"candidates": len(wt), "passing": sum(passes(v, LIMB_O) for v in wt.values()),
                         "nearest_passing": sorted((v for v in wt.values() if passes(v, LIMB_O)), key=lambda v: (
                             abs(v["tx"]) + abs(v["tz"] - s["opener_choice"]["class_z"]) + (0 if v["yaw"] == oy else 9), v["tz"], v["tx"]))[:5]}
        fails = []
        if not passes(ct, LIMB_O):
            fails.append("O1")
        if u["slot"] in NOT_PLAYED:
            sf = s["shared_frame"]
            if max(sf["actor0_vs_mate_receiver0_cm"], sf["receiver0_vs_mate_actor0_cm"]) > 5.0:
                fails.append("R1")
        else:
            if abs(z - CLASS[SLOT_CLASS[u["slot"]]][0]) > SNAP + 1e-9:
                fails.append("O2")
            if s["entry"]["kneel_to_actor_cm"] > ENTRY_A or s["entry"]["loop_to_receiver_cm"] > ENTRY_R:
                fails.append("O3")
        r = rec.get(pr)
        if r and not (r["actor_path_matches"] and all(r["timing_rows"].values())):
            fails.append("F1")
        z_ref = reviewed_z(u)
        if z_ref is not None:  # reviewed opener row: kept `likely` at its distance, or moved by the joint scan
            s["opener_rules_at_reviewed_distance"] = fails
            opener_ok = True
            if z != z_ref:
                s["opener_row_change"] = {"from": [0.0, 0.0, z_ref], "to": ot}
                placements[pr], status[pr], reasons[pr] = (ot, oy), "likely" if not fails else "hypothesis", fails
                opener_ok = not fails
        else:
            opener_ok = not fails
            placements[pr], status[pr], reasons[pr] = (ot, oy), "likely" if opener_ok else "hypothesis", fails
        s["opener_rules_failed"] = fails
        if hold:
            ca, cr = u["continuation_files"]
            co = s["continuation"]
            kept = co["mode"] == "kept"
            g = co["fits"][str(z)]
            cct = cc[z]
            co["contact"] = cct
            co["curve"] = [[float(zz), cc[float(zz)]["limb_pct"], cc[float(zz)]["one_hand_pct"], cc[float(zz)]["both_hands_pct"],
                            cc[float(zz)]["max_depth_cm"], f["t"], f["yaw"]] for zz, f in co["fits"].items()]
            cf = [] if opener_ok else ["C3"]
            if not passes(cct, LIMB_C):
                cf.append("C1")
            if g["actor_seam_cm"] > SEAM or g["receiver_seam_cm"] > SEAM:
                cf.append("C2")
            co["rules_failed"] = cf
            undo = co["mode"] == "undone" and not co["edge_registered"]
            edge = {"continuation": ca, "parent": pa, "t": g["t"], "yaw": g["yaw"], "fails": cf, "needs_turn_undo": undo}
            now = c.placement(cr)
            row = placements.get(cr) or ((now[0], now[1]) if cr not in rec and now else None)
            if row is None:  # this edge defines the continuation's catalog row
                placements[cr], status[cr], reasons[cr] = (g["t"], g["yaw"]), "likely" if not cf else "hypothesis", cf
                co["catalog_row"] = "defines"
                if undo:
                    fitted.append({**edge, "null": True})
            else:
                rt = [round(float(row[0][0]), 2), 0.0, round(float(row[0][2]), 2)]
                seam = seam_with(pa, pr, ca, cr, ot, oy, kept, rt, row[1])
                shared_ct = at(ctab, c.norm_yaw(row[1]), rt[0], rt[2])
                co["shared_row"] = {"t": rt, "yaw": row[1], "receiver_seam_cm": seam, "contact": shared_ct}
                if same_row(rt, row[1], g["t"], g["yaw"]) or (seam <= SEAM and passes(shared_ct, LIMB_C)):
                    co["catalog_row"] = "shares"
                    if undo:
                        fitted.append({**edge, "null": True})
                else:
                    co["catalog_row"] = "per-edge override"
                    fitted.append(edge)
                if cr in status and cf and status[cr] == "likely":
                    status[cr], reasons[cr] = "hypothesis", sorted(set(reasons[cr]) | set(cf))
        units.append(s)
    missing = set(rec) - set(placements)
    assert not missing, f"receivers without a proposal: {sorted(missing)}"
    rows = []
    for fid in sorted(placements):
        t, yaw = placements[fid]
        r = rec.get(fid)
        e = c.entry(fid)
        today = c.placement(fid)
        rows.append({"id": e["id"], "path": e["path"], "file": fid, "name": e.get("name", ""),
                     "folder": r["folder"] if r else "reviewed opener (row change)",
                     "placement": catalog_placement(t, yaw, status[fid]), "rules_failed": reasons[fid],
                     "status_today": today[2].split(":")[0] if today else None})
    played = {u["master"] for u in enum["units"] if u["slot"] not in NOT_PLAYED and u.get("continuation_files")}
    cont_parents = sorted(set(enum["hold_parents_missing"]) & played)
    fitted_rows = [{"continuation": f["continuation"], "parent": f["parent"],
                    "placement": None if f.get("null") else [round(f["t"][0] * 100), round(f["t"][2] * 100), f["yaw"]],
                    "turn_undo": f["needs_turn_undo"], "fails": f["fails"]} for f in fitted]
    proposed = {"rows": rows, "fitted": fitted_rows, "continuation_parents": cont_parents,
                "source_edits": source_edits(units)}
    write_json(w / "measure.json", {"rules": RULES, "thresholds": {"opener_limb_pct": LIMB_O, "loop_limb_pct": LIMB_C,
                                    "depth_cm": DEPTH, "snap_m": SNAP, "kneel_entry_cm": ENTRY_A,
                                    "lying_entry_cm": ENTRY_R, "handoff_seam_cm": SEAM, "contact_cm": JOINTS3},
                                    "units": units})
    write_json(w / "proposed.json", proposed)
    n = {k: sum(1 for r in rows if r["placement"]["status"] == k) for k in ("likely", "hypothesis")}
    print(f"read: {len(rows)} rows {n}, {len(fitted_rows)} fitted edges, {len(cont_parents)} continuation parents")


def source_edits(units):
    """Text edits of the contract (each `find` must be unique in its file)."""
    edits = []
    rgs = next((s for s in units if s["master"] == 11920), None)
    # moveEndings.attackEnding forces a release actor to stance 48 unless the record says noReturnToStance or the
    # actor file is listed; the German suplex actor ends lying (code 20 -> 49) on its back.
    if rgs and rgs["release_end"]["actor_end_state"] == 49 and rgs["release_end"]["actor_last_best_lying"][1] <= 15.0:
        edits.append({"file": "src/game/combat/moveEndings.ts", "decision": "GM-D6",
                      "find": "  14897, 14928, 15724,\n]);",
                      "replace": "  14897, 14928, 15724,\n  // UNVERIFIED: GROUND-MOVES-REMAINING-SPEC GM-D6.\n  16500,\n]);"})
    return edits


if __name__ == "__main__":
    {"fit": fit, "cont": cont, "read": read}[sys.argv[1]](Path(sys.argv[2]))
