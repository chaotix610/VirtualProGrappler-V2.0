"""Exhaustive scan of every animation GLB for mat rolls, roll exits and roll entries (pure Python + numpy).

    python3 -I docs/animations/rollaway-153-packet/scripts/scan.py <work_dir>

For each GLB under assets/animations (5,789 files; embedded `asset.extras.animation_file` identities) it decodes the 19
joints at every baked sample (the back-hold packet's joints-only decoder, unchanged) and records:
  * name hits: path or embedded animation name mentioning roll / rolling / lying / mat;
  * a lying-roll classifier: fraction of samples with the pelvis below 0.35 m, the accumulated roll of the chest
    normal about the pelvis -> neck axis on those samples, and the pelvis travel across the body axis;
  * sample-identical duplicates of the ten roll-family clips;
  * yaw-searched nearest library poses (2 degree steps, pelvis XZ rebased, pelvis height kept) to every roll-family
    clip's last sample among all clips' first samples (exit candidates) and to its first sample among all clips' last
    samples (entry candidates).
Writes <work_dir>/scan.json.
"""
from __future__ import annotations

import re
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402

import ra_common as c  # noqa: E402

NAME_RE = re.compile(r"roll|lying|on.the.mat|mat\b", re.I)
LOW_Y = 0.35
YAWS = np.arange(-180.0, 180.0, 2.0)


def vec_roll(P):
    """Vectorised `ra_common.roll_angles` increments (degrees) and a per-step 'both samples low' mask."""
    axis = P[:, c.NECK] - P[:, 0]
    axis /= np.linalg.norm(axis, axis=1, keepdims=True) + 1e-12
    n = np.cross(P[:, c.SH_L] - P[:, c.SH_R], P[:, c.NECK] - P[:, 0])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    a = axis[:-1] + axis[1:]
    a /= np.linalg.norm(a, axis=1, keepdims=True) + 1e-12
    n0 = n[:-1] - a * np.sum(n[:-1] * a, 1, keepdims=True)
    n1 = n[1:] - a * np.sum(n[1:] * a, 1, keepdims=True)
    ang = np.degrees(np.arctan2(np.sum(np.cross(n0, n1) * a, 1), np.sum(n0 * n1, 1)))
    ok = (np.linalg.norm(n0, axis=1) > 1e-6) & (np.linalg.norm(n1, axis=1) > 1e-6)
    low = (P[:-1, 0, 1] < LOW_Y) & (P[1:, 0, 1] < LOW_Y)
    return np.where(ok, ang, 0.0), low


def rebased(p):
    return p - np.array([p[0, 0], 0.0, p[0, 2]])


def nearest(query, bank, keys, exclude, k=8):
    """Yaw-searched mean joint distance (cm) of `query` [19, 3] to every bank pose [N, 19, 3]."""
    q = rebased(query)
    best = np.full(len(bank), np.inf)
    best_yaw = np.zeros(len(bank))
    for yaw in YAWS:
        d = np.linalg.norm(bank - c.rot_y(q, yaw)[None], axis=-1).mean(1)
        better = d < best
        best[better] = d[better]
        best_yaw[better] = yaw
    order = np.argsort(best, kind="stable")
    out = []
    for i in order:
        if keys[i][0] in exclude:
            continue
        out.append({"file": int(keys[i][0]), "path": keys[i][1], "mean_cm": round(float(best[i] * 100), 1),
                    "yaw_deg": float(-best_yaw[i])})
        if len(out) == k:
            break
    return out


def main():
    work = Path(sys.argv[1])
    work.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    idx = c.ac.glb_index()
    clips, failures, names = {}, [], []
    for fid, entries in idx.items():
        for e in entries:
            try:
                clips[(int(fid), e["path"])] = c.ac.bh_scan.joints_only(c.ANIM / e["path"])["P"]
            except Exception as ex:  # noqa: BLE001
                failures.append([e["path"], repr(ex)[:120]])
            if NAME_RE.search(e["path"]) or NAME_RE.search(str(e["name"])):
                names.append({"file": int(fid), "path": e["path"], "name": e["name"]})
    decode_s = time.time() - t0
    keys = sorted(clips)

    rolls = []
    for key in keys:
        P = clips[key]
        if len(P) < 3:
            continue
        low_frac = float(np.mean(P[:, 0, 1] < LOW_Y))
        if low_frac < 0.6:
            continue
        inc, low = vec_roll(P)
        roll = float(np.sum(inc[low]))
        if abs(roll) < 150.0:
            continue
        axis0 = P[0, c.HEAD] - P[0, 0]
        across = np.array([axis0[2], 0.0, -axis0[0]])
        across /= np.linalg.norm(across) + 1e-12
        tr = P[-1, 0] - P[0, 0]
        rolls.append({"file": key[0], "path": key[1], "samples": int(len(P)), "low_fraction": round(low_frac, 2),
                      "roll_deg_low": round(roll, 1), "pelvis_travel_m": [round(float(v), 3) for v in tr],
                      "travel_across_body_axis_m": round(float(tr @ across), 3),
                      "posture_first_last": [c.posture(P[0]), c.posture(P[-1])],
                      "pelvis_y_first_last_m": [round(float(P[0, 0, 1]), 3), round(float(P[-1, 0, 1]), 3)]})
    rolls.sort(key=lambda r: r["path"])

    dups = {}
    for fid in c.ROLL_FAMILY:
        key = next(k for k in keys if k[0] == fid)
        P = clips[key]
        dups[str(fid)] = [{"file": k[0], "path": k[1]} for k in keys
                          if k != key and len(clips[k]) == len(P) and float(np.abs(clips[k] - P).max()) < 1e-4]

    firsts = np.stack([rebased(clips[k][0]) for k in keys]).astype(np.float64)
    lasts = np.stack([rebased(clips[k][-1]) for k in keys]).astype(np.float64)
    exits, entries = {}, {}
    for fid in c.ROLL_FAMILY:
        key = next(k for k in keys if k[0] == fid)
        P = clips[key]
        same = {fid} | {d["file"] for d in dups[str(fid)]}
        exits[str(fid)] = nearest(P[-1], firsts, keys, same)
        entries[str(fid)] = nearest(P[0], lasts, keys, same)

    result = {"glbs_scanned": len(clips) + len(failures), "distinct_ids": len(idx), "failures": failures,
              "decode_seconds": round(decode_s, 1), "seconds": round(time.time() - t0, 1),
              "name_hits": sorted(names, key=lambda r: r["path"]),
              "lying_rolls": rolls, "duplicates": dups,
              "exit_candidates_first_samples": exits, "entry_candidates_last_samples": entries,
              "method": {"low_pelvis_m": LOW_Y, "roll_threshold_deg": 150.0, "low_fraction_min": 0.6,
                         "yaw_step_deg": 2.0, "metric": "mean joint distance, pelvis XZ rebased, heights kept"}}
    c.dump(result, work / "scan.json")
    print(f"scan: {result['glbs_scanned']} GLBs ({result['distinct_ids']} ids) in {result['seconds']} s; "
          f"{len(names)} name hits; {len(rolls)} lying rolls; failures {len(failures)}")
    for fid in c.ROLL_FAMILY:
        e = exits[str(fid)][:3]
        print(f"  {fid}: dups {[d['file'] for d in dups[str(fid)]]} exits {[(x['file'], x['mean_cm']) for x in e]}")


if __name__ == "__main__":
    main()
