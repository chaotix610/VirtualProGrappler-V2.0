"""Picks each whip-throw and turnbuckle-counter placement from the BVH grid, writes the track / neighbour sweep specs,
and measures the chained-link seams (93/94, 95/96 and the direct links) with the current handoff.

    python3 -I -B place.py <work_dir>   (reads measure.json, facts.json, engine.json, sweep_grid_*_out.json;
                                         writes placements.json and sweep_track.npz/.json)

Placement rule (VPG design, documented in the packet): along the convention line (x = 0, family yaw), per placement
  core   = mean core tri-pairs per frame + mean leg-on-core tri-pairs per frame   (all grid frames)
  grip   = the nearer attacker hand's gap to the receiver surface (cm):
           whip throws: mean over the first 40% of the grid frames (the catch is at contact);
           turnbuckle counters: 25th percentile over all grid frames (the attacker reaches up or climbs first);
  score  = core / 10 + grip                       (10 overlapping tri-pairs per frame weigh like 1 cm of hand gap)
Turnbuckle counters must also be feasible on VPG's measured perch (engine.json, both movement-style climbs of the perch
kind the slot implies: 141 faces in, 142 faces out): anchored so the receiver's first pose sits on the perch, the
attacker's first pelvis must be inside both rope planes and at least the in-corner radius (43.8 cm) from the corner.
The lowest feasible score wins (ties: the smaller d). Confidence "medium" when score <= 3, core <= 10 and grip <= 3,
else "low"; "edge" marks a winner at either end of the searched line. The track sweep then plays every frame at the
chosen placement; the neighbour sweep scores six off-line neighbours (x +-4 cm, yaw +-5 deg, d +-6 cm) and the free
proxy fit with the same rule (build_outputs.py reports them).

Chained-link seam model (src/game/combat/pairedMoves.ts and animation.ts, read at HEAD): a paired clip is drawn at its
start root; at completion `applyEnding` adds the clip's end turn and the body keeps the accumulated horizontal pelvis
travel, so the link's actor clip starts at root0 + rot(pelvis_end - pelvis_0)_xz facing yaw0 + endTurn; the link's
receiver is snapped to that frame composed with the link receiver file's catalog placement
(`Reversals.prepareChainedLink` passes no placement override). The seam is the joint distance between each wrestler's
last drawn source pose and first drawn link pose.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ct_common as ct  # noqa: E402
import numpy as np  # noqa: E402
from measure import Jobs, grid_frames  # noqa: E402

GRIP_SHARE = 0.4


IN_CORNER = 43.8   # cm, nm-ring-geometry.csv corner c0 in-corner radius (smallest mode)
ROPE_CM = 230.0


def score_rows(grid: list, kind: str) -> list[dict]:
    out = []
    for x, y, z, yaw, frames in grid:
        F = np.array(frames, float)
        k = max(2, int(round(len(F) * GRIP_SHARE)))
        near = np.minimum(F[:, 3], F[:, 4])
        core = float(F[:, 0].mean() + F[:, 1].mean())
        grip = float(near[:k].mean()) if kind == "whip" else float(np.quantile(near, 0.25))
        out.append({"t": [x, y, z], "yaw": yaw, "core": round(core, 2), "core_frames": int((F[:, 0] + F[:, 1] > 0).sum()),
                    "frames": len(F), "grip_cm": round(grip, 2), "both_hands_cm": round(float(F[:k, 3:5].mean()), 2),
                    "score": round(core / 10 + grip, 3)})
    return out


def choose(rows: list[dict], feasible=None) -> dict:
    ok = [i for i in range(len(rows)) if feasible is None or feasible[i]["feasible"]]
    if not ok:
        ok = list(range(len(rows)))
    best = min(ok, key=lambda i: (rows[i]["score"], rows[i]["t"][2]))
    b = rows[best]
    conf = "medium" if b["score"] <= 3 and b["core"] <= 10 and b["grip_cm"] <= 3 else "low"
    return b | {"index": best, "edge": best in (0, len(rows) - 1), "confidence": conf,
                "unconstrained_best_d": rows[min(range(len(rows)), key=lambda i: (rows[i]["score"], rows[i]["t"][2]))]["t"][2]}


def perches(engine: dict, faces_in: bool) -> list[dict]:
    """VPG perch poses at corner 0 for the perch kind (12086/12087 face in, 12084/12085 face out)."""
    files = (12086, 12087) if faces_in else (12084, 12085)
    return [c for c in engine["perch"]["climbs"] if c.get("corner") == 0 and c.get("start", {}).get("file") in files and c.get("perch")]


def anchor(p: dict, t, yaw: float, perch: dict) -> dict:
    """World frames (cm, deg) of a counter whose receiver's first pose sits on the perched pelvis."""
    yoff = p["receiver_f0_vs_perch"]["yaw_deg"]
    yr = perch["perch"]["yaw"] - yoff
    pel = np.array(perch["perch"]["pelvis"], float)
    r0 = ct.rot_y(ct.P(p["receiver"], 0)[0] * 100, yr)
    rpos = np.array([pel[0] - r0[0], 90.0, pel[2] - r0[2]])
    ya = yr - yaw
    apos = rpos - ct.rot_y(np.asarray(t, float) * 100, ya)
    apos[1] = 90.0
    a0 = apos + ct.rot_y(ct.P(p["actor"], 0)[0] * 100, ya)
    corner = np.array([ROPE_CM, ROPE_CM])
    return {"receiver_origin": rpos, "receiver_yaw": yr, "actor_origin": apos, "actor_yaw": ya, "actor_pelvis": a0,
            "actor_from_corner_cm": float(np.hypot(*(corner - a0[[0, 2]]))),
            "actor_inside_ropes_cm": float(min(ROPE_CM - abs(a0[0]), ROPE_CM - abs(a0[2])))}


