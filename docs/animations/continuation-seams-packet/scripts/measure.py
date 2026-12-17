"""Seams, continuity fits, proposed rows and Blender sweep specs (pure Python + numpy).

    python3 -I -B measure.py fit  <work_dir>   # reads today.json (probe), writes measure.json, proposed.json, sweeps
    python3 -I -B measure.py read <work_dir>   # reads the sweep outputs, writes sweeps.json and checks the decisions

Part A walks the engine's own edge list (probe.test.ts) and models the hand-off of mat.ts: the actor keeps its body
position and the opener's end turn (today), or starts on the drawn pelvis without it (proposed); the receiver is then
placed against the actor. Seams are mean joint distances (cm) between the opener's last drawn pose and the
continuation's first pose. Part B anchors the lying defender and compares the attacker's clip with the 12168 kneel.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import decisions as D  # noqa: E402
from cs_common import *  # noqa: E402,F403

GROUND_ROWS = json.loads((GG / "analysis.json").read_text())["proposed_data"]
ROW = {e["file"]: e for e in GROUND_ROWS}
AUDIT = {(r["parent_files"][0], r["files"][0]): r for r in
         json.loads((GP / "analysis.json").read_text())["continuation_actor_jump_audit"]}
JOINTS3 = 3.0  # a limb within 3 cm of the other body's surface counts as contact


def cat(fid):
    p = placement(fid)
    return np.array(p["t"]), p["yaw"]


def placed(fid, f, origin, oyaw, t, yaw):
    """Joints of a receiver placed at (t, yaw) against an actor frame."""
    return c.place(P(fid, f), np.asarray(origin, float) + c.rot_y(np.asarray(t, float), oyaw), oyaw + yaw)


def new_placement(rf, parent_actor=None, cont_actor=None):
    if (cont_actor, parent_actor) in D.OVERRIDE:
        return D.OVERRIDE[(cont_actor, parent_actor)]
    for table in (D.CONTINUATION, D.PARENT):
        if rf in table:
            return table[rf]
    return cat(rf)


# ----------------------------------------------------------------------------- Part A

def edge_row(e: dict) -> dict:
    (pa, pr), (ca, cr) = e["parent"], e["files"]
    ta, tr = c.timing(pa), c.timing(pr)
    last = min(ta["length"], tr["length"]) - 1
    A, turn = P(pa, last), ta["endTurn"]
    pt, py = cat(pr)
    R = c.place(P(pr, last), pt, py)
    o, y = c.handoff(pa, last, [0, 0, 0], 0.0, turn)
    ct, cy = cat(cr)

    def seams(origin, oyaw, t, yaw, Rw):
        return {"actor_cm": c.world_dist(c.place(P(ca, 0), origin, oyaw), A),
                "receiver_cm": c.world_dist(placed(cr, 0, origin, oyaw, t, yaw), Rw)}

    today = seams(o, y, ct, cy, R)
    rebased = seams(base(A, P(ca, 0), y), y, ct, cy, R)
    b = base(A, P(ca, 0), 0.0)
    nt, ny = new_placement(pr)
    Rn = c.place(P(pr, last), nt, ny)
    fit_t, fit_y, fit_r = c.continuity_placement(cr, Rn, b, 0.0)
    nc, nyaw = new_placement(cr, pa, ca)
    rebase = pa in D.REBASE.get(ca, [])
    audit = AUDIT.get((pa, ca), {})
    same = audit.get("same_take", {}).get("is", False)
    prop = seams(b if rebase or same else o, 0.0 if rebase or same else y, nc, nyaw, Rn)
    loop, t2 = P(ca), c.timing(ca)
    return {"parent_files": [pa, pr], "files": [ca, cr], "name": e["name"], "kind": e["kind"], "owners": len(e["owners"]),
            "owner_ids": e["owners"], "slots": e["slots"], "same_take": same,
            "ground_path": any(236 <= s[0] <= 251 for s in e["slots"]),
            "opener": {"length": ta["length"], "end_turn_deg": turn, "root_travel_cm": float(np.hypot(*(P(pa, last)[0] - P(pa, 0)[0])[[0, 2]]) * 100)},
            "loop": {"length": t2["length"], "end_turn_deg": t2["endTurn"], "receiver_end_turn_deg": c.timing(cr)["endTurn"],
                     "pelvis_travel_cm": float(np.hypot(*(loop[-1][0] - loop[0][0])[[0, 2]]) * 100),
                     "closure_cm": [c.world_dist(loop[min(t2["length"] - 1, len(loop) - 1)], loop[0]),
                                    c.world_dist(P(cr, c.timing(cr)["length"] - 1), P(cr, 0))]},
            "placement_today": placement(cr), "seam_today": today,
            "gp_d6_receiver_seam_cm": audit.get("receiver_seam_cm"),
            "seam_rebased_same_placement": rebased,
            "fit": {"t": fit_t, "yaw": fit_y, "residual_cm": fit_r},
            "proposed": {"rebase": rebase or same, "t": [float(v) for v in nc], "yaw": nyaw,
                         "override": (ca, pa) in D.OVERRIDE},
            "seam_proposed": prop}


def status_a(rf: int, rows: list[dict]) -> str:
    """Same rule as the giant159-kc packet: `likely` only when every opener placement it rests on is `likely`."""
    parents = {r["parent_files"][1] for r in rows if r["files"][1] == rf}
    ok = all(placement(p)["status"] == "likely" and p not in D.PARENT for p in parents)
    return "likely" if ok else "hypothesis"


def swap_rows(probe: dict) -> list[dict]:
    """Lock-up reversal 13295: its receiver against every base move it swaps into (reversal frame t9)."""
    scan, out = c.resolved_slots(), {}
    for w in c.playable():
        slots = scan[w["moveset_from"]]
        for s, (m, _, _) in slots.items():
            if int(c.masters()[m]["attacker_anim_file"]) != 13295 or s > 60:
                continue
            base_slot = (s - 1) // 5 * 5
            b = slots.get(base_slot)
            if not b:
                continue
            ba, br = (int(c.masters()[b[0]][k]) for k in ("attacker_anim_file", "receiver_anim_file"))
            if not ba or ba in out or c.placement(br) is None:
                continue
            t9 = c.timing(ba)["t9"]
            bt, by = cat(br)
            o, y = c.handoff(br, t9, bt, by, 0.0)
            t, yaw, res = c.continuity_placement(13296, P(ba, t9), o, y)
            seam = lambda p: c.world_dist(placed(13296, 0, o, y, *p), P(ba, t9))  # noqa: E731
            out[ba] = {"base_files": [ba, br], "t9": t9, "fit": {"t": t, "yaw": yaw, "residual_cm": res},
                       "seam_today_cm": seam(cat(13296)), "seam_proposed_cm": seam(D.PARENT[13296])}
    return [out[k] for k in sorted(out)]


def end_turn_rows(edges: list[dict]) -> list[dict]:
    out = []
    for r in edges:
        if abs(r["opener"]["end_turn_deg"]) < 0.05 and abs(r["loop"]["end_turn_deg"]) < 0.05:
            continue
        (pa, pr), (ca, cr) = r["parent_files"], r["files"]
        last = c.timing(pa)["length"] - 1
        turn = r["opener"]["end_turn_deg"]
        post, fit = c.yaw_fit(P(pa, last), P(ca, 0))
        t, y = new_placement(cr, pa, ca)
        L = c.timing(ca)["length"] - 1
        a, b = P(ca, L), c.place(P(cr, min(L, len(P(cr)) - 1)), t, y)
        bearing = math.degrees(math.atan2(*(b[0] - a[0])[[0, 2]]))
        _, stance = c.yaw_fit(a, P(STANCE, 0))
        out.append({"parent_files": [pa, pr], "files": [ca, cr], "name": r["name"], "end_turn_deg": turn,
                    "loop_end_turn_deg": r["loop"]["end_turn_deg"],
                    "opener_to_loop_pose": {"best_yaw_deg": fit, "posture_cm": post},
                    "spin_deg_per_loop_today": r["loop"]["end_turn_deg"],
                    "facing_error_to_opponent_deg": {"no_turn": abs(c.wrap(-bearing)), "turn_once": abs(c.wrap(r["loop"]["end_turn_deg"] - bearing))},
                    "stance_best_yaw_deg": stance})
    return out


# ----------------------------------------------------------------------------- Part B

def class_place(cls, table) -> tuple[float, float]:
    z, yaw = CLASS_NOW[cls]
    return (table.get(cls, z), yaw)


def inverse(z, yaw):
    """The attacker's placement in the defender's frame: yaw' = -yaw, t' = -rot(t, -yaw)."""
    t = -c.rot_y(np.array([0.0, 0.0, z]), -yaw)
    return [0.0, 0.0, round(float(t[2]), 4)], c.norm_yaw(-yaw)


def reversal_row(rf: int, slot: int) -> dict:
    cls = SLOT_CLASS[slot - 1]
    af, now = rf - 1, placement(rf)
    z, yaw = class_place(cls, D.CLASS)
    t, y = inverse(z, yaw)
    zn, _ = class_place(cls, {})
    kneel = lambda zz: placed(KNEEL, -1, [0, 0, 0], 0.0, *inverse(zz, yaw))  # noqa: E731
    last = min(c.timing(af)["length"], c.timing(rf)["length"]) - 1
    A = P(af)
    R = c.place(P(rf), t, y)
    start = A[0][0] * [1, 0, 1]
    foot = float(max(np.linalg.norm(((X - start) * [1, 0, 1]), axis=-1).max() for X in (A, R)))
    return {"slot": slot, "files": [af, rf], "name": ROW[rf]["name"], "class": list(cls), "class_z_today": zn, "class_z": z,
            "placement_today": now, "placement": {"t": t, "yaw": y},
            "attacker_start_seam_cm": {"today": c.world_dist(placed(rf, 0, [0, 0, 0], 0.0, now["t"], now["yaw"]), kneel(zn)),
                                       "proposed": c.world_dist(R[0], kneel(z))},
            "defender_start_seam_cm": c.world_dist(A[0], P(POSTURE[cls[1]], 0)),
            "defender_root_travel_m": [round(float(v), 2) for v in (A[last][0] - A[0][0])[[0, 2]]],
            "attacker_root_travel_m": [round(float(v), 2) for v in (R[last if last < len(R) else -1][0] - R[0][0])[[0, 2]]],
            "footprint_radius_m": foot, "rope_clear_anchor_m": max(0.0, HALF_RING - foot),
            "end_codes": [c.timing(af)["endCode"], c.timing(rf)["endCode"]],
            "end_turn_deg": [c.timing(af)["endTurn"], c.timing(rf)["endTurn"]], "length": [c.timing(af)["length"], c.timing(rf)["length"]]}


def opener_yaw(rf):
    return ROW[rf]["placement"]["yaw_degrees"]


def opener_z(rf, override=None):
    if override and rf in override:
        return override[rf]
    return D.OPENER[rf][0] if rf in D.OPENER else ROW[rf]["placement"]["translation_m"][2]


def part2_fit(cr: int, pr: int, z: float) -> dict:
    """GG-D2 hand-off: the actor loop starts on the opener's drawn pelvis; the receiver is fitted to its own last pose."""
    pa, ca = pr - 1, cr - 1
    last = min(c.timing(pa)["length"], c.timing(pr)["length"]) - 1
    A, R = P(pa, last), c.place(P(pr, last), [0, 0, z], opener_yaw(pr))
    b = base(A, P(ca, 0), 0.0)
    t, yaw, res = c.continuity_placement(cr, R, b, 0.0)
    now = placement(cr)
    rt_, ry = c.rounded(t, yaw)
    return {"files": [ca, cr], "opener_files": [pa, pr], "opener_z": z, "name": ROW[cr]["name"],
            "fit": {"t": t, "yaw": yaw, "residual_cm": res}, "t": rt_, "yaw": ry,
            "actor_seam_cm": c.world_dist(c.place(P(ca, 0), b, 0.0), A),
            "receiver_seam_cm": c.world_dist(placed(cr, 0, b, 0.0, rt_, ry), R), "placement_today": now}


