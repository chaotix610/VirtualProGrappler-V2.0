"""Choose each gated whip throw's placement from the roster-mesh Blender sweeps and the engine's own catch contacts, fit
the continuation receivers, and write the proposed engine-probe inputs.

    python3 -I -B place.py <work_dir>            (reads measure.json, w<master>.out.json and any w<master>x<k>.out.json;
                                                   writes placements.json, probe_inputs.json)
    python3 -I -B place.py <work_dir> extend <k> (writes sweep_w<master>x<k>.json for every gated throw whose optimum is on
                                                   the searched edge: the 9 x 9 x 5 lattice block around it, unsearched only)

Search: pass 1 is measure.py's grid around the CT placement (x +-0.32 m, d +-0.24 m in 4 cm steps, yaw 160-200 in 5 deg
steps). The receiver yaw stays within +-20 deg of the catch convention (180): the whipped runner arrives running straight
at the catcher, so a larger receiver yaw shows as a snap turn at entry. An optimum is interior only when all six lattice
neighbours (x +-4 cm, d +-4 cm, yaw +-5 deg) were evaluated and lie inside the bounds (yaw 160-200, d >= -0.10 m);
otherwise run_all.sh extends the search around it on the same lattice (up to four rounds, unsearched in-bound
placements only) and the mesh/entry rule is applied to the union.

Mesh terms (per placement, per pairing steve_austin->aki_man and aki_man->steve_austin; the worse pairing counts):
  core  = mean overlapping core triangle pairs per sampled frame (pelvis, abdomen, chest, neck, head on both bodies)
          plus attacker legs on the receiver's core, except for the two leg-grip throws (Hurracanrana, Scissor Sweep),
          whose leg wrap is the authored contact;
  grip  = the lowest mean, over any window of 40% of the sampled frames, of the nearer attacker hand's gap to the
          receiver's surface (hand or foot for the leg-grip throws). The CT packet used the first 40% only; a whip
          hold (Sleeper Hold) lets the runner pass before the grip forms, and a throw's best window is its catch;
  score = core / 10 + grip (the CT definition).
Entry term: for every census run the CT-D2 entry check is replayed on the run's recorded contacts (actor pelvis and yaw,
runner pelvis) with the candidate placement; the run connects at its first contact whose receiver snap is <= 45 cm
horizontally and <= 15 cm vertically. conn = connected runs / runs with a contact; snap = median snap of those runs.
Objective J = score + max(0, snap - 20 cm) / 10 + |yaw - 180| / 20, over placements with conn = 1 (all, when none).
`likely` (and the allow-list) needs W1 interior optimum, W2 a fit inside the shipped envelope (score <= 3, grip <= 3 cm and
core no worse than the worst approved control on this metric; the CT "medium" rule's core <= 10 was set on one pairing,
and two approved throws, Body Press Drop and Body Press Slam, measure 10.8-11.6 on the worse pairing over all frames),
W3 every census run connects, W4 the ending preflights (a continuation needs a fitted edge with <= 5 cm residual) and
W5 the catch window opens before the runner passes (t3 < 16). The proposed engine probe and the renders re-check them.
The CT values are kept when they score no worse, and for a throw no census run reaches (its mesh-only optimum has no
entry evidence); such rows stay `hypothesis`.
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
SNAP_H, SNAP_V = 45.0, 15.0


def metrics(per: list, leg_grip: bool) -> dict:
    a = np.array([[np.nan if v is None else v for v in row] for row in per], float)
    core = a[:, 0] + (0 if leg_grip else a[:, 1])
    near = np.minimum(a[:, 3], a[:, 4])
    if leg_grip:
        near = np.minimum(near, np.minimum(a[:, 5], a[:, 6]))
    n = len(a)
    k = max(2, int(math.ceil(0.4 * n)))
    windows = [float(near[i:i + k].mean()) for i in range(0, n - k + 1)]
    best = int(np.argmin(windows))
    c = float(core.mean())
    g = float(windows[best])
    return {"core": round(c, 2), "core_frames": int((core > 0).sum()), "frames": n, "grip_cm": round(g, 2),
            "grip_window": [best, best + k - 1], "grip_first40_cm": round(float(near[:k].mean()), 2),
            "leg_on_core": round(float(a[:, 1].mean()), 2), "score": round(c / 10 + g, 3)}


def worst(pairings: list, i: int, leg_grip: bool) -> tuple[dict, list]:
    ms = [metrics(p["grid"][i][3], leg_grip) | {"actor_mesh": p["actor"], "receiver_mesh": p["receiver"]} for p in pairings]
    return max(ms, key=lambda m: m["score"]), ms


def entry(w: dict, p) -> dict:
    """Replay standingPairEntry's snap on every recorded contact (cm)."""
    A0, R0 = ct.P(w["actor"], 0)[0] * 100, ct.P(w["receiver"], 0)[0] * 100
    runs: dict[str, list] = {}
    for c in w["census"]["contacts"]:
        yaw = c["actor_yaw"]
        pos = np.asarray(c["actor_pelvis"], float) - wp.rot_y(A0, yaw)
        pos[1] = 90.0
        root = pos + wp.rot_y(np.array([p[0], 0.0, p[1]]) * 100, yaw)
        first = root + wp.rot_y(R0, yaw + p[2])
        rp = np.asarray(c["runner_pelvis"], float)
        h, v = math.hypot(first[0] - rp[0], first[2] - rp[2]), abs(first[1] - rp[1])
        dyaw = abs(wp.wrap(yaw + p[2] - c["runner_yaw"]))
        runs.setdefault(c["run"], []).append((h, v, dyaw))
    snaps, turns, ok = [], [], 0
    for seq in runs.values():
        hit = next(((h, v, t) for h, v, t in seq if h <= SNAP_H and v <= SNAP_V), None)
        if hit:
            ok += 1
            snaps.append(hit[0])
            turns.append(hit[2])
    return {"runs_with_contact": len(runs), "connected": ok, "conn": (ok / len(runs)) if runs else None,
            "snap_cm": [round(min(snaps), 1), round(float(np.median(snaps)), 1), round(max(snaps), 1)] if snaps else None,
            "entry_turn_deg": [round(min(turns), 1), round(float(np.median(turns)), 1), round(max(turns), 1)] if turns else None}