def feasibility(p: dict, rows: list[dict], engine: dict) -> list[dict]:
    kinds = perches(engine, faces_in=p["slot"] == 141)
    out = []
    for r in rows:
        an = [anchor(p, r["t"], r["yaw"], k) for k in kinds]
        out.append({"feasible": bool(an) and all(a["actor_from_corner_cm"] >= IN_CORNER and a["actor_inside_ropes_cm"] >= 0 for a in an),
                    "actor_from_corner_cm": round(min(a["actor_from_corner_cm"] for a in an), 1) if an else None})
    return out


def neighbours(c: dict) -> list[list[float]]:
    x, _, z = c["t"]
    y = c["yaw"]
    return [[round(x - 0.04, 4), 0.0, z, y], [round(x + 0.04, 4), 0.0, z, y], [x, 0.0, z, round(y - 5, 2)], [x, 0.0, z, round(y + 5, 2)],
            [x, 0.0, round(z - 0.06, 4), y], [x, 0.0, round(z + 0.06, 4), y]]


# ------------------------------------------------------------------------------------------------ chained links

def link_targets(link: int) -> dict[int, list[str]]:
    """Target master -> playable movesets that hold it at the link slot (73-76 / 77-80 pick one of four)."""
    slots = {73: (73, 74, 75, 76), 77: (77, 78, 79, 80)}.get(link, (link,))
    out: dict[int, list[str]] = {}
    for wid in sorted({p["moveset"] for p in ct.playable()}):
        for s in slots:
            v = ct.movesets()[wid].get(s)
            if v:
                out.setdefault(v["master"], []).append(f"{wid}@{s}")
    return out


def seam(source: tuple[int, int], src_place, link_files: tuple[int, int], link_place) -> dict:
    a, b = source
    la, lb = link_files
    A_end = ct.P(a, -1)
    B_end = ct.place(ct.P(b, -1), src_place[0], src_place[1])
    pa = ct.P(a)
    t1 = [float(pa[-1, 0, 0] - pa[0, 0, 0]), 0.0, float(pa[-1, 0, 2] - pa[0, 0, 2])]
    y1 = (ct.timing(a) or {}).get("end_turn") or 0.0
    LA = ct.place(ct.P(la, 0), t1, y1)
    row = {"actor_mean_cm": round(ct.joint_dist(A_end, LA), 1), "actor_max_cm": round(ct.joint_max(A_end, LA), 1),
           "actor_pelvis_jump_cm": round(ct.horiz(LA[0] - A_end[0]) * 100, 1), "actor_end_turn_deg": round(y1, 1)}
    if link_place is None:
        return row | {"receiver": "no catalog placement for the link receiver file"}
    tr, yr = ct.compose(t1, y1, link_place[0], link_place[1])
    LB = ct.place(ct.P(lb, 0), tr, yr)
    return row | {"receiver_mean_cm": round(ct.joint_dist(B_end, LB), 1), "receiver_max_cm": round(ct.joint_max(B_end, LB), 1),
                  "receiver_pelvis_jump_cm": round(ct.horiz(LB[0] - B_end[0]) * 100, 1)}


