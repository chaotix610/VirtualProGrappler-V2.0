"""Selects each family's placement from the skinned-mesh grids, measures it on every sample, and writes the render
and Blender BVH specs.

    python3 -I -B promote.py detail <work_dir> [jobs]   (grid.npz/json, hulls.json -> detail.json, bvh/render specs)

Rule (VPG design, documented in the packet section 3):
* Per frame and model order, excess = sum over the three pair classes of max(0, depth - ALLOW[class]) (cm). ALLOW is
  the contact a hold needs and the low-poly hulls cannot avoid: 4 cm torso/head into torso/head, 8 cm for a limb on a
  torso/head or on a limb (about half an upper arm or thigh).
* grip = mean over the first 40% of the frames of the attacker's limb gap (arms, hands, legs, feet) to the receiver.
* score = mean excess + grip; a placement's score is the worse model order's.
* refinement: the best placement in the small box |x - x0| <= 0.04 m, |d - d0| <= 0.12 m around RG-D6; a change is
  proposed only when it lowers the score by at least MIN_GAIN (never for the approved calibration families). The
  best d on the heading line over d0 +- 0.40 m is reported as a diagnostic (a far optimum is not a small refinement).
* connect repair: when the placement so chosen does not connect cleanly over body contact 62-95 cm (contact.py), the
  best-scoring small-box placement that does is taken instead, provided it scores no worse than RG-D6.
* the opposite facing (yaw + 180) is reported, not gated: every receiver starts facing +Z, the slot fixes the facing
  (104 front, 105 behind), and a body turned away avoids frontal conflicts without being the move.

Detail at RG-D6 and at the chosen placement (every sample, both model orders): class depths, the 6 x 6 region depth
maxima, both hand gaps, the limb gap, the intended-contact gap of the family's contact type (rgp_common.CONTACT), the
contact count (attacker surface samples within 1 cm of or inside the receiver), the receiver pelvis height, and the key
frames: connect (sample 0), peak contact (most contact samples before impact), impact (first sample at which the
receiver pelvis is within 8 cm of its final height) and end.
"""
from __future__ import annotations

import json
import sys
from multiprocessing import Pool
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import rgp_common as g  # noqa: E402
import contact as K  # noqa: E402
import grid as G  # noqa: E402
import sheets as SH  # noqa: E402
import numpy as np  # noqa: E402

c = g.c
ALLOW = np.array([4.0, 8.0, 8.0])
GRIP_SHARE = 0.4
MIN_GAIN = 0.5
SMALL_DX, SMALL_DD = 0.04, 0.12
INTENDED_CM = 3.0
CONTACT_CM = 1.0
IMPACT_M = 0.08


def frame_scores(a: np.ndarray) -> dict:
    """a: [frames, orders, >=5]. Returns the worse order's score terms."""
    ex = np.maximum(0, a[:, :, :3] - ALLOW).sum(-1)
    k = max(2, int(round(a.shape[0] * GRIP_SHARE)))
    grip = a[:k, :, 4].mean(0)
    clip = ex.mean(0)
    sc = clip + grip
    o = int(np.argmax(sc))
    return {"score": round(float(sc[o]), 3), "clip_mean_cm": round(float(clip.max()), 2),
            "clip_p90_cm": round(float(np.percentile(ex, 90, axis=0).max()), 2),
            "clip_frames_share": round(float((ex > 0).mean(0).max()), 3), "grip_cm": round(float(grip.max()), 2),
            "worse_order": o}