def objective(m: dict, e: dict, yaw: float) -> float:
    snap = e["snap_cm"][1] if e["snap_cm"] else 0.0
    return m["score"] + max(0.0, snap - 20.0) / 10 + abs(wp.wrap(yaw - 180.0)) / 20


def quat(yaw: float) -> list[float]:
    h = math.radians(yaw) / 2
    return [0.0, round(math.sin(h), 6), 0.0, round(math.cos(h), 6)]


STEP_X, STEP_D, STEP_YAW = 0.04, 0.04, 5.0
D_MIN = -0.10
YAW_BOUND = 20.0
MAX_ROUNDS = 4


def in_bounds(q) -> bool:
    return q[1] >= D_MIN - 1e-6 and abs(wp.wrap(q[2] - 180.0)) <= YAW_BOUND + 1e-6


def key(p) -> tuple:
    return (round(float(p[0]), 3), round(float(p[1]), 3), round(float(p[2]) % 360.0, 1))


def neighbours(p) -> list[tuple]:
    x, d, y = p[:3]
    return [key(q) for q in ((x + STEP_X, d, y), (x - STEP_X, d, y), (x, d + STEP_D, y), (x, d - STEP_D, y),
                             (x, d, y + STEP_YAW), (x, d, y - STEP_YAW))]


def merged_grid(work: Path, m: int, out: dict) -> dict | None:
    """The grid job of pass 1 plus every extension round, per pairing, deduplicated by lattice key."""
    outs = [out] + [wp.read_json(f) for f in sorted(work.glob(f"w{m}x*.out.json"))]
    jobs = [j for o in outs for j in o["jobs"] if j["kind"] == "grid"]
    if not jobs:
        return None
    pairings = [{"actor": p["actor"], "receiver": p["receiver"], "grid": []} for p in jobs[0]["pairings"]]
    seen = set()
    for job in jobs:
        rows = list(zip(*[p["grid"] for p in job["pairings"]]))
        for per_pairing in rows:
            k = key(per_pairing[0][:3])
            if k in seen:
                continue
            seen.add(k)
            for dst, g in zip(pairings, per_pairing):
                dst["grid"].append(g)
    return {"pairings": pairings, "rounds": len(jobs)}


