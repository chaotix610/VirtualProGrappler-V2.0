"""Scans every animation GLB plus nm-engine-animations.csv / nm-player-states.csv / the catalog for clips that could be a
lying or sitting wrestler's ground-strike hit reaction.

    python3 -I -B docs/animations/ground-strikes-packet/scripts/scan.py <work_dir>

* Census: every GLB's embedded file id (asset.extras.animation_file), directory and sample count; ids with no catalog /
  file-map identity.
* Text evidence: engine-animation rows whose name or `used_by` mentions state 99, a lying hit, a ground attack or sitting.
* Motion evidence (all GLBs are decoded): a clip is a *reaction candidate* when its first pose is within 12 cm
  (mean pelvis-relative joint distance after the best yaw) of one of the 28 poses state 49 can hold (12877-12900,
  12202, 12227, 12520, 12521), its pelvis never rises above 0.60 m, it lasts at most 60 updates, and it ends lying or
  sitting. Loops whose first and last pose agree and that barely move (the 49 poses themselves) are labelled so.
Writes scan.json in work_dir.
"""
from __future__ import annotations

import re
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gs_common as gs  # noqa: E402
import numpy as np  # noqa: E402

LIE_POSES = (*range(12877, 12901), gs.SIT_UP, gs.SIT_DOWN, gs.LYING_UP, gs.LYING_DOWN)
ENGINE_RX = re.compile(r"\b99\b|lying|ground attack|sitting|sit up|stomp", re.I)
MAX_FIT, MAX_PELVIS, MAX_LEN = 12.0, 0.60, 60


def canonical() -> dict[int, np.ndarray]:
    return {f: gs.P(f, 0) for f in LIE_POSES}


def best_pose(p, poses) -> tuple[int, float]:
    d = {f: gs.yaw_fit(p, q)[0] for f, q in poses.items()}
    k = min(d, key=lambda f: (d[f], f))
    return k, gs.r(d[k], 2)


def one(path: str) -> dict:
    head = gs.glb_json_head(gs.ANIM / path)
    fid = (head.get("asset", {}).get("extras") or {}).get("animation_file")
    c = gs.rt.decode_clip(path)
    p = c["P"]
    pel = p[:, gs.PELVIS]
    return {"path": path, "file": None if fid is None else int(fid), "samples": len(p),
            "pelvis_max_cm": gs.r(float(pel[:, 1].max()) * 100, 1), "pelvis_first_cm": gs.r(float(pel[0, 1]) * 100, 1),
            "start": p[0].tolist() if pel[:, 1].max() <= MAX_PELVIS else None,
            "end": p[-1].tolist() if pel[:, 1].max() <= MAX_PELVIS else None,
            "travel_cm": gs.r(float(np.hypot(*(pel[-1] - pel[0])[[0, 2]])) * 100, 1),
            "motion_cm": gs.r(float(np.linalg.norm(p - p[0], axis=-1).mean(1).max()) * 100, 1)}


def main() -> None:
    out = Path(sys.argv[1])
    paths = sorted(str(p.relative_to(gs.ANIM)) for p in gs.ANIM.rglob("*.glb"))
    gs.catalog(), gs.file_map()
    with ProcessPoolExecutor(max_workers=8) as ex:
        rows = list(ex.map(one, paths, chunksize=64))
    by_file: dict[int, dict] = {}
    for r_ in rows:
        if r_["file"] is not None:
            by_file.setdefault(r_["file"], r_)
    catalog_paths = {a["path"]: a["id"] for a in gs.catalog()}
    poses = canonical()
    move_role: dict[int, set[str]] = {}
    for f, ts in gs.timing_by_file().items():
        move_role[f] = {t["role"] for t in ts}

    low, candidates = 0, []
    for r_ in rows:
        if r_["start"] is None:
            continue
        low += 1
        if r_["samples"] - 1 > MAX_LEN:
            continue
        s, sd = best_pose(np.array(r_["start"]), poses)
        if sd > MAX_FIT:
            continue
        e, ed = best_pose(np.array(r_["end"]), poses)
        f = r_["file"]
        eng = gs.engine().get(f)
        candidates.append({
            "file": f, "path": r_["path"], "catalog_id": catalog_paths.get(r_["path"]), "file_map": gs.file_map().get(f),
            "updates": r_["samples"] - 1, "start_pose": s, "start_fit_cm": sd, "end_pose": e, "end_fit_cm": ed,
            "pelvis_max_cm": r_["pelvis_max_cm"], "travel_cm": r_["travel_cm"], "motion_cm": r_["motion_cm"],
            "move_roles": sorted(move_role.get(f, ())), "engine_name": eng["anvil_name"] if eng else None,
            "engine_used_by": eng["used_by"] if eng else None,
            "state_49_pose": f in LIE_POSES})
    candidates.sort(key=lambda c: (c["file"] if c["file"] is not None else 10 ** 9, c["path"]))
    for c in candidates:
        used = c["engine_used_by"] or ""
        c["class"] = ("ground-strike reaction (99)" if c["file"] in gs.REACTIONS else
                      "dive reaction on a lying target (99)" if c["file"] in gs.DIVE_LYING else
                      "state 49 pose" if c["state_49_pose"] else
                      "move or paired-hold receiver" if "receiver" in c["move_roles"] else
                      "move actor" if c["move_roles"] else
                      "engine: " + used if used else "no name row")

    engine_rows = [{"file": f, "anvil_name": e["anvil_name"], "used_by": e["used_by"], "length": int(e["length_updates"]),
                    "end_code": int(e["end_code"]), "glb": (by_file.get(f) or {}).get("path")}
                   for f, e in sorted(gs.engine().items()) if ENGINE_RX.search(e["anvil_name"] + " " + e["used_by"])]
    states_99 = {str(s): row["label"] for s, row in gs.states().items()
                 if re.search(r"\b99\b", (row["static_setter_targets"] or "") + " " + (row["leaves_to"] or ""))}
    neighbours = [{"file": f, "path": (by_file.get(f) or {}).get("path"), "samples": (by_file.get(f) or {}).get("samples"),
                   "engine_name": gs.engine()[f]["anvil_name"] if f in gs.engine() else None} for f in range(12896, 12915)]
    data = {"glb_count": len(rows), "distinct_embedded_ids": len(by_file),
            "directories": dict(sorted(Counter(r_["path"].split("/")[0] for r_ in rows).items())),
            "low_pelvis_clips": low, "criteria": {"start_fit_cm": MAX_FIT, "pelvis_max_m": MAX_PELVIS, "updates_max": MAX_LEN},
            "candidate_classes": dict(sorted(Counter(c["class"] for c in candidates).items())),
            "candidates": candidates, "engine_rows": engine_rows, "states_that_set_99": states_99,
            "neighbours_of_12901": neighbours}
    gs.write_json(out / "scan.json", data)
    print(f"scan: {len(rows)} GLBs ({len(by_file)} ids), {low} with the pelvis below {MAX_PELVIS} m throughout, "
          f"{len(candidates)} start in a state-49 pose, states that set 99: {sorted(states_99, key=int)}")


if __name__ == "__main__":
    main()
