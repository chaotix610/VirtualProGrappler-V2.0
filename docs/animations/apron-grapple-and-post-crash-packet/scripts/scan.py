"""Scan of all animation GLBs for the shared apron-grapple family and the post-crash clip.

    python3 -I docs/animations/apron-grapple-and-post-crash-packet/scripts/scan.py <out_dir>

Pure Python + numpy (joints-only decoder of the back-hold packet). For every GLB under assets/animations it decodes
the 19 joints at every baked sample. For each target clip (the 14 apron-grapple files, 11902/11903, 12625 and the
fixture/brick chains) it reports:
  * identical: other files whose samples match within 0.1 mm;
  * near: other files with the same sample count whose yaw-aligned, pelvis-relative poses differ by < 4 cm on average;
  * postures: the nearest (file, frame) poses anywhere in the library to the clip's first and last frame
    (yaw-invariant, pelvis-relative mean joint distance), plus the fit against named reference poses;
  * motion: facing at the ends, pelvis heights, root travel.
It also lists every GLB whose path or embedded name mentions the apron, ringside, posts or pulling out of the ring.
Writes scan.json.
"""
from __future__ import annotations

import re
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402

import common as c  # noqa: E402

TARGETS = sorted({f for pair in c.APRON.values() for f in pair} | {11902, 11903, 12625, 12603, 12147, 12148, 12149,
                                                                     12005, 12003})
NAME_RE = re.compile(r"apron|ringside|ring.?post|\bpost\b|pull.?out|outside", re.I)


def aligned(P):
    """Whole clip rotated so frame 0 faces bearing 0, pelvis-relative per frame."""
    return c.rot_y(c.rel(P), -c.facing(P[0])).astype(np.float32)


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    idx = c.glb_index()
    clips, pose_bank, pose_keys, failures = {}, [], [], []
    for fid, entries in idx.items():
        for e in entries:
            try:
                P = c.bh_scan.joints_only(c.ANIM / e["path"])["P"]
            except Exception as ex:  # noqa: BLE001
                failures.append([e["path"], repr(ex)[:120]])
                continue
            clips[(fid, e["path"])] = P
            for f in range(0, len(P), 2):
                pose_keys.append((fid, f))
            pose_bank.append(c.normalized(P[::2]).astype(np.float32))
    bank = np.concatenate(pose_bank)
    decode_s = time.time() - t0
    by_len = {}
    for key, P in clips.items():
        by_len.setdefault(len(P), []).append(key)
    refs = {k: c.reference_pose(k) for k in c.REFERENCE_POSES}

    def nearest(pose, exclude, k=6):
        d = np.linalg.norm(bank - c.normalized(pose)[None], axis=-1).mean(1) * 100
        order = np.argsort(d)
        res, seen = [], set()
        for i in order:
            fid, f = pose_keys[i]
            if fid in exclude or fid in seen:
                continue
            seen.add(fid)
            res.append({"file": fid, "frame": f, "cm": round(float(d[i]), 2), "path": idx[fid][0]["path"]})
            if len(res) == k:
                break
        return res

    targets = {}
    for fid in TARGETS:
        key = next(k for k in clips if k[0] == fid)
        P = clips[key]
        A = aligned(P)
        identical, near = [], []
        for other in by_len.get(len(P), []):
            if other == key:
                continue
            Q = clips[other]
            if float(np.abs(Q - P).max()) < 1e-4:
                identical.append({"file": other[0], "path": other[1]})
                continue
            d = float(np.linalg.norm(aligned(Q) - A, axis=-1).mean() * 100)
            if d < 4.0:
                near.append({"file": other[0], "path": other[1], "mean_cm": round(d, 2)})
        exclude = {fid} | {i["file"] for i in identical}
        targets[str(fid)] = {
            "path": key[1], "samples": int(len(P)), "identical": identical, "near_same_length": near,
            "facing_deg": [round(c.facing(P[0]), 1), round(c.facing(P[-1]), 1)],
            "pelvis_y_m": [round(float(P[0, 0, 1]), 3), round(float(P[:, 0, 1].min()), 3), round(float(P[-1, 0, 1]), 3)],
            "root_travel_m": [round(float(P[-1, 0, 0] - P[0, 0, 0]), 3), round(float(P[-1, 0, 2] - P[0, 0, 2]), 3)],
            "start_reference_fits": {k: c.fit(P[0], r, 2.0) for k, r in refs.items()},
            "end_reference_fits": {k: c.fit(P[-1], r, 2.0) for k, r in refs.items()},
            "start_nearest_library_poses": nearest(P[0], exclude),
            "end_nearest_library_poses": nearest(P[-1], exclude),
        }
    names = sorted({(fid, e["path"], e["name"]) for fid, es in idx.items() for e in es
                    if NAME_RE.search(e["path"]) or NAME_RE.search(str(e["name"]))}, key=lambda x: x[1])
    result = {"glbs_scanned": sum(len(v) for v in idx.values()), "distinct_ids": len(idx), "failures": failures,
              "decode_seconds": round(decode_s, 1), "seconds": round(time.time() - t0, 1),
              "pose_bank_size": int(len(bank)), "targets": targets,
              "name_hits": [{"file": f, "path": p, "name": n} for f, p, n in names]}
    c.dump(result, out / "scan.json")
    print(f"scan: {result['glbs_scanned']} GLBs ({result['distinct_ids']} ids) in {result['seconds']} s; "
          f"{len(names)} name hits; failures {len(failures)}")
    for fid, t in targets.items():
        print(f"  {fid} n{t['samples']} identical {[i['file'] for i in t['identical']]} near "
              f"{[(n['file'], n['mean_cm']) for n in t['near_same_length']]} start~{t['start_nearest_library_poses'][0]['file']}"
              f"@{t['start_nearest_library_poses'][0]['cm']} end~{t['end_nearest_library_poses'][0]['file']}"
              f"@{t['end_nearest_library_poses'][0]['cm']}")


if __name__ == "__main__":
    main()