def select(meta: dict, S: np.ndarray, O: np.ndarray, f: dict) -> dict:
    t0, yaw = f["catalog_placement"]["translation_m"], f["catalog_placement"]["yaw_degrees"]
    side = meta["side"]
    rows = [frame_scores(S[i]) | {"x": side[i][0], "d": side[i][2]} for i in range(len(side))]
    off = lambda r: (round(r["x"] - t0[0], 3), round(r["d"] - t0[2], 3))  # noqa: E731
    key = lambda r: (round(r["score"], 3), abs(off(r)[0]), abs(off(r)[1]))  # noqa: E731
    base = next(r for r in rows if off(r) == (0.0, 0.0))
    small = [r for r in rows if abs(off(r)[0]) <= SMALL_DX + 1e-9 and abs(off(r)[1]) <= SMALL_DD + 1e-9]
    sbest = min(small, key=key)
    line = sorted((r for r in rows if off(r)[0] == 0.0), key=lambda r: r["d"])
    lbest = min(line, key=key)
    chosen = base
    if f["master"] not in g.CALIBRATION and sbest["score"] <= base["score"] - MIN_GAIN:
        chosen = sbest
    repaired = False
    if f["master"] not in g.CALIBRATION and not K.connect_range(f, [chosen["x"], 0.0, chosen["d"]], yaw)["body_contact_clean"]:
        # connect repair: the best small-box placement whose 62-95 cm connect is clean, if it scores no worse than RG-D6
        for r in sorted(small, key=key):
            if r["score"] > base["score"] + 1e-9:
                break
            if K.connect_range(f, [r["x"], 0.0, r["d"]], yaw)["body_contact_clean"]:
                chosen, repaired = r, True
                break
    opp = [frame_scores(O[i]) | {"x": meta["opposite"][i][0], "d": meta["opposite"][i][2]} for i in range(len(meta["opposite"]))]
    obest = min(opp, key=lambda r: r["score"])
    return {"base": base, "small_optimum": sbest | {"offset_m": list(off(sbest))},
            "small_optimum_on_d_edge": abs(abs(off(sbest)[1]) - SMALL_DD) < 1e-6,
            "chosen": chosen | {"offset_m": list(off(chosen))}, "changed": chosen is not base, "connect_repaired": repaired,
            "line_optimum_full_range": lbest | {"offset_m": list(off(lbest))},
            "line_profile": [[r["d"], r["score"], r["clip_mean_cm"], r["clip_p90_cm"], r["grip_cm"]] for r in line],
            "opposite_facing_best": obest, "yaw": yaw}


# ----------------------------------------------------------------------------- detail on every sample

def intended_gap(kind: str, A: "g.Posed", R: "g.Posed", pa: np.ndarray, dm: np.ndarray) -> float:
    """Gap (m) of the family's intended contact; 0 when the parts interpenetrate. pa: attacker samples in the
    receiver's frame."""
    sj, rj = A.ch.s_joint, R.ch.s_joint
    groups = g.CONTACT_PARTS[kind]
    gaps = []
    for att, rec in groups:
        if dm[np.ix_(att, rec)].max() > 0:
            gaps.append(0.0)
            continue
        src = pa[np.isin(sj, att)]
        dst = R.s[np.isin(rj, rec)]
        gaps.append(g.min_gap(src[::2], dst[::2]))
    return max(gaps)


def detail_at(f: dict, t, yaw: float, kind: str) -> dict:
    n = min(c.samples(f["actor"]), c.samples(f["receiver"]))
    out = {"t": list(t), "yaw": yaw, "orders": []}
    for an, rn in G.ORDERS:
        A, R = g.character(an), g.character(rn)
        frames, region_max, contact_n = [], np.zeros((6, 6)), []
        for k in range(n):
            pa_, pr_ = g.Posed(A, A.pose(f["actor"], k)), g.Posed(R, R.pose(f["receiver"], k))
            row = G.measure(pa_, pr_, t, yaw)
            pa = g.to_receiver_frame(pa_.s, t, yaw)
            dm = g.depth_matrix(pa_, pr_, pa, g.to_actor_frame(pr_.s, t, yaw))
            region_max = np.maximum(region_max, g.region_depth(dm))
            ig = intended_gap(kind, pa_, pr_, pa, dm)
            lo, hi = pa.min(0) - CONTACT_CM / 100, pa.max(0) + CONTACT_CM / 100
            dst = pr_.s[np.all((pr_.s >= lo) & (pr_.s <= hi), 1)]
            cnt = 0
            if len(dst):
                for j in range(0, len(pa), 512):
                    d = np.linalg.norm(pa[j:j + 512, None, :] - dst[None, ::2, :], axis=-1).min(1)
                    cnt += int((d <= CONTACT_CM / 100).sum())
            frames.append(row + [round(ig * 100, 2), cnt])
            contact_n.append(cnt)
        out["orders"].append({"actor_model": an, "receiver_model": rn, "frames": frames,
                              "region_max_cm": np.round(region_max * 100, 1).tolist()})
    return out


