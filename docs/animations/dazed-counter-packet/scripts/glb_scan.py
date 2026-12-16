"""Exhaustive scan of every animation GLB for dazed counters, roll-away dodges and dazed grab escapes.

    python3 -I -B docs/animations/dazed-counter-packet/scripts/glb_scan.py <work_dir>

Each of the 5,789 GLBs under assets/animations is decoded with the back-hold packet's joints-only decoder. Three
independent searches:

1. Identity: embedded `asset.extras.animation_file` and `animations[0].extras.file`, the animation name and the
   filename, matched against roll / dodge / evade / duck / dazed / stagger / doubled / escape / counter tokens.
2. Pose: the first and last samples of every clip are fitted (best yaw, pelvis-relative mean joint distance) against
   reference sets: DAZED = every frame of the dazed loops 12556/12558 and doubled over 12562, plus frame 0 of the
   recovery clips 12557/12559/12563; STAG = every frame of the 13-file stagger family; DEST = back to stance 12519
   and every frame of standing 11737; GUARD = first/last samples of the guard set 11863-11875; RUN = every frame of
   the run start/cycle files 11835/11836/11839-11842; HOLD = every frame of the front and back lock-up halves
   11905/11906/11909/11910.
3. Motion: pelvis height (first, minimum, last), root travel (pelvis xz, clip frame), hips facing turn.

A start is *dazed-specific* when it is <= 8 cm from DAZED or STAG and more than 12 cm from DEST (stagger frames near
the hit pose are ordinary standing poses). Classes (thresholds in cm):
* ESCAPE   dazed-specific start, end <= 12 from DEST, and travel >= 0.5 m or |hips turn| >= 45 deg;
* RECOVERY dazed-specific start, end <= 12 from DEST, smaller motion (the existing stun recoveries);
* ROLL     a standing roll: pelvis first >= 0.6 m, minimum <= 0.45 m, last >= 0.55 m and travel >= 1.0 m;
* DODGE    start and end <= 10 from DEST or GUARD, <= 40 samples, and pelvis minimum <= 0.75 m or lateral
           travel >= 0.35 m (12105-like);
* GRAB     dazed-specific start and end <= 6 from HOLD (a dazed wrestler grabbed into, or escaping into, a hold).
ROLL members under unidentified/ with no engine-CSV row are compared with 11887 as *discovered* candidates.
It also lists, for the four candidate clips (11887, 15320, 15321, 12105): joint-identical copies (max |d| < 1e-6 m),
near-identical clips (same length, world mean < 1 cm), posture-near clips (same length, per-frame yaw-fitted mean
< 3 cm), mirrored posture-near clips, and the nearest library poses to their first and last frames over every frame
of every GLB. Writes scan.json and scan_meta.npz (per-clip descriptors for the later stages).
"""
from __future__ import annotations

import re
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402

import dc_common as c  # noqa: E402

TOKENS = re.compile(r"roll|dodg|evad|evasion|duck|daze|stagger|doubled|escape|counter|crouch|avoid|sway|cartwheel",
                    re.I)
GUARD = list(range(11863, 11876))
RUN = [11835, 11836, 11839, 11840, 11841, 11842]
HOLDS = [11905, 11906, 11909, 11910]
GROUPS = ("DAZED", "STAG", "DEST", "GUARD", "RUN", "HOLD")
CAND = list(c.CANDIDATES)


def refs() -> list[tuple[str, str, int, np.ndarray]]:
    out = []
    for fid in [12556, 12558, 12562]:
        for k, p in enumerate(c.P(fid)):
            out.append(("DAZED", f"{fid}", k, p))
    for fid in c.RECOVERY_STARTS:
        out.append(("DAZED", f"{fid}", 0, c.P(fid, 0)))
    for fid in c.STAGGER_FAMILY:
        for k, p in enumerate(c.P(fid)):
            out.append(("STAG", f"{fid}", k, p))
    out.append(("DEST", "12519", 0, c.P(12519, 0)))
    for k, p in enumerate(c.P(11737)):
        out.append(("DEST", "11737", k, p))
    for fid in GUARD:
        if fid in c.glb_index():
            Pg = c.P(fid)
            out.append(("GUARD", f"{fid}", 0, Pg[0]))
            out.append(("GUARD", f"{fid}", len(Pg) - 1, Pg[-1]))
    for fid in RUN:
        for k, p in enumerate(c.P(fid)):
            out.append(("RUN", f"{fid}", k, p))
    for fid in HOLDS:
        for k, p in enumerate(c.P(fid)):
            out.append(("HOLD", f"{fid}", k, p))
    return out


def best(D, Y, groups, labels, frames, group):
    idx = np.flatnonzero(groups == group)
    j = idx[int(np.argmin(D[idx]))]
    return {"cm": round(float(D[j]), 2), "yaw": round(float(Y[j]), 1), "ref": labels[j], "frame": int(frames[j])}