def ideal_link_placement(source: tuple[int, int], src_place, link_files: tuple[int, int]):
    """The link receiver placement (in the link actor's frame) that best lands the link receiver's first pose on the
    source receiver's last drawn pose: (t, yaw, residual cm)."""
    a, b = source
    B_end = ct.place(ct.P(b, -1), src_place[0], src_place[1])
    pa = ct.P(a)
    t1 = [float(pa[-1, 0, 0] - pa[0, 0, 0]), 0.0, float(pa[-1, 0, 2] - pa[0, 0, 2])]
    y1 = (ct.timing(a) or {}).get("end_turn") or 0.0
    local = ct.rot_y(B_end - np.asarray(t1), -y1)
    return ct.rigid_fit(ct.P(link_files[1], 0), local)


def override(source, src_place, rows: list[dict]) -> dict | None:
    """One per-record override (the GP-D7 counterLinkPlacements pattern): the median of the per-target ideal placements,
    and the receiver seams it leaves for every target."""
    fits = [ideal_link_placement(source, src_place, tuple(r["files"])) for r in rows if r["files"][1]]
    if not fits:
        return None
    ref = fits[0][1]
    yaw = ref + float(np.median([ct.wrap(f[1] - ref) for f in fits]))
    t = [float(np.median([f[0][0] for f in fits])), 0.0, float(np.median([f[0][2] for f in fits]))]
    seams = [seam(source, src_place, tuple(r["files"]), (t, yaw)) for r in rows if r["files"][1]]
    rec = [x["receiver_mean_cm"] for x in seams]
    jump = [x["receiver_pelvis_jump_cm"] for x in seams]
    return {"translation_m": ct.r(t, 2), "yaw_degrees": round(yaw % 360, 1),
            "per_target_ideal_spread_cm": round(float(np.ptp([f[0][0] for f in fits]) * 100 + np.ptp([f[0][2] for f in fits]) * 100), 1),
            "per_target_residual_cm": [round(min(f[2] for f in fits), 1), round(max(f[2] for f in fits), 1)],
            "receiver_mean_cm_min_median_max": [round(min(rec), 1), round(float(np.median(rec)), 1), round(max(rec), 1)],
            "receiver_pelvis_jump_cm_min_median_max": [round(min(jump), 1), round(float(np.median(jump)), 1), round(max(jump), 1)]}


def chained(facts: dict, whip_place: dict[int, tuple]) -> list[dict]:
    out = []
    for l in facts["links"]:
        if not l["owners_playable"]:
            continue
        a, b = l["files"]
        cp = ct.catalog_placement(b)
        src = (cp["translation_m"], cp["yaw_degrees"]) if cp else whip_place.get(b)
        src_note = (f"catalog ({cp['status']})" if cp else "this packet's proposed whip placement" if b in whip_place else None)
        rows = []
        for mid, holders in sorted(link_targets(l["link"]).items()):
            la, lb = ct.master_files(mid)
            lp = ct.catalog_placement(lb) if lb else None
            row = {"target_master": mid, "name": ct.records()[int(ct.masters()[mid]["damage_record"])]["name"], "files": [la, lb],
                   "held_by": holders, "link_placement": lp}
            if src is None or la is None or lb is None:
                row["seam"] = "not computable (source receiver has no placement)" if src is None else "target has no receiver file"
            else:
                row["seam"] = seam((a, b), src, (la, lb), (lp["translation_m"], lp["yaw_degrees"]) if lp else None)
            rows.append(row)
        ok = [r["seam"] for r in rows if isinstance(r["seam"], dict) and "receiver_mean_cm" in r["seam"]]
        summary = None
        if ok:
            summary = {k: [round(min(s[k] for s in ok), 1), round(float(np.median([s[k] for s in ok])), 1), round(max(s[k] for s in ok), 1)]
                       for k in ("actor_mean_cm", "actor_pelvis_jump_cm", "receiver_mean_cm", "receiver_pelvis_jump_cm")}
        ov = override((a, b), src, rows) if src is not None else None
        out.append({"record": l["record"], "name": l["name"], "link": l["link"], "source_master": l["master"], "source_files": [a, b],
                    "fitted_override": ov,
                    "source_slots": l["slots"], "source_owner_movesets": l["owners_playable"], "source_receiver_placement": src_note,
                    "targets": rows, "summary_min_median_max": summary,
                    "targets_without_link_placement": sum(1 for r in rows if not r["link_placement"])})
    return out