def key_frames(f: dict, det: dict) -> dict:
    n = min(c.samples(f["actor"]), c.samples(f["receiver"]))
    ry = c.P(f["receiver"])[:n, c.PELVIS, 1]
    end_y = float(c.P(f["receiver"], -1)[c.PELVIS, 1])
    impact = next((k for k in range(n) if ry[k] <= end_y + IMPACT_M), n - 1)
    cnt = [fr[-1] for fr in det["orders"][0]["frames"]]
    peak = int(np.argmax(cnt[:max(1, impact)])) if impact > 0 else 0
    return {"connect": 0, "peak": peak, "impact": int(impact), "end": n - 1,
            "actor_last": c.samples(f["actor"]) - 1, "receiver_last": c.samples(f["receiver"]) - 1}


def summarize(f: dict, det: dict, keys: dict) -> dict:
    out = []
    for od in det["orders"]:
        F = np.array([fr[:9] for fr in od["frames"]], float)
        ex = np.maximum(0, F[:, :3] - ALLOW).sum(1)
        k = max(2, int(round(len(F) * GRIP_SHARE)))
        hold = F[:max(1, keys["impact"]), 7] <= INTENDED_CM
        run, best = 0, 0
        for h in hold:
            run = run + 1 if h else 0
            best = max(best, run)
        out.append({"actor_model": od["actor_model"], "receiver_model": od["receiver_model"],
                    "clip_mean_cm": round(float(ex.mean()), 2), "clip_p90_cm": round(float(np.percentile(ex, 90)), 2),
                    "clip_max_cm": round(float(ex.max()), 2), "clip_frames_share": round(float((ex > 0).mean()), 3),
                    "grip_cm": round(float(F[:k, 4].mean()), 2), "nearer_hand_f0_cm": round(float(F[0, 3]), 1),
                    "both_hands_f0_cm": [round(float(F[0, 5]), 1), round(float(F[0, 6]), 1)],
                    "intended_contact_share_before_impact": round(float(hold.mean()), 3),
                    "intended_contact_longest_run": int(best),
                    "depth_p90_by_class_cm": [round(float(np.percentile(F[:, q], 90)), 1) for q in range(3)],
                    "depth_max_by_class_cm": [round(float(F[:, q].max()), 1) for q in range(3)],
                    "key_frame_rows": {name: [round(float(v), 1) for v in od["frames"][min(fk, len(od["frames"]) - 1)]]
                                       for name, fk in keys.items() if name in ("connect", "peak", "impact", "end")},
                    "region_max_cm": od["region_max_cm"]})
    return {"by_order": out,
            "worst": {k: max(o[k] for o in out) for k in ("clip_mean_cm", "clip_p90_cm", "clip_max_cm", "grip_cm")},
            "intended_contact_share_min": min(o["intended_contact_share_before_impact"] for o in out),
            "intended_contact_longest_run_min": min(o["intended_contact_longest_run"] for o in out)}