def opener_row(rf: int) -> dict:
    e, (z, status) = ROW[rf], D.OPENER[rf]
    cls = SLOT_CLASS[min(e["slots"], key=lambda s: s < 236)]
    af = e["actor_file"]
    last = min(c.timing(af)["length"], c.timing(rf)["length"]) - 1
    A, R = P(af), c.place(P(rf), [0, 0, z], opener_yaw(rf))
    anchor = R[0][0] * [1, 0, 1]
    foot = float(max(np.linalg.norm(((X[:last + 1] - anchor) * [1, 0, 1]), axis=-1).max() for X in (A, R)))
    zc, _ = class_place(cls, D.CLASS)
    return {"files": [af, rf], "name": e["name"], "slots": e["slots"], "class": list(cls), "z_today": placement(rf)["t"][2],
            "z": z, "yaw": opener_yaw(rf), "status": status, "class_z": zc, "start_snap_cm": abs(z - zc) * 100,
            "footprint_radius_m": foot}


# ----------------------------------------------------------------------------- stages

def fit(w: Path) -> None:
    probe = c.read_json(w / "today.json")
    edges = [edge_row(e) for e in probe["edges"]]
    non_same_take = [e for e in edges if not e["same_take"] and not e["ground_path"]]
    assert len(non_same_take) == 27
    assert sum(e["gp_d6_receiver_seam_cm"].get("runtime_corrected", e["gp_d6_receiver_seam_cm"]["runtime"]) > 10
               for e in non_same_take) == 19
    openers = [opener_row(rf) for rf in sorted(D.OPENER)]
    part2 = [part2_fit(cr, pr, opener_z(pr)) for cr, pr in sorted(D.PART2.items())]
    held = [part2_fit(cr, pr, z) | {"variant": v} for cr, pr in sorted(D.HOLD_BACK.items())
            for v, z in (("opener 1.00", 1.00), ("opener 1.25", D.HEAD_FACE_UP_REVIEW))]
    reversals = [reversal_row(rf, s) for rf, s in sorted(D.REVERSAL.items(), key=lambda kv: kv[1])]
    measure = {"edges": edges, "reversal_13295_swaps": swap_rows(probe), "end_turns": end_turn_rows(edges),
               "openers": openers, "part2": part2, "held_back_part2": held, "reversals": reversals,
               "cocky_pin_receiver_loop_end_turn_deg": c.timing(15842)["endTurn"]}
    c.write_json(w / "measure.json", c.r(measure, 4))

    rows = []
    def add(fid, t, yaw, status, decision, why):  # noqa: E306
        e = c.entry(fid)
        rows.append({"id": e["id"], "path": e["path"], "file": fid, "decision": decision,
                     "placement": catalog_placement(t, yaw, status), "current": e["placement"], "why": why})
    for fid, (t, yaw) in sorted(D.CONTINUATION.items()):
        add(fid, t, yaw, status_a(fid, edges), "CS-D2", "continuity with the opener's last frame under the pelvis rebase")
    add(13296, *D.PARENT[13296], "hypothesis", "CS-D2", "t9 continuity with the moves this reversal swaps into")
    add(15220, *D.PARENT[15220], "hypothesis", "CS-D2", "armbar loop 13770 and hand contact")
    for rf, (z, status) in sorted(D.OPENER.items()):
        add(rf, [0, 0, z], opener_yaw(rf), status, "CS-D8", "ground class distance and BVH contact")
    for p in part2:
        add(p["files"][1], p["t"], p["yaw"], D.OPENER[p["opener_files"][1]][1], "CS-D8", "continuity with the proposed opener (GG-D2)")
    for v in reversals:
        add(v["files"][1], v["placement"]["t"], v["placement"]["yaw"], "likely", "CS-D5", "inverse of the class placement the attacker kneels at")
    fitted = []
    for ca, parents in sorted(D.REBASE.items()):
        for pa in sorted(parents):
            o = D.OVERRIDE.get((ca, pa))
            fitted.append({"continuation": ca, "parent": pa,
                           "placement": None if o is None else [round(o[0][0] * 100, 2), round(o[0][2] * 100, 2), o[1]]})
    c.write_json(w / "proposed.json", {"rows": rows, "fitted": fitted})
    sweeps(w)
    print(f"fit: {len(edges)} edges, {len(rows)} rows, {len(fitted)} rebased edges")