def choose(w: dict, out: dict, work: Path) -> dict:
    m_id, leg = w["master"], w["master"] in wp.LEG_GRIP
    track = next(j for j in out["jobs"] if j["kind"] == "track")
    head_m, head_pairs = worst(track["pairings"], 0, leg)
    hp = w["head_placement"]
    p_head = (hp["translation_m"][0], hp["translation_m"][2], hp["yaw_degrees"])
    head_e = entry(w, p_head)
    row = {"master": m_id, "name": w["name"], "gated": w["gated"], "low": w["low"], "receiver": w["receiver"], "actor": w["actor"],
           "head": {"placement": list(p_head), "mesh": head_m, "pairings": head_pairs, "entry": head_e,
                    "J": round(objective(head_m, head_e, p_head[2]), 3)}}
    grid = merged_grid(work, m_id, out)
    if grid is None:
        return row
    pairings = grid["pairings"]
    searched = {key(g[:3]) for g in pairings[0]["grid"]}
    cands = []
    for i, g in enumerate(pairings[0]["grid"]):
        p = tuple(g[:3])
        if not in_bounds(p):
            continue
        m, _ = worst(pairings, i, leg)
        e = entry(w, p)
        cands.append((objective(m, e, p[2]), p, m, e, i))
    with_contacts = [c for c in cands if c[3]["runs_with_contact"]]
    pool = [c for c in with_contacts if c[3]["conn"] == 1.0] or (cands if not with_contacts else with_contacts)
    pool.sort(key=lambda c: c[0])
    J, p, m, e, i = pool[0]
    _, ms = worst(pairings, i, leg)
    nb = neighbours(p)
    edge = any(n not in searched for n in nb) or not all(in_bounds(n) for n in nb)
    # the best placement at yaw 180 on the CT line (x = 0), for the record
    line = [c for c in cands if abs(c[1][0]) < 1e-6 and abs(c[1][2] - 180) < 1e-6]
    line.sort(key=lambda c: c[0])
    row["refined"] = {"placement": list(p), "mesh": m, "pairings": ms, "entry": e, "J": round(J, 3), "edge": edge,
                      "searched": len(searched), "search_rounds": grid["rounds"],
                      "pool": "conn = 1" if pool and pool[0][3]["conn"] == 1.0 else "no census contact" if not with_contacts else "none connects",
                      "line_best": {"placement": list(line[0][1]), "mesh": line[0][2], "entry": line[0][3], "J": round(line[0][0], 3)} if line else None,
                      "top5": [{"placement": list(c[1]), "J": round(c[0], 3), "score": c[2]["score"], "core": c[2]["core"],
                                "grip_cm": c[2]["grip_cm"], "conn": c[3]["conn"], "snap_cm": c[3]["snap_cm"]} for c in pool[:5]]}
    return row


def tests(row: dict, w: dict, cont: dict | None, core_max: float) -> dict:
    ref = row.get("refined") or {"placement": row["head"]["placement"], "mesh": row["head"]["mesh"], "entry": row["head"]["entry"], "edge": False}
    m, e = ref["mesh"], ref["entry"]
    end = w["ending"]
    t = {
        "W1_interior": not ref["edge"],
        "W2_fit_in_envelope": m["score"] <= 3 and m["core"] <= core_max and m["grip_cm"] <= 3,
        "W3_all_census_runs_connect": e["conn"] == 1.0,
        "W4_ending_preflights": end.get("kind") in ("release", "link") or bool(cont and cont["fit"]["residual_cm"] <= 5 and cont["actor_step_cm_rebased"] <= 5),
        "W5_window_before_pass": not w["catch_window"]["late"],
    }
    t["promote"] = all(t.values())
    return t


def extend(work: Path, k: int) -> None:
    meas = wp.read_json(work / "measure.json")
    names = []
    for w in meas["whip"]:
        if not w["gated"]:
            continue
        m = w["master"]
        out = wp.read_json(work / f"w{m}.out.json")
        row = choose(w, out, work)
        ref = row["refined"]
        searched = {key(g[:3]) for g in merged_grid(work, m, out)["pairings"][0]["grid"]}
        if all(n in searched or not in_bounds(n) for n in neighbours(ref["placement"])):
            continue   # interior, or held only by the convention bounds
        x0, d0, y0 = ref["placement"]
        block = []
        for y in (y0 + STEP_YAW * i for i in range(-2, 3)):
            for x in (x0 + STEP_X * i for i in range(-4, 5)):
                for d in (d0 + STEP_D * i for i in range(-4, 5)):
                    q = [round(x, 3), round(d, 3), round(y, 1)]
                    if in_bounds(q) and key(q) not in searched and q not in block:
                        block.append(q)
        if not block:
            continue
        spec = wp.read_json(work / f"sweep_w{m}.json")
        job = next(j for j in spec["jobs"] if j["kind"] == "grid")
        wp.write_json(work / f"sweep_w{m}x{k}.json", {"jobs": [job | {"id": f"grid_{m}x{k}", "placements": block}],
                                                      "pairings": spec["pairings"]})
        names.append(f"w{m}x{k}")
        print(f"extend {k}: {m} {w['name'][:24]} optimum {ref['placement']} on the searched edge -> {len(block)} placements")
    (work / f"extend_{k}.txt").write_text("".join(n + "\n" for n in names))