def main():
    out_dir = Path(sys.argv[1])
    t0 = time.time()
    heads = c.glb_headers()
    paths = list(heads)
    R = refs()
    groups = np.array([x[0] for x in R])
    labels = [x[1] for x in R]
    frames = np.array([x[2] for x in R])
    T = c.rel(np.stack([x[3] for x in R]))
    clips, meta, failures = [], [], []
    for p in paths:
        try:
            Pc = c.bh.joints_only(c.ANIM / p)["P"].astype(np.float32)
        except Exception as e:  # noqa: BLE001
            failures.append([p, repr(e)[:160]])
            continue
        h = heads[p]
        fac = c.unwrapped_facing(Pc[:: max(1, len(Pc) // 40)] if len(Pc) > 80 else Pc)
        travel = Pc[-1, 0] - Pc[0, 0]
        meta.append({"path": p, "file": h["asset_file"], "anim_file": h["anim_file"], "name": h["name"],
                     "samples": int(len(Pc)),
                     "pelvis_y_m": [round(float(Pc[0, 0, 1]), 3), round(float(Pc[:, 0, 1].min()), 3),
                                    round(float(Pc[-1, 0, 1]), 3)],
                     "travel_m": [round(float(travel[0]), 3), round(float(travel[2]), 3)],
                     "travel_horizontal_m": round(float(np.hypot(travel[0], travel[2])), 3),
                     "hips_turn_deg": round(float(fac[-1] - fac[0]), 1),
                     "min_joint_y_m": round(float(Pc[:, :, 1].min()), 3)})
        clips.append(Pc)
    decode_s = time.time() - t0
    S = c.rel(np.stack([x[0] for x in clips]))
    E = c.rel(np.stack([x[-1] for x in clips]))
    DS, YS = c.batch_fit(S, T)
    DE, YE = c.batch_fit(E, T)
    classes = {k: [] for k in ("ESCAPE", "RECOVERY", "ROLL", "DODGE", "GRAB")}
    fits = []
    for i, m in enumerate(meta):
        st = {g: best(DS[i], YS[i], groups, labels, frames, g) for g in GROUPS}
        en = {g: best(DE[i], YE[i], groups, labels, frames, g) for g in GROUPS}
        fits.append({"start": st, "end": en})
        row = {**m, "start": st, "end": en}
        py = m["pelvis_y_m"]
        moved = m["travel_horizontal_m"] >= 0.5 or abs(m["hips_turn_deg"]) >= 45
        dazed_start = min(st["DAZED"]["cm"], st["STAG"]["cm"]) <= 8 and st["DEST"]["cm"] > 12
        row["dazed_specific_start"] = dazed_start
        if dazed_start and en["DEST"]["cm"] <= 12:
            classes["ESCAPE" if moved else "RECOVERY"].append(row)
        if py[0] >= 0.6 and py[1] <= 0.45 and py[2] >= 0.55 and m["travel_horizontal_m"] >= 1.0:
            classes["ROLL"].append(row)
        standing_s = min(st["DEST"]["cm"], st["GUARD"]["cm"])
        standing_e = min(en["DEST"]["cm"], en["GUARD"]["cm"])
        if (standing_s <= 10 and standing_e <= 10 and m["samples"] <= 40
                and (py[1] <= 0.75 or abs(m["travel_m"][0]) >= 0.35)):
            classes["DODGE"].append(row)
        if dazed_start and en["HOLD"]["cm"] <= 6:
            classes["GRAB"].append(row)
    token_hits = [{"path": m["path"], "file": m["file"], "name": m["name"], "samples": m["samples"],
                   "pelvis_y_m": m["pelvis_y_m"], "travel_m": m["travel_m"],
                   "start_dazed_cm": min(f["start"]["DAZED"]["cm"], f["start"]["STAG"]["cm"]),
                   "end_dest_cm": f["end"]["DEST"]["cm"]}
                  for m, f in zip(meta, fits) if TOKENS.search(f"{m['name']} {m['path']}")]

    # Candidate duplicates and nearest library poses.
    by_len = {}
    for i, Pc in enumerate(clips):
        by_len.setdefault(len(Pc), []).append(i)
    lib = np.concatenate(clips)
    owner = np.concatenate([np.full(len(Pc), i) for i, Pc in enumerate(clips)])
    lib_frame = np.concatenate([np.arange(len(Pc)) for Pc in clips])
    lib_rel = c.rel(lib)
    engine = c.engine_rows()
    discovered = [m["file"] for m in classes["ROLL"] if m["path"].startswith("unidentified/")
                  and m["file"] not in engine and m["file"] not in CAND]
    cand = {}
    for fid in CAND + discovered:
        me = [i for i, m in enumerate(meta) if m["file"] == fid]
        if not me:
            cand[str(fid)] = {"missing": True}
            continue
        i0 = me[0]
        A = clips[i0].astype(np.float64)
        Am = c.mirror(A)
        same, near, posture, mirrored = [], [], [], []
        for j in by_len.get(len(A), []):
            if j == i0:
                continue
            B = clips[j].astype(np.float64)
            if np.abs(A - B).max() < 1e-6:
                same.append(meta[j]["path"])
                continue
            w = float(np.linalg.norm(A - B, axis=-1).mean() * 100)
            if w < 1.0:
                near.append([meta[j]["path"], round(w, 3)])
            pf = float(np.mean([c.yaw_fit(a, b)[0] for a, b in zip(A, B)]))
            if pf < 3.0:
                posture.append([meta[j]["path"], meta[j]["file"], round(pf, 2)])
            mf = float(np.mean([c.yaw_fit(a, b)[0] for a, b in zip(Am, B)]))
            if mf < 3.0:
                mirrored.append([meta[j]["path"], meta[j]["file"], round(mf, 2)])
        nearest = {}
        for tag, pose in (("first", A[0]), ("last", A[-1])):
            D, Y = c.batch_fit(c.rel(pose[None]), lib_rel)
            order = np.argsort(D[0], kind="stable")
            rows, seen = [], set()
            for k in order:
                j = int(owner[k])
                if j == i0 or meta[j]["path"] in same or j in seen:
                    continue
                seen.add(j)
                rows.append({"file": meta[j]["file"], "path": meta[j]["path"], "frame": int(lib_frame[k]),
                             "cm": round(float(D[0, k]), 2), "yaw": round(float(Y[0, k]), 1)})
                if len(rows) >= 10:
                    break
            nearest[tag] = rows
        vs = clips[next(i for i, m in enumerate(meta) if m["file"] == 11887)].astype(np.float64)
        k = min(len(A), len(vs))
        idx = np.linspace(0, 1, k)
        a_s = A[np.round(idx * (len(A) - 1)).astype(int)]
        v_s = vs[np.round(idx * (len(vs) - 1)).astype(int)]
        cand[str(fid)] = {"path": meta[i0]["path"], "discovered_by_scan": fid in discovered,
                          "engine_csv_row": fid in engine,
                          "vs_11887_time_normalized_posture_cm": round(float(np.mean(
                              [c.yaw_fit(a, b)[0] for a, b in zip(a_s, v_s)])), 2),
                          "joint_identical": same, "near_identical_world_lt_1cm": near,
                          "posture_near_lt_3cm": posture, "mirrored_posture_near_lt_3cm": mirrored,
                          "nearest_library_poses": nearest, "descriptor": meta[i0], "fits": fits[i0]}
    # 11887 against the slot-208 Roll, per frame (same 29 samples).
    pair = {}
    ia = next(i for i, m in enumerate(meta) if m["file"] == 11887)
    ib = next(i for i, m in enumerate(meta) if m["file"] == 15320)
    A, B = clips[ia].astype(np.float64), clips[ib].astype(np.float64)
    per = [c.yaw_fit(a, b) for a, b in zip(A, B)]
    pair["11887_vs_15320"] = {
        "samples": [len(A), len(B)],
        "max_abs_joint_diff_m": round(float(np.abs(A - B).max()), 4),
        "world_mean_cm_per_frame": c.r(np.linalg.norm(A - B, axis=-1).mean(1) * 100, 1),
        "posture_cm_per_frame": c.r([p[0] for p in per], 1),
        "posture_yaw_per_frame": c.r([p[1] for p in per], 1),
        "posture_cm_mean": round(float(np.mean([p[0] for p in per])), 2),
        "mirrored_posture_cm_mean": round(float(np.mean([c.yaw_fit(a, b)[0] for a, b in zip(c.mirror(A), B)])), 2),
        "pelvis_travel_m": {"11887": meta[ia]["travel_m"], "15320": meta[ib]["travel_m"]},
    }
    counts = {k: len(v) for k, v in classes.items()}
    out = {"glbs_scanned": len(paths), "decoded": len(clips), "failures": failures, "reference_poses": len(R),
           "reference_counts": {g: int((groups == g).sum()) for g in GROUPS},
           "discovered_roll_candidates": discovered,
           "library_frames": int(len(lib)), "counts": counts, "classes": classes, "token_hits": token_hits,
           "candidates": cand, "pairs": pair, "decode_seconds": round(decode_s, 1)}
    c.write_json(out_dir / "scan.json", out)
    np.savez_compressed(out_dir / "scan_meta.npz", files=np.array([m["file"] if m["file"] is not None else -1
                                                                    for m in meta]))
    print(f"scan: {len(clips)}/{len(paths)} decoded, {len(lib)} library frames, classes {counts}, "
          f"token hits {len(token_hits)}, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