GRID = [round(0.05 * k, 2) for k in range(4, 39)]  # 0.20 .. 1.90 m


def sweeps(w: Path) -> None:
    names = []

    def spec(name, af, rf, samples, cands):
        sweep_spec(w, name, af, rf, samples, cands)
        names.append(name)

    for rf in sorted(ROW):  # every ground receiver, including the approved ones (class evidence)
        p = ROW[rf]["placement"]
        af, sign = ROW[rf]["actor_file"], -1 if p["translation_m"][2] < 0 else 1
        last = min(c.timing(af)["length"], c.timing(rf)["length"]) - 1
        cands = [[p["yaw_degrees"], 0.0, round(sign * z, 2)] for z in GRID]
        spec(f"g{rf}", af, rf, lerp_samples(0, last, 24), cands)
    for pr, cr in [(v, k) for k, v in D.PART2.items()]:  # exact proposed continuation placements
        f = part2_fit(cr, pr, opener_z(pr))
        last = min(c.timing(cr - 1)["length"], c.timing(cr)["length"]) - 1
        spec(f"p{cr}", cr - 1, cr, lerp_samples(0, last, 24), [[f["yaw"], f["t"][0], f["t"][2]]])
    for s, cls in SLOT_CLASS.items():  # the kneel against the lying pose
        if s >= 236:
            spec(f"k{s}", KNEEL, POSTURE[cls[1]], [len(P(KNEEL)) - 1], [[CLASS_NOW[cls][1], 0.0, z] for z in GRID])
    loops = {rf: rf - 1 for rf in D.CONTINUATION} | {14579: 14578, 15367: 15366, 15377: 15376} | {rf: rf - 1 for rf in D.PARENT}
    for rf, af in sorted(loops.items()):
        t, y = new_placement(rf)
        n0, ny0 = cat(rf)
        cands = [[ny0, n0[0], n0[2]], [y, t[0], t[2]]]
        cands += [[y0, t0[0], t0[2]] for (ca, _), (t0, y0) in sorted(D.OVERRIDE.items()) if ca == af]
        cands += [[y, t[0], round(t[2] + 0.05 * k, 2)] for k in range(-6, 7) if k]
        last = min(c.timing(af)["length"], c.timing(rf)["length"]) - 1
        first = 9 if rf == 13296 else 0  # this reversal only plays from the swap (t9 12)
        spec(f"a{rf}", af, rf, lerp_samples(first, last, 16), cands)
    (w / "sweeps.txt").write_text("\n".join(names) + "\n")


