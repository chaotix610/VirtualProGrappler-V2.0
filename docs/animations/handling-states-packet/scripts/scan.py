"""Exhaustive pose scan of all 5,789 animation GLBs for the handling states (joints only, read-only).

    python3 -I docs/animations/handling-states-packet/scripts/scan.py <work_dir>

Reuses the back-hold packet's joints-only glTF decoder (same node FK as rig_tools.decode_clip). For every GLB it
computes the pelvis-relative mean joint distance (cm, posture + yaw, not location) of:
* frame 0 against the cornered poses (stuck kinds 1-3 both sides 12050/12051/12056-12059, the code-8 entry 12063,
  leaning 12147-12150) and the standing stance 12519 / 11737 (58/59 and 60/61 starts);
* frame 0 and every second frame against frame 0 of each carry loop half (13477/13478, 13467/13468, 13487/13488,
  13831/13832, 14123/14124, 16849/16850), to find shared carry-walk clips;
* its last frame against the same corner and carry references.
Clips within START_CM at frame 0 (or ANY_CM at any frame for the carry loops) are kept with motion descriptors.
The final frame and frame 0 of every clip are also kept (scan_poses.npz) to classify end poses by nearest clip.
Writes scan.json and scan_poses.npz in work_dir.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(HERE))
import importlib.util  # noqa: E402

import hs_common as h  # noqa: E402,F401  (puts rig_tools on the path for the decoder)

_spec = importlib.util.spec_from_file_location(
    "back_hold_scan", REPO / "docs" / "animations" / "back-hold-run-option-packet" / "scripts" / "scan.py")
bh = importlib.util.module_from_spec(_spec)  # back-hold packet decoder: joints_only, describe
_spec.loader.exec_module(bh)

ANIM = REPO / "assets" / "animations"
CORNER_REFS = [12050, 12051, 12056, 12057, 12058, 12059, 12063, 12147, 12148, 12149, 12150]
STANCE_REFS = [12519, 11737]
CARRY_LOOPS = [13477, 13478, 13467, 13468, 13487, 13488, 13831, 13832, 14123, 14124, 16849, 16850]
START_CM, ANY_CM = 8.0, 6.0


def dist_many(frames, refs):
    """Mean joint distance (cm) of each frame [f,19,3] to each ref [r,19,3], pelvis-relative."""
    a = frames - frames[:, :1, :]
    b = refs - refs[:, :1, :]
    return np.linalg.norm(a[:, None] - b[None], axis=-1).mean(-1) * 100


def main():
    work = Path(sys.argv[1])
    t0 = time.time()
    index = {r["path"]: r for r in json.loads((work / "glb_index.json").read_text())["rows"]}
    path_of = {r["file"]: r["path"] for r in index.values()}
    ref_ids = CORNER_REFS + STANCE_REFS + CARRY_LOOPS
    refs = np.stack([bh.joints_only(ANIM / path_of[i])["P"][0] for i in ref_ids])
    n_corner, n_stance = len(CORNER_REFS), len(STANCE_REFS)
    carry_slice = slice(n_corner + n_stance, len(ref_ids))
    paths = sorted(ANIM.rglob("*.glb"))
    rows, failures, first, last, ids = [], [], [], [], []
    for p in paths:
        rel = str(p.relative_to(ANIM))
        try:
            c = bh.joints_only(p)
        except Exception as e:  # noqa: BLE001
            failures.append([rel, repr(e)[:120]])
            continue
        P = c["P"]
        fid = index[rel]["file"]
        first.append(P[0])
        last.append(P[-1])
        ids.append(fid)
        d0 = dist_many(P[:1], refs)[0]
        dl = dist_many(P[-1:], refs)[0]
        dany = dist_many(P[::2], refs[carry_slice]).min(0)
        keep_start = d0.min() <= START_CM
        keep_any = dany.min() <= ANY_CM
        if not (keep_start or keep_any):
            continue
        best = int(np.argmin(d0))
        row = {"file": fid, "path": rel, "catalog_name": index[rel]["catalog_name"],
               "start_best": [ref_ids[best], round(float(d0[best]), 2)],
               "start_cm": {str(r): round(float(v), 2) for r, v in zip(ref_ids, d0) if v <= 15.0},
               "end_cm": {str(r): round(float(v), 2) for r, v in zip(ref_ids, dl) if v <= 15.0},
               "carry_any_frame_cm": {str(r): round(float(v), 2) for r, v in zip(CARRY_LOOPS, dany) if v <= 10.0},
               **bh.describe(P)}
        rows.append(row)
    np.savez_compressed(work / "scan_poses.npz", ids=np.asarray(ids), first=np.asarray(first, np.float32),
                        last=np.asarray(last, np.float32))
    rows.sort(key=lambda r: (r["start_best"][1], r["file"]))
    corner_start = [r for r in rows if r["start_best"][0] in CORNER_REFS and r["start_best"][1] <= START_CM]
    carry_hits = [r for r in rows if r["carry_any_frame_cm"]]
    result = {"glbs_scanned": len(paths), "decoded": len(ids), "failures": failures, "references": ref_ids,
              "start_threshold_cm": START_CM, "any_frame_threshold_cm": ANY_CM,
              "corner_start_clips": len(corner_start), "carry_loop_matches": len(carry_hits),
              "matches": rows, "seconds": round(time.time() - t0, 1)}
    (work / "scan.json").write_text(json.dumps(result, indent=1))
    print(f"scan: {len(paths)} GLBs ({len(failures)} failures) in {result['seconds']} s; {len(rows)} kept, "
          f"{len(corner_start)} start in a cornered pose, {len(carry_hits)} contain a carry-loop pose")


if __name__ == "__main__":
    main()
