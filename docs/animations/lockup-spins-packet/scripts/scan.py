"""Exhaustive scan of all animation GLBs for lock-up spins / turn-outs and dazed-spin (151/152) candidates.

    python3 -I docs/animations/lockup-spins-packet/scripts/scan.py <out_dir>

Uses the back-hold packet's joints-only decoder (scan.joints_only, verified there against rig_tools.decode_clip).
For each GLB it fits (best yaw, pelvis-relative mean joint distance) the first and last samples against:
* every loop frame of the eight hold halves (front, back, front corner, back corner lock-up),
* every frame of the dazed loops 12556 (runtime 50) and 12558 (source sample for 50), and frame 0 of 12557/12559,
* back to stance 12519 and every frame of standing 11737,
* the grab-contact frames of the weak and strong attempts (11892 f13-14, 11893 f20-21).
Classes (thresholds in cm):
* A  hold -> hold transition: start <= 5 from a hold half, end <= 5 from a hold half, and either a different half
     or a turn of 45 deg or more (excludes the loops themselves);
* B  stance -> hold: start <= 3 from stance/standing, end <= 5 from a hold half;
* C  dazed spin: start <= 6 and end <= 6 from a dazed frame with a net turn of 45 deg or more;
* D  dazed -> hold or hold -> dazed (a dazed wrestler grabbed into a hold, or let go dazed): start <= 6 from dazed and
     end <= 5 from a hold half, or the reverse;
* E  grab contact -> hold: start <= 4 from a grab-contact frame, end <= 5 from a hold half.
It also lists joint-identical (max |d| < 1e-6 m) and near-identical (world mean < 1 cm) clips of every candidate
file. Writes scan.json.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np  # noqa: E402

import common as cm  # noqa: E402

sys.path.insert(0, str(cm.REPO / "docs" / "animations" / "back-hold-run-option-packet" / "scripts"))
import scan as bh  # noqa: E402

CANDIDATES = [11929, 11930, 11933, 11934, 11935, 11936, 11937, 11938, 11939, 11940]


def refs():
    out = []  # (label, pose)
    for name, h in cm.HOLDS.items():
        for role in ("actor", "receiver"):
            for k, p in enumerate(cm.P(h[role])):
                out.append((f"hold:{name}.{role}", k, p))
    for fid in (12556, 12558):
        for k, p in enumerate(cm.P(fid)):
            out.append((f"dazed:{fid}", k, p))
    for fid in (12557, 12559):
        out.append((f"dazed:{fid}", 0, cm.P(fid, 0)))
    out.append(("stance:12519", 0, cm.P(12519, 0)))
    for k, p in enumerate(cm.P(11737)):
        out.append(("stance:11737", k, p))
    for fid, frames in ((11892, (13, 14)), (11893, (20, 21))):
        for k in frames:
            out.append((f"grab:{fid}", k, cm.P(fid, k)))
    return out


def batch_fit(E, T, chunk=256):
    """E (N, J, 3), T (M, J, 3) pelvis-relative -> distance cm (N, M) and yaw deg (N, M), in chunks of N."""
    parts = [_batch_fit(E[i:i + chunk], T) for i in range(0, len(E), chunk)]
    return np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts])


def _batch_fit(E, T):
    num = np.einsum("nj,mj->nm", E[..., 0], T[..., 2]) - np.einsum("nj,mj->nm", E[..., 2], T[..., 0])
    den = np.einsum("nj,mj->nm", E[..., 0], T[..., 0]) + np.einsum("nj,mj->nm", E[..., 2], T[..., 2])
    th = np.arctan2(num, den)
    c, s = np.cos(th)[..., None], np.sin(th)[..., None]
    rx = T[None, :, :, 0] * c + T[None, :, :, 2] * s
    rz = -T[None, :, :, 0] * s + T[None, :, :, 2] * c
    d = np.sqrt((rx - E[:, None, :, 0]) ** 2 + (T[None, :, :, 1] - E[:, None, :, 1]) ** 2 + (rz - E[:, None, :, 2]) ** 2)
    return d.mean(-1) * 100, np.degrees(th)


def best_by_group(D, Y, labels):
    groups = {}
    for i, lab in enumerate(labels):
        groups.setdefault(lab, []).append(i)
    out = {}
    for lab, idx in groups.items():
        j = idx[int(np.argmin(D[idx]))]
        out[lab] = (float(D[j]), float(Y[j]))
    return out


def main():
    out_dir = Path(sys.argv[1])
    t0 = time.time()
    R = refs()
    labels = [x[0] for x in R]
    T = cm.rel(np.stack([x[2] for x in R]))
    paths = sorted(bh.ANIM.rglob("*.glb"))
    starts, ends, meta, failures, keep = [], [], [], [], {}
    want_lengths = {len(cm.P(f)) for f in CANDIDATES}
    for p in paths:
        try:
            c = bh.joints_only(p)
        except Exception as e:  # noqa: BLE001
            failures.append([str(p.relative_to(bh.ANIM)), repr(e)[:120]])
            continue
        Pc = c["P"]
        starts.append(Pc[0])
        ends.append(Pc[-1])
        fac = cm.unwrapped_facing(Pc[:: max(1, len(Pc) // 40)] if len(Pc) > 80 else Pc)
        meta.append({"file": c["file"], "path": str(p.relative_to(bh.ANIM)), "samples": int(len(Pc)),
                     "facing_rotation_deg": round(float(fac[-1] - fac[0]), 1),
                     "pelvis_travel_xz_m": round(float(np.linalg.norm((Pc[-1, 0] - Pc[0, 0])[[0, 2]])), 3)})
        if len(Pc) in want_lengths:
            keep[len(meta) - 1] = Pc
    S, E = cm.rel(np.stack(starts)), cm.rel(np.stack(ends))
    DS, YS = batch_fit(S, T)
    DE, YE = batch_fit(E, T)
    classes = {k: [] for k in "ABCDE"}
    rows = []
    for i, m in enumerate(meta):
        bs, be = best_by_group(DS[i], YS[i], labels), best_by_group(DE[i], YE[i], labels)

        def best(groups, prefix):
            cand = [(v[0], v[1], k) for k, v in groups.items() if k.startswith(prefix)]
            return min(cand) if cand else (1e9, 0.0, "")
        hs, he = best(bs, "hold:"), best(be, "hold:")
        ds, de = best(bs, "dazed:"), best(be, "dazed:")
        ss, gs = best(bs, "stance:"), best(bs, "grab:")
        row = {**m, "start": {"hold": [hs[2], round(hs[0], 2), round(hs[1], 1)], "dazed": [ds[2], round(ds[0], 2), round(ds[1], 1)],
                              "stance": [ss[2], round(ss[0], 2)], "grab": [gs[2], round(gs[0], 2)]},
               "end": {"hold": [he[2], round(he[0], 2), round(he[1], 1)], "dazed": [de[2], round(de[0], 2), round(de[1], 1)]}}
        turn = cm.wrap(he[1] - hs[1])
        if hs[0] <= 5 and he[0] <= 5 and (hs[2] != he[2] or abs(turn) >= 45):
            classes["A"].append({**row, "hold_turn_deg": round(turn, 1)})
        if ss[0] <= 3 and he[0] <= 5:
            classes["B"].append(row)
        dturn = cm.wrap(de[1] - ds[1])
        if ds[0] <= 6 and de[0] <= 6 and abs(dturn) >= 45:
            classes["C"].append({**row, "dazed_turn_deg": round(dturn, 1)})
        if (ds[0] <= 6 and he[0] <= 5) or (hs[0] <= 5 and de[0] <= 6):
            classes["D"].append(row)
        if gs[0] <= 4 and he[0] <= 5:
            classes["E"].append(row)
        rows.append(row)
    # Duplicates of the candidate files.
    by_file = {}
    for i, m in enumerate(meta):
        by_file.setdefault(m["file"], []).append(i)
    dups = {}
    for f in CANDIDATES:
        mine = [i for i in by_file.get(f, []) if i in keep]
        if not mine:
            continue
        Pf = keep[mine[0]]
        exact, near = [], []
        for i, Pc in keep.items():
            if i in mine or Pc.shape != Pf.shape:
                continue
            dmax = float(np.abs(Pc - Pf).max())
            dmean = float(np.linalg.norm(Pc - Pf, axis=-1).mean() * 100)
            if dmax < 1e-6:
                exact.append(meta[i]["file"])
            elif dmean < 1.0:
                near.append([meta[i]["file"], round(dmean, 3)])
        dups[str(f)] = {"joint_identical": sorted(exact), "near_identical_cm": near}
    # Partner (file +/- 1) context for the C and D matches.
    index = {m["file"]: i for i, m in enumerate(meta)}
    for k in ("C", "D"):
        for row in classes[k]:
            for off in (-1, 1):
                j = index.get(row["file"] + off) if row["file"] else None
                if j is not None:
                    row[f"partner_{'+' if off > 0 else '-'}1"] = {"file": meta[j]["file"], "start": rows[j]["start"], "end": rows[j]["end"]}
    result = {"glbs_scanned": len(paths), "decoded": len(meta), "failures": failures, "reference_poses": len(R),
              "seconds": round(time.time() - t0, 1), "counts": {k: len(v) for k, v in classes.items()},
              "classes": classes, "duplicates": dups}
    cm.write_json(out_dir / "scan.json", result)
    print(f"scanned {len(paths)} GLBs ({len(meta)} decoded, {len(failures)} failures) in {result['seconds']} s;",
          {k: len(v) for k, v in classes.items()})
    for k, v in classes.items():
        print(k, [(x["file"], x["start"]["hold"][0] if k != "C" else x["start"]["dazed"][0],
                   x["end"]["hold"][0] if k != "C" else x["end"]["dazed"][0]) for x in v][:60])
    print("dups", dups)


if __name__ == "__main__":
    main()