def contact(row: list) -> dict:
    """Summary of one candidate: share of samples with the actor's hands / any limb on the receiver, overlap depth."""
    per = row[3]
    G = np.array([p[3] for p in per])
    return {"both_hands_pct": float(np.mean(G[:, :2].max(1) <= JOINTS3) * 100), "one_hand_pct": float(np.mean(G[:, :2].min(1) <= JOINTS3) * 100),
            "limb_pct": float(np.mean(G.min(1) <= JOINTS3) * 100), "min_gap_cm": float(G.min()),
            "hand_gap_cm": float(np.minimum(G[:, :2], 60).mean()),
            "max_pairs": int(max(p[0] for p in per)), "max_torso_pairs": int(max(p[1] for p in per)),
            "max_depth_cm": float(max(p[2] for p in per)), "mean_depth_cm": float(np.mean([p[2] for p in per]))}


def read(w: Path) -> None:
    m = c.read_json(w / "measure.json")
    load = lambda n: c.read_json(w / f"{n}_out.json")  # noqa: E731
    version = load("g16451")["blender"]
    curve = {}
    for rf in sorted(ROW):
        curve[str(rf)] = {f"{abs(r[2]):.2f}": contact(r) for r in load(f"g{rf}")["rows"]}
    kneel = {}
    for s, cls in SLOT_CLASS.items():
        if s < 236:
            continue
        rows = load(f"k{s}")["rows"]
        clear = next(r[2] for i, r in enumerate(rows) if all(q[3][0][0] == 0 for q in rows[i:]))
        kneel[f"{cls[0]}/{cls[1]}"] = {"first_clear_z": clear, "class_z_today": CLASS_NOW[cls][0],
                                       "class_z": class_place(cls, D.CLASS)[0]}
    classes = {}
    for rf, e in ROW.items():
        if e["role"] != "opener":
            continue
        for cls in sorted({SLOT_CLASS[s] for s in e["slots"]}):
            classes.setdefault(f"{cls[0]}/{cls[1]}", []).append(rf)
    class_curve = {k: {"openers": sorted(v), "one_hand_pct_by_z":
                       {z: float(np.mean([curve[str(rf)][z]["one_hand_pct"] for rf in v])) for z in (f"{g:.2f}" for g in GRID if 0.5 <= g <= 1.7)}}
                   for k, v in sorted(classes.items())}
    loops = {}
    for rf in sorted(set(D.CONTINUATION) | {14579, 15367, 15377} | set(D.PARENT)):
        rows = load(f"a{rf}")["rows"]
        n = 2 + sum(1 for (ca, _) in D.OVERRIDE if ca == rf - 1)
        tag = lambda r: {"yaw": r[0], "t": [r[1], 0.0, r[2]]} | contact(r)  # noqa: E731
        loops[str(rf)] = {"today": tag(rows[0]), "proposed": tag(rows[1]), "overrides": [tag(r) for r in rows[2:n]],
                          "grid": [tag(r) for r in sorted(rows[1:2] + rows[n:], key=lambda r: r[2])]}
    part2 = {str(cr): contact(load(f"p{cr}")["rows"][0]) for cr in D.PART2}
    c.write_json(w / "sweeps.json", c.r({"blender": version, "ground": curve, "kneel": kneel, "classes": class_curve,
                                         "part2_proposed": part2, "continuation_loops": loops}, 2))
    check(m, curve, loops, part2)
    print("read: decisions agree with the fits and sweeps")


