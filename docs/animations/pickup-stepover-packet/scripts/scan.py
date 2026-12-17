"""Scans every GLB under assets/animations for pick-up, step-over and hurdle material.

    python3 -I -B scan.py <work_dir>

* identity: `asset.extras.animation_file` against `animations[0].extras.file`, `extras.path` against the real path,
  and the sample count against `extras.played_half_frames`;
* names: every path that matches the pick-up / step-over vocabulary;
* pose search (joints of all clips, decoded with rig_tools):
  - `lift_pairs`: file f starts in the stance (12519) while file f+1 starts in a lying, sitting or all-fours pose, and
    f+1 leaves the mat or f bends to it. This is how an unlabelled pick-up would look;
  - `hurdles`: an upright start and an upright end, at least 1.2 m of horizontal travel, and both feet above 0.35 m at
    some sample (each foot on its own time, so a step-over qualifies too);
  - `duplicates`: sample-identical copies of the clips this packet uses;
* neighbours: every file number around the two families, named or not.
Writes scan.json.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import ps_common as ps  # noqa: E402
import numpy as np  # noqa: E402

NAMES = re.compile(r"pick(ing)?-?up|step(ping)?-over|hurdle|running-up|downed|on-the-mat|jump(ing)?-over|leap(ing)?-over|run(ning)?-over", re.I)
NEIGHBOURS = list(range(11949, 11953)) + list(range(11971, 11985)) + list(range(12150, 12262))
FAMILY = set(ps.pickup_files()) | {f + 1 for f in ps.pickup_files()}
L_FOOT, R_FOOT = ps.FEET


def main() -> None:
    work = Path(sys.argv[1])
    paths = sorted(ps.ANIM.rglob("*.glb"))
    ident = {"glbs": 0, "file_id_missing": 0, "file_id_mismatch": 0, "path_mismatch": 0, "names_missing": 0,
             "duplicate_file_ids": 0, "sample_mismatch": 0}
    rows, seen, path_mismatches = [], {}, []
    for p in paths:
        g = ps.glb_json_head(p)
        rel = str(p.relative_to(ps.ANIM))
        a = (g.get("animations") or [{}])[0]
        fid = (g.get("asset", {}).get("extras") or {}).get("animation_file")
        ex = a.get("extras") or {}
        ident["glbs"] += 1
        ident["file_id_missing"] += fid is None
        ident["file_id_mismatch"] += ex.get("file") != fid
        ident["path_mismatch"] += ex.get("path") not in (None, rel)
        if ex.get("path") not in (None, rel):
            path_mismatches.append({"file": fid, "path": rel, "embedded_path": ex["path"]})
        ident["names_missing"] += not a.get("name")
        ident["duplicate_file_ids"] += fid in seen
        seen[fid] = rel
        rows.append({"file": int(fid), "path": rel, "name": a.get("name"), "inner": ex.get("file"), "half": ex.get("played_half_frames")})

    stance, ly = ps.P(ps.STANCE, 0), {c: ps.P(f, 0) for c, f in ps.LYING.items()}
    joints = {}
    for q in rows:
        joints[q["file"]] = ps.rt.decode_clip(q["path"])["P"]
        q["samples"] = len(joints[q["file"]])
        ident["sample_mismatch"] += q["half"] != q["samples"] - 1

    def near_lying(p):
        return min((ps.yaw_fit(p, v)[0], c) for c, v in ly.items())

    by_file = {q["file"]: q for q in rows}
    lifts, hurdles = [], []
    for q in rows:
        f, A = q["file"], joints[q["file"]]
        up0, up1 = A[0, 0, 1] > 0.78, A[-1, 0, 1] > 0.78
        travel = ps.horiz(A[-1, 0] - A[0, 0]) * 100
        feet = [float(A[:, L_FOOT, 1].max()), float(A[:, R_FOOT, 1].max())]
        if up0 and up1 and travel >= 120 and min(feet) >= 0.35 and len(A) <= 45:
            c0, c1 = ps.yaw_fit(A[0], stance)[0], ps.yaw_fit(A[-1], stance)[0]
            hurdles.append({"file": f, "path": q["path"], "samples": len(A), "travel_cm": round(travel, 1),
                            "foot_peaks_m": ps.r(feet), "pelvis_peak_m": round(float(A[:, 0, 1].max()), 2),
                            "start_to_stance_cm": round(c0, 1), "end_to_stance_cm": round(c1, 1),
                            "engine_row": (ps.engine().get(f) or {}).get("used_by") or None})
        B = joints.get(f + 1)
        if up0 and B is not None and B[0, 0, 1] < 0.6 and ps.yaw_fit(A[0], stance)[0] <= 3:
            d, code = near_lying(B[0])
            if d <= 8:
                lifts.append({"actor": f, "receiver": f + 1, "actor_path": q["path"], "receiver_path": by_file[f + 1]["path"],
                              "receiver_starts": code, "receiver_start_cm": round(d, 1),
                              "receiver_pelvis_end_m": round(float(B[-1, 0, 1]), 2),
                              "actor_hands_low_m": round(float(A[:, list(ps.HANDS), 1].min()), 2),
                              "in_pickup_tree": f in FAMILY, "named_move": q["path"].startswith("moves/")})

    use = sorted(FAMILY | {ps.STEP_OVER, ps.HURDLE})
    dup = []
    for f in use:
        A = joints[f]
        same = [g for g, B in joints.items() if g != f and B.shape == A.shape and float(np.abs(A - B).max()) < 1e-5]
        if same:
            dup.append({"file": f, "identical": sorted(same)})

    neighbours = []
    for f in NEIGHBOURS:
        q = by_file.get(f)
        if not q:
            neighbours.append({"file": f, "path": None})
            continue
        A = joints[f]
        d, code = near_lying(A[0])
        neighbours.append({"file": f, "path": q["path"], "samples": q["samples"], "family": f in FAMILY or f in (ps.STEP_OVER, ps.HURDLE),
                           "pelvis_m": ps.r([A[0, 0, 1], A[-1, 0, 1]]), "start_to_stance_cm": round(ps.yaw_fit(A[0], stance)[0], 1),
                           "start_to_lying": [code, round(d, 1)], "used_by": (ps.engine().get(f) or {}).get("used_by")})
    picking_dir = sorted(q["file"] for q in rows if q["path"].startswith("shared/ground/picking-up/"))
    extras = {}
    for f in (11951, 11952, 16107):
        A = joints[f]
        extras[f] = {"path": by_file[f]["path"], "samples": len(A), "pelvis_first_last_m": ps.r([A[0, 0, 1], A[-1, 0, 1]]),
                     "hands_first_last_m": ps.r([A[0, list(ps.HANDS), 1].mean(), A[-1, list(ps.HANDS), 1].mean()]),
                     "start_to_stance_cm": round(ps.yaw_fit(A[0], stance)[0], 1), "end_to_stance_cm": round(ps.yaw_fit(A[-1], stance)[0], 1),
                     "travel_cm": round(ps.horiz(A[-1, 0] - A[0, 0]) * 100, 1),
                     "start_nearest_pickup_sample": min((round(float(np.linalg.norm(ps.rel(joints[k]) - ps.rel(A[0]), axis=-1).mean(1).min() * 100), 1), k)
                                                        for k in sorted(FAMILY))}
    data = {
        "identity": ident,
        "embedded_path_mismatches": path_mismatches,
        "packet_files_identity": [{"file": f, "path": by_file[f]["path"], "asset_extras": f, "animation_extras": by_file[f]["inner"],
                                   "samples": by_file[f]["samples"], "played_half_frames": by_file[f]["half"]} for f in use],
        "name_hits": [{"file": q["file"], "path": q["path"]} for q in rows if NAMES.search(q["path"])
                      and q["file"] not in FAMILY],
        "picking_up_folder": {"count": len(picking_dir), "files_outside_tree": [f for f in picking_dir if f not in FAMILY]},
        "lift_pairs": {"count": len(lifts), "in_tree": sum(x["in_pickup_tree"] for x in lifts),
                       "others": [x for x in lifts if not x["in_pickup_tree"]]},
        "hurdles": hurdles, "duplicates": dup, "unpaired_candidates": extras, "neighbours": neighbours,
    }
    ps.write_json(work / "scan.json", data)
    print(f"scan: {ident['glbs']} GLBs, mismatches {ident['file_id_mismatch'] + ident['path_mismatch']}, "
          f"{len(data['name_hits'])} other name hits, {len(lifts)} lift-shaped pairs ({data['lift_pairs']['in_tree']} in the tree), "
          f"{len(hurdles)} hurdle-shaped clips")


if __name__ == "__main__":
    main()