def main():
    work = Path(sys.argv[1])
    if len(sys.argv) > 2 and sys.argv[2] == "extend":
        extend(work, int(sys.argv[3]))
        return
    meas = wp.read_json(work / "measure.json")
    conts = {c["parent"]: c for c in meas["continuations"]}
    rows, proposed, fitted = [], {}, []
    for w in meas["whip"]:
        rows.append(choose(w, wp.read_json(work / f"w{w['master']}.out.json"), work))
    approved = [r for r in rows if not r["gated"]]
    core_max = max(r["head"]["mesh"]["core"] for r in approved)
    envelope = {"core_max": core_max, "score_max": 3.0, "grip_max_cm": 3.0,
                "approved_head": {r["master"]: {k: r["head"]["mesh"][k] for k in ("score", "core", "grip_cm")} for r in approved}}
    for row, w in zip(rows, meas["whip"]):
        if w["gated"]:
            row["tests"] = tests(row, w, conts.get(w["master"]), core_max)
            ref = row["refined"]
            p = ref["placement"]
            status = "likely" if row["tests"]["promote"] else "hypothesis"
            # keep the CT values when they score no worse, or when no census run reaches the catch (a mesh-only optimum
            # has no entry evidence behind it)
            no_entry = ref["pool"] == "no census contact"
            keep_head = row["head"]["J"] <= ref["J"] + 1e-9 or no_entry
            q = row["head"]["placement"] if keep_head else p
            row["proposed"] = {"translation_m": [round(q[0], 2), 0.0, round(q[1], 2)], "yaw_degrees": round(q[2], 1),
                               "rotation_xyzw": quat(q[2]), "status": status, "kept_ct_values": keep_head,
                               "kept_because": ("no census contact" if no_entry else "CT J no worse") if keep_head else None}
            proposed[str(w["receiver"])] = row["proposed"]
    # continuation receivers: the CS-D2 rule (likely only when the opener placement it rests on is likely and unchanged)
    cont_rows = []
    status_of = {r["master"]: r.get("proposed", {}).get("status") for r in rows}
    for c in meas["continuations"]:
        parent, child = c["parent"], c["child"]
        ca, cb = c["files"]["continuation"]
        pa = c["files"]["opener"][0]
        opener = next(r for r in rows if r["master"] == parent)
        # refit on the proposed opener placement when it moved
        prop = opener.get("proposed")
        fit = c["fit"]
        if prop and not prop["kept_ct_values"]:
            fit = refit(c, prop)
        override = None
        catalog = c.get("catalog")
        if catalog and "translation_m" in catalog:
            # shared receiver (13808): keep its likely row and add a per-edge override when the whip edge differs
            t = catalog["translation_m"]
            dx = math.hypot(fit["translation_m"][0] - t[0], fit["translation_m"][2] - t[2]) * 100
            if dx > 3 or abs(wp.wrap(fit["yaw_degrees"] - catalog["yaw_degrees"])) > 3:
                override = {"x": round(fit["translation_m"][0] * 100), "z": round(fit["translation_m"][2] * 100),
                            "yaw": round(wp.wrap(fit["yaw_degrees"]), 1)}
            placement = None
        else:
            placement = {"translation_m": [round(fit["translation_m"][0], 2), 0.0, round(fit["translation_m"][2], 2)],
                         "yaw_degrees": round(fit["yaw_degrees"], 1), "rotation_xyzw": quat(fit["yaw_degrees"]),
                         "status": "likely" if status_of.get(parent) == "likely" else "hypothesis"}
            proposed[str(cb)] = placement
        fitted.append({"continuation": ca, "parent": pa, "override": override})
        cont_rows.append({"parent": parent, "child": child, "files": c["files"], "fit": fit, "placement": placement,
                          "edge_override_cm_deg": override, "catalog": catalog})
    wp.write_json(work / "placements.json", {"envelope": envelope, "throws": rows, "continuations": cont_rows})
    wp.write_json(work / "probe_inputs.json", {"placements": proposed, "fitted": fitted})
    for r in rows:
        if not r["gated"]:
            continue
        print(r["master"], r["name"][:24], r["proposed"]["translation_m"], r["proposed"]["yaw_degrees"], r["proposed"]["status"],
              {k: v for k, v in r["tests"].items()}, "J", r["head"]["J"], "->", r["refined"]["J"])


def refit(c: dict, prop: dict) -> dict:
    """Continuation receiver fit with the opener receiver at its proposed placement (same model as measure.py)."""
    pa, pb = c["files"]["opener"]
    ca, cb = c["files"]["continuation"]
    last = c["opener_last_sample"]
    t_o, y_o = np.array(prop["translation_m"], float), float(prop["yaw_degrees"])
    A_last, R_last = ct.P(pa, last), wp.rot_y(ct.P(pb, last), y_o) + t_o
    C_A0, C_R0 = ct.P(ca, 0), ct.P(cb, 0)
    root_c = np.array([A_last[0, 0] - C_A0[0, 0], 0.0, A_last[0, 2] - C_A0[0, 2]])
    t, yaw, resid = ct.rigid_fit(C_R0, R_last - root_c)
    return {"translation_m": wp.r([t[0], 0.0, t[2]], 3), "yaw_degrees": wp.r(wp.wrap(yaw), 2), "residual_cm": wp.r(resid, 2),
            "opener_placement": "proposed"}


if __name__ == "__main__":
    main()