def check(m: dict, curve: dict, loops: dict, part2: dict) -> None:
    """Every proposed value must stay inside the evidence it cites."""
    for e in m["edges"]:
        key = (e["parent_files"][0], e["files"][0])
        if e["same_take"] or e["ground_path"] or key in D.KEEP:
            continue
        assert e["seam_proposed"]["actor_cm"] <= 6.0, (key, e["seam_proposed"])
        assert e["seam_proposed"]["receiver_cm"] <= 6.0, (key, e["seam_proposed"])
    for rf in D.CONTINUATION:
        assert loops[str(rf)]["proposed"]["limb_pct"] == 100.0, rf
    for rf, (z, status) in D.OPENER.items():
        assert curve[str(rf)][f"{z:.2f}"]["limb_pct"] >= 60.0 or status == "hypothesis", (rf, curve[str(rf)][f"{z:.2f}"])
        assert curve[str(rf)][f"{z:.2f}"]["max_depth_cm"] <= 10.0 or status == "hypothesis", rf
    for cr, k in part2.items():
        assert k["limb_pct"] == 100.0 and k["max_depth_cm"] <= 10.0, (cr, k)
    for v in m["reversals"]:
        k = curve[str(v["files"][1])][f"{abs(v['placement']['t'][2]):.2f}"]
        assert k["min_gap_cm"] <= 1.0 and v["attacker_start_seam_cm"]["proposed"] <= 7.0, v


if __name__ == "__main__":
    {"fit": fit, "read": read}[sys.argv[1]](Path(sys.argv[2]))