def deepest_point(f: dict, k: int, t, yaw: float) -> list | None:
    """The attacker or receiver surface sample with the largest depth beyond the allowance at sample k (order 0), in
    the attacker's frame, for the red marker; None when nothing exceeds."""
    A, R = g.character(G.ORDERS[0][0]), g.character(G.ORDERS[0][1])
    pa_, pr_ = g.Posed(A, A.pose(f["actor"], k)), g.Posed(R, R.pose(f["receiver"], k))
    pa = g.to_receiver_frame(pa_.s, t, yaw)
    pr = g.to_actor_frame(pr_.s, t, yaw)
    best, where = 0.0, None
    for pts, owner, body, back in ((pa, pa_.ch.s_region, pr_, True), (pr, pr_.ch.s_region, pa_, False)):
        for j, (n, off, centre, rad) in enumerate(body.planes):
            near = np.einsum("ij,ij->i", pts - centre, pts - centre) <= rad * rad
            if not near.any():
                continue
            s = pts[near] @ n.T - off
            m = s.max(1)
            inside = m < 0
            if not inside.any():
                continue
            dep = -m[inside] * 100
            other = g.JOINT_REGION[j]
            own = owner[near][inside]
            cls = np.array([g.CLASS_OF[o, other] if back else g.CLASS_OF[other, o] for o in own])
            over = dep - ALLOW[cls]
            i = int(np.argmax(over))
            if over[i] > best:
                best = float(over[i])
                p = pts[near][inside][i]
                where = (g.to_actor_frame(p[None], t, yaw)[0] if back else p).tolist()
    return [round(best, 1), where] if where is not None else None


def family_detail(args) -> dict:
    mid, sel = args
    f = g.family_rows()[mid]
    kind = g.CONTACT[mid]
    t0, yaw = f["catalog_placement"]["translation_m"], f["catalog_placement"]["yaw_degrees"]
    ch = sel["chosen"]
    tc = [ch["x"], 0.0, ch["d"]]
    base = detail_at(f, t0, yaw, kind)
    chosen = base if not sel["changed"] else detail_at(f, tc, yaw, kind)
    keys = key_frames(f, chosen)
    out = {"master": mid, "kind": kind, "key_frames": keys,
           "base": summarize(f, base, keys), "chosen": summarize(f, chosen, keys),
           "base_frames": [od["frames"] for od in base["orders"]], "chosen_frames": [od["frames"] for od in chosen["orders"]],
           "connect_base": K.connect_range(f, t0, yaw), "connect_chosen": K.connect_range(f, tc, yaw),
           "press_chosen": K.press_envelope(f, tc, yaw),
           "markers": {name: {"base": deepest_point(f, keys[name], t0, yaw), "chosen": deepest_point(f, keys[name], tc, yaw)}
                       for name in ("connect", "peak", "impact", "end")}}
    if mid == 3600:   # Rock Spinning DDT: the brief asks for the 0 vs 180 facing to be checked
        o = sel["opposite_facing_best"]
        out["opposite_facing_detail"] = summarize(f, detail_at(f, [o["x"], 0.0, o["d"]], (yaw + 180) % 360, kind), keys)
    return out


def _init(path: str) -> None:
    g.load_hulls(Path(path))


def main() -> None:
    stage, work = sys.argv[1], Path(sys.argv[2])
    jobs = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    g.load_hulls(work / "hulls.json")
    Z = np.load(work / "grid.npz")
    meta = g.read_json(work / "grid.json")["families"]
    fams = list(g.PROMOTE + g.GATED_LIKELY + g.CALIBRATION)
    sel = {mid: select(meta[str(mid)], Z[f"side_{mid}"], Z[f"opp_{mid}"], g.family_rows()[mid]) for mid in fams}
    with Pool(jobs, initializer=_init, initargs=(str(work / "hulls.json"),)) as pool:
        det = pool.map(family_detail, [(mid, sel[mid]) for mid in fams], chunksize=1)
    g.write_json(work / "detail.json", {"rule": {"allow_cm": ALLOW.tolist(), "grip_share": GRIP_SHARE, "min_gain": MIN_GAIN,
                                                 "small_box_m": [SMALL_DX, SMALL_DD], "intended_cm": INTENDED_CM, "contact_cm": CONTACT_CM,
                                                 "impact_m": IMPACT_M},
                                        "select": {str(k): v for k, v in sel.items()}, "detail": {str(d["master"]): d for d in det}})
    print(f"promote: {len(fams)} families; changed placements: "
          + ", ".join(f"{g.family_rows()[m]['name']} ({sel[m]['chosen']['x']:+.2f}, {sel[m]['chosen']['d']:.2f})" for m in fams if sel[m]["changed"]))


if __name__ == "__main__":
    main()
