"""Render specs and sheet layouts for the kick-catch packet's contact sheets.

    python3 -I tiles.py <work_dir>

Reads measure.json, overlap_validate.json and overlap_moves.json from work_dir and writes, per sheet,
spec_<sheet>.npz/.json (for blender_tool.py render) and layout_<sheet>.json (for build_sheet.py). Colours: blue =
catcher role (state 105 / catch actor), orange = kicker role (state 106 / catch receiver); solid bodies are the pose
under review, wireframes are the catch pair (11888/11889) at the recommended placement for comparison. Every body is
its animation GLB's own reference mesh (Steve Austin), skinned by rig_tools.clip_mesh.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import kc_common as kc  # noqa: E402
import measure  # noqa: E402

C, K = kc.CATCHER_FILE, kc.KICKER_FILE
kc.VIEWS.update({"kicker_side": [-1.0, 0.15, 0.0], "catcher_side": [1.0, 0.15, 0.1]})
SHEETS = ("catch_pair", "catch_placement", "kick_entry", "followup_starts", "followup_overlap", "record170")


def chain_body(S: kc.Spec, key: str, fid: int, f: int, chain, color, wire=False) -> dict:
    """A body moved by a chain of placements [(t, yaw), ...] applied in order (innermost first)."""
    verts = kc.rt.clip_mesh(kc.clip(fid), max(0, min(f, kc.clip(fid)["samples"] - 1)))
    for t, yaw in chain:
        verts = kc.place(verts, t, yaw)
    S.arrays[key] = np.asarray(verts, np.float32)
    return {"key": key, "tris": S.tris(fid), "color": list(color), "wire": wire, "file": fid, "sample": int(f)}


def catch_wires(S: kc.Spec, tag: str, s: int, tc, yc) -> list[dict]:
    return [S.body(f"wc{tag}", C, s, wire=True), S.body(f"wk{tag}", K, s, tc, yc, kc.KICKER_C, wire=True)]


def grid_class(g) -> str:
    """Summary of a coarse-grid row: hands touching and penetration over the five fit samples."""
    if g is None:
        return "not on the grid"
    per = g["per_sample"]
    n = len(per)
    lh, rh = sum(1 for p in per if p[0] > 0), sum(1 for p in per if p[1] > 0)
    leg, body = [p[3] for p in per], [p[4] for p in per]
    pen = sum(1 for a, b in zip(leg, body) if a or b)
    txt = f"left hand {lh}/{n}, right hand {rh}/{n}"
    return txt + (f", leg/body into catcher on {pen}/{n} (max {max(leg)} / {max(body)} tri pairs)" if pen else ", clean")


def fmt_t(t) -> str:
    return "[" + ", ".join(f"{v:g}" for v in t) + "]"


class Layout:
    def __init__(self, sheet: str, title: str, legend: str):
        self.data = {"sheet": sheet, "title": title, "legend": legend, "rows": []}

    def row(self, note: str, cells: list[dict]) -> None:
        self.data["rows"].append({"note": note, "cells": cells})

    def write(self, w: Path) -> None:
        kc.write_json(w / f"layout_{self.data['sheet']}.json", self.data)


def catch_pair(w: Path, tc, yc, validate: dict) -> None:
    S = kc.Spec("catch_pair", 300, 300)
    clean = sum(1 for t in validate["tiles"] if t["tile"].startswith("catch_s")
                and t["by_category"]["torso"] == 0 and t["by_category"]["other"] == 0)
    L = Layout("catch_pair", f"Catch pair 11888 (blue, catcher) + 11889 (orange, kicker) at {fmt_t(tc)} m / {yc:g} deg",
               f"Recommended placement (hypothesis). BVH: grip-only contact on {clean}/15 samples. Columns = samples.")
    for view in ("kicker_side", "catcher_side", "three_quarter", "top"):
        cells = []
        for s in (0, 4, 7, 11, 14):
            tid = f"{view}__s{s:02d}"
            S.tile(view, tid, view, f"s{s}", [S.body(f"c{s}", C, s), S.body(f"k{s}", K, s, tc, yc, kc.KICKER_C)])
            g = next(t for t in validate["tiles"] if t["tile"] == f"catch_s{s:02d}")
            hd = g["grip_hand_tri_pairs"]
            cells.append({"id": tid, "caption": f"s{s}  grip L{hd['left']}/R{hd['right']} of {g['by_category']['grip']}, "
                                                f"other {g['by_category']['torso'] + g['by_category']['other']}"})
        L.row(view.replace("_", " "), cells)
    S.write(w)
    L.write(w)


def catch_placement(w: Path, m: dict, facts: dict, validate: dict) -> None:
    fit = m["fit"]
    rec = fit["recommended"]
    S = kc.Spec("catch_placement", 260, 260)
    L = Layout("catch_placement", "Catch placement candidates (sample 0): recommended vs yaw-180 values vs ridge end",
               "Blue = catcher 11888 at the origin, orange = kicker 11889 placed by (t, yaw). Grid class from the coarse BVH grid.")
    ridge = fit["coarse"]["ridge"]["two_hand_by_yaw"]
    top_yaw = max(ridge, key=float)
    rx, rz = ridge[top_yaw][len(ridge[top_yaw]) // 2]
    vt = [t for t in validate["tiles"] if t["tile"].startswith("catch_s")]
    both = sum(1 for t in vt if t["grip_hand_tri_pairs"]["left"] and t["grip_hand_tri_pairs"]["right"])
    clean = sum(1 for t in vt if t["by_category"]["torso"] == 0 and t["by_category"]["other"] == 0)
    cands = [("recommended", rec["t"], rec["yaw"], f"recommended (fine grid). BVH on all {len(vt)} samples: both hands on {both}, "
              f"grip-only contact on {clean}; mean moved seam {rec['mean_moved_seam_cm']} cm")]
    for key, label in (("yaw180_likely_cluster", "yaw-180 'likely' follow-up cluster"),
                       ("yaw180_foot_in_torso", "yaw-180 [0,0,1.0]"), ("yaw180_right_side", "yaw-180 shifted right")):
        p = fit["reference_points"][key]
        cands.append((key, p["t"], p["yaw"], f"{label}: {grid_class(p['grid'])}; mean moved seam {p['mean_moved_seam_cm']} cm"))
    g = measure.lookup(kc.read_json(w / "fit_coarse.json"), float(top_yaw), rx, rz)
    seam = kc.r(measure.mean_moved_seam(measure.followup_masters(facts), measure.playable_uses(facts), [rx, 0.0, rz], float(top_yaw)))
    cands.append(("ridge_end", [rx, 0.0, rz], float(top_yaw), f"two-hand ridge end: {grid_class(g)}; mean moved seam {seam} cm"))
    views = ("kicker_side", "catcher_side", "top", "front")
    rows = {k: [] for k, *_ in cands}
    for view in views:
        for key, t, yaw, _ in cands:
            tid = f"{view}__{key}"
            S.tile(view, tid, view, f"{key} {view}", [S.body(f"c_{key}", C, 0), S.body(f"k_{key}", K, 0, t, yaw, kc.KICKER_C)])
            rows[key].append({"id": tid, "caption": view.replace("_", " ")})
    for key, t, yaw, note in cands:
        L.row(f"{fmt_t(t)} / {yaw:g} deg - {note}", rows[key])
    S.write(w)
    L.write(w)


def kick_entry(w: Path, m: dict, tc, yc) -> None:
    S = kc.Spec("kick_entry", 280, 280)
    L = Layout("kick_entry", "Entry: weak kicks 174/175 at their best-reach window sample vs the catch start",
               "Solid: catcher guard 11863 s1 (blue) + kick pose (orange) at its max reach. Wire: catch sample 0 at the "
               "recommended placement. The orange solid->wire distance is the kicker's entry seam.")
    guard_seam = {(g["guard_file"], g["guard_sample"]): g for g in m["guard_entry"]}
    for row in m["kick_entry"]:
        if "master" not in row:
            continue
        best = max(row["frames"], key=lambda f: (f["max_reach_cm_vs_guard"] or 0, -f["sample"]))
        d = best["max_reach_cm_vs_guard"] or 66
        cells = []
        for view in ("kicker_side", "top", "three_quarter"):
            tid = f"k{row['master']}__{view}"
            bodies = [S.body(f"g{row['master']}", 11863, 1), S.body(f"kk{row['master']}", row["actor_file"], best["sample"], [0, 0, d / 100.0], 180.0, kc.KICKER_C)]
            S.tile(tid, tid, view, view, bodies + catch_wires(S, "e", 0, tc, yc))
            cells.append({"id": tid, "caption": view.replace("_", " ")})
        seam = best.get("at_max_reach", {}).get("kicker_world_seam_cm")
        L.row(f"{row['master']} {row['name']} (slots {row['slots']}) s{best['sample']}: reach {d} cm, kicker posture "
              f"{best['kicker_posture_cm']} cm, world seam {seam} cm, foot y {best['kicking_foot_y_cm']} vs {best['catch_foot_y_cm']} cm", cells)
    cells = []
    for g in (11863, 11866):
        for view in ("catcher_side", "front"):
            tid = f"guard{g}__{view}"
            S.tile(tid, tid, view, view, [S.body(f"gg{g}", g, 1), S.body("wc_guard", C, 0, wire=True)])
            cells.append({"id": tid, "caption": f"{g} s1 {view.replace('_', ' ')}"})
    gs = guard_seam[(11863, 1)]["posture_cm"], guard_seam[(11866, 1)]["posture_cm"]
    L.row(f"Catcher guard 11863 / 11866 sample 1 (solid) vs catch 11888 sample 0 (wire): posture {gs[0]} / {gs[1]} cm", cells)
    S.write(w)
    L.write(w)


def followup_bodies(S: kc.Spec, tag: str, row: dict, s: int, t, yaw, tc, yc) -> list[dict]:
    a, rcv = row["actor_file"], row["receiver_file"]
    if row["kicker_is_actor"]:
        return [chain_body(S, f"fc{tag}", rcv, s, [(t, yaw), (tc, yc)], kc.CATCHER_C),
                chain_body(S, f"fk{tag}", a, s, [(tc, yc)], kc.KICKER_C)]
    return [S.body(f"fc{tag}", a, s), S.body(f"fk{tag}", rcv, s, t, yaw, kc.KICKER_C)]


def followup_starts(w: Path, m: dict, tc, yc) -> None:
    S = kc.Spec("followup_starts", 240, 240)
    L = Layout("followup_starts", "Exit: follow-up sample 0 (solid) vs catch sample 14 (wire), catalog vs family placement",
               "183-185: catcher = actor at the origin, kicker re-placed. 182: kicker = actor at the catch placement, catcher "
               "re-placed. Family = the catch placement itself (183-185) or its inverse (182), packet section 5.3.")
    for mid, row in sorted(m["followups"].items(), key=lambda kv: int(kv[0])):
        cp, cont, fam = row["catalog_placement"], row["continuity_placement"], row["family_placement"]
        cells = []
        for label, pl in (("catalog", cp), ("family", fam)):
            for view in ("three_quarter", "top"):
                tid = f"{mid}_{label}__{view}"
                if pl is None:
                    cells.append({"blank": "no catalog placement\n(PairedMoves would throw)"})
                    continue
                bodies = followup_bodies(S, f"{mid}{label}", row, 0, pl["t"], pl["yaw"], tc, yc)
                S.tile(f"{mid}_{view}", tid, view, f"{label} {view}", bodies + catch_wires(S, "x", 14, tc, yc))
                cells.append({"id": tid, "caption": f"{label} {view.replace('_', ' ')}"})
        wc = row.get("with_catalog_placement")
        seam = ("MISSING catalog placement" if cp is None else
                f"catalog {fmt_t(cp['t'])}/{cp['yaw']:g} {cp['status']}, moved seam {wc['moved_world_seam_cm_s14']} cm")
        seam += (f"; family {fmt_t(fam['t'])}/{fam['yaw']:g}, moved seam {row['with_family_placement']['moved_world_seam_cm_s14']} cm"
                 f" (continuity fit {fmt_t(cont['t'])}/{cont['yaw']:g})")
        L.row(f"{mid} {kc.display_name(row['name'], row['actor_glb'])} (slots {row['slots']}, files {row['actor_file']}/{row['receiver_file']}): {seam}", cells)
    S.write(w)
    L.write(w)


def followup_overlap(w: Path, m: dict, moves: dict) -> None:
    S = kc.Spec("followup_overlap", 260, 260)
    L = Layout("followup_overlap", "Whole-move BVH: follow-ups whose torso meshes intersect at the catalog or family placement",
               "Worst sample by torso-torso intersecting triangle pairs; catalog vs family placement at that sample.")
    per: dict[str, dict] = {}
    for t in moves["tiles"]:
        mid, label, s = t["tile"].split("__")
        per.setdefault(mid, {}).setdefault(label, []).append((int(s), t["by_category"]["torso"]))
    for mid in sorted(per, key=int):
        worst = max(((tor, s, label) for label, v in per[mid].items() if label in ("catalog", "family") for s, tor in v),
                    key=lambda x: (x[0], -x[1]))
        if worst[0] == 0:
            continue
        row = m["followups"][mid]
        s = worst[1]
        cells = []
        for label, pl in (("catalog", row["catalog_placement"]), ("family", row["family_placement"])):
            if pl is None:
                cells += [{"blank": "no catalog placement"}] * 2
                continue
            tor = dict(per[mid][label]).get(s)
            for view in ("three_quarter", "top"):
                tid = f"{mid}_{label}__{view}"
                bodies = followup_bodies(S, f"{mid}{label}", row, s, pl["t"], pl["yaw"], [0, 0, 0], 0.0)
                S.tile(f"{mid}_{view}", tid, view, f"{label} {view}", bodies)
                cells.append({"id": tid, "caption": f"{label} s{s} torso {tor} {view.replace('_', ' ')}"})
        L.row(f"{mid} {kc.display_name(row['name'], row['actor_glb'])}: worst torso intersection {worst[0]} tri pairs at s{s} ({worst[2]})", cells)
    S.write(w)
    L.write(w)


def record170(w: Path, m: dict) -> None:
    S = kc.Spec("record170", 240, 240)
    r = m["record170"]["pose_vs_catch"]
    L = Layout("record170", "Record 170 (13577/13578, mislabelled 'Catching a kick') vs the real catch clips",
               f"Single bodies at the origin, kicker-side view. 13577 is >= {r['13577']['min_cm']} cm from the catcher pose and "
               f"13578 >= {r['13578']['min_cm']} cm from the kicker pose: a lying pin-hold continuation, not a kick catch.")
    cells = []
    for fid, s, color in ((13577, 0, kc.CATCHER_C), (13577, 15, kc.CATCHER_C), (13578, 0, kc.KICKER_C), (13578, 15, kc.KICKER_C),
                          (C, 0, kc.CATCHER_C), (K, 0, kc.KICKER_C)):
        tid = f"r170__{fid}_{s}"
        S.tile("r170", tid, "catcher_side", f"{fid} s{s}", [S.body(f"b{fid}_{s}", fid, s, color=color)])
        cells.append({"id": tid, "caption": f"{fid} s{s}"})
    L.row("13577 / 13578 (record 170) and 11888 / 11889 (catch)", cells)
    S.write(w)
    L.write(w)


def main():
    w = Path(sys.argv[1])
    m = kc.read_json(w / "measure.json")
    validate = kc.read_json(w / "overlap_validate.json")
    moves = kc.read_json(w / "overlap_moves.json")
    rec = m["fit"]["recommended"]
    tc, yc = rec["t"], rec["yaw"]
    catch_pair(w, tc, yc, validate)
    catch_placement(w, m, kc.read_json(w / "facts.json"), validate)
    kick_entry(w, m, tc, yc)
    followup_starts(w, m, tc, yc)
    followup_overlap(w, m, moves)
    record170(w, m)
    print("tiles: " + ", ".join(SHEETS))


if __name__ == "__main__":
    main()