def main() -> None:
    work = Path(sys.argv[1])
    measure, facts, engine = ct.read_json(work / "measure.json"), ct.read_json(work / "facts.json"), ct.read_json(work / "engine.json")
    grids = {}
    for name in measure["grid_sweeps"]:
        for job in ct.read_json(work / f"sweep_{name}_out.json")["jobs"]:
            grids[job["id"]] = job["grid"]
    pairs, J = [], Jobs()
    for kind, rows in (("whip", measure["whip"]), ("turnbuckle", measure["turnbuckle"])):
        for p in rows:
            key = f"{p['actor']}/{p['receiver']}"
            scored = score_rows(grids[key], kind)
            feas = feasibility(p, scored, engine) if kind == "turnbuckle" else None
            c = choose(scored, feas)
            entry = {"kind": kind, "actor": p["actor"], "receiver": p["receiver"], "master": p.get("throw_master", p.get("master")),
                     "record": p["record"], "name": p["name"], "slots": p.get("slots", [p.get("slot")]),
                     "chosen": {"translation_m": [round(v, 3) for v in c["t"]], "yaw_degrees": c["yaw"], "score": c["score"], "core": c["core"],
                                "core_frames": c["core_frames"], "frames": c["frames"], "grip_cm": c["grip_cm"], "both_hands_cm": c["both_hands_cm"],
                                "edge": c["edge"], "confidence": c["confidence"], "unconstrained_best_d": c["unconstrained_best_d"]},
                     "line_every_4cm": [[r["t"][2], r["core"], r["grip_cm"], r["score"], *([feas[i]["feasible"], feas[i]["actor_from_corner_cm"]] if feas else [])]
                                        for i, r in enumerate(scored) if i % 2 == 0],
                     "line_columns": ["d m", "core tri-pairs/frame", "grip cm", "score"] + (["feasible on VPG perch", "attacker pelvis from corner cm"] if feas else []),
                     "proxy_fit_d": p["proxy_fit"]["translation_m"][2]}
            pairs.append(entry)
            a, b = p["actor"], p["receiver"]
            n = max(ct.samples(a), ct.samples(b))
            every = list(range(n))
            J.jobs.append({"id": f"track {key}", "kind": "track", "placements": [[*c["t"], c["yaw"]]],
                           "actor": J.stack(a, every), "receiver": J.stack(b, every)})
            fr = grid_frames(a, b)
            free = [*p["free_fit"]["translation_m"], p["free_fit"]["yaw_degrees"]]
            J.jobs.append({"id": f"neighbours {key}", "kind": "grid", "frames": fr, "placements": [[*c["t"], c["yaw"]], *neighbours(c), free],
                           "actor": J.stack(a, fr), "receiver": J.stack(b, fr)})
    J.write(work, "track")
    whip_place = {e["receiver"]: (e["chosen"]["translation_m"], e["chosen"]["yaw_degrees"]) for e in pairs if e["kind"] == "whip"}
    ch = chained(facts, whip_place)
    ct.write_json(work / "placements.json", ct.r({"rule": {"grip_share": GRIP_SHARE, "score": "core/10 + grip_cm"}, "pairs": pairs,
                                                  "chained": ch}, 3))
    low = sum(1 for e in pairs if e["chosen"]["confidence"] == "low")
    print(f"place: {len(pairs)} placements ({low} low confidence, {sum(e['chosen']['edge'] for e in pairs)} at a line end); "
          f"{len(ch)} link records measured")


if __name__ == "__main__":
    main()
